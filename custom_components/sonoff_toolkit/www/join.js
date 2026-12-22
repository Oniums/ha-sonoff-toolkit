// Node-specific ZHA commissioning for the sidebar and router maintenance tab.
import { uniqueId, ieee } from "./identity.js";
import { localize } from "./locale.js";
import { button, el, select } from "./management-ui.js";
import { awaitResponse } from "./zigbee.js";
import {
  observePairing,
  pairingProgress,
  preparePairing,
} from "./pairing-progress.js";

const windowSeconds = 180;
const pending = new WeakMap();

function role(row) {
  if (row?.active_coordinator === true || row?.nwk === 0) return "coordinator";
  if (row?.device_type?.toLowerCase() === "router") return "router";
}

function eligible(h, row, left) {
  const d = h.devices?.[row?.device_reg_id];
  return (
    role(row) &&
    d &&
    !d.disabled_by &&
    !left.has(d.id) &&
    !row.is_green_power &&
    row.available !== false &&
    /^(?:[a-f0-9]{2}:){7}[a-f0-9]{2}$/i.test(row.ieee) &&
    ieee(d)?.toLowerCase() === row.ieee.toLowerCase()
  );
}

function actionName(t, duration) {
  return duration
    ? t("允许入网 {seconds} 秒", "Permit join for {seconds} s").replace(
        "{seconds}",
        String(duration),
      )
    : t("停止允许入网", "Stop joining");
}

function note(t, duration) {
  return duration
    ? t(
        "请让新设备进入配对模式。关闭面板后，入网窗口仍会持续到超时。",
        "Put the new device in pairing mode. Closing this panel leaves the window open until it expires.",
      )
    : t(
        "向所选节点发送停止入网请求。",
        "Send a stop request to the selected node.",
      );
}

// An omitted IEEE broadcasts to the network. Always send the rechecked address,
// including for a coordinator and for a zero-duration stop request.
async function send(h, left, selected, current, duration, t) {
  if (
    !h.user?.is_admin ||
    h.connection?.connected === false ||
    !eligible(h, current, left) ||
    role(selected) !== role(current) ||
    current.device_reg_id !== selected.device_reg_id ||
    current.ieee.toLowerCase() !== selected.ieee.toLowerCase()
  )
    throw Error(
      t(
        "设备或连接已变更，请重新打开。",
        "Device or connection changed. Reopen the panel.",
      ),
    );
  const address = current.ieee.toLowerCase();
  if (!pending.has(h.connection)) pending.set(h.connection, new Set());
  const requests = pending.get(h.connection);
  if (requests.has(address))
    throw Error(
      t(
        "该设备的请求正在处理中。",
        "A request for this device is in progress.",
      ),
    );
  const confirmWindow = preparePairing(h, address, duration);
  requests.add(address);
  try {
    await awaitResponse(
      h.callService("zha", "permit", { ieee: address, duration }),
    );
    confirmWindow();
  } finally {
    requests.delete(address);
  }
  return duration ? "" : t("已发送停止入网请求。", "Stop request sent.");
}

/** Attach both actions to a router's maintenance page. Manager.review obtains
 * a fresh ZHA record after confirmation and checks that the card is still live. */
export function routerJoining(m, run, row) {
  if (role(row) !== "router") return;
  run.refresh = () => observePairing(m.h);
  const { t } = m;
  const actions = el("div", "actions");
  for (const duration of [windowSeconds, 0]) {
    const name = actionName(t, duration);
    actions.append(
      button(
        name,
        () => {
          m.review(run, name, note(t, duration), (current) =>
            send(m.h, m.owner.left, row, current, duration, t),
          );
        },
        "",
        duration ? "permit" : "stop-permit",
      ),
    );
  }
  m.content.append(
    el(
      "div",
      "row",
      el("h3", "", t("通过此路由器入网", "Join via this router")),
      actions,
    ),
    pairingProgress(m.h, row.ieee, actions.firstElementChild),
  );
}

