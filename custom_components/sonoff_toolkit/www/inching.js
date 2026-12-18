// The device accepts a complete setting. There is no readback, so the form
// starts blank and never presents an old submission as the device state.
import { awaitResponse } from "./zigbee.js";
import { deviceLabel, model, physicalId, transport } from "./identity.js";
import { localize } from "./locale.js";

export const inchingModels = new Set([
  "S60ZBTPF",
  "S60ZBTPG",
  "S61SZBTPB",
  "BASIC-ZB1GSP",
  "ZBMicro",
  "ZBMINIR2",
  "MINI-ZBD",
  "MINI-ZB2GS",
  "MINI-ZB1GS",
  "MINI-ZB1GSP",
  "MINI-ZBDIM",
]);

export const inchingMarkup = `
<details id="inching" hidden>
  <summary></summary>
  <form>
    <label><span></span><select name="channel"><option>1</option><option>2</option></select></label>
    <label><span></span><select name="mode" required>
      <option value=""></option><option value="off"></option><option value="on"></option>
    </select></label>
    <label><span></span><input type="number" name="seconds" required min="0.5" max="3599.5" step="0.5" placeholder="0.5 – 3599.5"></label>
    <label><input name="enabled" type="checkbox"><span></span></label>
    <small></small><button type="submit"></button>
    <output role="status"></output>
  </form>
</details>`;

export const inchingStyle = `
#inching form{display:grid;gap:10px;padding:6px 0}
#inching label{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
#inching :is(input[type=number],select,button){border:1px solid var(--line);border-radius:9px;min-width:0;max-width:100%;background:var(--paper);color:inherit;font:inherit;min-height:40px;padding:6px;box-sizing:border-box}
#inching :is(input[type=number],select){flex:1 1 9em}
#inching small,#inching output{color:var(--muted);overflow-wrap:anywhere}
#inching button{cursor:pointer;background:var(--blue);color:white}
#inching button:disabled{cursor:default;opacity:.55}
#inching output:empty{display:none}`;

function allowed(card, d) {
  const h = card._hass;
  return !!(
    d &&
    !card.preview &&
    h.user?.is_admin &&
    h.services?.sonoff_toolkit?.set_inching &&
    transport(d) === "zha" &&
    d.manufacturer === "SONOFF" &&
    inchingModels.has(model(d))
  );
}

function ready(card, d) {
  return (
    allowed(card, d) &&
    !card.inchingJob &&
    card.entries.some((ref) => {
      const state = card._hass.states[ref.entity_id];
      return (
        /^(switch|light)\./.test(ref.entity_id) &&
        !ref.entity_category &&
        ["on", "off"].includes(state?.state) &&
        card.canControl(state)
      );
    })
  );
}

export function resetInching(card) {
  const block = card.$("#inching");
  block.open = false;
  block.hidden = true;
  block.querySelector("form").reset();
  block.querySelector("output").textContent = "";
  card.inchingJob = null;
}

export function showInching(card, d) {
  const block = card.$("#inching");
  if (!allowed(card, d)) {
    if (!block.hidden) resetInching(card);
    return;
  }
  block.hidden = false;
  const h = card._hass,
    t = (zh, en) => localize(h, zh, en);
  const form = block.querySelector("form"),
    fields = form.elements;
  const dual = model(d) === "MINI-ZB2GS";
  fields.channel.parentElement.hidden = !dual;
  const title = t("点动设置", "Inching");
  block.querySelector("summary").textContent = title;
  const labels = [
    t("通道", "Channel"),
    t("延时后", "After delay"),
    t("延时（秒）", "Delay (s)"),
    t("启用点动", "Enable inching"),
  ];
  form
    .querySelectorAll("label span")
    .forEach((el, i) => (el.textContent = labels[i]));
  const modes = [
    t("请选择", "Select"),
    t("自动关", "Turn off"),
    t("自动开", "Turn on"),
  ];
  Array.from(fields.mode.options).forEach(
    (el, i) => (el.textContent = modes[i]),
  );
  form.querySelector("small").textContent = t(
    "此设置影响之后的开关操作。设备不支持回读，表单不代表当前设置。",
    "This changes future switching. The device cannot report its current settings.",
  );
  const submit = form.querySelector("button");
  submit.textContent = t("应用", "Apply");
  submit.disabled = !ready(card, d);
  const output = form.querySelector("output");
  form.oninput = () => (output.textContent = "");
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!ready(card, d) || !form.checkValidity()) return;
    const data = {
      device_id: d.id,
      channel: dual ? Number(fields.channel.value) : 1,
      enabled: fields.enabled.checked,
      mode: fields.mode.value,
      seconds: fields.seconds.valueAsNumber,
    };
    const effect = data.enabled
      ? data.seconds + " s → " + fields.mode.selectedOptions[0].textContent
      : t("停用点动", "Disable inching");
    if (
      !confirm(
        [
          deviceLabel(h, d),
          title + " · " + labels[0] + " " + data.channel,
          effect,
        ].join("\n"),
      )
    )
      return;
    const current = card._hass.devices?.[card.deviceId];
    if (
      !ready(card, current) ||
      current.id !== d.id ||
      physicalId(current) !== physicalId(d) ||
      model(current) !== model(d)
    )
      return;
    const job = (card.inchingJob = {});
    submit.disabled = true;
    output.textContent = "";
    try {
      await awaitResponse(
        card._hass.callService("sonoff_toolkit", "set_inching", data),
      );
      if (card.inchingJob === job) {
        form.reset();
        output.textContent = t(
          "设备已确认命令，请检查实际动作。",
          "Command acknowledged. Check relay behavior.",
        );
      }
    } catch (err) {
      if (card.inchingJob === job)
        output.textContent =
          err?.name === "TimeoutError"
            ? card.unconfirmed
            : err?.message ||
              t("未确认，请检查设备。", "Not confirmed. Check the device.");
    } finally {
      if (card.inchingJob === job) {
        card.inchingJob = null;
        card.render();
      }
    }
  };
}
