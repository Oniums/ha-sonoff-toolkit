import { localize } from "./locale.js";
import { catalogId, ownerDevice, transport } from "./identity.js";
// HA replaces the registry when entity membership changes. Share the index across
// auto and manual cards, but never combine entities from different platforms.
const indexes = new WeakMap();
function deviceEntries(h, d, disabled = false) {
  const registry = h.entities,
    platform = transport(d);
  if (!registry || !platform || !h.devices) return [];
  // Changing a child link or disabling a channel need not change h.entities.
  if (indexes.get(registry)?.devices !== h.devices) {
    const byDevice = new Map();
    for (const ref of Object.values(registry)) {
      if (!ref.device_id) continue;
      const owner = ownerDevice(h, ref.device_id);
      if (!owner || h.devices[ref.device_id]?.disabled_by) continue;
      const key = `${ref.platform}:${owner.id}:${!!ref.disabled_by}`;
      if (!byDevice.has(key)) byDevice.set(key, []);
      byDevice.get(key).push(ref);
    }
    indexes.set(registry, { devices: h.devices, byDevice });
  }
  const entries =
    indexes.get(registry).byDevice.get(`${platform}:${d.id}:${disabled}`) || [];
  return catalogId(d) ? entries : entries.filter((ref) => !ref.hidden_by);
}

const usable = (v) =>
  v != null &&
  !["", "unknown", "unavailable"].includes(String(v).trim().toLowerCase());
function firmware(h, d, entries = deviceEntries(h, d)) {
  let value = d?.sw_version;
  // Z2M sets its bridge version when the device software build is unknown.
  if (transport(d) === "mqtt" && /^Zigbee2MQTT\s/i.test(value)) value = null;
  if (!usable(value)) {
    for (const ref of entries) {
      const attrs = h.states[ref.entity_id]?.attributes;
      if (
        ref.entity_id.startsWith("update.") &&
        (attrs?.device_class === "firmware" ||
          ref.translation_key === "firmware") &&
        usable(attrs?.installed_version)
      ) {
        value = attrs.installed_version;
        break;
      }
    }
  }
  if (!usable(value)) return "—";
  const raw = String(value).trim();
  // Preserve dotted and vendor-specific versions exactly as reported.
  return /^0x[0-9a-f]{1,8}$/i.test(raw)
    ? `0x${raw.slice(2).toUpperCase().padStart(8, "0")}`
    : raw;
}
const icons = {
  battery:
    "M9 2h6M7 5h10q1 0 1 1v14q0 1-1 1H7q-1 0-1-1V6q0-1 1-1ZM9 12h6m-6 3h6m-6 3h6",
  power: "M9 3v5m6-5v5M6 8h12v4a6 6 0 0 1-12 0ZM12 18v4",
  tamper: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM12 7v5m0 3v.3",
  light:
    "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  firmware:
    "M7 5h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V7q0-2 2-2M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9z",
};
const names = {
  firmware: ["固件", "Firmware"],
  battery: ["电量", "Battery"],
  power: ["供电", "Power"],
  tamper: ["防拆", "Tamper"],
  light: ["照度", "Illuminance"],
  ambient: ["光照", "Light"],
};
const ids = ["firmware", "battery", "power", "light", "tamper"];
const validReadings = (required = []) =>
  Array.isArray(required) && required.every((id) => ids.includes(id));
const markup = ids
  .map(
    (id) =>
      `<div class="metric" data-metric="${id}" hidden><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[id]}"/></svg><span class="label"></span><b id="${id}" dir="auto"></b></div>`,
  )
  .join("");
function renderReadings(card, device) {
  const { entries, _hass: h } = card;
  const required = card.constructor.layout.readings || [];
  const block = card.$(".metrics");
  block.hidden = !device;
  const t = (zh, en) => localize(h, zh, en);
  const signals = {};
  const disabled = new Set();
  for (const entry of [...entries, ...deviceEntries(h, device, true)]) {
    const entity = h.states[entry.entity_id];
    const dc =
      entity?.attributes.device_class ||
      entry.device_class ||
      entry.original_device_class;
    const key = entry.translation_key;
    const domain = entry.entity_id.split(".")[0];
    let id;
    if (domain === "sensor") {
      if (dc === "battery") id = "battery";
      else if (dc === "illuminance") id = "light";
      else if (["illumination", "last_illumination_state"].includes(key))
        id = "ambient";
    } else if (domain === "binary_sensor") {
      if (key === "external_power") id = "power";
      else if (key === "tamper" || dc === "tamper") id = "tamper";
    }
    if (domain === "update" && (dc === "firmware" || key === "firmware"))
      id = "firmware";
    if (id && entry.disabled_by) disabled.add(id);
    else if (id && !usable(signals[id]?.state)) signals[id] = entity || null;
  }
  const { battery, power, tamper, light, ambient } = signals;
  const number = (e, unit, glue = "") =>
    usable(e?.state) && Number.isFinite(Number(e.state))
      ? `${Number(e.state)}${glue}${e.attributes.unit_of_measurement || unit}`
      : "—";
  const binary = (e, on, off) =>
    e?.state === "on" ? on : e?.state === "off" ? off : "—";
  const lux = usable(light?.state) || !("ambient" in signals);
  const ambientText = () =>
    ({ dark: t("暗", "Dark"), light: t("亮", "Bright") })[
      String(ambient.state).toLowerCase()
    ] ||
    h.formatEntityState?.(ambient) ||
    ambient.state;
  const values = {
    firmware: firmware(h, device, entries),
    battery: number(battery, "%"),
    power: binary(power, t("外部电源", "External"), t("电池", "Battery")),
    light: lux
      ? number(light, "lx", " ")
      : usable(ambient?.state)
        ? ambientText()
        : "—",
    tamper: binary(tamper, t("已触发", "Triggered"), t("正常", "Normal")),
  };
  let count = 0;
  for (const row of block.children) {
    const id = row.dataset.metric;
    const key = id === "light" && !lux ? "ambient" : id;
    row.hidden = !(
      id === "firmware" ||
      required.includes(id) ||
      key in signals
    );
    if (!row.hidden) count++;
    const label = localize(h, ...names[key]);
    const missing =
      signals[key]?.state === "unavailable"
        ? t("不可用", "Unavailable")
        : !(key in signals) && disabled.has(key)
          ? t("未启用", "Disabled")
          : !(key in signals) && key !== "firmware"
            ? t("无对应实体", "No entity")
            : t("未知", "Unknown");
    const value =
      values[id] === "—" && id !== "firmware" ? missing : values[id];
    row.title = label + " · " + (value === "—" ? missing : value);
    row.lastElementChild.setAttribute("aria-label", row.title);
    if (row.children[1].textContent !== label)
      row.children[1].textContent = label;
    if (row.lastElementChild.textContent !== value)
      row.lastElementChild.textContent = value;
    row.classList.toggle("warning", id === "tamper" && tamper?.state === "on");
  }
  block.dataset.count = String(count);
}

export { deviceEntries, firmware, markup, renderReadings, validReadings };
