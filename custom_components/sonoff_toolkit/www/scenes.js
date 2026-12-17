import { model, transport, uniqueId } from "./identity.js";
const recipes = {
  light: [
    "感应照明",
    "Sensor light",
    "检测到有人或门窗打开时开灯，持续无人或关门后延时关灯。只管理本次自动开启的灯。",
    "Turn on a light on motion or opening. Turn it off after a continuous clear period.",
  ],
  open: [
    "门窗未关提醒",
    "Left open",
    "持续打开超过设定时间时，在 HA 通知中心提醒。",
    "Notify in Home Assistant if the contact stays open.",
  ],
  alarm: [
    "声光提醒",
    "Siren alert",
    "触发时启动 09P，音量与时长沿用报警器设置。可选布防助手。",
    "Start the siren with its current volume and duration. Optionally require an arming helper.",
  ],
  battery: [
    "低电量提醒",
    "Low battery",
    "电量降至阈值以下时，在 HA 通知中心提醒。",
    "Notify in Home Assistant when the battery falls below the threshold.",
  ],
  press: [
    "按键场景",
    "Button actions",
    "选择实际按键和动作。每种手势可以单独保存一条规则。",
    "Choose a button and gesture. Save a separate rule for each gesture.",
  ],
};
const descriptions = {
  remote_button_short_press: ["单击", "Single press"],
  remote_button_double_press: ["双击", "Double press"],
  remote_button_triple_press: ["三击", "Triple press"],
  remote_button_long_press: ["长按", "Long press"],
};
const contact = ["opening", "door", "window", "garage_door"];
const motion = ["motion", "occupancy"];
const isButton = (d) => ["SNZB-01P", "SNZB-01M"].includes(model(d));

