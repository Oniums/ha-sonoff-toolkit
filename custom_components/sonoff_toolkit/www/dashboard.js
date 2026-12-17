import { inventory } from "./inventory.js";
import { MembershipElement, products } from "./shared.js";
import "./entity-card.js";
import { chinese, transport, cardKey } from "./identity.js";
import "./sensor-cards.js";
import "./snzb09p-card.js";
import "./snzb06p24-card.js";
const type = "sonoff-toolkit-devices";
const gap = 16;
const rowHeight = 4;
class DeviceList extends MembershipElement {
  cards = new Map();
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
 :host{display:block;min-width:0}:host([hidden]),[hidden]{display:none!important}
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
  setConfig() {}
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
  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    this.connectFeed();
    if (prev?.devices !== hass.devices || prev?.language !== hass.language)
      this.render();
    else {
      for (const card of this.cards.values()) card.hass = hass;
      this.inventory?.();
    }
  }
  render() {
    const h = this._hass;
    if (!h) return;
    // Preserve in-progress forms and learning timers when an unrelated device changes.
    for (const [id, card] of this.cards) {
      const d = h.devices?.[id];
      if (
        this.suspended ||
        !transport(d) ||
        d.disabled_by ||
        products.get(cardKey(d)) !== card.localName ||
        this.left.has(id)
      ) {
        this.observer?.unobserve(card);
        card.remove();
        this.cards.delete(id);
      }
    }
    for (const d of Object.values(h.devices || {})) {
      const tag = products.get(cardKey(d));
      if (
        this.suspended ||
        !tag ||
        !transport(d) ||
        d.disabled_by ||
        this.left.has(d.id)
      )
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
