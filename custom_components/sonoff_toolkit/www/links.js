import { awaitResponse, ensureProfiles } from "./zigbee.js";
import { generic } from "./catalog.js";
import { zhaMembership } from "./bindings.js";
import { localize } from "./locale.js";
import { diagnosis } from "./diagnostics.js";
import { automationTarget } from "./controls.js";
import { showScenes, isButton } from "./scenes.js";
import {
  ownerDevice,
  entityLabel,
  cardKey,
  catalogId,
  deviceLabel,
  ieee,
  uniqueId,
  transport,
  selectable,
  unchanged,
} from "./identity.js";
const style = `
.trace-box,.trace-list,.trace-box>div{display:grid;gap:9px;min-width:0;grid-template-columns:minmax(0,1fr);overflow-wrap:anywhere}.trace-box{padding-block:12px;border-top:1px solid var(--line)}.trace-step{border-inline-start:3px solid var(--accent);padding-inline-start:9px}.trace-step time{display:block;color:var(--muted);font-size:12px}.trace-step b{color:var(--error-color,#b34);font-size:13px}
:host{display:block;min-width:0;border-top:1px solid var(--line);padding-top:12px;--accent:var(--blue)}
:host([hidden]),[hidden]{display:none!important}
:host([device-bindings]){border:0;padding:0}
:host([device-bindings]) nav{display:none}
:host([device-bindings]) section{margin-top:0}
*{box-sizing:border-box}
nav,.actions{display:flex;gap:8px}.actions{flex-wrap:wrap}nav:lang(en) #automation{flex:1.35}nav button span{min-width:0;max-width:100%;overflow-wrap:anywhere}
nav button{flex:1;min-width:0;white-space:normal;padding-inline:4px;font-size:13px;display:flex;align-items:center;justify-content:center;gap:6px;font-weight:550;color:var(--accent);border-color:transparent}
button,select,input{min-width:0;max-width:100%;font:inherit;color:inherit;background:var(--paper);border:1px solid var(--line);padding:8px;border-radius:10px;min-height:40px}
button{cursor:pointer;padding-inline:12px}
button:hover,button[aria-expanded=true]{background:color-mix(in srgb,var(--accent) 10%,var(--paper))}
button:disabled{cursor:default;opacity:.5}
button.primary{color:white;background:#1768df;border:0}
button.danger{color:var(--error-color,#c43344)}
svg{width:18px;height:18px;flex:none}
@container(max-width:375px){nav{gap:4px}nav button{font-size:12px;gap:4px}nav button svg{height:15px;width:15px}}@container(max-width:350px){nav button{flex-direction:column;white-space:normal}}
@container(max-width:260px){nav:lang(en) button{padding-inline:0;font-size:11px}nav:lang(en) #automation{flex:1.5}}
.pad-tabs,.pad-page{display:grid;gap:6px;min-width:0}
.pad-tabs{grid-template-columns:repeat(4,minmax(0,1fr))}
.pad-tabs button{padding:6px 0;font-size:12px;font-weight:600}
.pad-tabs small{display:block;font-weight:400;font-size:11px}
.pad-tabs [aria-pressed=true]{border-color:var(--accent);color:var(--accent);background:color-mix(in srgb,var(--accent) 9%,var(--paper))}
.pad-row .pad-test{grid-column:2}.pad-row button{font-size:12px;padding:3px;min-height:32px}.pad-row .pad-conflict{color:var(--error-color,#c33)}
.pad-row.pressed, .pad-tabs .pressed{outline:2px solid var(--accent);outline-offset:2px;border-radius:10px}
@container(max-width:305px){.pad-row .pad-test{grid-column:1}}
.pad-page{gap:10px}.pad-row{display:grid;align-items:center;grid-template-columns:3.4em minmax(0,1fr) minmax(74px,26%);gap:6px;font-size:13px;min-height:40px}
.pad-row strong{font-weight:550}.pad-row small,.pad-row a{grid-column:2/-1}
.pad-row select{padding-inline:5px;text-overflow:ellipsis}
@container(max-width:305px){.pad-row{grid-template-columns:minmax(0,1fr) 78px;gap:4px}.pad-row strong{grid-column:1/-1}.pad-row small,.pad-row a{grid-column:1/-1}.pad-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}}
#description{padding:10px 12px;background:color-mix(in srgb,var(--accent) 6%,var(--paper));border-radius:10px}p.review{white-space:pre-line}
section,label,fieldset,aside{display:grid;gap:10px;grid-template-columns:minmax(0,1fr);padding:0;margin:0;border:0;min-width:0}
section:not(:empty){margin-top:14px}
label{gap:5px}
small,p{font-size:13px;color:var(--muted);margin:0;line-height:1.55}
p,a{overflow-wrap:anywhere}
p.review{border-radius:10px;padding:12px;background:color-mix(in srgb,var(--accent) 8%,var(--paper));color:inherit}
p[role=alert]{color:var(--error-color,#bf374c)}
a{color:var(--accent);text-underline-offset:3px}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
`;
function choices(el, pairs, placeholder) {
  el.replaceChildren(...pairs.map(([id, name]) => new Option(name, id)));
  if (placeholder !== undefined) {
    el.prepend(new Option(placeholder, ""));
    el.value = "";
    el.options[0].disabled = true;
  }
  el.disabled = !pairs.length;
}
function label(h, e) {
  const d = ownerDevice(h, h.entities?.[e.entity_id]?.device_id);
  const name = entityLabel(h, e);
  return [transport(d) ? uniqueId(h, d) : "", h.areas?.[d?.area_id]?.name, name]
    .filter(Boolean)
    .join(" · ");
}
function freshId() {
  return (
    "sonoff_toolkit_" +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("")
  );
}
class Links extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>${style}</style>
 <nav><button id="scenes" aria-expanded="false" aria-controls="tools"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"><path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/></svg><span></span></button>${["M4 6h4m8 0h4M4 18h4m8 0h4M8 6l8 12M8 18l8-12", "M10 13a5 5 0 0 0 7 .4l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.4l-3 3a5 5 0 0 0 7 7l2-2"].map((path, i) => `<button id="${i ? "binding" : "automation"}" aria-expanded="false" aria-controls="tools"><svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round"><path d="${path}"/></svg><span></span></button>`).join("")}</nav>
 <section id="tools"></section>`;
    this.$ = (s) => this.shadowRoot.querySelector(s);
    this.box = this.$("section");
    for (const button of this.shadowRoot.querySelectorAll("nav button"))
      button.onclick = () =>
        this.open(this.mode === button.id ? null : button.id);
  }
  disconnectedCallback() {
    this.open(null);
  }
  update(h, d, left) {
    const allowed = h.user?.is_admin && d && h.connection?.connected !== false;
    const binding = this.mode === "binding";
    const reset =
      (binding
        ? this.left !== left ||
          this.device?.id !== d?.id ||
          zhaMembership(this.h) !== zhaMembership(h)
        : this.device !== d) ||
      this.h?.language !== h.language ||
      this.h?.connection !== h.connection ||
      this.h?.user?.id !== h.user?.id ||
      (this.hidden && allowed) ||
      !allowed;
    const registryChanged = this.h?.devices !== h.devices;
    this.h = h;
    this.left = left;
    this.device = d;
    this.hidden = !allowed;
    if (reset) {
      this.open(null);
      this.$("#binding").hidden = !ieee(d);
      this.$("#scenes").hidden = !d || cardKey(d) !== catalogId(d);
      this.$("#scenes span").textContent = isButton(d)
        ? this.t("按键配置", "Buttons")
        : this.t("推荐场景", "Scenes");
      this.$("#automation span").textContent = this.t("自动化", "Automation");
      this.$("#binding span").textContent = this.t("设备绑定", "Binding");
      if (allowed && this.hasAttribute("device-bindings")) this.open("binding");
    } else if (binding && registryChanged) {
      const view = this.$("sonoff-toolkit-bindings");
      if (view?.devices) {
        view.h = h;
        view.render();
      }
    }
  }
  t(zh, en) {
    return localize(this.h, zh, en);
  }
  async open(mode) {
    this.run?.close?.();
    this.mode = mode;
    this.run = {};
    for (const b of this.shadowRoot.querySelectorAll("nav button"))
      b.setAttribute("aria-expanded", String(b.id === mode));
    this.box.replaceChildren();
    if (!mode) return;
    if (mode === "scenes" && this.$("#scenes").hidden) return;
    if (mode === "scenes" || mode === "automation") {
      // A SONOFF source can control another brand without displaying its card.
      // Resolve the same profile snapshot before building either target list.
      const run = this.run;
      if (
        Object.values(this.h.devices || {}).some(
          (d) =>
            ieee(d) && !d.parent_device_id && !catalogId(d) && !d.disabled_by,
        )
      ) {
        const pending = ensureProfiles(this.h);
        if (pending) {
          this.box.textContent = this.t("正在查询设备…", "Loading devices…");
          await pending;
          if (!this.valid(run)) return;
          this.box.replaceChildren();
        }
      }
    }
    if (mode === "scenes")
      showScenes(this, { freshId, label }).catch((err) => {
        if (this.mode === "scenes" && this.$("#feedback")) this.error(err);
      });
    else if (mode === "binding" && ieee(this.device)) this.binding();
    else if (isButton(this.device)) {
      this.box.innerHTML = `<small>${this.t("请在「按键配置」中设置单击、双击等动作。", "Assign gestures under Buttons.")}</small><aside id="related"></aside>`;
      this.related();
    } else this.automation();
  }
  valid(run) {
    return (
      this.isConnected &&
      this.run === run &&
      !this.hidden &&
      this.h.user?.is_admin &&
      this.h.connection?.connected !== false
    );
  }
  error(err) {
    const e = this.$("#feedback");
    e.setAttribute("role", "alert");
    if (this.mode === "binding" && err?.name === "TimeoutError") {
      e.textContent = this.t(
        "请求超时，请先读取绑定表核对结果。",
        "Request timed out. Check the binding table before retrying.",
      );
      return;
    }
    if (err?.name === "TimeoutError") {
      e.textContent = this.t(
        "请求超时，结果未确认。请先核对设备或自动化。",
        "Request timed out. Check the device or automation before trying again.",
      );
      return;
    }
    e.textContent =
      this.t(
        "请检查权限、设备状态和操作结果。",
        "Check permissions and device availability. ",
      ) + (err?.message || err?.body?.message || "");
  }
  review(text, button, submit) {
    const run = this.run;
    const form = this.$("#params") || this.$("fieldset"),
      box = this.$("#review");
    form.disabled = true;
    this.$("#feedback").textContent = "";
    box.innerHTML = `<p class="review"></p><div class="actions"><button id="back">${this.t("返回", "Back")}</button><button class="primary" id="confirm"></button></div>`;
    box.querySelector("p").textContent = text;
    const back = this.$("#back"),
      ok = this.$("#confirm");
    ok.textContent = button;
    back.onclick = () => {
      form.disabled = false;
      box.replaceChildren();
    };
    ok.onclick = async () => {
      if (ok.disabled || !ok.isConnected) return;
      if (!this.valid(run)) {
        this.error(Error(this.t("连接已断开。", "Disconnected.")));
        return;
      }
      ok.disabled = back.disabled = true;
      try {
        await submit();
      } catch (err) {
        if (this.run !== run) return;
        back.onclick();
        this.error(err);
      }
    };
  }
  async saveAutomation(key, config) {
    // A lost POST response is ambiguous. Never replay it automatically.
    try {
      await awaitResponse(
        this.h.callApi("POST", `config/automation/config/${key}`, config),
      );
    } catch (err) {
      throw Error(
        this.t(
          "未确认保存结果。先在 HA 自动化列表中核对名称，避免重复创建。",
          "Save not confirmed. Check the HA automation list before retrying.",
        ) +
          " " +
          (err?.body?.message || err?.message || ""),
      );
    }
  }
  async binding() {
    const run = this.run;
    const scoped = this.hasAttribute("device-bindings");
    const focus = ieee(this.device).toLowerCase();
    this.box.innerHTML = `<sonoff-toolkit-bindings></sonoff-toolkit-bindings>
 <b>${this.t("配置直绑", "Manage direct binding")}</b>
 <small>${
   scoped
     ? this.t(
         "默认由本机控制。选其他控制设备时，本机作为被控端。",
         "This device is the source by default. Choose another source to control this device.",
       )
     : this.t(
         "Zigbee 直绑由设备执行。仅列出 ZHA 返回的兼容目标，排除协调器。",
         "Direct Zigbee control. Only compatible targets are shown. The coordinator is excluded.",
       )
 }</small>
 <fieldset><label>${this.t("控制设备", "Source")}<select id="source"></select></label>
 <label>${this.t("被控设备", "Target")}<select id="target"></select></label>
 <div class="actions"><button class="primary" id="bind">${this.t("绑定", "Bind")}</button><button id="unbind" class="danger">${this.t("解绑", "Unbind")}</button></div></fieldset>
 <aside id="review"></aside><p id="feedback" aria-live="polite"></p>`;
    const source = this.$("#source"),
      target = this.$("#target"),
      info = this.$("#feedback");
    const toggle = () => {
      this.$("#bind").disabled = this.$("#unbind").disabled = !target.value;
    };
    toggle();
    const usable = (row) => {
      const d = this.h.devices[row.device_reg_id];
      return (
        !row.active_coordinator &&
        row.available !== false &&
        row.nwk !== 0 &&
        d &&
        !d.disabled_by &&
        !this.left.has(d.id) &&
        ieee(d)?.toLowerCase() === row.ieee?.toLowerCase()
      );
    };
    const pairs = (rows) =>
      rows.map((row) => [
        row.ieee,
        deviceLabel(this.h, this.h.devices[row.device_reg_id]),
      ]);
    info.textContent = this.t("正在查询设备…", "Loading devices…");
    try {
      const rows = await awaitResponse(this.h.callWS({ type: "zha/devices" }));
      if (!this.valid(run)) return;
      const view = this.$("sonoff-toolkit-bindings");
      view.toggleAttribute("map-first", scoped);
      if (scoped) {
        const configure = document.createElement("button");
        configure.textContent = this.t("配置直绑", "Manage direct binding");
        configure.slot = "actions";
        configure.className = "primary";
        configure.onclick = () => {
          const form = this.$("fieldset");
          form.scrollIntoView({ block: "center" });
          source.focus({ preventScroll: true });
        };
        view.append(configure);
      }
      view.start(
        this.h,
        () => this.valid(run),
        ieee(this.device),
        rows,
        this.left,
      );
      const devices = rows.filter(usable);
      choices(source, pairs(devices), this.t("选择控制设备", "Choose source"));
      source.value =
        devices.find((row) => row.device_reg_id === this.device.id)?.ieee || "";
      let query = 0;
      target.onchange = toggle;
      const loadTargets = async (preferred) => {
        const seq = ++query;
        choices(target, []);
        toggle();
        if (!source.value) {
          info.textContent = this.t(
            "请选择 ZHA 控制设备。",
            "Choose a ZHA source.",
          );
          return;
        }
        info.removeAttribute("role");
        info.textContent = this.t(
          "正在查询兼容目标…",
          "Checking compatibility…",
        );
        try {
          const matches = await awaitResponse(
            this.h.callWS({
              type: "zha/devices/bindable",
              ieee: source.value,
            }),
          );
          if (!this.valid(run) || query !== seq) return;
          const targets = matches.filter(
            (row) =>
              usable(row) &&
              row.ieee !== source.value &&
              (!scoped ||
                source.value.toLowerCase() === focus ||
                row.ieee.toLowerCase() === focus) &&
              devices.some((d) => d.ieee === row.ieee),
          );
          choices(
            target,
            pairs(targets),
            this.t("选择被控设备", "Choose target"),
          );
          const selected = targets.find(
            (row) => row.ieee.toLowerCase() === preferred,
          );
          if (selected) target.value = selected.ieee;
          else if (
            scoped &&
            source.value.toLowerCase() !== focus &&
            targets.length
          )
            target.value = targets[0].ieee;
          toggle();
          info.textContent = targets.length
            ? this.t(
                "兼容列表不代表已绑定。",
                "Compatibility does not indicate an existing binding.",
              )
            : this.t(
                "没有兼容的直绑目标。可改用自动化。",
                "No compatible target. Try an automation.",
              );
        } catch (err) {
          if (this.run === run && query === seq) this.error(err);
        }
      };
      source.onchange = () => loadTargets();
      loadTargets();
      view.selectPair = (a, b) => {
        if (!this.valid(run) || this.$("fieldset").disabled) return;
        source.value =
          devices.find((row) => row.ieee.toLowerCase() === a)?.ieee || "";
        loadTargets(b);
        source.scrollIntoView({ block: "center" });
        source.focus({ preventScroll: true });
      };
      for (const op of ["bind", "unbind"]) {
        const button = this.$(`#${op}`);
        button.onclick = () => {
          const a = source.value,
            b = target.value;
          if (
            !a ||
            !b ||
            a === b ||
            (scoped && ![a.toLowerCase(), b.toLowerCase()].includes(focus))
          )
            return;
          const title = button.textContent;
          this.review(
            `${title} · ${source.selectedOptions[0].text} → ${target.selectedOptions[0].text}\n` +
              this.t(
                "操作会影响两台设备间所有匹配的簇。",
                "This affects all matching clusters between these devices.",
              ),
            this.t("确认", "Confirm") + ` ${title}`,
            async () => {
              // Bindable lists describe compatible targets only. Re-read
              // the source too, including its current HA registration.
              const [live, matches] = await awaitResponse(
                Promise.all([
                  this.h.callWS({ type: "zha/devices" }),
                  this.h.callWS({ type: "zha/devices/bindable", ieee: a }),
                ]),
              );
              if (!this.valid(run)) return;
              if (
                !matches.some((row) => row.ieee === b && usable(row)) ||
                ![a, b].every((id) =>
                  live.some(
                    (row) =>
                      row.ieee === id &&
                      usable(row) &&
                      devices.some(
                        (d) =>
                          d.ieee === id &&
                          d.device_reg_id === row.device_reg_id,
                      ),
                  ),
                )
              )
                throw Error(
                  this.t(
                    "设备已变更，请重新选择。",
                    "Device changed. Reopen binding.",
                  ),
                );
              await awaitResponse(
                this.h.callWS({
                  type: `zha/devices/${op}`,
                  source_ieee: a,
                  target_ieee: b,
                }),
              );
              if (!this.valid(run)) return;
              // ZHA can acknowledge the overall operation even if individual
              // cluster requests failed. Report only what the source confirms.
              info.textContent = this.t(
                "请求已发送，正在核对控制设备的绑定表…",
                "Request sent. Reading the source binding table…",
              );
              const table = await view.scan([a.toLowerCase()]);
              if (!this.valid(run)) return;
              this.$("#back").onclick();
              if (!table?.rows || table.error) {
                info.setAttribute("role", "alert");
                info.textContent = this.t(
                  "结果未确认，请唤醒控制设备并重读绑定表。",
                  "Unconfirmed. Wake the source and read its binding table again.",
                );
                return;
              }
              const linked = table.rows.some(
                (r) =>
                  r.source?.toLowerCase() === a.toLowerCase() &&
                  r.target?.toLowerCase() === b.toLowerCase(),
              );
              info.setAttribute(
                "role",
                linked === (op === "bind") ? "status" : "alert",
              );
              info.textContent = linked
                ? this.t(
                    "已重读，表中有这两台设备的直绑记录。",
                    "Read back a direct binding for this pair.",
                  )
                : this.t(
                    "已重读，表中没有这两台设备的直绑记录。",
                    "No direct binding for this pair in the new reading.",
                  );
            },
          );
        };
      }
    } catch (err) {
      if (this.run === run) this.error(err);
    }
  }
  automation() {
    const run = this.run,
      h = this.h,
      id = this.device.id;
    this.box.innerHTML = `<fieldset>
 <label>${this.t("触发实体", "When")}<select id="trigger"></select></label>
 <label>${this.t("状态变化", "Changes to")}<select id="transition"></select></label>
 <label>${this.t("执行实体", "Control")}<select id="actuator"></select></label>
 <label>${this.t("执行动作", "Action")}<select id="action"></select></label>
 <label>${this.t("自动化名称", "Automation name")}<input id="alias" maxlength="160"></label>
 <button id="create" class="primary">${this.t("预览自动化", "Review automation")}</button>
 </fieldset><aside id="review"></aside><p id="feedback" aria-live="polite"></p><aside id="related"></aside>`;
    const trigger = this.$("#trigger"),
      transition = this.$("#transition"),
      actuator = this.$("#actuator"),
      action = this.$("#action"),
      alias = this.$("#alias");
    const own = (e) =>
      ownerDevice(h, h.entities[e.entity_id]?.device_id)?.id === id &&
      !h.entities[e.entity_id].hidden_by &&
      h.entities[e.entity_id].platform === transport(this.device);
    const states = Object.values(h.states).filter(
      (e) =>
        e?.entity_id &&
        selectable(h, e.entity_id, this.left) &&
        (ownerDevice(h, h.entities[e.entity_id]?.device_id)?.id !== id ||
          own(e)),
    );
    const binary = states.filter((e) =>
      e.entity_id.startsWith("binary_sensor."),
    );
    const targets = states.filter(
      (e) =>
        automationTarget(h, e.entity_id, this.left) ||
        automationTarget(h, e.entity_id, this.left, "alarm"),
    );
    const incoming = targets.filter(own);
    if (
      cardKey(this.device) === generic &&
      !incoming.length &&
      !binary.some(own)
    ) {
      this.box.innerHTML =
        '<a href="/config/automation/new"></a><aside id="related"></aside>';
      this.$("#tools a").textContent = this.t(
        "在 HA 中创建自动化",
        "Create automation in HA",
      );
      this.related();
      return;
    }
    const pairs = (list) => list.map((e) => [e.entity_id, label(h, e)]);
    const pick = this.t("请选择", "Select");
    choices(
      trigger,
      pairs(
        incoming.length
          ? [...binary.filter((e) => !own(e)), ...binary.filter(own)]
          : binary.filter(own),
      ),
      pick,
    );
    choices(
      action,
      [
        ["turn_on", this.t("打开", "Turn on")],
        ["turn_off", this.t("关闭", "Turn off")],
      ],
      pick,
    );
    let edited = false;

    const refresh = () => {
      const ready =
        trigger.value && transition.value && actuator.value && action.value;
      if (!edited)
        alias.value = ready
          ? `${uniqueId(h, this.device)} ${h.states[trigger.value].attributes.friendly_name || trigger.value} ${transition.selectedOptions[0].text} → ${action.selectedOptions[0].text} ${h.states[actuator.value].attributes.friendly_name || actuator.value}`.slice(
              0,
              160,
            )
          : "";
      this.$("#create").disabled = !ready || !alias.value.trim();
    };
    alias.oninput = () => {
      edited = true;
      refresh();
    };
    transition.onchange = actuator.onchange = action.onchange = refresh;
    trigger.onchange = () => {
      const src = h.states[trigger.value];
      const kind = src?.attributes.device_class;
      const titles = {
        occupancy: [this.t("有人", "Occupied"), this.t("无人", "Clear")],
        motion: [this.t("检测到移动", "Motion"), this.t("无移动", "Clear")],
        door: [this.t("打开", "Open"), this.t("关闭", "Closed")],
        tamper: [
          this.t("触发防拆", "Tampered"),
          this.t("防拆恢复", "Restored"),
        ],
      }[kind] || [this.t("开启", "On"), this.t("关闭", "Off")];
      choices(
        transition,
        titles.map((t, i) => [i ? "off" : "on", t]),
        pick,
      );
      const list = src
        ? own(src)
          ? targets.filter((e) => !own(e))
          : incoming
        : [];
      choices(actuator, pairs(list), pick);
      if (list.length === 1) actuator.value = list[0].entity_id;
      this.$("#feedback").textContent =
        !binary.length || !trigger.options[1]
          ? this.t("请先启用触发传感器。", "Enable a trigger sensor first.")
          : src && !list.length
            ? this.t(
                "未找到可控的灯、风扇或开关。",
                "No available lights, fans or switches.",
              )
            : "";
      refresh();
    };
    if (trigger.options.length === 2) trigger.selectedIndex = 1;
    trigger.onchange();
    this.$("#create").onclick = () => {
      const a = trigger.value,
        b = actuator.value,
        to = transition.value,
        service = action.value;
      if (!a || !b || !to || !service || !alias.value.trim()) return;
      const config = {
        alias: alias.value.trim(),
        triggers: [
          {
            trigger: "state",
            entity_id: a,
            from: to === "on" ? "off" : "on",
            to,
          },
        ],
        conditions: [],
        actions: [
          { action: `${b.split(".")[0]}.${service}`, target: { entity_id: b } },
        ],
        mode: "single",
      };
      const alarm =
        h.entities[b]?.translation_key === "alarm_active" &&
        service === "turn_on";
      const note = alarm
        ? this.t(
            "触发时会启动报警器。",
            "This will activate the siren when triggered.",
          )
        : "";
      this.review(
        `${trigger.selectedOptions[0].text} (${a}) · ${transition.selectedOptions[0].text} → ${action.selectedOptions[0].text} ${actuator.selectedOptions[0].text} (${b}) ${note}`,
        this.t("保存并启用", "Save and enable"),
        async () => {
          for (const key of [a, b]) {
            if (!unchanged(h, this.h, key, this.left))
              throw Error(
                this.t(
                  "实体已变更，请重新选择。",
                  "Entity changed. Reopen automation.",
                ),
              );
          }
          const mode =
            h.entities[b]?.translation_key === "alarm_active"
              ? "alarm"
              : "ordinary";
          if (!automationTarget(this.h, b, this.left, mode))
            throw Error(
              this.t(
                "目标已变化，请重新选择。",
                "Target changed. Reopen automation.",
              ),
            );
          const key = freshId();
          await this.saveAutomation(key, config);
          if (this.run !== run) return;
          this.$("fieldset").hidden = true;
          this.$("#review").replaceChildren(this.editLink(key, config.alias));
          this.$("#feedback").textContent = this.t(
            "已保存。可在 HA 中继续编辑或停用。",
            "Saved. Edit or disable it in Home Assistant.",
          );
        },
      );
    };
    this.related();
  }
  related() {
    const run = this.run,
      id = this.device.id;
    this.h
      .callWS({ type: "search/related", item_type: "device", item_id: id })
      .then((result) => {
        if (this.run !== run) return;
        const links = (result.automation || [])
          .map((key) => this.h.states[key])
          .filter((e) => e?.attributes.id)
          .map((e) => diagnosis(this, run, e));
        if (!links.length)
          this.$("#related").textContent = this.t(
            "暂无关联自动化。",
            "No related automations.",
          );
        else
          this.$("#related").append(
            this.t("相关自动化", "Related automations"),
            ...links,
          );
      })
      .catch(() => {
        if (this.valid(run))
          this.$("#related").textContent = this.t(
            "关联规则读取失败，请重新打开。",
            "Unable to read related rules. Reopen to retry.",
          );
      });
  }
  editLink(id, title) {
    const link = document.createElement("a");
    link.href = `/config/automation/edit/${encodeURIComponent(id)}`;
    link.textContent = title;
    return link;
  }
}
if (!customElements.get("sonoff-toolkit-links"))
  customElements.define("sonoff-toolkit-links", Links);
