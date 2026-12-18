import { catalog, quickControl } from "./catalog.js";
import { catalogId, ownerDevice, selectable, transport } from "./identity.js";
import { deviceEntries } from "./readings.js";
import { describe, profilesPending } from "./zigbee.js";

// The same descriptors drive rendering and dispatch. In particular, neither a
// Zigbee endpoint type nor a service name from the DOM can authorize a write.
const has = (mask, flag) =>
  Number.isInteger(mask) && mask >= 0 && (mask & flag) === flag;
const percent = (n) => Number.isFinite(n) && n >= 0 && n <= 100;
const strings = (values) =>
  Array.isArray(values) ? values.filter((v) => typeof v === "string" && v) : [];
const protectedRoles = new Set(["security", "pump", "infrastructure"]);
const blindTypes = new Set(["blind", "curtain", "shade", "shutter", "awning"]);

// Only ordinary outputs are suitable as quick switches or automation targets.
// Alarm enables, child locks and configuration switches belong in native HA.
export function ordinaryOutput(ref, e, profile) {
  if (
    !ref ||
    !e ||
    ref.entity_category ||
    ref.disabled_by ||
    ref.hidden_by ||
    [...profile.roles].some((k) => protectedRoles.has(k)) ||
    (profile.roles.has("remote") &&
      !["light", "outlet", "fan"].some((role) => profile.roles.has(role))) ||
    profile.kinds.has("security") ||
    profile.kinds.has("pump")
  )
    return false;
  const domain = ref.entity_id.split(".")[0];
  if (domain === "light") return true;
  if (domain === "fan") return has(e.attributes.supported_features, 16 | 32);
  if (domain !== "switch") return false;
  // An uncatalogued ZHA switch can be a pump or alarm relay. Require a
  // matching output endpoint even if HA calls the entity a plain switch.
  if (ref.platform === "zha" && !profile.roles.has("outlet")) return false;
  const dc =
    e.attributes.device_class || ref.device_class || ref.original_device_class;
  return (
    (!ref.translation_key ||
      ["switch", "outlet", "on_off"].includes(ref.translation_key)) &&
    (["switch", "outlet"].includes(dc) || (!dc && profile.roles.has("outlet")))
  );
}

/** Resolve every action picker and its final dispatch against the same live
 * registry. Only a reviewed siren action may target a 09P alarm switch. */
export function automationTarget(h, id, left, mode = "ordinary") {
  if (
    !id ||
    !/^(light|switch|fan|scene|script)\./.test(id) ||
    !selectable(h, id, left)
  )
    return false;
  if (mode === "light" && !id.startsWith("light.")) return false;
  if (h.states[id].state === "unknown" && !/^(scene|script)\./.test(id))
    return false;
  const ref = h.entities[id] || { entity_id: id };
  const d = ownerDevice(h, ref.device_id);
  const via = transport(d);
  if (via && ref.platform !== via) return false;
  const group = catalog.get(catalogId(d))?.group;
  if (mode === "alarm")
    return (
      via === "zha" &&
      group === "alarm" &&
      id.startsWith("switch.") &&
      ref.translation_key === "alarm_active"
    );
  if (ref.entity_category) return false;
  if (mode === "press" && /^(scene|script)\./.test(id)) return true;
  if (group) return quickControl(group, ref);
  // HA helpers without a physical device can expose plain switches with no
  // device class. Do not apply this fallback to a Zigbee device's controls.
  if (
    !ref.device_id &&
    id.startsWith("switch.") &&
    !ref.translation_key &&
    !h.states[id].attributes.device_class &&
    !ref.device_class &&
    !ref.original_device_class
  )
    return true;
  if (via === "zha" && profilesPending(h)) return false;
  const profile = via
    ? describe(h, d, deviceEntries(h, d))
    : { roles: new Set(), kinds: new Set() };
  return ordinaryOutput(ref, h.states[id], profile);
}

