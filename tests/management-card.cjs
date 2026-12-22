const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const loadCards = require("./load.cjs");

function setup() {
  const devices = {},
    entities = {},
    states = {};
  window.calls = [];
  window.writes = [];
  const rows = [
    "SNZB-06P24",
    "SNZB-06P24",
    "SNZB-09P",
    "Coordinator",
    "SNZT-03P",
  ].map((model, i) => {
    const id = "node" + i,
      ieee = "00:11:22:33:44:55:12:0" + i;
    devices[id] = {
      model,
      id,
      area_id: "lounge",
      manufacturer: "SONOFF",
      config_entry_id: "entry" + i,
      sw_version: "0x00001004",
      identifiers: [[i === 4 ? "matter" : "zha", ieee]],
    };
    const key = i === 2 ? "switch.siren" : "binary_sensor.motion" + i;
    entities[key] = {
      entity_id: key,
      device_id: id,
      platform: i === 4 ? "matter" : "zha",
      translation_key: i === 2 ? "alarm_active" : "occupancy",
    };
    states[key] = {
      entity_id: key,
      state: i ? "off" : "on",
      last_changed: "2026-12-14T08:28:11Z",
      attributes: { friendly_name: "人体存在", device_class: "occupancy" },
    };
    return {
      model,
      ieee,
      device_reg_id: id,
      nwk: i === 3 ? 0 : 0x1234 + i,
      active_coordinator: i === 3,
      manufacturer: "SONOFF",
      manufacturer_code: 0x1286,
      device_type: i === 3 ? "Coordinator" : i === 2 ? "EndDevice" : "Router",
      available: true,
      power_source: "Mains",
      rssi: -58,
      lqi: 0,
      last_seen: "2026-12-14T17:58:32",
      signature: { endpoints: { 1: { input_clusters: [0, 3, 0xfc11] } } },
      quirk_applied: true,
      quirk_class: "CustomDeviceV2",
      neighbors: [],
      routes: [],
    };
  });
  rows[0].neighbors = [
    { ieee: rows[3].ieee, relationship: "Parent", lqi: "208" },
    { ieee: rows[1].ieee, relationship: "Sibling", lqi: "173" },
  ];
  rows[2].neighbors = [
    { ieee: rows[0].ieee, relationship: "Parent", lqi: "190" },
  ];
  rows[0].routes = [
    { dest_nwk: "0x1235", next_hop: "0x0000", route_status: "Active" },
  ];
  window.h = {
    devices,
    entities,
    states,
    language: "zh-Hans",
    areas: { lounge: { name: "客厅" } },
    user: { id: "admin", is_admin: true },
    connection: {
      connected: true,
      subscribeMessage: async (cb, msg) => {
        if (msg.type === "sonoff_toolkit/departures") {
          window.depart = cb;
          cb([]);
          return () => {};
        }
        if (msg.type !== "zha/devices/reconfigure") throw Error(msg.type);
        writes.push(msg);
        return () => {
          window.stopped = true;
        };
      },
    },
    callWS: async (q) => {
      calls.push(q);
      switch (q.type) {
        case "sonoff_toolkit/check_attribute":
          if (q.attribute == null) return { writable: [19] };
          return { valid: q.attribute === 19 && q.value <= 255 };
        case "zha/device":
          if (window.offline) return { ...rows[0], available: false };
          return window.mismatch
            ? rows[1]
            : rows.find((r) => q.ieee === r.ieee);
        case "zha/devices":
          return rows
            .slice(0, 4)
            .filter((r) => !window.nodeGone || r.device_reg_id !== "node0");
        case "config/device_registry/list":
          return Object.values(h.devices);
        case "config/entity_registry/list":
          if (window.registryFailed) throw Error("Registry unavailable");
          return Object.values(h.entities).concat(window.extraEntries || []);
        case "search/related":
          return { automation: window.related?.[q.item_id] || [] };
        case "zha/devices/clusters":
          return [
            { endpoint_id: 1, id: 3, name: "Identify", type: "out" },
            { endpoint_id: 1, id: 0, name: "Basic", type: "in" },
            { endpoint_id: 2, id: 0xfc11, name: "Manufacturer", type: "in" },
          ];
        case "zha/devices/clusters/attributes":
          if (q.cluster_id === 3) return [{ id: 0, name: "identify_time" }];
          if (q.cluster_id === 0xfc11)
            return [{ id: 17, name: "custom_setting" }];
          return [
            { id: 0, name: "zcl_version" },
            { id: 5, name: "model" },
            { id: 19, name: "alarm_mask" },
          ];
        case "zha/devices/clusters/attributes/value":
          if (window.slow)
            return new Promise((resolve) => (window.finishRead = resolve));
          return window.value ?? "SNZB-06P24";
        case "zha/devices/clusters/commands":
          return [
            {
              id: 0,
              type: "server",
              name: "identify",
              schema: [
                {
                  name: "identify_time",
                  type: "integer",
                  valueMin: 0,
                  valueMax: 65535,
                  required: true,
                },
              ],
            },
          ];
        case "logbook/get_events":
          return [
            {
              entity_id: "binary_sensor.motion0",
              when: 1797223980,
              state: "on",
            },
            { entity_id: "switch.siren", state: "other" },
            {
              entity_id: "binary_sensor.motion0",
              when: 1797224000,
              state: "off",
            },
          ];
        case "config/device_registry/remove":
          writes.push(q);
          return {};
        default:
          throw Error(q.type);
      }
    },
    callApi: async (method, path) => {
      calls.push({ method, path });
      return { data: "test" };
    },
    callService: async (...args) => {
      if (window.reject) throw Error("Rejected");
      writes.push(args);
    },
  };
  window.panel = document.createElement("sonoff-toolkit-panel");
  document.body.append(panel);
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
  const page = await browser.newPage({
    viewport: { width: 1190, height: 950 },
  });
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await loadCards(page);
  await page.addStyleTag({
    content:
      "body{margin:0;background:#f4f7fa;font-family:system-ui}ha-card{border-radius:16px;border:1px solid #dbe5ec}",
  });
  await page.evaluate(setup);
  return page;
}
const target = "00:11:22:33:44:55:12:00";
const current = (p) =>
  p.locator("sonoff-toolkit-panel sonoff-toolkit-snzb06p24-card").first();
