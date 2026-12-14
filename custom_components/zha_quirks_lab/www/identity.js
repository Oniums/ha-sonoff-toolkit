const chinese = (h) => /^zh/i.test(h?.language || navigator.language);
const matter = (d) => d?.identifiers?.some(([domain]) => domain === "matter");
function model(d) {
  const raw = d?.model?.trim().toUpperCase();
  if (!matter(d)) return raw;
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
const nameOf = (d) => d.name_by_user || d.name || d.model || d.id;
const transport = (d) =>
  ieee(d)
    ? "zha"
    : matter(d) && ["SNZT-03P", "SNZT-04P"].includes(model(d))
      ? "matter"
      : null;
const isDevice = (d, product) =>
  !!transport(d) && !d.disabled_by && model(d) === product;
const candidates = (h, product) =>
  Object.values(h?.devices || {})
    .filter((d) => isDevice(d, product))
    .sort(
      (a, b) => nameOf(a).localeCompare(nameOf(b)) || a.id.localeCompare(b.id),
    );

// Use the physical address when available. Expand ambiguous suffixes before display.
const shortIds = new WeakMap();
function uniqueId(h, d) {
  if (!shortIds.has(h.devices)) {
    const all = Object.values(h.devices).filter(transport);
    const key = (x) => (ieee(x) || x.id).replaceAll(":", "").toUpperCase();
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
    model(d)?.startsWith("SNZT-") ? (ieee(d) ? "ZHA" : "Matter") : "",
    uniqueId(h, d),
  ]
    .filter(Boolean)
    .join(" · ");
}
const deviceLabel = (h, d) =>
  [uniqueId(h, d), h.areas?.[d.area_id]?.name, nameOf(d)]
    .filter(Boolean)
    .join(" · ");
export {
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