export function capabilities(h, ref, e, profile, t) {
  if (
    !h.user?.is_admin ||
    ref.entity_category ||
    ref.disabled_by ||
    ref.hidden_by
  )
    return [];
  const a = e.attributes,
    features = a.supported_features;
  const domain = ref.entity_id.split(".")[0];
  const list = [];
  const range = (key, label, action, current, min, max, unit, step = 1) => {
    const valid = Number.isFinite(current) && current >= min && current <= max;
    if (
      Number.isFinite(min) &&
      Number.isFinite(max) &&
      min < max &&
      Number.isFinite(step) &&
      step > 0
    )
      list.push({
        type: "range",
        key,
        label,
        action,
        value: valid ? current : null,
        min,
        max,
        unit,
        step,
        apply: t("应用", "Apply"),
      });
  };
  const choice = (key, label, action, value, options) => {
    const allowed = strings(options);
    if (allowed.length)
      list.push({
        type: "select",
        key,
        label,
        action,
        value: allowed.includes(value) ? value : "",
        options: allowed,
      });
  };
  if (ordinaryOutput(ref, e, profile)) {
    if (["on", "off"].includes(e.state))
      list.push({
        type: "toggle",
        key: "toggle",
        action: e.state === "on" ? "turn_off" : "turn_on",
      });
    if (domain === "light") {
      const modes = strings(a.supported_color_modes);
      const color = modes.some((m) =>
        ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(m),
      );
      if (
        color ||
        modes.some((m) => ["brightness", "color_temp", "white"].includes(m))
      )
        range(
          "brightness_pct",
          t("亮度", "Brightness"),
          "turn_on",
          Number.isFinite(a.brightness) &&
            a.brightness > 0 &&
            a.brightness <= 255
            ? Math.max(1, Math.round((a.brightness * 100) / 255))
            : null,
          1,
          100,
          "%",
        );
      if (modes.includes("color_temp") && a.min_color_temp_kelvin > 0)
        range(
          "color_temp_kelvin",
          t("色温", "Color temperature"),
          "turn_on",
          a.color_temp_kelvin,
          a.min_color_temp_kelvin,
          a.max_color_temp_kelvin,
          " K",
        );
      if (color) {
        const rgb = a.rgb_color;
        const value =
          Array.isArray(rgb) &&
          rgb.length === 3 &&
          rgb.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)
            ? "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("")
            : null;
        list.push({
          key: "rgb_color",
          type: "color",
          action: "turn_on",
          label: t("颜色", "Color"),
          value,
        });
      }
      if (has(features, 4))
        choice(
          "effect",
          t("灯效", "Effect"),
          "turn_on",
          a.effect,
          a.effect_list,
        );
    }
    if (domain === "fan") {
      if (
        has(features, 1) &&
        percent(a.percentage) &&
        Number.isFinite(a.percentage_step) &&
        a.percentage_step > 0 &&
        a.percentage_step <= 100
      )
        range(
          "percentage",
          t("风速", "Speed"),
          "set_percentage",
          a.percentage,
          0,
          100,
          "%",
          Number.isInteger(a.percentage_step) && 100 % a.percentage_step === 0
            ? a.percentage_step
            : 1,
        );
      if (has(features, 8))
        choice(
          "preset_mode",
          t("预设", "Preset"),
          "set_preset_mode",
          a.preset_mode,
          a.preset_modes,
        );
      if (has(features, 2) && typeof a.oscillating === "boolean")
        list.push({
          type: "choice",
          key: "oscillating",
          label: t("摆风", "Oscillation"),
          action: "oscillate",
          value: String(a.oscillating),
          options: [
            ["false", t("关闭", "Off")],
            ["true", t("开启", "On")],
          ],
        });
    }
    for (const c of list) if (c.key !== "toggle") c.disabled = e.state !== "on";
  }
  if (
    domain === "cover" &&
    blindTypes.has(
      a.device_class || ref.device_class || ref.original_device_class,
    )
  ) {
    for (const [bit, action, zh, en] of [
      [1, "open_cover", "打开", "Open"],
      [8, "stop_cover", "停止", "Stop"],
      [2, "close_cover", "关闭", "Close"],
      [16, "open_cover_tilt", "展开叶片", "Open tilt"],
      [64, "stop_cover_tilt", "停止倾斜", "Stop tilt"],
      [32, "close_cover_tilt", "合拢叶片", "Close tilt"],
    ]) {
      if (has(features, bit))
        list.push({ key: action, type: "button", action, label: t(zh, en) });
    }
    if (has(features, 4))
      range(
        "position",
        t("开合度", "Position"),
        "set_cover_position",
        a.current_position,
        0,
        100,
        "%",
      );
    if (has(features, 128))
      range(
        "tilt_position",
        t("叶片角度", "Tilt"),
        "set_cover_tilt_position",
        a.current_tilt_position,
        0,
        100,
        "%",
      );
  }
  if (
    domain === "climate" &&
    has(features, 1) &&
    e.state !== "off" &&
    e.state !== "heat_cool" &&
    Number.isFinite(a.target_temp_step)
  )
    range(
      "temperature",
      t("目标温度", "Target temperature"),
      "set_temperature",
      a.temperature,
      a.min_temp,
      a.max_temp,
      h.config?.unit_system?.temperature || "",
      a.target_temp_step,
    );
  return list;
}

