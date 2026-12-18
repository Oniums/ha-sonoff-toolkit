import { awaitResponse } from "./zigbee.js";
import { automationTarget } from "./controls.js";
import { candidates, deviceLabel, model, unchanged } from "./identity.js";
// Each populated slot becomes one device trigger and one matching choose branch.
// Leave press-v1 unchanged so existing single-action automations still work.
const gestures = [
  ["short", "单击", "Single"],
  ["double", "双击", "Double"],
  ["triple", "三击", "Triple"],
  ["long", "长按", "Hold"],
];

export function buttonInputs(deviceId, assignments) {
  const presses = [],
    choose = [];
  for (const { type, subtype, target, action } of assignments) {
    const id = subtype + "_" + type;
    presses.push({
      trigger: "device",
      domain: "zha",
      device_id: deviceId,
      type,
      subtype,
      id,
    });
    choose.push({
      conditions: [{ condition: "trigger", id: [id] }],
      sequence: [
        {
          action: target.split(".")[0] + "." + action,
          target: { entity_id: target },
        },
      ],
    });
  }
  return { presses, sequence: [{ choose }] };
}

async function available(h, id) {
  const triggers = await awaitResponse(
    h.callWS({
      type: "device_automation/trigger/list",
      device_id: id,
    }),
  );
  // Never round-trip a rule containing slots this editor cannot display.
  const four = model(h.devices[id]) === "SNZB-01M";
  return new Set(
    triggers
      .filter(
        (t) =>
          t.domain === "zha" &&
          t.device_id === id &&
          (four ? /^button_[1-4]$/.test(t.subtype) : t.subtype === "button") &&
          gestures.some(
            ([stem]) => t.type === "remote_button_" + stem + "_press",
          ),
      )
      .map((t) => t.subtype + "/" + t.type),
  );
}

// Only round-trip the exact structure emitted by buttonInputs. Extra conditions,
// templates, custom actions and foreign rules must stay in the native editor.
const stable = (v) =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  );
const slot = (t) => t.subtype + "/" + t.type;
const profile = /^sonoff_toolkit_[0-9a-f]{32}$/;
function decode(config, id, key, supported) {
  const bp = config.use_blueprint,
    input = bp?.input;
  if (
    !profile.test(key) ||
    (config.id && config.id !== key) ||
    bp?.path !== "sonoff_toolkit/press-v1.yaml" ||
    Object.keys(config).some(
      (k) => !["id", "alias", "description", "use_blueprint"].includes(k),
    ) ||
    !Array.isArray(input?.presses) ||
    !input.presses.length ||
    input.presses.length > 16
  )
    return;
  const rows = [];
  for (const [i, t] of input.presses.entries()) {
    const a = input.sequence?.[0]?.choose?.[i]?.sequence?.[0],
      target = a?.target?.entity_id,
      action = a?.action?.split?.(".")[1];
    if (
      !t ||
      !supported.has(slot(t)) ||
      rows.some((x) => slot(x) === slot(t)) ||
      typeof target !== "string" ||
      !/^(light|switch|fan|scene|script)\.[a-z0-9_]+$/.test(target) ||
      !["turn_on", "turn_off", "toggle"].includes(action) ||
      (/^(scene|script)\./.test(target) && action !== "turn_on")
    )
      return;
    rows.push({ type: t.type, subtype: t.subtype, action, target });
  }
  if (stable(bp) === stable({ path: bp.path, input: buttonInputs(id, rows) }))
    return rows;
}
async function existing(host, run, id, supported) {
  const { h } = host,
    all = [],
    matches = new Map(),
    unreadable = [];
  const result = await awaitResponse(
    h.callWS({
      type: "search/related",
      item_type: "device",
      item_id: id,
    }),
  );
  for (const entity of new Set(result.automation || [])) {
    if (!host.valid(run)) break;
    const key = h.states[entity]?.attributes?.id;
    if (!key) {
      unreadable.push(entity);
      continue;
    }
    let config;
    try {
      config = await awaitResponse(
        h.callApi("GET", "config/automation/config/" + encodeURIComponent(key)),
      );
    } catch (err) {
      if (profile.test(key)) throw err;
      unreadable.push(entity);
      continue;
    }
    const inputs = config?.use_blueprint?.input;
    const triggers = inputs?.presses ?? config?.triggers ?? config?.trigger;
    const rule = {
      key,
      name: config?.alias || entity,
      config,
      rows: config && decode(config, id, key, supported),
    };
    if (rule.rows) all.push(rule);
    if (!triggers) {
      unreadable.push(entity);
      continue;
    }
    for (const t of [triggers].flat()) {
      if (t?.device_id !== id || t.domain !== "zha") continue;
      const token = slot(t);
      if (!matches.has(token)) matches.set(token, []);
      matches.get(token).push(rule);
    }
  }
  return { all, matches, unreadable };
}
function watchPress(host, run, id, groups, activate, keys, lang) {
  const c = host.h.connection;
  if (!c?.subscribeEvents) return;
  let stop,
    timer,
    closed = false;
  run.close = () => {
    closed = true;
    clearTimeout(timer);
    stop?.();
  };
  const handle = ({ data }) => {
    if (
      closed ||
      !host.valid(run) ||
      data?.device_id !== id ||
      host.$("#params")?.disabled
    )
      return;
    const i = groups === 1 ? 0 : Number(data.endpoint_id) - 1;
    const stem = (
      groups === 1
        ? { toggle: "short", on: "double", off: "long" }
        : { single: "short", double: "double", triple: "triple", hold: "long" }
    )[data.command];
    if (typeof stem !== "string" || !keys[i] || !Number.isInteger(i)) return;
    const row = host.$("#pad-" + (i + 1) + "-" + stem);
    if (!row) return;
    clearTimeout(timer);
    host.shadowRoot
      .querySelectorAll(".pressed")
      .forEach((x) => x.classList.remove("pressed"));
    if (!host.shadowRoot.activeElement?.matches("select,input")) activate(i);
    row.classList.add("pressed");
    keys[i].classList.add("pressed");
    timer = setTimeout(() => {
      row.classList.remove("pressed");
      keys[i].classList.remove("pressed");
    }, 1600);
  };
  Promise.resolve(c.subscribeEvents(handle, "zha_event"))
    .then((f) => {
      if (closed) f();
      else stop = f;
    })
    .catch(() => {
      if (host.valid(run))
        host.$(".pad-count").textContent = lang(
          "未能订阅实时按键。",
          "Live button events unavailable.",
        );
    });
}
function add(parent, name, text, cls) {
  const element = document.createElement(name);
  if (text) element.textContent = text;
  if (cls) element.className = cls;
  parent.append(element);
  return element;
}

