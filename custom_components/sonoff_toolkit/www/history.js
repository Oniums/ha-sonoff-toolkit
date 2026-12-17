// Shared read-only Recorder adapter for device trends and firmware transitions.
import { deviceEntries } from "./readings.js";

/** Return time-ordered observations for this device only. Missing Recorder data stays empty. */
export async function history(h, device, ids, days, attributes = false) {
  const allowed = new Set(deviceEntries(h, device).map((e) => e.entity_id));
  const entity_ids = [...new Set(ids)].filter((id) => allowed.has(id));
  if (!entity_ids.length) return {};
  const raw = await h.callWS({
    type: "history/history_during_period",
    entity_ids,
    start_time: new Date(Date.now() - days * 86400000).toISOString(),
    include_start_time_state: true,
    significant_changes_only: false,
    no_attributes: !attributes,
  });
  return Object.fromEntries(
    entity_ids.map((id) => [
      id,
      (raw[id] || [])
        .map((x) => ({ value: x.s, time: x.lu, attrs: x.a || {} }))
        .filter((x) => Number.isFinite(x.time) && typeof x.value === "string")
        .sort((a, b) => a.time - b.time),
    ]),
  );
}
