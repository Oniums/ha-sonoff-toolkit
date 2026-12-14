// SNZB-09P dashboard card, distributed with ZHA Quirks Lab.
(function registerCard() {
  const type = "zha-lab-snzb09p-card";
  if (customElements.get(type)) return;

  const fields = {
    alarm_active: "switch",
    alarm_sound_enable: "switch",
    alarm_light_enable: "switch",
    alarm_sound_type: "select",
    alarm_volume_level: "select",
    alarm_duration: "number",
    external_power: "binary_sensor",
    tamper: "binary_sensor",
    battery: "sensor",
  };
  const labels = {
    en: {
      device: "Device",
      model: "Indoor siren",
      choose: "Select an SNZB-09P",
      missing: "No ZHA SNZB-09P found.",
      idle: "Standby",
      active: "Alarm active",
      unavailable: "Unavailable",
      pick: "Select an SNZB-09P in the card editor.",
      check:
        "Check that the 09P entities are enabled and the device is online.",
      start: "Start alarm",
      stop: "Stop alarm",
      confirm: "Sound the alarm?",
      yes: "Start now",
      cancel: "Cancel",
      battery: "Battery",
      power: "Power",
      plugged: "External",
      portable: "Battery",
      tamper: "Tamper",
      closed: "Normal",
      opened: "Triggered",
      settings: "Alarm settings",
      tone: "Tone",
      volume: "Volume",
      duration: "Duration (s)",
      apply: "Apply",
      sound: "Sound",
      light: "Light",
      error: "Action failed",
      working: "Sending…",
      renamed: "Configured device unavailable",
    },
    zh: {
      device: "设备",
      model: "声光报警器",
      choose: "选择一台 SNZB-09P",
      missing: "未找到通过 ZHA 配对的 SNZB-09P。",
      idle: "待机",
      active: "报警中",
      unavailable: "不可用",
      pick: "请在卡片编辑器中选择一台 SNZB-09P。",
      check: "请检查设备是否在线，以及 09P 对应实体是否已启用。",
      start: "启动报警",
      stop: "停止报警",
      confirm: "确认让这台设备响铃？",
      yes: "确认启动",
      cancel: "取消",
      battery: "电量",
      power: "供电",
      plugged: "外部电源",
      portable: "电池",
      tamper: "防拆",
      closed: "正常",
      opened: "已触发",
      settings: "报警设置",
      tone: "音色",
      volume: "音量",
      duration: "时长（秒）",
      apply: "应用",
      sound: "报警声",
      light: "报警灯",
      error: "操作失败",
      working: "正在发送…",
      renamed: "所选设备不可用",
    },
  };
  const strings = (hass) =>
    /^zh/i.test(hass?.language || navigator.language) ? labels.zh : labels.en;
  const isSiren = (d) =>
    d?.model?.trim().toUpperCase() === "SNZB-09P" &&
    !d.disabled_by &&
    d.identifiers?.some(([domain]) => domain === "zha");
  const nameOf = (d) => d?.name_by_user || d?.name || "SNZB-09P";
  const candidates = (hass) =>
    Object.values(hass?.devices || {})
      .filter(isSiren)
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const available = (state) =>
    state && !["unknown", "unavailable"].includes(state.state);
  const binary = (state) => state && ["on", "off"].includes(state.state);
  const icon = (name) =>
    `<ha-icon icon="mdi:${name}" aria-hidden="true"></ha-icon>`;
  // A self-contained side view of the housing, lens and perforated grille.
  const siren = `<svg class="siren" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <linearGradient id="case" x2="18%" y2="100%">
        <stop stop-color="#ccd9ed"/><stop offset=".23" stop-color="#fff"/>
        <stop offset=".58" stop-color="#eaf0fb"/><stop offset="1" stop-color="#aebfdc"/>
      </linearGradient>
      <linearGradient id="grille" x2="92%" y2="75%">
        <stop stop-color="#fff"/><stop offset=".52" stop-color="#f3f7fe"/><stop offset="1" stop-color="#d2ddec"/>
      </linearGradient>
      <linearGradient id="red" x2=".8" y2=".9">
        <stop stop-color="#c7303f"/><stop offset=".34" stop-color="#f46061"/>
        <stop offset=".55" stop-color="#d53640"/><stop offset="1" stop-color="#ab2432"/>
      </linearGradient>
    </defs>
    <path d="M44 5h12a40 45 0 0 1 0 90H44Z" fill="url(#case)" stroke="#b7c6dd" stroke-width="2"/>
    <g transform="translate(44 50) scale(.9 1)">
      <circle r="45" fill="url(#grille)" stroke="#c4d1e5" stroke-width="2"/>
      <circle class="lens" r="37.5" fill="none" stroke="url(#red)" stroke-width="8.5"/>
      <circle r="32" fill="url(#grille)" stroke="#d0d8e5"/>
      <g fill="none" stroke="#7e899c" stroke-linecap="round" stroke-width="1.9" stroke-dasharray=".1 4.9">
        <circle r="29" pathLength="190"/>
        <circle r="25" pathLength="165" transform="rotate(5)"/>
        <circle r="21" pathLength="140"/>
      </g>
      <circle r="18" fill="url(#red)"/>
      <text fill="white" y="2.4" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="6.8" letter-spacing="0">SONOFF</text>
    </g>
  </svg>`;
  const metrics = {
    battery:
      "M9 2h6M7 5h10q1 0 1 1v14q0 1-1 1H7q-1 0-1-1V6q0-1 1-1ZM9 12h6m-6 3h6m-6 3h6",
    power: "M9 3v5m6-5v5M6 8h12v4a6 6 0 0 1-12 0ZM12 18v4",
    tamper: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM12 7v5m0 3v.3",
  };
  const style = `
    :host{display:block;color:var(--primary-text-color,#172842);font:400 14px/1.5 var(--ha-font-family-body,system-ui,sans-serif);font-variant-numeric:tabular-nums;--paper:var(--card-background-color,#fff);--muted:var(--secondary-text-color,#586d83);--line:var(--divider-color,#e3eaf2);--alarm:var(--error-color,#c43344)}
    ha-card{display:block;container-type:inline-size;overflow:hidden;background:var(--ha-card-background,var(--paper));color:inherit}
    .body{padding:clamp(14px,5cqi,24px);display:grid;grid-template-columns:minmax(0,1fr);gap:18px}
    .header,.actions,.line,.switches,summary,.status,.metrics,.metric{display:flex;align-items:center;gap:10px}
    .header{gap:12px}
    .siren{flex:none;width:43px;height:45px;margin-inline:-3px;filter:drop-shadow(0 3px 2px #21487522)}
    .active .lens{stroke:#ff3540;filter:drop-shadow(0 0 4px #ff424b)}
    .device{min-width:0;flex:1}
    .kicker{display:block;color:var(--muted);letter-spacing:.055em;font-size:11px;font-weight:550;margin-bottom:3px}
    .title{margin:0;font-size:18px;font-weight:650;line-height:1.4;overflow-wrap:anywhere}
    .status{flex:none;gap:8px;color:var(--muted);padding:6px 11px;border-radius:40px;font-size:13px;font-weight:600;background:color-mix(in srgb,currentColor 13%,var(--paper))}
    .status:before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
    .idle .status{color:var(--success-color,#138563)}.active .status,.warn{color:var(--alarm)}
    .hint,.label{color:var(--muted);font-size:12px}
    .metrics{flex-wrap:wrap;gap:10px 18px;border-bottom:1px solid var(--line);padding-bottom:15px;margin-top:-2px}
    .metric{gap:6px}.metric svg{color:var(--muted);width:17px;height:17px;flex:none}.metric b{font-weight:600}
    @container (max-width:365px){.header{gap:7px}.status{padding:5px 8px}.kicker{font-size:10px}.metrics{gap:7px 12px}}
    @container (max-width:339px){.metrics{justify-content:space-between;gap:6px}.metric{gap:4px}.metric b{font-size:13px}}
    /* The battery icon and percent sign already identify the reading.
       Keep the full labels available to assistive technology on narrow cards. */
    @container (max-width:500px){
      .metrics:lang(en){justify-content:space-between;gap:6px}
      .metrics:lang(en) .metric{gap:4px}
      .metrics:lang(en) .label[data-label=battery]{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
    }
    @container (max-width:398px){
      .metrics:lang(en) .label[data-label=power]{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
    }
    @container (max-width:350px){
      .metrics:lang(en) .metric b{font-size:12px}
      .metrics:lang(en) .metric{gap:3px}
    }
    @container (max-width:310px){
      .metrics .metric{display:grid;grid-template-columns:auto 1fr}
      .metrics .metric b{grid-column:1/-1}
      .metrics:lang(en) .metric .label{position:static;clip-path:none;width:auto;height:auto}
      .status{font-size:12px;gap:5px}.title{font-size:16px}
    }
    button,select,input{font:inherit;color:inherit}
    button,select,input[type=number]{box-sizing:border-box;border:1px solid var(--divider-color,#d1d8d8);background:var(--card-background-color,#fff);border-radius:9px;min-height:40px;padding:6px 11px}
    button{cursor:pointer;font-weight:600}button:disabled,select:disabled,input:disabled{cursor:default;opacity:.55}
    .actions{flex-wrap:wrap}.actions button{min-height:42px}.stop,.yes{color:var(--text-primary-color,white);background:var(--error-color,#ae3035);border-color:transparent}
    details{border-top:1px solid var(--divider-color,#dde1df);padding-top:9px}summary{min-height:36px;cursor:pointer;justify-content:space-between;font-weight:600;list-style:none}
    summary::-webkit-details-marker{display:none}summary ha-icon{--mdc-icon-size:18px}details[open] summary ha-icon{transform:rotate(180deg)}
    .settings{display:grid;gap:13px;margin-top:12px}.line{justify-content:space-between;flex-wrap:wrap}.line select,.line input{min-width:0;max-width:100%}
    .line select{width:58%}.line input{width:5rem}.switches{flex-wrap:wrap;gap:18px}.switches label{display:flex;align-items:center;min-height:36px;gap:5px;cursor:pointer}
    input[type=checkbox]{width:18px;height:18px;accent-color:var(--primary-color,#15786f)}.error{color:var(--error-color,#ae3035);overflow-wrap:anywhere}
    [hidden]{display:none!important}:focus-visible{outline:2px solid var(--primary-color,#15786f);outline-offset:2px}
  `;

  class SirenCard extends HTMLElement {
    static getConfigElement() {
      return document.createElement(`${type}-editor`);
    }
    static getStubConfig(hass) {
      const devices = candidates(hass);
      return devices.length === 1 ? { device: devices[0].id } : {};
    }
    getCardSize() {
      return 4;
    }
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `<style>${style}</style><ha-card><div class="body">
        <header class="header">
          ${siren}
          <div class="device"><small class="kicker">SONOFF · SNZB-09P</small><h2 class="title"></h2></div>
          <span class="status" role="status"></span>
        </header>
        <div class="hint" hidden></div>
        <div class="metrics">${Object.entries(metrics)
          .map(
            ([id, path]) =>
              `<div class="metric">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>
                <span class="label" data-label="${id}"></span><b id="${id}"></b>
              </div>`,
          )
          .join("")}</div>
        <div class="actions"><span id="question" hidden></span><button id="alarm"></button><button id="cancel" hidden></button></div>
        <details><summary><span data-label="settings"></span>${icon("chevron-down")}</summary><div class="settings">
          <label class="line"><span data-label="tone"></span><select id="alarm_sound_type"></select></label>
          <label class="line"><span data-label="volume"></span><select id="alarm_volume_level"></select></label>
          <form class="line"><label for="alarm_duration" data-label="duration"></label><div><input id="alarm_duration" type="number" required> <button id="apply" type="submit"></button></div></form>
          <div class="switches"><label><input type="checkbox" id="alarm_sound_enable"><span data-label="sound"></span></label><label><input type="checkbox" id="alarm_light_enable"><span data-label="light"></span></label></div>
        </div></details><div class="error" role="alert" hidden></div></div></ha-card>`;
      this.$ = (selector) => this.shadowRoot.querySelector(selector);
      this.pending = new Set();
      this.$("#alarm").onclick = () => {
        const state = this.states.alarm_active;
        if (!binary(state)) return;
        if (state.state === "off" && !this.confirming) {
          this.confirming = true;
          this.render();
          this.$("#cancel").focus();
          return;
        }
        this.confirming = false;
        this.send(
          "alarm_active",
          state.state === "on" ? "turn_off" : "turn_on",
        );
      };
      this.$("#cancel").onclick = () => {
        this.confirming = false;
        this.render();
        this.$("#alarm").focus();
      };
      for (const key of ["alarm_sound_type", "alarm_volume_level"]) {
        this.$(`#${key}`).onchange = (e) =>
          this.send(key, "select_option", { option: e.target.value });
      }
      for (const key of ["alarm_sound_enable", "alarm_light_enable"]) {
        this.$(`#${key}`).onchange = (e) =>
          this.send(key, e.target.checked ? "turn_on" : "turn_off");
      }
      this.$("form").onsubmit = (e) => {
        e.preventDefault();
        const input = this.$("#alarm_duration");
        if (input.reportValidity())
          this.send("alarm_duration", "set_value", {
            value: input.valueAsNumber,
          });
      };
    }
    setConfig(config) {
      if (config.device !== undefined && typeof config.device !== "string")
        throw Error("Invalid device ID");
      if (config.device !== this.deviceId) {
        this.confirming = false;
        this.pending = new Set();
        this.error = "";
        this.registry = null;
        this.$("details").open = false;
      }
      this.deviceId = config.device;
      this.render();
    }
    set hass(value) {
      const previous = this._hass;
      this._hass = value;
      if (
        previous &&
        previous.language === value.language &&
        previous.locale === value.locale &&
        previous.entities === value.entities &&
        previous.devices === value.devices &&
        this.entries &&
        this.entries.every(
          (entry) =>
            previous.states[entry.entity_id] === value.states[entry.entity_id],
        )
      )
        return;
      this.render();
    }
    disconnectedCallback() {
      this.confirming = false;
    }
    connectedCallback() {
      this.render();
    }
    collect() {
      const hass = this._hass;
      if (this.registry !== hass.entities || !this.entries) {
        this.registry = hass.entities;
        this.entries = Object.values(hass.entities || {}).filter(
          (e) =>
            this.deviceId &&
            e.device_id === this.deviceId &&
            e.platform === "zha",
        );
      }
      const states = {};
      for (const entry of this.entries) {
        const entity = hass.states[entry.entity_id];
        if (!entity) continue;
        const domain = entry.entity_id.split(".")[0];
        const key =
          domain === "sensor" && entity.attributes.device_class === "battery"
            ? "battery"
            : entry.translation_key;
        if (fields[key] === domain) states[key] = entity;
      }
      return states;
    }
    async send(key, action, data = {}) {
      const entity = this.states[key];
      if (!available(entity) || this.pending.has(key)) return;
      const pending = this.pending;
      pending.add(key);
      this.error = "";
      this.render();
      try {
        await this._hass.callService(fields[key], action, {
          entity_id: entity.entity_id,
          ...data,
        });
      } catch (err) {
        if (pending === this.pending)
          this.error = `${strings(this._hass).error} · ${err?.message || String(err)}`;
      } finally {
        pending.delete(key);
        this.render();
      }
    }
    render() {
      const hass = this._hass;
      if (!hass) return;
      const t = strings(hass);
      const device = hass.devices?.[this.deviceId];
      this.states = isSiren(device) ? this.collect() : {};
      const s = this.states;
      const alarm = s.alarm_active;
      const on = alarm?.state === "on";
      if (on || !binary(alarm)) this.confirming = false;
      this.$(".body").className =
        `body ${binary(alarm) ? (on ? "active" : "idle") : ""}`;
      this.$(".header").lang = this.$(".metrics").lang =
        t === labels.zh ? "zh" : "en";
      this.$(".title").textContent = device?.name_by_user || t.model;
      this.$("[role=status]").textContent = binary(alarm)
        ? on
          ? t.active
          : t.idle
        : t.unavailable;
      const hint = this.$(".hint");
      hint.textContent = !this.deviceId
        ? t.pick
        : !device
          ? t.renamed
          : t.check;
      hint.hidden = Boolean(binary(alarm));
      this.shadowRoot.querySelectorAll("[data-label]").forEach((el) => {
        el.textContent = t[el.dataset.label];
      });
      this.$("#battery").textContent = available(s.battery)
        ? `${String(s.battery.state).replace(/\.0+$/, "")}${s.battery.attributes.unit_of_measurement || "%"}`
        : "—";
      this.$("#power").textContent = binary(s.external_power)
        ? s.external_power.state === "on"
          ? t.plugged
          : t.portable
        : "—";
      this.$("#tamper").textContent = binary(s.tamper)
        ? s.tamper.state === "on"
          ? t.opened
          : t.closed
        : "—";
      this.$("#tamper").classList.toggle("warn", s.tamper?.state === "on");
      const button = this.$("#alarm");
      button.disabled = !binary(alarm) || this.pending.has("alarm_active");
      button.textContent = this.pending.has("alarm_active")
        ? t.working
        : on
          ? t.stop
          : this.confirming
            ? t.yes
            : t.start;
      button.className = on ? "stop" : this.confirming ? "yes" : "";
      this.$("#question").textContent = t.confirm;
      this.$("#question").hidden = this.$("#cancel").hidden = !this.confirming;
      this.$("#cancel").textContent = t.cancel;
      for (const key of ["alarm_sound_type", "alarm_volume_level"]) {
        const el = this.$(`#${key}`);
        const state = s[key];
        const values = state?.attributes.options || [];
        const signature = JSON.stringify([hass.language, values]);
        if (signature !== el.dataset.options) {
          el.dataset.options = signature;
          el.replaceChildren(
            ...values.map(
              (v) => new Option(hass.formatEntityState?.(state, v) || v, v),
            ),
          );
        }
        el.value = state?.state || "";
        el.disabled =
          !available(state) || !values.length || this.pending.has(key);
      }
      const duration = this.$("#alarm_duration");
      const durationState = s.alarm_duration;
      duration.min = durationState?.attributes.min ?? 1;
      duration.max = durationState?.attributes.max ?? 900;
      duration.step = durationState?.attributes.step ?? 1;
      duration.disabled =
        !available(durationState) || this.pending.has("alarm_duration");
      if (this.durationSource !== durationState || duration.disabled) {
        duration.value = available(durationState) ? durationState.state : "";
        this.durationSource = durationState;
      }
      this.$("#apply").textContent = t.apply;
      this.$("#apply").disabled = duration.disabled;
      for (const key of ["alarm_sound_enable", "alarm_light_enable"]) {
        const el = this.$(`#${key}`);
        el.checked = s[key]?.state === "on";
        el.indeterminate = !binary(s[key]);
        el.disabled = !binary(s[key]) || this.pending.has(key);
      }
      this.$(".error").textContent = this.error || "";
      this.$(".error").hidden = !this.error;
    }
  }

  class SirenEditor extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `<style>:host{display:block}label{display:grid;gap:8px}select{padding:10px;font:inherit;color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px}</style><label><span></span><select></select></label>`;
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
    set hass(hass) {
      this._hass = hass;
      this.render();
    }
    setConfig(config) {
      this.config = config;
      this.render();
    }
    render() {
      if (!this._hass || !this.config) return;
      const t = strings(this._hass);
      const devices = candidates(this._hass);
      this.shadowRoot.querySelector("span").textContent = t.device;
      const options = devices.map((d) => {
        const area = this._hass.areas?.[d.area_id]?.name;
        const name = nameOf(d);
        const duplicate = devices.some(
          (other) =>
            other.id !== d.id &&
            nameOf(other) === name &&
            other.area_id === d.area_id,
        );
        const label = [name, area, duplicate ? d.id.slice(-6) : ""]
          .filter(Boolean)
          .join(" · ");
        return [label, d.id];
      });
      if (
        this.config.device &&
        !devices.some((d) => d.id === this.config.device)
      )
        options.push([t.renamed, this.config.device]);
      const choices = [[devices.length ? t.choose : t.missing, ""], ...options];
      const signature = JSON.stringify(choices);
      if (signature !== this.signature) {
        this.select.replaceChildren(
          ...choices.map(([name, id]) => new Option(name, id)),
        );
        this.select.options[0].disabled = true;
        this.signature = signature;
      }
      this.select.value = this.config.device || "";
    }
  }

  customElements.define(`${type}-editor`, SirenEditor);
  customElements.define(type, SirenCard);
  window.customCards ??= [];
  window.customCards.push({
    type,
    name: "SNZB-09P · Siren",
    description: "SNZB-09P 声光报警器控制卡 / Indoor siren controls",
    preview: false,
  });
})();
