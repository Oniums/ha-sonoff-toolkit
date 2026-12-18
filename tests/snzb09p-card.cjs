// Exercise the bundled element in Chromium against a simulated HA registry.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const loadCards = require("./load.cjs");
const { chromium } = require("playwright-core");

test("SNZB-09P controls follow the selected device and never sound it on load", async (t) => {
  const browser = await chromium.launch({
    channel: "chrome",
    executablePath: process.env.CHROME_BIN || undefined,
    chromiumSandbox: process.env.CHROME_SANDBOX === "1",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await loadCards(page, "snzb09p-card.js");
  await page.evaluate(() => {
    const type = "sonoff-toolkit-snzb09p-card";
    window.calls = [];
    const device = (id) => ({
      id,
      name: "SNZB-09P",
      model: "SNZB-09P",
      identifiers: [["zha", id]],
    });
    const devices = {
      first: device("first"),
      second: device("second"),
      other: { ...device("other"), model: "Other" },
    };
    const entities = {};
    const states = {};
    const add = (id, device_id, translation_key, value, attributes = {}) => {
      entities[id] = {
        entity_id: id,
        device_id,
        translation_key,
        platform: "zha",
      };
      states[id] = { entity_id: id, state: value, attributes };
    };
    add("switch.renamed", "first", "alarm_active", "off");
    add("switch.hallway", "second", "alarm_active", "on");
    add("switch.buzzer", "first", "alarm_sound_enable", "on");
    add("switch.flash", "first", "alarm_light_enable", "off");
    add("select.chime", "first", "alarm_sound_type", "Classic", {
      options: ["Classic", "Doorbell"],
    });
    add("select.level", "first", "alarm_volume_level", "LOW", {
      options: ["LOW", "HIGH"],
    });
    add("number.seconds", "first", "alarm_duration", "4", {
      min: 1,
      max: 900,
      step: 1,
    });
    add("sensor.cell", "first", null, "86", {
      device_class: "battery",
      unit_of_measurement: "%",
    });
    add("binary_sensor.case", "first", "tamper", "on");
    add("binary_sensor.supply", "first", "external_power", "off");
    window.hassMock = {
      devices,
      entities,
      states,
      language: "zh-Hans",
      callService: async (domain, action, data) => {
        window.calls.push([domain, action, data]);
        if (window.failNext) {
          window.failNext = false;
          throw Error("denied");
        }
        const id = data.entity_id;
        const value =
          action === "turn_on"
            ? "on"
            : action === "turn_off"
              ? "off"
              : String(data.option ?? data.value);
        window.hassMock = {
          ...window.hassMock,
          states: {
            ...window.hassMock.states,
            [id]: { ...window.hassMock.states[id], state: value },
          },
        };
        window.card.hass = window.hassMock;
      },
    };
    const Card = customElements.get(type);
    window.card = document.createElement(type);
    document.querySelector("main").append(card);
    card.hass = hassMock;
    card.setConfig({ type: "custom:" + type, device: "first" });
    window.editor = Card.getConfigElement();
    editor.setConfig({ type: "custom:" + type, device: "first" });
    editor.hass = hassMock;
    editor.addEventListener("config-changed", (e) =>
      card.setConfig(e.detail.config),
    );
    document.body.append(editor);
  });
  const card = page.locator("sonoff-toolkit-snzb09p-card");
  const editor = page.locator("sonoff-toolkit-snzb09p-card-editor select");
  const alarm = card.locator("#alarm");
  const count = () => page.evaluate(() => calls.length);
  assert.equal(await count(), 0);
  assert.equal(await page.evaluate(() => customCards.length), 1);
  assert.equal(await editor.locator("option").count(), 3);
  assert.deepEqual(
    await page.evaluate(() =>
      customElements.get(card.localName).getStubConfig(hassMock),
    ),
    {},
  );
  const status = card.getByRole("status");
  const title = card.locator(".title");
  assert.equal(await title.innerText(), "声光报警器");
  assert.equal(await card.locator(".kicker").innerText(), "SONOFF · SNZB-09P");
  await card.locator('header img[src$="/SNZB-09P.png"]').waitFor();
  assert.equal(await status.innerText(), "待机");
  assert.equal(await card.locator("#battery").innerText(), "86%");
  assert.equal(await card.locator("#tamper").innerText(), "已触发");
  assert.equal(await card.locator("#power").innerText(), "电池");
  await alarm.click();
  assert.equal(await count(), 0);
  await card.locator("#cancel").click();
  assert.equal(await count(), 0);
  await alarm.click();
  await alarm.click();
  assert.equal(await status.innerText(), "报警中");
  assert.match(
    await card
      .locator(".active header > img")
      .evaluate((el) => getComputedStyle(el).filter),
    /255, 66, 75/,
  );
  await alarm.click();
  assert.equal(await status.innerText(), "待机");
  assert.deepEqual(await page.evaluate(() => calls.slice(0, 2)), [
    ["switch", "turn_on", { entity_id: "switch.renamed" }],
    ["switch", "turn_off", { entity_id: "switch.renamed" }],
  ]);
  await card.locator("summary").click();
  await card.locator("#alarm_sound_type").selectOption("Doorbell");
  await card.locator("#alarm_volume_level").selectOption("HIGH");
  await card.locator("#alarm_sound_enable").uncheck();
  await card.locator("#alarm_light_enable").check();
  const duration = card.locator("#alarm_duration");
  await duration.fill("999");
  await card.locator("#apply").click();
  assert.equal(await count(), 6);
  await duration.fill("7");
  await page.evaluate(() => {
    card.hass = { ...hassMock, states: { ...hassMock.states } };
  });
  assert.equal(await duration.inputValue(), "7");
  await card.locator("#apply").click();
  assert.deepEqual(await page.evaluate(() => calls.slice(2)), [
    [
      "select",
      "select_option",
      { entity_id: "select.chime", option: "Doorbell" },
    ],
    ["select", "select_option", { entity_id: "select.level", option: "HIGH" }],
    ["switch", "turn_off", { entity_id: "switch.buzzer" }],
    ["switch", "turn_on", { entity_id: "switch.flash" }],
    ["number", "set_value", { entity_id: "number.seconds", value: 7 }],
  ]);
  await page.evaluate(() => {
    window.failNext = true;
  });
  await card.locator("#alarm_light_enable").click();
  assert.match(await card.locator("[role=alert]").innerText(), /denied/);
  assert.equal(await card.locator("#alarm_light_enable").isChecked(), true);
  // HA can publish the state before completing the service call. Stop must
  // work immediately and the older rejection must not overwrite its result.
  await page.evaluate(() => {
    const original = hassMock.callService;
    hassMock.callService = async (...args) => {
      await original(...args);
      if (args[1] === "turn_on")
        await new Promise((_, reject) => (window.late = reject));
    };
  });
  await alarm.click();
  await alarm.click();
  assert.equal(await status.innerText(), "报警中");
  assert.equal(await alarm.innerText(), "停止报警");
  assert.equal(await alarm.isEnabled(), true);
  await alarm.click();
  await page.evaluate(() => late(Error("late start")));
  assert.equal(await status.innerText(), "待机");
  assert.equal(await card.locator(".error").isHidden(), true);
  assert.deepEqual(
    await page.evaluate(() => calls.slice(-2).map((c) => c[1])),
    ["turn_on", "turn_off"],
  );
  const prior = await count();
  await page.evaluate(() => {
    const original = hassMock.callService;
    hassMock.callService = (...args) => {
      hassMock.callService = original;
      calls.push(args);
      return new Promise(() => {});
    };
    const schedule = window.setTimeout;
    window.setTimeout = (callback, ms, ...args) => {
      if (ms === 15000) {
        window.setTimeout = schedule;
        return schedule(callback, 10);
      }
      return schedule(callback, ms, ...args);
    };
  });
  await alarm.click();
  await alarm.click();
  await card.getByText(/报警指令未确认/).waitFor();
  assert.equal(await count(), prior + 1);
  assert.equal(await alarm.isEnabled(), true);
  await editor.selectOption("second");
  assert.equal(await alarm.innerText(), "停止报警");
  await alarm.click();
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), [
    "switch",
    "turn_off",
    { entity_id: "switch.hallway" },
  ]);
  await page.evaluate(() => {
    const states = { ...hassMock.states };
    delete states["switch.hallway"];
    card.hass = { ...hassMock, states };
  });
  assert.equal(await alarm.isDisabled(), true);
  assert.match(await card.locator(".hint").innerText(), /启用/);
  assert.equal(await status.innerText(), "不可用");
  const before = await count();
  await editor.selectOption("first");
  await page.evaluate(() => {
    const states = { ...hassMock.states };
    states["sensor.cell"] = { ...states["sensor.cell"], state: "100.0" };
    states["binary_sensor.supply"] = {
      ...states["binary_sensor.supply"],
      state: "on",
    };
    card.hass = { ...hassMock, language: "en", states };
  });
  assert.equal(await title.innerText(), "Indoor siren");
  assert.equal(await status.innerText(), "Standby");
  assert.equal(await card.locator("#battery").innerText(), "100%");
  assert.equal(await card.locator("#power").innerText(), "External");
  for (const width of [320, 350, 380, 400, 460, 510]) {
    await page.setViewportSize({ width: width + 16, height: 840 });
    assert.ok(
      await card
        .locator("ha-card")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    const rows = await card.locator(".metric:visible").evaluateAll((nodes) =>
      nodes.map((row) => {
        const [icon, label, value] = row.children;
        return [
          row.dataset.metric,
          !!(
            icon.clientWidth &&
            label.offsetWidth &&
            value.offsetWidth &&
            value.innerText &&
            row.scrollWidth <= row.clientWidth + 1
          ),
        ];
      }),
    );
    assert.deepEqual(
      rows,
      ["firmware", "battery", "power", "tamper"].map((key) => [key, true]),
      `Visible readings at ${width}px`,
    );
  }
  await page.evaluate(() => {
    const devices = { ...hassMock.devices };
    devices.first = {
      ...devices.first,
      name_by_user: "门厅 <b>声光报警器</b>",
    };
    card.hass = { ...hassMock, devices };
  });
  assert.equal(await title.innerText(), "门厅 <b>声光报警器</b>");
  assert.equal(await title.locator("b").count(), 0);
  assert.equal(await count(), before);
  assert.deepEqual(errors, []);
});
