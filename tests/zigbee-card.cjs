const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const loadCards = require("./load.cjs");

async function setup(t) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    chromiumSandbox: process.env.CHROME_SANDBOX === "1",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1280, height: 960 },
  });
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await loadCards(page);
  await page.evaluate(() => {
    document.body.style.cssText =
      "background:#f3f6f8;font:14px system-ui;margin:0";
    window.calls = [];
    window.snapshots = [];
    window.h = {
      user: { id: "a", is_admin: true },
      language: "zh-Hans",
      devices: {},
      states: {},
      entities: {},
      areas: {},
      connection: { connected: true },
      callService: async (...args) => calls.push(args),
      callWS: async (msg) => {
        calls.push(msg.type);
        if (msg.type === "zha/devices") return snapshots;
        return [];
      },
    };
    window.panel = document.createElement("sonoff-toolkit-panel");
    document.querySelector("main").append(panel);
    window.list = panel.shadowRoot.querySelector("sonoff-toolkit-devices");
    window.refresh = (values = {}) => {
      window.h = { ...h, ...values };
      panel.hass = h;
    };
    window.add = (id, name, model, via = "zha", manufacturer = "Example") => {
      const addr = (Object.keys(h.devices).length + 1)
        .toString(16)
        .padStart(16, "0");
      const identifier =
        via === "mqtt" ? "zigbee2mqtt_0x" + addr : addr.match(/../g).join(":");
      h.devices[id] = {
        id,
        manufacturer,
        model,
        name_by_user: name,
        identifiers: [[via, identifier]],
        sw_version: "1.1.0",
      };
      const row = {
        device_reg_id: id,
        ieee: identifier,
        signature: { endpoints: {} },
      };
      if (via === "zha") snapshots.push(row);
      return row;
    };
    window.entry = (id, entity_id, state, label, attrs = {}, ref = {}) => {
      h.entities[entity_id] = {
        device_id: id,
        entity_id,
        platform: h.devices[id].identifiers[0][0],
        ...ref,
      };
      h.states[entity_id] = {
        entity_id,
        state,
        attributes: { friendly_name: label, ...attrs },
      };
    };
  });
  return page;
}

test("cross-brand discovery is opt-in and excludes non-device, coordinator and bridge identifiers", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("known", "Original", "SNZB-02D", "zha", "SONOFF");
    add("light", "Desk", "SNZB-09P");
    add("meter", "Outlet", "TS011F", "mqtt", "Other");
    add("ctrl", "Controller", "Adapter").active_coordinator = true;
    add("group", "Group", "Lamp");
    h.devices.group.identifiers = [["zha", "group_1"]];
    add("bridge", "Bridge", "Bridge", "mqtt");
    h.devices.bridge.identifiers = [["mqtt", "zigbee2mqtt_bridge"]];
    add("matter", "Other lamp", "Matter lamp", "matter");
    add("disabled", "Disabled", "Lamp");
    h.devices.disabled.disabled_by = "user";
    refresh();
  });
  const titles = () => p.locator("ha-card h2").allTextContents();
  assert.deepEqual(await titles(), ["Original"]);
  assert.deepEqual(await p.evaluate(() => calls), []);
  await p.locator("#scope").selectOption("all");
  await p.waitForFunction(() => list.cards.size === 3);
  assert.deepEqual(await titles(), ["Original", "Desk", "Outlet"]);
  assert.equal(await p.locator("header.header img").count(), 1);
  assert.deepEqual(await p.evaluate(() => calls), ["zha/devices"]);
  await p.locator("#scope").selectOption("other");
  assert.deepEqual(await titles(), ["Desk", "Outlet"]);
  assert.equal(await p.locator("#scenes:visible").count(), 0);
  assert.equal(await p.locator("#binding:visible").count(), 1);
  await p.evaluate(() => refresh({ user: { id: "b", is_admin: false } }));
  assert.deepEqual(await titles(), ["Original"]);
  await p.evaluate(() => refresh({ user: { id: "a", is_admin: true } }));
  assert.deepEqual(await titles(), ["Desk", "Outlet"]);
});

test("pictures use the bridge SKU or the manufacturer and Zigbee model, never a loose model search", async (t) => {
  const p = await setup(t);
  const actual = await p.evaluate(async () => {
    const { matchPicture } = await import("/device-image.js");
    const examples = [
      ["mqtt", " IKEA ", "Switch", "e1743"],
      ["mqtt", "Aqara", "Temperature and humidity sensor", "WSDCGQ11LM"],
      ["mqtt", "Moes", "HY368"],
      ["zha", "IKEA of Sweden", "TRADFRI remote control"],
      ["zha", "Signify Netherlands B.V.", "RWL021"],
      ["zha", "LUMI", "lumi.weather"],
      ["zha", "_TZE200_iba1ckek", "TS0601"],
      ["zha", "_TZE200_cxakecfo", "TS0601"],
      ["zha", "IKEA", "E1743"],
      ["zha", "Aqara", "MCCGQ11LM"],
      ["zha", "_TZE200_unknown", "TS0601"],
      ["zha", "Tuya", "TS011F"],
      ["zha", "AwoX", "TLSR82xx"],
      ["zha", "Example", "lumi.weather"],
      ["zha", "", "TRADFRI remote control"],
      ["mqtt", "IKEA", "E1743", "E1743-extra"],
      ["mqtt", "Other", "E1743"],
      ["mqtt", "Aqara", "../MCCGQ11LM?x"],
      ["mqtt", "constructor", "__proto__"],
      ["matter", "IKEA", "E1743"],
    ];
    return Promise.all(
      examples.map(async ([via, manufacturer, model, model_id]) => {
        const url = await matchPicture(via, { manufacturer, model, model_id });
        return url ? new URL(url).pathname.split("/").pop() : null;
      }),
    );
  });
  assert.deepEqual(actual, [
    "E1743.png",
    "WSDCGQ11LM.png",
    "HY368.png",
    "E1524-E1810.png",
    "324131092621.png",
    "WSDCGQ11LM.png",
    "ZG-103Z.png",
    "ME168_Girier.png",
    "E1743.png",
    "MCCGQ11LM.png",
    ...Array(10).fill(null),
  ]);
});

