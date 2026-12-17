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
  const triggers = await h.callWS({
    type: "device_automation/trigger/list",
    device_id: id,
  });
  return new Set(
    triggers
      .filter((t) => t.domain === "zha" && t.device_id === id)
      .map((t) => t.subtype + "/" + t.type),
  );
}

// Never edit another automation. Expose recognized assignments as HA edit links.
async function existing(host, run, id) {
  const found = new Map();
  if (
    !Object.entries(host.h.states).some(
      ([entity, state]) =>
        entity.startsWith("automation.") &&
        state.attributes.id?.startsWith?.("sonoff_toolkit_"),
    )
  )
    return found;
  const result = await host.h.callWS({
    type: "search/related",
    item_type: "device",
    item_id: id,
  });
  if (!host.valid(run)) return found;
  const ids = new Set(
    (result.automation || [])
      .map((key) => host.h.states[key]?.attributes.id)
      .filter((key) => /^sonoff_toolkit_[0-9a-f]{32}$/.test(key)),
  );
  for (const key of ids) {
    if (!host.valid(run)) break;
    const config = await host.h.callApi(
      "GET",
      "config/automation/config/" + key,
    );
    const bp = config?.use_blueprint;
    if (
      bp?.path !== "sonoff_toolkit/press-v1.yaml" ||
      !Array.isArray(bp.input?.presses)
    )
      continue;
    for (const t of bp.input.presses) {
      if (t.device_id === id && t.domain === "zha")
        found.set(t.subtype + "/" + t.type, { key, name: config.alias });
    }
  }
  return found;
}

function add(parent, name, text, cls) {
  const element = document.createElement(name);
  if (text) element.textContent = text;
  if (cls) element.className = cls;
  parent.append(element);
  return element;
}

export async function showButtons(host, run, form, product, targets, lang) {
  const id = host.device.id;
  const supported = await available(host.h, id);
  if (!host.valid(run)) return;
  const prior = await existing(host, run, id);
  if (!host.valid(run)) return;
  const groups = product === "SNZB-01M" ? 4 : 1;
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
      const saved = pages[n].querySelectorAll("a").length;
      key.lastChild.textContent =
        saved +
        list.filter((r) => r.device.value).length +
        " / " +
        (saved + list.length);
    });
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
      if (prior.has(token)) {
        const saved = prior.get(token);
        const link = host.editLink(
          saved.key,
          lang("已有设置 · 在 HA 编辑", "Assigned · Edit in HA"),
        );
        link.title = saved.name || "";
        row.append(link);
        continue;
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
        status();
      };
      rows.push({ index, subtype, type, device, action, label });
      device.onchange();
    }
  }
  activate(rows[0]?.index || 0);
  status();
  return {
    selected,
    async verify(picks) {
      const current = await available(host.h, id);
      if (!host.valid(run)) throw Error(lang("配置已关闭。", "Editor closed."));
      const assigned = await existing(host, run, id);
      for (const { subtype, type } of picks) {
        const token = subtype + "/" + type;
        if (!current.has(token) || assigned.has(token))
          throw Error(
            lang(
              "按键动作或已有设置已变化，请重新打开按键配置。",
              "Gestures or assignments changed. Reopen Buttons.",
            ),
          );
      }
    },
  };
}
