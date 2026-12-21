// Read-only view of the same filtered ZDO records as the binding list.
// No radio requests, compatible-target guesses or neighbor-table edges.
import { showDeviceImage } from "./device-image.js";
import { ieee, catalogId, uniqueId } from "./identity.js";
import { button, el, hex } from "./management-ui.js";

const membership = "member";
const palette = [
  "#287bc9",
  "#119775",
  "#9860cc",
  "#d17a29",
  "#ba5484",
  "#438d9e",
];
const colors = new Map([
  [6, 0],
  [8, 1],
  [768, 2],
  [5, 3],
  [258, 4],
]);
/** Share the same cluster colors in the record list, graph and legend. */
export function clusterColor(id) {
  return id === membership
    ? "var(--sub)"
    : palette[colors.get(id) ?? id % palette.length];
}

function svg(tag, attrs) {
  const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs))
    item.setAttribute(key, value);
  return item;
}

const paths = {
  fit: "M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5",
  expand:
    "M4 10V4h6M14 4h6v6M4 14v6h6M20 14v6h-6M4 4l6 6m4 4 6 6m0-16-6 6m-4 4-6 6",
  close: "M6 6l12 12M6 18 18 6",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  group: "M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
  coordinator: "M4 14h16v6H4zM7 17h1m3 0h1M12 14V9M8 9q4-4 8 0M5 6q7-7 14 0",
  device:
    "M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM10 17h4",
  unknown: "M12 3 2 20h20L12 3ZM12 10v4m0 3v.2",
};
function icon(type) {
  const image = svg("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.8,
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
    "aria-hidden": true,
  });
  image.append(svg("path", { d: paths[type] }));
  return image;
}

// A device has one physical node even if its endpoints differ. Preserve each
// original record for inspection. Group membership is a separate, undirected
// relation, never a claim that the sender has a direct link to every member.
function project(view, rows) {
  const nodes = new Map(),
    edges = new Map(),
    legend = new Map();
  const t = view.t;
  function device(id) {
    if (nodes.has(id)) return;
    const z = view.devices.get(id);
    const reg = view.h.devices?.[z?.device_reg_id];
    const d = ieee(reg)?.toLowerCase() === id ? reg : null;
    const coordinator = z?.active_coordinator || z?.nwk === 0;
    const title = coordinator
      ? t("协调器", "Coordinator")
      : d?.name_by_user ||
        d?.name ||
        z?.name ||
        z?.model ||
        t("未知设备", "Unknown device");
    const suffix = d ? uniqueId(view.h, d) : id;
    nodes.set(id, {
      id,
      title,
      sub: suffix,
      full: view.name(id),
      kind: !z ? "unknown" : coordinator ? "coordinator" : "device",
      device: coordinator ? null : d,
      anchor: id === view.focusId,
    });
  }
  function connect(a, b, cluster, row) {
    const key = [a, b, cluster].join("/");
    if (!edges.has(key)) edges.set(key, { key, a, b, cluster, rows: [] });
    edges.get(key).rows.push(row);
  }
  for (const row of rows) {
    const { source, target, group, r } = row;
    device(source);
    const dest = r.group == null ? target : "group-" + r.group;
    if (r.group == null) device(dest);
    else {
      nodes.set(dest, {
        id: dest,
        title: group?.name || t("未知群组", "Unknown group"),
        sub: t("群组", "Group") + " · " + hex(r.group),
        full: row.to,
        kind: "group",
        unknown: !group,
      });
    }
    if (row.flags.length) nodes.get(source).warning = true;
    connect(source, dest, r.cluster, row);
    legend.set(r.cluster, r.label || hex(r.cluster));
    const seen = new Set();
    for (const m of group?.members || []) {
      const id = (m.device?.ieee ?? m.ieee)?.toLowerCase();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      device(id);
      connect(dest, id, membership, row);
      legend.set(membership, t("群组成员", "Group member"));
    }
  }
  return { nodes, edges, legend };
}

