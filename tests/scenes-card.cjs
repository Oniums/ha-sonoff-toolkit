const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const loadCards = require("./load.cjs");
const models = [
  "SNZB-01P",
  "SNZB-01M",
  "SNZB-03P",
  "SNZB-03PR2",
  "SNZT-03P",
  "SNZB-04P",
  "SNZB-04PR2",
  "SNZT-04P",
  "SNZB-06P",
];
function setup(models) {
  const devices = {},
    entities = {},
    states = {};
  window.writes = [];
  window.templates = {};
  function device(model, id, platform = "zha") {
    devices[id] = {
      id,
      model,
      manufacturer: "SONOFF",
      name: model,
      area_id: "lounge",
      sw_version: "1.0.3",
      identifiers: [
        [
          platform,
          platform === "zha"
            ? `00:11:22:33:44:55:10:${String(Object.keys(devices).length).padStart(2, "0")}`
            : `device_${id}`,
        ],
      ],
    };
  }
  function add(
    device_id,
    id,
    state,
    device_class,
    translation_key,
    extra = {},
  ) {
    entities[id] = {
      entity_id: id,
      device_id,
      platform: devices[device_id]?.identifiers[0][0],
      translation_key,
    };
    states[id] = {
      entity_id: id,
      state,
      last_changed: "2026-12-14T08:28:11Z",
      attributes: { device_class, ...extra },
    };
  }
  models.forEach((model, i) => {
    const id = "sample" + i;
    device(model, id, model.startsWith("SNZT") ? "matter" : "zha");
    if (i !== 8)
      add(id, "sensor.battery" + i, "92", "battery", null, {
        unit_of_measurement: "%",
      });
    if (model.includes("01")) {
      add(id, "event.press" + i, "2026-12-14T08:28:11Z", "button", "button", {
        friendly_name: "按键 1",
        event_type: "single_press",
      });
    } else if (model.includes("04")) {
      add(id, "binary_sensor.contact" + i, "off", "door", null, {
        friendly_name: "门窗",
      });
      add(id, "binary_sensor.tamper" + i, "off", "tamper", "tamper");
    } else {
      add(
        id,
        "binary_sensor.move" + i,
        i % 2 === 0 ? "on" : "off",
        i === 8 ? "occupancy" : "motion",
        null,
        { friendly_name: "人体感应" },
      );
      if (i === 2 || i === 8) {
        add(id, "number.delay" + i, "30", null, "presence_detection_timeout", {
          min: 5,
          max: 60,
          step: 1,
          unit_of_measurement: "s",
        });
        add(id, "sensor.sun" + i, "Dark", null, "last_illumination_state");
      }
    }
  });
  device("SNZB-09P", "siren");
  add("siren", "switch.alarm", "off", null, "alarm_active", {
    friendly_name: "声光报警器",
  });
  device("SNZB-06P24", "radar");
  add("radar", "binary_sensor.radar", "off", "occupancy", null, {
    friendly_name: "人体存在",
  });
  add("radar", "sensor.lux", "85", "illuminance", null, {
    unit_of_measurement: "lx",
    friendly_name: "照度",
  });
  add(null, "light.entry", "off", null, null, { friendly_name: "玄关灯" });
  add(null, "input_boolean.away", "off", null, null, {
    friendly_name: "离家布防",
  });
  const panel = document.createElement("sonoff-toolkit-panel");
  document.body.append(panel);
  window.h = {
    areas: { lounge: { name: "客厅" } },
    language: "zh-Hans",
    devices,
    entities,
    states,
    user: { is_admin: true },
    callService: async (...args) => writes.push(args),
    callApi: async (...args) => writes.push(args),
    callWS: async (x) => {
      switch (x.type) {
        case "device_automation/trigger/list":
          return [
            ...["short", "double", "long"].map((p) => ({
              domain: "zha",
              platform: "device",
              device_id: x.device_id,
              type: `remote_button_${p}_press`,
              subtype: x.device_id === "sample0" ? "button" : "button_1",
            })),
            {
              domain: "zha",
              device_id: "sample1",
              type: "remote_button_triple_press",
              subtype: "button_4",
            },
          ];
        case "blueprint/list":
          return templates;
        case "blueprint/save":
          if (templates[x.path] || x.allow_override !== false)
            throw Error("Overwrite");
          templates[x.path] = { metadata: { source_url: x.source_url } };
          writes.push(x);
          return {};
        case "blueprint/substitute":
          if (!templates[x.path] || window.fail)
            throw Error("Blueprint validation failed");
          return { substituted_config: {} };
        case "search/related":
          return {};
        default:
          throw Error(x.type);
      }
    },
  };
  window.refresh = (patch) => {
    window.h = { ...h, ...patch };
    panel.hass = h;
  };
  refresh({});
}
async function demo(t) {
  const browser = await chromium.launch({
    channel: "chrome",
    executablePath: process.env.CHROME_BIN || undefined,
    chromiumSandbox: process.env.CHROME_SANDBOX === "1",
  });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1190, height: 1020 } });
  p.setDefaultTimeout(3500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await loadCards(p);
  await p.evaluate(setup, models);
  return p;
}
const tag = (m) => "sonoff-toolkit-" + m.toLowerCase().replace("-", "") + "-card";
async function submit(c) {
  await c.locator("#bp-create").click();
  await c.locator("#confirm").click();
  await c.locator("#review a").waitFor();
}
test("all nine models use the shared frame, protocol, settings and identity", async (t) => {
  const p = await demo(t);
  for (const [i, m] of models.entries()) {
    const c = p.locator(tag(m));
    assert.equal(await c.count(), 1);
    assert.equal(
      await c.locator("header .kicker").textContent(),
      "SONOFF · " + m,
    );
    assert.ok(await c.locator("header .product").isVisible());
    assert.match(await c.locator(".identity").textContent(), /#/);
    assert.equal(
      await c.locator("#binding").isVisible(),
      !m.startsWith("SNZT"),
    );
    assert.ok(await c.locator("#scenes").isVisible());
    assert.ok(await c.locator(".body > .metrics").isVisible());
    assert.equal(await c.locator("#delay").isVisible(), i === 2 || i === 8);
  }
  const c = p.locator(tag(models[2]));
  await c.locator("#delay").fill("75");
  await c.locator("#timeout button").click();
  assert.deepEqual(await p.evaluate(() => writes), []);
  await c.locator("#delay").fill("35");
  await c.locator("#timeout button").click();
  assert.deepEqual(await p.evaluate(() => writes), [
    ["number", "set_value", { entity_id: "number.delay2", value: 35 }],
  ]);
  await p.evaluate(() => {
    const { sample4, sample7 } = h.devices;
    refresh({
      language: "en",
      devices: {
        ...h.devices,
        sample4: {
          ...sample4,
          model: "SONOFF SenseGuard Motion Gen3 (SNZT-03P)",
        },
        sample7: {
          ...sample7,
          identifiers: [["zha", "00:11:22:33:44:55:66:77"]],
        },
        bad: { ...sample7, id: "bad", model: "SNZT-04PR2" },
      },
    });
  });
  assert.ok(await p.locator(tag(models[7])).locator("#binding").isVisible());
  assert.equal(await p.locator(tag(models[7])).count(), 1);
  assert.match(
    await p.locator(tag(models[4])).locator(".identity").innerText(),
    /Matter/,
  );
  assert.equal(
    await p.locator(tag(models[4])).locator("#scenes").innerText(),
    "Scenes",
  );
  await p.setViewportSize({ width: 320, height: 800 });
  assert.ok(
    await p
      .locator("ha-card")
      .evaluateAll((cards) =>
        cards.every((c) => c.scrollWidth <= c.clientWidth + 1),
      ),
  );
});
test("press blueprint uses actual HA device triggers, confirms before installing and reuses the same file", async (t) => {
  const p = await demo(t);
  for (const i of [0, 1]) {
    const c = p.locator(tag(models[i]));
    await c.locator("#scenes").click();
    assert.equal(await c.locator("#bp-gesture option").count(), i ? 5 : 4);
    await c.locator("#bp-gesture").selectOption(i ? "3" : "2");
    assert.match(
      await c.locator("#bp-name").inputValue(),
      i ? /按键 4 · 三击/ : /长按/,
    );
    await c.locator("#bp-target").selectOption("light.entry");
    await c.locator("#bp-create").click();
    assert.equal(await p.evaluate(() => writes.length), i ? 2 : 0);
    await c.locator("#confirm").click();
    await c.locator("#review a").waitFor();
    const input = await p.evaluate(() => writes.at(-1)[2].use_blueprint.input);
    assert.deepEqual(input.presses, [
      {
        trigger: "device",
        device_id: "sample" + i,
        domain: "zha",
        type: i ? "remote_button_triple_press" : "remote_button_long_press",
        subtype: i ? "button_4" : "button",
      },
    ]);
    assert.deepEqual(input.sequence, [
      { action: "light.toggle", target: { entity_id: "light.entry" } },
    ]);
  }
  assert.equal(await p.evaluate(() => writes.length), 3);
});
test("light, contact, battery and siren templates generate reusable HA automation instances", async (t) => {
  const p = await demo(t);
  for (const [m, key, expected] of [
    [
      models[2],
      "light",
      {
        source: "binary_sensor.move2",
        lamp: "light.entry",
        seconds: 30,
        lux: "sensor.lux",
        threshold: 50,
      },
    ],
    [
      models[4],
      "light",
      { source: "binary_sensor.move4", lamp: "light.entry", seconds: 30 },
    ],
    [models[7], "open", { source: "binary_sensor.contact7", seconds: 300 }],
    [models[5], "battery", { battery: "sensor.battery5", threshold: 20 }],
    [
      models[6],
      "alarm",
      {
        source: "binary_sensor.contact6",
        siren: "switch.alarm",
        armed: "input_boolean.away",
      },
    ],
    [
      "SNZB-09P",
      "alarm",
      { source: "binary_sensor.move2", siren: "switch.alarm" },
    ],
    [
      "SNZB-06P24",
      "light",
      { source: "binary_sensor.radar", lamp: "light.entry", seconds: 30 },
    ],
  ]) {
    const c = p.locator(tag(m));
    await c.locator("#scenes").click();
    await c.locator("#bp-recipe").selectOption(key);
    if (expected.lux) await c.locator("#bp-lux").selectOption(expected.lux);
    if (expected.armed)
      await c.locator("#bp-armed").selectOption(expected.armed);
    if (m === "SNZB-09P")
      await c.locator("#bp-source").selectOption(expected.source);
    await submit(c);
    const [method, path, config] = await p.evaluate(() => writes.at(-1));
    assert.equal(method, "POST");
    assert.match(path, /^config\/automation\/config\//);
    assert.deepEqual(config.use_blueprint, {
      path: `sonoff_toolkit/${key}-v1.yaml`,
      input: expected,
    });
    assert.equal(
      await p.evaluate(
        (file) => window.templates[file]?.metadata?.source_url,
        config.use_blueprint.path,
      ),
      `https://github.com/Oniums/ha-sonoff-toolkit/blob/main/custom_components/sonoff_toolkit/www/blueprints/${key}-v1.yaml`,
    );
  }
  assert.equal(
    await p.evaluate(
      () =>
        writes.filter(
          (x) => x.type === "blueprint/save" && x.yaml.includes("!input"),
        ).length,
    ),
    4,
  );
});
test("conflicting templates, stale source and failed substitution cannot enable a rule", async (t) => {
  const p = await demo(t),
    c = p.locator(tag(models[6]));
  await c.locator("#scenes").click();
  await p.evaluate(
    () =>
      (templates["sonoff_toolkit/open-v1.yaml"] = {
        metadata: { source_url: "local" },
      }),
  );
  await c.locator("#bp-create").click();
  await c.locator("#confirm").click();
  await c.locator("#feedback[role=alert]").waitFor();
  assert.deepEqual(await p.evaluate(() => writes), []);
  await p.evaluate(() => {
    window.templates = {};
    window.fail = true;
  });
  await c.locator("#bp-create").click();
  await c.locator("#confirm").click();
  await c
    .locator("#feedback")
    .filter({ hasText: "validation failed" })
    .waitFor();
  assert.equal(await p.evaluate(() => writes.length), 1);
  await p.evaluate(() => {
    window.fail = false;
  });
  await c.locator("#bp-create").click();
  await p.evaluate(() => {
    const entities = { ...h.entities };
    delete entities["binary_sensor.contact6"];
    refresh({ entities });
  });
  await c.locator("#confirm").click();
  await c.locator("#feedback").filter({ hasText: "实体已变化" }).waitFor();
  assert.equal(await p.evaluate(() => writes.length), 1);
});
