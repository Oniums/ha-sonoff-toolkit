import { inventory } from "./inventory.js";
import { MembershipElement, products } from "./shared.js";
import "./entity-card.js";
import { chinese, transport, cardKey, catalogId, ieee } from "./identity.js";
import { requestProfiles } from "./zigbee.js";
import { localize } from "./locale.js";
import { onlinePictures, setOnlinePictures } from "./device-image.js";
import "./sensor-cards.js";
import "./snzb09p-card.js";
import "./snzb06p24-card.js";
const type = "sonoff-toolkit-devices";
const gap = 16;
const rowHeight = 4;
const scopes = [
  ["sonoff", "仅 SONOFF", "SONOFF only"],
  ["all", "全部 Zigbee", "All Zigbee"],
  ["other", "其他品牌", "Other brands"],
];
function scopePicker() {
  const select = document.createElement("select");
  select.id = "scope";
  for (const [key] of scopes) select.append(new Option("", key));
  return select;
}
function labelScope(h, select) {
  select.setAttribute("aria-label", localize(h, "设备范围", "Device scope"));
  scopes.forEach(
    ([, zh, en], index) => (select.options[index].text = localize(h, zh, en)),
  );
}
const validScope = (s) => (scopes.some(([key]) => key === s) ? s : "sonoff");
const scopeCss =
  "select#scope{min-height:42px;max-width:100%;padding:8px 14px;border-radius:12px;font:inherit;color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--divider-color,#ccd4dc)}";

