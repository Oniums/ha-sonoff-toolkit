import { catalog, generic, quickControl } from "./catalog.js";
import { catalogId, entityLabel, transport } from "./identity.js";
import {
  describe,
  awaitResponse,
  profilesPending,
  groups,
  entityGroup,
  requestProfiles,
  showTypeIcon,
} from "./zigbee.js";
import {
  capabilities,
  controlsStyle,
  renderControls,
  serviceData,
} from "./controls.js";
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
#main section{display:grid;gap:6px;min-width:0}#main section+section{margin-top:10px}
#main h3{margin:0;font-size:13px;color:var(--muted);font-weight:600}
#triggers button{font:inherit;min-height:40px;padding:6px 12px;color:var(--blue);border:1px solid var(--line);background:var(--paper);border-radius:10px;cursor:pointer}
#triggers div{display:flex;flex-wrap:wrap;gap:6px;font-size:13px;overflow-wrap:anywhere}
#triggers span{margin-top:6px;padding:5px 10px;border-radius:10px;background:color-mix(in srgb,var(--blue) 8%,var(--paper))}
`;

// Keep native more-info available for the full set of HA controls.
class EntityCard extends DeviceCard {
  static layout = {
    css: css + inchingStyle + controlsStyle,
    art: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="6" width="30" height="36" rx="9"/><circle cx="24" cy="28" r="3"/><path d="M15 18q9-10 18 0m-14 4q5-6 10 0"/></svg>',
    body:
      '<div class="rows" id="main"></div><div id="triggers" hidden><button type="button"></button><div role="status"></div></div><details id="config"><summary></summary><div class="rows"></div></details>' +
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
    this.triggerTask = null;
    this.$("#triggers").hidden = true;
    this.$("#triggers div").replaceChildren();
    this.$("#main").replaceChildren();
    for (const row of this.rows.values()) row.remove();
    this.rows.clear();
    this.pending.clear();
    this.$(".problem").hidden = true;
    this.$("#config").open = this.$("#diagnostic").open = false;
  }
  cancel() {
    this.clearSelection();
  }
  async loadTriggers() {
    if (
      !this.canManage() ||
      this.triggerTask ||
      !this._hass.callWS ||
      this.$("#triggers").hidden
    )
      return;
    const h = this._hass,
      id = this.deviceId,
      task = {};
    this.triggerTask = task;
    const output = this.$("#triggers div");
    const t = (zh, en) => localize(h, zh, en);
    output.textContent = t("读取中…", "Loading…");
    try {
      const results = await awaitResponse(
        h.callWS({
          type: "device_automation/trigger/list",
          device_id: id,
        }),
      );
      if (this.triggerTask !== task || !this.canManage()) return;
      const domain = transport(h.devices[id]);
      const labels = new Set(
        (results || [])
          .filter(
            (r) =>
              r.device_id === id &&
              r.domain === domain &&
              typeof r.type === "string",
          )
          .map((r) => [r.subtype, r.type].filter(Boolean).join(" · ")),
      );
      output.replaceChildren();
      for (const label of labels) {
        const text = document.createElement("span");
        text.textContent = label;
        output.append(text);
      }
      if (!labels.size)
        output.textContent = t(
          "HA 未提供设备触发器。",
          "No device triggers reported by HA.",
        );
    } catch {
      if (this.triggerTask === task)
        output.textContent = t(
          "读取失败，请重试。",
          "Could not load triggers. Try again.",
        );
    } finally {
      if (this.triggerTask === task) this.triggerTask = null;
    }
  }
  actions(ref, e) {
    const h = this._hass,
      d = h.devices[this.deviceId];
    if (catalogId(d)) {
      return quickControl(this.group, ref)
        ? [
            {
              key: "toggle",
              type: "toggle",
              action: e.state === "on" ? "turn_off" : "turn_on",
            },
          ]
        : [];
    }
    if (transport(d) === "zha" && profilesPending(h)) return [];
    return capabilities(h, ref, e, this.profile, (zh, en) =>
      localize(h, zh, en),
    );
  }
  async send(row, key, raw) {
    const id = row.dataset.entity;
    const h = this._hass,
      ref = h.entities[id],
      entity = h.states[id];
    if (
      !ref ||
      !this.canControl(entity) ||
      this.rows.get(id) !== row ||
      !row.isConnected ||
      row.ref !== ref ||
      this.pending.has(id) ||
      ["unknown", "", "unavailable"].includes(entity.state) ||
      (key === "toggle" && !["on", "off"].includes(entity.state))
    )
      return;
    const command = this.actions(ref, entity).find((c) => c.key === key);
    const data = serviceData(command, raw);
    if (!data) return;
    const task = {};
    this.pending.set(id, task);
    this.$(".problem").hidden = true;
    this.renderDevice(true);
    try {
      await awaitResponse(
        h.callService(id.split(".")[0], command.action, {
          entity_id: id,
          ...data,
        }),
      );
    } catch {
      if (this.pending.get(id) === task) {
        const error = this.$(".problem");
        error.textContent = localize(
          this._hass,
          "操作失败或超时，请检查设备状态和权限。",
          "Action unconfirmed. Check availability and permissions.",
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
  row(ref) {
    const id = ref.entity_id,
      previous = this.rows.get(id);
    if (previous?.ref === ref) return previous;
    // A reused entity_id must never inherit an unfinished input or response.
    if (previous) {
      previous.remove();
      this.pending.delete(id);
    }
    const row = document.createElement("div");
    row.ref = ref;
    row.className = "entity";
    row.dataset.entity = id;
    row.innerHTML =
      '<button type="button" class="info"><span></span><b></b></button><button type="button" class="toggle" role="switch" hidden></button><div class="extras"></div>';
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
    row.querySelector(".toggle").onclick = () => this.send(row, "toggle");
    this.rows.set(id, row);
    return row;
  }
  // The sidebar can change picture preferences without updating HA states.
  refreshPicture() {
    const d = this.inactive ? null : this._hass.devices?.[this.deviceId];
    const header = this.$("header");
    showDeviceImage(header, this.lastModel || generic, d, this._hass);
    if (d && !this.lastModel) showTypeIcon(header, this.group);
  }
  renderDevice(active) {
    const h = this._hass,
      d = active ? h.devices[this.deviceId] : null;
    const id = d && catalogId(d),
      item = catalog.get(id);
    const t = (zh, en) => localize(h, zh, en);
    const title = t("设备实体", "Device entities");
    if (
      id !== this.lastModel ||
      this.admin !== h.user?.is_admin ||
      this.platform !== transport(d)
    )
      this.clearSelection();
    this.platform = transport(d);
    this.admin = h.user?.is_admin;
    this.lastModel = id;
    if (d && !item && transport(d) === "zha") requestProfiles(this);
    this.profile = d && !item ? describe(h, d, this.entries) : null;
    this.group = item?.group || this.profile?.group;
    this.$(".kicker").textContent = item
      ? [d.manufacturer, id].join(" · ")
      : [d?.manufacturer, d?.model_id || d?.model]
          .filter(Boolean)
          .join(" · ") || "Zigbee";
    this.$(".title").textContent =
      d?.name_by_user ||
      (item
        ? t(item.zh, item.en)
        : d
          ? d.name || t(...groups[this.group])
          : title);
    this.refreshPicture();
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
    if (item) showInching(this, d);
    else if (!this.$("#inching").hidden) resetInching(this);
    const triggers = this.$("#triggers");
    triggers.hidden =
      !!item ||
      !this.canManage() ||
      !h.callWS ||
      !(
        this.profile.roles.has("remote") ||
        this.profile.kinds.has("remote") ||
        !this.profile.kinds.size
      );
    triggers.firstChild.textContent = t(
      "查看设备触发器",
      "View device triggers",
    );
    triggers.firstChild.onclick = () => this.loadTriggers();
    const visible = new Set();
    for (const ref of this.entries) {
      const key = ref.entity_id,
        e = h.states[key];
      if (key.startsWith("update.") || !e) continue;
      visible.add(key);
      const row = this.row(ref),
        info = row.firstChild,
        action = row.querySelector(".toggle");
      let target =
        category(ref, e) === "main"
          ? this.$("#main")
          : this.$("#" + category(ref, e) + " .rows");
      if (!item && target.id === "main") {
        const kind = entityGroup(ref, e);
        let section = target.querySelector('section[data-kind="' + kind + '"]');
        if (!section) {
          section = document.createElement("section");
          section.dataset.kind = kind;
          section.append(document.createElement("h3"));
          target.append(section);
        }
        section.firstChild.textContent = t(...groups[kind]);
        section.firstChild.hidden =
          this.profile.kinds.size < 2 && kind === this.group;
        target = section;
      }
      if (row.parentNode !== target) target.append(row);
      const label = entityLabel(h, e);
      info.title = key;
      info.firstChild.textContent = label;
      info.lastChild.textContent =
        e.state === "unavailable"
          ? t("不可用", "Unavailable")
          : e.state === "unknown"
            ? t("未知", "Unknown")
            : (key.startsWith("event.") && e.attributes.event_type) ||
              h.formatEntityState?.(e) ||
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
      if (
        !item &&
        key.startsWith("climate.") &&
        Number.isFinite(e.attributes.current_temperature) &&
        !["unknown", "unavailable"].includes(e.state)
      )
        info.lastChild.textContent +=
          " · " +
          e.attributes.current_temperature +
          (h.config?.unit_system?.temperature || "");
      info.disabled = !this.canControl(e);
      const options = this.actions(ref, e);
      action.hidden = !options.some((c) => c.type === "toggle");
      renderControls(
        row,
        options,
        info.disabled ||
          this.pending.has(key) ||
          ["", "unknown", "unavailable"].includes(e.state),
        (name, value) => this.send(row, name, value),
      );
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
    for (const section of this.$("#main").querySelectorAll("section"))
      if (section.childElementCount === 1) section.remove();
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
    note.textContent =
      this.group === "remote"
        ? t(
            "暂无按键记录，可在 HA 中设置自动化。",
            "No button history. Set up an automation in HA.",
          )
        : t(
            "当前没有可显示的实体。请检查 HA 中的实体和设备可用性。",
            "No entities to show. Check the device and enabled entities in HA.",
          );
  }
}
register(generic, "sonoff-toolkit-entities-card", EntityCard, {
  name: "Toolkit for SONOFF · Zigbee 通用设备实体 / Device entities",
  description:
    "按设备选择 ZHA 或 Zigbee2MQTT 实体 · Choose a device for its HA entities",
  preview: false,
});
