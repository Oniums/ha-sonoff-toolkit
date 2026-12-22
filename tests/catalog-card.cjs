const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { chromium } = require("playwright-core");
const loadCards = require("./load.cjs");
const tag = "sonoff-toolkit-entities-card";
async function setup(t) {
  const browser = await chromium.launch({
    channel: "chrome",
    executablePath: process.env.CHROME_BIN || undefined,
    chromiumSandbox: process.env.CHROME_SANDBOX === "1",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1320, height: 890 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await loadCards(page);
  await page.evaluate(async () => {
    document.body.style.cssText =
      "background:#f4f7fa;margin:0;font-family:system-ui";
    window.calls = [];
    window.more = [];
    window.addEventListener("hass-more-info", (e) =>
      more.push(e.detail.entityId),
    );
    window.h = {
      language: "zh-Hans",
      user: { is_admin: true, id: "test" },
      entities: {},
      devices: {},
      states: {},
      areas: {},
      connection: { connected: true },
      callService: async (...args) => calls.push(args),
      callWS: async (msg) => {
        calls.push(msg.type);
        return {};
      },
    };
    window.panel = document.createElement("sonoff-toolkit-panel");
    document.body.append(panel);
    window.refresh = (changes) => {
      window.h = { ...h, ...changes };
      panel.hass = h;
    };
    window.add = (model, platform, name, vendor = "SONOFF") => {
      const id = "d" + Object.keys(h.devices).length,
        addr = (Object.keys(h.devices).length + 1)
          .toString(16)
          .padStart(16, "0");
      h.devices[id] = {
        id,
        model,
        manufacturer: vendor,
        name_by_user: name,
        identifiers: [[platform, addr]],
      };
      if (platform === "mqtt")
        Object.assign(h.devices[id], {
          model_id: model,
          model: "Zigbee device",
          sw_version: "Zigbee2MQTT 2.6.0",
          identifiers: [["mqtt", "zigbee2mqtt_0x" + addr]],
        });
      return id;
    };
    window.entry = (
      id,
      entity_id,
      state,
      label,
      extra = {},
      attributes = {},
    ) => {
      h.entities[entity_id] = {
        entity_id,
        device_id: id,
        platform: h.devices[id].identifiers[0][0],
        ...extra,
      };
      h.states[entity_id] = {
        state,
        entity_id,
        attributes: { friendly_name: label, ...attributes },
      };
    };
  });
  page.setDefaultTimeout(7500);
  return page;
}
test("both READMEs and the device guide match the shipped card registry", () => {
  execFileSync(process.execPath, [
    path.join(__dirname, "../scripts/sync-device-tables.mjs"),
  ]);
});
test("catalog discovers the complete ZHA and Z2M matrix and decodes each local picture", async (t) => {
  const p = await setup(t);
  const result = await p.evaluate(async () => {
    const { catalog, aliases, dedicated, generic } = await import(
      "/catalog.js"
    );
    const { cardKey, model } = await import("/identity.js");
    const { products } = await import("/shared.js");
    const bad = [];
    for (const [name, canonical] of Object.entries(aliases)) {
      const d = {
        model: name,
        manufacturer: "SONOFF",
        identifiers: [["zha", "example"]],
      };
      if (model(d) !== canonical || !cardKey(d)) bad.push(name);
    }
    for (const [sku, item] of catalog) {
      for (const via of ["zha", "mqtt"]) {
        if (sku === "TH03-z" && via === "mqtt") continue;
        const id = add(sku, via, sku, sku === "SNZB-05" ? "eWeLink" : "SONOFF");
        const d = h.devices[id];
        if (
          model(d) !== sku ||
          cardKey(d) !== (via === "zha" && dedicated.has(sku) ? sku : generic)
        )
          bad.push([sku, via]);
      }
    }
    const manual = document.createElement(products.get(generic) + "-editor");
    manual.setConfig({});
    manual.hass = h;
    document.body.append(manual);
    const options = manual.select.options.length - 1;
    manual.remove();
    refresh({});
    return {
      bad,
      count: catalog.size,
      options,
      groups: new Set([...catalog.values()].map((x) => x.group)).size,
    };
  });
  assert.deepEqual(result, { bad: [], count: 79, options: 146, groups: 16 });
  assert.equal(await p.locator("ha-card").count(), 157);
  const misplaced = await p.locator("header.header").evaluateAll((headers) =>
    headers
      .filter((header) => {
        const id = header.querySelector(".identity").getBoundingClientRect();
        const pin = header.querySelector(".favorite").getBoundingClientRect();
        return !pin.width || pin.left < id.right - 1 || pin.top >= id.bottom;
      })
      .map((header) => header.querySelector(".kicker").textContent),
  );
  assert.deepEqual(misplaced, []);
  await p.waitForFunction(
    () =>
      [
        ...panel.shadowRoot
          .querySelector("sonoff-toolkit-devices")
          .cards.values(),
      ].filter((c) => c.$("header img")?.naturalWidth > 0).length === 156,
    null,
    { timeout: 20000 },
  );
  assert.deepEqual(await p.evaluate(() => calls), []);
});
test("only matching registry records are accepted, including legacy eWeLink names", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("DS01", "zha", "Door", "eWeLink");
    add("DS01", "zha", "Unrelated", "zbeacon");
    add("SNZB-03", "zha", "Unrelated", "_TZ3000_bb6xaihh");
    add("WB01", "zha", "Button", "eWeLink");
    add("SNZB-01_eWeLink", "mqtt", "Remote", "eWeLink");
    add("SNZB-02D", "mqtt", "Other", "other");
    add("SNZB-02D", "matter", "Other");
    for (const token of [
      "custom",
      "zigbee2mqtt_bridge",
      "zigbee2mqtt_group_3",
      "zigbee2mqtt_0x0001",
    ]) {
      h.devices[add("SNZB-02D", "mqtt", "Other")].identifiers = [
        ["mqtt", token],
      ];
    }
    h.devices[add("SNZB-02D", "mqtt", "Disabled")].disabled_by = "user";
    add("Unknown", "zha", "SNZB-02D");
    refresh({});
  });
  assert.deepEqual(await p.locator("ha-card h2").allTextContents(), [
    "Door",
    "Button",
    "Remote",
  ]);
  await p.locator("#search").fill("wb01");
  assert.deepEqual(await p.locator("ha-card:visible h2").allTextContents(), [
    "Button",
  ]);
  await p.locator("#reset").click();
  await p.locator("#category").selectOption("button");
  assert.equal(await p.locator("ha-card:visible").count(), 2);
});
test("HA entity controls stay attached to the selected device and transport", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    const id = add("ZBM5-2C-80/86", "mqtt", "客厅双键开关");
    entry(id, "switch.one", "off", "主灯");
    entry(id, "switch.two", "on", "玄关灯");
    entry(id, "switch.foreign", "on", "Wrong", { platform: "zha" });
    entry(id, "switch.disabled", "off", "Disabled", { disabled_by: "user" });
    entry(id, "switch.setting", "on", "指示灯", { entity_category: "config" });
    entry(id, "sensor.link", "92", "链路质量", {
      entity_category: "diagnostic",
    });
    const probe = add("SNZB-02D", "zha", "客厅温湿度");
    entry(
      probe,
      "sensor.temp",
      "23.5",
      "温度",
      {},
      { unit_of_measurement: "°C", device_class: "temperature" },
    );
    entry(
      probe,
      "sensor.rh",
      "56",
      "相对湿度",
      {},
      { unit_of_measurement: "%", device_class: "humidity" },
    );
    entry(
      probe,
      "sensor.cell",
      "88",
      "电池",
      {},
      { unit_of_measurement: "%", device_class: "battery" },
    );
    entry(add("TRVZB", "mqtt", "暖气阀"), "climate.room", "heat", "卧室");
    entry(add("ZBCurtain", "mqtt", "窗帘"), "cover.room", "open", "南窗");
    entry(add("SWV", "mqtt", "花园水阀"), "switch.valve", "off", "进水");
    entry(add("SNZB-09P", "mqtt", "声光报警器"), "switch.alarm", "off", "警报");
    refresh({});
  });
  const c = p.locator(tag).first(),
    toggles = p.locator(".toggle:visible");
  await c.locator("header img").waitFor();
  assert.equal(await toggles.count(), 2);
  assert.equal(await c.locator(".entity").count(), 4);
  assert.equal(await c.locator(".metric #firmware").innerText(), "—");
  assert.match(await c.locator(".identity").innerText(), /Zigbee2MQTT/);
  assert.equal(await c.locator("#binding").isVisible(), false);
  assert.equal(
    await p.locator(tag).nth(1).locator("#binding").isVisible(),
    true,
  );
  if (process.env.TOOLKIT_SCREENSHOTS)
    await p.screenshot({
      path: path.join(process.env.TOOLKIT_SCREENSHOTS, "entity-cards.png"),
      fullPage: true,
    });
  assert.deepEqual(await p.evaluate(() => calls), []);
  await c.locator("#manage").click();
  assert.match(await c.locator("dialog").innerText(), /Zigbee2MQTT/);
  assert.equal(
    await c
      .locator(
        "#tab-maintenance,#tab-clusters,#tab-backup,#tab-network,#tab-bindings",
      )
      .count(),
    0,
  );
  assert.doesNotMatch(await c.locator("dialog").textContent(), /Wrong/);
  await p.keyboard.press("Escape");
  await toggles.first().click();
  await toggles.last().click();
  assert.deepEqual(await p.evaluate(() => calls), [
    ["switch", "turn_on", { entity_id: "switch.one" }],
    ["switch", "turn_off", { entity_id: "switch.two" }],
  ]);
  for (const key of [
    "climate.room",
    "cover.room",
    "switch.valve",
    "switch.alarm",
  ])
    await p.locator('[data-entity="' + key + '"] .info').click();
  assert.deepEqual(await p.evaluate(() => more), [
    "climate.room",
    "cover.room",
    "switch.valve",
    "switch.alarm",
  ]);
  await p.evaluate(() =>
    refresh({
      callService: async () => {
        throw Error("no");
      },
    }),
  );
  await toggles.first().click();
  assert.match(await c.locator(".problem").innerText(), /操作失败/);
  await p.evaluate(() =>
    refresh({
      states: {
        ...h.states,
        "switch.one": { ...h.states["switch.one"], state: "unavailable" },
      },
    }),
  );
  assert.ok(await toggles.first().isDisabled());
  await p.evaluate(() => refresh({ connection: { connected: false } }));
  assert.equal(await p.locator(".toggle:visible:enabled").count(), 0);
  await p.evaluate(() => {
    const { d0, ...devices } = h.devices;
    refresh({ devices, connection: { connected: true }, language: "en" });
  });
  assert.equal(await p.locator(tag).count(), 5);
  assert.equal(await p.locator(".toggle:visible").count(), 0);
  await p.setViewportSize({ width: 320, height: 780 });
  assert.ok(
    await p
      .locator("ha-card")
      .evaluateAll((rows) =>
        rows.every((r) => r.scrollWidth <= r.clientWidth + 1),
      ),
  );
});

