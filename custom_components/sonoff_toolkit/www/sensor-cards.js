import { awaitResponse } from "./zigbee.js";
import { localize } from "./locale.js";
import { DeviceCard, register } from "./shared.js";
import { chinese } from "./identity.js";
import { illustration } from "./art.js";
const catalog = {
  "SNZB-01P": "button",
  "SNZB-01M": "button",
  "SNZB-03P": "motion",
  "SNZB-03PR2": "motion",
  "SNZT-03P": "motion",
  "SNZB-04P": "contact",
  "SNZB-04PR2": "contact",
  "SNZT-04P": "contact",
  "SNZB-06P": "presence",
};
const names = {
  button: ["无线按钮", "Wireless button"],
  quad: ["四键无线开关", "4-button switch"],
  motion: ["人体移动传感器", "Motion sensor"],
  presence: ["人体存在传感器", "Presence sensor"],
  contact: ["门窗传感器", "Contact sensor"],
};
const css = `
:host{--accent:var(--blue)}
small,.insight time{font-size:12px;color:var(--muted)}
.insight time{display:block;overflow-wrap:anywhere}
.insight{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;background:color-mix(in srgb,var(--accent) 6%,var(--paper));border-radius:13px;padding:12px 14px}
.insight b{display:block;overflow-wrap:anywhere;font-weight:600}.insight svg{width:35px;height:35px;stroke:var(--accent);stroke-width:1.55;fill:none;stroke-linecap:round;stroke-linejoin:round}
.setting{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.setting label{flex:1;min-width:94px}.setting small{display:block}
button,input{background:var(--paper);min-height:38px;border:1px solid var(--line);border-radius:9px;font:inherit;padding:7px 9px;color:inherit}
input{width:82px}button{cursor:pointer;color:var(--accent);font-weight:600}button:disabled{opacity:.5;cursor:default}
[role=alert]{color:var(--error-color,#b42b3a);overflow-wrap:anywhere}
`;
const icons = {
  button: '<circle cx="20" cy="20" r="14"/><circle cx="20" cy="20" r="7"/>',
  motion:
    '<circle cx="23" cy="7" r="3"/><path d="m10 19 6-6 6-1 5 8 6 1M21 13l-4 11 8 4 2 8M6 32l8-3 3-5M3 9h8M3 23h6"/>',
  contact: '<path d="M5 34h30M8 34V6h23v28M11 6l14 4v27l-14-3zM20 21v2"/>',
  presence:
    '<circle cx="20" cy="20" r="3"/><path d="M13 13a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14M8 8a17 17 0 0 0 0 24m24 0a17 17 0 0 0 0-24"/>',
};
function eventName(h, e, t) {
  const event = e.attributes.event_type;
  const count = e.attributes.press_count;
  const key = event === "multi_press" && count ? count + "x" : event;
  return (
    {
      single_press: t("单击", "Single press"),
      "2x": t("双击", "Double press"),
      "3x": t("三击", "Triple press"),
      long_press_start: t("长按", "Long press"),
      multi_press: t("多击", "Multiple presses"),
    }[key] ||
    event ||
    h.formatEntityState?.(e) ||
    ""
  );
}
const live = (e) => !!e && !["unavailable", "unknown", ""].includes(e.state);
function layout(product, kind) {
  return {
    css,
    art: illustration(product),
    body: `
 <div class="insight"><div><small></small><b></b><time hidden></time></div><svg viewBox="0 0 40 40" aria-hidden="true">${icons[kind]}</svg></div>
 <form class="setting" id="timeout" hidden><label for="delay"><span></span><small></small></label><input id="delay" type="number" required><button></button></form>
 <form class="setting" id="offset" hidden><label for="lux"><span></span><small></small></label><input id="lux" type="number" required><button></button></form>
 <div role="alert" hidden></div>`,
  };
}
class SensorCard extends DeviceCard {
  getCardSize() {
    return 6;
  }
  constructor() {
    super();
    for (const form of ["timeout", "offset"]) {
      this.$("#" + form).onsubmit = (e) => {
        e.preventDefault();
        this.applySetting(form);
      };
    }
  }
  setConfig(config) {
    if (config.device !== undefined && typeof config.device !== "string")
      throw Error("Invalid device ID");
    if (config.device !== this.deviceId) {
      this.deviceId = config.device;
      this.pending = null;
      this.values = {};
      this.problem = "";
    }
    this.render();
  }
  async applySetting(key) {
    const h = this._hass,
      input = this.$("#" + key + " input"),
      e = this.values?.[key];
    if (
      this.preview ||
      this.inactive ||
      this.pending ||
      !this.isConnected ||
      !live(e) ||
      !input.checkValidity() ||
      input.disabled ||
      h.connection?.connected === false ||
      !this.canControl(e)
    )
      return;
    const job = (this.pending = {});
    this.problem = "";
    this.render();
    try {
      await awaitResponse(
        h.callService("number", "set_value", {
          entity_id: e.entity_id,
          value: input.valueAsNumber,
        }),
      );
    } catch (err) {
      if (this.pending === job)
        this.problem =
          err?.name === "TimeoutError"
            ? this.unconfirmed
            : err?.message || String(err);
    } finally {
      if (this.pending === job) {
        this.pending = null;
        delete this.values[key];
        this.render();
      }
    }
  }
  renderDevice(active) {
    const h = this._hass,
      d = h.devices?.[this.deviceId],
      lang = chinese(h) ? 0 : 1,
      t = (zh, en) => localize(h, zh, en);
    const { product, kind } = this.constructor;
    const button = kind === "button",
      contact = kind === "contact";
    this.$("h2").textContent =
      d?.name_by_user || t(...names[product === "SNZB-01M" ? "quad" : kind]);
    const states = active
      ? this.entries.map((e) => h.states[e.entity_id]).filter(Boolean)
      : [];
    const by = (domain, ...classes) =>
      classes
        .map((dc) =>
          states.find(
            (e) =>
              e.entity_id.startsWith(domain + ".") &&
              e.attributes.device_class === dc,
          ),
        )
        .find(Boolean);
    const byKey = (domain, ...keys) =>
      states.find(
        (e) =>
          e.entity_id.startsWith(domain + ".") &&
          keys.includes(h.entities[e.entity_id]?.translation_key),
      );
    const binary = contact
      ? by("binary_sensor", "door", "window", "opening", "garage_door")
      : by("binary_sensor", "occupancy", "motion");
    const buttons = states.filter(
      (e) =>
        e.entity_id.startsWith("event.") &&
        (e.attributes.device_class === "button" ||
          (!e.attributes.device_class &&
            h.entities[e.entity_id]?.translation_key === "button")),
    );
    const events = buttons
      .filter((e) => live(e) && Number.isFinite(Date.parse(e.state)))
      .sort((a, b) => Date.parse(b.state) - Date.parse(a.state));
    const status = this.$(".status"),
      known =
        this.online &&
        (button
          ? buttons.some((e) => e.state !== "unavailable")
          : ["on", "off"].includes(binary?.state));
    const on = binary?.state === "on";
    if (kind === "presence") {
      this.setPresence(status, binary?.state);
    } else {
      status.dataset.state = known ? (button || !on ? "ready" : "active") : "";
      status.textContent = !known
        ? t("不可用", "Unavailable")
        : button
          ? t("待命", "Ready")
          : contact
            ? on
              ? t("打开", "Open")
              : t("关闭", "Closed")
            : on
              ? t("有移动", "Motion")
              : t("无移动", "Clear");
    }
    const hint = this.$("#hint");
    hint.textContent = !this.deviceId
      ? t("请先选择设备。", "Select a device.")
      : !active
        ? t("请重新选择设备。", "Select another device.")
        : !known
          ? t(
              "请检查设备连接和实体是否启用。",
              "Check the connection and enabled entities.",
            )
          : "";
    hint.hidden = !hint.textContent;
    const recent = button ? events[0] : binary;
    const time = new Date(button ? recent?.state : recent?.last_changed);
    const formatted = !isNaN(time)
      ? time.toLocaleString(t("zh-CN", "en"), {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      : "—";
    this.$(".insight small").textContent = button
      ? t("最近按键事件", "Last button event")
      : t("状态变化时间", "State changed");
    const stamp = this.$(".insight time");
    stamp.hidden = !button || !recent || isNaN(time);
    stamp.textContent = formatted;
    const detail = this.$(".insight b");
    if (!button) detail.textContent = formatted;
    else if (!recent)
      detail.textContent = t("暂无事件记录", "No reported presses");
    else {
      const name = recent.attributes.friendly_name || recent.entity_id;
      const key = name.replace(
        /^(?:(?:eWeLink|SONOFF)\s+)?SNZB-01[MP]\s+/i,
        "",
      );
      const label =
        product === "SNZB-01P" && /^(button|按钮|按键)$/i.test(key)
          ? ""
          : lang
            ? key
            : key.replace(/^button (\d+)$/i, "按键 $1");
      detail.textContent = [label, eventName(h, recent, t)]
        .filter(Boolean)
        .join(" · ");
    }

    const delay =
      !button &&
      !contact &&
      byKey(
        "number",
        "presence_detection_timeout",
        "pir_o_to_u_delay",
        "ultrasonic_o_to_u_delay",
        "detection_interval",
        "motion_timeout",
        "occupancy_timeout",
      );
    const offset =
      ["SNZB-03PR2", "SNZT-03P"].includes(product) &&
      byKey("number", "illumination_offset", "illuminance_offset");
    this.values ??= {};
    for (const [key, entity, label, unit] of [
      ["timeout", delay, t("无人延时", "Clear delay"), "s"],
      ["offset", offset, t("照度补偿", "Illuminance offset"), "lx"],
    ]) {
      const form = this.$("#" + key);
      form.hidden = !entity;
      if (!entity) {
        delete this.values[key];
        form.querySelector("input").disabled = true;
        form.querySelector("button").disabled = true;
        continue;
      }
      const input = form.querySelector("input");
      const attrs = entity.attributes;
      for (const k of ["min", "max", "step"])
        input[k] = attrs[k] ?? (k === "step" ? "any" : "");
      // A report for another setting must not discard the user's draft.
      if (entity !== this.values[key]) {
        this.values[key] = entity;
        input.value = live(entity) ? entity.state : "";
      }
      form.querySelector("span").textContent = label;
      form.querySelector("small").textContent =
        [attrs.min, attrs.max].filter((x) => x != null).join(" – ") +
        " " +
        (attrs.unit_of_measurement || unit);
      form.querySelector("button").textContent = t("应用", "Apply");
      form.querySelector("button").disabled = input.disabled =
        !live(entity) || !this.canControl(entity) || !!this.pending;
    }
    this.$("[role=alert]").hidden = !this.problem;
    this.$("[role=alert]").textContent = this.problem || "";
  }
}
for (const [product, kind] of Object.entries(catalog)) {
  const [zh, en] = names[product === "SNZB-01M" ? "quad" : kind];
  class ProductCard extends SensorCard {
    static kind = kind;
    static layout = layout(product, kind);
  }
  register(
    product,
    `sonoff-toolkit-${product.replace("-", "").toLowerCase()}-card`,
    ProductCard,
    { name: `${product} · ${en}`, description: `${zh} · ${en}`, preview: true },
  );
}