// Use versioned names so updates never silently replace a blueprint behind existing rules.
async function install(h, key, input, check) {
  const file = key + "-v1.yaml",
    path = "sonoff_toolkit/" + file;
  const source_url =
    "https://github.com/Oniums/ha-sonoff-toolkit/blob/main/custom_components/sonoff_toolkit/www/blueprints/" +
    file;
  const domain = "automation";
  const list = await h.callWS({ type: "blueprint/list", domain });
  if (Object.hasOwn(list, path)) {
    if (list[path]?.metadata?.source_url !== source_url)
      throw Error(`Blueprint name conflict · ${path}`);
  } else {
    const response = await fetch(
      new URL("./blueprints/" + file, import.meta.url),
    );
    if (!response.ok) throw Error(`Blueprint HTTP ${response.status}`);
    const yaml = await response.text();
    if (!yaml.startsWith("blueprint:")) throw Error("Invalid blueprint");
    check();
    await h.callWS({
      type: "blueprint/save",
      domain,
      path,
      yaml,
      source_url,
      allow_override: false,
    });
  }
  check();
  await h.callWS({ type: "blueprint/substitute", domain, path, input });
  return { path, input };
}
function addField(container, title, key, control) {
  const label = document.createElement("label");
  control.id = `bp-${key}`;
  label.append(title, control);
  container.append(label);
  return control;
}
async function showScenes(host, { freshId, label }) {
  const { h, device: d, left } = host;
  const product = model(d),
    isAlarm = product === "SNZB-09P";
  const lang = (a, b) => host.t(a, b);
  const own = (e) =>
    h.entities[e.entity_id]?.device_id === d.id &&
    h.entities[e.entity_id].platform === transport(d);
  const entityList = Object.values(h.states).filter((e) => {
    if (!e?.entity_id) return false;
    const ref = h.entities[e.entity_id];
    return (
      !ref?.disabled_by &&
      !left.has(ref?.device_id) &&
      !h.devices[ref?.device_id]?.disabled_by
    );
  });
  const battery = entityList.filter(
    (e) =>
      own(e) &&
      e.entity_id.startsWith("sensor.") &&
      e.attributes.device_class === "battery" &&
      (!e.attributes.unit_of_measurement ||
        e.attributes.unit_of_measurement === "%"),
  );
  const sensors = entityList.filter(
    (e) =>
      e.entity_id.startsWith("binary_sensor.") &&
      [...contact, ...motion].includes(e.attributes.device_class),
  );
  const menu = isButton(d)
    ? ["press"]
    : isAlarm
      ? ["alarm"]
      : /-04P/.test(product)
        ? ["open", "light", "alarm"]
        : ["light", "alarm"];
  if (battery.length) menu.push("battery");
  host.box.innerHTML = `<fieldset id="recipe"></fieldset><small id="description"></small><fieldset id="params"></fieldset><aside id="review"></aside><p id="feedback" aria-live="polite"></p>`;
  const select = addField(
    host.$("#recipe"),
    lang("推荐场景", "Recommended scene"),
    "recipe",
    document.createElement("select"),
  );
  for (const key of menu) select.add(new Option(lang(...recipes[key]), key));
  const form = host.$("#params"),
    info = host.$("#feedback");
  const render = async () => {
    const run = (host.run = {});
    const key = select.value;
    form.replaceChildren();
    host.$("#review").replaceChildren();
    info.textContent = "";
    info.removeAttribute("role");
    host.$("#description").textContent = lang(...recipes[key].slice(2));
    const fields = {},
      used = new Set();
    const choose = (
      id,
      title,
      options,
      { optional = false, chooseOnly = false } = {},
    ) => {
      const el = (fields[id] = addField(
        form,
        title,
        id,
        document.createElement("select"),
      ));
      el.required = !optional;
      const prompt = new Option(
        optional
          ? lang("不限制", "No restriction")
          : options.length
            ? lang("请选择", "Choose")
            : lang("无可用实体或触发器", "No available entity or trigger"),
        "",
      );
      prompt.disabled = !optional;
      el.add(prompt);
      for (const [value, text] of options) el.add(new Option(text, value));
      el.value =
        !optional && !chooseOnly && options.length === 1 ? options[0][0] : "";
      el.disabled = !options.length;
      return el;
    };
    const entity = (id, title, options, config) => {
      used.add(id);
      return choose(
        id,
        title,
        options.map((e) => [e.entity_id, label(h, e)]),
        config,
      );
    };
    const number = (id, title, value, max) => {
      const el = (fields[id] = addField(
        form,
        title,
        id,
        document.createElement("input"),
      ));
      Object.assign(el, {
        type: "number",
        min: "1",
        max: String(max),
        step: "1",
        required: true,
        value: String(value),
      });
      return el;
    };
    let gestures = [];
    if (key === "press") {
      info.textContent = lang("正在读取按键动作…", "Loading button triggers…");
      try {
        const entries = await h.callWS({
          type: "device_automation/trigger/list",
          device_id: d.id,
        });
        if (!host.valid(run)) return;
        gestures = (entries || []).filter(
          (x) =>
            x.device_id === d.id &&
            x.domain === "zha" &&
            Object.hasOwn(descriptions, x.type) &&
            (product === "SNZB-01P"
              ? x.subtype === "button"
              : /^button_[1-4]$/.test(x.subtype)),
        );
        info.textContent = "";
      } catch (err) {
        if (host.run === run) host.error(err);
        return;
      }
      choose(
        "gesture",
        lang("按键与手势", "Button and gesture"),
        gestures.map((g, i) => [
          String(i),
          [
            g.subtype === "button"
              ? ""
              : `${lang("按键", "Button")} ${g.subtype.at(-1)}`,
            lang(...descriptions[g.type]),
          ]
            .filter(Boolean)
            .join(" · "),
        ]),
      );
      const target = entity(
        "target",
        lang("执行实体", "Control"),
        entityList.filter(
          (e) =>
            /^(light|switch|fan|scene|script)\./.test(e.entity_id) &&
            !h.entities[e.entity_id]?.entity_category &&
            !own(e) &&
            !/^zone_\d+_enable$|^alarm_/.test(
              h.entities[e.entity_id]?.translation_key,
            ),
        ),
        { chooseOnly: true },
      );
      const action = choose("action", lang("执行动作", "Action"), []);
      target.onchange = () => {
        const start = /^(script|scene)\./.test(target.value);
        action.replaceChildren(new Option(lang("打开", "Turn on"), "turn_on"));
        if (!start)
          action.prepend(
            new Option(lang("切换", "Toggle"), "toggle"),
            new Option(lang("关闭", "Turn off"), "turn_off"),
          );
        action.disabled = !target.value;
        action.selectedIndex = 0;
      };
      target.onchange();
    } else if (key === "battery") {
      entity("battery", lang("电量", "Battery"), battery);
      number("threshold", lang("低于此电量（%）", "Below (%)"), 20, 100);
    } else {
      const sources = sensors
        .filter((e) => (isAlarm ? !own(e) : own(e)))
        .filter(
          (e) => key !== "open" || contact.includes(e.attributes.device_class),
        );
      entity("source", lang("触发传感器", "Trigger sensor"), sources);
      if (key === "open")
        number("seconds", lang("持续打开（秒）", "Open for (s)"), 300, 86400);
      if (key === "light") {
        entity(
          "lamp",
          lang("控制灯具", "Light"),
          entityList.filter((e) => e.entity_id.startsWith("light.")),
        );
        number("seconds", lang("关灯延时（秒）", "Off delay (s)"), 30, 3600);
        const availableLux = entityList.filter(
          (e) =>
            e.entity_id.startsWith("sensor.") &&
            e.attributes.device_class === "illuminance" &&
            (!e.attributes.unit_of_measurement ||
              e.attributes.unit_of_measurement === "lx"),
        );
        if (availableLux.length) {
          const lux = entity(
            "lux",
            lang("照度传感器（可选）", "Illuminance (optional)"),
            availableLux,
            { optional: true },
          );
          const threshold = number(
            "threshold",
            lang("低于此照度开灯（lx）", "Turn on below (lx)"),
            50,
            10000,
          );
          lux.onchange = () => {
            threshold.parentElement.hidden = threshold.disabled = !lux.value;
            refresh();
          };
          threshold.parentElement.hidden = threshold.disabled = true;
        }
      }
      if (key === "alarm") {
        const sirens = entityList.filter((e) => {
          const ref = h.entities[e.entity_id];
          return (
            e.entity_id.startsWith("switch.") &&
            ref?.translation_key === "alarm_active" &&
            model(h.devices[ref.device_id]) === "SNZB-09P" &&
            (!isAlarm || own(e))
          );
        });
        entity("siren", lang("09P 报警开关", "09P siren switch"), sirens);
        const guards = entityList.filter((e) =>
          e.entity_id.startsWith("input_boolean."),
        );
        if (guards.length)
          entity(
            "armed",
            lang("布防助手（可选）", "Arming helper (optional)"),
            guards,
            { optional: true },
          );
      }
    }
    const alias = addField(
      form,
      lang("自动化名称", "Automation name"),
      "name",
      document.createElement("input"),
    );
    const baseName = `${uniqueId(h, d)} ${lang(...recipes[key])}`;
    alias.value = baseName;
    alias.maxLength = 160;
    if (key === "press") {
      let edited = false;
      alias.oninput = () => {
        edited = true;
      };
      const updateName = () => {
        if (!edited)
          alias.value = fields.gesture.value
            ? `${baseName} · ${fields.gesture.selectedOptions[0].text}`
            : baseName;
      };
      fields.gesture.onchange = updateName;
      updateName();
    }
    const create = document.createElement("button");
    create.id = "bp-create";
    create.className = "primary";
    create.textContent = lang("预览场景", "Review scene");
    form.append(create);
    function refresh() {
      create.disabled =
        !alias.value.trim() ||
        Object.values(fields).some(
          (el) => (el.required && !el.value) || !el.checkValidity(),
        );
    }
    form.oninput = form.onchange = refresh;
    refresh();
    if (
      Object.entries(fields).some(
        ([id, e]) =>
          id !== "action" &&
          e instanceof HTMLSelectElement &&
          e.disabled &&
          e.required,
      )
    )
      info.textContent =
        key === "press" && !gestures.length
          ? lang(
              "ZHA 未提供按键触发器，请检查设备适配。",
              "ZHA reported no button triggers.",
            )
          : lang(
              "缺少匹配的实体，请先检查设备和已启用的实体。",
              "Check the required devices and enabled entities.",
            );
    create.onclick = () => {
      if (!host.valid(run) || create.disabled) return;
      const input = {},
        summary = [],
        selected = [];
      for (const [id, el] of Object.entries(fields)) {
        if (el.disabled || !el.value) continue;
        input[id] = el.type === "number" ? el.valueAsNumber : el.value;
        const text = el.selectedOptions?.[0]?.text || el.value;
        summary.push(
          `${el.parentNode.firstChild.textContent} · ${text}${used.has(id) ? ` (${el.value})` : ""}`,
        );
        if (used.has(id)) selected.push(el.value);
      }
      if (key === "press") {
        const g = gestures[Number(input.gesture)];
        input.presses = [
          {
            trigger: "device",
            domain: "zha",
            device_id: d.id,
            type: g.type,
            subtype: g.subtype,
          },
        ];
        input.sequence = [
          {
            action: `${input.target.split(".")[0]}.${input.action}`,
            target: { entity_id: input.target },
          },
        ];
        delete input.gesture;
        delete input.action;
        delete input.target;
      }
      const warning =
        key === "alarm"
          ? lang(
              "触发时会启动报警器。",
              "This will sound the alarm when triggered.",
            )
          : "";
      const name = alias.value.trim();
      const check = () => {
        if (!host.valid(run) || host.device?.id !== d.id || host.left.has(d.id))
          throw Error(
            lang("设备或连接已变化。", "Device or connection changed."),
          );
        for (const id of selected) {
          const before = h.entities[id],
            now = host.h.entities[id];
          if (
            !host.h.states[id] ||
            before?.device_id !== now?.device_id ||
            before?.id !== now?.id ||
            now?.disabled_by ||
            host.h.devices[now?.device_id]?.disabled_by ||
            host.left.has(now?.device_id) ||
            (now?.device_id && !host.h.devices[now.device_id])
          )
            throw Error(
              lang(
                "实体已变化，请重新选择。",
                "Entity changed. Reopen the scene.",
              ),
            );
        }
      };
      select.disabled = true;
      host.review(
        [
          name,
          ...summary,
          warning,
          lang("首次保存会同时导入蓝图。", "First use imports the blueprint."),
        ]
          .filter(Boolean)
          .join("\n"),
        lang("保存并启用", "Save and enable"),
        async () => {
          check();
          const use_blueprint = await install(h, key, input, check);
          check();
          const id = freshId();
          await h.callApi("POST", `config/automation/config/${id}`, {
            alias: name,
            use_blueprint,
          });
          if (host.run !== run) return;
          form.hidden = true;
          host.$("#recipe").hidden = true;
          host.$("#review").replaceChildren(host.editLink(id, name));
          info.textContent = lang(
            "已保存。可在 HA 的蓝图页面重复使用此模板。",
            "Saved. Reuse this template in Home Assistant’s Blueprints.",
          );
        },
      );
      const back = host.$("#back"),
        cancel = back.onclick;
      back.onclick = () => {
        select.disabled = false;
        cancel();
      };
    };
  };
  select.onchange = render;
  await render();
}

export { showScenes, isButton };
