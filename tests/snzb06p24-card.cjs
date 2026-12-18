// Run in Chromium against a simulated ZHA registry. No real service calls.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const loadCards = require("./load.cjs");
const { chromium } = require("playwright-core");
function setup() {
  const type = "sonoff-toolkit-snzb06p24-card";
  const Radar = customElements.get(type);
  const device = (id) => ({
    id,
    identifiers: [["zha", id]],
    name_by_user: id === "first" ? "客厅传感器" : "Kitchen",
    sw_version: "1.0.2",
    model: "SNZB-06P24",
  });
  const entities = {},
    states = {};
  function add(
    id,
    translation_key,
    state,
    attributes = {},
    device_id = "first",
  ) {
    entities[id] = {
      entity_id: id,
      device_id,
      translation_key,
      platform: "zha",
    };
    states[id] = { entity_id: id, state, attributes };
  }
  add("binary_sensor.motion", "other", "on", { device_class: "occupancy" });
  add("sensor.daylight", null, "326", {
    device_class: "illuminance",
    unit_of_measurement: "lx",
  });
  add("number.seconds", "pir_o_to_u_delay", "30", { min: 0, max: 65535 });
  add("number.offset", "illumination_offset", "0", { min: -1000, max: 1000 });
  add("number.trim", "fine_tune_sensitivity", "2", { min: -6, max: 6 });
  for (const i of [0, 2, 3, 4, 5, 6, 7])
    add(
      `switch.band_${i}`,
      `zone_${i}_enable`,
      [3, 7].includes(i) ? "off" : "on",
    );
  add("sensor.report", "zone_state", "0");
  add("sensor.phase", "spatial_learning_ui_state", "Idle");
  add("sensor.time", "spatial_learning_countdown", "0");
  add("sensor.total", "spatial_learning_duration", "0");
  add("button.learn", "spatial_learning", "unknown");
  add("button.other", "spatial_learning", "unknown", {}, "second");
  add("switch.other", "zone_0_enable", "off", {}, "second");
  window.calls = [];
  const hass = {
    language: "zh-Hans",
    devices: {
      first: device("first"),
      other: { ...device("other"), model: "SNZB-06P" },
      bluetooth: { ...device("bluetooth"), identifiers: [["ble", "a"]] },
    },
    entities,
    states,
    callService: async (...args) => {
      window.calls.push(args);
      if (window.rejectCall) throw Error("Rejected");
    },
  };
  const card = document.createElement(type),
    editor = Radar.getConfigElement();
  const single = Radar.getStubConfig(hass);
  hass.devices.second = device("second");
  window.multi = Radar.getStubConfig(hass);
  card.setConfig(single);
  editor.setConfig(single);
  editor.hass = hass;
  window.card = card;
  window.editor = editor;
  window.hass = hass;
  window.update = (values = {}, extra = {}) => {
    const next = { ...hass.states };
    for (const [id, state] of Object.entries(values))
      next[id] = { ...next[id], state };
    Object.assign(hass, extra, { states: next });
    card.hass = { ...hass };
  };
  update();
  document.querySelector("main").append(card);
}
test("SNZB-06P24 settings, seven zones and device-driven learning", async function check(t) {
  const browser = await chromium.launch({
    channel: "chrome",
    executablePath: process.env.CHROME_BIN || undefined,
    chromiumSandbox: process.env.CHROME_SANDBOX === "1",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 840 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(3000);
  await page.clock.install();
  await loadCards(page, "snzb06p24-card.js");
  await page.evaluate(setup);
  const $ = (s) => page.locator(s);
  const calls = () => page.evaluate(() => window.calls);
  const update = (values, extra = {}) =>
    page.evaluate(
      ([values, extra]) => window.update(values, extra),
      [values, extra],
    );
  const fits = async () =>
    assert.ok(
      await $("ha-card").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  assert.equal(await page.evaluate(() => window.customCards.length), 1);
  assert.deepEqual(await page.evaluate(() => window.multi), {});
  assert.equal(
    await page.evaluate(() => window.editor.select.options.length),
    3,
  );
  assert.equal(await $("h2").textContent(), "客厅传感器");
  await $('header img[src$="/SNZB-06P24.png"]').waitFor();
  assert.equal(await $("#presence").textContent(), "有人");
  assert.equal(await $("#light").textContent(), "326 lx");
  assert.equal(await $(".zone").count(), 7);
  assert.equal(await $("#zone_0_enable").getAttribute("aria-checked"), "true");
  assert.deepEqual(await calls(), []);
  await fits();
  await $("#zone_0_enable").click();
  assert.deepEqual((await calls()).at(-1), [
    "switch",
    "turn_off",
    { entity_id: "switch.band_0" },
  ]);
  await update({ "switch.band_0": "off" });
  assert.equal(await $("#zone_0_enable").getAttribute("aria-checked"), "false");
  await $("#zone_3_enable").click();
  assert.deepEqual((await calls()).at(-1), [
    "switch",
    "turn_on",
    { entity_id: "switch.band_3" },
  ]);
  await update({ "switch.band_0": "on", "switch.band_3": "on" });
  await $("#pir_o_to_u_delay").fill("10");
  assert.ok(await $("#row-pir_o_to_u_delay .apply").isDisabled());
  await $("#pir_o_to_u_delay").fill("90");
  await update({ "sensor.daylight": "123" });
  assert.equal(await $("#pir_o_to_u_delay").inputValue(), "90");
  await $("#row-pir_o_to_u_delay .apply").click();
  assert.deepEqual((await calls()).at(-1), [
    "number",
    "set_value",
    { entity_id: "number.seconds", value: 90 },
  ]);
  await $('#row-fine_tune_sensitivity [data-step="1"]').click();
  await $("#row-fine_tune_sensitivity .apply").click();
  assert.deepEqual((await calls()).at(-1), [
    "number",
    "set_value",
    { entity_id: "number.trim", value: 3 },
  ]);
  await $("#open").click();
  await $("#begin").click();
  await page.clock.fastForward(2050);
  assert.ok(await $("dialog").isVisible());
  await $("#cancel").click();
  await page.clock.fastForward(5200);
  assert.equal((await calls()).length, 4);
  await $("#begin").click();
  await page.clock.fastForward(5100);
  assert.deepEqual((await calls()).at(-1), [
    "button",
    "press",
    { entity_id: "button.learn" },
  ]);
  await update({ "sensor.phase": "Start" });
  await update({
    "sensor.phase": "Countdown",
    "sensor.time": "21",
    "sensor.total": "35",
    "sensor.report": "66",
  });
  assert.equal(await $(".track").getAttribute("aria-valuenow"), "40");
  assert.ok(await $(".radar svg.sensor").isVisible());
  const paints = await $("svg.sensor linearGradient").evaluateAll((els) =>
    els.map((el) => el.id),
  );
  assert.equal(new Set(paints).size, paints.length);
  assert.equal(await $("#zone_0_enable").getAttribute("data-kind"), "hit");
  assert.equal(await $("#zone_6_enable").getAttribute("data-kind"), "hit");
  assert.equal(await $("#zone_2_enable").getAttribute("data-kind"), "enabled");
  assert.ok(await $("#zone_6_enable").isDisabled());
  await fits();
  await update({ "sensor.time": "0", "sensor.report": "unknown" });
  assert.ok(await $("#done").isHidden());
  assert.equal(await $(".zone[data-kind=hit]").count(), 0);
  assert.match(await $("#message").textContent(), /等待/);
  await update({
    "sensor.phase": "Ended",
    "sensor.report": "0",
    "binary_sensor.motion": "off",
  });
  assert.equal(await $("#current").textContent(), "无人");
  assert.equal(await $("#phase").textContent(), "空间学习已结束");
  await $("#done").click();
  await update(
    {
      "button.learn": "unavailable",
      "number.trim": "unknown",
      "switch.band_2": "unavailable",
    },
    { language: "en" },
  );
  assert.ok(await $("#open").isDisabled());
  assert.ok(await $("#fine_tune_sensitivity").isDisabled());
  assert.ok(await $("#zone_2_enable").isDisabled());
  assert.equal(await $("#presence").textContent(), "Clear");
  await page.setViewportSize({ width: 320, height: 750 });
  await fits();
  await update({ "button.learn": "unknown", "sensor.phase": "Start" });
  await update({ "sensor.phase": "Timeout" });
  assert.equal(await $("#phase").textContent(), "Sensor timed out");
  await $("#again").click();
  await $("#begin").click();
  await page.evaluate(() => {
    window.card.setConfig({ device: "second" });
  });
  await page.clock.fastForward(5500);
  assert.equal((await calls()).length, 5);
  assert.ok(await $("#open").isDisabled());
  await page.evaluate(() => {
    window.card.setConfig({ device: "first" });
    window.rejectCall = true;
  });
  await $("#open").click();
  await $("#begin").click();
  await page.clock.fastForward(5100);
  assert.ok(await $("[role=alert]").isVisible());
  assert.equal((await calls()).length, 6);
  await $("#open").click();
  await $("#begin").click();
  await page.evaluate(() => window.card.remove());
  await page.clock.fastForward(5500);
  assert.equal((await calls()).length, 6);
  assert.deepEqual(errors, []);
});

test("lost zone and learning replies unlock controls without automatic retransmission", async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    chromiumSandbox: process.env.CHROME_SANDBOX === "1",
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  await page.clock.install();
  await loadCards(page, "snzb06p24-card.js");
  await page.evaluate(setup);
  await page.evaluate(() => {
    window.replies = [];
    update(
      {},
      {
        connection: { connected: true },
        callService: (...args) => {
          calls.push(args);
          return new Promise((resolve) => replies.push(resolve));
        },
      },
    );
  });
  await page.locator("#zone_0_enable").click();
  await page.clock.fastForward(16000);
  assert.equal(await page.locator(".zone:disabled").count(), 0);
  assert.match(await page.evaluate(() => card.error), /未确认|超时/);
  await page.locator("#open").click();
  await page.locator("#begin").click();
  await page.clock.fastForward(5100);
  await page.evaluate(() => replies[0]());
  assert.equal(
    await page.evaluate(() => card.pending?.key),
    "spatial_learning",
  );
  await page.clock.fastForward(16000);
  assert.equal(await page.locator(".zone:disabled").count(), 0);
  assert.ok(await page.locator("#open").isEnabled());
  assert.match(
    await page.evaluate(() => card.error),
    /未收到学习状态|未确认|超时/,
  );
  await page.evaluate(() => replies[1]());
  assert.equal(await page.evaluate(() => calls.length), 2);
});