test("online photos are scoped to the user and leave the right icon on errors or opt-out", async (t) => {
  const p = await setup(t);
  const requests = [];
  await p.route("https://raw.githubusercontent.com/**", (route) => {
    const r = route.request();
    requests.push([
      r.url(),
      r.headers().referer,
      r.headers().origin,
      r.headers().authorization,
    ]);
    return r.url().endsWith("/E1743.png")
      ? route.fulfill(loadCards.picture)
      : route.abort();
  });
  await p.evaluate(() => {
    add(
      "remote",
      "Private remote",
      "TRADFRI on/off switch",
      "zha",
      "IKEA of Sweden",
    );
    add("weather", "Office", "Sensor", "mqtt", "Aqara");
    h.devices.weather.model_id = "WSDCGQ11LM";
    add("unknown", "Unknown", "TS0601", "zha", "_TZE200_unknown");
    refresh();
  });
  assert.equal(await p.locator("#pictures").isVisible(), false);
  await p.locator("#scope").selectOption("other");
  const headers = p.locator("header.header");
  assert.equal(await headers.locator("> svg").count(), 3);
  assert.equal(await p.locator("#pictures").isChecked(), false);
  assert.deepEqual(requests, []);
  const failed = p.waitForEvent("requestfailed", (r) =>
    r.url().endsWith("/WSDCGQ11LM.png"),
  );
  await p.locator("#pictures").check();
  await failed;
  await headers.locator('img[src$="/E1743.png"]').waitFor();
  assert.equal(await headers.locator("> svg").count(), 2);
  assert.equal(requests.length, 2);
  for (const [url, ...privateHeaders] of requests) {
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/Koenkk\/zigbee2mqtt\.io\/[0-9a-f]{40}\/public\/images\/devices\/(?:WSDCGQ11LM|E1743)\.png$/,
    );
    assert.deepEqual(privateHeaders, [undefined, undefined, undefined]);
  }
  await headers.first().locator("#manage").click();
  await p.locator('dialog header img[src$="/E1743.png"]').waitFor();
  await p.keyboard.press("Escape");
  await p.evaluate(() => refresh({ user: { id: "b", is_admin: false } }));
  await p.locator("#scope").selectOption("other");
  assert.equal(await p.locator("#pictures").isChecked(), false);
  assert.equal(await headers.locator("img").count(), 0);
  await p.evaluate(() => refresh({ user: { id: "a", is_admin: true } }));
  await headers.locator('img[src$="/E1743.png"]').waitFor();
  await p.locator("#pictures").uncheck();
  assert.equal(await headers.locator("> svg").count(), 3);
  assert.equal(await headers.locator("img").count(), 0);
});

test("an unavailable local index keeps the type icon without probing GitHub", async (t) => {
  const p = await setup(t);
  let attempted = 0;
  await p.route("https://raw.githubusercontent.com/**", (route) => {
    attempted++;
    return route.abort();
  });
  await p.route("**/picture-index.js", (route) => route.abort());
  await p.evaluate(() => {
    add("weather", "Office", "lumi.weather", "zha", "LUMI");
    refresh({ user: { id: "guest", is_admin: false }, language: "es" });
  });
  await p.locator("#scope").selectOption("all");
  assert.match(await p.locator(".pictures").textContent(), /Cargar imágenes/);
  const failed = p.waitForEvent("requestfailed", (r) =>
    r.url().endsWith("/picture-index.js"),
  );
  await p.locator("#pictures").check();
  await failed;
  assert.equal(
    await p.evaluate(async () => {
      const { matchPicture } = await import("/device-image.js");
      return await matchPicture("zha", h.devices.weather);
    }),
    undefined,
  );
  assert.equal(await p.locator("header.header > svg").count(), 1);
  assert.equal(attempted, 0);
});

test("a late picture cannot replace a newly selected device on a manual card", async (t) => {
  const p = await setup(t);
  let delayed;
  await p.route("https://raw.githubusercontent.com/**", (route) => {
    if (route.request().url().endsWith("/E1743.png")) delayed = route;
    else return route.fulfill(loadCards.picture);
  });
  const first = p.waitForRequest("**/E1743.png");
  await p.evaluate(async () => {
    const { setOnlinePictures } = await import("/device-image.js");
    setOnlinePictures(h, true);
    add("a", "Remote", "E1743", "mqtt", "IKEA");
    add("b", "Sensor", "lumi.weather", "zha", "LUMI");
    add("c", "Other", "Example");
    window.manual = document.createElement("sonoff-toolkit-entities-card");
    manual.setConfig({ device: "a" });
    manual.hass = h;
    document.body.append(manual);
  });
  await first;
  await p.evaluate(() => manual.setConfig({ device: "b" }));
  const img = p.locator('header.header img[src$="/WSDCGQ11LM.png"]');
  await img.waitFor();
  const finished = p.waitForEvent("requestfinished", (r) =>
    r.url().endsWith("/E1743.png"),
  );
  await delayed.fulfill(loadCards.picture);
  await finished;
  await p.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  assert.equal(await img.count(), 1);
  await p.evaluate(() => manual.setConfig({ device: "c" }));
  assert.equal(await p.locator("header.header > svg").count(), 1);
});

