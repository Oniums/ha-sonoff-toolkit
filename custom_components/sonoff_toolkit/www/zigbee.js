// CSA Device Type Library 23-02016 rev. 2, Table 3 (pages 26–27).
// These are presentation hints. Neither an advertised role nor a cluster
// grants control of an entity. Resolve every action against live HA capabilities.
export const groups = {
  light: ["灯光", "Lights"],
  remote: ["遥控与场景", "Remotes and scenes"],
  outlet: ["开关与插座", "Switches and outlets"],
  climate: ["温控与空气", "Climate and air"],
  fan: ["风扇与净化器", "Fans and purifiers"],
  cover: ["窗帘与遮阳", "Window coverings"],
  sensor: ["环境与测量", "Environment and measurements"],
  zone: ["状态与安防传感器", "Contact and safety sensors"],
  security: ["门锁与安防", "Locks and alarms"],
  meter: ["能源与计量", "Energy and metering"],
  pump: ["水阀与泵", "Valves and pumps"],
  infrastructure: ["网络与桥接", "Network and bridges"],
  mixed: ["复合设备", "Multiple functions"],
  unknown: ["通用设备", "Other devices"],
};
const dtl = {
  remote: [
    0x0000, 0x0001, 0x0004, 0x0006, 0x000b, 0x0103, 0x0104, 0x0105, 0x0201,
    0x0203, 0x0304, 0x0800, 0x0810, 0x0820, 0x0830, 0x0850,
  ],
  outlet: [0x0002, 0x0003, 0x0009, 0x0051, 0x010a, 0x010b],
  infrastructure: [0x0005, 0x0008, 0x0050, 0x0840],
  mixed: [0x0007, 0x0052],
  meter: [0x000d, 0x0053],
  light: [0x0100, 0x0101, 0x0102, 0x0108, 0x0109, 0x010c, 0x010d],
  sensor: [0x000c, 0x0106, 0x0107, 0x010e, 0x0302, 0x0305],
  cover: [0x0200, 0x0202],
  climate: [0x0300, 0x0301],
  fan: [0x0308],
  pump: [0x0303, 0x0306],
  security: [0x000a, 0x0400, 0x0401, 0x0403],
  zone: [0x0402],
};
const zll = {
  light: [0x0000, 0x0100, 0x0200, 0x0210, 0x0220],
  outlet: [0x0010, 0x0110],
  remote: [0x0800, 0x0810, 0x0820, 0x0830, 0x0850],
  infrastructure: [0x0840],
};
const values = (xs) =>
  Array.isArray(xs) ? xs.map(number).filter(Number.isInteger) : [];
function number(value) {
  if (
    typeof value === "string" &&
    !/^(0x[0-9a-f]{1,4}|[0-9]{1,5})$/i.test(value)
  )
    return;
  if (!["string", "number"].includes(typeof value)) return;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : undefined;
}
const signals = new Map([
  [0x0101, "security"],
  [0x0502, "security"],
  [0x0501, "security"],
  [0x0500, "zone"],
  [0x0102, "cover"],
  [0x0103, "cover"],
  [0x0200, "pump"],
  [0x0201, "climate"],
  [0x0202, "fan"],
  [0x0300, "light"],
  [0x0006, "outlet"],
  [0x0702, "meter"],
  [0x0b04, "meter"],
]);
/** Classify an application endpoint in its own profile. Green Power roles
 * describe the proxy/target function, not another appliance on the network. */
export function endpointGroup(ep) {
  const profile = number(ep?.profile_id),
    type = number(ep?.device_type);
  if (profile === 0xa1e0) return null;
  if (profile === 0x0104 && type === 0x0307) return "climate"; // legacy zigpy mini-split
  const table = profile === 0x0104 ? dtl : profile === 0xc05e ? zll : null;
  if (!table) return "unknown";
  for (const [key, types] of Object.entries(table))
    if (types.includes(type)) return key;
  const inputs = values(ep.in_clusters ?? ep.input_clusters),
    outputs = values(ep.out_clusters ?? ep.output_clusters);
  for (const [cluster, kind] of signals)
    if (inputs.includes(cluster)) return kind;
  if (inputs.some((n) => n >= 0x0400 && n <= 0x042b)) return "sensor";
  return outputs.some((n) => [4, 5, 6, 8, 0x0101, 0x0102, 0x0300].includes(n))
    ? "remote"
    : "unknown";
}
// A legacy ZLL dimmable light (0100) shares its device ID with a ZHA on/off
// light. Preserve that distinction in diagnostics, even without a light entity.
export function endpointName(ep, t) {
  const profile = number(ep?.profile_id),
    type = number(ep?.device_type);
  const group = endpointGroup(ep);
  if (group === "light") {
    if (profile === 0xc05e ? type === 0 : type === 0x0100)
      return t("开关灯", "On/off light");
    if (profile === 0xc05e ? type === 0x100 : type === 0x0101)
      return t("调光灯", "Dimmable light");
  }
  return group ? t(...groups[group]) : "Green Power";
}