// Lay out controllers and receivers on opposite sides. Mixed-role devices
// stay unique even for reciprocal bindings. A center lane is reserved for groups.
function arrange(graph, width) {
  const { nodes, edges } = graph;
  const vertical = width < 530;
  const point = (along, cross) => (vertical ? [cross, along] : [along, cross]);
  const sides = [[], [], []],
    incoming = new Set(),
    outgoing = new Set(),
    pairs = new Map(),
    peers = new Map([...nodes.keys()].map((id) => [id, new Set()]));
  for (const e of edges.values()) {
    incoming.add(e.b);
    outgoing.add(e.a);
    peers.get(e.a).add(e.b);
    peers.get(e.b).add(e.a);
    const pair = [e.a, e.b].sort().join("/");
    if (!pairs.has(pair)) pairs.set(pair, []);
    pairs.get(pair).push(e);
  }
  for (const [id, n] of nodes) {
    if (n.kind === "group") n.side = 1;
    else if (!incoming.has(id)) n.side = 0;
    else if (!outgoing.has(id)) n.side = 2;
    else {
      // Prefer the side opposite an already placed peer for a two-way pair.
      let right = 0,
        left = 0;
      for (const peer of peers.get(id)) {
        const side = nodes.get(peer).side;
        if (side === 0) left++;
        if (side === 2) right++;
      }
      n.side = left > right ? 2 : 0;
    }
    sides[n.side].push(n);
  }
  const count = Math.max(...sides.map((a) => a.length));
  const compact = vertical && count > 1;
  const w = compact
    ? Math.max(82, Math.min(126, Math.floor((width - 12) / count) - 10))
    : vertical
      ? 156
      : 182;
  const h = compact ? 82 : 62;
  const depth = vertical ? h : w,
    step = vertical ? w + 10 : h + 38;
  const groups = sides[1].length;
  // Avoid an empty third lane for groups without any known members.
  const bands = sides.filter((side) => side.length);
  const lanes = bands.length;
  const hasBend = [...edges.values()].some(
    (e) => nodes.get(e.a).side === nodes.get(e.b).side,
  );
  const margin = hasBend ? 62 : vertical ? 16 : 32;
  const gap = vertical
    ? 60
    : Math.min(
        255,
        Math.max(
          100,
          (width - 2 * margin - lanes * depth) / Math.max(1, lanes - 1),
        ),
      );
  const length = 2 * margin + lanes * depth + (lanes - 1) * gap;
  const breadth = Math.max(
    vertical ? Math.min(510, width - 1) : 260,
    step * count + 10,
  );
  for (const [lane, side] of bands.entries()) {
    side.forEach((n, index) => {
      n.u = margin + depth / 2 + lane * (depth + gap);
      n.v = breadth / 2 + (index - (side.length - 1) / 2) * step;
      [n.x, n.y] = point(n.u, n.v);
    });
  }
  // Spread incident lines across each side so a group line and a direct
  // binding to the same receiver do not cover one another's arrowheads.
  const ports = new Map();
  for (const e of edges.values()) {
    const a = nodes.get(e.a),
      b = nodes.get(e.b);
    if (a.u === b.u) continue;
    for (const [n, peer, field] of [
      [a, b, "start"],
      [b, a, "end"],
    ]) {
      const key = n.id + "/" + Math.sign(peer.u - n.u);
      if (!ports.has(key)) ports.set(key, []);
      ports.get(key).push({ e, field, pos: peer.v });
    }
  }
  for (const entries of ports.values()) {
    entries.sort((a, b) => a.pos - b.pos);
    const delta = Math.min(
      16,
      ((vertical ? w : h) - 22) / Math.max(1, entries.length - 1),
    );
    entries.forEach(({ e, field }, i) => {
      e[field] = delta * (i - (entries.length - 1) / 2);
    });
  }
  for (const pair of pairs.values()) {
    pair.forEach((e, i) => {
      const a = nodes.get(e.a),
        b = nodes.get(e.b);
      const offset =
        (i - (pair.length - 1) / 2) * Math.min(12, 40 / pair.length);
      const dir = Math.sign(b.u - a.u);
      const start = a.u + (dir * depth) / 2,
        end = b.u - dir * (depth / 2 + 3);
      const v = a.v + (e.start ?? offset),
        y = b.v + (e.end ?? offset);
      const curve = (x1, y1, x2, y2) =>
        `C${point((x1 + x2) / 2, y1)} ${point((x1 + x2) / 2, y2)} ${point(x2, y2)}`;
      if (!dir) {
        // Same-column paths and self-loops travel outside the node boxes.
        const sign = a.side === 0 ? -1 : 1,
          x = a.u + (sign * depth) / 2;
        const spread = (a === b ? 17 : 7) * (e.a <= e.b ? 1 : -1);
        e.path = `M${point(x, v - spread)} C${point(x + sign * (56 + offset), v - spread)} ${point(x + sign * (56 + offset), y + spread)} ${point(x + sign * 3, y + spread)}`;
      } else if (groups && Math.abs(a.side - b.side) === 2) {
        // Route direct bindings past the nearest gap between group nodes.
        const center = length / 2;
        const origin = sides[1][0].v - step / 2;
        const gapCenter =
          origin + Math.round(((a.v + b.v) / 2 - origin) / step) * step;
        const via = Math.max(
          5,
          Math.min(breadth - 5, gapCenter + offset * (vertical ? 0.12 : 0.5)),
        );
        const first = center - (dir * depth) / 2,
          last = center + (dir * depth) / 2;
        e.path = `M${point(start, v)} ${curve(start, v, first, via)} L${point(last, via)} ${curve(last, via, end, y)}`;
      } else {
        e.path = `M${point(start, v)} ${curve(start, v, end, y)}`;
      }
    });
  }
  const [wide, high] = point(length, breadth);
  return { w, h, wide, high, compact };
}

