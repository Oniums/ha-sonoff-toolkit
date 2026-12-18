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
      if (i === 3)
        add(id, "number.offset3", "-21", "illuminance", "illumination_offset", {
          min: -1000,
          max: 1000,
          step: 1,
          unit_of_measurement: "lx",
        });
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
  add(null, "scene.movies", "unknown", null, null, {
    friendly_name: "电影模式",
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
          if (window.lost) return [];
          return [
            ...(x.device_id === "sample0"
              ? ["button"]
              : ["button_1", "button_2", "button_3", "button_4"]
            ).flatMap((subtype) =>
              (subtype === "button"
                ? ["short", "double", "long"]
                : ["short", "double", "triple", "long"]
              ).map((p) => ({
                domain: "zha",
                platform: "device",
                device_id: x.device_id,
                type: "remote_button_" + p + "_press",
                subtype,
              })),
            ),
            {
              domain: "zha",
              device_id: "other",
              type: "remote_button_triple_press",
              subtype: "button",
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
const tag = (m) =>
  "sonoff-toolkit-" + m.toLowerCase().replace("-", "") + "-card";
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
    await c.locator(`header > img[src$="/${m}.png"]`).waitFor();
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
test("01P and 01M assign every reported gesture in one review, one automation per remote", async (t) => {
  const p = await demo(t);
  await p.setViewportSize({ width: 390, height: 850 });
  for (const i of [0, 1]) {
    const c = p.locator(tag(models[i]));
    await c.locator("#scenes").click();
    await c.locator("#bp-create").waitFor();
    assert.ok(await c.locator("#bp-create").isDisabled());
    assert.equal(await c.locator(".pad-target").count(), i ? 16 : 3);
    if (!i)
      assert.match(await c.locator("#pad-1-triple").innerText(), /未提供/);
    const expected = [];
    for (let k = 1; k <= (i ? 4 : 1); k++) {
      if (i) await c.locator("#pad-key-" + k).click();
      for (const stem of i
        ? ["short", "double", "triple", "long"]
        : ["short", "double", "long"]) {
        const slot = c.locator("#pad-" + k + "-" + stem);
        const target = stem === "long" ? "scene.movies" : "light.entry";
        await slot.locator(".pad-target").selectOption(target);
        const action = {
          short: "toggle",
          double: "turn_off",
          triple: "turn_on",
          long: "turn_on",
        }[stem];
        if (stem !== "long")
          await slot.locator(".pad-action").selectOption(action);
        else assert.equal(await slot.locator(".pad-action option").count(), 1);
        expected.push([
          i ? "button_" + k : "button",
          "remote_button_" + stem + "_press",
          target,
          action,
        ]);
      }
    }
    if (i) await c.locator("#pad-key-1").click();
    assert.equal(
      await c.locator("#pad-1-double .pad-action").inputValue(),
      "turn_off",
    );
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: 850 });
      assert.ok(
        await c
          .locator(".pad-page:visible")
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      );
    }
    if (process.env.TOOLKIT_SCREENSHOTS)
      await c.screenshot({
        path:
          process.env.TOOLKIT_SCREENSHOTS + "/" + models[i] + "-buttons.png",
      });
    await c.locator("#bp-create").click();
    assert.match(
      await c.locator(".review").innerText(),
      i ? /按键 4 · 三击/ : /长按/,
    );
    assert.equal(await p.evaluate(() => writes.length), i ? 2 : 0);
    await c.locator("#back").click();
    assert.equal(
      await c.locator("#pad-1-double .pad-action").inputValue(),
      "turn_off",
    );
    await submit(c);
    const input = await p.evaluate(() => writes.at(-1)[2].use_blueprint.input);
    assert.equal(input.presses.length, expected.length);
    assert.equal(input.sequence[0].choose.length, expected.length);
    assert.equal(
      new Set(input.presses.map((row) => row.id)).size,
      expected.length,
    );
    for (const [j, [subtype, type, target, action]] of expected.entries()) {
      const id = subtype + "_" + type;
      assert.deepEqual(input.presses[j], {
        trigger: "device",
        domain: "zha",
        device_id: "sample" + i,
        subtype,
        type,
        id,
      });
      assert.deepEqual(input.sequence[0].choose[j], {
        conditions: [{ condition: "trigger", id: [id] }],
        sequence: [
          {
            action: target.split(".")[0] + "." + action,
            target: { entity_id: target },
          },
        ],
      });
    }
  }
  assert.deepEqual(await p.evaluate(() => writes.map((w) => w.type || w[0])), [
    "blueprint/save",
    "POST",
    "POST",
  ]);
});

test("button grid skips blanks, preserves existing assignments and rejects lost triggers", async (t) => {
  const p = await demo(t),
    c = p.locator(tag(models[1]));
  await p.evaluate(() => {
    const api = h.callApi,
      ws = h.callWS;
    refresh({
      language: "en",
      states: {
        ...h.states,
        "automation.existing": {
          attributes: { id: "sonoff_toolkit_" + "a".repeat(32) },
        },
      },
      callApi: async (method, ...rest) =>
        method === "GET"
          ? {
              alias: "First",
              use_blueprint: {
                path: "sonoff_toolkit/press-v1.yaml",
                input: {
                  presses: [
                    {
                      domain: "zha",
                      device_id: "sample1",
                      type: "remote_button_short_press",
                      subtype: "button_1",
                    },
                  ],
                },
              },
            }
          : api(method, ...rest),
      callWS: async (q) =>
        q.type === "search/related"
          ? { automation: ["automation.existing"] }
          : ws(q),
    });
  });
  await c.locator("#scenes").click();
  assert.match(await c.locator("#pad-1-short a").innerText(), /Edit in HA/);
  await c.locator("#pad-1-long .pad-target").selectOption("light.entry");
  await c.locator("#pad-1-double .pad-target").selectOption("light.entry");
  await c.locator("#pad-1-double .pad-target").selectOption("");
  await c.locator("#bp-create").click();
  await p.evaluate(() => (window.lost = true));
  await c.locator("#confirm").click();
  await c.locator("#feedback[role=alert]").waitFor();
  assert.deepEqual(await p.evaluate(() => writes), []);
  await p.evaluate(() => (window.lost = false));
  await submit(c);
  assert.equal(
    await p.evaluate(() => writes.at(-1)[2].use_blueprint.input.presses.length),
    1,
  );
  assert.deepEqual(await p.evaluate(() => writes.map((w) => w.type || w[0])), [
    "blueprint/save",
    "POST",
  ]);
});
test("light, contact, battery and siren templates generate reusable HA automation instances", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    templates["sonoff_toolkit/light-v1.yaml"] = {
      metadata: { source_url: "existing copy" },
    };
  });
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
      path: `sonoff_toolkit/${key}-v${key === "light" ? 2 : 1}.yaml`,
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
test("button history uses the latest instant, ignoring unrelated and malformed events", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const entities = { ...h.entities },
      states = { ...h.states };
    for (const [id, state, kind] of [
      ["event.old", "2026-12-14T11:00:00+08:00", "button"],
      ["event.other", "2026-12-14T12:00:00Z", "doorbell"],
      ["event.invalid", "not-a-time", "button"],
    ]) {
      entities[id] = { ...entities["event.press1"], entity_id: id };
      states[id] = {
        entity_id: id,
        state,
        attributes: {
          device_class: kind,
          friendly_name: "wrong",
          event_type: "double_press",
        },
      };
    }
    refresh({ entities, states });
  });
  const history = await p
    .locator(tag(models[1]))
    .locator(".insight")
    .innerText();
  assert.doesNotMatch(history, /wrong/);
  assert.match(history, /按键 1/);
});

