// ZHA's compatible-target query is independent of the device's actual ZDO table.
import { deviceLabel, ieee } from "./identity.js";
import { clusterColor } from "./binding-map.js";
import { localize } from "./locale.js";
import { awaitResponse } from "./zigbee.js";

// Keep open card and sidebar views in sync within this HA session only.
const views = new Set();
const command = "sonoff_toolkit/bindings";
const hex = (n) => "0x" + n.toString(16).padStart(4, "0").toUpperCase();
const key = (id) => id?.toLowerCase();
const clean = (text) => String(text).toLowerCase().replaceAll(":", "");
const registries = new WeakMap();

/** Ignore metadata churn while a scan is running. Only a change of physical
 * ZHA membership or identity invalidates device selections and confirmations. */
export function zhaMembership(h) {
  if (!h.devices) return "";
  if (!registries.has(h.devices)) {
    const ids = Object.values(h.devices)
      .filter((d) => ieee(d) && !d.parent_device_id && !d.disabled_by)
      .map((d) => [d.id, key(ieee(d)), d.config_entry_id].join("/"))
      .sort();
    registries.set(h.devices, ids.join("|"));
  }
  return registries.get(h.devices);
}
const node = (tag, text, cls) => {
  const item = document.createElement(tag);
  item.textContent = text;
  if (cls) item.className = cls;
  return item;
};
const errors = {
  offline: ["离线", "Offline"],
  unsupported: ["设备不支持查询", "Read not supported"],
  rejected: ["设备拒绝读取", "Read rejected"],
  timeout: ["超时，请唤醒设备后重试", "Timed out. Wake the device and retry."],
  delivery: [
    "请求未确认送达。请唤醒电池设备，或检查设备的网络连接后重试。",
    "Delivery unconfirmed. Wake the device or check its connection and retry.",
  ],
  invalid: [
    "无法解析设备返回的绑定表。",
    "Could not decode the binding table.",
  ],
  unavailable: [
    "ZHA 设备已变更或不可用，请重新打开。",
    "ZHA device changed or unavailable. Reopen this view.",
  ],
  unauthorized: ["需要管理员权限。", "Administrator access required."],
  busy: [
    "有其他读取任务，请稍后重试",
    "Another read is running. Retry shortly.",
  ],
  incomplete: ["分页不完整，请重试", "Incomplete table. Retry."],
  failed: [
    "读取失败，请检查 ZHA 连接后重试。",
    "Read failed. Check the ZHA connection and retry.",
  ],
};
const css = `
:host{display:block;min-width:0;--ink:var(--primary-text-color,#182639);--sub:var(--secondary-text-color,#596a7b);--line:var(--divider-color,#d7e2e9);--blue:var(--primary-color,#0284c7);--paper:var(--card-background-color,#fff);color:var(--ink);font-size:14px;container-type:inline-size}
*{box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
[hidden],:empty:not(input,progress,slot,sonoff-toolkit-binding-map){display:none!important}
.wrap{display:grid;gap:10px;background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:14px}
header,.bar,.metadata{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
header{justify-content:space-between}strong{font-weight:600}
small,summary,.metadata{font-size:12px;color:var(--sub);line-height:1.5}
button,select,input{font:inherit;color:inherit;box-sizing:border-box;border:1px solid var(--line);border-radius:9px;background:var(--paper);padding:8px;min-height:38px;max-width:100%}
select,input{flex:1 1 130px}button,summary{cursor:pointer}button{color:var(--blue);font-weight:550}
button:disabled{opacity:.55;cursor:default}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid var(--blue)}
summary{color:var(--blue);padding:5px 0}progress{width:100%;height:6px;accent-color:var(--blue)}
.switch{display:flex;flex:0 0 auto;border-radius:10px;padding:3px;background:color-mix(in srgb,var(--ink) 6%,var(--paper));gap:2px}
.switch button{border:0;background:none;min-height:32px;font-size:13px;padding:5px 13px;color:var(--sub);border-radius:7px}
.switch button[aria-pressed=true]{color:var(--blue);background:var(--paper);box-shadow:0 1px 4px #172f491c}
@container(max-width:490px){.switch{width:100%}.switch button{flex:1}}
#results,#sources>div{display:grid;max-height:420px;overflow:auto;overscroll-behavior:contain;gap:8px}
article{border:1px solid var(--line);border-radius:11px;display:grid;gap:7px;padding:11px}
.route{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:10px;align-items:center}
.end{display:grid;gap:2px;line-height:1.4}.arrow{color:var(--blue);font-size:19px}.metadata{justify-content:space-between}
.chip{border-radius:6px;padding:3px 7px;font-weight:600;color:var(--tone);background:color-mix(in srgb,var(--tone) 12%,var(--paper))}
.warn{color:var(--warning-color,#a65a00)}.unit{display:flex;align-items:center;justify-content:space-between;gap:8px}
#status:not(:empty){border-inline-start:3px solid var(--blue);padding:7px 10px;background:color-mix(in srgb,var(--blue) 7%,var(--paper));color:var(--ink);font-size:13px}
#status.warn{border-color:var(--warning-color,#a65a00)}.unit button{flex:none}
@container(max-width:480px){.route{grid-template-columns:1fr;gap:4px}.arrow{display:none}.end+.arrow+.end:before{content:"↓";color:var(--blue)}.wrap{padding:10px}.bar button{flex:auto}}
`;

