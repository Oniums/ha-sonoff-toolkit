import { cloneDeviceIcon, showDeviceImage } from "./device-image.js";
import { reviewRemoval } from "./removal.js";
import { awaitResponse } from "./zigbee.js";
import { localize } from "./locale.js";
import { firmwarePage } from "./firmware.js";
import { backup } from "./backup.js";
import { health } from "./health.js";
import {
  cardKey,
  catalogId,
  identity,
  physicalId,
  uniqueId,
  ieee,
  transport,
  model,
} from "./identity.js";
import { el, button, field, title, muted, css } from "./management-ui.js";
import { overview, activity, network } from "./device-info.js";
import { clusters } from "./cluster-tools.js";
const address = (d) => ieee(d)?.toLowerCase();
const entry = (d) =>
  d?.config_entry_id ||
  (d?.config_entries?.length === 1 ? d.config_entries[0] : null);

class Manager extends HTMLElement {
  get h() {
    return this.owner._hass;
  }
  get device() {
    return this.h.devices?.[this.idAtOpen];
  }
  open(owner) {
    this.owner = owner;
    const { h } = this;
    this.idAtOpen = owner.deviceId;
    const d = this.device;
    this.ieee = address(d);
    this.protocol = transport(d);
    this.physical = physicalId(d);
    this.product = model(d);
    this.configEntry = entry(d);
    this.session = h.connection;
    this.admin = h.user.id;
    this.tag = uniqueId(h, d);
    this.t = (a, b) => localize(h, a, b);
    const { t } = this;
    const caption = t("设备管理", "Manage device");
    const close = button("×", () => this.close(), "", "close");
    close.setAttribute("aria-label", t("关闭", "Close"));
    const art = cloneDeviceIcon(owner.$("header"));
    const header = el(
      "header",
      "",
      art || "",
      el(
        "div",
        "intro",
        el(
          "h2",
          "",
          d.name_by_user ||
            model(d) ||
            d.name ||
            t("未知设备", "Unknown device"),
          ` · ${caption}`,
        ),
        el(
          "small",
          "",
          d.name_by_user && model(d) ? `${model(d)} · ` : "",
          identity(h, d),
        ),
      ),
      close,
    );
    showDeviceImage(header, catalogId(d), d, h);
    this.nav = el("nav");
    this.tabs = {
      overview: [t("概览", "Overview"), overview],
      activity: [t("活动", "Activity"), activity],
    };
    if (this.ieee)
      Object.assign(this.tabs, {
        network: [t("网络", "Network"), network],
        health: [t("健康", "Health"), health],
        clusters: [t("集群", "Clusters"), clusters],
      });
    this.tabs.firmware = [t("固件", "Firmware"), firmwarePage];
    if (cardKey(d) === catalogId(d))
      this.tabs.backup = [t("备份", "Backup"), backup];
    if (transport(d) !== "mqtt")
      this.tabs.maintenance = [t("维护", "Maintain"), maintenance];
    for (const [key, [label]] of Object.entries(this.tabs)) {
      this.nav.append(button(label, () => this.page(key), "", "tab-" + key));
    }
    this.notice = el("p");
    this.notice.id = "notice";
    this.notice.setAttribute("aria-live", "polite");
    this.content = el("section");
    this.main = el("main", "", this.content, this.notice);
    this.confirm = el("aside");
    this.confirm.hidden = true;
    this.dialog = el("dialog", "", header, this.nav, this.main, this.confirm);
    this.dialog.setAttribute("aria-label", caption);
    this.dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      if (!this.confirm.hidden && !this.busy) this.back();
      else this.close();
    });
    this.attachShadow({ mode: "open" }).append(
      el("style", "", css),
      this.dialog,
    );
    this.dialog.showModal();
    this.page("overview");
  }
  valid() {
    const d = this.device;
    return (
      this.isConnected &&
      this.dialog?.open &&
      this.owner.canManage() &&
      this.h.connection === this.session &&
      this.h.user.id === this.admin &&
      this.idAtOpen === this.owner.deviceId &&
      transport(d) === this.protocol &&
      physicalId(d) === this.physical &&
      model(d) === this.product &&
      entry(d) === this.configEntry &&
      this.tag === uniqueId(this.h, d)
    );
  }
  sync() {
    if (!this.isConnected) return;
    if (!this.valid()) {
      this.close();
      return;
    }
    this.run?.refresh?.();
  }
  disconnectedCallback() {
    this.run = null;
    this.dialog?.close();
    if (this.owner?.manager === this) this.owner.manager = null;
  }
  close() {
    this.dialog?.close();
    this.remove();
  }
  assert(run) {
    if (run !== this.run || !this.valid())
      throw Error(
        this.t(
          "设备或连接已变更，请重新打开。",
          "Device or connection changed. Reopen the panel.",
        ),
      );
  }
  tell(message, error = false) {
    this.notice.setAttribute("role", error ? "alert" : "status");
    this.notice.textContent = message;
    if (message) this.notice.scrollIntoView({ block: "nearest" });
  }
  fail(run, e) {
    if (this.run !== run || !this.valid()) return;
    if (e?.name === "TimeoutError") {
      this.tell(
        this.t(
          "请求超时，结果未确认，请先核对设备状态。",
          "Request timed out. Check the device before trying again.",
        ),
        true,
      );
      return;
    }
    this.tell(
      this.t("操作未完成。", "Request failed. ") +
        (e?.message || e?.body?.message || String(e)),
      true,
    );
  }
  async info(run) {
    this.assert(run);
    const data = await awaitResponse(
      this.h.callWS({ type: "zha/device", ieee: this.ieee }),
    );
    this.assert(run);
    if (
      data?.device_reg_id !== this.idAtOpen ||
      data?.ieee?.toLowerCase() !== this.ieee ||
      data.active_coordinator ||
      data.nwk === 0
    ) {
      throw Error(
        this.t(
          "无法核对 ZHA 设备身份，已停止操作。",
          "ZHA device identity mismatch. Action cancelled.",
        ),
      );
    }
    return data;
  }
  async page(key) {
    if (!this.valid() || this.busy || !this.confirm.hidden) return;
    const run = (this.run = {});
    this.key = key;
    for (const b of this.nav.children)
      b.setAttribute("aria-pressed", String(b.id === "tab-" + key));
    this.content.replaceChildren(muted(this.t("正在加载…", "Loading…")));
    this.tell("");
    this.main.scrollTop = 0;
    try {
      await this.tabs[key][1](this, run);
    } catch (e) {
      if (this.run !== run) return;
      this.content.replaceChildren(
        button(this.t("重试", "Retry"), () => this.page(key)),
      );
      this.fail(run, e);
    }
  }
  back() {
    this.confirm.hidden = true;
    this.main.hidden = this.nav.hidden = false;
    this.confirm.replaceChildren();
    this.returnFocus?.focus();
  }
  // Optional read-only checks run after confirmation, before the final
  // device lookup. A failure discards this confirmation without sending.
  review(
    run,
    label,
    description,
    send,
    remove = false,
    allowOffline = false,
    preflight,
  ) {
    this.assert(run);
    if (!this.confirm.hidden || this.busy) return;
    const { t } = this;
    this.returnFocus = this.shadowRoot.activeElement;
    this.tell("");
    this.main.hidden = this.nav.hidden = true;
    this.confirm.hidden = false;
    const cancel = button(
      t("取消", "Cancel"),
      () => this.back(),
      "",
      "cancel-action",
    );
    const accept = button(
      t("确认", "Confirm") + " · " + label,
      null,
      remove ? "remove" : "primary",
      "confirm-action",
    );
    this.confirm.replaceChildren(
      title(label),
      el(
        "p",
        "banner",
        `${model(this.device) || this.device.name || "Zigbee"} · ${identity(this.h, this.device)}\n${this.ieee || this.idAtOpen}`,
      ),
      el("p", remove ? "warning confirm-text" : "confirm-text", description),
    );
    const code = this.tag.replace(/^#/, "");
    const input = el("input");
    input.autocomplete = "off";
    input.spellcheck = false;
    const matches = () =>
      !remove || input.value.trim().toUpperCase() === code.toUpperCase();
    if (remove) {
      input.id = "verify-id";
      this.confirm.append(
        field(
          t(
            `输入设备标识 ${code} 以确认操作`,
            `Enter ${code} to confirm this action`,
          ),
          input,
        ),
      );
      input.oninput = () => {
        accept.disabled = !matches();
      };
      accept.disabled = true;
    }
    this.confirm.append(el("div", "actions", cancel, accept));
    cancel.focus();
    accept.onclick = async () => {
      if (
        this.busy ||
        !accept.isConnected ||
        accept.disabled ||
        !matches() ||
        this.run !== run ||
        !this.valid()
      )
        return;
      this.busy = true;
      cancel.disabled = accept.disabled = input.disabled = true;
      accept.textContent = t("处理中…", "Working…");
      try {
        if (preflight) {
          await preflight();
          this.assert(run);
        }
        // Check the registry-to-IEEE mapping again immediately before a radio operation.
        const data = this.ieee ? await this.info(run) : null;
        this.assert(run);
        if (!allowOffline && data?.available === false)
          throw Error(
            t("设备离线，请唤醒后重试。", "Device offline. Wake it and retry."),
          );
        const result = await send(data);
        if (!this.valid() || this.run !== run) return;
        this.back();
        this.tell(result);
      } catch (err) {
        if (this.run === run && this.valid()) {
          this.back();
          this.fail(run, err);
        }
      } finally {
        this.busy = false;
      }
    };
  }
}