export function serviceData(c, raw) {
  if (!c || c.disabled) return null;
  if (c.type === "toggle" || c.type === "button") return {};
  if (c.type === "select")
    return c.options.includes(raw) ? { [c.key]: raw } : null;
  if (c.type === "choice")
    return ["true", "false"].includes(raw) ? { [c.key]: raw === "true" } : null;
  if (c.type === "color") {
    if (!/^#[0-9a-f]{6}$/i.test(raw)) return null;
    return {
      rgb_color: raw
        .slice(1)
        .match(/../g)
        .map((v) => parseInt(v, 16)),
    };
  }
  const n = Number(raw),
    steps = (n - c.min) / c.step;
  if (
    !raw ||
    !Number.isFinite(n) ||
    n < c.min ||
    n > c.max ||
    Math.abs(Math.round(steps) - steps) > 1e-6
  )
    return null;
  return { [c.key]: n };
}

export const controlsStyle = `
.entity{flex-wrap:wrap}.extras{flex:1 0 100%;min-width:0;display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.extras:empty{display:none}.extras label{flex:1 0 100%;min-width:0;display:grid;align-items:center;grid-template-columns:minmax(0,1fr) minmax(0,2fr);font-size:13px;padding:2px 8px;gap:5px;overflow-wrap:anywhere}
.extras label.range{grid-template-columns:minmax(0,1fr) minmax(0,1.65fr) auto}
.extras input,.extras select{min-width:0;width:100%;font:inherit;min-height:36px;accent-color:var(--blue);color:inherit}
.extras select,.extras input[type=color],.extras input[type=number],.entity .extras button{border:1px solid var(--line);border-radius:10px;background:var(--paper);padding:5px}
.extras .number{flex:1 1 140px}.extras .number+button{flex:none;min-width:56px}
.extras input[type=color]{cursor:pointer;width:100%}.extras output{text-align:end;font-weight:600}
.extras button{flex:auto}.extras :disabled{opacity:.5}.extras .absent{color:var(--muted);text-align:end}
@container(max-width:310px){.extras label.range{grid-template-columns:minmax(0,1fr) auto}.range input{grid-area:2/1/3/3}}
`;

// Keep inputs mounted while unrelated readings change. Only a committed change
// sends a service call. A detached slider or outdated selection has no effect.
export function renderControls(row, items, disabled, send) {
  const box = row.querySelector(".extras");
  const signature = JSON.stringify([items, disabled]);
  if (box.signature === signature) return;
  box.signature = signature;
  box.replaceChildren();
  for (const c of items) {
    if (c.type === "toggle") continue;
    const input = document.createElement(
      c.type === "button"
        ? "button"
        : ["select", "choice"].includes(c.type)
          ? "select"
          : "input",
    );
    input.dataset.control = c.key;
    input.disabled = !!(disabled || c.disabled);
    input.setAttribute("aria-label", c.label);
    const submit = () => {
      if (!input.disabled && input.isConnected && row.contains(input))
        send(c.key, input.value);
    };
    if (c.type === "button") {
      input.type = "button";
      input.textContent = c.label;
      input.onclick = submit;
      box.append(input);
      continue;
    }
    const label = document.createElement("label");
    label.className = c.type;
    label.append(c.label);
    box.append(label);
    if (c.type === "range" && c.value === null) {
      // Color lamps often omit the current white point while in RGB mode.
      // Accept an explicit value, never synthesize a midpoint for the slider.
      if (!disabled && !c.disabled && c.key === "color_temp_kelvin") {
        label.className = "number";
        Object.assign(input, {
          type: "number",
          min: c.min,
          max: c.max,
          step: c.step,
          placeholder: c.min + "–" + c.max + c.unit,
        });
        input.required = true;
        const apply = document.createElement("button");
        apply.type = "button";
        apply.textContent = c.apply;
        apply.onclick = () => {
          if (input.reportValidity()) submit();
        };
        label.append(input);
        box.append(apply);
        continue;
      }
      const blank = document.createElement("span");
      blank.className = "absent";
      blank.textContent = "—";
      label.append(blank);
      continue;
    }
    label.append(input);
    if (c.type === "choice") {
      for (const [value, text] of c.options)
        input.append(new Option(text, value));
    } else if (c.type === "select") {
      if (!c.value) input.append(new Option("—", ""));
      for (const v of c.options) input.append(new Option(v, v));
    } else input.type = c.type;
    if (c.type === "range") {
      Object.assign(input, { min: c.min, max: c.max, step: c.step });
      const output = document.createElement("output");
      output.textContent = c.value + c.unit;
      input.oninput = () => {
        output.textContent = input.value + c.unit;
      };
      label.append(output);
    }
    if (c.value !== null) input.value = c.value;
    else if (c.type === "color") {
      // No reported RGB value in white mode. Do not imply that it is black.
      input.style.opacity = "0";
      input.style.position = "absolute";
      input.style.inset = "0";
      input.style.height = "100%";
      const picker = document.createElement("span");
      picker.style.cssText =
        "position:relative;display:grid;place-items:center;min-height:36px;border-radius:9px;background:linear-gradient(115deg,#d37c8a,#efd392,#7acbaf,#849cdf);color:#162334";
      picker.textContent = "＋";
      label.append(picker);
      picker.append(input);
    }
    input.onchange = submit;
  }
}