const writes = (p) => p.evaluate(() => writes);
async function open(p) {
  const c = current(p);
  await c.locator("#manage").click();
  const dialog = c.locator("sonoff-toolkit-manager dialog");
  await dialog.locator(".summary").waitFor();
  return dialog;
}
test("admin management is on demand, device-scoped, localized and mobile friendly", async (t) => {
  const p = await demo(t);
  assert.deepEqual(await p.evaluate(() => calls), []);
  const d = await open(p);
  assert.match(await d.innerText(), /-58 dBm/);
  assert.equal(await d.locator(".summary b").nth(1).innerText(), "0");
  await d.locator("#signature summary").click();
  assert.match(await d.innerText(), /CustomDeviceV2/);
  await d.locator("#tab-activity").click();
  assert.equal(await d.locator(".event").count(), 2);
  assert.match(await d.locator(".event").first().innerText(), /off/);
  assert.deepEqual(await p.evaluate(() => calls.at(-1).device_ids), ["node0"]);
  await p.setViewportSize({ width: 320, height: 660 });
  for (const page of [
    "overview",
    "activity",
    "clusters",
    "network",
    "maintenance",
  ]) {
    await d.locator("#tab-" + page).click();
    assert.ok(
      await d.evaluate(
        (node) =>
          node.scrollWidth <= node.clientWidth + 1 &&
          node.querySelector("main").scrollWidth <=
            node.querySelector("main").clientWidth + 1,
      ),
    );
  }
  await d.locator("#close").click();
  await p.evaluate(() => refresh({ language: "en" }));
  const matter = p.locator("sonoff-toolkit-snzt03p-card");
  await matter.locator("#manage").click();
  assert.equal(await matter.locator("#tab-clusters").count(), 0);
  assert.equal(await matter.locator("#tab-network").count(), 0);
  assert.equal(await matter.locator("#tab-bindings").count(), 0);
  await matter.locator("#tab-maintenance").click();
  assert.equal(await matter.locator("#permit").count(), 0);
  assert.equal(await matter.locator("#delete").innerText(), "Remove device");
  await p.evaluate(() => refresh({ user: { is_admin: false } }));
  assert.equal(await p.locator("dialog[open]").count(), 0);
  assert.equal(await p.locator("#manage:visible").count(), 0);
  assert.deepEqual(await writes(p), []);
});
test("Basic cluster and manufacturer override, safe read, write review and explicit verification", async (t) => {
  const p = await demo(t),
    d = await open(p);
  await d.locator("#tab-clusters").click();
  assert.equal(await d.locator("#cluster").inputValue(), "1");
  await d.locator("#read").click();
  assert.equal(await d.locator("#read-value strong").innerText(), "SNZB-06P24");
  assert.deepEqual(await p.evaluate(() => calls.at(-1)), {
    type: "zha/devices/clusters/attributes/value",
    ieee: target,
    cluster_id: 0,
    cluster_type: "in",
    endpoint_id: 1,
    attribute: 5,
  });
  await d.locator("#filter").fill("0x0013");
  await d.locator("#manufacturer").fill("0x10000");
  await d.locator("#read").click();
  await d.locator("#notice[role=alert]").waitFor();
  await d.locator("#manufacturer").fill("0x1286");
  await d.locator("summary").click();
  await d.locator("#value").fill("0x02");
  await d.locator("#write").click();
  assert.match(await d.locator("aside").innerText(), /alarm_mask/);
  await d.locator("#cancel-action").click();
  assert.deepEqual(await writes(p), []);
  await d.locator("#write").click();
  await d.locator("#confirm-action").click();
  assert.deepEqual(await writes(p), [
    [
      "zha",
      "set_zigbee_cluster_attribute",
      {
        ieee: target,
        cluster_id: 0,
        cluster_type: "in",
        endpoint_id: 1,
        attribute: 19,
        manufacturer: 0x1286,
        value: 2,
      },
    ],
  ]);
  assert.match(await d.locator("#notice").innerText(), /核对/);
  await p.evaluate(() => (window.value = "None"));
  await d.locator("#read").click();
  await d.locator("#notice[role=alert]").waitFor();
  assert.equal(await d.locator("#read-value strong").count(), 0);
  await p.evaluate(() => (window.slow = true));
  await d.locator("#read").click();
  await d.locator("#cluster").selectOption("2");
  await p.evaluate(() => window.finishRead("stale"));
  assert.doesNotMatch(await d.innerText(), /stale/);
  assert.equal(await d.locator("#manufacturer").inputValue(), "");
});
test("read-only, out-of-range and offline writes stop before the ZHA service", async (t) => {
  const p = await demo(t),
    d = await open(p);
  await d.locator("#tab-clusters").click();
  await d.locator("#read").waitFor();
  assert.equal(await d.locator("#write").count(), 0, "model is read-only");
  for (const [term, value] of [
    ["alarm_mask", "256"],
    ["alarm_mask", "2"],
  ]) {
    await d.locator("#filter").fill(term);
    if (value === "2")
      await p.evaluate(() => {
        window.offline = true;
      });
    if (!(await d.locator("#value").isVisible()))
      await d.locator("summary").click();
    await d.locator("#value").fill(value);
    await d.locator("#write").click();
    await d.locator("#confirm-action").click();
    await d.locator("#confirm-action").waitFor({ state: "hidden" });
    assert.deepEqual(await writes(p), []);
    assert.equal(await d.locator("#notice").getAttribute("role"), "alert");
  }
});