test("profile namespaces, client/server clusters and Green Power roles stay separate", async (t) => {
  const p = await setup(t);
  const result = await p.evaluate(async () => {
    const { endpointGroup, endpointName } = await import("/zigbee.js");
    const type = (device_type, profile_id = 0x0104) =>
      endpointGroup({ device_type, profile_id });
    const seq = (start, n, step = 1) =>
      Array.from({ length: n }, (_, i) => start + i * step);
    const dtl = [
      ...seq(0, 14),
      ...seq(0x50, 4),
      ...seq(0x100, 15),
      ...seq(0x200, 4),
      ...seq(0x300, 7),
      0x308,
      ...seq(0x400, 4),
      ...seq(0x800, 6, 16),
    ];
    const legacy = [0, 16, 256, 272, 512, 528, 544, ...seq(0x800, 6, 16)];
    return [
      dtl.map((id) => type(id)),
      legacy.map((id) => type(id, 0xc05e)),
      seq(0x60, 7).map((id) => type(id, 0xa1e0)),
      [
        type(0),
        type(0, 0xc05e),
        type(0x307),
        type(0x308),
        type(0, 123),
        ...[0x0104, 0xc05e].map((profile_id) =>
          endpointName({ profile_id, device_type: 0x0100 }, (_, en) => en),
        ),
        ...["in", "out"].map((dir) =>
          endpointGroup({
            profile_id: "0x0104",
            device_type: 65535,
            [dir + "_clusters"]: ["0x0006"],
          }),
        ),
      ],
    ];
  });
  assert.equal(result[0].length, 55);
  assert.equal(result[1].length, 13);
  assert.deepEqual(
    result[0],
    [
      "remote remote outlet outlet remote infrastructure remote mixed infrastructure outlet security remote sensor meter",
      "infrastructure outlet mixed meter",
      "light light light remote remote remote sensor sensor light light outlet outlet light light sensor",
      "cover remote cover remote",
      "climate climate sensor pump remote sensor pump fan",
      "security security zone security",
      "remote remote remote remote infrastructure remote",
    ]
      .join(" ")
      .split(" "),
  );
  assert.deepEqual(
    result[1],
    "light outlet light outlet light light light remote remote remote remote infrastructure remote".split(
      " ",
    ),
  );
  assert.deepEqual(result[2], Array(7).fill(null));
  assert.deepEqual(result[3], [
    "remote",
    "light",
    "climate",
    "fan",
    "unknown",
    "On/off light",
    "Dimmable light",
    "outlet",
    "remote",
  ]);
});

test("one physical card combines independent light controls, measurements and only owned entities", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    const d = add("a", "阅读灯", "L-200");
    d.signature.endpoints = {
      1: { profile_id: "0x0104", device_type: "0x010d" },
      2: { profile_id: "0x0104", device_type: "0x0100" },
      242: { profile_id: 0xa1e0, device_type: 0x61 },
    };
    entry("a", "light.task", "on", "主灯", {
      supported_color_modes: ["color_temp", "xy"],
      brightness: 120,
      color_temp_kelvin: 3500,
      min_color_temp_kelvin: 2200,
      max_color_temp_kelvin: 5000,
      rgb_color: [10, 20, 30],
      supported_features: 4,
      effect_list: ["Pulse", "None"],
      effect: "None",
    });
    entry("a", "light.simple", "off", "夜灯", {
      supported_color_modes: ["onoff"],
    });
    entry("a", "sensor.desk", "28", "温度", {
      device_class: "temperature",
      unit_of_measurement: "°C",
    });
    entry(
      "a",
      "switch.cfg",
      "off",
      "恢复供电",
      {},
      { entity_category: "config" },
    );
    entry("a", "switch.fake", "off", "Wrong", {}, { platform: "mqtt" });
    entry(
      "a",
      "switch.disabled",
      "on",
      "Disabled",
      {},
      { disabled_by: "user" },
    );
    refresh();
  });
  await p.locator("#scope").selectOption("all");
  assert.equal(await p.locator("ha-card").count(), 1);
  assert.equal(await p.locator(".entity").count(), 4);
  assert.equal(await p.locator(".toggle:visible").count(), 2);
  assert.equal(
    await p.locator('[data-entity="light.simple"] input').count(),
    0,
  );
  const kelvin = p.locator('[data-control="color_temp_kelvin"]');
  assert.equal(await kelvin.getAttribute("min"), "2200");
  assert.equal(await kelvin.getAttribute("max"), "5000");
  assert.match(await p.locator("#main").innerText(), /28 °C/);
  const set = async (key, value) =>
    p.locator('[data-control="' + key + '"]').evaluate((input, v) => {
      input.value = v;
      input.dispatchEvent(new Event("change"));
    }, value);
  await set("brightness_pct", "65");
  await set("color_temp_kelvin", "2500");
  await set("rgb_color", "#45a9e6");
  await set("effect", "Pulse");
  await p.locator('[data-entity="light.simple"] .toggle').click();
  assert.deepEqual(await p.evaluate(() => calls.filter(Array.isArray)), [
    ...[
      { brightness_pct: 65 },
      { color_temp_kelvin: 2500 },
      { rgb_color: [69, 169, 230] },
      { effect: "Pulse" },
    ].map((x) => ["light", "turn_on", { entity_id: "light.task", ...x }]),
    ["light", "turn_on", { entity_id: "light.simple" }],
  ]);
  await p.evaluate(() => {
    window.old = document
      .querySelector("sonoff-toolkit-panel")
      .shadowRoot.querySelector("sonoff-toolkit-devices")
      .cards.get("a")
      .$("input");
    refresh({
      states: {
        ...h.states,
        "light.task": {
          ...h.states["light.task"],
          state: "off",
          attributes: { supported_color_modes: ["brightness"] },
        },
      },
    });
    old.dispatchEvent(new Event("change"));
  });
  assert.equal(await p.locator("#main input:enabled").count(), 0);
  assert.equal(await p.evaluate(() => calls.filter(Array.isArray).length), 5);
});

