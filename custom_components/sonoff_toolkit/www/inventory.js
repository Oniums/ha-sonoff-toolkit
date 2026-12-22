import { localize } from "./locale.js";
import { showBindings, zhaMembership } from "./bindings.js";
import { showJoining } from "./join.js";
import {
  currentPairing,
  observePairing,
  pairingProgress,
} from "./pairing-progress.js";
import { updateCenter } from "./firmware.js";
// Sidebar inventory. Reuse the existing cards so filtering never discards drafts.
import { catalog, families } from "./catalog.js";
import {
  model,
  physicalId,
  connectionName,
  deviceLabel,
  catalogId,
} from "./identity.js";
import { groups } from "./zigbee.js";
import { deviceEntries } from "./readings.js";

const categories = [
  ["all", "全部设备", "All devices"],
  ["online", "在线", "Online"],
  ["offline", "离线", "Offline"],
  ["low", "低电量", "Low battery"],
  ["issues", "需检查", "Review"],
  ["pinned", "收藏", "Favorites"],
];
const css = `
:host{--sheet:var(--card-background-color,#fff);--fg:var(--primary-text-color,#172842);--dim:var(--secondary-text-color,#52687c);--edge:var(--divider-color,#dbe6ed);--primary:var(--primary-color,#087fa5)}
main>[data-filtered]{display:none!important}
.inventory{display:grid;gap:12px;color:var(--fg);margin:0 auto 20px;max-width:var(--limit);font-family:var(--ha-font-family-body,system-ui,sans-serif);container-type:inline-size}
.inventory *{box-sizing:border-box;min-width:0}
.stats,.filters{display:grid;gap:10px;grid-template-columns:repeat(6,minmax(0,1fr))}
.filters{grid-template-columns:2fr 1fr 1fr auto}
.inventory button,.inventory select,.inventory input{border:1px solid var(--edge);background:var(--sheet);color:inherit;font:inherit;font-size:14px;min-height:42px;border-radius:12px;padding:9px 12px;max-width:100%}
.inventory button,.inventory select{cursor:pointer}
.stats button{position:relative;display:grid;gap:6px;align-content:space-between;text-align:start;overflow-wrap:anywhere;padding:13px 16px}
.stats b{font-size:24px;line-height:1.1;font-variant-numeric:tabular-nums}.stats span{font-size:13px;color:var(--dim)}
.stats button[aria-pressed=true]{background:color-mix(in srgb,var(--primary) 8%,var(--sheet));border-color:var(--primary)}
.stats button[aria-pressed=true] b{color:var(--primary)}
.stats button:before{content:"";position:absolute;right:14px;bottom:20px;border-radius:50%;width:8px;height:8px;background:var(--dot,transparent)}
.stats button[data-kind=online]{--dot:#26ae87}.stats button[data-kind=offline]{--dot:#98a5b5}.stats button[data-kind=low]{--dot:#e79b32}.stats button[data-kind=issues]{--dot:#e67561}
.inventory details{font-size:14px}.inventory summary{cursor:pointer;color:var(--primary);padding:6px 0;font-weight:600}.inventory .firmware-device{display:flex;flex-wrap:wrap;justify-content:space-between;text-align:start;gap:6px;width:100%;margin-top:5px;overflow-wrap:anywhere}
.inventory small{color:var(--dim);line-height:1.5;overflow-wrap:anywhere}
.inventory [hidden]{display:none!important}
.join-controls{display:flex;flex-wrap:wrap;gap:9px;padding:10px 0;align-items:center}
.join-controls select{flex:1 1 240px}.join-controls small{flex-basis:100%}
.join-controls small:empty{display:none}.join-controls [role=alert]{color:var(--error-color,#b3261e)}
.join-controls #join-start{background:var(--primary);color:var(--text-primary-color,#fff);border-color:transparent}
.join-controls button:disabled{opacity:.55;cursor:default}
.pairing-badge{font-variant-numeric:tabular-nums}.inventory details[open] .pairing-badge{display:none}
@container(max-width:810px){.stats{grid-template-columns:repeat(3,1fr)}.filters{grid-template-columns:1fr 1fr}.filters input{grid-column:1/-1}.filters button{grid-column:1/-1}.stats button{padding:10px}.stats b{font-size:20px}.stats button:before{bottom:16px;right:10px}.stats,.filters{gap:6px}}
@container(max-width:380px){.stats span{font-size:12px}.stats button{padding:9px 7px}.stats button:before{display:none}}
`;