test("Z2M relays use only the selected endpoints for incoming rules and previews are inert", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    const a = add("ZBM5-2C-120", "mqtt", "Living"),
      b = add("ZBM5-2C-120", "mqtt", "Office");
    entry(a, "switch.left", "on", "Left");
    entry(a, "switch.right", "off", "Right");
    entry(a, "switch.hidden", "off", "Indicator", {
      entity_category: "config",
    });
    entry(b, "switch.other", "on", "Office");
    entry(
      add("SNZB-03P", "mqtt", "Front"),
      "binary_sensor.door",
      "off",
      "Front",
      {},
      { device_class: "motion" },
    );
    refresh({});
  });
  const card = p.locator(tag).first();
  await card.locator("#automation").click();
  assert.deepEqual(
    await card
      .locator("#actuator option")
      .evaluateAll((opts) => opts.map((o) => o.value).filter(Boolean)),
    ["switch.left", "switch.right"],
  );
  await p.evaluate(() => {
    panel.shadowRoot.querySelector("sonoff-toolkit-devices").preview = true;
  });
  assert.equal(await p.locator(".toggle:enabled,.info:enabled").count(), 0);
  assert.deepEqual(await p.evaluate(() => calls), ["search/related"]);
  await p.evaluate(() => {
    const list = panel.shadowRoot.querySelector("sonoff-toolkit-devices");
    list.preview = false;
    refresh({ user: { id: "guest", is_admin: false } });
  });
  assert.equal(
    await p
      .locator("#manage:visible,#automation:visible,#binding:visible")
      .count(),
    0,
  );
});

