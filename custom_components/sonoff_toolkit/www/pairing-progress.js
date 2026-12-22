// The inventory and router dialog share each administrator's pairing windows.
// Keep them in the HA connection only. No polling, storage or radio commands.
import { ieee, uniqueId } from "./identity.js";
import { localize } from "./locale.js";
import { el } from "./management-ui.js";

const sessions = new WeakMap();

function physicalDevices(h) {
  const devices = new Map();
  for (const d of Object.values(h.devices || {})) {
    const id = ieee(d)?.replaceAll(":", "").toLowerCase();
    if (
      id &&
      /^[a-f0-9]{16}$/.test(id) &&
      !d.parent_device_id &&
      !d.active_coordinator &&
      d.entry_type !== "service" &&
      !devices.has(id)
    )
      devices.set(id, d);
  }
  return devices;
}

function collect(session, h) {
  const now = Date.now();
  let physical;
  for (const window of session.windows.values()) {
    if (window.stopped || now >= window.end) {
      window.known.clear();
      continue;
    }
    physical ??= physicalDevices(h);
    for (const [key, d] of physical) {
      if (window.known.has(key)) continue;
      const name = d.name_by_user || d.name || d.model;
      window.added.set(key, [name, uniqueId(h, d)].filter(Boolean).join(" · "));
    }
  }
}

/** Feed HA registry changes even while the panel is collapsed. The physical
 * address survives a renaming, a new registry ID and a device re-interview. */
export function observePairing(h) {
  const session = sessions.get(h.connection);
  if (!session) return;
  if (!h.user?.is_admin || session.user !== h.user.id) {
    sessions.delete(h.connection);
    session.windows.clear();
  } else if (session.devices === h.devices) return;
  session.devices = h.devices;
  collect(session, h);
  for (const view of session.views) view.render();
}

function getSession(h) {
  observePairing(h);
  if (!sessions.has(h.connection))
    sessions.set(h.connection, {
      user: h.user.id,
      devices: h.devices,
      windows: new Map(),
      views: new Set(),
    });
  return sessions.get(h.connection);
}

/** Take the baseline before calling zha.permit. Invoke the returned callback
 * only on a successful reply, including when the original drawer has closed. */
export function preparePairing(h, node, seconds) {
  const session = getSession(h);
  const known = seconds ? new Set(physicalDevices(h).keys()) : null;
  const end = Date.now() + seconds * 1000;
  return () => {
    if (sessions.get(h.connection) !== session) return;
    const previous = session.windows.get(node);
    if (seconds) {
      session.windows.set(node, { known, end, seconds, added: new Map() });
    } else if (previous && previous.end > Date.now()) {
      previous.stopped = true;
    }
    // A new device may have registered while the service reply was pending.
    collect(session, { devices: session.devices });
    for (const view of session.views) view.render();
  };
}

/** Find the node shown in the collapsed summary for an explicit reopen. */
export function currentPairing(h) {
  return latestActive(getSession(h));
}

function latestActive(session) {
  let latest = 0,
    node;
  for (const [id, state] of session.windows) {
    if (!state.stopped && state.end > Date.now() && state.end > latest) {
      node = id;
      latest = state.end;
    }
  }
  return node;
}

const css = `
.pairing-progress{display:grid;gap:10px;flex-basis:100%;min-width:0;padding:14px 16px;border:1px solid var(--divider-color,#dbe5ec);border-radius:14px;--accent:var(--primary-color,#087fa5);background:color-mix(in srgb,var(--accent) 6%,var(--card-background-color,#fff));color:var(--primary-text-color,#192f44)}
.pairing-progress .pairing-head{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-weight:600}
.pairing-progress [role=timer]{font-size:26px;font-weight:650;line-height:1.2;color:var(--accent);font-variant-numeric:tabular-nums}
.pairing-progress progress{width:100%;height:8px;accent-color:var(--accent);border:0;border-radius:8px;overflow:hidden}
.pairing-progress progress::-webkit-progress-bar{background:color-mix(in srgb,var(--accent) 14%,transparent)}
.pairing-progress progress::-webkit-progress-value{background:var(--accent);border-radius:8px}
.pairing-progress small{color:var(--secondary-text-color,#52687c);line-height:1.5}
.pairing-progress ul{margin:0;padding:0;list-style:none;display:grid;gap:6px;max-height:180px;overflow:auto}
.pairing-progress li{padding:9px 11px;background:var(--card-background-color,#fff);border-radius:9px;overflow-wrap:anywhere}
.pairing-progress li:before{content:"✓";margin-inline-end:8px;color:var(--success-color,#168453);font-weight:700}
`;

