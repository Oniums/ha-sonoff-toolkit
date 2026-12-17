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
          return rows.slice(0, 4);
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
    ["zha", "permit", { ieee: target, duration: 60 }],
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
