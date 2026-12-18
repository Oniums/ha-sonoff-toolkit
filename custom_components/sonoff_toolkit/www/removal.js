import { button, el, muted } from "./management-ui.js";
import { awaitResponse } from "./zigbee.js";
import { ieee as address } from "./identity.js";

// The normal dashboard registry omits disabled entities. Read the full lists
// only during an explicit removal and never use a stale dashboard snapshot
// as evidence that cleanup finished.
async function list(h, type, key) {
  const rows = await awaitResponse(h.callWS({ type }));
  if (!Array.isArray(rows) || rows.some((row) => !row?.[key]))
    throw Error(type);
  return rows;
}

const registry = (h) =>
  Promise.all([
    list(h, "config/device_registry/list", "id"),
    list(h, "config/entity_registry/list", "entity_id"),
  ]);
const record = (e) => e.id || e.entity_id;

async function preview(m, run) {
  const { h, t, idAtOpen: id, protocol, ieee } = m;
  const [devices, entries] = await registry(h);
  m.assert(run);
  const primary = devices.find((d) => d.id === id);
  if (!primary || (ieee && address(primary)?.toLowerCase() !== ieee))
    throw Error(t("设备记录已变更。", "Device record changed."));
  // via_device_id describes network routing, not a removable child.
  const children = devices.filter((d) => d.parent_device_id === id);
  const ids = new Set([id, ...children.map((d) => d.id)]);
  const refs = entries.filter((e) => ids.has(e.device_id));
  const owned = new Set(
    refs.filter((e) => e.platform === protocol).map(record),
  );
  // HA includes the child devices when searching the parent.
  const related = await awaitResponse(
    h.callWS({
      type: "search/related",
      item_type: "device",
      item_id: id,
      include_disabled_entities: true,
    }),
  ).catch(() => null);
  m.assert(run);
  const rules = new Set(related?.automation || []);
  const details = el(
    "details",
    "",
    el(
      "summary",
      "",
      t(
        `子设备 ${children.length} · 关联实体 ${refs.length} · 已找到自动化 ${rules.size}`,
        `Children ${children.length} · Linked entities ${refs.length} · Known automations ${rules.size}`,
      ),
    ),
  );
  details.id = "removal-impact";
  for (const child of children)
    details.append(muted(child.name_by_user || child.name || child.id));
  for (const e of refs) {
    const note =
      e.platform !== protocol
        ? t("其他集成，可能保留", "Other integration, may remain")
        : e.disabled_by
          ? t("已禁用", "Disabled")
          : "";
    details.append(muted(e.entity_id, note ? " · " + note : ""));
  }
  for (const key of rules) {
    const name = h.states[key]?.attributes.friendly_name;
    details.append(muted(name ? name + " · " + key : key));
  }
  const info = el("div", "", details);
  if (!related)
    info.append(
      muted(
        t(
          "未能查全自动化，请在 HA 中核对。",
          "Automation lookup incomplete. Check in HA.",
        ),
      ),
    );
  // Compare identities, not counts. Registry order can change on any update.
  const impact = JSON.stringify([
    [primary.config_entry_id, primary.created_at],
    children
      .map((d) =>
        JSON.stringify([d.id, d.created_at, d.name_by_user || d.name]),
      )
      .sort(),
    refs
      .map((e) =>
        JSON.stringify([
          record(e),
          e.entity_id,
          e.device_id,
          e.platform,
          e.disabled_by,
        ]),
      )
      .sort(),
    related ? [...rules].sort() : null,
  ]);
  return {
    info,
    impact,
    created: primary.created_at,
    ids,
    owned,
    id,
    protocol,
    ieee,
    tag: m.tag,
    h,
    t,
  };
}

// A quick rejoin can reuse both the ID and created_at between two reads.
// Subscribe before sending the request, then corroborate the event sequence
// against both the current registry and ZHA. Polling also works without events.
function watchRegistration({ h, id, ieee }) {
  let removed = false,
    closed = false,
    stop;
  const watch = {
    recreated: false,
    close() {
      if (closed) return;
      closed = true;
      stop?.();
    },
  };
  async function subscribe() {
    try {
      const off = await h.connection.subscribeEvents(({ data }) => {
        if (closed || data?.device_id !== id) return;
        if (data.action === "remove") removed = true;
        if (removed && data.action === "create") watch.recreated = true;
      }, "device_registry_updated");
      if (closed) off();
      else stop = off;
    } catch {
      // The registry reads remain authoritative if events are unavailable.
    }
  }
  if (ieee && h.connection?.subscribeEvents) subscribe();
  return watch;
}