async function download(m, run, btn) {
  const { t, configEntry, idAtOpen } = m;
  if (!configEntry) return;
  btn.disabled = true;
  try {
    m.assert(run);
    const response = await m.h.callApi(
      "GET",
      `diagnostics/config_entry/${encodeURIComponent(configEntry)}/device/${encodeURIComponent(idAtOpen)}`,
    );
    m.assert(run);
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(response, null, 2)], {
        type: "application/json",
      }),
    );
    const a = el("a");
    a.href = url;
    a.download = `${model(m.device) || "device"}-${m.tag.slice(1)}-diagnostics.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    m.tell(
      t(
        "已请求下载，请在分享前检查文件内容。",
        "Download requested. Review the file before sharing.",
      ),
    );
  } catch (e) {
    m.fail(run, e);
  } finally {
    btn.disabled = false;
  }
}
async function maintenance(m, run) {
  const { t, ieee, device } = m;
  const data = ieee ? await m.info(run) : null;
  const body = m.content;
  body.replaceChildren();
  function action(id, caption, note, fn, style = "") {
    const b = button(caption, () => fn(b), style, id);
    body.append(
      el("div", "action-row", el("div", "", title(caption), muted(note)), b),
    );
    return b;
  }
  if (ieee) {
    const reconfigure = t("重新配置", "Reconfigure");
    const note = t(
      "ZHA 将重新查询设备信息并配置上报。电池设备请先唤醒。",
      "ZHA will re-interview the device and set up reporting. Wake battery devices first.",
    );
    action("reconfigure", reconfigure, note, (b) =>
      m.review(run, reconfigure, note, async () => {
        // ZHA's configuration events have no target IEEE. Do not report another device's result.
        const stop = await m.h.connection.subscribeMessage(() => {}, {
          type: "zha/devices/reconfigure",
          ieee,
        });
        await stop();
        b.disabled = true;
        return t(
          "ZHA 已接收重新配置请求，请稍后核对设备上报。",
          "ZHA accepted the request. Check device reports later.",
        );
      }),
    );
    if (data.device_type?.toLowerCase() === "router") {
      const permit = t("通过此设备添加", "Permit join");
      const warning = t(
        "通过这台路由器允许新设备加入 60 秒。仅在准备配对时开启，关闭面板不会提前结束。",
        "Allow joining through this router for 60 seconds. Closing this panel does not stop the window.",
      );
      action("permit", permit, warning, (b) =>
        m.review(run, permit, warning, async (current) => {
          if (current.device_type?.toLowerCase() !== "router")
            throw Error(t("设备类型已变更。", "Device type changed."));
          await awaitResponse(
            m.h.callService("zha", "permit", { ieee, duration: 60 }),
          );
          b.disabled = true;
          return t(
            "已请求允许加入 60 秒。请让新设备进入配对模式。",
            "Requested a 60-second window. Put the new device into pairing mode.",
          );
        }),
      );
    }
  }
  const diagnostics = action(
    "diagnostics",
    t("下载诊断", "Diagnostics"),
    t(
      "由 HA 生成本设备的诊断文件。分享前请检查隐私信息。",
      "Download this device's diagnostics from HA. Check for private information before sharing.",
    ),
    (b) => download(m, run, b),
  );
  diagnostics.disabled = !m.configEntry;
  if (!ieee && device.via_device_id) return;
  const remove = t("删除设备", "Remove device");
  const note = t(
    "删除后需要重新配对。自动化会保留，重新配对后可能再次生效。请检查相关规则，包括模板中的引用。",
    "Pair again to restore access. Existing automations can run again after pairing. Review them, including template references.",
  );
  action(
    "delete",
    remove,
    note,
    (b) => reviewRemoval(m, run, b, remove, note),
    "red",
  );
}
if (!customElements.get("sonoff-toolkit-manager"))
  customElements.define("sonoff-toolkit-manager", Manager);