test("cluster commands and writes cannot cross devices or survive departure", async (t) => {
  const p = await demo(t),
    d = await open(p);
  await d.locator("#tab-clusters").click();
  await d.locator("#cluster").selectOption("0");
  await d.locator("#mode").selectOption("commands");
  await d.locator("#item").selectOption("0");
  await d.locator("#arg-0").fill("65536");
  await d.locator("#send-command").click();
  await d.locator("#notice[role=alert]").waitFor();
  assert.deepEqual(await writes(p), []);
  await d.locator("#arg-0").fill("8");
  await d.locator("#send-command").click();
  await p.evaluate(() => (window.mismatch = true));
  await d.locator("#confirm-action").click();
  await d.locator("#notice[role=alert]").waitFor();
  assert.deepEqual(await writes(p), []);
  await p.evaluate(() => (window.mismatch = false));
  await d.locator("#send-command").click();
  await d.locator("#confirm-action").click();
  assert.deepEqual(await writes(p), [
    [
      "zha",
      "issue_zigbee_cluster_command",
      {
        ieee: target,
        cluster_id: 3,
        cluster_type: "out",
        endpoint_id: 1,
        command: 0,
        command_type: "server",
        params: { identify_time: 8 },
      },
    ],
  ]);
  await d.locator("#send-command").click();
  await p.evaluate(() => depart(["node0"]));
  assert.equal(await p.locator("sonoff-toolkit-manager").count(), 0);
  assert.equal((await writes(p)).length, 1);
});
test("viewing another neighbor never retargets maintenance, removal requires exact identity", async (t) => {
  const p = await demo(t),
    d = await open(p);
  await d.locator("#tab-network").click();
  assert.equal(await d.locator(".leaf").count(), 3);
  assert.match(await d.innerText(), /对端记录/);
  assert.equal(await d.locator(".viewport [role=button]").count(), 4);
  assert.equal(await d.locator(".viewport path").count(), 3);
  await d.locator(".viewport [role=button]").nth(3).click();
  assert.equal(
    await d.locator("#focus").inputValue(),
    "00:11:22:33:44:55:12:02",
  );
  await d.locator("#tab-maintenance").click();
  const download = p.waitForEvent("download");
  await d.locator("#diagnostics").click();
  assert.match((await download).suggestedFilename(), /551200/);
  assert.equal(
    await p.evaluate(() => calls.at(-1).path),
    "diagnostics/config_entry/entry0/device/node0",
  );
  for (const id of ["reconfigure", "permit"]) {
    await d.locator("#" + id).click();
    await d.locator("#confirm-action").click();
  }
  assert.deepEqual(await writes(p), [
    { type: "zha/devices/reconfigure", ieee: target },
    ["zha", "permit", { ieee: target, duration: 180 }],
  ]);
  assert.ok(await p.evaluate(() => window.stopped));
  await d.locator("#delete").click();
  await d.locator("#verify-id").fill("551202");
  assert.ok(await d.locator("#confirm-action").isDisabled());
  await d.locator("#verify-id").fill("551200");
  await p.evaluate(() => (window.reject = true));
  await d.locator("#confirm-action").click();
  await d.locator("#notice[role=alert]").waitFor();
  assert.equal((await writes(p)).length, 2);
  await p.evaluate(() => (window.reject = false));
  await d.locator("#delete").click();
  await d.locator("#verify-id").fill("551200");
  await d.locator("#confirm-action").click();
  assert.deepEqual((await writes(p)).at(-1), [
    "zha",
    "remove",
    { ieee: target },
  ]);
  assert.equal(await p.locator("sonoff-toolkit-snzb06p24-card").count(), 2);
});
test("removal tracks ZHA, children and disabled entities beyond the card, preserves foreign entities and rules", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    h.devices.channel = {
      id: "channel",
      parent_device_id: "node0",
      config_entry_id: "entry0",
      name: "Left channel",
      identifiers: [["zha", h.devices.node0.identifiers[0][1] + "-1"]],
    };
    window.extraEntries = [
      {
        id: "disabled",
        entity_id: "sensor.hidden",
        device_id: "channel",
        disabled_by: "user",
        platform: "zha",
      },
      {
        id: "linked",
        entity_id: "sensor.other",
        device_id: "node0",
        platform: "other",
      },
    ];
    window.related = { node0: ["automation.old", "automation.channel"] };
  });
  const d = await open(p);
  await d.locator("#tab-maintenance").click();
  await d.locator("#delete").click();
  const impact = d.locator("#removal-impact");
  await impact.locator("summary").click();
  const text = await impact.innerText();
  for (const ref of [
    "Left channel",
    "binary_sensor.motion0",
    "sensor.hidden",
    "sensor.other",
    "automation.channel",
  ])
    assert.ok(text.includes(ref), text);
  assert.equal(text.match(/automation.old/g)?.length, 1);
  assert.equal(
    await p.evaluate(
      () =>
        calls.find((q) => q.type === "search/related")
          .include_disabled_entities,
    ),
    true,
  );
  await d.locator("#verify-id").fill("551200");
  await d.locator("#confirm-action").click();
  const report = p.locator("sonoff-toolkit-removal section");
  await report.waitFor();
  await p.evaluate(() => {
    const devices = { ...h.devices },
      entities = { ...h.entities };
    delete devices.node0;
    delete devices.channel;
    delete entities["binary_sensor.motion0"];
    extraEntries[1].device_id = null;
    window.h = { ...h, devices, entities };
    panel.hass = h;
  });
  await p.locator("sonoff-toolkit-manager").waitFor({ state: "detached" });
  await report.locator("button.recheck").click();
  assert.match(await report.innerText(), /ZHA.*1.*设备.*0.*实体.*1/);
  assert.match(await report.innerText(), /sensor.hidden/);
  await p.evaluate(() => {
    window.nodeGone = true;
    window.registryFailed = true;
  });
  await report.locator("button.recheck").click();
  assert.match(await report.innerText(), /未能核实/);
  await p.evaluate(() => {
    window.registryFailed = false;
    extraEntries.shift();
  });
  await report.locator("button.recheck").click();
  await report.getByText(/已从 HA 移除/).waitFor();
  assert.match(await report.innerText(), /实物退网/);
  assert.deepEqual(await writes(p), [["zha", "remove", { ieee: target }]]);
  assert.deepEqual(
    await p.evaluate(() => extraEntries.map((e) => e.entity_id)),
    ["sensor.other"],
  );
  await report.locator("button.dismiss").click();
  assert.equal(await report.count(), 0);
});
test("lost removal reply only offers a read-only check and is cleared on disconnect", async (t) => {
  const p = await demo(t);
  const d = await open(p);
  await d.locator("#tab-maintenance").click();
  await d.locator("#delete").click();
  await d.locator("#verify-id").fill("551200");
  await p.evaluate(() => {
    const schedule = window.setTimeout;
    window.setTimeout = (fn, ms, ...args) =>
      schedule(fn, ms === 15000 ? 20 : ms, ...args);
    h.callService = (...args) => {
      writes.push(args);
      return new Promise(() => {});
    };
    const events = new EventTarget();
    h.connection.addEventListener = events.addEventListener.bind(events);
    h.connection.removeEventListener = events.removeEventListener.bind(events);
    window.disconnect = () => events.dispatchEvent(new Event("disconnected"));
  });
  await d.locator("#confirm-action").click();
  const report = p.locator("sonoff-toolkit-removal section");
  await report.getByText(/未收到回执/).waitFor();
  await d.waitFor({ state: "detached" });
  await report.locator("button.recheck").click();
  assert.deepEqual(await writes(p), [["zha", "remove", { ieee: target }]]);
  await p.evaluate(() => disconnect());
  await report.waitFor({ state: "detached" });
});
test("failed registry preflight blocks removal", async (t) => {
  const p = await demo(t);
  const d = await open(p);
  await d.locator("#tab-maintenance").click();
  await p.evaluate(() => (window.registryFailed = true));
  await d.locator("#delete").click();
  await d.locator("#notice[role=alert]").waitFor();
  assert.equal(await d.locator("#verify-id").count(), 0);
  assert.deepEqual(await writes(p), []);
});
test("a manual card in preview, a changed identity and a departure during confirmation never send a request", async (t) => {
  const p = await demo(t);
  const card = p.locator("#standalone");
  await p.evaluate(() => {
    const c = document.createElement("sonoff-toolkit-snzb06p24-card");
    c.id = "standalone";
    c.preview = true;
    c.setConfig({ device: "node0" });
    c.hass = h;
    document.body.append(c);
  });
  assert.ok(await card.locator("#manage").isHidden());
  await card.evaluate((c) => {
    c.preview = false;
  });
  await card.locator("#manage").click();
  await card.locator("#tab-maintenance").click();
  await card.locator("#delete").click();
  await card.evaluate((c) => c.setConfig({ device: "node1" }));
  assert.equal(await card.locator("sonoff-toolkit-manager").count(), 0);
  const d = await open(p);
  await d.locator("#tab-maintenance").click();
  await d.locator("#delete").click();
  await d.locator("#verify-id").fill("551200");
  await p.evaluate(() => {
    const old = h.callWS;
    window.h.callWS = async (msg) => {
      const value = await old(msg);
      return new Promise((done) => (window.reply = () => done(value)));
    };
  });
  await d.locator("#confirm-action").click();
  await p.evaluate(() => {
    depart(["node0"]);
    window.reply();
  });
  assert.equal(await p.locator("sonoff-toolkit-manager").count(), 0);
  assert.deepEqual(await writes(p), []);
});
test("Matter removal stays in HA and end devices cannot open a pairing window", async (t) => {
  const p = await demo(t);
  const siren = p.locator("sonoff-toolkit-snzb09p-card");
  await siren.locator("#manage").click();
  await siren.locator("#tab-maintenance").click();
  await siren.locator("#delete").waitFor();
  assert.equal(await siren.locator("#permit").count(), 0);
  assert.equal(await siren.locator("#stop-permit").count(), 0);
  await siren.locator("#close").click();
  const c = p.locator("sonoff-toolkit-snzt03p-card");
  await c.locator("#manage").click();
  await c.locator("#tab-maintenance").click();
  await c.locator("#delete").click();
  await c.locator("#verify-id").fill("NODE4");
  await c.locator("#confirm-action").click();
  assert.deepEqual(await writes(p), [
    { type: "config/device_registry/remove", device_id: "node4" },
  ]);
});