test("remote-only endpoints use real triggers on demand and filtering follows the signature", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("button", "Wall remote", "X1").signature.endpoints = {
      1: {
        profile_id: "0x0104",
        device_type: "0x0000",
        out_clusters: ["0x0006"],
      },
    };
    add("switch", "Outlet", "X2").signature.endpoints = {
      1: {
        profile_id: "0x0104",
        device_type: "0x0009",
        in_clusters: ["0x0006"],
      },
    };
    entry("switch", "switch.output", "off", "Outlet");
    add("event", "Handheld", "E1", "mqtt");
    entry("event", "event.key", "2025-01-01T00:00:00Z", "Button", {
      event_type: "long_press",
    });
    const ws = h.callWS;
    refresh({
      callWS: async (msg) => {
        if (msg.type !== "device_automation/trigger/list") return ws(msg);
        calls.push(msg);
        return [
          {
            device_id: "button",
            domain: "zha",
            type: "short_press",
            subtype: "key_2",
          },
          { device_id: "button", domain: "mqtt", type: "wrong" },
          { device_id: "switch", domain: "zha", type: "wrong" },
        ];
      },
    });
  });
  await p.locator("#scope").selectOption("all");
  await p.waitForFunction(() => list.cards.get("button").group === "remote");
  assert.deepEqual(await p.evaluate(() => calls), ["zha/devices"]);
  assert.equal(await p.locator(".toggle:visible").count(), 1);
  assert.match(
    await p.locator('[data-entity="event.key"] .info').innerText(),
    /long_press/,
  );
  await p.locator("#category").selectOption("remote");
  assert.equal(await p.locator("ha-card:visible").count(), 2);
  await p.locator("#triggers button:visible").first().click();
  assert.equal(
    await p.locator("#triggers span").innerText(),
    "key_2 · short_press",
  );
  assert.deepEqual(await p.evaluate(() => calls[1]), {
    type: "device_automation/trigger/list",
    device_id: "button",
  });
});

test("MQTT blinds, fans and thermostats respect each entity's capabilities and native safety dialogs", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    for (const id of ["room", "entrance", "devices"])
      add(id, id, "Model", "mqtt");
    entry("room", "cover.blinds", "open", "Blinds", {
      device_class: "blind",
      supported_features: 1 | 4 | 8 | 128,
      current_position: 90,
      current_tilt_position: 20,
    });
    entry("room", "fan.purifier", "on", "Purifier", {
      supported_features: 1 | 2 | 8 | 16 | 32,
      oscillating: false,
      percentage: 25,
      percentage_step: 25,
      preset_modes: ["auto", "turbo"],
      preset_mode: "auto",
    });
    entry("room", "climate.hvac", "heat", "AC", {
      current_temperature: 19,
      temperature: 21,
      supported_features: 1,
      target_temp_step: 0.5,
      min_temp: 16,
      max_temp: 28,
    });
    entry("entrance", "cover.garage", "closed", "Garage", {
      device_class: "garage",
      supported_features: 255,
    });
    entry("entrance", "lock.entry", "locked", "Lock");
    entry("entrance", "alarm_control_panel.home", "disarmed", "Home");
    entry("entrance", "siren.bell", "off", "Bell");
    entry(
      "entrance",
      "switch.siren",
      "off",
      "Siren",
      { device_class: "switch" },
      { translation_key: "alarm_active" },
    );
    entry("entrance", "valve.water", "open", "Water");
    entry("devices", "switch.one", "off", "Outlet 1", {
      device_class: "outlet",
    });
    entry("devices", "switch.two", "on", "Outlet 2", {
      device_class: "outlet",
    });
    entry("devices", "sensor.energy", "2.71", "Total", {
      device_class: "energy",
      unit_of_measurement: "kWh",
    });
    document.addEventListener("hass-more-info", (e) =>
      calls.push(e.detail.entityId),
    );
    refresh({ language: "en", config: { unit_system: { temperature: "°C" } } });
  });
  await p.locator("#scope").selectOption("other");
  assert.equal(await p.locator("#binding:visible").count(), 0);
  assert.equal(await p.locator(".toggle:visible").count(), 3);
  assert.equal(await p.locator('[data-control="close_cover"]').count(), 0);
  assert.match(
    await p.locator('[data-entity="sensor.energy"]').innerText(),
    /2.71 kWh/,
  );
  assert.deepEqual(await p.evaluate(() => calls), []);
  await p.locator('[data-control="stop_cover"]').click();
  for (const [key, val] of [
    ["position", "85"],
    ["tilt_position", "60"],
    ["temperature", "21.5"],
    ["percentage", "50"],
  ]) {
    await p.locator('[data-control="' + key + '"]').evaluate((input, v) => {
      input.value = v;
      input.dispatchEvent(new Event("change"));
    }, val);
  }
  await p.locator('[data-control="preset_mode"]').selectOption("turbo");
  await p.locator('[data-control="oscillating"]').selectOption("true");
  await p.locator('[data-entity="switch.two"] .toggle').click();
  await p.locator('[data-entity="lock.entry"] .info').click();
  assert.deepEqual(await p.evaluate(() => calls), [
    ["cover", "stop_cover", { entity_id: "cover.blinds" }],
    [
      "cover",
      "set_cover_position",
      { entity_id: "cover.blinds", position: 85 },
    ],
    [
      "cover",
      "set_cover_tilt_position",
      { entity_id: "cover.blinds", tilt_position: 60 },
    ],
    [
      "climate",
      "set_temperature",
      { entity_id: "climate.hvac", temperature: 21.5 },
    ],
    ["fan", "set_percentage", { entity_id: "fan.purifier", percentage: 50 }],
    [
      "fan",
      "set_preset_mode",
      { entity_id: "fan.purifier", preset_mode: "turbo" },
    ],
    ["fan", "oscillate", { entity_id: "fan.purifier", oscillating: true }],
    ["switch", "turn_off", { entity_id: "switch.two" }],
    "lock.entry",
  ]);
});

