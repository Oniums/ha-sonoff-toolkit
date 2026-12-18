import { firmware } from "./readings.js";
import { endpointName } from "./zigbee.js";
import {
  el,
  button,
  select,
  title,
  field,
  muted,
  stamp,
  hex,
  facts,
} from "./management-ui.js";
import {
  model,
  physicalId,
  connectionName,
  transport,
  ownerDevice,
} from "./identity.js";
const summary = (...pairs) =>
  el(
    "div",
    "summary",
    ...pairs.map(([key, value]) =>
      el("div", "", el("small", "", key), el("b", "", value ?? "—")),
    ),
  );
const refresh = (m) =>
  button(m.t("刷新", "Refresh"), () => m.page(m.key), "ghost", "reload");
function signal(data, t) {
  return summary(
    ["RSSI", data.rssi != null ? `${data.rssi} dBm` : "—"],
    ["LQI", data.lqi],
    [t("网络地址", "NWK"), hex(data.nwk)],
  );
}
function role(data, t) {
  return (
    {
      Router: t("路由器", "Router"),
      EndDevice: t("终端设备", "End device"),
      Coordinator: t("协调器", "Coordinator"),
    }[data.device_type] || data.device_type
  );
}
async function overview(m, run) {
  const { t, device: d, ieee, h, content } = m;
  const data = ieee ? await m.info(run) : null;
  const rows = [
    [t("型号", "Model"), model(d)],
    [t("制造商", "Manufacturer"), d.manufacturer || data?.manufacturer],
    [t("固件", "Firmware"), firmware(h, d)],
    [t("接入方式", "Connection"), ieee ? "Zigbee · ZHA" : connectionName(d)],
  ];
  content.replaceChildren(
    el("div", "row", title(t("设备信息", "Device details")), refresh(m)),
  );
  if (data) {
    content.append(
      signal(data, t),
      muted(
        t(
          "信号取自最近一次接收记录，刷新不会主动探测设备。",
          "Signal values reflect the last reception. Refresh does not poll the radio.",
        ),
      ),
    );
    rows.push(
      ["IEEE", ieee],
      [t("上次通信", "Last seen"), stamp(data.last_seen, t)],
      [t("设备类型", "Role"), role(data, t)],
      [
        t("供电", "Power"),
        data.power_source === "Mains" ? t("市电", "Mains") : data.power_source,
      ],
      [t("制造商代码", "Manufacturer code"), hex(data.manufacturer_code)],
      [
        t("ZHA 状态", "ZHA status"),
        data.available == null
          ? "—"
          : data.available
            ? t("可用", "Available")
            : t("不可用", "Unavailable"),
      ],
    );
  }
  if (transport(d) === "mqtt") rows.push(["IEEE", physicalId(d)]);
  if (d.via_device_id && h.devices[d.via_device_id]) {
    const via = h.devices[d.via_device_id];
    rows.push([
      t("连接设备", "Connected via"),
      via.name_by_user || via.name || via.model,
    ]);
  }
  content.append(facts(rows));
  const endpoints = Object.entries(data?.signature?.endpoints || {}).filter(
    ([id, ep]) => Number(id) > 0 && Number(id) <= 240 && ep,
  );
  if (endpoints.length) {
    content.append(
      el(
        "details",
        "",
        el(
          "summary",
          "",
          t("应用端点", "Application endpoints") + " · " + endpoints.length,
        ),
        facts(
          endpoints.map(([id, ep]) => [
            "EP " + id,
            endpointName(ep, t) +
              " · " +
              hex(ep.profile_id) +
              " / " +
              hex(ep.device_type),
          ]),
        ),
      ),
    );
  }
  const entities = Object.values(h.entities || {}).filter(
    (e) =>
      ownerDevice(h, e.device_id)?.id === d.id && e.platform === transport(d),
  );
  const list = el(
    "details",
    "",
    el("summary", "", t("实体", "Entities") + ` · ${entities.length}`),
  );
  for (const e of entities) {
    const state = h.states[e.entity_id];
    list.append(
      el(
        "div",
        "event",
        el(
          "div",
          "",
          state?.attributes.friendly_name ||
            e.name ||
            e.original_name ||
            e.entity_id,
          el("small", "", e.entity_id),
        ),
        el(
          "b",
          "",
          e.disabled_by
            ? t("已禁用", "Disabled")
            : state
              ? h.formatEntityState?.(state) || state.state
              : "—",
        ),
      ),
    );
  }
  content.append(list);
  if (data) {
    const signature = el(
      "details",
      "",
      el("summary", "", t("设备签名与 Quirk", "Device signature and quirk")),
      muted(
        data.quirk_applied
          ? data.quirk_class || t("已应用", "Applied")
          : t("未应用 Quirk", "No quirk applied"),
      ),
      el("pre", "", JSON.stringify(data.signature ?? {}, null, 2)),
    );
    signature.id = "signature";
    content.append(signature);
  }
}
async function activity(m, run) {
  const { t, h, device, content } = m;
  const span = select(
    "hours",
    [1, 24, 72].map((x) => [x, t(`近 ${x} 小时`, `Last ${x} h`)]),
  );
  span.value = "24";
  const ids = Object.values(h.entities || {})
    .filter(
      (e) =>
        ownerDevice(h, e.device_id)?.id === device.id &&
        e.platform === transport(device),
    )
    .map((e) => e.entity_id);
  const list = el("div");
  let request = 0;
  async function load() {
    const seq = ++request;
    list.replaceChildren(muted(t("查询活动中…", "Loading activity…")));
    m.tell("");
    try {
      m.assert(run);
      const events = await h.callWS({
        type: "logbook/get_events",
        start_time: new Date(
          Date.now() - Number(span.value) * 3600000,
        ).toISOString(),
        device_ids: [device.id],
        entity_ids: ids,
      });
      if (seq !== request) return;
      m.assert(run);
      list.replaceChildren();
      const entries = events
        .filter((e) =>
          e.entity_id
            ? ids.includes(e.entity_id)
            : !e.device_id || ownerDevice(h, e.device_id)?.id === device.id,
        )
        .sort((a, b) => Number(b.when) - Number(a.when));
      if (!entries.length)
        list.append(
          muted(t("所选时间内没有活动记录。", "No activity for this period.")),
        );
      let limit = 0;
      const more = button(t("查看更多", "Show more"), render, "ghost");
      function render() {
        more.remove();
        for (const e of entries.slice(limit, limit + 25)) {
          const s = m.h.states[e.entity_id];
          let value = e.message || e.state || e.domain || "—";
          if (!e.message && s && e.state != null) {
            try {
              value = m.h.formatEntityState?.(s, e.state) || e.state;
            } catch {
              /* Preserve the original logbook value. */
            }
          }
          const name =
            e.name ||
            s?.attributes.friendly_name ||
            e.entity_id ||
            model(device);
          list.append(
            el(
              "div",
              "event",
              el("div", "", el("strong", "", name), el("small", "", value)),
              el("time", "", stamp(e.when, t)),
            ),
          );
        }
        limit += 25;
        if (entries.length > limit) list.append(more);
      }
      render();
    } catch (e) {
      if (seq === request) {
        list.replaceChildren();
        m.fail(run, e);
      }
    }
  }
  span.onchange = load;
  content.replaceChildren(
    el(
      "div",
      "row",
      field(t("活动记录", "Activity history"), span),
      button(t("刷新", "Refresh"), load, "ghost"),
    ),
    list,
  );
  await load();
}
const addr = (x) => x.ieee?.toLowerCase();
function topology(rows, selected, t) {
  const nodes = new Map(rows.map((r) => [addr(r), r]));
  const links = new Map();
  // Sleeping end devices may only be present in a router's neighbor table.
  for (const r of rows) {
    for (const n of r.neighbors || []) {
      const from = addr(r),
        to = addr(n);
      if (!to || from === to || (from !== selected && to !== selected))
        continue;
      const inbound = from !== selected;
      const peer = inbound ? from : to;
      if (!links.has(peer))
        links.set(peer, { peer, detail: nodes.get(peer) || n, readings: [] });
      const link = links.get(peer);
      const side = inbound ? t("对端记录", "Peer") : t("本端记录", "Local");
      link.readings.push(
        `${side} · ${n.relationship || "—"} · LQI ${n.lqi ?? "—"}`,
      );
    }
  }
  return [...links.values()];
}
// Coordinates group the reported roles; draw edges only from ZHA's neighbor tables.
function networkMap(rows, focus, label, t) {
  const box = el("div", "map");
  const ns = "http://www.w3.org/2000/svg";
  const svg = (name, attrs = {}, value) => {
    const node = document.createElementNS(ns, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (value != null) node.textContent = value;
    return node;
  };
  const graph = svg("svg", {
    "aria-label": t("Zigbee 网络拓扑", "Zigbee network topology"),
  });
  const points = new Map(),
    edges = new Set();
  const group = (r) =>
    r.active_coordinator || r.nwk === 0
      ? 0
      : r.device_type === "Router"
        ? 1
        : 2;
  const roles = [
    t("协调器", "Coordinator"),
    t("路由器", "Router"),
    t("终端及其他", "End / other"),
  ];
  const legend = el("div", "legend");
  let y = 34;
  for (const [i, caption] of roles.entries()) {
    const level = rows.filter((r) => addr(r) && group(r) === i);
    if (!level.length) continue;
    legend.append(el("small", "role" + i, `${caption} · ${level.length}`));
    for (let start = 0; start < level.length; start += 5) {
      const slice = level.slice(start, start + 5);
      slice.forEach((r, index) =>
        points.set(addr(r), {
          r,
          x: ((index + 1) * 560) / (slice.length + 1),
          y,
        }),
      );
      y += 70;
    }
  }
  graph.setAttribute("viewBox", `0 0 560 ${y - 4}`);
  const lines = svg("g"),
    highlight = svg("g");
  graph.append(lines, highlight);
  for (const [key, a] of points) {
    for (const neighbor of a.r.neighbors || []) {
      const other = addr(neighbor),
        b = points.get(other);
      const pair = [key, other].sort().join("/");
      if (!b || other === key || edges.has(pair)) continue;
      edges.add(pair);
      const active = key === focus.value || other === focus.value;
      const d =
        a.y === b.y
          ? `M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${a.y - 52} ${b.x} ${b.y}`
          : `M${a.x} ${a.y} L${b.x} ${b.y}`;
      (active ? highlight : lines).append(
        svg("path", {
          d,
          fill: "none",
          stroke: active ? "var(--blue)" : "var(--mute)",
          "stroke-width": active ? 2.5 : 1.5,
          opacity: active ? 0.86 : 0.26,
        }),
      );
    }
  }
  for (const [key, { x, y, r }] of points) {
    const selected = key === focus.value;
    const node = svg("g", {
      transform: `translate(${x},${y})`,
      role: "button",
      tabindex: 0,
      "aria-label": label(r),
      "aria-pressed": selected,
      class: `role${group(r)}`,
    });
    const move = () => {
      focus.value = key;
      focus.onchange();
    };
    node.onclick = move;
    node.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        move();
      }
    };
    node.append(
      svg("title", {}, label(r)),
      svg("rect", {
        x: -40,
        y: -16,
        width: 80,
        height: 32,
        rx: 12,
        fill: "var(--base)",
        stroke: "currentColor",
        "stroke-width": selected ? 3 : 1.5,
      }),
      svg("circle", { cx: -28, cy: 0, r: 4, fill: "currentColor" }),
      svg(
        "text",
        {
          x: 6,
          y: 5,
          "text-anchor": "middle",
          fill: "var(--ink)",
          "font-size": 14,
          "font-weight": selected ? 700 : 500,
        },
        hex(r.nwk),
      ),
    );
    graph.append(node);
  }
  box.append(
    legend,
    el("div", "viewport", graph),
    muted(
      t(
        "节点显示网络地址，连线来自邻居表。点选节点查看详情。",
        "Nodes show NWK addresses. Lines indicate recorded neighbors. Select a node for details.",
      ),
    ),
  );
  return box;
}

