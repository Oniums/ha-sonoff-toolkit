// SNZB-06P24 spatial learning card bundled with ZHA Quirks Lab.
(function registerRadar() {
  const type = "zha-lab-snzb06p24-card";
  if (customElements.get(type)) return;
  const css = `
  :host{display:block;--ink:var(--primary-text-color,#172842);--muted:var(--secondary-text-color,#586d83);--paper:var(--card-background-color,#fff);--blue:var(--primary-color,#2174ed);--cta:#1768df;--green:var(--success-color,#138563);--line:var(--divider-color,#e3eaf2);--wash:color-mix(in srgb,var(--blue) 6%,var(--paper));--mint:color-mix(in srgb,var(--green) 13%,var(--paper));color:var(--ink);font:400 14px/1.5 var(--ha-font-family-body,system-ui,sans-serif);font-variant-numeric:tabular-nums}
  *{box-sizing:border-box}[hidden]{display:none!important}
  ha-card{display:block;container-type:inline-size;overflow:hidden;background:var(--ha-card-background,var(--paper));color:inherit}
  .body{padding:clamp(14px,5cqi,24px);display:grid;gap:18px}
  .row,header,.pill,.legend,.legend span,.title,button,.metric,.appliances,footer,.adjust{display:flex;align-items:center;gap:8px}
  .row,header,footer{justify-content:space-between;flex-wrap:wrap}
  header{flex-wrap:nowrap;gap:12px}
  .device{min-width:0;flex:1}
  h2,h3,p{margin:0}h2{font-size:18px;font-weight:650;line-height:1.4;overflow-wrap:anywhere}h3{font-size:15px;font-weight:640}
  small,.hint,.legend,.axis,.appliances{color:var(--muted);font-size:12px}
  .hint{line-height:1.65}.kicker{display:block;letter-spacing:.055em;font-size:11px;font-weight:550;margin-bottom:3px}
  svg{width:20px;height:20px;flex-shrink:0;display:block}
  button,input{font:inherit;color:inherit;margin:0;background:transparent;border:1px solid var(--line);border-radius:11px;min-height:40px}
  button{cursor:pointer;justify-content:center;font-weight:600;padding:7px 12px;transition:background .2s,transform .15s}
  button:active:enabled{transform:scale(.96)}
  button:disabled,input:disabled{cursor:default;opacity:.45}
  :focus-visible{outline:2px solid var(--blue);outline-offset:2px}
  .primary{background:var(--cta);color:white;min-height:44px;padding-inline:16px;border:0}
  .flat{border:0;color:var(--blue)}
  .pill{flex-shrink:0;border-radius:40px;background:var(--wash);color:var(--muted);padding:6px 11px;font-size:13px;font-weight:600}
  .pill:before,.legend i{content:"";display:block;width:8px;height:8px;border-radius:50%;background:currentColor}
  .pill[data-state=on]{color:var(--green);background:var(--mint)}
  .pill[data-state=off]{color:var(--blue)}
  .metrics{display:flex;align-items:center;gap:10px 18px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:15px;margin-top:-2px}
  .metric{gap:6px}.metric svg{color:var(--muted);width:17px;height:17px}.metric b{font-weight:600}
  .zones{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-top:13px}
  .zone,.legend .enabled{background:color-mix(in srgb,var(--blue) 19%,var(--paper));color:var(--blue)}
  .zone{position:relative;min-height:clamp(45px,13cqi,62px);padding:0;border:none;border-radius:10px}
  .zone:disabled{opacity:1}
  .zone:before{content:"";height:13px;width:3px;border-radius:4px;background:currentColor;opacity:.85}
  .zone[data-kind=hit],.legend .hit{background:#86edc6;color:#08664a}
  .zone[data-kind=hit]:before{width:10px;height:10px;border-radius:50%}
  .zone[data-kind=off],.legend .off{background:repeating-linear-gradient(-45deg,var(--line),var(--line) 2px,transparent 2px,transparent 6px);color:var(--muted);border:1px solid var(--line)}
  .zone[data-kind=off]:before{height:2px;width:12px}
  .zone[data-kind=unknown]{background:var(--line);color:var(--muted)}
  .zone[data-kind=unknown]:before{content:"?";width:auto;height:auto;background:none}
  .axis{display:flex;justify-content:space-between;margin:5px -4px 0;direction:ltr;font-size:clamp(10px,3.1cqi,12px)}
  .axis span{width:0;display:flex;justify-content:center;white-space:nowrap}.axis span:first-child{justify-content:flex-start}.axis span:last-child{justify-content:flex-end}
  .legend{gap:14px;margin-top:12px;flex-wrap:wrap}.legend span{gap:5px}.legend i{height:11px;width:11px;border-radius:3px}
  .settings{border-top:1px solid var(--line);padding-top:15px;display:grid;gap:10px}
  .setting{flex-wrap:nowrap;font-size:13px}.setting label{flex:1}.setting small{display:block;margin-top:2px}
  .adjust{gap:3px;border-radius:11px;background:color-mix(in srgb,var(--muted) 7%,var(--paper));padding:2px}
  .adjust button,.adjust input{padding:0;min-height:36px;border:0;text-align:center}
  .adjust button{width:34px;font-size:19px;color:var(--blue)}
  .adjust input{width:62px;font-size:16px;font-weight:550;appearance:textfield;-moz-appearance:textfield}
  input::-webkit-inner-spin-button,input::-webkit-outer-spin-button{appearance:none}
  .adjust input:invalid{color:var(--error-color,#d43d40)}
  .setting .apply{background:var(--cta);color:white;border:0;padding:0 9px}
  .offer,.prep{display:grid;gap:14px;padding:17px;border-radius:16px;background:linear-gradient(120deg,var(--wash),color-mix(in srgb,var(--blue) 10%,var(--paper)))}
  .offer h3{margin-bottom:4px}.offer .title svg,.prep svg{color:var(--blue)}
  .title{gap:10px}.title svg{width:23px;height:23px}
  .offer button{width:100%}
  .appliances{justify-content:space-evenly;padding:14px 2px;background:var(--paper);border-radius:12px}
  .appliances span{display:grid;justify-items:center;gap:6px;text-align:center}
  .appliances svg{width:30px;height:30px}
  .prep p{font-size:14px;line-height:1.7}
  .learning{text-align:center;display:grid;justify-items:center;gap:9px}
  .learning h3{font-size:18px}.learning p{max-width:42ch;text-wrap:balance}.learning .pill{margin-top:9px}
  .radar,.count{position:relative;display:grid;place-items:center;width:156px;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,var(--paper) 47%,color-mix(in srgb,var(--blue) 15%,var(--paper)) 48% 60%,var(--wash) 61%);margin:2px auto 6px}
  .radar.scanning:before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,transparent 76%,color-mix(in srgb,var(--blue) 78%,transparent) 100%);animation:sweep 2.7s linear infinite}
  @keyframes sweep{to{transform:rotate(360deg)}}
  .radar.ended{background:radial-gradient(circle,var(--paper) 47%,var(--mint) 48% 60%,color-mix(in srgb,var(--green) 5%,var(--paper)) 61%);color:var(--green)}
  .radar.alert{background:color-mix(in srgb,var(--error-color,#db4545) 8%,var(--paper));color:var(--error-color,#db4545)}
  .radar svg{width:64px;height:64px}
  .sensor{position:relative;filter:drop-shadow(0 3px 2px #21487522)}
  header .sensor{width:37px;height:45px}
  .track{height:7px;width:100%;background:var(--line);border-radius:20px;overflow:hidden;margin-top:5px}
  .track i{display:block;height:100%;background:var(--blue);border-radius:inherit;transition:width .45s}
  .track.wait i{width:36%;animation:wait 1.6s ease-in-out infinite alternate}
  @keyframes wait{from{transform:translateX(0)}to{transform:translateX(178%)}}
  dialog{border:0;background:var(--paper);color:var(--ink);padding:28px 22px;text-align:center;width:min(330px,90vw);margin:auto;border-radius:22px;box-shadow:0 20px 76px #071a3e35}
  dialog::backdrop{background:#11234078}
  dialog button{width:100%;margin-top:18px}dialog h3{margin:18px auto 6px;font-size:18px}
  .count{background:conic-gradient(var(--blue) var(--angle),var(--line) 0);width:130px;font-size:32px;font-weight:550}
  .count:before{content:"";position:absolute;inset:6px;border-radius:50%;background:var(--paper)}.count b{z-index:1}
  [role=alert]{font-size:13px;overflow-wrap:anywhere;color:var(--error-color,#b73336)}
  .editor{display:grid;gap:8px;padding:14px 0}
  select{font:inherit;padding:11px;border-radius:10px;border:1px solid var(--line);color:var(--ink);background:var(--paper);max-width:100%;min-width:0}
  @container (max-width:365px){.setting{flex-wrap:wrap}.setting label{min-width:92px}.adjust button{width:31px}.offer,.prep{padding:14px}.setting .apply{flex:1}header{gap:7px}.pill{padding:5px 8px}.kicker{font-size:10px}.metrics{gap:7px 12px}}
  @media(prefers-reduced-motion:reduce){*,*:before{animation:none!important;transition:none!important}}
`;
  const zh = {
    title: "空间学习",
    pick: "请选择一台 SNZB-06P24",
    missing: "未找到 ZHA 接入的 SNZB-06P24。",
    device: "设备",
    model: "人体存在传感器",
    light: "照度",
    version: "固件",
    on: "有人",
    off: "无人",
    unknown: "未知",
    range: "检测区间",
    edit: "点按色块启用或关闭",
    enabled: "已启用",
    disabled: "已关闭",
    hit: "检测到活动",
    noReport: "暂无区间数据",
    unavailable: "设备不可用，请检查 ZHA 连接。",
    incomplete: "部分功能不可用，请检查此设备的 ZHA 实体是否已启用。",
    config: "检测设置",
    pir_o_to_u_delay: "无人延时",
    fine_tune_sensitivity: "灵敏度微调",
    illumination_offset: "照度偏移",
    seconds: "秒",
    apply: "应用",
    error: "操作失败，请检查设备连接后重试。",
    busy: "正在发送…",
    about: "学习风扇等电器的运动规律，减少无人时的误报。",
    open: "准备学习",
    back: "返回",
    begin: "开始学习",
    cancel: "取消",
    leave: "请离开感应范围",
    soon: "倒计时结束后将自动开始学习。",
    instructions:
      "保持可能引起误报的电器开启。点击开始后，请在 5 秒内离开感应范围，学习期间让房间保持无人。",
    fan: "风扇",
    washer: "洗衣机",
    ac: "空调",
    start: "等待设备响应",
    countdown: "空间学习中",
    wait: "正在等待设备返回结果",
    stay: "请保持电器运行，暂时不要进入感应范围。",
    ended: "空间学习已结束",
    check: "已收到设备结束通知。请走入、离开检测区，确认检测效果。",
    failed: "学习请求失败",
    timeout: "等待设备超时",
    retry: "请检查设备是否在线，确认本轮已结束后再试。",
    done: "返回设置",
    remaining: "预计剩余",
    now: "当前状态",
    again: "重新学习",
    noReply: "未收到学习状态，请检查设备页后再试。",
  };
  const en = {
    title: "Spatial learning",
    pick: "Choose an SNZB-06P24",
    missing: "No ZHA SNZB-06P24 found.",
    device: "Device",
    model: "Presence sensor",
    light: "Light",
    version: "Firmware",
    on: "Occupied",
    off: "Clear",
    unknown: "Unknown",
    range: "Detection zones",
    edit: "Tap a zone to toggle",
    enabled: "Enabled",
    disabled: "Off",
    hit: "Activity",
    noReport: "No zone data",
    unavailable: "Device unavailable. Check the ZHA connection.",
    incomplete:
      "Some controls are unavailable. Check the enabled ZHA entities for this device.",
    config: "Detection settings",
    pir_o_to_u_delay: "Occupancy timeout",
    fine_tune_sensitivity: "Sensitivity trim",
    illumination_offset: "Light offset",
    seconds: "s",
    apply: "Apply",
    error: "Command failed. Check the device and try again.",
    busy: "Sending…",
    about:
      "Learn the motion of appliances to reduce false detections in an empty room.",
    open: "Prepare to learn",
    back: "Back",
    begin: "Start learning",
    cancel: "Cancel",
    leave: "Leave the detection area",
    soon: "Learning starts automatically after the countdown.",
    instructions:
      "Keep appliances that cause false detections running. Leave the area within 5 seconds of starting and keep the room empty during learning.",
    fan: "Fan",
    washer: "Washer",
    ac: "AC",
    start: "Waiting for the sensor",
    countdown: "Learning the room",
    wait: "Waiting for the device result",
    stay: "Keep appliances running and stay outside the detection area.",
    ended: "Spatial learning ended",
    check:
      "The sensor reported the end of learning. Walk in and out of the area to check detection.",
    failed: "Learning request failed",
    timeout: "Sensor timed out",
    retry:
      "Check that the device is online and the previous session has ended before retrying.",
    done: "Back to settings",
    remaining: "Estimated time left",
    now: "Presence",
    again: "Learn again",
    noReply: "No learning status received. Check the device before retrying.",
  };
  const labels = (hass) =>
    /^zh/i.test(hass?.language || navigator.language) ? zh : en;
  const isRadar = (d) =>
    d?.model?.trim().toUpperCase() === "SNZB-06P24" &&
    !d.disabled_by &&
    d.identifiers?.some(([domain]) => domain === "zha");
  const nameOf = (d) => d.name_by_user || d.name || "SNZB-06P24";
  const devices = (hass) =>
    Object.values(hass?.devices || {})
      .filter(isRadar)
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const bounds = [0, 1, 1.5, 2, 2.5, 3, 3.5, 4];
  const bits = [3, 4, 8, 16, 32, 64, 128];
  const zones = [0, 2, 3, 4, 5, 6, 7].map((i) => `zone_${i}_enable`);
  const controls = {
    pir_o_to_u_delay: [15, 43199],
    fine_tune_sensitivity: [-6, 6],
    illumination_offset: [-1000, 1000],
  };
  const domains = {
    sensor: [
      "spatial_learning_ui_state",
      "spatial_learning_countdown",
      "spatial_learning_duration",
      "zone_state",
    ],
    switch: zones,
    button: ["spatial_learning"],
    number: Object.keys(controls),
  };
  const binary = (e) => ["on", "off"].includes(e?.state);
  const numeric = (e) =>
    e?.state != null &&
    String(e.state).trim() !== "" &&
    Number.isFinite(Number(e.state))
      ? Number(e.state)
      : null;
  const isActive = (s) => s === "start" || s === "countdown";
  const isEnd = (s) => ["ended", "failed", "timeout"].includes(s);
  // Header and learning view coexist in one shadow root. Scope each paint server.
  const sensor = (
    id,
  ) => `<svg class="sensor" viewBox="0 0 82 108" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-shell">
        <stop stop-color="#d2deef"/><stop offset=".19" stop-color="#f4f8ff"/>
        <stop offset=".42" stop-color="#fff"/><stop offset=".86" stop-color="#d6e0f1"/>
        <stop offset="1" stop-color="#eff5ff"/>
      </linearGradient>
      <linearGradient id="${id}-foot" x2="0" y2="1">
        <stop stop-color="#a1b1c9"/><stop offset=".18" stop-color="#cfdbee"/>
        <stop offset=".8" stop-color="#f7fbff"/><stop offset="1" stop-color="#d4dfef"/>
      </linearGradient>
      <linearGradient id="${id}-curve" x2="0" y2="1">
        <stop stop-color="#8197b9" stop-opacity="0"/><stop offset=".72" stop-color="#adc2de" stop-opacity=".15"/>
        <stop offset="1" stop-color="#6f86aa" stop-opacity=".6"/>
      </linearGradient>
    </defs>
    <path d="M14 10Q19 2 41 2T68 10" fill="url(#${id}-foot)" stroke="#bac8dd" stroke-width="1.6"/>
    <path d="M3 104q-1-14 17-14h42q18 0 17 14-38 4-76 0Z" fill="url(#${id}-foot)" stroke="#b9c8df" stroke-width="1.6"/>
    <path d="M73 103h4" stroke="#9bacc4" stroke-width="1.6"/>
    <path d="M9 10Q9 7 41 7T73 10V57Q73 81 57 90Q41 92 25 90Q9 81 9 57Z" fill="url(#${id}-shell)" stroke="#becce1" stroke-width="1.8"/>
    <path d="M9 55H73V57Q73 81 57 90Q41 92 25 90Q9 81 9 57Z" fill="url(#${id}-curve)"/>
    <path d="M9 55H73" stroke="#acbbd1" stroke-width="1.2"/>
    <rect x="34" y="39" width="14" height="11" rx="5.5" stroke="#8495ae" stroke-width="1.5" fill="#f5f8fc"/>
    <circle cx="41" cy="44.5" r="2.6" fill="#94a6be"/>
  </svg>`;
  const paths = {
    light:
      "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
    version:
      "M7 5h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V7q0-2 2-2M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9z",
    radar:
      "M22 12a10 10 0 1 1-10-10m6 10a6 6 0 1 1-6-6m0 6 8-8m-6 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
    fan: "M21 10a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 19v3m-5 0h10M12 10C7 3 17 2 14 7zM12 10c9-1 5 8 2 3zM12 10c-4 8-10 0-4 0z",
    washer:
      "M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2M4 7h16M7 4.5h1m2 0h.5M17 14a5 5 0 1 1-10 0 5 5 0 1 1 10 0M7 14q2-2 5 0t5 0",
    ac: "M4 4h16q2 0 2 2v6q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M5 14v-3h14v3m-3-7h2M8 17q0 3-3 3m7-3v5m4-5q0 3 3 3",
    ended: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7",
    alert: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 7v6m0 3v.3",
  };
  const icon = (k) =>
    `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
  const label = (k) => `<span data-label="${k}"></span>`;
  const template = `
  <style>${css}</style>
  <ha-card><div class="body">
    <header>${sensor("header")}<div class="device"><small class="kicker"></small><h2></h2></div><span class="pill" id="presence"></span></header>
    <p class="hint" id="hint" hidden></p>
    <div class="metrics">${["light", "version"].map((k) => `<div class="metric">${icon(k)}<small>${label(k)}</small><b id="${k}"></b></div>`).join("")}</div>
    <section class="prep" hidden>
      <h3 class="title">${icon("radar")}${label("title")}</h3><p>${label("instructions")}</p>
      <div class="appliances">${["fan", "washer", "ac"].map((k) => `<span>${icon(k)}${label(k)}</span>`).join("")}</div>
      <footer><button class="flat" id="back">${label("back")}</button><button class="primary" id="begin">${label("begin")}</button></footer>
    </section>
    <section class="learning" hidden>
      <div class="radar" aria-hidden="true"></div>
      <h3 role="status" id="phase"></h3><p class="hint" id="message"></p>
      <div class="track" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div>
      <b id="remaining"></b>
      <div class="row"><small>${label("now")}</small><span class="pill" id="current"></span></div>
    </section>
    <section class="bands">
      <div class="row"><h3>${label("range")}</h3><small id="zoneHint"></small></div>
      <div class="zones" dir="ltr">${zones.map((k) => `<button type="button" id="${k}" class="zone" role="switch"></button>`).join("")}</div>
      <div class="axis">${bounds.map((n) => `<span>${n}m</span>`).join("")}</div>
      <div class="legend"><span><i class="enabled"></i>${label("enabled")}</span><span id="hit"><i class="hit"></i>${label("hit")}</span><span><i class="off"></i>${label("disabled")}</span></div>
    </section>
    <section class="settings">
      <h3>${label("config")}</h3>
      ${Object.keys(controls)
        .map(
          (k) => `<form class="row setting" id="row-${k}">
        <label for="${k}">${label(k)}<small></small></label>
        <div class="adjust"><button type="button" data-step="-1">−</button><input required id="${k}" type="number" step="1" placeholder="—"><button type="button" data-step="1">+</button></div>
        <button hidden class="apply">${label("apply")}</button>
      </form>`,
        )
        .join("")}
    </section>
    <section class="offer">
      <div><h3 class="title">${icon("radar")}${label("title")}</h3><p class="hint">${label("about")}</p></div>
      <button id="open" class="primary"></button>
    </section>
    <footer class="finish" hidden><button id="done" class="flat">${label("done")}</button><button id="again" class="primary">${label("again")}</button></footer>
    <div role="alert" hidden></div>
    <dialog aria-labelledby="leave"><div class="count"><b role="timer"></b></div><h3 id="leave">${label("leave")}</h3><p class="hint">${label("soon")}</p><button id="cancel" autofocus>${label("cancel")}</button></dialog>
  </div></ha-card>`;

  class RadarCard extends HTMLElement {
    static getConfigElement() {
      return document.createElement(`${type}-editor`);
    }
    static getStubConfig(hass) {
      const list = devices(hass);
      return list.length === 1 ? { device: list[0].id } : {};
    }
    getCardSize() {
      return 11;
    }
    getGridOptions() {
      return { columns: 12, rows: "auto", min_columns: 6 };
    }
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML = template;
      this.$ = (s) => this.shadowRoot.querySelector(s);
      this.dialog = this.$("dialog");
      this.view = "main";
      this.drafts = new Map();
      this.$("#open").onclick = this.$("#again").onclick = () => {
        this.view = "prep";
        this.error = "";
        this.render();
        this.$("#begin").focus({ preventScroll: true });
      };
      this.$("#back").onclick = this.$("#done").onclick = () => {
        this.view = "main";
        this.error = "";
        this.render();
        this.$("#open").focus({ preventScroll: true });
      };
      this.$("#begin").onclick = () => this.depart();
      this.$("#cancel").onclick = this.dialog.oncancel = () => this.cancel();
      zones.forEach((k) => {
        this.$("#" + k).onclick = () => {
          const state = this.entities[k];
          if (this.view === "main" && binary(state))
            this.send(k, state.state === "on" ? "turn_off" : "turn_on");
        };
      });
      for (const k of Object.keys(controls)) {
        const input = this.$("#" + k);
        const form = input.form;
        input.oninput = () => {
          if (
            input.value !== "" &&
            input.valueAsNumber === numeric(this.entities[k])
          )
            this.drafts.delete(k);
          else this.drafts.set(k, input.value);
          this.setting(k);
        };
        for (const button of form.querySelectorAll("[data-step]")) {
          button.onclick = () => {
            input.stepUp(Number(button.dataset.step));
            input.oninput();
          };
        }
        form.onsubmit = (e) => {
          e.preventDefault();
          if (
            this.view === "main" &&
            input.checkValidity() &&
            this.drafts.has(k)
          )
            this.send(k, "set_value", { value: input.valueAsNumber });
        };
      }
    }
    disconnectedCallback() {
      this.cancel();
      this.stopWaiting();
    }
    connectedCallback() {
      this.render();
    }
    setConfig(config) {
      if (config.device !== this.deviceId) {
        this.cancel();
        this.stopWaiting();
        this.pending = null;
        this.drafts.clear();
        this.deviceId = config.device;
        this.registry = null;
        this.error = "";
        this.view = "main";
        this.phase = "";
      }
      this.render();
    }
    set hass(hass) {
      const prev = this._hass;
      this._hass = hass;
      if (
        prev &&
        prev.language === hass.language &&
        prev.devices === hass.devices &&
        prev.entities === hass.entities &&
        prev.connection === hass.connection &&
        this.entries?.every(
          (e) => prev.states[e.entity_id] === hass.states[e.entity_id],
        )
      )
        return;
      this.render();
    }
    collect() {
      const hass = this._hass;
      if (!this.entries || this.registry !== hass.entities) {
        this.registry = hass.entities;
        this.entries = Object.values(this.registry || {}).filter(
          (e) =>
            this.deviceId &&
            e.device_id === this.deviceId &&
            e.platform === "zha" &&
            !e.disabled_by,
        );
      }
      const states = {};
      if (isRadar(hass.devices?.[this.deviceId]))
        for (const e of this.entries) {
          const entity = hass.states[e.entity_id];
          if (!entity) continue;
          const domain = e.entity_id.split(".")[0];
          const dc = entity.attributes.device_class;
          if (
            domain === "binary_sensor" &&
            ["occupancy", "motion"].includes(dc)
          )
            states.presence = entity;
          if (domain === "sensor" && dc === "illuminance")
            states.light = entity;
          if (domains[domain]?.includes(e.translation_key))
            states[e.translation_key] = entity;
        }
      this.entities = states;
    }
    cancel() {
      clearInterval(this.timer);
      this.timer = null;
      if (this.dialog.open) this.dialog.close();
    }
    stopWaiting() {
      clearTimeout(this.waitTimer);
      this.waitTimer = null;
    }
    depart() {
      if (
        !this.isConnected ||
        this.view !== "prep" ||
        this.timer ||
        !this.ready ||
        this.pending
      )
        return;
      const deadline = Date.now() + 5000;
      const device = this.deviceId,
        button = this.entities.spatial_learning.entity_id;
      this.dialog.showModal();
      const tick = () => {
        const ms = deadline - Date.now();
        if (
          !this.dialog.open ||
          this._hass.connection?.connected === false ||
          !this.isConnected ||
          !this.ready ||
          device !== this.deviceId ||
          button !== this.entities.spatial_learning?.entity_id ||
          this.view !== "prep" ||
          ms < -1500
        ) {
          this.cancel();
          return;
        }
        if (ms > 0) {
          this.$(".count b").textContent = `${Math.ceil(ms / 1000)}s`;
          this.$(".count").style.setProperty(
            "--angle",
            `${(ms / 5000) * 360}deg`,
          );
          return;
        }
        this.cancel();
        this.view = "session";
        this.waitTimer = setTimeout(() => {
          this.stopWaiting();
          this.view = "main";
          this.error = this.t.noReply;
          this.render();
        }, 15000);
        this.send("spatial_learning", "press");
      };
      this.timer = setInterval(tick, 100);
      tick();
    }
    async send(key, service, data = {}) {
      const entity = this.entities[key];
      if (
        !entity ||
        entity.state === "unavailable" ||
        !this.isConnected ||
        this._hass.connection?.connected === false ||
        this.pending ||
        isActive(this.phase)
      )
        return;
      const id = entity.entity_id;
      const job = (this.pending = { key, initialPhase: this.phase });
      this.error = "";
      this.render();
      try {
        await this._hass.callService(id.split(".")[0], service, {
          entity_id: id,
          ...data,
        });
        if (this.pending === job) this.drafts.delete(key);
      } catch {
        if (this.pending !== job) return;
        if (key === "spatial_learning") {
          this.stopWaiting();
          if (
            isActive(this.phase) ||
            (isEnd(this.phase) && this.phase !== job.initialPhase)
          )
            return;
          this.view = "main";
        }
        this.error = this.t.error;
      } finally {
        if (this.pending === job) {
          this.pending = null;
          this.render();
        }
      }
    }
    setting(k) {
      const input = this.$("#" + k),
        form = input.form;
      const e = this.entities[k],
        v = numeric(e);
      const [min, max] = controls[k];
      input.min = Math.max(e?.attributes.min ?? min, min);
      input.max = Math.min(e?.attributes.max ?? max, max);
      const unit =
        k === "pir_o_to_u_delay"
          ? this.t.seconds
          : k === "illumination_offset"
            ? "lx"
            : "";
      form.querySelector("small").textContent =
        `${input.min} – ${input.max} ${unit}`;
      const disabled =
        v === null ||
        !!this.pending ||
        this.view !== "main" ||
        this._hass.connection?.connected === false;
      input.disabled = disabled;
      if (!this.drafts.has(k)) input.value = v ?? "";
      form.querySelector(".apply").hidden = !this.drafts.has(k);
      form.querySelector(".apply").disabled = disabled || !input.validity.valid;
      for (const b of form.querySelectorAll("[data-step]")) {
        const plus = b.dataset.step === "1";
        b.disabled =
          disabled ||
          (plus
            ? input.valueAsNumber >= +input.max
            : input.valueAsNumber <= +input.min);
        b.setAttribute("aria-label", `${this.t[k]} ${plus ? "+" : "−"}1`);
      }
    }
    render() {
      const hass = this._hass;
      if (!hass) return;
      const t = labels(hass);
      if (this.t !== t) {
        this.t = t;
        for (const el of this.shadowRoot.querySelectorAll("[data-label]"))
          el.textContent = t[el.dataset.label];
      }
      this.collect();
      const s = this.entities,
        device = hass.devices?.[this.deviceId],
        valid = isRadar(device);
      const phase = s.spatial_learning_ui_state?.state?.toLowerCase();
      const started = isActive(phase),
        ended = isEnd(phase);
      const changed = phase !== this.phase;
      this.phase = phase;
      if (
        started ||
        (ended && changed && (this.waitTimer || this.view === "session"))
      ) {
        this.view = "session";
        this.stopWaiting();
        this.error = "";
      } else if (this.view === "session" && !this.waitTimer && !ended) {
        this.view = "main";
        this.error = t.noReply;
      }
      this.ready =
        !!s.spatial_learning &&
        s.spatial_learning.state !== "unavailable" &&
        (phase === "idle" || ended) &&
        hass.connection?.connected !== false;
      if (!this.ready || this.view !== "prep") this.cancel();
      const main = this.view === "main",
        session = this.view === "session";
      this.$("h2").textContent = valid
        ? device.name_by_user || t.model
        : t.pick;
      this.$(".kicker").textContent = "SONOFF · SNZB-06P24";
      const offline =
        hass.connection?.connected === false ||
        !Object.values(s).some((e) => e.state !== "unavailable");
      const partial =
        !binary(s.presence) ||
        numeric(s.light) === null ||
        (!this.ready && !started) ||
        zones.some((k) => !binary(s[k])) ||
        Object.keys(controls).some((k) => numeric(s[k]) === null);
      const hint = this.$("#hint");
      hint.textContent = !this.deviceId
        ? devices(hass).length
          ? t.pick
          : t.missing
        : !valid || offline
          ? t.unavailable
          : partial
            ? t.incomplete
            : "";
      hint.hidden = !hint.textContent;
      for (const el of this.shadowRoot.querySelectorAll(".pill")) {
        el.dataset.state = binary(s.presence) ? s.presence.state : "unknown";
        el.textContent = t[el.dataset.state];
        el.hidden = !valid || (session && el.id === "presence");
      }
      this.$("#light").textContent =
        numeric(s.light) === null
          ? "—"
          : `${numeric(s.light)} ${s.light.attributes.unit_of_measurement || "lx"}`;
      this.$("#version").textContent = device?.sw_version || "—";
      this.$(".metrics").hidden = !valid || !main;
      this.$(".prep").hidden = !valid || this.view !== "prep";
      this.$(".learning").hidden = !valid || !session;
      this.$(".bands").hidden = !valid || this.view === "prep";
      this.$(".settings").hidden = !valid || !main;
      this.$(".offer").hidden = !valid || !main;
      this.$(".finish").hidden =
        !valid || !session || !ended || !!this.waitTimer;
      for (const k of ["open", "begin", "again"])
        this.$("#" + k).disabled = !this.ready || !!this.pending;
      this.$("#open").textContent = ended ? t.again : t.open;
      const err = this.$("[role=alert]");
      err.textContent = this.error || "";
      err.hidden = !this.error;
      if (session) this.learning(this.waitTimer ? "start" : phase);
      const mask =
        session && phase !== "start" && !this.waitTimer
          ? numeric(s.zone_state)
          : null;
      this.$("#zoneHint").textContent = main
        ? this.pending
          ? t.busy
          : t.edit
        : mask === null
          ? t.noReport
          : "";
      this.$("#hit").hidden = mask === null;
      zones.forEach((k, i) => {
        const el = this.$("#" + k),
          state = s[k],
          known = binary(state),
          on = state?.state === "on";
        const hit = mask !== null && (mask & bits[i]) !== 0;
        el.dataset.kind = !known
          ? "unknown"
          : !on
            ? "off"
            : hit
              ? "hit"
              : "enabled";
        el.disabled =
          !known ||
          !main ||
          !!this.pending ||
          hass.connection?.connected === false;
        el.title = `${bounds[i]}–${bounds[i + 1]} m · ${!known ? t.unknown : !on ? t.disabled : hit ? t.hit : t.enabled}`;
        el.setAttribute("aria-label", el.title);
        el.setAttribute("aria-checked", String(on));
      });
      if (main) for (const k of Object.keys(controls)) this.setting(k);
    }
    learning(phase) {
      const t = this.t,
        end = isEnd(phase),
        bad = end && phase !== "ended";
      const radar = this.$(".radar"),
        kind = bad ? "alert" : end ? "ended" : "scanning";
      if (!radar.classList.contains(kind)) {
        radar.className = "radar " + kind;
        radar.innerHTML = end ? icon(kind) : sensor("learning");
      }
      const left = numeric(this.entities.spatial_learning_countdown);
      const total = numeric(this.entities.spatial_learning_duration);
      const counting = phase === "countdown" && left > 0;
      this.$("#phase").textContent = t[phase];
      this.$("#message").textContent = bad
        ? t.retry
        : end
          ? t.check
          : phase === "countdown" && left === 0
            ? t.wait
            : t.stay;
      const track = this.$(".track");
      track.hidden = end;
      track.setAttribute("aria-label", t.title);
      const measurable = counting && total >= left;
      track.classList.toggle("wait", !measurable);
      if (measurable) {
        const pct = Math.min(99, Math.round(((total - left) * 100) / total));
        track.setAttribute("aria-valuenow", String(pct));
        track.firstElementChild.style.width = `${pct}%`;
      } else {
        track.removeAttribute("aria-valuenow");
        track.firstElementChild.style.width = "";
      }
      this.$("#remaining").hidden = !counting;
      this.$("#remaining").textContent = counting
        ? `${t.remaining} ${left} ${t.seconds}`
        : "";
    }
  }
  class RadarEditor extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML =
        `<style>${css}</style><label class="editor"><span></span><select></select></label>`;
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
      if (
        prev?.devices !== h.devices ||
        prev?.areas !== h.areas ||
        prev?.language !== h.language
      )
        this.render();
    }
    render() {
      const h = this._hass;
      if (!h || !this.config) return;
      const t = labels(h),
        list = devices(h);
      this.shadowRoot.querySelector("span").textContent = t.device;
      this.select.replaceChildren(
        new Option(list.length ? t.pick : t.missing, ""),
      );
      this.select.options[0].disabled = true;
      this.select.disabled = !list.length;
      for (const d of list) {
        const title = [nameOf(d), h.areas?.[d.area_id]?.name]
          .filter(Boolean)
          .join(" · ");
        this.select.add(
          new Option(
            list.length > 1 ? `${title} · ${d.id.slice(-5)}` : title,
            d.id,
          ),
        );
      }
      this.select.value = list.some((d) => d.id === this.config.device)
        ? this.config.device
        : "";
    }
  }
  customElements.define(`${type}-editor`, RadarEditor);
  customElements.define(type, RadarCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type,
    name: "SNZB-06P24 · Spatial Learning",
    description: "空间学习 · Detection zones & spatial learning for ZHA",
    preview: true,
  });
})();