test("dashboard editor, previews, restricted accounts, cached profile failures and reconnect", async (t) => {
  const p = await setup(t);
  const config = await p.evaluate(() => {
    add("d", "Remote", "A");
    add("hub", "Coordinator", "B");
    h.devices.d.via_device_id = "hub";
    entry("d", "light.lamp", "on", "Lamp", {
      supported_color_modes: ["brightness"],
      brightness: 63,
    });
    refresh({
      callWS: async (msg) => {
        calls.push(msg.type);
        throw Error("no data");
      },
    });
    window.auto = document.createElement("sonoff-toolkit-devices");
    const editor = auto.constructor.getConfigElement();
    editor.setConfig({ type: "custom:sonoff-toolkit-devices", title: "Saved" });
    editor.hass = h;
    let config;
    editor.addEventListener(
      "config-changed",
      (ev) => (config = ev.detail.config),
    );
    editor.select.value = "other";
    editor.select.dispatchEvent(new Event("change"));
    auto.setConfig(config);
    auto.preview = true;
    auto.hass = h;
    document.body.append(auto);
    return config;
  });
  assert.deepEqual(config, {
    scope: "other",
    title: "Saved",
    type: "custom:sonoff-toolkit-devices",
  });
  assert.equal(await p.locator("ha-card").count(), 1);
  assert.equal(await p.locator(".entity :enabled").count(), 0);
  assert.deepEqual(await p.evaluate(() => calls), []);
  await p.evaluate(() => {
    auto.preview = false;
    auto.hass = { ...h, user: { id: "b", is_admin: false } };
  });
  assert.equal(await p.locator(".entity .info:enabled").count(), 1);
  assert.equal(await p.locator(".toggle:visible").count(), 0);
  assert.equal(await p.locator("#manage:visible").count(), 0);
  await p.evaluate(() => {
    auto.hass = h;
    auto.hass = { ...h };
    auto.hass = { ...h };
  });
  assert.deepEqual(await p.evaluate(() => calls), ["zha/devices"]);
  await p.evaluate(() => {
    h.connection.connected = false;
    auto.hass = { ...h };
  });
  assert.equal(await p.locator(".entity :enabled").count(), 0);
  await p.evaluate(() => {
    h.connection.connected = true;
    auto.hass = { ...h };
  });
  assert.equal(await p.locator(".toggle:enabled").count(), 1);
  assert.deepEqual(await p.evaluate(() => calls), [
    "zha/devices",
    "zha/devices",
  ]);
});

test("membership changes and ownership changes invalidate old controls and pending service calls", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("lamp", "Lamp", "D");
    entry("lamp", "light.x", "on", "Desk", {
      brightness: 200,
      supported_color_modes: ["brightness"],
    });
    h.connection.subscribeMessage = async (cb) => {
      window.membership = cb;
      cb([]);
      return () => {};
    };
    refresh({
      callService: (...args) => {
        calls.push(args);
        return new Promise((resolve, reject) => (window.fail = reject));
      },
    });
  });
  await p.locator("#scope").selectOption("other");
  await p.locator(".toggle:visible").click();
  assert.equal(await p.locator(".entity input:enabled").count(), 0);
  await p.evaluate(() => {
    window.detached = list.cards.get("lamp").$(".toggle");
    refresh({
      states: { "light.x": { ...h.states["light.x"], state: "unavailable" } },
    });
  });
  assert.equal(await p.locator("ha-card").count(), 1);
  assert.equal(await p.locator(".entity :enabled").count(), 0);
  await p.evaluate(() => membership(["lamp"]));
  assert.equal(await p.locator("ha-card").count(), 0);
  await p.evaluate(() => {
    membership([]);
    refresh({ states: { "light.x": { ...h.states["light.x"], state: "on" } } });
    detached.click();
    fail(Error("old request"));
  });
  assert.equal(await p.locator(".problem:visible").count(), 0);
  assert.equal(await p.locator(".toggle:enabled").count(), 1);
  await p.evaluate(() => {
    const stale = list.cards.get("lamp").$(".toggle");
    refresh({
      entities: {
        "light.x": { ...h.entities["light.x"], device_id: "new-device" },
      },
    });
    stale.click();
  });
  assert.equal(await p.locator(".entity").count(), 0);
  assert.equal(await p.evaluate(() => calls.filter(Array.isArray).length), 1);
  await p.evaluate(() => refresh({ devices: {} }));
  assert.equal(await p.locator("ha-card").count(), 0);
});

