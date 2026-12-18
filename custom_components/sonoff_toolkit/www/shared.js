import { showDeviceImage } from "./device-image.js";
import { generic } from "./catalog.js";
import { requestProfiles } from "./zigbee.js";
import { localize } from "./locale.js";
import {
  chinese,
  catalogId,
  ieee,
  candidates,
  deviceLabel,
  isDevice,
  identity,
  ownerDevice,
  physicalId,
} from "./identity.js";
import "./links.js";
import "./manager.js";
import {
  deviceEntries,
  markup,
  renderReadings,
  validReadings,
} from "./readings.js";
// One subscription per HA connection, including multiple dashboards in the same page.
const feeds = new WeakMap();
function watch(connection, listener) {
  if (!connection?.subscribeMessage) return;
  let feed = feeds.get(connection);
  if (!feed) {
    // A missing snapshot is not proof that every device is still paired.
    feed = { listeners: new Set(), ids: null };
    feeds.set(connection, feed);
    const subscribe = () => {
      feed.unsubscribe = connection
        .subscribeMessage(
          (ids) => {
            feed.ids = Array.isArray(ids) ? new Set(ids) : null;
            for (const notify of [...feed.listeners]) notify(feed.ids);
          },
          { type: "sonoff_toolkit/departures" },
        )
        .catch(() => {
          if (feeds.get(connection) !== feed) return;
          feed.ids = null;
          for (const notify of [...feed.listeners]) notify(null);
          // A transient error during startup must not require a dashboard reload.
          if (feed.listeners.size) {
            feed.delay = Math.min((feed.delay || 500) * 2, 30000);
            feed.retry = setTimeout(subscribe, feed.delay);
          }
        });
    };
    subscribe();
  }
  feed.listeners.add(listener);
  listener(feed.ids);
  return () => {
    feed.listeners.delete(listener);
    if (!feed.listeners.size) {
      clearTimeout(feed.retry);
      if (feeds.get(connection) === feed) feeds.delete(connection);
      feed.unsubscribe.then((stop) => stop?.()).catch(() => {});
    }
  };
}
class MembershipElement extends HTMLElement {
  connectedWhileHidden = true;
  left = new Set();
  connectedCallback() {
    this.connectFeed();
    this.render();
  }
  disconnectedCallback() {
    this.unwatch?.();
    this.connection = null;
    this.unwatch = null;
  }
  connectFeed() {
    const c = this._hass?.connection;
    if (!this.isConnected || this.connection === c) return;
    this.unwatch?.();
    this.connection = c;
    this.left = new Set();
    this.suspended = false;
    this.unwatch = watch(c, (ids) => {
      this.suspended = ids === null;
      this.left = ids ?? new Set();
      this.render();
    });
  }
  visible(show) {
    if (this.hidden === !show) return;
    this.hidden = !show;
    this.dispatchEvent(
      new CustomEvent("card-visibility-changed", { detail: { value: show } }),
    );
  }
}
const sharedStyle = `
.health{color:var(--ink);background:color-mix(in srgb,#df970b 12%,var(--paper));padding:7px 10px;font-size:12px;border-radius:8px;overflow-wrap:anywhere}
:host{display:block;min-width:0;--ink:var(--primary-text-color,#172842);--muted:var(--secondary-text-color,#586d83);--line:var(--divider-color,#e3eaf2);--paper:var(--card-background-color,#fff);--blue:color-mix(in srgb,var(--primary-color,#087ea3) 74%,var(--ink));--green:var(--success-color,#138563);--alarm:color-mix(in srgb,var(--error-color,#c43344) 78%,var(--ink));color:var(--ink);font:400 14px/1.5 var(--ha-font-family-body,system-ui,sans-serif);font-variant-numeric:tabular-nums}
*{box-sizing:border-box}
:host([hidden]),[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.hint{line-height:1.6;color:var(--muted);font-size:12px;overflow-wrap:anywhere}
ha-card:not(:defined){border:1px solid var(--line);border-radius:16px}
ha-card{display:block;container-type:inline-size;overflow:hidden;background:var(--ha-card-background,var(--paper));color:inherit}
.body{padding:clamp(14px,5cqi,24px);display:grid;grid-template-columns:minmax(0,1fr);gap:18px}
header.header{margin-inline-end:-8px;display:flex;align-items:center;gap:12px;flex-wrap:nowrap}
header .device{min-width:0;flex:1}
header .kicker{display:block;color:var(--muted);letter-spacing:.055em;font-size:11px;font-weight:550;margin-bottom:3px}
header h2{margin:0;font-size:18px;font-weight:650;line-height:1.4;overflow-wrap:anywhere}
header .device-meta{display:flex;align-items:center;margin-top:2px}
header.header .identity{min-width:0;font-size:12px;color:var(--muted);overflow-wrap:anywhere}
header.header .identity:empty{display:none}
header .favorite{flex:none;display:grid;place-items:center;width:30px;min-height:26px;margin:0;padding:0;border:0;border-radius:12px;background:none;cursor:pointer;color:var(--muted);font:inherit;font-size:18px;line-height:1}
header .favorite[aria-pressed=true]{color:#df970b}
header button#manage{display:grid;place-items:center;flex:none;color:var(--muted);min-height:38px;width:34px;margin-inline-start:-7px;padding:0;border:0;background:none;cursor:pointer;border-radius:18px}
header button#manage:hover,header .favorite:hover{background:color-mix(in srgb,currentColor 9%,transparent)}
header button#manage[hidden]{display:none}
@container(max-width:330px){header.header h2{font-size:15px}header.header .identity{font-size:11px}header.header .status{font-size:11px;gap:4px}}
header .status[hidden]{display:none}header .status{display:flex;align-items:center;flex:none;gap:8px;color:var(--muted);padding:6px 11px;border-radius:40px;font-size:13px;font-weight:600;background:color-mix(in srgb,currentColor 13%,var(--paper))}
header .status:before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
@container(max-width:365px){header.header{gap:7px}header .status{padding:5px 8px}header .kicker{font-size:10px}}
header .kicker{overflow-wrap:anywhere}
@container(max-width:415px){header:lang(en) .kicker{font-size:10px;letter-spacing:.02em}header:lang(en) .status{font-size:12px;padding-inline:8px;gap:5px}header:lang(en) h2{font-size:16px}}
header.header>:is(svg,img){object-fit:contain;width:42px;height:46px;flex:none;display:block;margin-inline:-3px;filter:drop-shadow(0 3px 2px #21487522)}
header .status{line-height:1.5}
header .status[data-state=ready],header .status[data-state=on]{color:color-mix(in srgb,var(--green) 70%,var(--ink))}
header .status[data-state=active],header .status[data-state=off]{color:color-mix(in srgb,var(--blue) 70%,var(--ink))}
header .status[data-state=alarm]{color:color-mix(in srgb,var(--alarm) 75%,var(--ink))}
header #manage svg{width:21px;height:21px}
.metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px;border-bottom:1px solid var(--line);padding-bottom:15px;margin-top:-2px;align-items:start}
.metrics[data-count="1"]{grid-template-columns:minmax(0,1fr)}
.metric{display:grid;grid-template-columns:17px max-content minmax(0,1fr);color:var(--muted);align-items:center;gap:6px;min-width:0}
.metric .label{font-size:12px}
.metric svg{width:17px;height:17px}
.metric b{font-size:14px;font-weight:600;overflow-wrap:anywhere;color:var(--ink);min-width:0;line-height:1.5}
.metric.warning b{color:var(--alarm)}
@container (min-width:640px){
 .metrics[data-count="3"]{grid-template-columns:repeat(3,minmax(0,1fr))}
}
@container (min-width:293px) and (max-width:455px){
 .metrics:lang(en) .metric{grid-template-columns:17px minmax(0,1fr);row-gap:3px}
 .metrics:lang(en) b{grid-column:1/-1}
}
@container (max-width:365px){
 .body{gap:15px}
 .metrics{gap:9px 10px;padding-bottom:13px}
 .metric{column-gap:4px}
 .metric b{font-size:13px}
 header.header>:is(svg,img){object-fit:contain;width:37px;height:42px}
 header.header h2{font-size:16px}
}
@container (min-width:293px) and (max-width:345px){
 .metrics .metric{grid-template-columns:17px minmax(0,1fr);row-gap:3px}
 .metrics .metric b{grid-column:1/-1}
}
@container (max-width:292px){
 header.header{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px}
 header .device{grid-column:2}
 header .status{grid-column:2/-1;grid-row:2;justify-self:start}
 header button#manage{grid-column:3;grid-row:1}
 .metrics{grid-template-columns:minmax(0,1fr)}
}
@container(max-width:218px){
 .metrics .metric{grid-template-columns:17px minmax(0,1fr)}
 .metrics .metric b{grid-column:1/-1}
}
`;
function header(product, art, presence = false) {
  return `<header class="header">${art}
 <div class="device"><small class="kicker">SONOFF · ${product}</small><h2 class="${presence ? "device-title" : "title"}"></h2>
 <div class="device-meta"><span class="identity"></span><button type="button" class="favorite" hidden></button></div></div>
 <span role="status" class="status" ${presence ? 'id="presence"' : ""}></span><button id="manage" type="button" aria-haspopup="dialog" hidden><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg></button></header>`;
}