test("network health distinguishes zero LQI, scoped outage history and observed route changes", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const prev = h.callWS;
    const ref = {
      device_id: "node0",
      platform: "zha",
      translation_key: "lqi",
      entity_id: "sensor.lqi",
    };
    refresh({
      entities: { ...h.entities, "sensor.lqi": ref },
      callWS: async (q) => {
        if (q.type === "history/history_during_period") {
          window.query = q;
          return {
            "sensor.lqi": [
              { s: "0", lu: 12300 },
              { s: "100", lu: 12500 },
            ],
            "binary_sensor.motion0": [
              { s: "on", lu: 12200 },
              { s: "unavailable", lu: 12300 },
              { s: "unavailable", lu: 12400 },
            ],
          };
        }
        const rows = await prev(q);
        if (q.type === "zha/devices" && window.rerouted)
          rows[0].routes[0].next_hop = 123;
        return rows;
      },
    });
  });
  const d = await open(p);
  await d.locator("#tab-health").click();
  await d.locator(".trend svg").waitFor();
  assert.match(await d.innerText(), /LQI · 0 → 100/);
  assert.match(await d.innerText(), /转为不可用 1 次/);
  assert.deepEqual(await p.evaluate(() => query.entity_ids), [
    "sensor.lqi",
    "binary_sensor.motion0",
  ]);
  await p.evaluate(() => (window.rerouted = true));
  await d.locator("#reload").click();
  await d.locator("summary").filter({ hasText: "路由变化 · 1" }).click();
  assert.match(await d.innerText(), /0x007B/);
  if (process.env.TOOLKIT_SCREENSHOTS)
    await d.screenshot({
      path: process.env.TOOLKIT_SCREENSHOTS + "/health.png",
    });
  await d.locator("#clear-routes").click();
  await d.locator("summary").filter({ hasText: "路由变化 · 0" }).waitFor();
  assert.deepEqual(await writes(p), []);
});

async function backupDemo(t) {
  const p = await demo(t);
  await p.evaluate(() => {
    const prev = h.callWS,
      entities = { ...h.entities },
      states = { ...h.states };
    for (let i = 0; i < 2; i++) {
      for (const [name, key, value] of [
        ["number.delay", "pir_o_to_u_delay", i ? "40" : "15"],
        ["switch.zone", "zone_2_enable", i ? "off" : "on"],
      ]) {
        const id = name + i;
        entities[id] = {
          device_id: "node" + i,
          entity_id: id,
          platform: "zha",
          translation_key: key,
        };
        states[id] = {
          entity_id: id,
          state: value,
          attributes: { friendly_name: key, min: 15, max: 50, step: 1 },
        };
      }
    }
    states["automation.rule"] = {
      attributes: { id: "my-rule", friendly_name: "Rule" },
    };
    refresh({
      states,
      entities,
      callWS: async (q) =>
        q.type === "search/related"
          ? { automation: q.item_id === "node1" ? ["automation.rule"] : [] }
          : prev(q),
    });
  });
  const d = await open(p);
  await d.locator("#tab-backup").click();
  return { p, d };
}
test("backup export, same-model diff, source rule review and confirmed scoped restore", async (t) => {
  const { p, d } = await backupDemo(t);
  const download = p.waitForEvent("download");
  await d.locator("#export-settings").click();
  const file = await download;
  const config = JSON.parse(
    require("node:fs").readFileSync(await file.path(), "utf8"),
  );
  assert.deepEqual(config, {
    format: "sonoff-toolkit.settings/1",
    transport: "zha",
    model: "SNZB-06P24",
    settings: { pir_o_to_u_delay: "15", zone_2_enable: "on" },
  });
  await d.locator("#settings-source").selectOption("node1");
  await d.locator("a[href$='my-rule']").waitFor();
  if (process.env.TOOLKIT_SCREENSHOTS)
    await d.screenshot({
      path: process.env.TOOLKIT_SCREENSHOTS + "/restore.png",
    });
  await d.locator("#restore-settings").click();
  assert.deepEqual(await writes(p), []);
  await d.locator("#confirm-action").click();
  await d.locator("#notice").filter({ hasText: "已提交 2" }).waitFor();
  assert.deepEqual(await writes(p), [
    ["number", "set_value", { entity_id: "number.delay0", value: 40 }],
    ["switch", "turn_off", { entity_id: "switch.zone0" }],
  ]);
});
test("local restore rejects foreign model, actions, invalid limits, changed target and partial failures", async (t) => {
  const { p, d } = await backupDemo(t);
  const load = (data) =>
    d.locator("#settings-file").setInputFiles({
      name: "local.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          model: "SNZB-06P24",
          transport: "zha",
          format: "sonoff-toolkit.settings/1",
          ...data,
        }),
      ),
    });
  for (const data of [
    { model: "SNZB-09P", settings: { alarm_active: "on" } },
    { settings: { pir_o_to_u_delay: "51" } },
    { settings: { spatial_learning: "on" } },
    { settings: { zone_2_enable: "off", alarm_active: "on" } },
  ]) {
    await load(data);
    await d.locator("#notice[role=alert]").waitFor();
    assert.equal(await d.locator("#restore-settings").count(), 0);
  }
  await load({ settings: { pir_o_to_u_delay: "25" } });
  await d.locator("#restore-settings").click();
  await p.evaluate(() =>
    refresh({
      states: {
        ...h.states,
        "number.delay0": { ...h.states["number.delay0"], state: "20" },
      },
    }),
  );
  await d.locator("#confirm-action").click();
  await d.locator("#notice[role=alert]").waitFor();
  assert.deepEqual(await writes(p), []);
  await p.evaluate(() =>
    refresh({
      callService: async (...args) => {
        if (args[0] === "switch") throw Error("offline");
        writes.push(args);
      },
    }),
  );
  await load({ settings: { pir_o_to_u_delay: "25", zone_2_enable: "off" } });
  await d.locator("#restore-settings").click();
  await d.locator("#confirm-action").click();
  await d.locator("#notice").filter({ hasText: "已提交 1 项" }).waitFor();
  assert.equal((await writes(p)).length, 1);
  assert.ok(await d.locator("#restore-settings").isDisabled());
});

