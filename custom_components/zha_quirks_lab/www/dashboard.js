import { MembershipElement, products } from "./shared.js";
import { chinese, transport, model } from "./identity.js";
import "./sensor-cards.js";
import "./snzb09p-card.js";
import "./snzb06p24-card.js";
const type = "zha-lab-devices";
class DeviceList extends MembershipElement {
  cards = new Map();
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
 :host{display:block;min-width:0}:host([hidden]),[hidden]{display:none!important}
 main{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,345px),1fr));align-items:start}
 main>*{min-width:0}
 :host([panel]) main>*:only-child{max-width:490px;width:100%;justify-self:center}
 :host([panel]) main:has(>:nth-child(2):last-child){max-width:940px;margin:auto}
 p{color:var(--secondary-text-color,#56667c);text-align:center;padding:28px;line-height:1.7;background:var(--card-background-color,#fff);border-radius:16px}
 </style><main></main><p hidden></p>`;
    this.grid = this.shadowRoot.querySelector("main");
  }
  setConfig() {}
  getCardSize() {
    return Math.max(1, this.cards.size * 7);
  }
  getGridOptions() {
    return { columns: "full", rows: "auto" };
  }
  set preview(value) {
    this._preview = value;
    this.render();
  }
  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    this.connectFeed();
    if (prev?.devices !== hass.devices || prev?.language !== hass.language)
      this.render();
    else for (const card of this.cards.values()) card.hass = hass;
  }
  render() {
    const h = this._hass;
    if (!h) return;
    // Preserve in-progress forms and learning timers when an unrelated device changes.
    for (const [id, card] of this.cards) {
      const d = h.devices?.[id];
      if (
        !transport(d) ||
        d.disabled_by ||
        products.get(model(d)) !== card.localName ||
        this.left.has(id)
      ) {
        card.remove();
        this.cards.delete(id);
      }
    }
    for (const d of Object.values(h.devices || {})) {
      const tag = products.get(model(d));
      if (!tag || !transport(d) || d.disabled_by || this.left.has(d.id))
        continue;
      let card = this.cards.get(d.id);
      if (!card) {
        card = document.createElement(tag);
        card.setConfig({ type: `custom:${tag}`, device: d.id });
        this.cards.set(d.id, card);
      }
      if (card.preview !== this._preview) card.preview = this._preview;
      card.hass = h;
      if (!card.parentNode) this.grid.append(card);
    }
    const empty = this.shadowRoot.querySelector("p");
    empty.hidden = !!this.cards.size;
    empty.textContent = chinese(h)
      ? "添加支持的 ZHA 或 Matter 设备后，卡片会自动出现在这里。"
      : "Pair a supported ZHA or Matter device to see it here.";
    this.visible(
      this.cards.size > 0 || this.hasAttribute("panel") || this._preview,
    );
  }
}

class LabPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
 :host{display:block;height:100%;overflow:auto;color:var(--primary-text-color);background:var(--primary-background-color)}
 header{display:flex;align-items:center;gap:8px;min-height:56px;padding:0 12px;background:var(--app-header-background-color,var(--card-background-color));color:var(--app-header-text-color,var(--primary-text-color));font-size:20px}
 zha-lab-devices{margin:auto;max-width:1240px;padding:clamp(10px,2vw,28px)}
 </style><header><ha-menu-button></ha-menu-button>ZHA Quirks Lab</header><zha-lab-devices panel></zha-lab-devices>`;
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
  customElements.define(type, DeviceList);
  customElements.define("zha-lab-panel", LabPanel);
  (window.customCards ??= []).push({
    type,
    name: "ZHA Quirks Lab · 自动设备 / Auto devices",
    description: "自动显示支持的设备 · Show supported ZHA and Matter devices",
    preview: false,
  });
}