async function remaining(snapshot, sawRemoval) {
  const { h, ieee, id, ids, owned, protocol } = snapshot;
  const [[devices, entries], nodes] = await Promise.all([
    registry(h),
    ieee ? list(h, "zha/devices", "ieee") : [],
  ]);
  // HA can restore the same ID. Require positive registration evidence
  // before distinguishing a new join from an ordinary delayed removal.
  const primary = devices.find((d) => d.id === id);
  const matching =
    ieee && devices.find((d) => address(d)?.toLowerCase() === ieee);
  const rejoined =
    matching &&
    (!primary ||
      sawRemoval ||
      (snapshot.created != null &&
        matching.created_at != null &&
        matching.created_at !== snapshot.created)) &&
    nodes.some(
      (n) => n.ieee.toLowerCase() === ieee && n.device_reg_id === matching.id,
    );
  if (rejoined) return { replacement: matching.id };
  const attached = devices.filter(
    (d) =>
      ids.has(d.id) ||
      d.parent_device_id === id ||
      (ieee && address(d)?.toLowerCase() === ieee),
  );
  const links = new Set([...ids, ...attached.map((d) => d.id)]);
  // A foreign entity may survive after HA detaches it. Never delete it.
  const entities = entries.filter(
    (e) =>
      links.has(e.device_id) ||
      (e.platform === protocol && owned.has(record(e))),
  );
  return {
    nodes: nodes.filter((d) => d.ieee.toLowerCase() === ieee).length,
    devices: attached.length,
    primary: attached.some((d) => d.id === id),
    entities,
  };
}