test("OTA center reports real entity capabilities, progress and history without writes", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const old = h.callWS;
    const id = "update.sensor",
      entity = {
        entity_id: id,
        translation_key: "firmware",
        platform: "zha",
        device_id: "node0",
      };
    refresh({
      entities: { ...h.entities, [id]: entity },
      states: {
        ...h.states,
        [id]: {
          entity_id: id,
          state: "on",
          attributes: {
            device_class: "firmware",
            installed_version: "1.0",
            latest_version: "1.2",
            supported_features: 17,
          },
        },
      },
      callWS: async (q) => {
        if (q.type === "history/history_during_period")
          return {
            [id]: ["0.9", "1.0", "1.0"].map((v, i) => ({
              s: "off",
              lu: 10000 + i,
              a: { installed_version: v },
            })),
          };
        if (q.type === "update/release_notes")
          return {
            release_notes: "<strong>plain text</strong>",
            messages: [{ severity: "warning", message: "Check battery power" }],
          };
        return old(q);
      },
    });
  });
  const center = p.locator("#firmware-center");
  await p.locator("#search").fill("SNZB-09P");
  await center.locator("summary").click();
  assert.match(await center.innerText(), /1 台有更新/);
  await center
    .locator(".firmware-device")
    .filter({ hasText: "有可用更新" })
    .click();
  const d = p.locator("dialog[open]");
  await d.locator("#read-notes-sensor").click();
  assert.match(await d.innerText(), /0.9 → 1.0/);
  assert.match(await d.innerText(), /<strong>plain text/);
  assert.match(await d.innerText(), /Check battery power/);
  await p.evaluate(() => {
    const s = h.states["update.sensor"];
    refresh({
      states: {
        ...h.states,
        "update.sensor": {
          ...s,
          attributes: {
            ...s.attributes,
            in_progress: true,
            update_percentage: 0,
          },
        },
      },
    });
  });
  assert.equal(await d.locator("progress").getAttribute("value"), "0");
  if (process.env.TOOLKIT_SCREENSHOTS)
    await d.screenshot({
      path: process.env.TOOLKIT_SCREENSHOTS + "/firmware.png",
    });
  await p.evaluate(() => refresh({ user: { id: "reader", is_admin: false } }));
  assert.equal(await p.locator("dialog[open]").count(), 0);
  assert.equal(await center.locator("button").count(), 0);
  assert.deepEqual(await writes(p), []);
});

test("siren restoration accepts an idle device only, never starts an alarm", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const id = "number.duration";
    refresh({
      entities: {
        ...h.entities,
        [id]: {
          entity_id: id,
          device_id: "node2",
          platform: "zha",
          translation_key: "alarm_duration",
        },
      },
      states: {
        ...h.states,
        [id]: {
          entity_id: id,
          state: "4",
          attributes: { min: 1, max: 900, step: 1 },
        },
      },
    });
  });
  const c = p.locator("sonoff-toolkit-snzb09p-card");
  await c.locator("#manage").click();
  await c.locator("#tab-backup").click();
  const data = {
    format: "sonoff-toolkit.settings/1",
    model: "SNZB-09P",
    transport: "zha",
    settings: { alarm_duration: "12" },
  };
  await c.locator("#settings-file").setInputFiles({
    name: "settings.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  for (const state of ["on", "unavailable", "off"]) {
    await c.locator("#restore-settings").click();
    await p.evaluate(
      (state) =>
        refresh({
          states: {
            ...h.states,
            "switch.siren": { ...h.states["switch.siren"], state },
          },
        }),
      state,
    );
    await c.locator("#confirm-action").click();
    if (state !== "off") {
      await c.locator("#notice[role=alert]").waitFor();
      assert.deepEqual(await writes(p), []);
    }
  }
  await c.locator("#notice").filter({ hasText: "已提交 1 项" }).waitFor();
  assert.deepEqual(await writes(p), [
    ["number", "set_value", { entity_id: "number.duration", value: 12 }],
  ]);
});

test("only reviewed differences are restored and toggling cannot repeat a finished submission", async (t) => {
  const { p, d } = await backupDemo(t);
  await d.locator("#settings-source").selectOption("node1");
  const delay = d.locator("input[value=pir_o_to_u_delay]"),
    zone = d.locator("input[value=zone_2_enable]");
  await delay.uncheck();
  await zone.uncheck();
  assert.ok(await d.locator("#restore-settings").isDisabled());
  await zone.check();
  await d.locator("#restore-settings").click();
  assert.doesNotMatch(
    await d.locator(".confirm-text").innerText(),
    /pir_o_to_u_delay/,
  );
  await d.locator("#confirm-action").click();
  await d.locator("#notice").filter({ hasText: "已提交 1 项" }).waitFor();
  assert.deepEqual(await writes(p), [
    ["switch", "turn_off", { entity_id: "switch.zone0" }],
  ]);
  assert.ok(await delay.isDisabled());
  assert.ok(await d.locator("#restore-settings").isDisabled());
});