test("wide and narrow layouts, multilingual labels, family filtering and missing device metadata", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("light", "阅读灯", "L-200", "zha", "Example");
    add("plug", "书桌插座", "P-10", "mqtt", "Example");
    add("cover", "客厅百叶窗", "C-12", "zha", "Example");
    add("air", "室内环境", "A-30", "mqtt", "Example");
    add("dial", "床头遥控器", "Remote", "mqtt", "Example");
    add("door", "入户门锁", "Lock", "zha", "Example");
    h.areas = {
      room: { name: "书房" },
      lounge: { name: "客厅" },
      hall: { name: "玄关" },
      bed: { name: "卧室" },
    };
    for (const [id, d] of Object.entries(h.devices))
      d.area_id =
        { door: "hall", dial: "bed", air: "lounge", cover: "lounge" }[id] ||
        "room";
    entry("light", "light.task", "on", "主灯", {
      supported_color_modes: ["color_temp", "xy"],
      brightness: 180,
      color_temp_kelvin: 3500,
      min_color_temp_kelvin: 2200,
      max_color_temp_kelvin: 6500,
      rgb_color: [255, 207, 145],
      supported_features: 4,
      effect_list: ["阅读", "日落"],
      effect: "阅读",
    });
    entry("plug", "switch.left", "on", "台灯", { device_class: "outlet" });
    entry("plug", "switch.right", "off", "显示器", { device_class: "outlet" });
    entry("plug", "sensor.power", "36.2", "实时功率", {
      device_class: "power",
      unit_of_measurement: "W",
    });
    entry("plug", "sensor.energy", "1.32", "累计用电", {
      device_class: "energy",
      unit_of_measurement: "kWh",
    });
    entry("air", "sensor.temp", "24.5", "室温", {
      device_class: "temperature",
      unit_of_measurement: "°C",
    });
    entry("air", "sensor.humidity", "56", "相对湿度", {
      device_class: "humidity",
      unit_of_measurement: "%",
    });
    entry("air", "sensor.co2", "608", "二氧化碳", {
      device_class: "carbon_dioxide",
      unit_of_measurement: "ppm",
    });
    entry("cover", "cover.blinds", "open", "百叶窗", {
      device_class: "blind",
      supported_features: 1 | 2 | 4 | 8 | 128,
      current_position: 70,
      current_tilt_position: 40,
    });
    entry("dial", "event.click", "2025-01-01T00:00:00Z", "最近按键", {
      event_type: "double_press",
    });
    entry(
      "dial",
      "sensor.battery",
      "88",
      "电量",
      { device_class: "battery", unit_of_measurement: "%" },
      { entity_category: "diagnostic" },
    );
    entry("door", "lock.front", "locked", "门锁");
    entry("door", "binary_sensor.alarm", "off", "防拆", {
      device_class: "tamper",
    });
    h.devices.door.sw_version = null;
    refresh({ formatEntityState: (e) => ({ locked: "已锁定" })[e.state] });
  });
  await p.locator("#scope").selectOption("other");
  assert.equal(await p.locator("ha-card:visible").count(), 6);
  assert.equal(
    await p.evaluate(() => list.cards.get("door").$("#firmware").textContent),
    "—",
  );
  const capture = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    await p.waitForFunction(() =>
      [...list.cards.values()].every((c) => c.style.gridRowEnd),
    );
    const bad = await p.evaluate(() =>
      [...list.cards.values()]
        .filter((c) => {
          const card = c.$("ha-card");
          return (
            card.scrollWidth > card.clientWidth + 1 ||
            [
              ...card.querySelectorAll(
                ".entity, header, .extras, .body, .metrics",
              ),
            ].some(
              (el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1,
            )
          );
        })
        .map((c) => c.deviceId),
    );
    assert.deepEqual(bad, []);
    if (process.env.TOOLKIT_SCREENSHOTS)
      await p.screenshot({
        path: process.env.TOOLKIT_SCREENSHOTS + "/" + name + ".png",
        fullPage: true,
      });
  };
  await capture("zigbee-desktop-zh");
  await p.locator("#category").selectOption("light");
  assert.equal(await p.locator("ha-card:visible").count(), 1);
  await p.setViewportSize({ width: 360, height: 900 });
  await p.evaluate(() => {
    document.body.style.cssText +=
      ";--card-background-color:#192433;--primary-background-color:#111926;--primary-text-color:#edf2f8;--secondary-text-color:#adbed0;--divider-color:#36495e;--primary-color:#66b5ed;color-scheme:dark";
  });
  await capture("zigbee-mobile-dark");
  await p.locator("#reset").click();
  await p.setViewportSize({ width: 280, height: 800 });
  await p.evaluate(() => {
    refresh({
      language: "en",
      devices: {
        ...h.devices,
        light: {
          ...h.devices.light,
          name_by_user: "AnExtremelyLongDeviceLabelWithoutSpaces",
        },
        dial: { ...h.devices.dial, model: null, manufacturer: null },
      },
    });
  });
  await capture("zigbee-narrow-en");
  await p.evaluate(() => refresh({ language: "es" }));
  assert.equal(
    await p.locator("#scope option:checked").textContent(),
    "Otras marcas",
  );
  assert.deepEqual(await p.evaluate(() => calls.filter(Array.isArray)), []);
});

