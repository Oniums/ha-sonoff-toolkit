import { catalog, generic, quickControl } from "./catalog.js";
import { model } from "./identity.js";
import { DeviceCard, register } from "./shared.js";
import { showDeviceImage } from "./device-image.js";
import { summarize } from "./inventory.js";
import { localize } from "./locale.js";
import {
  inchingMarkup,
  inchingStyle,
  resetInching,
  showInching,
} from "./inching.js";

const category = (ref, e) =>
  ["config", "diagnostic"].includes(ref.entity_category)
    ? ref.entity_category
    : (ref.entity_id.startsWith("sensor.") &&
          ["battery", "illuminance"].includes(e?.attributes.device_class)) ||
        (ref.entity_id.startsWith("binary_sensor.") &&
          e?.attributes.device_class === "tamper")
      ? "diagnostic"
      : "main";

const css = `
.rows{display:grid;gap:6px}.entity{display:flex;align-items:center;gap:8px;min-width:0}
.entity button{background:none;border:0;color:inherit;font:inherit;cursor:pointer;min-height:42px;border-radius:11px}
.entity button:disabled{cursor:default}
.entity button:not(:disabled):hover{background:color-mix(in srgb,var(--blue) 9%,var(--paper))}
.entity .info{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;flex:1;padding:8px;text-align:start;background:color-mix(in srgb,var(--blue) 5%,var(--paper))}
.info span,.info b{min-width:0;overflow-wrap:anywhere;line-height:1.35}
.info b{max-width:52%;color:var(--blue);text-align:end}
.info:disabled b{color:var(--muted)}
.entity .toggle{display:grid;place-items:center;flex:none;width:46px;padding:0}
.toggle:before,.toggle:after{content:"";grid-area:1/1;border-radius:20px}
.toggle:before{width:36px;height:22px;background:var(--muted)}
.toggle:after{width:16px;height:16px;transform:translateX(-7px);background:var(--paper);transition:transform .15s}
.toggle[aria-checked=true]:before{background:var(--blue)}
.toggle[aria-checked=true]:after{transform:translateX(7px)}
.toggle:disabled{opacity:.45}
summary{cursor:pointer;color:var(--muted);font-weight:550;padding-block:6px}
details{border-top:1px solid var(--line);padding-top:7px}
.note{color:var(--muted);font-size:12px;line-height:1.6;overflow-wrap:anywhere}
.problem{color:var(--alarm)}
`;