test("removal requires a new confirmation after an impact or registration change", async (t) => {
  const p = await demo(t);
  const d = await open(p);
  await d.locator("#tab-maintenance").click();
  const changes = [
    () => {
      window.related = { node0: ["automation.new"] };
    },
    () => {
      window.related = { node0: ["automation.different"] };
    },
    () => {
      window.extraEntries = [
        {
          device_id: "node0",
          platform: "zha",
          entity_id: "sensor.new",
          disabled_by: "user",
        },
      ];
    },
    () => {
      h.devices.channel = { id: "channel", parent_device_id: "node0" };
    },
    () => {
      h.devices.node0.created_at = 42;
    },
  ];
  for (const change of changes) {
    await d.locator("#delete").click();
    await d.locator("#verify-id").fill("551200");
    await p.evaluate(change);
    await d.locator("#confirm-action").click();
    assert.deepEqual(await writes(p), []);
    await d.locator("#notice[role=alert]").waitFor();
    assert.match(await d.locator("#notice").innerText(), /变化|变更/);
  }
  await d.locator("#delete").click();
  assert.match(
    await d.locator("#removal-impact").textContent(),
    /automation.different/,
  );
  await d.locator("#verify-id").fill("551200");
  await d.locator("#confirm-action").click();
  assert.deepEqual(await writes(p), [["zha", "remove", { ieee: target }]]);
});

test("removal monitor separates new registration from stale records and never sends a second removal", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const original = h.callWS;
    h.callWS = async (q) => {
      const result = await original(q);
      if (q.type !== "zha/devices" || !window.newId) return result;
      return result.map((row) =>
        row.ieee === h.devices[newId].identifiers[0][1]
          ? { ...row, device_reg_id: newId }
          : row,
      );
    };
  });
  const d = await open(p);
  await d.locator("#tab-maintenance").click();
  await d.locator("#delete").click();
  await d.locator("#verify-id").fill("551200");
  await d.locator("#confirm-action").click();
  const report = p.locator("sonoff-toolkit-removal section");
  await report.getByText(/仍待清理/).waitFor();
  await p.evaluate(() => {
    const devices = {
      ...h.devices,
      repaired: { ...h.devices.node0, id: "repaired" },
    };
    const entities = {
      ...h.entities,
      "binary_sensor.new": {
        entity_id: "binary_sensor.new",
        device_id: "repaired",
        platform: "zha",
      },
    };
    window.newId = "repaired";
    delete devices.node0;
    delete entities["binary_sensor.motion0"];
    refresh({ devices, entities });
  });
  await report.locator(".recheck").click();
  await report.getByText(/重新加入|重新配对/).waitFor();
  assert.doesNotMatch(
    await report.innerText(),
    /仍待清理|已从 HA 移除|binary_sensor.new/,
  );
  assert.match(
    await report.locator("a").getAttribute("href"),
    /device\/repaired$/,
  );
  assert.deepEqual(await writes(p), [["zha", "remove", { ieee: target }]]);
});

test("a preserved HA registration ID can be removed and recreated between polls", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    h.connection.subscribeEvents = async (listener, type) => {
      if (type !== "device_registry_updated") throw Error(type);
      window.registryEvent = (action, device_id) =>
        listener({ data: { action, device_id } });
      return () => {
        window.detached = true;
      };
    };
    const original = h.callService;
    h.callService = async (...args) => {
      await original(...args);
      for (const id of ["node1", "node0"]) {
        window.registryEvent?.("remove", id);
        window.registryEvent?.("create", id);
      }
    };
  });
  const d = await open(p);
  await d.locator("#tab-maintenance").click();
  await d.locator("#delete").click();
  await d.locator("#verify-id").fill("551200");
  await d.locator("#confirm-action").click();
  const report = p.locator("sonoff-toolkit-removal section");
  await report.getByText(/重新加入/).waitFor();
  assert.match(
    await report.locator("a").getAttribute("href"),
    /device\/node0$/,
  );
  assert.equal(await p.evaluate(() => window.detached), true);
  assert.deepEqual(await writes(p), [["zha", "remove", { ieee: target }]]);
});

test("a timed out restore stops at the first uncertain write, even after a late reply", async (t) => {
  const { p, d } = await backupDemo(t);
  await p.clock.install();
  await p.evaluate(() =>
    refresh({
      callService: (...args) => {
        writes.push(args);
        return new Promise((resolve) => {
          window.late = resolve;
        });
      },
    }),
  );
  await d.locator("#settings-source").selectOption("node1");
  await d.locator("#restore-settings").click();
  await d.locator("#confirm-action").click();
  await p.waitForFunction(() => writes.length === 1);
  await p.clock.fastForward(16000);
  await d.locator("#notice[role=alert]").waitFor();
  assert.match(await d.locator("#notice").textContent(), /未确认/);
  await p.evaluate(() => late());
  assert.ok(await d.locator("#restore-settings").isDisabled());
  assert.deepEqual(await writes(p), [
    ["number", "set_value", { entity_id: "number.delay0", value: 40 }],
  ]);
});

test("cluster reads and confirmed writes recover from lost replies without repeating", async (t) => {
  const p = await demo(t);
  await p.clock.install();
  await p.evaluate(() => {
    const ws = h.callWS;
    refresh({
      callWS(q) {
        if (q.type === "zha/devices/clusters/attributes/value")
          return new Promise(() => {});
        return ws(q);
      },
      callService(...args) {
        writes.push(args);
        return new Promise(() => {});
      },
    });
  });
  const d = await open(p);
  await d.locator("#tab-clusters").click();
  await d.locator("#filter").fill("0x0013");
  await d.locator("#read").click();
  await p.clock.fastForward(16000);
  assert.ok(await d.locator("#read").isEnabled());
  await d.locator("summary").click();
  await d.locator("#value").fill("2");
  await d.locator("#write").click();
  await d.locator("#confirm-action").click();
  await p.waitForFunction(() => writes.length === 1);
  await p.clock.fastForward(16000);
  await d.locator("#notice[role=alert]").waitFor();
  assert.match(await d.locator("#notice").textContent(), /未确认/);
  assert.ok(await d.locator("#write").isEnabled());
  assert.equal((await writes(p)).length, 1);
});