test("manual card rejects stale drafts, missing values, hidden entities and out-of-range writes", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("a", "Same name", "Model", "mqtt");
    add("b", "Same name", "Model", "mqtt");
    h.devices.b.identifiers = [["mqtt", "zigbee2mqtt_0x1000000011000001"]];
    for (const id of ["a", "b"]) {
      entry(id, "light." + id, "on", "Lamp", {
        supported_color_modes: ["color_temp", "hs"],
        min_color_temp_kelvin: id === "a" ? 1800 : 2400,
        max_color_temp_kelvin: id === "a" ? 6500 : 4200,
        brightness: 200,
      });
      entry(
        id,
        "sensor.secret_" + id,
        "20",
        "Hidden",
        { device_class: "battery" },
        { hidden_by: "user" },
      );
    }
    refresh();
    window.manual = document.createElement("sonoff-toolkit-entities-card");
    manual.setConfig({ device: "a" });
    manual.hass = h;
    document.body.append(manual);
    window.oldSlider = manual.$("input[type=range]");
    window.oldCode = manual.$(".identity").textContent;
  });
  assert.equal(await p.locator('[data-metric="battery"]:visible').count(), 0);
  const field = p.locator('input[data-control="color_temp_kelvin"]');
  assert.equal(await field.inputValue(), "");
  await field.fill("4100");
  await p.evaluate(() => {
    manual.setConfig({ device: "b" });
    oldSlider.dispatchEvent(new Event("change"));
  });
  assert.ok(
    await p.evaluate(() => oldCode !== manual.$(".identity").textContent),
  );
  assert.equal(await field.inputValue(), "");
  assert.equal(await field.getAttribute("max"), "4200");
  await field.fill("6000");
  await p.locator(".extras button").click();
  assert.deepEqual(await p.evaluate(() => calls), []);
  await field.fill("2550");
  await p.locator(".extras button").click();
  assert.deepEqual(await p.evaluate(() => calls), [
    ["light", "turn_on", { entity_id: "light.b", color_temp_kelvin: 2550 }],
  ]);
  await p.evaluate(() => {
    const stale = manual.$("input[type=range]");
    manual.hass = { ...h, user: { id: "a", is_admin: false } };
    stale.dispatchEvent(new Event("change"));
  });
  assert.equal(await p.locator(".extras input").count(), 0);
  assert.equal(await p.evaluate(() => calls.length), 1);
});

test("a service timeout cannot resend a command or claim success", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("test", "Lamp", "D", "mqtt");
    entry("test", "light.led", "off", "LED", {
      supported_color_modes: ["onoff"],
    });
    const original = window.setTimeout;
    window.setTimeout = (fn, ms, ...args) =>
      ms === 15000 ? original(fn, 1) : original(fn, ms, ...args);
    refresh({
      callService: (...args) => {
        calls.push(args);
        return new Promise(() => {});
      },
    });
  });
  await p.locator("#scope").selectOption("other");
  await p.locator(".toggle").click();
  await p.locator(".problem").waitFor({ state: "visible" });
  assert.match(await p.locator(".problem").textContent(), /超时/);
  assert.equal(
    await p.locator(".toggle").getAttribute("aria-checked"),
    "false",
  );
  assert.equal(await p.evaluate(() => calls.length), 1);
});