const style = `
:host{display:block;min-width:0;--accent:var(--primary-color,#0877c9);--soft:color-mix(in srgb,var(--accent) 8%,var(--paper));--border:color-mix(in srgb,var(--ink) 14%,var(--paper))}
*{box-sizing:border-box} [hidden]{display:none!important}
.map{border:1px solid var(--border);border-radius:14px;overflow:hidden;display:flex;flex-direction:column;background:var(--paper);color:var(--ink);font:inherit;container-type:inline-size}
.toolbar,.tools,.legend,.item,.caption{display:flex;align-items:center;gap:8px}
.toolbar,.caption{justify-content:space-between;padding:9px 13px;flex-wrap:wrap}
.tools{gap:4px}button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0}
button:focus-visible,.viewport:focus-visible,.wire:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.tools button,.clear{display:grid;place-items:center;width:34px;height:34px;border-radius:9px}
.tools button:hover,.clear:hover{background:var(--soft);color:var(--accent)}
button:disabled{opacity:.38;cursor:default}svg{display:block;width:18px;height:18px}
#expand{border:1px solid var(--border);margin-inline-start:3px}
.count,.legend,.help,.detail,small{font-size:12px;color:var(--sub);line-height:1.45}
.count{font-weight:550;font-variant-numeric:tabular-nums}
.viewport{display:flex;overflow:auto;position:relative;overscroll-behavior:contain;isolation:isolate;outline:none;cursor:grab;min-height:235px;max-height:480px;direction:ltr;background-color:color-mix(in srgb,var(--accent) 3%,var(--paper));background-image:radial-gradient(var(--border) .9px,transparent 1px);background-size:18px 18px;border-block:1px solid var(--border);scrollbar-width:thin}
.viewport.drag{cursor:grabbing;user-select:none}
.bounds{margin:auto;flex:none;overflow:clip;position:relative}.world{transform-origin:0 0;position:absolute;inset:0 auto auto 0}
svg.lines{width:100%;height:100%;position:absolute;overflow:visible;inset:0}
.wire{cursor:pointer;color:var(--tone)}.wire .stroke{fill:none;stroke:currentColor;stroke-width:2.5}
.wire .hit{stroke:transparent;stroke-width:16;fill:none}
.wire:hover .stroke,.wire[aria-pressed=true] .stroke,.wire:focus-visible .stroke{stroke-width:4}
.wire.member .stroke{stroke-dasharray:5 5;stroke-width:1.8}
.dim{opacity:.22}.dim:hover,.dim:focus-visible{opacity:.85}
.vertex{position:absolute;display:flex;align-items:center;gap:10px;padding:9px 11px;text-align:left;background:var(--paper);border:1.25px solid var(--border);border-radius:14px;box-shadow:0 2px 5px #16364f0d;color:var(--ink)}
.vertex.coordinator{border-color:color-mix(in srgb,var(--accent) 48%,var(--border))}
.coordinator .avatar{color:var(--paper);background:var(--accent)}
.vertex:hover,.anchor{border-color:var(--accent)}
.vertex[aria-pressed=true]{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 18%,transparent);background:var(--soft)}
.avatar{width:35px;height:35px;flex:none;display:grid;place-items:center;border-radius:10px;color:var(--accent);background:var(--soft)}
.avatar img{object-fit:contain;width:100%;height:100%;max-width:35px;max-height:35px;border-radius:9px}
.group .avatar{color:#8861cd;background:color-mix(in srgb,#8861cd 13%,var(--paper))}
.unknown .avatar,.warn{color:var(--warning-color,#b0680b)}.unknown{border-style:dashed}
.copy{min-width:0;display:grid;gap:3px}.copy>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.copy b{font-size:13px;font-weight:600}.copy small{font-size:11px;letter-spacing:.02em;font-variant-numeric:tabular-nums}
.narrow .vertex{gap:6px;padding:6px 8px}.narrow .avatar,.narrow img{width:27px;height:27px}
.compact .vertex{flex-direction:column;justify-content:center;gap:3px;text-align:center;padding:5px}
.compact .copy{width:100%;gap:1px}.compact .copy b{font-size:12px}.compact .copy small{font-size:10px}
.vertex.warning:after{content:"!";position:absolute;top:-6px;right:-5px;border-radius:50%;font-size:12px;line-height:17px;width:17px;font-weight:700;text-align:center;color:#fff;background:#bf6709;box-shadow:0 0 0 2px var(--paper)}
.legend{padding:10px 14px;gap:8px 18px;flex-wrap:wrap}
.item{gap:6px;overflow-wrap:anywhere}.sample{position:relative;width:22px;flex:none;border-top:2px solid var(--tone)}
.sample:not(.member):after{content:"";position:absolute;right:0;top:-4px;border-left:6px solid var(--tone);border-top:3px solid transparent;border-bottom:3px solid transparent}
.sample.member{border-top-style:dashed}
.help{padding:0 14px 11px}.caption{font-weight:600;overflow-wrap:anywhere;border-top:1px solid var(--border);padding-block:4px}
.caption span{flex:1}.detail{overflow:auto;max-height:192px;padding:0 14px 6px;overscroll-behavior:contain}
.detail div{border-inline-start:3px solid var(--tone);padding-inline-start:9px;display:grid;gap:3px;overflow-wrap:anywhere;margin:4px 0 9px}
.detail b{color:var(--ink);font-weight:550}
dialog{background:transparent;position:fixed;color:inherit;border:0;padding:0;margin:auto;max-width:none;max-height:none;width:min(1500px,96vw)}
dialog::backdrop{background:#0c223c70}
dialog .map{height:92vh;height:92dvh}dialog .viewport{flex:1;min-height:100px;max-height:none}dialog .detail{max-height:24vh}
@container(max-width:420px){.toolbar{padding:6px 8px;gap:3px}.tools{margin-left:auto}.legend{gap:8px 12px}.viewport{max-height:410px}.count{padding-inline-start:3px}}
`;