// A dashboard saves its own choice in the card config. The sidebar uses a
// per-user browser preference so an opt-in never edits existing dashboards.
class ScopeEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML =
      `<style>${scopeCss}label{display:grid;gap:8px}</style><label><span></span></label>`;
    this.select = scopePicker();
    this.shadowRoot.querySelector("label").append(this.select);
    this.select.onchange = () => {
      this.config = { ...this.config, scope: this.select.value };
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          bubbles: true,
          composed: true,
          detail: { config: this.config },
        }),
      );
    };
  }
  setConfig(config) {
    this.config = config;
    this.select.value = validScope(config.scope);
  }
  set hass(h) {
    labelScope(h, this.select);
    this.shadowRoot.querySelector("span").textContent =
      this.select.getAttribute("aria-label");
  }
}
class DeviceList extends MembershipElement {
  cards = new Map();
  scope = "sonoff";
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
 :host{display:block;min-width:0}:host([hidden]),[hidden]{display:none!important}
 ${scopeCss}
 .scope{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;max-width:var(--limit);margin:0 auto 12px;font-size:14px}
 .pictures{display:flex;align-items:center;gap:8px;max-width:var(--limit);margin:0 auto 12px;font-size:14px;line-height:1.4;cursor:pointer}
 .pictures input{flex:none;width:18px;height:18px;accent-color:var(--primary-color)}
 .pictures small{display:block;color:var(--secondary-text-color,#56667c)}
 main{display:grid;gap:${gap}px;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));align-items:start}
 main>*{min-width:0}
 :host([panel]) main{margin:auto;max-width:var(--limit)}
 main.packed{grid-auto-rows:${rowHeight}px;row-gap:0}
 p{color:var(--secondary-text-color,#56667c);text-align:center;padding:28px;line-height:1.7;background:var(--card-background-color,#fff);border-radius:16px}
 </style><main></main><p hidden></p>`;
    this.grid = this.shadowRoot.querySelector("main");
    // Keep DOM order and focus intact. Resize each span as the card's content
    // changes so shorter columns can accept the next device immediately.
    if (window.ResizeObserver) {
      this.observer = new ResizeObserver((entries) => {
        for (const { target, contentRect } of entries) {
          if (target.parentNode !== this.grid || !contentRect.height) continue;
          const span = Math.ceil((contentRect.height + gap) / rowHeight);
          target.style.gridRowEnd = "span " + span;
        }
        this.grid.classList.add("packed");
      });
    }
  }
  disconnectedCallback() {
    this.observer?.disconnect();
    super.disconnectedCallback();
  }
  static getConfigElement() {
    return document.createElement(type + "-editor");
  }
  setConfig(config) {
    this.scope = validScope(config?.scope);
    this.render();
  }
  updateScope(h) {
    if (!this.hasAttribute("panel")) return;
    if (!this.selector) {
      this.selector = scopePicker();
      const row = document.createElement("label");
      row.className = "scope";
      row.append(document.createElement("span"), this.selector);
      const pictures = document.createElement("label");
      pictures.className = "pictures";
      pictures.innerHTML =
        '<input type="checkbox" id="pictures"><span><span></span><small></small></span>';
      this.pictures = pictures.querySelector("input");
      this.pictures.onchange = () => {
        setOnlinePictures(this._hass, this.pictures.checked);
        for (const card of this.cards.values()) card.refreshPicture?.();
      };
      this.grid.before(row, pictures);
      this.selector.onchange = () => {
        this.scope = this.selector.value;
        if (this.storageKey)
          try {
            localStorage.setItem(this.storageKey, this.scope);
          } catch {
            /* Private browser storage can be disabled. */
          }
        this.inventory?.reset();
        this.render();
      };
    }
    const key = h.user?.id ? "sonoff-toolkit:scope:" + h.user.id : null;
    if (key !== this.storageKey) {
      this.storageKey = key;
      this.scope = "sonoff";
      if (key)
        try {
          this.scope = validScope(localStorage.getItem(key));
        } catch {
          /* Keep the original scope. */
        }
    }
    labelScope(h, this.selector);
    this.selector.value = this.scope;
    this.selector.previousElementSibling.textContent =
      this.selector.getAttribute("aria-label");
    const pictures = this.pictures.parentElement;
    pictures.hidden = this.scope === "sonoff" || !h.user?.id;
    this.pictures.checked = onlinePictures(h);
    pictures.querySelector("span span").textContent = localize(
      h,
      "加载其他品牌的设备图片",
      "Load pictures for other brands",
    );
    pictures.querySelector("small").textContent = localize(
      h,
      "匹配成功后从 GitHub 加载图片，GitHub 可见你的 IP 地址和设备型号。",
      "GitHub sees your IP address and the model of each matched device.",
    );
  }
  accepts(d) {
    if (!d || this.left.has(d.id) || this.suspended || !cardKey(d, this._hass))
      return false;
    if (this.scope === "sonoff") return !!catalogId(d);
    return (
      transport(d) !== "matter" &&
      (this.scope === "all" ||
        (!catalogId(d) &&
          !["SONOFF", "ITEAD", "EWELINK"].includes(
            d.manufacturer?.trim().toUpperCase(),
          )))
    );
  }
  getCardSize() {
    return Math.max(
      1,
      Math.ceil(this.grid.offsetHeight / 50) || this.cards.size * 7,
    );
  }
  getGridOptions() {
    return { columns: "full", rows: "auto" };
  }
  set preview(value) {
    this._preview = value;
    this.render();
  }
  get preview() {
    return this._preview;
  }
  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    this.connectFeed();
    if (
      prev?.devices !== hass.devices ||
      prev?.language !== hass.language ||
      prev?.user !== hass.user ||
      prev?.connection !== hass.connection ||
      this.online !== (hass.connection?.connected !== false)
    )
      this.render();
    else {
      for (const card of this.cards.values()) card.hass = hass;
      this.inventory?.();
    }
  }
  render() {
    const h = this._hass;
    if (!h) return;
    this.online = h.connection?.connected !== false;
    this.updateScope(h);
    if (
      this.scope !== "sonoff" &&
      Object.values(h.devices || {}).some(
        (d) => ieee(d) && !catalogId(d) && this.accepts(d),
      )
    )
      requestProfiles(this);
    // Preserve in-progress forms and learning timers when an unrelated device changes.
    for (const [id, card] of this.cards) {
      const d = h.devices?.[id];
      if (!this.accepts(d) || products.get(cardKey(d, h)) !== card.localName) {
        this.observer?.unobserve(card);
        card.remove();
        this.cards.delete(id);
      }
    }
    for (const d of Object.values(h.devices || {})) {
      if (!this.accepts(d)) continue;
      const tag = products.get(cardKey(d, h));
      if (!tag) continue;
      let card = this.cards.get(d.id);
      if (!card) {
        card = document.createElement(tag);
        card.setConfig({ type: `custom:${tag}`, device: d.id });
        this.cards.set(d.id, card);
      }
      if (card.preview !== this._preview) card.preview = this._preview;
      card.hass = h;
      if (!card.parentNode) this.grid.append(card);
      if (this.isConnected) this.observer?.observe(card);
    }
    this.style.setProperty(
      "--limit",
      Math.max(490, this.cards.size * (480 + gap) - gap) + "px",
    );
    if (this.hasAttribute("panel")) {
      this.inventory ??= inventory(this);
      this.inventory();
    }
    const empty = this.shadowRoot.querySelector("p");
    empty.hidden = !!this.cards.size;
    empty.textContent = this.suspended
      ? chinese(h)
        ? "等待集成连接，请检查集成是否已启用。"
        : "Waiting for Toolkit for SONOFF. Check that it is enabled."
      : this.scope !== "sonoff"
        ? localize(
            h,
            "此范围内没有匹配的 Zigbee 设备。",
            "No Zigbee devices in this scope.",
          )
        : chinese(h)
          ? "添加支持的 ZHA、Zigbee2MQTT 或 Matter 设备后，卡片会自动出现在这里。"
          : "Pair a supported ZHA, Zigbee2MQTT or Matter device to see it here.";
    this.visible(
      this.cards.size > 0 || this.hasAttribute("panel") || this._preview,
    );
  }
}

class ToolkitPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
 :host{display:block;height:100%;overflow:auto;color:var(--primary-text-color);background:var(--primary-background-color)}
 header{display:flex;align-items:center;gap:8px;min-height:56px;padding:0 12px;background:var(--app-header-background-color,var(--card-background-color));color:var(--app-header-text-color,var(--primary-text-color));font-size:20px}
 sonoff-toolkit-devices{margin:auto;padding:clamp(10px,2vw,28px)}
 </style><header><ha-menu-button></ha-menu-button>Toolkit for SONOFF</header><sonoff-toolkit-devices panel></sonoff-toolkit-devices>`;
  }
  set hass(hass) {
    this.shadowRoot.querySelector("ha-menu-button").hass = hass;
    this.shadowRoot.querySelector(type).hass = hass;
  }
  set narrow(v) {
    this.shadowRoot.querySelector("ha-menu-button").narrow = v;
  }
}
if (!customElements.get(type)) {
  customElements.define(type + "-editor", ScopeEditor);
  customElements.define(type, DeviceList);
  customElements.define("sonoff-toolkit-panel", ToolkitPanel);
  (window.customCards ??= []).push({
    type,
    name: "Toolkit for SONOFF · 自动设备 / Auto devices",
    description:
      "自动显示支持的设备 · Show supported ZHA, Zigbee2MQTT and Matter devices",
    preview: false,
  });
}