class DeviceCard extends MembershipElement {
  constructor() {
    super();
    const {
      product,
      layout: { css, art, body, presence },
    } = this.constructor;
    this.attachShadow({ mode: "open" }).innerHTML =
      `<style>${css}\n${sharedStyle}</style>
 <ha-card><div class="body">
 ${header(product, art, presence)}
 <div class="health" hidden></div><div class="hint" id="hint" hidden></div>
 <div class="metrics">${markup}</div>
 ${body}
 <sonoff-toolkit-links></sonoff-toolkit-links>
 </div></ha-card>`;
    this.$ = (s) => this.shadowRoot.querySelector(s);
    showDeviceImage(this.$("header"), product);
    this.$("#manage").onclick = () => {
      if (!this.canManage() || this.manager?.isConnected) return;
      this.manager = document.createElement("sonoff-toolkit-manager");
      this.shadowRoot.append(this.manager);
      this.manager.open(this);
    };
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
      this.online === (h.connection?.connected !== false) &&
      prev.user === h.user &&
      this.entries?.every(
        (e) => prev.states[e.entity_id] === h.states[e.entity_id],
      )
    ) {
      // Forms may reference another device. Keep its states fresh even when
      // none of this card's own entities require a repaint.
      this.$("sonoff-toolkit-links").h = h;
      return;
    }
    this.render();
  }
  // Recheck the live registry at dispatch, including after a delayed action.
  canControl(entity) {
    const h = this._hass;
    const ref = h?.entities?.[entity?.entity_id];
    return !!(
      this.isConnected &&
      !this.inactive &&
      !this.preview &&
      !this.suspended &&
      !this.left.has(this.deviceId) &&
      h?.connection?.connected !== false &&
      isDevice(h?.devices?.[this.deviceId], this.constructor.product, h) &&
      ref &&
      !ref.disabled_by &&
      !h.devices[ref.device_id]?.disabled_by &&
      ownerDevice(h, ref.device_id)?.id === this.deviceId &&
      this.entries.includes(ref) &&
      h.states[entity.entity_id] === entity &&
      entity.state !== "unavailable"
    );
  }
  // Request tokens belong to the issuing session. A late reply must not
  // unlock a newer write, including one to the same entity after reconnect.
  clearPending() {
    if (this.pending instanceof Map) this.pending.clear();
    else this.pending = null;
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.clearPending();
  }
  get unconfirmed() {
    return localize(
      this._hass,
      "未确认操作结果，请先核对设备状态。",
      "Result unconfirmed. Check the device before trying again.",
    );
  }
  setPresence(element, state) {
    const value =
      this.online && ["on", "off"].includes(state) ? state : "unknown";
    element.dataset.state = value;
    const labels = chinese(this._hass)
      ? { on: "有人", off: "无人", unknown: "未知" }
      : { on: "Occupied", off: "Clear", unknown: "Unknown" };
    element.textContent = localize(this._hass, labels[value], labels[value]);
  }
  canManage() {
    const h = this._hass;
    return !!(
      this.isConnected &&
      !this.preview &&
      !this.inactive &&
      h?.user?.is_admin &&
      h.connection?.connected !== false &&
      !this.left.has(this.deviceId) &&
      isDevice(h.devices?.[this.deviceId], this.constructor.product, h)
    );
  }
  static getConfigElement() {
    return document.createElement(`${this.type}-editor`);
  }
  static getStubConfig(hass) {
    const list = candidates(hass, this.product);
    return list.length === 1 ? { device: list[0].id } : {};
  }
  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }
  set preview(value) {
    this._preview = value;
    this.render();
  }
  get preview() {
    return this._preview;
  }
  render() {
    if (!this._hass) return;
    this.connectFeed();
    const h = this._hass;
    const d = h.devices?.[this.deviceId];
    const active =
      !this.suspended &&
      isDevice(d, this.constructor.product, h) &&
      !this.left.has(this.deviceId);
    const address = active ? physicalId(d) : null;
    if (
      address !== this.address ||
      this.session !== h.connection ||
      this.account !== h.user?.id ||
      (this.online && h.connection?.connected === false)
    ) {
      this.clearPending();
      this.confirming = false;
      this.cancel?.();
      this.stopWaiting?.();
      this.drafts?.clear();
    }
    this.address = address;
    this.session = h.connection;
    this.account = h.user?.id;
    this.inactive = !active;
    this.online = h.connection?.connected !== false;
    this.entries = active ? deviceEntries(h, d) : [];
    this.$(".body").lang = chinese(h) ? "zh" : "en";
    renderReadings(this, active ? d : null);
    this.visible(!!this.preview || !this.deviceId || !h.devices || active);
    const label = this.$(".identity");
    label.textContent = active ? identity(h, d) : "";
    label.title = active ? physicalId(d) : "";
    const manage = this.$("#manage");
    manage.hidden = !active || !!this.preview || !h.user?.is_admin;
    manage.disabled = h.connection?.connected === false;
    manage.title = localize(h, "设备管理", "Manage device");
    manage.setAttribute("aria-label", manage.title);
    this.manager?.sync();
    const tools = this.$("sonoff-toolkit-links");
    tools.update(h, active && !this.preview ? d : null, this.left);
    if (!active || this.preview) {
      this.clearPending();
      this.confirming = false;
      this.cancel?.();
      this.stopWaiting?.();
    }
    this.renderDevice(active);
  }
}