class BindingMap extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>${style}</style>
      <section class="map">
        <div class="toolbar"><span class="count"></span><div class="tools"></div></div>
        <div class="viewport" tabindex="0" role="region"><div class="bounds"><div class="world"></div></div></div>
        <div class="legend"></div><div class="help"></div>
        <div class="caption" hidden><span></span></div><div class="detail" aria-live="polite" hidden></div>
      </section><dialog></dialog>`;
    this.$ = (selector) => this.shadowRoot.querySelector(selector);
    this.panel = this.$(".map");
    this.dialog = this.$("dialog");
    this.port = this.$(".viewport");
    this.world = this.$(".world");
    for (const [id, action] of [
      ["minus", () => this.zoom(0.8)],
      ["plus", () => this.zoom(1.25)],
      ["fit", () => this.fit()],
      ["expand", () => this.expand()],
    ]) {
      this.$(".tools").append(button(icon(id), action, "", id));
    }
    this.$(".caption").append(
      button(icon("close"), () => this.select(null), "clear"),
    );
    this.dialog.oncancel = (event) => {
      event.preventDefault();
      this.expand();
    };
    this.port.onclick = (e) => {
      if (!this.wasDragged && !e.target.closest(".vertex,.wire"))
        this.select(null);
    };
    // Native scrolling handles touch and keyboard. Mouse drags move the viewport
    // only, never a node or a binding. A finished drag must not clear selection.
    this.port.onpointerdown = (e) => {
      this.wasDragged = false;
      if (
        e.pointerType !== "mouse" ||
        e.button !== 0 ||
        e.target.closest(".vertex,.wire")
      )
        return;
      const { clientX: x, clientY: y, pointerId: id } = e;
      const { scrollLeft: left, scrollTop: top } = this.port;
      this.port.onpointermove = (move) => {
        if (move.pointerId !== id || !move.buttons) return;
        const dx = x - move.clientX,
          dy = y - move.clientY;
        if (!this.port.hasPointerCapture(id) && Math.hypot(dx, dy) < 4) return;
        this.port.setPointerCapture(id);
        this.port.classList.add("drag");
        this.port.scrollTo(left + dx, top + dy);
      };
    };
    this.port.onpointerup =
      this.port.onpointercancel =
      this.port.onlostpointercapture =
        () => {
          this.port.onpointermove = null;
          if (this.port.classList.contains("drag")) {
            this.port.classList.remove("drag");
            this.wasDragged = true;
          }
        };
    this.observer = new ResizeObserver(() => this.draw());
  }
  connectedCallback() {
    this.observer.observe(this.port);
  }
  disconnectedCallback() {
    this.observer.disconnect();
    this.collapse();
  }
  collapse() {
    if (!this.dialog.open) return;
    this.dialog.close();
    this.shadowRoot.insertBefore(this.panel, this.dialog);
  }
  expand() {
    if (this.dialog.open) this.collapse();
    else {
      this.dialog.append(this.panel);
      this.dialog.showModal();
    }
    this.draw(true);
    this.$("#expand").focus({ preventScroll: true });
  }
  /** Render only the parent's visible records. Remove an obsolete selection
   * after filtering, cache replacement or removal of the last matching row. */
  update(view, rows) {
    this.t = view.t;
    this.user = view.h.user;
    this.graph = project(view, rows);
    if (!rows.length) {
      this.collapse();
      this.selection = null;
      this.manual = false;
      this.world.replaceChildren();
      return;
    }
    const t = this.t;
    const groups = [...this.graph.nodes.values()].filter(
      (n) => n.kind === "group",
    ).length;
    const devices = this.graph.nodes.size - groups;
    const bindings = rows.reduce((total, r) => total + r.count, 0);
    this.$(".count").textContent = [
      devices + t(" 台设备", devices === 1 ? " device" : " devices"),
      groups
        ? groups + t(" 个群组", groups === 1 ? " group" : " groups")
        : null,
      bindings + t(" 条绑定", bindings === 1 ? " binding" : " bindings"),
    ]
      .filter(Boolean)
      .join(" · ");
    this.port.ariaLabel = this.dialog.ariaLabel = t(
      "绑定拓扑图",
      "Binding topology",
    );
    this.$(".help").textContent = t(
      "点选设备或连线查看详情。箭头从绑定源指向目标。",
      "Select a device or line for details. Arrows point from source to target.",
    );
    this.$(".legend").replaceChildren();
    for (const [key, name] of this.graph.legend) {
      const sample = el(
        "span",
        "sample" + (key === membership ? " member" : ""),
      );
      sample.style.setProperty("--tone", clusterColor(key));
      const item = el("span", "item", sample, name);
      item.title = key === membership ? name : hex(key);
      this.$(".legend").append(item);
    }
    if (rows.some((r) => r.flags.length)) {
      this.$(".legend").append(
        el("span", "item warn", t("! 需检查", "! Review")),
      );
    }
    // Preserve a zoomed viewport as the next source completes a scan.
    const filters = [view.$("select").value, view.$("input").value].join("/");
    this.draw(true, this.manual && filters === this.filters);
    this.filters = filters;
  }
  draw(force = false, preserve = false) {
    // A classic scrollbar can change clientWidth during zoom without changing
    // the available layout. Only resize the graph when its outer width changes.
    const width = this.port.offsetWidth;
    if (!width || !this.graph?.nodes.size || (!force && width === this.width))
      return;
    const t = this.t;
    const prior = preserve && {
      scale: this.scale,
      x: this.port.scrollLeft,
      y: this.port.scrollTop,
    };
    this.width = width;
    const labels = {
      "#minus": t("缩小", "Zoom out"),
      "#plus": t("放大", "Zoom in"),
      "#fit": t("适应画布", "Fit to view"),
      "#expand": this.dialog.open
        ? t("退出全屏", "Exit full screen")
        : t("全屏", "Full screen"),
      ".clear": t("取消选择", "Clear selection"),
    };
    for (const [key, label] of Object.entries(labels))
      this.$(key).title = this.$(key).ariaLabel = label;
    this.$("#expand").replaceChildren(
      icon(this.dialog.open ? "close" : "expand"),
    );
    this.world.classList.toggle("narrow", width < 530);
    const { wide, high, w, h } = (this.size = arrange(this.graph, width));
    this.world.classList.toggle("compact", this.size.compact);
    this.world.style.width = wide + "px";
    this.world.style.height = high + "px";
    const lines = svg("svg", {
      class: "lines",
      viewBox: `0 0 ${wide} ${high}`,
    });
    this.world.replaceChildren(lines);
    const defs = svg("defs", {});
    lines.append(defs);
    for (const key of this.graph.legend.keys()) {
      if (key === membership) continue;
      const marker = svg("marker", {
        id: "arrow-" + key,
        refX: 9,
        refY: 5,
        markerWidth: 10,
        markerHeight: 10,
        markerUnits: "userSpaceOnUse",
        orient: "auto",
      });
      marker.append(
        svg("path", { d: "M0 0 L10 5 L0 10 z", fill: clusterColor(key) }),
      );
      defs.append(marker);
    }
    for (const e of this.graph.edges.values()) {
      const member = e.cluster === membership;
      const a = this.graph.nodes.get(e.a),
        b = this.graph.nodes.get(e.b);
      const label = [
        a.full,
        member ? "—" : "→",
        b.full,
        this.graph.legend.get(e.cluster),
      ].join(" ");
      const line = (e.el = svg("g", {
        class: "wire" + (member ? " member" : ""),
        role: "button",
        tabindex: 0,
        "aria-label": label,
      }));
      line.style.setProperty("--tone", clusterColor(e.cluster));
      const title = svg("title", {});
      title.textContent = label;
      const stroke = svg("path", { class: "stroke", d: e.path });
      if (!member)
        stroke.setAttribute("marker-end", "url(#arrow-" + e.cluster + ")");
      line.append(title, svg("path", { class: "hit", d: e.path }), stroke);
      line.onclick = () => this.select(e.key);
      line.onkeydown = (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this.select(e.key);
        }
      };
      lines.append(line);
    }
    for (const n of this.graph.nodes.values()) {
      const avatar = el("span", "avatar", icon(n.kind));
      if (n.device)
        showDeviceImage(avatar, catalogId(n.device), n.device, {
          user: this.user,
        });
      const copy = el(
        "span",
        "copy",
        el("b", "", n.title),
        el("small", "", n.sub),
      );
      const vertex = (n.el = button(
        "",
        () => this.select(n.id),
        "vertex " + n.kind,
      ));
      vertex.classList.toggle("anchor", !!n.anchor);
      if (n.unknown) vertex.classList.add("unknown");
      if (n.warning) vertex.classList.add("warning");
      vertex.title = vertex.ariaLabel = n.full;
      vertex.style.cssText = `width:${w}px;height:${h}px;left:${n.x - w / 2}px;top:${n.y - h / 2}px`;
      vertex.append(avatar, copy);
      this.world.append(vertex);
    }
    this.select(this.selection, true);
    this.fit(false);
    if (prior) {
      this.manual = true;
      this.scale = Math.max(this.min, prior.scale);
      this.resize();
      this.port.scrollTo(prior.x, prior.y);
    }
  }

  fit(all = true) {
    this.manual = false;
    const { wide, high } = this.size;
    const height = this.dialog.open
      ? this.port.clientHeight
      : parseFloat(getComputedStyle(this.port).maxHeight) - 2;
    const scale = Math.min(1, this.port.clientWidth / wide, height / high);
    this.min = Math.min(0.45, scale);
    this.scale = all ? scale : Math.max(this.size.compact ? 0.73 : 0.8, scale);
    this.resize();
    this.port.scrollTo(0, 0);
  }
  resize() {
    this.world.style.transform = `scale(${this.scale})`;
    this.$(".bounds").style.width =
      Math.round(this.size.wide * this.scale) + "px";
    this.$(".bounds").style.height =
      Math.round(this.size.high * this.scale) + "px";
    this.$("#minus").disabled = this.scale <= this.min;
    this.$("#plus").disabled = this.scale >= 2;
  }
  zoom(factor) {
    this.manual = true;
    const {
      clientWidth: w,
      clientHeight: h,
      scrollLeft: x,
      scrollTop: y,
    } = this.port;
    const old = this.scale;
    this.scale = Math.min(2, Math.max(this.min, old * factor));
    this.resize();
    const map = (pos, space, total, next) =>
      Math.min((pos + space / 2) / old, total / 2 + pos / old) * this.scale -
      next / 2;
    this.port.scrollTo(
      map(x, w, this.size.wide, this.port.clientWidth),
      map(y, h, this.size.high, this.port.clientHeight),
    );
  }
  select(id, keep = false) {
    const { nodes, edges } = this.graph;
    const selected =
      (keep || id !== this.selection) && (nodes.get(id) || edges.get(id));
    this.selection = selected ? id : null;
    const rows = new Set();
    for (const e of edges.values()) {
      if (
        e.a === this.selection ||
        e.b === this.selection ||
        e.key === this.selection
      )
        for (const row of e.rows) rows.add(row);
    }
    const active = new Set();
    const selectedEdge = edges.get(id);
    for (const e of edges.values()) {
      // Follow a member back to its source through the group without
      // highlighting the other members as direct controllers of that member.
      const related = e.rows.some(
        (row) =>
          rows.has(row) &&
          (e.cluster !== membership ||
            e.a === id ||
            e.b === id ||
            e.key === id ||
            row.source === id ||
            (selectedEdge && selectedEdge.cluster !== membership)),
      );
      if (related) {
        active.add(e.a);
        active.add(e.b);
      }
      e.el.classList.toggle("dim", !!selected && !related);
      e.el.setAttribute("aria-pressed", String(this.selection === e.key));
    }
    for (const n of nodes.values()) {
      n.el.classList.toggle("dim", !!selected && !active.has(n.id));
      n.el.setAttribute("aria-pressed", String(this.selection === n.id));
    }
    const details = this.$(".detail");
    details.replaceChildren();
    this.$(".caption").hidden = details.hidden = !selected;
    this.$(".help").hidden = !!selected;
    if (!selected) return;
    this.$(".caption span").textContent =
      selected.full || this.graph.legend.get(selected.cluster);
    const describedGroups = new Set();
    for (const row of rows) {
      const from = row.from + " · EP " + row.r.source_ep;
      const to =
        row.to + (row.r.target_ep != null ? " · EP " + row.r.target_ep : "");
      const info = el(
        "div",
        "",
        el("b", "", from + " → " + to),
        el("span", "", row.cluster + " · " + row.time),
      );
      info.style.setProperty("--tone", clusterColor(row.r.cluster));
      if (row.members && !describedGroups.has(row.r.group)) {
        info.append(
          el(
            "span",
            "",
            this.t("群组成员", "Group members") + " · " + row.members,
          ),
        );
        describedGroups.add(row.r.group);
      }
      if (row.flags.length)
        info.append(el("span", "warn", row.flags.join(" · ")));
      details.append(info);
    }
    details.scrollTop = 0;
  }
}
customElements.define("sonoff-toolkit-binding-map", BindingMap);
