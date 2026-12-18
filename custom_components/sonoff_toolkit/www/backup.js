// Portable settings only. The file cannot specify an HA entity, service or automation.
import { awaitResponse } from "./zigbee.js";
import { deviceEntries } from "./readings.js";
import {
  candidates,
  deviceLabel,
  transport,
  model,
  unchanged,
} from "./identity.js";
import { el, button, field, muted, select, title } from "./management-ui.js";

const radar = {
  pir_o_to_u_delay: ["number", 15, 43199],
  fine_tune_sensitivity: ["number", -6, 6],
  illumination_offset: ["number", -1000, 1000],
  ...Object.fromEntries(
    [0, 2, 3, 4, 5, 6, 7].map((i) => ["zone_" + i + "_enable", ["switch"]]),
  ),
};
const siren = {
  alarm_duration: ["number", 1, 900],
  alarm_sound_type: ["select"],
  alarm_volume_level: ["select"],
  alarm_light_enable: ["switch"],
  alarm_sound_enable: ["switch"],
};
const delays = Object.fromEntries(
  [
    "presence_detection_timeout",
    "pir_o_to_u_delay",
    "ultrasonic_o_to_u_delay",
    "detection_interval",
    "motion_timeout",
    "occupancy_timeout",
  ].map((k) => [k, ["number"]]),
);
const policy = (d) =>
  model(d) === "SNZB-06P24"
    ? radar
    : model(d) === "SNZB-09P"
      ? siren
      : /^SNZ[BT]-(03P(R2)?|06P)$/.test(model(d))
        ? ["SNZB-03PR2", "SNZT-03P"].includes(model(d))
          ? { ...delays, illumination_offset: radar.illumination_offset }
          : delays
        : {};