/** Load eligible nodes on expansion. Removing the controls invalidates any
 * pending device check before a permit request can be sent. */
export async function showJoining(list, block) {
  const t = (a, b) => localize(list._hass, a, b);
  const h = list._hass;
  const content = el("div", "join-controls");
  const status = el("small", "", t("正在查询设备…", "Loading devices…"));
  status.setAttribute("role", "status");
  content.append(status);
  block.append(content);
  const valid = () =>
    content.isConnected &&
    block.open &&
    !block.hidden &&
    list._hass.connection === h.connection &&
    list._hass.user?.id === h.user.id &&
    list._hass.user?.is_admin &&
    h.connection?.connected !== false;
  const failure = (error) => {
    if (!valid()) return;
    status.setAttribute("role", "alert");
    status.textContent =
      error?.name === "TimeoutError"
        ? t(
            "请求超时，结果未确认。请先核对设备状态。",
            "Request timed out. Check the device before trying again.",
          )
        : error?.message ||
          t("请求失败，请重新打开。", "Request failed. Reopen this panel.");
  };
  try {
    const rows = await awaitResponse(h.callWS({ type: "zha/devices" }));
    if (!valid()) return;
    const nodes = rows
      .filter((r) => eligible(list._hass, r, list.left))
      .sort(
        (a, b) => Number(role(a) === "router") - Number(role(b) === "router"),
      );
    if (!nodes.length) {
      status.textContent = t(
        "没有可用的协调器或路由器。",
        "No coordinator or router available.",
      );
      return;
    }
    const picker = select(
      "join-node",
      nodes.map((row) => {
        const d = list._hass.devices[row.device_reg_id];
        const hub = role(row) === "coordinator";
        const label = [
          hub ? t("协调器", "Coordinator") : t("路由器", "Router"),
          uniqueId(list._hass, d),
          list._hass.areas?.[d.area_id]?.name,
          d.name_by_user || (!hub && (d.name || d.model)),
        ]
          .filter(Boolean)
          .join(" · ");
        return [row.ieee, label];
      }),
    );
    picker.setAttribute("aria-label", t("入网节点", "Joining node"));
    // Pairing itself updates the device registry. Keep Stop on the same node
    // when the panel repopulates, even if the new device is also a router.
    if (block.dataset.node) picker.value = block.dataset.node;
    picker.onchange = () => {
      block.dataset.node = picker.value;
      progress.select(picker.value);
      status.textContent = "";
      for (const b of controls) b.disabled = !picker.value;
    };
    const controls = [windowSeconds, 0].map((duration) =>
      button(
        actionName(t, duration),
        async () => {
          const selected = nodes[picker.selectedIndex];
          if (!valid() || picker.disabled || !selected) return;
          if (
            !confirm(
              [
                actionName(t, duration),
                picker.selectedOptions[0].text,
                selected.ieee,
                note(t, duration),
              ].join("\n"),
            )
          )
            return;
          picker.disabled = true;
          for (const b of controls) b.disabled = true;
          status.setAttribute("role", "status");
          status.textContent = t("处理中…", "Working…");
          try {
            const current = await awaitResponse(
              h.callWS({ type: "zha/device", ieee: selected.ieee }),
            );
            if (!valid()) return;
            const message = await send(
              list._hass,
              list.left,
              selected,
              current,
              duration,
              t,
            );
            if (valid()) status.textContent = message;
          } catch (error) {
            failure(error);
          } finally {
            picker.disabled = false;
            for (const b of controls) b.disabled = false;
          }
        },
        "",
        duration ? "join-start" : "join-stop",
      ),
    );
    const progress = pairingProgress(list._hass, picker.value, controls[0]);
    picker.onchange();
    if (!picker.value)
      status.textContent = t(
        "请重新选择入网节点。",
        "Select a joining node again.",
      );
    content.prepend(picker, ...controls, progress);
  } catch (error) {
    failure(error);
  }
}