test("device menu scopes the map, list and confirmed ZHA binding actions to either end of a pair", async (t) => {
  const p = await demo(t);
  await p.evaluate(async () => {
    const ws = h.callWS;
    const [here, other, unrelated, hub] = await ws({ type: "zha/devices" });
    const table = (source, ...targets) => ({
      time: 1770000000,
      rows: targets.map((target) => ({
        source: source.ieee,
        target: target.ieee,
        source_ep: 1,
        target_ep: 2,
        cluster: 6,
        label: "On/Off",
      })),
    });
    const cache = {
      [here.ieee]: table(here, hub),
      [other.ieee]: table(other, here, unrelated),
    };
    refresh({
      callWS: async (q) => {
        if (q.type === "zha/groups") return [];
        if (q.type === "sonoff_toolkit/bindings") {
          calls.push(q);
          return q.ieee ? cache[q.ieee] : cache;
        }
        if (q.type === "zha/devices/bindable")
          return q.ieee === here.ieee ? [other, hub] : [here, unrelated, hub];
        if (["zha/devices/bind", "zha/devices/unbind"].includes(q.type)) {
          writes.push(q);
          cache[q.source_ieee] = q.type.endsWith("/unbind")
            ? table(other, unrelated)
            : table(other, here, unrelated);
          return;
        }
        return ws(q);
      },
    });
  });
  const d = await open(p);
  await d.locator("#tab-bindings").click();
  const view = d.locator("sonoff-toolkit-bindings");
  await view.locator(".vertex.anchor").waitFor();
  assert.equal(await view.locator(".wire").count(), 2);
  assert.equal(await view.locator(".coordinator").count(), 1);
  await view.locator('button[slot="actions"]').click();
  assert.ok(await d.locator("#source").evaluate((el) => el.matches(":focus")));
  assert.equal(await d.locator("#source").inputValue(), target);
  assert.equal(await d.locator("#target option").count(), 2);
  assert.deepEqual(
    await p.evaluate(() =>
      calls.filter((q) => q.type === "sonoff_toolkit/bindings" && q.ieee),
    ),
    [],
  );
  await view.locator("#list-mode").click();
  await view.locator("select").selectOption("in");
  assert.equal(await view.locator("article").count(), 1);
  await view.locator("article button").click();
  const other = "00:11:22:33:44:55:12:01";
  assert.equal(await d.locator("#source").inputValue(), other);
  assert.equal(await d.locator("#target").inputValue(), target);
  assert.equal(await d.locator("#target option").count(), 2);
  await d.locator("#unbind").click();
  await d.locator("#back").click();
  assert.deepEqual(await writes(p), []);
  for (const action of ["unbind", "bind"]) {
    await d.locator("#" + action).click();
    await d.locator("#confirm").click();
    assert.equal(
      await view.locator("article").count(),
      action === "bind" ? 1 : 0,
    );
    assert.match(
      await d.locator("#feedback[role=status]").textContent(),
      /已重读/,
    );
  }
  assert.deepEqual(
    await writes(p),
    ["unbind", "bind"].map((action) => ({
      type: "zha/devices/" + action,
      source_ieee: other,
      target_ieee: target,
    })),
  );
  assert.deepEqual(
    await p.evaluate(() =>
      calls
        .filter((q) => q.type === "sonoff_toolkit/bindings" && q.ieee)
        .map((q) => q.ieee),
    ),
    [other, other],
  );
  await p.setViewportSize({ width: 320, height: 690 });
  assert.ok(
    await d.first().evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await d.locator("#unbind").click();
  await p.evaluate(() => refresh({ user: { id: "admin", is_admin: false } }));
  assert.equal(await p.locator("dialog[open]").count(), 0);
  assert.equal((await writes(p)).length, 2);
});

test("ZHA pairing selects only coordinator and routers, verifies identity and sends addressed stop", async (t) => {
  const p = await demo(t);
  const panel = p.locator("#join-center");
  await panel.locator("summary").click();
  const picker = panel.locator("#join-node");
  const hub = "00:11:22:33:44:55:12:03";
  assert.equal(await picker.inputValue(), hub);
  assert.equal(
    await panel.locator("#join-start").innerText(),
    "允许入网 180 秒",
  );
  assert.equal(await picker.locator("option").count(), 3);
  await p.evaluate(() => {
    window.confirm = () => false;
  });
  await panel.locator("#join-start").click();
  assert.deepEqual(await writes(p), []);
  await p.evaluate(() => {
    window.confirm = () => true;
  });
  for (const node of [hub, target]) {
    await picker.selectOption(node);
    await panel.locator("#join-start").click();
    if (node === target) {
      await p.evaluate(() =>
        refresh({
          devices: {
            ...h.devices,
            joined: {
              id: "joined",
              identifiers: [["zha", "00:11:22:33:44:55:aa:bb"]],
            },
          },
        }),
      );
      assert.equal(await picker.inputValue(), target);
    }
    await panel.locator("#join-stop").click();
  }
  assert.deepEqual(
    await writes(p),
    [hub, target].flatMap((ieee) =>
      [180, 0].map((duration) => ["zha", "permit", { ieee, duration }]),
    ),
  );
  await p.evaluate(() => {
    window.mismatch = true;
  });
  await panel.locator("#join-start").click();
  await panel.locator("[role=alert]").waitFor();
  assert.equal((await writes(p)).length, 4);
  await p.evaluate(() => {
    window.mismatch = false;
  });
  const d = await open(p);
  await d.locator("#tab-maintenance").click();
  await d.locator("#stop-permit").click();
  await d.locator("#confirm-action").click();
  assert.deepEqual((await writes(p)).at(-1), [
    "zha",
    "permit",
    { ieee: target, duration: 0 },
  ]);
  await d.locator("#close").click();
  await p.evaluate(() => refresh({ user: { id: "guest", is_admin: false } }));
  assert.equal(await panel.isVisible(), false);
});

test("pairing counts new physical ZHA devices once, keeps a live timer across views and freezes on stop", async (t) => {
  const p = await demo(t);
  await p.clock.install();
  await p.evaluate(() => {
    window.confirm = () => true;
  });
  const panel = p.locator("#join-center");
  const summary = panel.locator("summary");
  await summary.click();
  await panel.locator("#join-node").selectOption(target);
  await panel.locator("#join-start").click();
  const progress = panel.locator(".pairing-progress");
  assert.match(await progress.innerText(), /03:00|02:59/);
  assert.match(await progress.innerText(), /本次新增.*0/);
  await p.clock.fastForward(64000);
  assert.match(await progress.innerText(), /01:5[56]/);
  assert.equal(await panel.locator("#join-start").isVisible(), false);
  await summary.click();
  await p.evaluate(() => {
    const device = (id, suffix, domain = "zha") => ({
      id,
      name: "Kitchen " + id,
      identifiers: [[domain, "00:11:22:33:44:55:" + suffix]],
    });
    window.newNode = device;
    refresh({
      devices: {
        ...h.devices,
        node1: { ...h.devices.node1, name_by_user: "existing" },
        light: device("light", "aa:bb"),
        twin: device("twin", "AA:BB"),
        other: device("other", "aa:cc", "matter"),
        child: { ...device("child", "aa:dd"), parent_device_id: "light" },
        group: {
          ...device("group", "bb:dd"),
          identifiers: [["zha", "group_1"]],
        },
      },
    });
  });
  assert.match(await summary.innerText(), /01:5[56].*本次新增.*1/);
  await summary.click();
  await progress.waitFor();
  assert.match(await progress.innerText(), /本次新增.*1/);
  assert.equal(await progress.locator("li").count(), 1);
  assert.match(await progress.innerText(), /Kitchen light/);
  const dialog = await open(p);
  await dialog.locator("#tab-maintenance").click();
  const other = dialog.locator(".pairing-progress");
  assert.match(await other.innerText(), /Kitchen light/);
  await p.evaluate(() =>
    refresh({ devices: { ...h.devices, plug: newNode("plug", "ba:bc") } }),
  );
  assert.equal(await other.locator("li").count(), 2);
  await dialog.locator("#stop-permit").click();
  await dialog.locator("#confirm-action").click();
  await dialog.locator("#close").click();
  await p.evaluate(() =>
    refresh({ devices: { ...h.devices, late: newNode("late", "ba:bd") } }),
  );
  await progress.waitFor();
  assert.match(await progress.innerText(), /已停止/);
  assert.equal(await panel.locator("#join-start").isVisible(), true);
  assert.equal(await progress.locator("li").count(), 2);
  assert.deepEqual(
    await writes(p),
    [180, 0].map((duration) => ["zha", "permit", { ieee: target, duration }]),
  );
});

test("a rejected permit never starts a window and expiry never sends a stop or counts late devices", async (t) => {
  const p = await demo(t);
  await p.clock.install();
  await p.setViewportSize({ width: 320, height: 700 });
  await p.evaluate(() => {
    window.confirm = () => true;
    window.reject = true;
  });
  const panel = p.locator("#join-center");
  await panel.locator("summary").click();
  await panel.locator("#join-start").click();
  await panel.locator("[role=alert]").waitFor();
  assert.equal(await panel.locator(".pairing-progress").isVisible(), false);
  await p.evaluate(() => {
    window.reject = false;
  });
  await panel.locator("#join-start").click();
  await p.clock.fastForward(181000);
  await p.evaluate(() =>
    refresh({
      devices: {
        ...h.devices,
        late: {
          id: "late",
          identifiers: [["zha", "00:11:22:33:44:55:cc:dd"]],
        },
      },
    }),
  );
  const progress = panel.locator(".pairing-progress");
  await progress.waitFor();
  assert.match(await progress.innerText(), /已到期/);
  assert.doesNotMatch(await progress.innerText(), /进入配对模式/);
  assert.equal(await panel.locator("#join-start").isVisible(), true);
  assert.equal(await progress.locator("li").count(), 0);
  assert.ok(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
  assert.equal((await writes(p)).length, 1);
  await p.evaluate(() => refresh({ user: { id: "second", is_admin: true } }));
  await panel.locator("summary").click();
  await panel.locator("#join-node").waitFor();
  assert.equal(await progress.isVisible(), false);
});

test("router and sidebar share a countdown after navigation with no extra permits, including localized dark mode", async (t) => {
  const p = await demo(t);
  await p.clock.install();
  const dialog = await open(p);
  await dialog.locator("#tab-maintenance").click();
  await dialog.locator("#permit").click();
  await dialog.locator("#confirm-action").click();
  await dialog.locator(".pairing-progress").waitFor();
  await dialog.locator("#close").click();
  await p.evaluate(() => {
    panel.remove();
    window.panel = document.createElement("sonoff-toolkit-panel");
    document.body.append(panel);
    document.body.style.cssText =
      "--card-background-color:#172030;--primary-text-color:white;--primary-color:#75c9ff";
    refresh({ language: "es-MX" });
  });
  await p.setViewportSize({ width: 320, height: 680 });
  await p.clock.fastForward(78000);
  const panel = p.locator("#join-center");
  await panel.locator("summary").click();
  const picker = panel.locator("#join-node");
  const progress = panel.locator(".pairing-progress");
  await progress.waitFor();
  assert.equal(await picker.inputValue(), target);
  assert.match(await progress.innerText(), /Tiempo restante estimado/);
  assert.match(await progress.innerText(), /01:4[12]/);
  assert.ok(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
  await picker.selectOption("00:11:22:33:44:55:12:03");
  assert.equal(await progress.isVisible(), false);
  await panel.locator("summary").click();
  await panel.locator("#join-node").waitFor({ state: "detached" });
  await panel.locator("summary").click();
  await progress.waitFor();
  assert.equal(await picker.inputValue(), target);
  await p.evaluate(() => refresh({ language: "fr" }));
  await progress.waitFor();
  assert.match(await progress.innerText(), /Estimated time left/);
  assert.deepEqual(await writes(p), [
    ["zha", "permit", { ieee: target, duration: 180 }],
  ]);
});

test("coordinator pairing works with no visible cards and cancels on session loss", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const ws = h.callWS;
    window.confirm = () => true;
    refresh({
      devices: { node3: h.devices.node3 },
      language: "en",
      callWS: (q) =>
        q.type === "zha/device"
          ? new Promise((resolve) => {
              window.resumeCheck = async () => resolve(await ws(q));
            })
          : ws(q),
    });
  });
  const panel = p.locator("#join-center");
  await panel.locator("summary").click();
  await panel.locator("#join-node").waitFor();
  assert.equal(await panel.locator("option").count(), 1);
  assert.equal(
    await panel.locator("#join-start").innerText(),
    "Permit join for 180 s",
  );
  await panel.locator("#join-start").click();
  await p.evaluate(async () => {
    refresh({ user: { id: "other", is_admin: true } });
    await resumeCheck();
  });
  assert.deepEqual(await writes(p), []);
  assert.equal(await panel.locator("#join-node").count(), 0);
});