const snapshots = new WeakMap();
/** Bound UI waits in milliseconds. A timeout does not cancel a service on the
 * device, so never infer a failed operation or retry a command automatically. */
export async function awaitResponse(request, timeoutMs = 15000) {
  let timeout;
  try {
    return await Promise.race([
      request,
      new Promise((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(new DOMException("HA response timed out", "TimeoutError")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}
function snapshot(h) {
  const data = snapshots.get(h?.connection);
  if (
    h?.user?.is_admin &&
    data &&
    data.registry === h.devices &&
    data.user === h.user.id
  )
    return data;
}
/** Share one read of HA's cached signatures across the dashboard and action
 * pickers. No radio requests. Missing data never authorizes an ambiguous relay. */
export function ensureProfiles(h) {
  if (
    !h?.devices ||
    !h.user?.is_admin ||
    !h.callWS ||
    !h.connection ||
    h.connection.connected === false
  )
    return;
  let data = snapshot(h);
  if (!data) {
    data = { registry: h.devices, user: h.user.id, rows: new Map() };
    snapshots.set(h.connection, data);
    data.pending = Promise.resolve()
      .then(() => awaitResponse(h.callWS({ type: "zha/devices" })))
      .then((rows) => {
        if (!Array.isArray(rows)) return;
        for (const row of rows) {
          const device = h.devices[row?.device_reg_id];
          if (
            !device ||
            typeof row.ieee !== "string" ||
            !device.identifiers?.some(
              ([via, id]) =>
                via === "zha" &&
                typeof id === "string" &&
                id.toLowerCase() === row.ieee.toLowerCase(),
            )
          )
            continue;
          data.rows.set(device.id, {
            coordinator: row.active_coordinator === true || row.nwk === 0,
            endpoints: Object.entries(row.signature?.endpoints || {})
              .filter(
                ([id, ep]) =>
                  Number(id) > 0 &&
                  Number(id) <= 240 &&
                  ep &&
                  number(ep.profile_id) !== 0xa1e0,
              )
              .map(([id, ep]) => ({ ...ep, id })),
          });
        }
      })
      .catch(() => {
        // Signature access is optional. Keep the entity-only fallback usable.
      })
      .finally(() => {
        data.pending = null;
      });
  }
  return data.pending;
}

/** Refresh a mounted view once its own registry snapshot has resolved. */
export function requestProfiles(view) {
  const h = view._hass;
  if (h?.connection?.connected === false) {
    snapshots.delete(h.connection);
    return;
  }
  if (!view.isConnected || view.suspended || view.preview) return;
  if (!ensureProfiles(h)) return;
  const data = snapshot(h);
  if (!data.pending || view.profileRequest === data.pending) return;
  const pending = (view.profileRequest = data.pending);
  pending.then(() => {
    if (view.profileRequest !== pending) return;
    view.profileRequest = null;
    if (view.isConnected && snapshot(view._hass) === data) {
      view.render();
      // Child cards also consume this snapshot. Rebuild filters after their
      // render callbacks so an event-only device is immediately searchable.
      if (view.inventory)
        queueMicrotask(() => {
          if (view.isConnected) view.inventory();
        });
    }
  });
}
export const profileFor = (h, d) => snapshot(h)?.rows.get(d?.id);
export const profilesPending = (h) => !!snapshot(h)?.pending;
const domains = {
  light: "light",
  cover: "cover",
  climate: "climate",
  fan: "fan",
  lock: "security",
  alarm_control_panel: "security",
  siren: "security",
  valve: "pump",
  event: "remote",
  switch: "outlet",
};
const meters = new Set([
  "power",
  "energy",
  "current",
  "voltage",
  "apparent_power",
  "power_factor",
  "frequency",
  "reactive_power",
  "gas",
  "water",
]);
export function entityGroup(ref, e) {
  const domain = ref.entity_id.split(".")[0],
    dc =
      e?.attributes?.device_class ||
      ref.device_class ||
      ref.original_device_class;
  if (domains[domain]) return domains[domain];
  if (domain === "binary_sensor")
    return ["motion", "occupancy", "presence"].includes(dc) ? "sensor" : "zone";
  if (domain === "sensor") return meters.has(dc) ? "meter" : "sensor";
  return "unknown";
}
/** Keep secondary readings on their parent card and count each physical device once. */
export function describe(h, d, entries) {
  const endpoints = profileFor(h, d)?.endpoints || [];
  const roles = new Set(
    endpoints
      .map(endpointGroup)
      .filter((group) => group && group !== "unknown"),
  );
  const kinds = new Set();
  for (const ref of entries) {
    const e = h.states[ref.entity_id];
    if (
      !e ||
      ref.entity_category ||
      ["battery", "tamper"].includes(e.attributes?.device_class)
    )
      continue;
    const key = entityGroup(ref, e);
    if (key !== "unknown") kinds.add(key);
  }
  const primary = [...kinds].filter(
    (k) => !["sensor", "zone", "meter"].includes(k),
  );
  const main = primary.length > 1 ? "mixed" : primary[0];
  const type =
    roles.size === 1 ? [...roles][0] : roles.size > 1 ? "mixed" : null;
  const group =
    type && ["security", "pump", "remote", "infrastructure"].includes(type)
      ? type
      : main || type || [...kinds][0] || "unknown";
  return { group, roles, kinds, endpoints };
}

const paths = {
  light:
    "M15 29a14 14 0 1 1 18 0l-3 5H18zM18 39h12m-9 4h6M24 34V21l-5-5m5 5 5-5",
  remote:
    "M17 4h14a5 5 0 0 1 5 5v30a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5ZM12 24h24M19 14h10m-5-5v10m-5 15h10",
  outlet:
    "M10 5h28a5 5 0 0 1 5 5v28a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V10a5 5 0 0 1 5-5ZM16 15v7m16-7v7m-13 11q5-9 10 0",
  climate:
    "M13 27V9a6 6 0 0 1 12 0v18a9 9 0 1 1-12 0ZM19 17v17m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M33 10h8m-8 7h5m-5 7h8",
  fan: "M44 24a20 20 0 1 1-40 0 20 20 0 0 1 40 0ZM27 24a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 21q-8-14 2-13t2 13M27 23q16-3 12 5t-13-1M21 26q-7 14-11 6t11-9",
  cover: "M4 7h40M8 7v34h8l4-34m20 0v34h-8L28 7M8 28h9m14 0h9",
  sensor: "M24 4Q10 21 10 30a14 14 0 0 0 28 0Q38 21 24 4ZM16 30q0 7 7 8",
  zone: "M24 4 7 11v12q0 13 17 21 17-8 17-21V11ZM17 24l5 5 10-11",
  security: "M11 19h26v23H11zM16 19v-7a8 8 0 0 1 16 0v7M24 28v6",
  meter: "M8 36a20 20 0 1 1 32 0ZM24 28l9-13M10 23h4m20 0h4M24 10v4",
  pump: "M4 17h9v14H4zm31 0h9v14h-9zM13 19q11-10 22 0v10q-11 10-22 0ZM24 14V7m-7 0h14",
  infrastructure:
    "M4 29h40v11H4zM10 34h2m4 0h2M24 29V19m-5-4q5-6 10 0M13 10q11-11 22 0",
  mixed: "M5 5h15v15H5zM28 5h15v15H28zM5 28h15v15H5zM28 28h15v15H28z",
  unknown: "M24 4 43 14v20L24 44 5 34V14ZM5 14l19 10 19-10M24 24v20",
};
export function showTypeIcon(header, group) {
  const art = header.querySelector(":scope > svg");
  if (!art) return;
  let icon = art.querySelector("path");
  if (!icon) return;
  for (const sibling of [...art.children])
    if (sibling !== icon) sibling.remove();
  icon.setAttribute("d", paths[group] || paths.unknown);
  art.style.color = "var(--blue)";
}
