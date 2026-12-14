import { DeviceCard, register } from "./shared.js";
import { chinese, transport } from "./identity.js";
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
:host{display:block;--muted:var(--secondary-text-color,#576d87);--line:var(--divider-color,#dfe7f2);--paper:var(--card-background-color,#fff);--accent:var(--primary-color,#127aaa);color:var(--primary-text-color,#172842);font:400 14px/1.5 var(--ha-font-family-body,system-ui,sans-serif);font-variant-numeric:tabular-nums}
*{box-sizing:border-box}[hidden]{display:none!important}
.product{width:44px;height:46px;margin-inline:-3px;flex:none;filter:drop-shadow(0 3px 2px #21487522)}
header.header .status[data-state=ready]{color:var(--success-color,#138563)}
header.header .status[data-state=active]{color:var(--accent)}
.metrics{display:flex;flex-wrap:wrap;gap:7px 16px;margin-top:-3px}
.metric{display:flex;align-items:center;gap:6px;min-width:0}
small,.hint,.metric span{font-size:12px;color:var(--muted)}.metric b{font-weight:600;overflow-wrap:anywhere}
.insight{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;background:color-mix(in srgb,var(--accent) 6%,var(--paper));border-radius:13px;padding:12px 14px}
.insight b{display:block;overflow-wrap:anywhere;font-weight:600}.insight svg{width:35px;height:35px;stroke:var(--accent);stroke-width:1.55;fill:none;stroke-linecap:round;stroke-linejoin:round}
#timeout{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#timeout label{flex:1;min-width:94px}#timeout small{display:block}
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
function lightState(h, e, t) {
  return (
    { dark: t("暗", "Dark"), light: t("亮", "Bright") }[
      e.state.toLowerCase()
    ] ||
    h.formatEntityState?.(e) ||
    e.state
  );
}
const live = (e) => !!e && !["unavailable", "unknown", ""].includes(e.state);
const field = (id) =>
  `<div class="metric" id="${id}"><span></span><b></b></div>`;
function layout(product, kind) {
  return {
    css,
    art: illustration(product),
    metrics: ["battery", "light", "tamper", "firmware"].map(field).join(""),
    body: `
 <div class="insight"><div><small></small><b></b></div><svg viewBox="0 0 40 40" aria-hidden="true">${icons[kind]}</svg></div>
 <form id="timeout" hidden><label for="delay"><span></span><small></small></label><input id="delay" type="number" required><button></button></form>
 <div role="alert" hidden></div>`,
  };
}
class SensorCard extends DeviceCard {
  getCardSize() {
    return 6;
  }
  constructor() {
    super();
    this.$("#timeout").onsubmit = (e) => {
      e.preventDefault();
      this.applyDelay();
    };
  }
  setConfig(config) {
    if (config.device !== undefined && typeof config.device !== "string")
      throw Error("Invalid device ID");
    if (config.device !== this.deviceId) {
      this.deviceId = config.device;
      this.pending = null;
      this.lastValue = null;
      this.problem = "";
      this.entries = null;
    }
    this.render();
  }
  set hass(h) {
    const prev = this._hass;
    this._hass = h;
    if (
      prev &&
      prev.entities === h.entities &&
      prev.devices === h.devices &&
      prev.areas === h.areas &&
      prev.language === h.language &&
      prev.locale === h.locale &&
      prev.connection === h.connection &&
      prev.user === h.user &&
      this.entries?.every(
        (e) => prev.states[e.entity_id] === h.states[e.entity_id],
      )
    )
      return;
    this.render();
  }
  async applyDelay() {
    const h = this._hass,
      input = this.$("#delay"),
      e = this.delay;
    if (
      this.preview ||
      this.inactive ||
      this.pending ||
      !this.isConnected ||
      !live(e) ||
      !input.checkValidity() ||
      input.disabled ||
      h.connection?.connected === false ||
      h.entities[e.entity_id]?.device_id !== this.deviceId
    )
      return;
    const job = (this.pending = {});
    this.problem = "";
    this.render();
    try {
      await h.callService("number", "set_value", {
        entity_id: e.entity_id,
        value: input.valueAsNumber,
      });
    } catch (err) {
      if (this.pending === job) this.problem = err.message || String(err);
    } finally {
      if (this.pending === job) {
        this.pending = null;
        this.lastValue = null;
        this.render();
      }
    }
  }
  renderDevice(active) {
    const h = this._hass,
      d = h.devices?.[this.deviceId],
      lang = chinese(h) ? 0 : 1,
      t = (zh, en) => (lang ? en : zh);
    const { product, kind } = this.constructor;
    const button = kind === "button",
      contact = kind === "contact";
    this.$("h2").textContent =
      d?.name_by_user || names[product === "SNZB-01M" ? "quad" : kind][lang];
    if (
      this.registry !== h.entities ||
      this.deviceEntry !== d ||
      !this.entries
    ) {
      this.deviceEntry = d;
      this.registry = h.entities;
      this.entries = Object.values(h.entities || {}).filter(
        (e) =>
          d &&
          e.device_id === d.id &&
          !e.disabled_by &&
          e.platform === transport(d),
      );
    }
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
    const battery = by("sensor", "battery"),
      tamper = by("binary_sensor", "tamper");
    const lux = by("sensor", "illuminance"),
      ambient =
        lux || byKey("sensor", "illumination", "last_illumination_state");
    const events = states
      .filter((e) => e.entity_id.startsWith("event.") && live(e))
      .sort((a, b) => b.state.localeCompare(a.state));
    const status = this.$(".status"),
      known =
        h.connection?.connected !== false &&
        (button
          ? states.some((e) => e.state !== "unavailable")
          : ["on", "off"].includes(binary?.state));
    const on = binary?.state === "on";
    status.dataset.state = known ? (button || !on ? "ready" : "active") : "";
    status.textContent = !known
      ? t("不可用", "Unavailable")
      : button
        ? t("待命", "Ready")
        : contact
          ? on
            ? t("打开", "Open")
            : t("关闭", "Closed")
          : kind === "presence"
            ? on
              ? t("有人", "Occupied")
              : t("无人", "Clear")
            : on
              ? t("有移动", "Motion")
              : t("无移动", "Clear");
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
    const metric = (key, label, value, show) => {
      const row = this.$("#" + key);
      row.hidden = !show;
      row.querySelector("span").textContent = label;
      row.querySelector("b").textContent = value || "—";
    };
    metric(
      "battery",
      t("电量", "Battery"),
      live(battery)
        ? battery.state + (battery.attributes.unit_of_measurement || "%")
        : "",
      !!battery,
    );
    metric(
      "light",
      t("光照", "Light"),
      live(ambient)
        ? lux
          ? `${lux.state} lx`
          : lightState(h, ambient, t)
        : "",
      !!ambient,
    );
    metric(
      "tamper",
      t("防拆", "Tamper"),
      live(tamper)
        ? tamper.state === "on"
          ? t("已触发", "Triggered")
          : t("正常", "Normal")
        : "",
      !!tamper,
    );
    metric(
      "firmware",
      t("固件", "Firmware"),
      d?.sw_version,
      !!d?.sw_version || (!battery && !ambient && !tamper),
    );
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
    this.$(".insight b").textContent = button
      ? recent
        ? `${recent.attributes.friendly_name || recent.entity_id} · ${eventName(h, recent, t)} · ${formatted}`
        : t("暂无事件记录", "No reported presses")
      : formatted;
    this.delay = byKey(
      "number",
      "presence_detection_timeout",
      "pir_o_to_u_delay",
      "ultrasonic_o_to_u_delay",
      "motion_timeout",
      "occupancy_timeout",
    );
    const form = this.$("#timeout"),
      e = this.delay;
    form.hidden = !e;
    if (e) {
      const input = this.$("#delay"),
        attrs = e.attributes;
      for (const k of ["min", "max", "step"])
        input[k] = attrs[k] ?? (k === "step" ? "any" : "");
      if (e !== this.lastValue) {
        this.lastValue = e;
        input.value = live(e) ? e.state : "";
      }
      form.querySelector("span").textContent = t("无人延时", "Clear delay");
      form.querySelector("small").textContent =
        [attrs.min, attrs.max].filter((x) => x != null).join(" – ") +
        " " +
        (attrs.unit_of_measurement || "s");
      form.querySelector("button").textContent = t("应用", "Apply");
      form.querySelector("button").disabled = input.disabled =
        !live(e) ||
        this.preview ||
        !!this.pending ||
        h.connection?.connected === false;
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
    `zha-lab-${product.replace("-", "").toLowerCase()}-card`,
    ProductCard,
    { name: `${product} · ${en}`, description: `${zh} · ${en}`, preview: true },
  );
}