test("multi-gang ZHA outputs stay on the correct parent across registry and channel changes", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    const models = [
      "ZBM5-2C-120",
      "ZBM5-2C-80/86",
      "ZBM5-3C-120",
      "ZBM5-3C-80/86",
      "MINI-ZB2GS",
      "MINI-ZB2GS-L",
      "ZBM5-3C-120",
    ];
    models.forEach((model, n) => {
      const id = "wall" + n;
      const { ieee } = add(id, "Wall " + n, model, "zha", "SONOFF");
      h.devices[id].config_entry_id = "zha-entry";
      for (let ch = 1; ch <= (model.includes("3C") ? 3 : 2); ch++) {
        const cid = id + "_" + ch;
        h.devices[cid] = {
          id: cid,
          parent_device_id: id,
          config_entry_id: "zha-entry",
          name: "Channel " + ch,
          identifiers: [["zha", ieee + "-" + ch]],
        };
        entry(
          cid,
          "switch." + cid,
          "off",
          "Relay",
          { device_class: "switch" },
          { translation_key: "switch" },
        );
      }
    });
    refresh();
  });
  const relay = p.locator('[data-entity="switch.wall2_3"]');
  assert.equal(await p.locator("ha-card").count(), 7);
  assert.equal(await p.locator(".toggle:visible").count(), 17);
  assert.match(await relay.innerText(), /Channel 3/);
  await relay.locator(".toggle").click();
  assert.deepEqual(await p.evaluate(() => calls.filter(Array.isArray)), [
    ["switch", "turn_on", { entity_id: "switch.wall2_3" }],
  ]);
  const targets = await p
    .locator('[data-entity^="switch.wall"]')
    .evaluateAll((rows) => rows.map((r) => r.dataset.entity));
  await p.evaluate(() => (calls.length = 0));
  for (const id of targets)
    await p.locator(`[data-entity="${id}"] .toggle`).click();
  assert.deepEqual(
    await p.evaluate(() => calls.filter(Array.isArray)),
    targets.map((entity_id) => ["switch", "turn_on", { entity_id }]),
  );
  await p.evaluate(() => {
    const devices = { ...h.devices };
    devices.wall2_3 = { ...devices.wall2_3, disabled_by: "user" };
    devices.wall2_2 = { ...devices.wall2_2, parent_device_id: "wall6" };
    devices.wall1_1 = { ...devices.wall1_1, config_entry_id: "previous-entry" };
    delete devices.wall2_1;
    refresh({ devices });
  });
  assert.equal(await p.locator('[data-entity^="switch.wall2_"]').count(), 0);
  assert.equal(await p.locator(".toggle:visible").count(), 13);
  await p.evaluate(() => {
    const { wall6, ...devices } = h.devices;
    refresh({ devices });
  });
  assert.equal(await p.locator('[data-entity^="switch.wall6_"]').count(), 0);
});

test("automation excludes hidden or protected targets and rechecks device roles before saving", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("motion", "Motion", "SNZB-03P", "zha", "SONOFF");
    entry("motion", "binary_sensor.motion", "off", "Motion", {
      device_class: "motion",
    });
    add("pump", "Pump", "Test");
    entry("pump", "valve.water", "open", "Valve");
    entry("pump", "switch.pump", "off", "Pump relay", {
      device_class: "switch",
    });
    add("plug", "Plug", "S40ZBTPB", "zha", "SONOFF");
    entry(
      "plug",
      "switch.child_lock",
      "off",
      "Child Lock",
      { device_class: "switch" },
      { translation_key: "child_lock" },
    );
    entry(
      "plug",
      "switch.hide",
      "off",
      "Hidden",
      { device_class: "switch" },
      { hidden_by: "user" },
    );
    entry("plug", "switch.good", "off", "Outlet", { device_class: "outlet" });
    add("lamp", "Lamp", "Light");
    entry("lamp", "light.desk", "off", "Ordinary light");
    h.callApi = async (...args) => {
      window.post = args;
    };
    refresh();
  });
  const c = p.locator("sonoff-toolkit-snzb03p-card");
  await c.locator("#automation").click();
  assert.deepEqual(
    await c.locator("#actuator option").evaluateAll((nodes) =>
      nodes
        .map((x) => x.value)
        .filter(Boolean)
        .sort(),
    ),
    ["light.desk", "switch.good"],
  );
  await c.locator("#actuator").selectOption("light.desk");
  await c.locator("#transition").selectOption("on");
  await c.locator("#action").selectOption("turn_on");
  await c.locator("#create").click();
  await p.evaluate(() => {
    window.h = { ...h, entities: { ...h.entities }, states: { ...h.states } };
    entry("lamp", "lock.new", "locked", "Lock");
    refresh();
  });
  await c.locator("#confirm").click();
  assert.equal(await p.evaluate(() => !!window.post), false);
  assert.match(await c.locator("#feedback").innerText(), /变化|变更/);
});

test("automation resolves protected ZHA roles even in the default scope and fails closed on missing signatures", async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    add("motion", "Motion", "SNZB-03P", "zha", "SONOFF");
    entry("motion", "binary_sensor.motion", "off", "Motion", {
      device_class: "motion",
    });
    for (const [id, type] of [
      ["pump", 0x0303],
      ["plug", 0x0009],
    ]) {
      add(id, id, "Generic").signature.endpoints = {
        1: { profile_id: 0x0104, device_type: type, input_clusters: [6] },
      };
      entry(id, "switch." + id, "off", id, { device_class: "switch" });
    }
    entry("plug", "light.safe", "on", "Desk");
    refresh();
  });
  const c = p.locator("sonoff-toolkit-snzb03p-card");
  const targets = async () => {
    await c.locator("#automation").click();
    await c.locator("#actuator").waitFor();
    return c.locator("#actuator option").evaluateAll((nodes) =>
      nodes
        .map((x) => x.value)
        .filter(Boolean)
        .sort(),
    );
  };
  assert.deepEqual(await targets(), ["light.safe", "switch.plug"]);
  assert.deepEqual(
    await p.evaluate(() => calls.filter((x) => x === "zha/devices")),
    ["zha/devices"],
  );
  await c.locator("#automation").click();
  await p.evaluate(() => {
    const ws = h.callWS;
    refresh({
      devices: { ...h.devices },
      callWS: async (q) => {
        if (q.type === "zha/devices") throw Error("no signatures");
        return ws(q);
      },
    });
  });
  assert.deepEqual(await targets(), ["light.safe"]);
  await p.locator("#scope").selectOption("all");
  const pump = p.locator('[data-entity="switch.pump"] .toggle');
  await pump.waitFor({ state: "attached" });
  assert.ok(await pump.isHidden());
});