/** Build an administrator-only editor. The host owns run.close and rechecks identity before writes. */
export async function showButtons(
  host,
  run,
  form,
  product,
  targets,
  lang,
  redraw,
  preferred,
) {
  const before = host.h;
  const id = host.device.id;
  const supported = await available(host.h, id);
  if (!host.valid(run)) return;
  const prior = await existing(host, run, id, supported);
  if (!host.valid(run)) return;
  const groups = product === "SNZB-01M" ? 4 : 1;
  const current = prior.all.find((x) => x.key === preferred) || prior.all[0];
  if (prior.all.length > 1) {
    const label = add(
      form,
      "label",
      lang("选择要编辑的规则", "Choose a rule to edit"),
    );
    const picker = add(label, "select", "", "pad-rule");
    for (const x of prior.all) picker.add(new Option(x.name, x.key));
    picker.value = current.key;
    picker.onchange = () => {
      if (
        confirm(
          lang(
            "切换会放弃未保存的修改。",
            "Discard unsaved changes and switch rules?",
          ),
        )
      )
        redraw(picker.value);
      else picker.value = current.key;
    };
  }
  if (prior.unreadable.length)
    add(
      form,
      "small",
      lang(
        "部分关联规则无法核对，请检查 HA 中的重复触发。",
        "Some related rules could not be checked. Review them in HA.",
      ),
    );
  const sources = candidates(before, product).filter(
    (d) => d.id !== id && !host.left.has(d.id),
  );
  if (sources.length) {
    const select = add(form, "select", "", "pad-copy");
    select.setAttribute("aria-label", lang("复制按键设置", "Copy assignments"));
    select.add(
      new Option(
        lang("从另一台同型号设备复制…", "Copy from another device…"),
        "",
      ),
    );
    for (const src of sources)
      select.add(new Option(deviceLabel(before, src), src.id));
    const copy = add(
      form,
      "button",
      lang("仅填充空白项", "Fill blank rows"),
      "pad-fill",
    );
    copy.type = "button";
    copy.disabled = true;
    select.onchange = () => (copy.disabled = !select.value);
    copy.onclick = async () => {
      const from = select.value,
        src = before.devices[from];
      copy.disabled = select.disabled = true;
      try {
        const other = await existing(
          host,
          run,
          from,
          await available(before, from),
        );
        if (!host.valid(run) || form.disabled) return;
        if (host.h.devices[from] !== src || host.left.has(from))
          throw Error(
            lang(
              "原设备已变化，请重新选择。",
              "Source changed. Select it again.",
            ),
          );
        let n = 0;
        for (const row of rows) {
          const refs = other.matches.get(slot(row));
          const entry =
            refs?.length === 1 &&
            refs[0].rows?.find((x) => slot(row) === slot(x));
          if (
            !entry ||
            row.device.value ||
            !targets.some(([v]) => v === entry.target)
          )
            continue;
          row.device.value = entry.target;
          row.device.onchange();
          row.action.value = entry.action;
          n++;
        }
        form.dispatchEvent(new Event("change"));
        host.$("#feedback").textContent = lang(
          "已填入 " + n + " 项，请核对后保存。",
          "Copied " + n + " assignments. Review before saving.",
        );
      } catch (err) {
        if (host.valid(run)) host.error(err);
      } finally {
        select.disabled = copy.disabled = false;
      }
    };
  }
  const tabs = add(form, "div", "", "pad-tabs");
  tabs.hidden = groups === 1;
  const rows = [],
    pages = [],
    keys = [];
  const count = add(form, "small", "", "pad-count");
  count.setAttribute("aria-live", "polite");
  const selected = () =>
    rows
      .filter((r) => r.device.value)
      .map((r) => ({
        subtype: r.subtype,
        type: r.type,
        target: r.device.value,
        action: r.action.value,
        summary:
          r.label +
          " → " +
          r.device.selectedOptions[0].text +
          " · " +
          r.action.selectedOptions[0].text +
          " (" +
          r.device.value +
          ")",
      }));
  const activate = (index) => {
    pages.forEach((page, n) => {
      page.hidden = n !== index;
      keys[n].setAttribute("aria-pressed", String(n === index));
    });
  };
  const status = () => {
    const total = selected().length;
    keys.forEach((key, n) => {
      const list = rows.filter((r) => r.index === n);
      const saved = pages[n].querySelectorAll(
        ".pad-row:not(:has(select)) a",
      ).length;
      key.lastChild.textContent =
        saved +
        list.filter((r) => r.device.value).length +
        " / " +
        (saved + list.length);
    });
    if (current) {
      count.textContent = total
        ? lang(
            "已填 " + total + " 项，清空的手势将在保存后移除。",
            total + " assigned. Cleared gestures will be removed on save.",
          )
        : lang(
            "已清空全部手势，确认后将删除这条规则。",
            "All gestures cleared. Confirming will delete this rule.",
          );
      return;
    }
    count.textContent = !rows.length
      ? lang(
          "暂无可配置的手势，请检查下方各项。",
          "No free gestures. Check the rows below.",
        )
      : !targets.length
        ? lang(
            "没有可用目标，请先启用灯、开关、风扇、场景或脚本。",
            "Enable a light, switch, fan, scene or script first.",
          )
        : lang(
            "本次已填 " + total + " 项，留空跳过。",
            total + " assigned now. Blank rows are skipped.",
          );
  };
  for (let index = 0; index < groups; index++) {
    const subtype = groups === 1 ? "button" : "button_" + (index + 1);
    const title = lang("按键 ", "Button ") + (index + 1);
    const key = add(tabs, "button", title);
    key.type = "button";
    key.id = "pad-key-" + (index + 1);
    add(key, "small");
    key.onclick = () => activate(index);
    keys.push(key);
    const page = add(form, "div", "", "pad-page");
    pages.push(page);
    for (const [stem, zh, en] of gestures) {
      const type = "remote_button_" + stem + "_press";
      const token = subtype + "/" + type;
      const label = (groups === 1 ? "" : title + " · ") + lang(zh, en);
      const row = add(page, "div", "", "pad-row");
      row.id = "pad-" + (index + 1) + "-" + stem;
      add(row, "strong", lang(zh, en));
      const occupied = prior.matches.get(token) || [];
      const locked = occupied.filter((x) => x.key !== current?.key);
      const original = current?.rows.find((x) => slot(x) === token);
      if (locked.length) {
        const saved = locked[0];
        const link = host.editLink(
          saved.key,
          lang("已有设置 · 在 HA 编辑", "Assigned · Edit in HA"),
        );
        link.title = saved.name || "";
        row.append(link);
        if (!original) continue;
        add(
          row,
          "small",
          lang(
            "手势冲突，请检查其他自动化。",
            "Conflict with another automation.",
          ),
          "pad-conflict",
        );
      }
      if (!supported.has(token)) {
        add(row, "small", lang("ZHA 未提供", "Not offered by ZHA"));
        continue;
      }
      const device = add(row, "select", "", "pad-target");
      device.setAttribute("aria-label", label + lang(" · 目标", " · Target"));
      device.add(new Option(lang("未设置", "Unassigned"), ""));
      for (const [value, name] of targets) device.add(new Option(name, value));
      device.disabled = !targets.length;
      const action = add(row, "select", "", "pad-action");
      action.setAttribute("aria-label", label + lang(" · 动作", " · Action"));
      const test = add(row, "button", lang("测试", "Test"), "pad-test");
      test.type = "button";
      const clear = add(row, "button", lang("清空", "Clear row"), "pad-clear");
      clear.type = "button";
      clear.onclick = () => {
        device.value = "";
        device.dispatchEvent(new Event("change", { bubbles: true }));
      };
      test.onclick = async () => {
        const target = device.value,
          value = action.value;
        if (
          !host.valid(run) ||
          !value ||
          !targets.some(([v]) => v === target) ||
          !automationTarget(host.h, target, host.left, "press") ||
          !unchanged(before, host.h, target, host.left) ||
          host.left.has(id)
        )
          return;
        if (
          !confirm(
            lang("立即执行真实动作？", "Run this real action now?") +
              "\n" +
              target +
              " · " +
              value,
          )
        )
          return;
        if (
          !host.valid(run) ||
          test.disabled ||
          !automationTarget(host.h, target, host.left, "press") ||
          !unchanged(before, host.h, target, host.left)
        )
          return;
        test.disabled = true;
        try {
          await awaitResponse(
            host.h.callService(target.split(".")[0], value, {
              entity_id: target,
            }),
          );
          if (host.valid(run))
            host.$("#feedback").textContent = lang(
              "测试指令已提交，请检查目标。",
              "Test sent. Check the target.",
            );
        } catch (err) {
          if (host.valid(run)) host.error(err);
        } finally {
          test.disabled = !device.value;
        }
      };
      device.onchange = () => {
        const start = /^(scene|script)\./.test(device.value);
        const items = !device.value
          ? [[lang("动作", "Action"), ""]]
          : start
            ? [[lang("启动", "Run"), "turn_on"]]
            : [
                [lang("切换", "Toggle"), "toggle"],
                [lang("打开", "On"), "turn_on"],
                [lang("关闭", "Off"), "turn_off"],
              ];
        action.replaceChildren(
          ...items.map(([name, value]) => new Option(name, value)),
        );
        action.disabled = !device.value || start;
        clear.hidden = test.hidden = !device.value;
        test.disabled = !targets.some(([v]) => v === device.value);
        status();
      };
      rows.push({ index, subtype, type, device, action, label });
      if (original) {
        if (!targets.some(([v]) => v === original.target)) {
          const missing = new Option(
            lang("不可用 · ", "Unavailable · ") + original.target,
            original.target,
          );
          missing.disabled = true;
          device.add(missing);
        }
        device.value = original.target;
      }
      device.onchange();
      if (original) action.value = original.action;
    }
  }
  activate(rows[0]?.index || 0);
  status();
  watchPress(host, run, id, groups, activate, keys, lang);
  return {
    current,
    selected,
    removed: () =>
      rows
        .filter(
          (r) =>
            !r.device.value && current?.rows.some((x) => slot(x) === slot(r)),
        )
        .map((r) => r.label),
    async verify(picks) {
      const options = await available(host.h, id);
      if (!host.valid(run)) throw Error(lang("配置已关闭。", "Editor closed."));
      const assigned = await existing(host, run, id, options);
      if (
        current &&
        stable(assigned.all.find((x) => x.key === current.key)?.config) !==
          stable(current.config)
      )
        throw Error(
          lang("原规则已变化，请重新打开。", "Rule changed. Reopen Buttons."),
        );
      for (const p of picks) {
        const token = slot(p);
        if (
          !options.has(token) ||
          !targets.some(([v]) => v === p.target) ||
          assigned.matches.get(token)?.some((x) => x.key !== current?.key)
        )
          throw Error(
            lang(
              "手势冲突或目标不可用，请重新检查。",
              "Gesture conflict or unavailable target. Review assignments.",
            ),
          );
      }
    },
  };
}