export function summarize(h, d) {
  const entries = deviceEntries(h, d);
  const values = entries
    .filter(
      (e) =>
        !e.entity_id.startsWith("update.") &&
        e.entity_category !== "diagnostic",
    )
    .map((e) => h.states[e.entity_id]);
  const online =
    h.connection?.connected !== false &&
    // An event timestamp can survive a long disconnect.
    values.some(
      (e) =>
        e &&
        !e.entity_id?.startsWith("event.") &&
        !["unavailable", "unknown", ""].includes(e.state),
    );
  const offline =
    h.connection?.connected !== false &&
    values.length > 0 &&
    values.every((e) => e?.state === "unavailable");
  const low = entries.some((ref) => {
    const e = h.states[ref.entity_id];
    return (
      e?.attributes.device_class === "battery" &&
      (ref.entity_id.startsWith("binary_sensor.")
        ? e.state === "on"
        : ref.entity_id.startsWith("sensor.") &&
          (!e.attributes.unit_of_measurement ||
            e.attributes.unit_of_measurement === "%") &&
          /^\d+(\.\d+)?$/.test(e.state) &&
          Number(e.state) <= 20)
    );
  });
  const disabled = deviceEntries(h, d, true).filter(
    (e) => e.entity_category !== "diagnostic",
  ).length;
  const missing = values.some((e) => !e || e.state === "unavailable");
  return {
    online,
    offline,
    low,
    disabled,
    missing,
    issues: !online || low || !!disabled || missing,
  };
}

// Both ZHA panels are independent of the card scope. Refresh membership in
// place, but close and discard pending work when the user or connection changes.
function zhaPanel(list, id, label, show) {
  const block = document.createElement("details");
  block.id = id;
  const summary = document.createElement("summary");
  const caption = document.createElement("span");
  summary.append(caption);
  block.append(summary);
  block.ontoggle = (event) => {
    block.replaceChildren(summary);
    if (!block.open || block.hidden) return;
    // Opening the countdown should reveal its node. A registry refresh
    // calls this without an event and must not redirect the user's Stop.
    if (event && id === "join-center") {
      const active = currentPairing(list._hass);
      if (active) block.dataset.node = active;
    }
    show(list, block);
  };
  let previous, membership, left;
  block.update = () => {
    const h = list._hass;
    const devices = zhaMembership(h);
    caption.textContent = localize(h, ...label);
    block.hidden =
      !h.user?.is_admin ||
      !!list._preview ||
      !!list.suspended ||
      !h.connection ||
      h.connection.connected === false ||
      !devices;
    if (
      block.hidden ||
      previous?.connection !== h.connection ||
      previous?.user?.id !== h.user?.id
    ) {
      block.open = false;
      delete block.dataset.node;
      summary.replaceChildren(caption);
      if (block.childElementCount > 1) block.replaceChildren(summary);
    } else if (block.open) {
      if (
        membership !== devices ||
        left !== list.left ||
        previous.language !== h.language
      ) {
        block.ontoggle();
      } else if (previous.devices !== h.devices) {
        const view = block.querySelector("sonoff-toolkit-bindings");
        if (view?.devices) {
          view.h = h;
          view.render();
        }
      }
    }
    if (
      id === "join-center" &&
      !block.hidden &&
      (summary.childElementCount === 1 || previous?.language !== h.language)
    )
      summary.replaceChildren(caption, pairingProgress(h));
    membership = devices;
    left = list.left;
    previous = h;
  };
  return block;
}

