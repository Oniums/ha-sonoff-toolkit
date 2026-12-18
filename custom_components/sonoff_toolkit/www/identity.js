import { catalogModel, dedicated, generic } from "./catalog.js";
import { profileFor } from "./zigbee.js";
const chinese = (h) => /^zh/i.test(h?.language || navigator.language);
const matter = (d) => d?.identifiers?.some(([domain]) => domain === "matter");
// Only discovery identifiers produced for physical Z2M devices. Never accept a
// generic MQTT device, a group, or a broker/bridge as a Zigbee endpoint.
function mqttAddress(d) {
  return d?.identifiers
    ?.find(
      ([domain, id]) =>
        domain === "mqtt" && /^zigbee2mqtt_0x[0-9a-f]{16}$/i.test(id),
    )?.[1]
    .slice(-16);
}
const physicalId = (d) => ieee(d) || mqttAddress(d) || d?.id;
function model(d) {
  const raw = d?.model?.trim().toUpperCase();
  if (ieee(d) || !matter(d))
    return (
      catalogModel(d, !ieee(d) && !!mqttAddress(d)) ||
      d?.model_id?.trim() ||
      raw
    );
  const id = [raw, d?.model_id]
    .join(" ")
    .toUpperCase()
    .match(/\bSNZT-0[34]P\b/)?.[0];
  if (id) return id;
  if (/sonoff|itead|ewelink/i.test(d.manufacturer)) {
    if (/^(SONOFF )?SENSEGUARD MOTION GEN ?3$/.test(raw)) return "SNZT-03P";
    if (/^(SONOFF )?SENSEGUARD DW GEN ?3$/.test(raw)) return "SNZT-04P";
  }
  return raw;
}
const ieee = (d) => d?.identifiers?.find(([domain]) => domain === "zha")?.[1];
/** Resolve a channel only through HA's explicit ZHA parent link. A bridge
 * (via_device_id) is never the owner. Reject stale links after re-pairing. */
function ownerDevice(h, id) {
  const d = h.devices?.[id];
  if (!d?.parent_device_id || !ieee(d)) return d;
  const parent = h.devices[d.parent_device_id];
  const address = ieee(parent)?.toLowerCase();
  if (
    !address ||
    parent.parent_device_id ||
    parent.config_entry_id !== d.config_entry_id ||
    !ieee(d)
      .toLowerCase()
      .startsWith(address + "-")
  )
    return;
  return parent;
}

/** Label split outputs using HA's user name or channel name, even for
 * identical relay descriptions on the same physical wall switch. */
function entityLabel(h, e) {
  const ref = h.entities[e.entity_id];
  const d = h.devices?.[ref?.device_id];
  const name = e.attributes.friendly_name || ref?.name || e.entity_id;
  const channel = d?.parent_device_id && (d.name_by_user || d.name);
  return channel && !name.includes(channel) ? channel + " · " + name : name;
}
const nameOf = (d) => d.name_by_user || d.name || d.model || d.id;
const transport = (d) =>
  ieee(d)
    ? "zha"
    : matter(d) && ["SNZT-03P", "SNZT-04P"].includes(model(d))
      ? "matter"
      : !matter(d) && mqttAddress(d)
        ? "mqtt"
        : null;
const connectionName = (d) =>
  ({ zha: "ZHA", mqtt: "Zigbee2MQTT", matter: "Matter" })[transport(d)];
// Never use the display model as proof of a vendor match.
function catalogId(d) {
  const via = transport(d);
  return !via
    ? undefined
    : via === "matter"
      ? model(d)
      : catalogModel(d, via === "mqtt");
}
// HA points ZHA devices at their coordinator via via_device_id. This also
// works for accounts without access to the optional signature snapshot.
const coordinators = new WeakMap();
function isCoordinator(h, d) {
  if (d.active_coordinator || profileFor(h, d)?.coordinator) return true;
  if (!h?.devices) return false;
  if (!coordinators.has(h.devices))
    coordinators.set(
      h.devices,
      new Set(
        Object.values(h.devices)
          .filter((x) => ieee(x) && x.via_device_id)
          .map((x) => x.via_device_id),
      ),
    );
  return coordinators.get(h.devices).has(d.id);
}
function cardKey(d, h) {
  const via = transport(d);
  if (
    !via ||
    d.parent_device_id ||
    d.disabled_by ||
    d.entry_type === "service" ||
    (via === "zha" && isCoordinator(h, d))
  )
    return null;
  const id = catalogId(d);
  if (id) return via !== "mqtt" && dedicated.has(id) ? id : generic;
  // A group, virtual child or bridge must not acquire a physical device card.
  if (
    matter(d) ||
    (via === "zha" &&
      !/^(?:[a-f0-9]{16}|(?:[a-f0-9]{2}:){7}[a-f0-9]{2})$/i.test(ieee(d)))
  )
    return null;
  return generic;
}
const isDevice = (d, product, h) => !!product && cardKey(d, h) === product;
const candidates = (h, product) =>
  Object.values(h?.devices || {})
    .filter((d) => isDevice(d, product, h))
    .sort(
      (a, b) => nameOf(a).localeCompare(nameOf(b)) || a.id.localeCompare(b.id),
    );