class PairingProgress extends HTMLElement {
  connectedCallback() {
    this.session.views.add(this);
    this.render();
  }
  disconnectedCallback() {
    this.session.views.delete(this);
    clearTimeout(this.timer);
  }
  select(node) {
    this.node = node?.toLowerCase();
    this.render();
  }
  render() {
    clearTimeout(this.timer);
    const state = this.session.windows.get(
      this.compact ? latestActive(this.session) : this.node,
    );
    this.hidden = !state;
    this.replaceChildren();
    if (this.start) this.start.hidden = false;
    if (!state || !this.isConnected) return;
    const t = this.t;
    const title = el("span");
    const clock = el("span");
    clock.setAttribute("role", "timer");
    const meter = el("progress");
    meter.max = state.seconds;
    meter.setAttribute("aria-label", t("预计剩余时间", "Estimated time left"));
    const count = el(
      "b",
      "",
      t("本次新增", "New devices") + " · " + state.added.size,
    );
    count.setAttribute("aria-live", "polite");
    const help = el(
      "small",
      "",
      t("请让新设备进入配对模式。", "Put the new device in pairing mode."),
    );
    if (this.compact) {
      this.append(" · ", clock, " · ", count);
    } else {
      this.append(
        el("style", "", css),
        el("div", "pairing-head", title, clock),
        meter,
        help,
        count,
      );
      if (state.added.size)
        this.append(
          el(
            "ul",
            "",
            ...Array.from(state.added.values(), (label) => el("li", "", label)),
          ),
        );
      this.append(
        el(
          "small",
          "",
          t(
            "按窗口内 ZHA 新登记的设备统计，不区分入网路径。",
            "Counts new ZHA registrations during this window, regardless of the joining route.",
          ),
        ),
      );
    }
    // Recompute from the deadline so a backgrounded tab never extends the window.
    const tick = () => {
      const remaining = state.stopped ? 0 : Math.max(0, state.end - Date.now());
      const seconds = Math.ceil(remaining / 1000);
      if (this.start) this.start.hidden = !!seconds;
      help.hidden = !seconds;
      if (!seconds && this.compact) {
        this.render();
        return;
      }
      meter.value = seconds;
      clock.textContent = [Math.floor(seconds / 60), seconds % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
      title.textContent = state.stopped
        ? t("已停止计时", "Timer stopped")
        : seconds
          ? t("允许入网 · 预计剩余", "Pairing · Estimated time left")
          : t("入网窗口已到期", "Pairing window expired");
      if (seconds) this.timer = setTimeout(tick, ((remaining - 1) % 1000) + 1);
    };
    tick();
  }
}
customElements.define("sonoff-toolkit-pairing-progress", PairingProgress);

/** With no node, show the latest active countdown in the collapsed summary.
 * The full view hides its start button until the window ends. Detaching it
 * cancels only display work. ZHA closes the window unless stopped earlier. */
export function pairingProgress(h, node, start) {
  const view = el(
    "sonoff-toolkit-pairing-progress",
    node == null ? "pairing-badge" : "pairing-progress",
  );
  view.compact = node == null;
  view.start = start;
  view.session = getSession(h);
  view.t = (zh, en) => localize(h, zh, en);
  view.select(node);
  return view;
}