test("all recipes reject an offline entity after preview without importing", async (t) => {
  const p = await demo(t);
  for (const [index, key, id] of [
    [0, "press", "light.entry"],
    [2, "light", "light.entry"],
    [7, "open", "binary_sensor.contact7"],
    [5, "battery", "sensor.battery5"],
    [6, "alarm", "switch.alarm"],
  ]) {
    const c = p.locator(tag(models[index]));
    await c.locator("#scenes").click();
    await c.locator("#bp-recipe").selectOption(key);
    if (key === "press") {
      await c.locator("#pad-1-short .pad-target").selectOption(id);
    }
    await c.locator("#bp-create").click();
    await p.evaluate((id) => {
      window.saved = h.states;
      refresh({
        states: {
          ...h.states,
          [id]: { ...h.states[id], state: "unavailable" },
        },
      });
    }, id);
    await c.locator("#confirm").click();
    await c.locator("#feedback[role=alert], #review a").first().waitFor();
    assert.deepEqual(await p.evaluate(() => writes), [], key);
    await p.evaluate(() => refresh({ states: window.saved }));
    await c.locator("#scenes").click();
  }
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

test("saved versioned blueprints survive a failed POST and repeated confirmation", async (t) => {
  const p = await demo(t),
    c = p.locator(tag(models[5]));
  await p.evaluate(() => {
    templates["sonoff_toolkit/open-v0.yaml"] = {
      metadata: { source_url: "edited" },
    };
    const api = h.callApi;
    refresh({
      callApi: async (...args) => {
        if (!window.recovered) throw Error("Connection lost");
        return api(...args);
      },
    });
  });
  await c.locator("#scenes").click();
  await c.locator("#bp-seconds").fill("0");
  assert.ok(await c.locator("#bp-create").isDisabled());
  await c.locator("#bp-seconds").fill("60");
  await c.locator("#bp-create").click();
  await c.locator("#confirm").click();
  await c.locator("#feedback").filter({ hasText: "避免重复" }).waitFor();
  await p.evaluate(() => (window.recovered = true));
  await c.locator("#scenes").click();
  await c.locator("#scenes").click();
  await c.locator("#bp-create").click();
  await c.locator("#confirm").evaluate((el) => {
    el.click();
    el.click();
  });
  await c.locator("#review a").waitFor();
  assert.deepEqual(await p.evaluate(() => writes.map((w) => w.type || w[0])), [
    "blueprint/save",
    "POST",
  ]);
  assert.equal(
    await p.evaluate(
      () => templates["sonoff_toolkit/open-v0.yaml"].metadata.source_url,
    ),
    "edited",
  );
});

test("edit and remove only intact button maps, reject concurrent edits and highlight physical presses", async (t) => {
  const p = await demo(t),
    c = p.locator(tag(models[1]));
  await p.evaluate(async () => {
    const { buttonInputs } = await import("/buttons.js");
    const key = "sonoff_toolkit_" + "a".repeat(32);
    const input = buttonInputs("sample1", [
      {
        type: "remote_button_double_press",
        subtype: "button_2",
        target: "light.entry",
        action: "turn_off",
      },
    ]);
    window.existing = {
      id: key,
      alias: "Old name",
      use_blueprint: { path: "sonoff_toolkit/press-v1.yaml", input },
    };
    const previous = h.callWS;
    refresh({
      connection: {
        subscribeEvents: async (fn) => {
          window.pushPress = fn;
          return () => (window.closedSession = true);
        },
      },
      states: {
        ...h.states,
        "automation.existing": { attributes: { id: key } },
      },
      callWS: async (q) =>
        q.type === "search/related"
          ? { automation: ["automation.existing"] }
          : previous(q),
      callApi: async (method, ...args) =>
        method === "GET"
          ? structuredClone(existing)
          : writes.push([method, ...args]),
    });
  });
  await c.locator("#scenes").click();
  await c.locator("#bp-create").waitFor();
  assert.equal(await c.locator("#bp-name").inputValue(), "Old name");
  const row = c.locator("#pad-2-double");
  assert.equal(await row.locator(".pad-action").inputValue(), "turn_off");
  await p.evaluate(() =>
    pushPress({
      data: { device_id: "other", endpoint_id: 2, command: "double" },
    }),
  );
  assert.equal(await c.locator(".pressed").count(), 0);
  await p.evaluate(() =>
    pushPress({
      data: { device_id: "sample1", endpoint_id: 2, command: "double" },
    }),
  );
  assert.ok(await row.isVisible());
  p.once("dialog", (d) => d.accept());
  await row.locator(".pad-test").click();
  assert.deepEqual(await p.evaluate(() => writes[0]), [
    "light",
    "turn_off",
    { entity_id: "light.entry" },
  ]);
  await row.locator(".pad-action").selectOption("turn_on");
  await submit(c);
  assert.match(
    await p.evaluate(() => writes.at(-1)[1]),
    /sonoff_toolkit_a{32}$/,
  );
  assert.equal(
    await p.evaluate(
      () =>
        writes.at(-1)[2].use_blueprint.input.sequence[0].choose[0].sequence[0]
          .action,
    ),
    "light.turn_on",
  );
  assert.ok(await p.evaluate(() => closedSession));
  await c.locator("#scenes").click();
  await c.locator("#scenes").click();
  await c.locator("#pad-key-2").click();
  await row.locator(".pad-clear").click();
  await c.locator("#bp-create").click();
  assert.match(await c.locator("#confirm").innerText(), /删除/);
  await p.evaluate(() => (existing.alias = "changed elsewhere"));
  await c.locator("#confirm").click();
  await c.locator("#feedback[role=alert]").waitFor();
  assert.equal(
    await p.evaluate(() => writes.filter((x) => x[0] === "DELETE").length),
    0,
  );
  await c.locator("#scenes").click();
  await c.locator("#scenes").click();
  await c.locator("#pad-key-2").click();
  await row.locator(".pad-clear").click();
  await c.locator("#bp-create").click();
  await c.locator("#confirm").click();
  await c.locator("#feedback").filter({ hasText: "已删除" }).waitFor();
  assert.equal(await p.evaluate(() => writes.at(-1)[0]), "DELETE");
});
test("copy empty cells only and lock a conflicting external gesture", async (t) => {
  const p = await demo(t),
    c = p.locator(tag(models[0])).first();
  await p.evaluate(async () => {
    const { buttonInputs } = await import("/buttons.js");
    const key = "sonoff_toolkit_" + "b".repeat(32);
    const orig = h.callWS;
    const presses = ["short", "long", "double"].map((x) => ({
      type: "remote_button_" + x + "_press",
      subtype: "button",
      target: "light.entry",
      action: "turn_on",
    }));
    refresh({
      devices: {
        ...h.devices,
        second: {
          ...h.devices.sample0,
          id: "second",
          identifiers: [["zha", "second"]],
        },
      },
      states: {
        ...h.states,
        "automation.source": { attributes: { id: key } },
        "automation.other": { attributes: { id: "custom" } },
      },
      callWS: (q) =>
        q.type === "search/related"
          ? {
              automation: [
                q.item_id === "second"
                  ? "automation.source"
                  : "automation.other",
              ],
            }
          : orig(
              q.device_id === "second" ? { ...q, device_id: "sample0" } : q,
            ).then((xs) =>
              q.device_id === "second"
                ? xs.map((x) => ({ ...x, device_id: "second" }))
                : xs,
            ),
      callApi: async (method, url) =>
        url.endsWith("custom")
          ? {
              trigger: [{ domain: "zha", device_id: "sample0", ...presses[1] }],
            }
          : {
              use_blueprint: {
                path: "sonoff_toolkit/press-v1.yaml",
                input: buttonInputs("second", presses),
              },
            },
    });
  });
  await c.locator("#scenes").click();
  await c.locator("#pad-1-short .pad-target").selectOption("scene.movies");
  await c.locator(".pad-copy").selectOption("second");
  await c.locator(".pad-fill").click();
  await c.locator("#feedback").filter({ hasText: "已填入 1" }).waitFor();
  assert.equal(
    await c.locator("#pad-1-short .pad-target").inputValue(),
    "scene.movies",
  );
  assert.equal(
    await c.locator("#pad-1-double .pad-target").inputValue(),
    "light.entry",
  );
  assert.equal(await c.locator("#pad-1-long a").count(), 1);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("trace diagnostics scope the selected automation, hide variables and reject stale runs", async (t) => {
  const p = await demo(t),
    c = p.locator(tag(models[1]));
  await p.evaluate(() => {
    const ref = {
      domain: "automation",
      item_id: "example",
      run_id: "r1",
      timestamp: { start: "2026-12-14T08:28:11Z" },
      script_execution: "error",
    };
    refresh({
      states: {
        ...h.states,
        "automation.sample": {
          entity_id: "automation.sample",
          attributes: { id: "example" },
        },
      },
      callWS: async (q) => {
        if (q.type === "search/related")
          return { automation: ["automation.sample"] };
        if (q.type === "trace/list")
          return [ref, { ...ref, item_id: "other", run_id: "r2" }];
        if (
          q.type === "trace/get" &&
          q.run_id === "r1" &&
          q.item_id === "example"
        )
          return {
            ...ref,
            trace: {
              "trigger/0": [
                {
                  changed_variables: {
                    private: "sensitive",
                    trigger: {
                      event: { data: { endpoint_id: 2, command: "double" } },
                    },
                  },
                },
              ],
              "action/0": [
                {
                  error: "sensitive",
                  result: {
                    params: {
                      domain: "light",
                      service: "turn_on",
                      target: { entity_id: "light.entry" },
                    },
                  },
                },
              ],
            },
          };
        throw Error(q.type);
      },
    });
  });
  await c.locator("#automation").click();
  await c.locator(".trace-toggle").click();
  const trace = c.locator(".trace-list");
  assert.match(await trace.innerText(), /执行出错/);
  assert.match(await trace.innerText(), /ZHA · 2 · double/);
  assert.doesNotMatch(await trace.innerText(), /sensitive/);
  assert.equal(await c.locator(".trace-box option").count(), 1);
  if (process.env.TOOLKIT_SCREENSHOTS)
    await c.screenshot({
      path: process.env.TOOLKIT_SCREENSHOTS + "/trace.png",
    });
  await p.evaluate(() => refresh({ user: { is_admin: false } }));
  assert.equal(await trace.count(), 0);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("a future button slot keeps the entire map in the native editor", async (t) => {
  const p = await demo(t),
    c = p.locator(tag(models[1]));
  await p.evaluate(async () => {
    const { buttonInputs } = await import("/buttons.js");
    const key = "sonoff_toolkit_" + "c".repeat(32);
    const orig = h.callWS;
    const slots = ["button_1", "button_5"].map((subtype) => ({
      type: "remote_button_short_press",
      subtype,
      target: "light.entry",
      action: "turn_on",
    }));
    const input = buttonInputs("sample1", slots);
    refresh({
      states: { ...h.states, "automation.future": { attributes: { id: key } } },
      callWS: async (q) =>
        q.type === "search/related"
          ? { automation: ["automation.future"] }
          : q.type === "device_automation/trigger/list"
            ? [...(await orig(q)), input.presses[1]]
            : orig(q),
      callApi: async () => ({
        id: key,
        alias: "Extended map",
        use_blueprint: { path: "sonoff_toolkit/press-v1.yaml", input },
      }),
    });
  });
  await c.locator("#scenes").click();
  await c.locator("#pad-1-short a").waitFor();
  assert.notEqual(await c.locator("#bp-name").inputValue(), "Extended map");
  assert.ok(await c.locator("#bp-create").isDisabled());
  assert.deepEqual(await p.evaluate(() => writes), []);
});


test("PIR compensation is scoped to the chosen device and uses the HA bounds", async (t) => {
  const p = await demo(t);
  const card = p.locator(tag(models[3]));
  assert.equal(await card.locator("#lux").inputValue(), "-21");
  assert.equal(await p.locator(tag(models[4])).locator("#lux").isVisible(), false);
  await card.locator("#lux").fill("-1001");
  await card.locator("#offset button").click();
  assert.deepEqual(await p.evaluate(() => writes), []);
  await card.locator("#lux").fill("0");
  await card.locator("#offset button").click();
  assert.deepEqual(await p.evaluate(() => writes), [
    ["number", "set_value", {entity_id: "number.offset3", value: 0}],
  ]);
});

test("button targets exclude hidden settings and recheck the live registry on confirmation", async (t) => {
  const p = await demo(t),
    c = p.locator(tag(models[1]));
  await p.evaluate(() => {
    const entities = { ...h.entities },
      states = { ...h.states };
    for (const [id, ref] of Object.entries({
      "switch.lock": { translation_key: "child_lock" },
      "light.private": { hidden_by: "user" },
      "script.good": {},
    })) {
      entities[id] = { entity_id: id, ...ref };
      states[id] = { entity_id: id, state: "off", attributes: {} };
    }
    refresh({ entities, states });
  });
  await c.locator("#scenes").click();
  const target = c.locator("#pad-1-short .pad-target");
  assert.deepEqual(
    await target.locator("option").evaluateAll((nodes) =>
      nodes
        .map((n) => n.value)
        .filter(Boolean)
        .sort(),
    ),
    ["light.entry", "scene.movies", "script.good"],
  );
  await target.selectOption("light.entry");
  await c.locator("#bp-create").click();
  await p.evaluate(() =>
    refresh({
      entities: {
        ...h.entities,
        "light.entry": { ...h.entities["light.entry"], hidden_by: "user" },
      },
    }),
  );
  await c.locator("#confirm").click();
  assert.match(await c.locator("#feedback").innerText(), /变化/);
  assert.equal(await p.evaluate(() => writes.length), 0);
});

test("sensor settings release a stuck service on timeout or reconnect and ignore stale errors", async (t) => {
  const p = await demo(t);
  await p.clock.install();
  await p.evaluate(() =>
    refresh({
      connection: { connected: true },
      callService: (...args) => {
        writes.push(args);
        return new Promise((_, reject) => {
          window.late = () => reject(Error("old job"));
        });
      },
    }),
  );
  for (const i of [2, 8]) {
    const c = p.locator(tag(models[i]));
    await c.locator("#delay").fill("31");
    await c.locator("#timeout button").click();
    assert.ok(await c.locator("#delay").isDisabled());
    if (i === 2) {
      await p.clock.fastForward(16000);
      assert.match(await c.locator("[role=alert]").innerText(), /未确认|超时/);
    } else {
      await p.evaluate(() => refresh({ connection: { connected: true } }));
    }
    assert.ok(await c.locator("#delay").isEnabled());
    await p.evaluate(() => late());
    assert.doesNotMatch(await c.innerText(), /old job/);
  }
  assert.equal(await p.evaluate(() => writes.length), 2);
});

test("button tests and automation saves never replay lost service or POST replies", async (t) => {
  const p = await demo(t);
  await p.clock.install();
  await p.evaluate(() => {
    const api = h.callApi;
    refresh({
      callService: (...args) => {
        writes.push(args);
        return new Promise(() => {});
      },
      callApi: (method, ...args) => {
        if (method !== "POST") return api(method, ...args);
        writes.push([method, ...args]);
        return new Promise(() => {});
      },
    });
  });
  const c = p.locator(tag(models[1]));
  await c.locator("#scenes").click();
  const row = c.locator("#pad-1-short");
  await row.locator(".pad-target").selectOption("light.entry");
  p.once("dialog", (dialog) => dialog.accept());
  await row.locator(".pad-test").click();
  await p.waitForFunction(() => writes.length === 1);
  await p.clock.fastForward(16000);
  assert.ok(await row.locator(".pad-test").isEnabled());
  assert.match(await c.locator("#feedback").textContent(), /未确认/);
  await c.locator("#bp-create").click();
  await c.locator("#confirm").click();
  await p.waitForFunction(() => writes.some((w) => w[0] === "POST"));
  await p.clock.fastForward(16000);
  await c.locator("#feedback").filter({ hasText: "避免重复" }).waitFor();
  assert.deepEqual(await p.evaluate(() => writes.map((w) => w.type || w[0])), [
    "light",
    "blueprint/save",
    "POST",
  ]);
});