function accepts(spec, state, value) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 128 ||
    ["unknown", "unavailable"].includes(value)
  )
    return false;
  const [domain, minimum, maximum] = spec,
    attrs = state.attributes;
  if (domain === "switch") return ["on", "off"].includes(value);
  if (domain === "select")
    return Array.isArray(attrs.options) && attrs.options.includes(value);
  const n = Number(value),
    lo = Math.max(attrs.min ?? -Infinity, minimum ?? -Infinity),
    hi = Math.min(attrs.max ?? Infinity, maximum ?? Infinity),
    step = Number(attrs.step ?? 1);
  return (
    /^-?\d+(\.\d+)?$/.test(value) &&
    Number.isFinite(lo) &&
    Number.isFinite(hi) &&
    Number.isFinite(n) &&
    n >= lo &&
    n <= hi &&
    step > 0 &&
    Number.isFinite(step) &&
    Math.abs((n - lo) / step - Math.round((n - lo) / step)) < 1e-7
  );
}
function fields(h, d) {
  const items = new Map(),
    entries = deviceEntries(h, d);
  for (const [key, spec] of Object.entries(policy(d))) {
    const refs = entries.filter(
      (r) => r.translation_key === key && r.entity_id.startsWith(spec[0] + "."),
    );
    if (refs.length !== 1) continue;
    const id = refs[0].entity_id,
      state = h.states[id];
    if (!state || !accepts(spec, state, state.state)) continue;
    items.set(key, {
      id,
      spec,
      state,
      value: state.state,
      label: state.attributes.friendly_name || key,
    });
  }
  return items;
}
function snapshot(h, d) {
  const settings = Object.fromEntries(
    Array.from(fields(h, d), ([key, e]) => [key, e.value]),
  );
  return {
    format: "sonoff-toolkit.settings/1",
    model: model(d),
    transport: transport(d),
    settings,
  };
}
function validate(data, d, available, t) {
  if (
    data?.format !== "sonoff-toolkit.settings/1" ||
    data.model !== model(d) ||
    data.transport !== transport(d) ||
    !data.settings ||
    typeof data.settings !== "object" ||
    Array.isArray(data.settings) ||
    !Object.keys(data.settings).length ||
    Object.keys(data).some(
      (k) => !["format", "model", "transport", "settings"].includes(k),
    )
  )
    throw Error(
      t(
        "请选择本型号、同接入方式的设置文件。",
        "Choose a settings file for this model and connection.",
      ),
    );
  return Object.entries(data.settings).map(([key, next]) => {
    const old = available.get(key);
    if (!old || !accepts(old.spec, old.state, next))
      throw Error(
        t(
          "目标缺少设置或数值超出范围。",
          "Unsupported setting or value outside target limits.",
        ),
      );
    return { ...old, key, next };
  });
}
function ready(m, run) {
  m.assert(run);
  const phase = deviceEntries(m.h, m.device).find((e) =>
    ["spatial_learning_ui_state", "alarm_active"].includes(e.translation_key),
  );
  const status = m.h.states[phase?.entity_id]?.state?.toLowerCase();
  // The siren tracks independent writes by setting. Sensors serialize a single job.
  const job = m.owner.pending;
  const busy = job instanceof Map ? job.size > 0 : !!job;
  const alarmUncertain =
    model(m.device) === "SNZB-09P" &&
    (phase?.translation_key !== "alarm_active" || status !== "off");
  if (
    busy ||
    m.owner.waitTimer ||
    m.owner.view === "prep" ||
    alarmUncertain ||
    ["start", "countdown"].includes(status)
  )
    throw Error(
      m.t(
        "请先停止报警或等待当前操作结束。",
        "Stop the alarm or wait for the current operation.",
      ),
    );
}
async function apply(m, run, before, selected, submit) {
  const { t } = m;
  function check(item) {
    ready(m, run);
    const now = fields(m.h, m.device).get(item.key);
    if (
      !now ||
      now.id !== item.id ||
      now.value !== item.value ||
      !unchanged(before, m.h, item.id, m.owner.left) ||
      !accepts(now.spec, now.state, item.next)
    )
      throw Error(
        t("设置已变化，请重新预览。", "Settings changed. Preview again."),
      );
  }
  selected.forEach(check);
  let sent = 0;
  try {
    for (const item of selected) {
      check(item);
      const domain = item.spec[0],
        args = { entity_id: item.id };
      let action;
      if (domain === "number") {
        action = "set_value";
        args.value = Number(item.next);
      } else if (domain === "select") {
        action = "select_option";
        args.option = item.next;
      } else action = item.next === "on" ? "turn_on" : "turn_off";
      // Bound each write. Timing out the whole loop would let a late reply
      // resume the remaining writes after the user saw a failure.
      await awaitResponse(m.h.callService(domain, action, args));
      sent++;
    }
  } catch (err) {
    submit.disabled = true;
    if (err?.name === "TimeoutError")
      throw Error(
        t(
          `第 ${sent + 1} 项结果未确认，已停止。请核对设备后重新预览。`,
          `Setting ${sent + 1} was not confirmed. Stopped. Check the device and preview again.`,
        ),
      );
    throw Error(
      t(
        "已提交 " + sent + " 项，已停止。请核对设备后重新预览。",
        "Sent " + sent + ". Stopped. Check the device before retrying.",
      ) +
        " " +
        (err.message || ""),
    );
  }
  submit.disabled = true;
  return t(
    "已提交 " + sent + " 项，请核对设备回报。",
    "Sent " + sent + " settings. Check device reports.",
  );
}
// Related links stay with the source so an owner can review renamed or missing entities.
async function related(m, run, d, node) {
  const { t } = m;
  try {
    const result = await m.h.callWS({
      type: "search/related",
      item_type: "device",
      item_id: d.id,
    });
    m.assert(run);
    const ids = result.automation || [];
    node.replaceChildren(
      title(t("原设备关联自动化", "Source automations") + " · " + ids.length),
      muted(
        t(
          "请逐条核对触发和动作。此处不会修改自动化。",
          "Check triggers and targets. Automations stay unchanged.",
        ),
      ),
    );
    for (const id of ids) {
      const state = m.h.states[id],
        link = el("a", "", state?.attributes.friendly_name || id);
      if (state?.attributes.id)
        link.href =
          "/config/automation/edit/" + encodeURIComponent(state.attributes.id);
      node.append(link);
    }
  } catch {
    node.textContent = t(
      "无法查询关联规则，请在 HA 中检查。",
      "Related rules unavailable. Check in HA.",
    );
  }
}
/** Show portable JSON export, local import, and same-model copy. No writes until review. */
export function backup(m, run) {
  const { h, device: d, t, content } = m;
  const output = el("div", "stack"),
    refs = el("div", "stack");
  function inspect(source) {
    const node = el("div", "stack");
    refs.replaceChildren(node);
    related(m, run, source, node);
  }
  const data = snapshot(h, d),
    count = Object.keys(data.settings).length;
  const save = button(
    t("导出当前设置", "Export settings") + " · " + count,
    () => {
      m.assert(run);
      const blob = new Blob(
        [JSON.stringify(snapshot(m.h, m.device), null, 2)],
        { type: "application/json" },
      );
      const link = el("a");
      link.href = URL.createObjectURL(blob);
      link.download = model(d) + "-settings.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    },
    "ghost",
    "export-settings",
  );
  save.disabled = !count;
  content.replaceChildren(
    title(t("备份与替换", "Backup and replacement")),
    muted(
      t(
        "仅迁移可识别的设备参数。不会启动报警、空间学习或修改已有联动。更换前请先备份并核对原设备的规则。",
        "Only supported settings are transferred. Alarms, learning and automation edits are excluded. Back up and review source rules first.",
      ),
    ),
    save,
  );
  if (!count)
    content.append(
      muted(
        t(
          "暂无可备份参数。无线按键可用「按键配置」复制手势。",
          "No settings available. Copy remote gestures under Buttons.",
        ),
      ),
    );
  let sequence = 0;
  function show(input, from) {
    const before = m.h;
    m.assert(run);
    const diff = validate(input, d, fields(before, d), t).filter(
      (x) => x.value !== x.next,
    );
    if (!diff.length) {
      output.replaceChildren(muted(t("参数已一致。", "Already up to date.")));
      return;
    }
    const choices = el(
      "fieldset",
      "restore-choices",
      el("legend", "", t("选择要恢复的设置", "Choose settings to restore")),
    );
    const describe = (x) => x.label + " · " + x.value + " → " + x.next;
    const selected = new Set(diff);
    const submit = button(
      t("预览恢复", "Review restore"),
      () => {
        const plan = diff.filter((x) => selected.has(x));
        if (!plan.length || !submit.isConnected) return;
        m.review(
          run,
          t("恢复设置", "Restore settings"),
          from + "\n" + plan.map(describe).join("\n"),
          async () => {
            try {
              return await apply(m, run, before, plan, submit);
            } finally {
              // A partial submission must be reviewed against fresh values.
              if (submit.disabled) choices.disabled = true;
            }
          },
        );
      },
      "primary",
      "restore-settings",
    );
    for (const item of diff) {
      const check = el("input");
      check.type = "checkbox";
      check.checked = true;
      check.value = item.key;
      check.onchange = () => {
        if (check.checked) selected.add(item);
        else selected.delete(item);
        submit.disabled = !selected.size;
      };
      choices.append(el("label", "", check, el("span", "", describe(item))));
    }
    output.replaceChildren(choices, submit);
  }
  const file = el("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.id = "settings-file";
  const peers = candidates(h, model(d)).filter(
    (x) =>
      x.id !== d.id && transport(x) === transport(d) && !m.owner.left.has(x.id),
  );
  const source = select("settings-source", [
    ["", t("选择原设备", "Select source")],
    ...peers.map((x) => [x.id, deviceLabel(h, x)]),
  ]);
  source.onchange = () => {
    ++sequence;
    output.replaceChildren();
    refs.replaceChildren();
    file.value = "";
    m.tell("");
    const from = m.h.devices[source.value];
    if (!from || m.owner.left.has(from.id) || !peers.includes(from)) return;
    inspect(from);
    try {
      show(snapshot(m.h, from), deviceLabel(m.h, from));
    } catch (err) {
      m.fail(run, err);
    }
  };
  file.onchange = async () => {
    const n = ++sequence;
    output.replaceChildren();
    source.value = "";
    inspect(d);
    m.tell("");
    const f = file.files[0];
    if (!f) return;
    try {
      if (f.size > 16384)
        throw Error(t("文件不能超过 16 KB。", "File exceeds 16 KB."));
      const raw = await f.text();
      if (n === sequence) show(JSON.parse(raw), t("本地备份", "Local backup"));
    } catch (err) {
      if (n === sequence)
        m.fail(
          run,
          err instanceof SyntaxError
            ? Error(t("无效的 JSON 文件。", "Invalid JSON file."))
            : err,
        );
    }
  };
  if (count) {
    content.append(field(t("导入本地设置", "Import local settings"), file));
    if (peers.length)
      content.append(
        field(t("从同型号设备复制", "Copy from same model"), source),
      );
  }
  content.append(output, refs);
  inspect(d);
}