test("inching requires an eligible, live ZHA device and explicit confirmation", async (t) => {
  const p = await setup(t);
  await p.setViewportSize({ width: 360, height: 820 });
  await p.evaluate(() => {
    for (const [model, via] of [
      ["MINI-ZB2GS", "zha"],
      ["MINI-ZB2GS-L", "zha"],
      ["MINI-ZB2GS", "mqtt"],
      ["ZBMINIR2", "zha"],
    ]) {
      const id = add(model, via, model);
      entry(id, "switch." + id, "off", "Relay");
    }
    refresh({ services: { sonoff_toolkit: { set_inching: {} } } });
    window.calls = [];
    window.accept = false;
    window.confirm = (msg) => {
      window.promptText = msg;
      return accept;
    };
  });
  const block = p.locator("#inching:visible");
  assert.equal(await block.count(), 2);
  const dual = block.first();
  await dual.locator("summary").click();
  await dual.locator("[name=channel]").selectOption("2");
  await dual.locator("[name=mode]").selectOption("off");
  await dual.locator("[name=enabled]").check();
  const delay = dual.locator("[name=seconds]");
  const apply = dual.locator("button");
  await delay.fill("1.2");
  await apply.click();
  assert.equal(await p.evaluate(() => window.promptText), undefined);
  await delay.fill("1.5");
  await apply.click();
  assert.match(await p.evaluate(() => promptText), /通道 2.*\n1.5 s → 自动关/);
  assert.deepEqual(await p.evaluate(() => calls), []);
  await p.evaluate(() => (window.accept = true));
  await apply.click();
  assert.deepEqual(await p.evaluate(() => calls), [
    [
      "sonoff_toolkit",
      "set_inching",
      { device_id: "d0", channel: 2, enabled: true, mode: "off", seconds: 1.5 },
    ],
  ]);
  assert.equal(await delay.inputValue(), "");
  assert.match(await dual.locator("output").textContent(), /确认命令/);
  await p.evaluate(() => refresh({ connection: { connected: false } }));
  assert.equal(await apply.isDisabled(), true);
  await p.evaluate(() => refresh({ user: { is_admin: false } }));
  assert.equal(await block.count(), 0);
});