/** Mount once per sidebar. Favorites are local to this browser and HA account. */
export function inventory(list) {
  const root = list.shadowRoot,
    box = document.createElement("section");
  box.className = "inventory";
  box.innerHTML =
    '<div class="stats"></div><div class="filters"><input type="search" id="search"><select id="room"></select><select id="category"></select><button id="reset"></button></div><small role="status"></small>';
  root.querySelector("style").textContent += css;
  list.grid.before(box);
  const ota = document.createElement("details");
  ota.id = "firmware-center";
  const bindings = zhaPanel(
    list,
    "binding-center",
    ["Zigbee 绑定总览", "Zigbee bindings"],
    showBindings,
  );
  const joining = zhaPanel(
    list,
    "join-center",
    ["ZHA 设备入网", "ZHA pairing"],
    showJoining,
  );
  box.append(ota, bindings, joining);
  const get = (q) => box.querySelector(q),
    room = get("#room"),
    category = get("#category"),
    search = get("#search");
  let scope,
    pins = new Set(),
    filter = "all",
    locale,
    failed = false;
  const reset = () => {
    filter = "all";
    search.value = room.value = category.value = "";
  };
  const stats = categories.map(([kind]) => {
    const b = document.createElement("button");
    b.dataset.kind = kind;
    b.innerHTML = "<span></span><b></b>";
    b.onclick = () => {
      filter = kind;
      update();
    };
    get(".stats").append(b);
    return b;
  });
  function options(node, items) {
    const sig = JSON.stringify(items);
    if (node.dataset.signature === sig) return;
    const last = node.value;
    node.dataset.signature = sig;
    node.replaceChildren(...items.map(([k, label]) => new Option(label, k)));
    node.value = items.some(([k]) => k === last) ? last : "";
  }
  function update() {
    const h = list._hass;
    if (!h) return;
    const t = (a, b) => localize(h, a, b);
    const key = "sonoff-toolkit:favorites:" + h.user?.id;
    if (key !== scope) {
      scope = key;
      reset();
      pins = new Set();
      failed = false;
      if (h.user?.id)
        try {
          const values = JSON.parse(localStorage.getItem(key) || "[]");
          if (Array.isArray(values)) pins = new Set(values);
        } catch {
          failed = true;
        }
    }
    updateCenter(list, ota);
    observePairing(h);
    bindings.update();
    joining.update();
    box.hidden = !list.cards.size && bindings.hidden && joining.hidden;
    for (const control of box.querySelectorAll(
      ":scope > .stats, :scope > .filters, :scope > small",
    ))
      control.hidden = !list.cards.size;
    if (!list.cards.size) return;
    if (locale !== (h.language || navigator.language)) {
      locale = h.language || navigator.language;
      search.placeholder = t(
        "搜索名称、型号、房间或 IEEE",
        "Search name, model, room or IEEE",
      );
      search.setAttribute("aria-label", search.placeholder);
      room.setAttribute("aria-label", t("区域", "Area"));
      category.setAttribute("aria-label", t("类型", "Type"));
      get("#reset").textContent = t("重置", "Reset");
    }
    const areas = new Map(),
      rows = [];
    for (const [id, card] of list.cards) {
      const d = h.devices[id],
        area = d.area_id || "-",
        pinned = pins.has(id),
        data = summarize(h, d);
      areas.set(area, h.areas?.[area]?.name || t("未分配", "Unassigned"));
      const group = catalog.get(catalogId(d))?.group || card.group;
      const query = [
        deviceLabel(h, d),
        model(d),
        d.model,
        d.model_id,
        d.manufacturer,
        ...(groups[group] || []),
        physicalId(d),
        connectionName(d),
        areas.get(area),
      ]
        .join(" ")
        .replaceAll(":", "")
        .toLowerCase();
      rows.push({ ...data, all: true, card, area, group, query, pinned });
      card.style.order = pinned ? "-1" : "";
      const pin = card.$(".favorite");
      pin.hidden = false;
      pin.textContent = pinned ? "★" : "☆";
      pin.setAttribute("aria-pressed", String(pinned));
      pin.title =
        (pinned ? t("取消收藏", "Unpin") : t("收藏置顶", "Pin")) +
        " · " +
        deviceLabel(h, d);
      pin.setAttribute("aria-label", pin.title);
      pin.onclick = () => {
        if (pins.has(id)) pins.delete(id);
        else pins.add(id);
        if (h.user?.id)
          try {
            localStorage.setItem(scope, JSON.stringify([...pins]));
          } catch {
            failed = true;
          }
        update();
      };
      const note = card.$(".health");
      note.textContent = [
        data.offline
          ? t("设备离线", "Offline")
          : !data.online
            ? t("状态未知", "Unknown")
            : data.missing
              ? t("部分实体不可用", "Some entities unavailable")
              : "",
        data.low ? t("低电量", "Low battery") : "",
        data.disabled
          ? t(data.disabled + " 个实体未启用", data.disabled + " disabled")
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      note.hidden = !note.textContent;
    }
    const kinds = new Map(families.map(([k, a, b]) => [k, t(a, b)]));
    for (const { group } of rows)
      if (groups[group] && !kinds.has(group))
        kinds.set(group, t(...groups[group]));
    options(category, [
      ["", t("所有类型", "All types")],
      ...[...kinds].filter(
        ([k]) => list.scope === "sonoff" || rows.some((r) => r.group === k),
      ),
    ]);
    options(room, [["", t("所有区域", "All areas")], ...areas]);
    const term = search.value.trim().toLowerCase().replaceAll(":", "");
    let shown = 0;
    for (const r of rows) {
      const show =
        r[filter] &&
        (!room.value || room.value === r.area) &&
        (!category.value || category.value === r.group) &&
        r.query.includes(term);
      r.card.toggleAttribute("data-filtered", !show);
      if (show) shown++;
    }
    stats.forEach((btn, i) => {
      const [k, a, b] = categories[i];
      btn.firstChild.textContent = t(a, b);
      btn.lastChild.textContent = rows.filter((x) => x[k]).length;
      btn.setAttribute("aria-pressed", String(filter === k));
    });
    get("small").textContent =
      t(
        "显示 " +
          shown +
          " / " +
          rows.length +
          " 台 · 在线状态依据 HA 实体，低电量 ≤ 20%",
        "Showing " +
          shown +
          " of " +
          rows.length +
          " · Based on HA entity availability · Low battery ≤ 20%",
      ) + (failed ? t(" · 收藏仅本次有效", " · Favorites are temporary") : "");
  }
  search.oninput = room.onchange = category.onchange = update;
  get("#reset").onclick = () => {
    reset();
    update();
  };
  update.reset = reset;
  return update;
}
