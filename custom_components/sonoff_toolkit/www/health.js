// Admin-only network history. Route changes are differences between observed
// ZHA snapshots. Recorder availability is an entity signal, not proof of radio loss.
import { deviceEntries } from "./readings.js";
import { history } from "./history.js";
import {
  button,
  el,
  facts,
  muted,
  title,
  stamp,
  hex,
} from "./management-ui.js";

function trend(name, points, unit, t) {
  const data = points.filter(
    (p) => p.value.trim() !== "" && Number.isFinite(Number(p.value)),
  );
  if (!data.length)
    return muted(name + " · " + t("暂无历史记录", "No history"));
  const first = data[0],
    last = data.at(-1),
    vals = data.map((x) => Number(x.value));
  const range = vals.reduce(
    ([a, b], n) => [Math.min(a, n), Math.max(b, n)],
    [Infinity, -Infinity],
  );
  const block = el(
    "div",
    "trend",
    el(
      "strong",
      "",
      name + " · " + first.value + unit + " → " + last.value + unit,
    ),
  );
  if (data.length > 1) {
    const ns = "http://www.w3.org/2000/svg",
      svg = document.createElementNS(ns, "svg"),
      line = document.createElementNS(ns, "polyline");
    svg.setAttribute("viewBox", "0 0 400 54");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", name + " " + range.join("…") + unit);
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "var(--blue)");
    line.setAttribute("stroke-width", "2.5");
    const step = Math.ceil(data.length / 400);
    line.setAttribute(
      "points",
      data
        .filter((x, i) => i % step === 0 || x === last)
        .map((x) =>
          [
            4 +
              (392 * (x.time - first.time)) /
                Math.max(last.time - first.time, 0.001),
            range[0] === range[1]
              ? 27
              : 49 -
                (44 * (Number(x.value) - range[0])) / (range[1] - range[0]),
          ].join(","),
        )
        .join(" "),
    );
    svg.append(line);
    block.append(svg);
  }
  block.append(
    muted(
      stamp(first.time, t) +
        " – " +
        stamp(last.time, t) +
        " · " +
        data.length +
        t(" 个读数", " readings"),
    ),
  );
  return block;
}
function routeLog(m, row) {
  const key = "sonoff-toolkit:routes:" + m.h.user.id + ":" + m.idAtOpen;
  const now = Date.now();
  const next = Object.fromEntries(
    (row.routes || [])
      .map((x) => [
        hex(x.dest_nwk),
        hex(x.next_hop) + " · " + (x.route_status || "—"),
      ])
      .sort(),
  );
  let changed = [],
    saved = true;
  try {
    const old = JSON.parse(localStorage.getItem(key) || "{}");
    if (old.next && old.when >= now - 7 * 86400000) {
      changed = (old.changed || []).filter((x) => x.when >= now - 7 * 86400000);
      for (const id of new Set([
        ...Object.keys(next),
        ...Object.keys(old.next),
      ])) {
        if (next[id] !== old.next[id])
          changed.unshift({
            when: now,
            id,
            from: old.next[id] || "—",
            to: next[id] || "—",
          });
      }
    }
    changed = changed.slice(0, 64);
    localStorage.setItem(key, JSON.stringify({ when: now, next, changed }));
  } catch {
    saved = false;
  }
  return { changed, saved, key };
}
/** Compare the selected card's cached ZHA topology with local observations.
 * Reads Recorder only on demand. Manager run tokens reject stale responses.
 */