class BindingView extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>${css}</style>
    <div class="wrap">
      <header><strong></strong><small id="coverage"></small></header>
      <small id="hint"></small>
      <div class="bar"><button id="read"></button><button id="scan"></button><button id="stop" hidden></button><slot name="actions"></slot></div>
      <progress hidden></progress><small id="status" role="status"></small>
      <div class="bar"><div class="switch"><button id="map-mode" aria-controls="graph"></button><button id="list-mode" aria-controls="results"></button></div><input type="search"><select></select></div>
      <small id="coverage-note"></small>
      <sonoff-toolkit-binding-map id="graph" hidden></sonoff-toolkit-binding-map>
      <div id="results"></div><details id="sources"><summary></summary><div></div></details>
    </div>`;
    this.$ = (s) => this.shadowRoot.querySelector(s);
    this.$("#map-mode").onclick = () => this.setMode(true);
    this.$("#list-mode").onclick = () => this.setMode(false);
    this.$("input").oninput = this.$("select").onchange = () => this.render();
    this.$("#stop").onclick = () => {
      if (this.job) this.job.stop = true;
      this.progress();
    };
    this.$("#read").onclick = () => this.scan([this.focusId]);
    this.$("#scan").onclick = () => {
      if (this.job || !this.valid()) return;
      const targets = this.sources.filter(
        (id) => this.devices.get(id).available !== false,
      );
      if (
        targets.length &&
        confirm(
          this.t(
            "将逐台读取 " +
              targets.length +
              " 台在线 ZHA 设备的绑定表，可能需要几分钟。不会修改绑定。",
            "Read binding tables on " +
              targets.length +
              " online ZHA devices in sequence? This can take several minutes and will not change any bindings.",
          ),
        )
      )
        this.scan(targets, true);
    };
  }
  setMode(graph) {
    this.graphMode = graph;
    this.$("#map-mode").setAttribute("aria-pressed", String(graph));
    this.$("#list-mode").setAttribute("aria-pressed", String(!graph));
    this.render();
  }
  disconnectedCallback() {
    views.delete(this);
    this.session = null;
    this.job = null;
  }
  async start(h, valid, focusId = null, knownDevices = null, left = new Set()) {
    const session = (this.session = {});
    this.valid = () => this.session === session && this.isConnected && valid();
    this.focusId = key(focusId);
    this.lastSource = this.focusId;
    this.t = (zh, en) => localize(h, zh, en);
    const t = this.t;
    this.$("#map-mode").textContent = t("拓扑图", "Map");
    this.$("#list-mode").textContent = t("列表", "List");
    this.setMode(!focusId || this.hasAttribute("map-first"));
    this.$("strong").textContent = t("绑定记录", "Binding records");
    this.$("#read").textContent = t("读取本机", "Read device");
    this.$("#read").hidden = !focusId;
    if (!focusId) this.$("#status").after(this.$("#sources"));
    this.$("#scan").textContent = t("读取全网", "Read network");
    this.$("#read").disabled = this.$("#scan").disabled = true;
    this.$("#stop").textContent = t("停止", "Stop");
    this.$("#status").textContent = t(
      "正在加载绑定记录…",
      "Loading binding records…",
    );
    this.$("input").placeholder = t(
      "设备、群组或簇",
      "Device, group or cluster",
    );
    this.$("input").setAttribute("aria-label", this.$("input").placeholder);
    this.$("select").setAttribute("aria-label", t("绑定类型", "Binding type"));
    const options = [
      ["all", "全部绑定", "All bindings"],
      ...(focusId
        ? [
            ["out", "本机发出", "Outgoing"],
            ["in", "指向本机", "Incoming"],
          ]
        : []),
      ["group", "群组", "Groups"],
      ["review", "需检查", "Review"],
      ["coordinator", "协调器", "Coordinator"],
    ];
    this.$("select").replaceChildren(
      ...options.map(([value, zh, en]) => new Option(t(zh, en), value)),
    );
    this.$("#hint").textContent = focusId
      ? t(
          "绑定表保存在源设备上。查看谁控制本机需读取其他设备。电池设备请先唤醒。",
          "Bindings live on the source. Read other devices to find incoming links. Wake battery devices first.",
        )
      : t(
          "从各设备的绑定表查看源设备、目标和群组。可先展开「各设备读取状态」单独读取。",
          "See sources, targets and groups. Expand Source status to read individual devices.",
        );
    try {
      const [devices, groups, snapshots] = await Promise.all([
        knownDevices || awaitResponse(h.callWS({ type: "zha/devices" })),
        awaitResponse(h.callWS({ type: "zha/groups" })).catch(() => null),
        awaitResponse(h.callWS({ type: command })),
      ]);
      if (!this.valid()) return;
      this.h = h;
      this.devices = new Map(
        devices
          .filter(
            (d) =>
              d.ieee &&
              !left.has(d.device_reg_id) &&
              !d.is_green_power &&
              /^(?:[a-f0-9]{2}:){7}[a-f0-9]{2}$/i.test(d.ieee),
          )
          .map((d) => [key(d.ieee), d]),
      );
      this.groups = new Map((groups || []).map((g) => [g.group_id, g]));
      this.groupError = !groups;
      this.sources = [...this.devices]
        .filter(([, d]) => !d.active_coordinator && d.nwk !== 0)
        .map(([id]) => id);
      this.snapshots = Object.fromEntries(
        Object.entries(snapshots || {}).map(([id, table]) => [key(id), table]),
      );
      views.add(this);
      this.$("#status").textContent = "";
      this.render();
    } catch {
      if (this.valid())
        this.$("#status").textContent = t(
          "无法加载绑定表，请重新打开。",
          "Could not load bindings. Reopen this view.",
        );
    }
  }
  name(id) {
    const row = this.devices.get(id);
    if (!row) return id;
    if (row.active_coordinator || row.nwk === 0)
      return this.t("协调器", "Coordinator");
    const d = this.h.devices?.[row.device_reg_id];
    return d && key(ieee(d)) === id
      ? deviceLabel(this.h, d)
      : [row.name || row.model, id].filter(Boolean).join(" · ");
  }
  progress() {
    const job = this.job,
      meter = this.$("progress");
    meter.hidden = this.$("#stop").hidden = !job || job.total < 2;
    this.$("#read").disabled = !!job || !this.sources.includes(this.focusId);
    this.$("#scan").disabled =
      !!job ||
      !this.sources.some((id) => this.devices.get(id).available !== false);
    if (!job) return;
    meter.max = job.total;
    meter.value = job.index;
    this.$("#stop").disabled = !!job.stop;
    this.$("#status").classList.remove("warn");
    this.$("#status").textContent = job.stop
      ? this.t("本次读取结束后停止", "Stopping after this read")
      : [
          this.t("正在读取", "Reading"),
          job.index + 1 + "/" + job.total,
          this.name(job.id),
        ].join(" · ");
  }
  /** Read sources in sequence. Only explicit network scans set batch, even
   * with one online source. An individual read returns its snapshot for
   * post-bind verification. Busy and cancelled scans yield no confirmation. */
  async scan(ids, batch = false) {
    if (
      !this.valid() ||
      this.job ||
      !ids.length ||
      !ids.every((id) => this.sources?.includes(id))
    )
      return;
    const job = (this.job = {
      total: ids.length,
      index: 0,
      id: ids[0],
      failed: 0,
    });
    for (const b of this.shadowRoot.querySelectorAll("#sources button"))
      b.disabled = true;
    for (const id of ids) {
      if (!this.valid() || this.job !== job || job.stop) break;
      job.id = id;
      this.progress();
      let response;
      try {
        // The backend allows 18 seconds for all ZDO pages. Leave transport
        // headroom before releasing the form on a lost WebSocket reply.
        const request = { type: command, ieee: id };
        if (batch) request.batch = true;
        response = await awaitResponse(this.h.callWS(request), 25000);
      } catch (err) {
        response = {
          error:
            err?.name === "TimeoutError"
              ? "timeout"
              : ["unavailable", "unauthorized"].includes(err?.code)
                ? err.code
                : "failed",
        };
      }
      // Closing a view stops scheduling reads. A complete reply can still
      // arrive after another view has opened against the older server cache.
      const active = this.valid() && this.job === job;
      if (!active && (response?.error || !Array.isArray(response?.rows)))
        return;
      // A failed refresh is not evidence of an empty table. Only a complete
      // result (including an explicit empty array) supersedes a prior reading.
      this.snapshots[id] = Array.isArray(response?.rows)
        ? response
        : { ...this.snapshots[id], error: response?.error || "failed" };
      for (const other of views) {
        if (
          other === this ||
          !other.valid() ||
          other.h.connection !== this.h.connection ||
          other.h.user?.id !== this.h.user?.id ||
          !other.sources.includes(id) ||
          other.devices.get(id).device_reg_id !==
            this.devices.get(id).device_reg_id ||
          this.snapshots[id].error === "busy"
        )
          continue;
        other.snapshots[id] = this.snapshots[id];
        other.render();
      }
      if (!active) return;
      if (this.snapshots[id].error) job.failed++;
      job.index++;
      if (job.index < ids.length && !job.stop) {
        job.id = ids[job.index];
        this.render();
        await new Promise((done) => setTimeout(done, 200));
      }
    }
    if (!this.valid() || this.job !== job) return;
    this.job = null;
    this.stopped = !!job.stop;
    this.lastSource = batch ? null : ids[0];
    this.batchResult = batch ? job : null;
    this.render();
    if (ids.length === 1) return this.snapshots[ids[0]];
  }
  render() {
    if (!this.devices || !this.valid()) return;
    this.progress();
    const t = this.t,
      focus = this.focusId,
      records = new Map();
    const sources = this.$("#sources>div");
    sources.replaceChildren();
    let complete = 0,
      cached = 0,
      lastRead = 0;
    for (const id of this.sources) {
      const s = this.snapshots[id],
        raw = this.devices.get(id);
      const error = s?.error || (raw.available === false && "offline");
      const time = s?.time
        ? new Date(s.time * 1000).toLocaleString(this.h.language)
        : "";
      if (s?.rows) {
        lastRead = Math.max(lastRead, s.time || 0);
        if (error) cached++;
        else complete++;
      }
      const unit = node("div", "", "unit"),
        body = node("div", this.name(id), "end");
      const label = error
        ? t(...(errors[error] || errors.failed))
        : s?.rows
          ? t("{n} 条", "Records: {n}").replace("{n}", s.rows.length)
          : t("未读取", "Not read");
      body.append(
        node(
          "small",
          [label, time].filter(Boolean).join(" · "),
          error ? "warn" : "",
        ),
      );
      const read = node("button", t("读取", "Read"));
      read.disabled = !!this.job;
      read.onclick = () => this.scan([id]);
      unit.append(body, read);
      sources.append(unit);
      for (const r of s?.rows || []) {
        const source = key(r.source),
          target = key(r.target);
        const group = this.groups.get(r.group);
        const viaGroup =
          focus &&
          group?.members?.some((m) => key(m.device?.ieee ?? m.ieee) === focus);
        const outgoing = source === focus,
          incoming = target === focus || viaGroup;
        if (focus && !outgoing && !incoming) continue;
        const dest = this.devices.get(target);
        const coordinator =
          !!dest && (dest.active_coordinator || dest.nwk === 0);
        const unknown = r.group != null ? !group : !dest;
        const hash = JSON.stringify([
          source,
          r.source_ep,
          r.cluster,
          target,
          r.target_ep,
          r.group,
        ]);
        if (records.has(hash)) {
          records.get(hash).count++;
          continue;
        }
        records.set(hash, {
          r,
          source,
          target,
          group,
          coordinator,
          unknown,
          outgoing,
          incoming,
          error,
          time,
          count: 1,
        });
      }
    }
    this.$("#sources summary").textContent =
      t("各设备读取状态", "Source status") +
      " · " +
      t("单独读取", "Read individually") +
      " (" +
      this.sources.length +
      ")";
    this.$("#coverage").textContent = [
      t("全网已读取", "Network coverage") +
        " " +
        (complete + cached) +
        " / " +
        this.sources.length,
      cached && t("上次结果", "Previous result") + " " + cached,
      lastRead &&
        t("最近读取", "Last read") +
          " " +
          new Date(lastRead * 1000).toLocaleString(this.h.language),
    ]
      .filter(Boolean)
      .join(" · ");
    const mode = this.$("select").value,
      query = clean(this.$("input").value.trim());
    const notes = [];
    // Unread peers affect incoming links only. A single-device read is
    // complete even if no other source has ever been queried.
    if (
      focus &&
      mode === "in" &&
      this.sources.some(
        (id) =>
          id !== focus &&
          (!this.snapshots[id]?.rows ||
            this.snapshots[id].error ||
            this.devices.get(id).available === false),
      )
    )
      notes.push(
        t(
          "反向绑定保存在其他设备上。请单独读取对应的控制设备，或读取全网。",
          "Incoming links are stored on other devices. Read the relevant source or the network.",
        ),
      );
    if (this.groupError && mode !== "out")
      notes.push(t("无法核对群组成员。", "Group membership unavailable."));
    this.$("#coverage-note").textContent = notes.join(" ");
    const status = this.$("#status");
    if (!this.job) {
      const id = this.lastSource;
      const own = this.snapshots[id];
      const hints = [];
      const batch = this.batchResult;
      status.classList.toggle("warn", !!(own?.error || batch?.failed));
      if (batch) {
        hints.push(
          t("本次全网读取", "Network scan"),
          t("成功 {n} 台", "Successful {n}").replace(
            "{n}",
            batch.index - batch.failed,
          ),
        );
        if (batch.failed)
          hints.push(
            t(
              "失败 {n} 台，可单独重试",
              "Failed {n}. Retry individually.",
            ).replace("{n}", batch.failed),
          );
      }
      if (own) {
        hints.push(
          id === focus ? t("本机绑定表", "Local table") : this.name(id),
        );
        if (own.error) hints.push(t(...(errors[own.error] || errors.failed)));
        if (own.rows) {
          if (own.error) hints.push(t("上次结果", "Previous result"));
          hints.push(
            t("{n} 条", "Records: {n}").replace("{n}", own.rows.length),
          );
          if (own.time)
            hints.push(
              new Date(own.time * 1000).toLocaleString(this.h.language),
            );
        }
      }
      if (this.stopped)
        hints.unshift(
          t("已停止，保留已读结果。", "Stopped. Completed reads are retained."),
        );
      status.textContent = hints.join(" · ");
    }
    const results = this.$("#results");
    const visible = [];
    results.replaceChildren();
    for (const {
      r,
      source,
      target,
      group,
      coordinator,
      unknown,
      outgoing,
      incoming,
      error,
      time,
      count,
    } of records.values()) {
      const flags = [];
      if (error) flags.push(t("上次结果", "Previous result"));
      if (unknown) flags.push(t("目标未识别", "Unknown target"));
      if (count > 1) flags.push(t("重复", "Duplicate") + " ×" + count);
      if (
        (mode === "out" && !outgoing) ||
        (mode === "in" && !incoming) ||
        (mode === "group" && r.group == null) ||
        (mode === "review" && !flags.length) ||
        (mode === "coordinator" && !coordinator)
      )
        continue;
      const from = this.name(source);
      const to =
        r.group != null
          ? [t("群组", "Group"), group?.name, hex(r.group)]
              .filter(Boolean)
              .join(" · ")
          : this.name(target);
      const cluster = [r.label, hex(r.cluster)].filter(Boolean).join(" · ");
      const members = (group?.members || [])
        .map(
          (m) =>
            this.name(key(m.device?.ieee ?? m.ieee)) + " · EP " + m.endpoint_id,
        )
        .join(", ");
      if (
        !clean(
          [from, to, cluster, source, target, members, ...flags].join(" "),
        ).includes(query)
      )
        continue;
      visible.push({
        r,
        source,
        target,
        group,
        from,
        to,
        cluster,
        members,
        flags,
        time,
        count,
      });
      if (this.graphMode) continue;
      const article = node("article", ""),
        route = node("div", "", "route");
      const end = (title, ep) => {
        const el = node("div", title, "end");
        if (ep != null) el.append(node("small", "EP " + ep));
        return el;
      };
      route.append(
        end(from, r.source_ep),
        node("span", "→", "arrow"),
        end(to, r.target_ep),
      );
      const meta = node("div", "", "metadata"),
        chip = node("span", cluster, "chip");
      chip.style.setProperty("--tone", clusterColor(r.cluster));
      meta.append(chip, node("time", time));
      article.append(meta, route);
      if (members) article.append(node("small", members));
      if (flags.length)
        article.append(node("small", flags.join(" · "), "warn"));
      if (
        this.selectPair &&
        !coordinator &&
        !unknown &&
        target &&
        source !== target &&
        this.sources.includes(source) &&
        (source === focus || target === focus)
      ) {
        const edit = node("button", t("管理这对设备", "Manage pair"));
        edit.onclick = () => this.selectPair(source, target);
        article.append(edit);
      }
      results.append(article);
    }
    if (!visible.length)
      results.append(
        node(
          "small",
          !complete && !records.size
            ? t("尚无完整的读取结果。", "No complete readings yet.")
            : t(
                "已读记录中没有符合条件的绑定。",
                "No matches in the records read.",
              ),
        ),
      );
    const graph = this.$("#graph");
    graph.hidden = !this.graphMode || !visible.length;
    results.hidden = !graph.hidden;
    if (this.graphMode) graph.update(this, visible);
  }
}
customElements.define("sonoff-toolkit-bindings", BindingView);

/** Start from HA's cache. Only an explicit read can send a ZDO command. */
export function showBindings(list, block) {
  const view = document.createElement("sonoff-toolkit-bindings");
  block.append(view);
  view.start(
    list._hass,
    () => block.open && !block.hidden && list.isConnected,
    null,
    null,
    list.left,
  );
}
