import { localize } from "./locale.js";
// Read-only update entity projection. No version ordering or binary selection in the browser.
import { deviceEntries, firmware } from "./readings.js";
import { deviceLabel, transport } from "./identity.js";
import { history } from "./history.js";
import { el, button, title, muted, facts, stamp } from "./management-ui.js";
const known = (v) =>
  v != null && !["", "unknown", "unavailable"].includes(String(v));
function records(h, d) {
  return deviceEntries(h, d)
    .filter(
      (ref) =>
        ref.entity_id.startsWith("update.") &&
        (ref.translation_key === "firmware" ||
          h.states[ref.entity_id]?.attributes.device_class === "firmware"),
    )
    .map((ref) => ({ id: ref.entity_id, state: h.states[ref.entity_id] }));
}
function status(state, t) {
  const a = state?.attributes;
  if (!state || !["on", "off"].includes(state.state))
    return t("状态未知", "Unknown");
  if (a.in_progress) {
    const pc = a.update_percentage;
    return (
      t("升级中", "Updating") +
      (Number.isFinite(pc) && pc >= 0 && pc <= 100 ? " " + pc + "%" : "")
    );
  }
  if (state.state === "on") return t("有可用更新", "Update available");
  if (known(a.skipped_version) && a.skipped_version === a.latest_version)
    return t("已跳过", "Skipped");
  if (
    known(a.installed_version) &&
    known(a.latest_version) &&
    a.installed_version === a.latest_version
  )
    return t("版本一致", "Up to date");
  return t("未报告可用更新", "No update reported");
}
/** Populate the sidebar summary from HA state only. The manager checks permissions again. */
export function updateCenter(list, box) {
  const h = list._hass,
    t = (a, b) => localize(h, a, b);
  box.hidden = !h.user?.is_admin || !!list._preview || !list.cards.size;
  if (box.hidden) {
    box.replaceChildren();
    box.signature = null;
    return;
  }
  const items = [];
  let count = 0;
  for (const [id, card] of list.cards) {
    const d = h.devices[id],
      refs = records(h, d);
    const message =
      refs.map(({ state }) => status(state, t)).join(" · ") ||
      t("无固件实体", "No firmware entity");
    if (
      refs.some(
        (x) => x.state?.state === "on" && !x.state.attributes.in_progress,
      )
    )
      count++;
    items.push([id, deviceLabel(h, d), firmware(h, d), message]);
  }
  const summary = t(
    "固件中心 · " + count + " 台有更新",
    "Firmware · " + count + " with updates",
  );
  const signature = JSON.stringify([summary, items]);
  if (box.signature === signature) return;
  box.signature = signature;
  box.replaceChildren(el("summary", "", summary));
  for (const [id, name, current, message] of items) {
    const btn = button(
      "",
      () => {
        const card = list.cards.get(id);
        if (!card?.canManage()) return;
        if (card.hasAttribute("data-filtered"))
          list.shadowRoot.querySelector("#reset").click();
        card.$("#manage").click();
        card.manager?.page("firmware");
      },
      "firmware-device",
    );
    btn.append(
      el("strong", "", name),
      el("span", "", current + " · " + message),
    );
    box.append(btn);
  }
}
function draw(m, run, box) {
  const { h, t, device: d } = m,
    refs = records(h, d);
  const nodes = [
    facts([
      [t("接入", "Connection"), transport(d) === "zha" ? "ZHA" : "Matter"],
      [t("设备固件", "Device firmware"), firmware(h, d)],
    ]),
  ];
  if (!refs.length)
    nodes.push(
      muted(
        t(
          "未找到已启用的固件更新实体，无法判断是否有新版。",
          "No enabled firmware update entity. Update availability unknown.",
        ),
      ),
    );
  for (const { id, state } of refs) {
    const a = state?.attributes || {};
    const info = el(
      "div",
      "stack",
      title(status(state, t)),
      muted(id),
      facts([
        [
          t("已安装", "Installed"),
          known(a.installed_version) ? a.installed_version : "—",
        ],
        [
          t("最新报告版本", "Latest reported"),
          known(a.latest_version) ? a.latest_version : "—",
        ],
        [
          t("安装能力", "Install support"),
          a.supported_features & 1
            ? t("由 HA 提供", "Provided by HA")
            : t("未报告", "Not reported"),
        ],
        [t("跳过的版本", "Skipped"), a.skipped_version],
      ]),
    );
    if (a.in_progress) {
      const bar = el("progress");
      bar.max = 100;
      bar.setAttribute("aria-label", t("升级进度", "Progress"));
      if (
        Number.isFinite(a.update_percentage) &&
        a.update_percentage >= 0 &&
        a.update_percentage <= 100
      )
        bar.value = a.update_percentage;
      info.append(bar);
    }
    if (a.release_summary) info.append(muted(String(a.release_summary)));
    if (a.supported_features & 16 && ["on", "off"].includes(state.state)) {
      const notes = el("p", "banner");
      notes.hidden = true;
      const fetch = button(
        t("读取更新日志", "Read release notes"),
        async () => {
          fetch.disabled = true;
          try {
            m.assert(run);
            if (!records(m.h, m.device).some((r) => r.id === id)) throw Error();
            const response = await h.callWS({
              type: "update/release_notes",
              entity_id: id,
              language: h.language || "en",
            });
            m.assert(run);
            if (!fetch.isConnected) return;
            const messages = (response.messages || [])
              .filter((x) => typeof x?.message === "string")
              .map((x) => x.message);
            notes.textContent = [
              ...messages,
              response.release_notes || t("无更新日志。", "No release notes."),
            ]
              .join("\n\n")
              .slice(0, 12000);
            notes.hidden = false;
          } catch {
            if (fetch.isConnected) {
              notes.hidden = false;
              notes.textContent = t(
                "更新日志不可用。",
                "Release notes unavailable.",
              );
            }
          } finally {
            fetch.disabled = false;
          }
        },
        "ghost",
        "read-notes-" + id.slice(7),
      );
      info.append(fetch, notes);
    }
    nodes.push(info);
  }
  box.replaceChildren(...nodes);
}
/** Project live progress; query past installed versions once per opening or refresh. */
export async function firmwarePage(m, run) {
  const { h, t, device: d, content } = m,
    box = el("div", "stack"),
    log = el("div", "stack");
  const refs = records(h, d);
  content.replaceChildren(
    el(
      "div",
      "row",
      title(t("固件中心 · 只读", "Firmware · Read only")),
      button(t("刷新", "Refresh"), () => m.page("firmware"), "ghost", "reload"),
    ),
    box,
    muted(
      t(
        "版本和进度来自 HA。安装能力不代表任意固件都兼容，本页不会下载或安装固件。",
        "Version and progress come from HA. Install support does not certify a specific image. No firmware downloads or installs here.",
      ),
    ),
    log,
  );
  draw(m, run, box);
  let previous = refs.map((x) => x.state);
  run.refresh = () => {
    const now = records(m.h, m.device).map((x) => x.state);
    if (
      now.length !== previous.length ||
      now.some((s, i) => s !== previous[i])
    ) {
      draw(m, run, box);
      previous = now;
    }
  };
  if (!refs.length) return;
  log.append(title(t("近 30 天版本变化", "Version changes · 30 days")));
  try {
    const data = await history(
      h,
      d,
      refs.map((x) => x.id),
      30,
      true,
    );
    m.assert(run);
    let changes = 0;
    for (const { id } of refs) {
      let prior;
      for (const event of data[id] || []) {
        const v = event.attrs.installed_version;
        if (!known(v)) continue;
        if (prior && prior !== v) {
          changes++;
          log.append(
            el(
              "div",
              "event",
              el("div", "", id, muted(prior + " → " + v)),
              el("time", "", stamp(event.time, t)),
            ),
          );
        }
        prior = v;
      }
    }
    if (!changes)
      log.append(
        muted(
          t("历史记录中未发现版本变化。", "No recorded version transitions."),
        ),
      );
  } catch {
    if (m.run === run)
      log.append(muted(t("历史记录不可用。", "History unavailable.")));
  }
}