// Use the physical address when available. Expand ambiguous suffixes before display.
const shortIds = new WeakMap();
function uniqueId(h, d) {
  if (!shortIds.has(h.devices)) {
    const all = Object.values(h.devices).filter(
      (x) => !x.parent_device_id && transport(x),
    );
    const key = (x) => physicalId(x).replaceAll(":", "").toUpperCase();
    const counts = new Map();
    for (const x of all) {
      const suffix = key(x).slice(-6);
      counts.set(suffix, (counts.get(suffix) || 0) + 1);
    }
    const map = new Map();
    for (const x of all) {
      const addr = key(x);
      let size = 6;
      if (counts.get(addr.slice(-6)) > 1) {
        const peers = all.filter(
          (y) => y.id !== x.id && key(y).endsWith(addr.slice(-6)),
        );
        while (
          size < addr.length &&
          peers.some((y) => key(y).endsWith(addr.slice(-size)))
        )
          size += 2;
        if (peers.some((y) => key(y).endsWith(addr.slice(-size)))) {
          map.set(x.id, `HA ${x.id}`);
          continue;
        }
      }
      map.set(x.id, `#${addr.slice(-size)}`);
    }
    shortIds.set(h.devices, map);
  }
  return shortIds.get(h.devices).get(d.id) || `HA ${d.id}`;
}
function identity(h, d) {
  return [
    h.areas?.[d.area_id]?.name,
    cardKey(d) === generic || model(d)?.startsWith("SNZT-")
      ? connectionName(d)
      : "",
    uniqueId(h, d),
  ]
    .filter(Boolean)
    .join(" · ");
}
const deviceLabel = (h, d) =>
  [
    uniqueId(h, d),
    h.areas?.[d.area_id]?.name,
    nameOf(d),
    cardKey(d) === generic && model(d) !== nameOf(d) ? model(d) : "",
    cardKey(d) === generic ? connectionName(d) : "",
  ]
    .filter(Boolean)
    .join(" · ");
// Helpers and lights without a device registry entry are valid targets too.
function selectable(h, id, left) {
  const state = h.states[id],
    ref = h.entities[id],
    d = ownerDevice(h, ref?.device_id);
  return (
    !!state &&
    state.state !== "unavailable" &&
    !ref?.disabled_by &&
    !ref?.hidden_by &&
    !h.devices[ref?.device_id]?.disabled_by &&
    (!ref?.device_id || (!!d && !d.disabled_by && !left.has(d.id)))
  );
}
function unchanged(before, h, id, left) {
  const a = before.entities[id],
    b = h.entities[id];
  return (
    selectable(h, id, left) &&
    !!a === !!b &&
    ["device_id", "id", "platform", "translation_key", "entity_category"].every(
      (key) => a?.[key] === b?.[key],
    ) &&
    ownerDevice(before, a?.device_id)?.id ===
      ownerDevice(h, b?.device_id)?.id &&
    physicalId(before.devices[a?.device_id]) ===
      physicalId(h.devices[b?.device_id]) &&
    before.states[id]?.attributes.device_class ===
      h.states[id]?.attributes.device_class
  );
}
export {
  ownerDevice,
  entityLabel,
  catalogId,
  cardKey,
  connectionName,
  physicalId,
  selectable,
  unchanged,
  transport,
  chinese,
  model,
  ieee,
  uniqueId,
  isDevice,
  candidates,
  identity,
  deviceLabel,
};