async function network(m, run) {
  const { t, h, content, ieee } = m;
  const rows = await h.callWS({ type: "zha/devices" });
  m.assert(run);
  const own = rows.find(
    (r) => r.device_reg_id === m.idAtOpen && addr(r) === ieee,
  );
  if (!own)
    throw Error(
      t(
        "当前设备已不在网络列表中。",
        "Device is missing from the network list.",
      ),
    );
  const label = (r) =>
    [
      h.devices?.[r.device_reg_id]?.name_by_user ||
        r.user_given_name ||
        r.model ||
        role(r, t),
      hex(r.nwk),
      addr(r)?.slice(-8),
    ]
      .filter(Boolean)
      .join(" · ");
  const focus = select(
    "focus",
    rows.filter(addr).map((r) => [addr(r), label(r)]),
  );
  focus.value = ieee;
  const detail = el("div", "stack"),
    map = el("div");
  const render = () => {
    const row = rows.find((r) => addr(r) === focus.value);
    const links = topology(rows, focus.value, t);
    const view = map.querySelector(".viewport");
    const scroll = [view?.scrollLeft || 0, view?.scrollTop || 0];
    map.replaceChildren(networkMap(rows, focus, label, t));
    map.querySelector(".viewport").scrollTo(...scroll);
    const graph = el(
      "div",
      "network",
      el(
        "div",
        "root",
        title(label(row)),
        muted(`${role(row, t)} · ${row.ieee}`),
      ),
    );
    for (const { peer, detail: item, readings } of links) {
      const leaf = el(
        "div",
        "leaf",
        el(
          "div",
          "",
          el("b", "", label(item)),
          el("small", "", readings.join(" / ")),
        ),
      );
      if (item.device_reg_id)
        leaf.append(
          button(
            t("查看", "View"),
            () => {
              focus.value = peer;
              render();
            },
            "ghost",
          ),
        );
      graph.append(el("div", "edge", leaf));
    }
    if (!links.length)
      graph.append(
        muted(
          t(
            "暂无邻居记录，不能据此判断离线。",
            "No neighbor data. This alone does not mean the device is offline.",
          ),
        ),
      );
    const routes = row.routes || [];
    const table = el(
      "details",
      "",
      el("summary", "", t("路由表", "Routes") + ` · ${routes.length}`),
    );
    for (const r of routes)
      table.append(
        el(
          "div",
          "event",
          el(
            "div",
            "",
            `${t("目的地址", "Destination")} ${hex(r.dest_nwk)}`,
            el("small", "", `${t("下一跳", "Next hop")} ${hex(r.next_hop)}`),
          ),
          el("b", "", r.route_status || "—"),
        ),
      );
    detail.replaceChildren(
      signal(row, t),
      title(t("邻居节点", "Neighbors") + ` · ${links.length}`),
      graph,
      table,
    );
  };
  focus.onchange = render;
  content.replaceChildren(
    el(
      "div",
      "row",
      title(`ZHA · ${rows.length} ${t("台设备", "devices")}`),
      refresh(m),
    ),
    muted(
      t(
        "浏览 ZHA 已记录的邻居和路由。切换节点仅影响本页，不会更改卡片的控制对象。",
        "Browse ZHA's last known neighbors and routes. Changing the focus never retargets the card.",
      ),
    ),
    field(t("查看节点", "Inspect node"), focus),
    map,
    detail,
  );
  render();
}

export { overview, activity, network };