export async function health(m, run) {
  const { h, t, content, device: d } = m;
  const rows = await h.callWS({ type: "zha/devices" });
  m.assert(run);
  const row = rows.find(
    (r) => r.device_reg_id === d.id && r.ieee?.toLowerCase() === m.ieee,
  );
  if (!row)
    throw Error(t("网络中未找到该设备。", "Device not in this network."));
  const peers = (row.neighbors || [])
    .filter((n) => /^parent$/i.test(n.relationship))
    .map((n) => n.ieee);
  for (const r of rows)
    if (
      r.neighbors?.some(
        (n) =>
          n.ieee?.toLowerCase() === m.ieee && /^child$/i.test(n.relationship),
      )
    )
      peers.push(r.ieee);
  const parents = [
    ...new Set(peers.filter(Boolean).map((x) => x.toLowerCase())),
  ];
  const summary = facts([
    [t("最近通信", "Last seen"), stamp(row.last_seen, t)],
    [t("父节点记录", "Reported parents"), parents.join(", ") || "—"],
    ["RSSI", row.rssi == null ? "—" : row.rssi + " dBm"],
    ["LQI", row.lqi],
  ]);
  const { changed, saved, key } = routeLog(m, row);
  const route = el(
    "details",
    "",
    el("summary", "", t("路由变化", "Route changes") + " · " + changed.length),
  );
  route.append(
    muted(
      saved
        ? t(
            "对比本浏览器打开或刷新本页时的路由表，保留近 7 天最多 64 项。",
            "Compared on opening or refreshing this page in this browser. Up to 64 changes over 7 days.",
          )
        : t("本浏览器无法保留路由记录。", "Browser storage unavailable."),
    ),
  );
  for (const x of changed)
    route.append(
      el(
        "div",
        "event",
        el("div", "", x.id + " · " + x.from + " → " + x.to),
        el("time", "", stamp(x.when / 1000, t)),
      ),
    );
  if (saved)
    route.append(
      button(
        t("清除本机路由记录", "Clear local route history"),
        () => {
          m.assert(run);
          try {
            localStorage.removeItem(key);
            m.page("health");
          } catch (e) {
            m.fail(run, e);
          }
        },
        "ghost",
        "clear-routes",
      ),
    );
  const chart = el("div", "stack");
  content.replaceChildren(
    el(
      "div",
      "row",
      title(t("网络健康", "Network health")),
      button(t("刷新", "Refresh"), () => m.page("health"), "ghost", "reload"),
    ),
    summary,
    route,
    title(t("近 7 天", "Last 7 days")),
    chart,
  );
  const entries = deviceEntries(h, d);
  const sensors = entries.filter((e) => e.entity_id.startsWith("sensor."));
  const metrics = [
    ["RSSI", " dBm", "rssi"],
    ["LQI", "", "lqi"],
    [t("电量", "Battery"), "%", "battery"],
  ].map(([name, u, k]) => {
    const ref = sensors.find((e) =>
      k === "battery"
        ? h.states[e.entity_id]?.attributes.device_class === "battery" &&
          h.states[e.entity_id].attributes.unit_of_measurement === "%"
        : e.translation_key?.toLowerCase() === k ||
          e.entity_id.endsWith("_" + k),
    );
    return [name, u, ref?.entity_id];
  });
  const representative =
    entries.find(
      (e) =>
        /^(binary_sensor|event)\./.test(e.entity_id) &&
        !e.entity_category &&
        !/tamper|external_power/.test(e.translation_key),
    ) || entries.find((e) => e.translation_key === "alarm_active");
  const target = representative?.entity_id;
  chart.append(muted(t("正在读取历史…", "Reading history…")));
  try {
    const records = await history(
      h,
      d,
      [...metrics.map((x) => x[2]), target],
      7,
    );
    m.assert(run);
    const samples = records[target] || [];
    const drops = samples.filter(
      (p, i) =>
        i > 0 &&
        p.value === "unavailable" &&
        samples[i - 1].value !== "unavailable",
    );
    chart.replaceChildren(
      muted(
        samples.length
          ? target +
              " · " +
              t("转为不可用 ", "Became unavailable ") +
              drops.length +
              t(
                " 次。该记录也可能来自 HA 重启。",
                " times. HA restarts can also cause this.",
              )
          : t("暂无可用性历史。", "Availability history unavailable."),
      ),
    );
    for (const [name, u, id] of metrics)
      if (id) chart.append(trend(name, records[id] || [], u, t));
    if (metrics.slice(0, 2).some((x) => !x[2]))
      chart.append(
        muted(
          t(
            "如需信号趋势，请先启用设备支持的 RSSI、LQI 实体，并在 HA 中保留历史。",
            "Enable supported RSSI and LQI entities and record their history for signal trends.",
          ),
        ),
      );
    if (drops.length)
      chart.append(
        muted(
          t(
            "先对照 HA 重启时间，再检查设备供电和附近的路由器。",
            "Compare with HA restarts, then check device power and nearby routers.",
          ),
        ),
      );
  } catch (e) {
    m.assert(run);
    chart.replaceChildren(
      muted(
        t(
          "无法读取历史，请检查 HA 历史记录设置。",
          "Check HA history settings. Snapshot only.",
        ),
      ),
    );
  }
}