// HA can destroy the owning card before entity cleanup or even the service
// reply. Keep this short-lived, read-only check independent of its DOM.
function monitor(snapshot, watch, uncertain = false) {
  const { h, t, id, ieee, tag } = snapshot;
  let stack = document.querySelector("body > sonoff-toolkit-removals");
  if (!stack) {
    stack = el("sonoff-toolkit-removals");
    stack.style.cssText =
      "position:fixed;bottom:12px;right:12px;width:min(390px,calc(100vw - 24px));max-height:65dvh;overflow:auto;z-index:10000";
    document.body.append(stack);
  }
  const host = el("sonoff-toolkit-removal");
  const message = el("p");
  message.setAttribute("role", "status");
  const retry = button(t("重新检查", "Check again"), () => check(0), "recheck");
  const link = el("a", "", t("HA 设备", "HA devices"));
  const heading = el(
    "strong",
    "",
    t("删除核对", "Removal check") + " · " + tag,
  );
  if (uncertain) heading.append(t(" · 未收到回执", " · No reply"));
  const box = el(
    "section",
    "",
    heading,
    message,
    link,
    retry,
    button(t("关闭", "Close"), close, "dismiss"),
  );
  host.attachShadow({ mode: "open" }).append(
    el(
      "style",
      "",
      `
    section{margin-top:6px;border:1px solid var(--divider-color,#8898a6);border-radius:14px;padding:15px;
      background:var(--card-background-color,#fff);color:var(--primary-text-color,#14283c);
      font:14px/1.5 system-ui;overflow-wrap:anywhere}
    p{white-space:pre-wrap;margin:8px 0}a,button{color:var(--primary-color,#087fa5)}
    button{background:none;border:none;font:inherit;min-height:40px;padding:0 12px;cursor:pointer}
    button:disabled{opacity:.55}
  `,
    ),
    box,
  );
  stack.append(host);
  const delays = [500, 1500, 3500, 7500];
  let timer,
    expiry,
    sawRemoval = false;
  function close() {
    watch.close();
    clearTimeout(timer);
    clearTimeout(expiry);
    window.removeEventListener("pagehide", close);
    h.connection.removeEventListener?.("disconnected", close);
    host.remove();
    if (!stack.childElementCount) stack.remove();
  }
  function active() {
    const current = document.querySelector("home-assistant")?.hass || h;
    if (
      current.connection !== h.connection ||
      current.user?.id !== h.user.id ||
      !current.user?.is_admin ||
      h.connection.connected === false
    )
      close();
    return host.isConnected;
  }
  async function check(step) {
    if (!active()) return;
    clearTimeout(timer);
    retry.disabled = true;
    link.href = "/config/devices/dashboard";
    try {
      const { nodes, devices, primary, entities, replacement } =
        await remaining(snapshot, sawRemoval || watch.recreated);
      if (!active()) return;
      if (replacement) {
        watch.close();
        message.textContent = t(
          "该设备已重新加入。请核对新设备记录和保留的自动化。",
          "Device rejoined. Check the current registration and retained automations.",
        );
        link.href = "/config/devices/device/" + encodeURIComponent(replacement);
        retry.hidden = true;
        return;
      }
      if (!primary) sawRemoval = true;
      if (!nodes && !devices && !entities.length) {
        watch.close();
        message.textContent =
          t(
            "设备及关联记录已从 HA 移除。自动化仍保留。",
            "Removed from HA registries. Automations were retained.",
          ) +
          (ieee
            ? t(
                "实物退网仍需单独确认。",
                " Check physical network departure separately.",
              )
            : "");
        retry.hidden = link.hidden = true;
        clearTimeout(expiry);
        expiry = setTimeout(close, 15000);
        return;
      }
      if (primary)
        link.href = "/config/devices/device/" + encodeURIComponent(id);
      message.textContent =
        t("仍待清理", "Still present") +
        " · " +
        (ieee ? `ZHA ${nodes} · ` : "") +
        t(
          `设备 ${devices} · 实体 ${entities.length}`,
          `Devices ${devices} · Entities ${entities.length}`,
        ) +
        "\n" +
        entities
          .slice(0, 4)
          .map((e) => e.entity_id)
          .join(", ");
    } catch {
      if (!active()) return;
      message.textContent = t(
        "未能核实清理结果，请检查 HA 连接。",
        "Could not verify cleanup. Check your HA connection.",
      );
    }
    retry.disabled = false;
    if (step < delays.length)
      timer = setTimeout(() => check(step + 1), delays[step]);
    else
      message.textContent += t(
        "\n核对超时，请在 HA 中检查。",
        "\nCheck timed out. Inspect the HA registries.",
      );
  }
  window.addEventListener("pagehide", close);
  h.connection.addEventListener?.("disconnected", close);
  expiry = setTimeout(close, 120000);
  message.textContent = t("正在核对 HA 记录…", "Checking HA registries…");
  check(0);
}

export async function reviewRemoval(m, run, button, label, note) {
  button.disabled = true;
  try {
    const snapshot = await preview(m, run);
    m.assert(run);
    if (!m.confirm.hidden || m.busy) return;
    m.review(
      run,
      label,
      note,
      async () => {
        const { h, id, ieee } = snapshot;
        button.disabled = true;
        const watch = watchRegistration(snapshot);
        try {
          await awaitResponse(
            ieee
              ? h.callService("zha", "remove", { ieee })
              : h.callWS({
                  type: "config/device_registry/remove",
                  device_id: id,
                }),
          );
        } catch (err) {
          // A lost reply cannot distinguish a rejected command from a late
          // completion. The independent check only reads registries.
          if (!m.valid() || err?.name === "TimeoutError") {
            m.close();
            monitor(snapshot, watch, true);
            return;
          }
          watch.close();
          button.disabled = false;
          throw err;
        }
        m.close();
        monitor(snapshot, watch);
      },
      true,
      true,
      async () => {
        const latest = await preview(m, run);
        if (latest.impact !== snapshot.impact)
          throw Error(
            m.t(
              "设备或关联项发生变化，请重新打开删除清单并核对。",
              "Device or links changed. Reopen the removal list and review it.",
            ),
          );
      },
    );
    m.confirm.querySelector(".confirm-text").after(snapshot.info);
  } catch (err) {
    m.fail(run, err);
  } finally {
    button.disabled = false;
  }
}