class DeviceEditor extends MembershipElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML =
      `<style>:host{display:block}label{display:grid;gap:8px}select{max-width:100%;padding:10px;font:inherit;color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px}</style><label><span></span><select></select></label>`;
    this.select = this.shadowRoot.querySelector("select");
    this.select.onchange = () => {
      this.config = { ...this.config, device: this.select.value };
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: this.config },
          bubbles: true,
          composed: true,
        }),
      );
    };
  }
  setConfig(config) {
    this.config = config;
    this.render();
  }
  set hass(h) {
    const prev = this._hass;
    this._hass = h;
    this.connectFeed();
    if (
      prev?.devices !== h.devices ||
      prev?.areas !== h.areas ||
      prev?.language !== h.language ||
      prev?.user !== h.user ||
      prev?.connection !== h.connection
    )
      this.render();
  }
  render() {
    const h = this._hass;
    if (!h || !this.config) return;
    const zh = chinese(h);
    const list = candidates(h, this.constructor.product).filter(
      (d) => !this.left.has(d.id),
    );
    if (
      this.constructor.product === generic &&
      list.some((d) => ieee(d) && !catalogId(d))
    )
      requestProfiles(this);
    this.shadowRoot.querySelector("span").textContent = zh ? "设备" : "Device";
    const blank = list.length
      ? zh
        ? "请选择设备"
        : "Select a device"
      : zh
        ? "未找到匹配设备"
        : "No matching devices";
    const opts = list.map((d) => new Option(deviceLabel(h, d), d.id));
    if (this.config.device && !list.some((d) => d.id === this.config.device))
      opts.push(
        new Option(
          zh ? "设备已移除，请重新选择" : "Device removed. Select another.",
          this.config.device,
        ),
      );
    this.select.replaceChildren(new Option(blank, ""), ...opts);
    this.select.options[0].disabled = true;
    this.select.disabled = !list.length;
    this.select.value = this.config.device || "";
  }
}

const products = new Map();
function register(product, type, Card, metadata) {
  if (customElements.get(type)) return;
  if (
    !(Card.prototype instanceof DeviceCard) ||
    !Card.layout?.art ||
    "metrics" in Card.layout ||
    !validReadings(Card.layout.readings) ||
    !Card.layout.body ||
    !Card.prototype.renderDevice ||
    products.has(product)
  )
    throw Error(`Invalid card registration: ${product}`);
  Card.type = type;
  Card.product = product;
  products.set(product, type);
  customElements.define(
    `${type}-editor`,
    class extends DeviceEditor {
      static product = product;
    },
  );
  customElements.define(type, Card);
  (window.customCards ??= []).push({ type, ...metadata });
}
export { MembershipElement, DeviceCard, register, products };