test("inching ignores stale confirmation and never reuses a form across devices", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    for (const id of [add("ZBMicro", "zha", "A"), add("ZBMicro", "zha", "B")])
      entry(id, "switch." + id, "on", "USB");
    h.services = { sonoff_toolkit: { set_inching: {} } };
    const card = (window.manual = document.createElement(
      "sonoff-toolkit-entities-card",
    ));
    card.setConfig({ device: "d0" });
    card.hass = h;
    document.body.append(card);
    window.calls = [];
    window.confirm = () => {
      manual.setConfig({ device: "d1" });
      return true;
    };
  });
  const form = p.locator("#inching:visible");
  await form.locator("summary").click();
  await form.locator("[name=mode]").selectOption("on");
  await form.locator("[name=seconds]").fill("360");
  await form.locator("button").click();
  assert.deepEqual(await p.evaluate(() => calls), []);
  assert.equal(await form.locator("[name=seconds]").inputValue(), "");
  await p.evaluate(() => (manual.preview = true));
  assert.equal(await form.count(), 0);
});

test("inching unlocks after a lost reply without resetting or replaying the form", async (t) => {
  const p = await setup(t);
  await p.clock.install();
  await p.evaluate(() => {
    const id = add("ZBMicro", "zha", "USB");
    entry(id, "switch." + id, "on", "USB");
    window.calls = [];
    window.confirm = () => true;
    refresh({
      services: { sonoff_toolkit: { set_inching: {} } },
      callService: (...args) => {
        calls.push(args);
        return new Promise((resolve) => {
          window.late = resolve;
        });
      },
    });
  });
  const form = p.locator("#inching:visible");
  await form.locator("summary").click();
  await form.locator("[name=mode]").selectOption("off");
  const seconds = form.locator("[name=seconds]");
  await seconds.fill("30");
  await form.locator("button").click();
  await p.waitForFunction(() => calls.length === 1);
  await p.clock.fastForward(16000);
  assert.equal(await form.locator("button").isEnabled(), true);
  await p.evaluate(() => late());
  assert.match(await form.locator("output").textContent(), /未确认/);
  assert.equal(await seconds.inputValue(), "30");
  assert.equal(await p.evaluate(() => calls.length), 1);
});