// Use native HA dialogs for ranges, curtains, valves and climate modes. Such
// controls must follow the entity's supported features, units and permissions.
class EntityCard extends DeviceCard {
  static layout = {
    css: css + inchingStyle,
    art: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="6" width="30" height="36" rx="9"/><circle cx="24" cy="28" r="3"/><path d="M15 18q9-10 18 0m-14 4q5-6 10 0"/></svg>',
    body:
      '<div class="rows" id="main"></div><details id="config"><summary></summary><div class="rows"></div></details>' +
      inchingMarkup +
      '<details id="diagnostic"><summary></summary><div class="rows"></div></details><div class="note" role="status" hidden></div><div class="problem" role="alert" hidden></div>',
  };
  rows = new Map();
  pending = new Map();
  getCardSize() {
    return 5 + this.rows.size;
  }
  setConfig(config) {
    if (config.device !== undefined && typeof config.device !== "string")
      throw Error("Invalid device ID");
    if (this.deviceId !== config.device) {
      this.deviceId = config.device;
      this.manager?.close();
      this.clearSelection();
    }
    this.render();
  }
  clearSelection() {
    resetInching(this);
    for (const row of this.rows.values()) row.remove();
    this.rows.clear();
    this.pending.clear();
    this.$(".problem").hidden = true;
    this.$("#config").open = this.$("#diagnostic").open = false;
  }
  cancel() {
    this.clearSelection();
  }
  async toggle(id) {
    const h = this._hass,
      ref = h.entities[id],
      entity = h.states[id];
    if (
      !ref ||
      !this.canControl(entity) ||
      !quickControl(this.group, ref) ||
      this.pending.has(id) ||
      !["on", "off"].includes(entity.state)
    )
      return;
    const task = {};
    this.pending.set(id, task);
    this.$(".problem").hidden = true;
    this.renderDevice(true);
    try {
      await h.callService(
        id.split(".")[0],
        entity.state === "on" ? "turn_off" : "turn_on",
        { entity_id: id },
      );
    } catch {
      if (this.pending.get(id) === task) {
        const error = this.$(".problem");
        error.textContent = localize(
          this._hass,
          "操作失败，请检查设备状态和权限。",
          "Could not switch. Check availability and permissions.",
        );
        error.hidden = false;
      }
    } finally {
      if (this.pending.get(id) === task) {
        this.pending.delete(id);
        this.render();
      }
    }
  }
  row(id) {
    if (this.rows.has(id)) return this.rows.get(id);
    const row = document.createElement("div");
    row.className = "entity";
    row.dataset.entity = id;
    row.innerHTML =
      '<button type="button" class="info"><span></span><b></b></button><button type="button" class="toggle" role="switch" hidden></button>';
    row.firstChild.onclick = () => {
      if (!this.canControl(this._hass.states[id]) || this.rows.get(id) !== row)
        return;
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          bubbles: true,
          composed: true,
          detail: { entityId: id },
        }),
      );
    };
    row.lastChild.onclick = () => {
      if (this.rows.get(id) === row) this.toggle(id);
    };
    this.rows.set(id, row);
    return row;
  }
  renderDevice(active) {
    const h = this._hass,
      d = active ? h.devices[this.deviceId] : null;
    const id = d && model(d),
      item = catalog.get(id);
    const t = (zh, en) => localize(h, zh, en);
    const title = t("设备实体", "Device entities");
    if (id !== this.lastModel) this.clearSelection();
    this.lastModel = id;
    this.group = item?.group;
    this.$(".kicker").textContent = item
      ? [d.manufacturer, id].join(" · ")
      : "SONOFF";
    this.$(".title").textContent =
      d?.name_by_user || (item ? t(item.zh, item.en) : title);
    showDeviceImage(this.$("header"), id || generic);
    const status = this.$(".status");
    status.hidden = !active;
    const hint = this.$("#hint");
    hint.hidden = !!active;
    hint.textContent = this.deviceId
      ? t("未找到匹配设备", "No matching device")
      : t("请选择设备", "Select a device");
    if (!active) {
      this.clearSelection();
      this.$(".note").hidden = true;
      return;
    }
    const { online, offline } = summarize(h, d);
    status.dataset.state = online ? "ready" : "unknown";
    status.textContent = online
      ? t("在线", "Online")
      : offline
        ? t("离线", "Offline")
        : t("未知", "Unknown");
    showInching(this, d);
    const visible = new Set();
    for (const ref of this.entries) {
      const key = ref.entity_id,
        e = h.states[key];
      if (key.startsWith("update.") || !e) continue;
      visible.add(key);
      const row = this.row(key),
        info = row.firstChild,
        action = row.lastChild;
      const target =
        category(ref, e) === "main"
          ? this.$("#main")
          : this.$("#" + category(ref, e) + " .rows");
      if (row.parentNode !== target) target.append(row);
      const label = e.attributes.friendly_name || ref.name || key;
      info.title = key;
      info.firstChild.textContent = label;
      info.lastChild.textContent =
        e.state === "unavailable"
          ? t("不可用", "Unavailable")
          : e.state === "unknown"
            ? t("未知", "Unknown")
            : h.formatEntityState?.(e) ||
              {
                on: t("开启", "On"),
                off: t("关闭", "Off"),
                open: t("打开", "Open"),
                closed: t("关闭", "Closed"),
                heat: t("制热", "Heating"),
              }[e.state] ||
              [e.state, e.attributes.unit_of_measurement]
                .filter(Boolean)
                .join(" ");
      info.disabled = !this.canControl(e);
      action.hidden = !quickControl(this.group, ref);
      action.disabled =
        action.hidden ||
        info.disabled ||
        this.pending.has(key) ||
        !["on", "off"].includes(e.state);
      action.setAttribute("aria-label", label);
      action.setAttribute("aria-checked", String(e.state === "on"));
    }
    for (const [key, row] of this.rows)
      if (!visible.has(key)) {
        row.remove();
        this.rows.delete(key);
        this.pending.delete(key);
      }
    this.$("#main").hidden = !this.$("#main").childElementCount;
    for (const [part, caption] of [
      ["config", t("配置", "Configuration")],
      ["diagnostic", t("诊断", "Diagnostics")],
    ]) {
      const block = this.$("#" + part),
        count = block.lastChild.childElementCount;
      block.hidden = !count;
      block.firstChild.textContent = caption + " · " + count;
    }
    const note = this.$(".note");
    note.hidden = !!visible.size;
    note.textContent = t(
      "当前没有可显示的实体。请检查 HA 中的实体和设备可用性。",
      "No entities to show. Check the device and enabled entities in HA.",
    );
  }
}
register(generic, "sonoff-toolkit-entities-card", EntityCard, {
  name: "SONOFF · 设备实体 / Device entities",
  description:
    "按设备选择 ZHA 或 Zigbee2MQTT 实体 · Choose a device for its HA entities",
  preview: false,
});
