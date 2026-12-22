const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const loadCards = require("./load.cjs");

function setup() {
  window.calls = [];
  window.writes = [];
  window.subscriptions = 0;
  const devices = {},
    entities = {},
    states = {};
  function addDevice(id, model, suffix, area_id = "hall") {
    devices[id] = {
      id,
      model,
      area_id,
      sw_version: "1.0.4",
      name: model,
      identifiers: [["zha", `00:11:22:33:${suffix}`]],
    };
  }
  addDevice("radar", "SNZB-06P24", "10:ab:cd:ef");
  addDevice("first", "SNZB-09P", "21:05:06:07");
  addDevice("second", "SNZB-09P", "42:05:06:07", "study");
  addDevice("remote", "remote", "10:00:00:01");
  addDevice("light", "lamp", "10:00:00:02");
  addDevice("coordinator", "Bridge", "10:00:00:03");
  devices.invalid = {
    id: "invalid",
    model: "SNZB-09P",
    identifiers: [["ble", "03"]],
  };
  const add = (device_id, id, translation_key, state, attributes = {}) => {
    entities[id] = {
      entity_id: id,
      device_id,
      platform: "zha",
      translation_key,
    };
    states[id] = { entity_id: id, state, attributes };
  };
  add("radar", "binary_sensor.motion", null, "on", {
    device_class: "occupancy",
    friendly_name: "人体存在",
  });
  add("radar", "sensor.lux", null, "84", { device_class: "illuminance" });
  add("radar", "button.learn", "spatial_learning", "unknown");
  add("radar", "sensor.phase", "spatial_learning_ui_state", "idle");
  add("radar", "number.delay", "pir_o_to_u_delay", "15", {
    min: 15,
    max: 43199,
  });
  add("radar", "number.trim", "fine_tune_sensitivity", "0", {
    min: -6,
    max: 6,
  });
  add("radar", "number.offset", "illumination_offset", "0", {
    min: -1000,
    max: 1000,
  });
  for (const i of [0, 2, 3, 4, 5, 6, 7])
    add("radar", `switch.zone${i}`, `zone_${i}_enable`, "on");
  for (const id of ["first", "second"]) {
    add(id, `switch.${id}`, "alarm_active", "off", {
      friendly_name: "声光报警器",
    });
    add(id, `binary_sensor.${id}`, "tamper", "off", {
      device_class: "tamper",
      friendly_name: "防拆",
    });
    add(id, `binary_sensor.${id}_power`, "external_power", "on");
    add(id, `sensor.${id}_battery`, null, "98", { device_class: "battery" });
  }
  add("light", "light.entry", null, "off", { friendly_name: "玄关灯" });
  states["automation.door"] = {
    entity_id: "automation.door",
    state: "on",
    attributes: { friendly_name: "开门亮灯", id: "abc" },
  };
  const rows = Object.values(devices).map((d) => ({
    device_reg_id: d.id,
    ieee: d.identifiers[0][1],
    active_coordinator: d.id === "coordinator",
  }));
  window.h = {
    language: "zh-Hans",
    user: { is_admin: true },
    devices,
    entities,
    states,
    areas: { hall: { name: "玄关" }, study: { name: "书房" } },
    connection: {
      connected: true,
      subscribeMessage: async (cb, msg) => {
        if (msg.type !== "sonoff_toolkit/departures") throw Error("Bad feed");
        window.subscriptions++;
        window.depart = cb;
        cb([]);
        return () => {
          window.subscriptions--;
        };
      },
    },
    callWS: async (data) => {
      calls.push(data);
      switch (data.type) {
        case "search/related":
          return { automation: ["automation.door"] };
        case "zha/devices":
          return rows;
        case "zha/groups":
          return window.groups || [];
        case "sonoff_toolkit/bindings":
          if (!data.ieee) return window.cache || {};
          if (window.readTable) return window.readTable(data.ieee);
          return { rows: [], time: 1770000000 };
        case "zha/devices/bindable":
          if (window.noMatches) return [];
          return rows.filter(
            (d) =>
              d.active_coordinator ||
              (data.ieee.endsWith(":01") && d.device_reg_id === "light"),
          );
        default:
          if (window.reject) throw Error("Unavailable");
          writes.push(data);
      }
    },
    callService: async (...args) => writes.push(args),
    callApi: async (...args) => {
      if (window.reject) throw Error("Rejected");
      writes.push(args);
      return { result: "ok" };
    },
  };
  window.panel = document.createElement("sonoff-toolkit-panel");
  document.body.append(panel);
  window.refresh = (patch = {}) => {
    window.h = { ...h, ...patch };
    panel.hass = h;
    if (window.manual) manual.hass = h;
  };
  refresh();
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
const radar = "sonoff-toolkit-snzb06p24-card",
  siren = "sonoff-toolkit-snzb09p-card";

test("an alarm confirmation cannot survive a renamed entity or changed address", async (t) => {
  const p = await demo(t);
  const result = await p.evaluate(() => {
    const card = panel.shadowRoot
      .querySelector("sonoff-toolkit-devices")
      .cards.get("first");
    const alarm = card.shadowRoot.querySelector("#alarm");
    alarm.click();
    const { "switch.first": old, ...refs } = h.entities;
    const { "switch.first": previous, ...states } = h.states;
    const id = "switch.renamed";
    refresh({
      entities: { ...refs, [id]: { ...old, entity_id: id } },
      states: { ...states, [id]: { ...previous, entity_id: id } },
    });
    alarm.click();
    refresh({
      devices: {
        ...h.devices,
        first: {
          ...h.devices.first,
          identifiers: [["zha", "00:11:22:33:44:55:AA:BB"]],
        },
      },
    });
    alarm.click();
    return writes;
  });
  assert.deepEqual(result, []);
});

test("unloaded toolkit blocks open cards until a fresh membership snapshot", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => depart(null));
  assert.equal(await p.locator("#alarm:visible").count(), 0);
  await p.evaluate(() => depart(["first"]));
  assert.equal(await p.locator("#alarm:visible").count(), 1);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("a failed membership subscription retries once per connection, never assuming presence", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const original = h.connection.subscribeMessage;
    window.retries = 0;
    refresh({
      connection: {
        connected: true,
        subscribeMessage: async (...args) => {
          if (++window.retries === 1) throw Error("Startup");
          return original(...args);
        },
      },
    });
  });
  assert.equal(await p.locator("#alarm:visible").count(), 0);
  await p.waitForFunction(() => window.retries === 2);
  assert.equal(await p.locator("#alarm:visible").count(), 2);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("empty panel recovers on pairing, then follows area and device names", async (t) => {
  const p = await demo(t),
    list = p.locator("sonoff-toolkit-devices");
  await p.evaluate(() => {
    window.original = h.devices.first;
    refresh({ devices: { invalid: h.devices.invalid } });
  });
  assert.equal(await list.locator("ha-card").count(), 0);
  assert.match(await list.locator("p").innerText(), /ZHA/);
  await p.evaluate(() => refresh({ devices: { first: window.original } }));
  assert.equal(await list.locator("ha-card").count(), 1);
  await p.evaluate(() =>
    refresh({
      devices: {
        first: {
          ...window.original,
          name_by_user: "Hall alarm",
          area_id: "study",
        },
      },
    }),
  );
  assert.equal(await list.locator("h2").innerText(), "Hall alarm");
  assert.match(await list.locator(".identity").innerText(), /书房/);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("automatic panel, manual visibility, rejoin, duplicate suffixes and offline devices", async (t) => {
  const p = await demo(t),
    list = p.locator("sonoff-toolkit-devices");
  assert.equal(await p.evaluate(() => customCards.length), 13);
  assert.equal(
    await p.evaluate(
      () => customCards.find((c) => c.type === "sonoff-toolkit-devices")?.name,
    ),
    "Toolkit for SONOFF · 自动设备 / Auto devices",
  );
  assert.equal(await list.locator(siren).count(), 2);
  assert.deepEqual(await list.locator(".identity").allTextContents(), [
    "玄关 · #ABCDEF",
    "玄关 · #21050607",
    "书房 · #42050607",
  ]);
  for (const card of [radar, siren]) {
    const c = list.locator(card).first();
    assert.equal(await c.locator("header .device h2").count(), 1);
    assert.equal(await c.locator("header [role=status]").count(), 1);
    assert.equal(
      await c.locator(".body > sonoff-toolkit-links:last-child").count(),
      1,
    );
  }
  await p.evaluate(() => {
    window.manual = document.createElement("sonoff-toolkit-snzb09p-card");
    manual.id = "manual";
    manual.setConfig({ device: "first" });
    document.body.append(manual);
    refresh({
      states: {
        ...h.states,
        "switch.first": { ...h.states["switch.first"], state: "unavailable" },
      },
    });
  });
  const manual = p.locator("#manual");
  assert.ok(await manual.isVisible());
  assert.equal(await p.evaluate(() => subscriptions), 1);
  await list.locator("#open").click();
  await list.locator("#begin").click();
  assert.ok(await list.locator("dialog").isVisible());
  await p.evaluate(() => depart(["first", "radar"]));
  assert.equal(await list.locator(radar).count(), 0);
  assert.equal(await list.locator(siren).count(), 1);
  assert.ok(await manual.isHidden());
  await p.evaluate(() => depart([]));
  assert.ok(await manual.isVisible());
  assert.equal(await list.locator(radar).count(), 1);
  assert.ok(await list.locator("dialog").isHidden());
  await p.evaluate(() => {
    const { first, ...rest } = h.devices;
    window.first = first;
    refresh({ devices: rest });
  });
  assert.ok(await manual.isHidden());
  await p.evaluate(() => {
    manual.preview = true;
  });
  assert.ok(await manual.isVisible());
  await p.evaluate(() => {
    manual.preview = false;
    refresh({ devices: { ...h.devices, third: { ...first, id: "third" } } });
  });
  assert.equal(await list.locator(siren).count(), 2);
  assert.ok(await manual.isHidden());
  await p.evaluate(() => {
    manual.remove();
    panel.remove();
  });
  assert.equal(await p.evaluate(() => subscriptions), 0);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("create and review HA rules from both products, scope to selected devices", async (t) => {
  const p = await demo(t),
    r = p.locator(radar),
    s = p.locator(siren).nth(1);
  await r.locator("#automation").click();
  assert.equal(
    await r.locator("#related a").getAttribute("href"),
    "/config/automation/edit/abc",
  );
  await r.locator("#transition").selectOption("on");
  await r.locator("#actuator").selectOption("light.entry");
  await r.locator("#action").selectOption("turn_on");
  await r.locator("#create").click();
  assert.deepEqual(await p.evaluate(() => writes), []);
  await r.locator("sonoff-toolkit-links #back").click();
  await r.locator("#create").click();
  await r.locator("#confirm").click();
  const [method, path, rule] = await p.evaluate(() => writes[0]);
  assert.equal(method, "POST");
  assert.match(
    path,
    /^config\/automation\/config\/sonoff_toolkit_[0-9a-f]{32}$/,
  );
  assert.deepEqual(rule.triggers, [
    {
      trigger: "state",
      entity_id: "binary_sensor.motion",
      from: "off",
      to: "on",
    },
  ]);
  assert.deepEqual(rule.actions, [
    { action: "light.turn_on", target: { entity_id: "light.entry" } },
  ]);
  await s.locator("#automation").click();
  await s.locator("#trigger").selectOption("binary_sensor.motion");
  await s.locator("#transition").selectOption("on");
  assert.equal(await s.locator("#actuator").inputValue(), "switch.second");
  await s.locator("#action").selectOption("turn_on");
  await s.locator("#create").click();
  assert.match(await s.locator(".review").textContent(), /启动报警器/);
  await p.evaluate(() => (window.reject = true));
  await s.locator("#confirm").click();
  await s.locator("#feedback[role=alert]").waitFor();
  assert.equal(await p.evaluate(() => writes.length), 1);
  await p.evaluate(() => {
    window.reject = false;
    refresh({ user: { is_admin: false } });
  });
  assert.ok(await s.locator("sonoff-toolkit-links").isHidden());
});

test("ZHA capability filtering, confirmed binding and unbinding, compact layout", async (t) => {
  const p = await demo(t),
    s = p.locator(siren).first();
  await s.locator("#binding").click();
  assert.match(await s.locator("#feedback").textContent(), /没有兼容/);
  assert.equal(await s.locator("#source option").count(), 6);
  await s.locator("#source").selectOption("00:11:22:33:10:00:00:01");
  assert.equal(await s.locator("#target option").count(), 2);
  await s.locator("#target").selectOption("00:11:22:33:10:00:00:02");
  await s.locator("#bind").click();
  await p.evaluate(() => (window.noMatches = true));
  await s.locator("#confirm").click();
  await s.locator("#feedback[role=alert]").waitFor();
  assert.deepEqual(await p.evaluate(() => writes), []);
  await p.evaluate(() => (window.noMatches = false));
  for (const op of ["bind", "unbind"]) {
    await s.locator("#" + op).click();
    await s.locator("#confirm").click();
  }
  assert.deepEqual(
    await p.evaluate(() => writes),
    ["bind", "unbind"].map((op) => ({
      type: `zha/devices/${op}`,
      source_ieee: "00:11:22:33:10:00:00:01",
      target_ieee: "00:11:22:33:10:00:00:02",
    })),
  );
  await p.locator(radar).locator("#automation").click();
  await p.setViewportSize({ width: 320, height: 850 });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= 320),
  );
  assert.ok(
    await p
      .locator("ha-card")
      .evaluateAll((cards) =>
        cards.every((c) => c.scrollWidth <= c.clientWidth + 1),
      ),
  );
});

test("automatic card retains an open draft, scopes each action and never retargets after removal", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    panel.remove();
    window.group = document.createElement("sonoff-toolkit-devices");
    group.setConfig({});
    group.hass = h;
    document.body.append(group);
  });
  const devices = p.locator(siren);
  await devices.nth(1).locator("#alarm").click();
  await p.evaluate(() => {
    group.hass = {
      ...h,
      devices: {
        ...h.devices,
        first: { ...h.devices.first, name_by_user: "Renamed" },
      },
    };
  });
  await devices.nth(1).locator("#alarm").click();
  assert.deepEqual(await p.evaluate(() => writes), [
    ["switch", "turn_on", { entity_id: "switch.second" }],
  ]);
  await p.evaluate(() => depart(["radar", "first", "second"]));
  assert.ok(await p.locator("sonoff-toolkit-devices").isHidden());
  await p.evaluate(() => depart(["first"]));
  assert.equal(await devices.count(), 1);
  assert.equal(await devices.first().evaluate((c) => c.deviceId), "second");
  await p.evaluate(() => {
    group.preview = true;
  });
  assert.ok(await devices.first().locator("sonoff-toolkit-links").isHidden());
  const alarm = devices.first().locator("#alarm");
  assert.ok(await alarm.isDisabled());
  await alarm.evaluate((btn) => {
    btn.click();
    btn.click();
  });
  assert.equal(await p.evaluate(() => writes.length), 1);
});

test("binding viewer uses complete records, distinguishes directions, groups and stale rows", async (t) => {
  const p = await demo(t);
  const s = p.locator(radar);
  await p.evaluate(() => {
    const addr = (id) => h.devices[id].identifiers[0][1];
    const row = {
      source: addr("radar"),
      source_ep: 1,
      cluster: 6,
      label: "On/Off",
      target: addr("light"),
      target_ep: 2,
    };
    const direct = { ...row, source: addr("remote"), target: addr("radar") };
    const group = {
      source: addr("remote"),
      source_ep: 3,
      cluster: 8,
      label: "Level",
      group: 42,
    };
    window.groups = [
      {
        group_id: 42,
        name: "Kitchen <b>1</b>",
        members: [{ endpoint_id: 7, device: { ieee: addr("radar") } }],
      },
    ];
    window.cache = {
      [addr("radar")]: {
        time: 1770000000,
        rows: [
          row,
          row,
          { ...row, target: addr("coordinator") },
          { ...row, target: "10:20:30:40:50:60:70:80" },
        ],
      },
      [addr("remote")]: { time: 1770000000, rows: [direct, group] },
    };
    window.readTable = (id) => ({ ...cache[id], error: "timeout" });
    window.radio = () =>
      calls
        .filter((c) => c.type === "sonoff_toolkit/bindings" && c.ieee)
        .map((c) => c.ieee);
  });
  await s.locator("#binding").click();
  const v = s.locator("sonoff-toolkit-bindings");
  const routes = v.locator("#results article");
  await routes.first().waitFor();
  assert.deepEqual(await p.evaluate(() => radio()), []);
  assert.equal(await v.locator("select").inputValue(), "all");
  assert.equal(await v.locator('option[value="default"]').count(), 0);
  assert.equal(await routes.count(), 5);
  assert.equal(await routes.filter({ hasText: "协调器" }).count(), 1);
  assert.match(await v.locator("#results").textContent(), /重复 ×2/);
  assert.match(await v.locator("#results").textContent(), /目标未识别/);
  assert.match(await v.locator("#results").textContent(), /EP 2/);
  assert.doesNotMatch(await v.locator("#results").textContent(), /已隐藏/);
  await v.locator("select").selectOption("out");
  assert.equal(await routes.count(), 3);
  assert.equal(await routes.filter({ hasText: "协调器" }).count(), 1);
  await v.locator("select").selectOption("in");
  assert.equal(await routes.count(), 2);
  await v.locator("input").fill("0x002a");
  assert.equal(await routes.count(), 1);
  assert.match(await routes.textContent(), /Kitchen <b>1<\/b>/);
  assert.match(await routes.textContent(), /EP 7/);
  assert.equal(await routes.locator("b").count(), 0);
  await v.locator("input").clear();
  await v.locator("select").selectOption("coordinator");
  assert.equal(await routes.count(), 1);
  await v.locator("#read").click();
  assert.deepEqual(await p.evaluate(() => radio()), [
    "00:11:22:33:10:ab:cd:ef",
  ]);
  assert.match(await v.locator("#status").textContent(), /超时/);
  assert.match(await routes.textContent(), /上次结果/);
  await v.locator("select").selectOption("all");
  assert.equal(await routes.count(), 5);
  await p.setViewportSize({ width: 320, height: 730 });
  assert.ok(
    await v.evaluate(
      (el) =>
        el.shadowRoot.querySelector(".wrap").scrollWidth <= el.clientWidth + 1,
    ),
  );
  await p.evaluate(() => refresh({ user: { is_admin: false } }));
  assert.equal(await v.isVisible(), false);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("single-source feedback distinguishes a failed read, cached data and an empty local table from network coverage", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const source = h.devices.radar.identifiers[0][1];
    window.cache = {
      [source]: {
        time: 1770000000,
        rows: [
          {
            source,
            source_ep: 1,
            target: h.devices.coordinator.identifiers[0][1],
            target_ep: 1,
            cluster: 6,
          },
        ],
      },
    };
    window.readTable = () => ({ error: "delivery" });
  });
  const card = p.locator(radar);
  await card.locator("#binding").click();
  const v = card.locator("sonoff-toolkit-bindings");
  const status = v.locator("#status");
  await v.locator("#read").click();
  assert.match(await status.innerText(), /本机.*送达.*上次/);
  assert.doesNotMatch(await status.innerText(), /部分来源|反向绑定/);
  assert.equal(await v.locator("article").count(), 1);
  await p.evaluate(() => {
    window.readTable = () => ({ rows: [], time: 1770000015 });
  });
  await v.locator("#read").click();
  assert.match(await status.innerText(), /本机.*0 条/);
  assert.doesNotMatch(await status.innerText(), /失败|未读全|反向绑定/);
  assert.equal(await v.locator("article").count(), 0);
  await v.locator("select").selectOption("in");
  assert.match(await v.locator("#coverage-note").innerText(), /反向绑定/);
  await v.locator("select").selectOption("out");
  assert.equal(await v.locator("#coverage-note").isVisible(), false);
  assert.deepEqual(
    await p.evaluate(() =>
      calls.filter((q) => q.type === "sonoff_toolkit/bindings" && q.ieee),
    ),
    Array(2).fill({
      type: "sonoff_toolkit/bindings",
      ieee: "00:11:22:33:10:ab:cd:ef",
    }),
  );
  const block = p.locator("#binding-center");
  await block.locator(":scope > summary").click();
  await block.locator("#sources summary").click();
  await block
    .locator("#sources .unit")
    .filter({ hasText: "remote" })
    .locator("button")
    .click();
  assert.match(await block.locator("#status").innerText(), /remote.*0 条/);
});

test("network binding reads require confirmation, skip offline devices and stop after the active request", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const orig = h.callWS;
    h.callWS = async (data) => {
      const result = await orig(data);
      if (data.type === "zha/devices")
        return result.map((d) => ({
          ...d,
          available: d.device_reg_id !== "first",
        }));
      return result;
    };
    window.confirm = () => false;
    window.radio = () =>
      calls
        .filter((c) => c.type === "sonoff_toolkit/bindings" && c.ieee)
        .map((c) => c.ieee);
    window.readTable = () =>
      new Promise(
        (resolve) =>
          (window.finish = () => resolve({ rows: [], time: 1770000000 })),
      );
  });
  const card = p.locator(radar);
  await card.locator("#binding").click();
  const other = card.locator("sonoff-toolkit-bindings");
  await other.locator("#read").waitFor();
  const block = p.locator("#binding-center");
  await block.locator(":scope > summary").click();
  const v = block.locator("sonoff-toolkit-bindings");
  await v.locator("#scan").click();
  assert.deepEqual(await p.evaluate(() => radio()), []);
  await p.evaluate(() => (window.confirm = () => true));
  await v.locator("#scan").click();
  await v.locator("#stop").click();
  await p.evaluate(() => finish());
  await v.locator("#status").filter({ hasText: "已停止" }).waitFor();
  assert.equal(await p.evaluate(() => radio().length), 1);
  await p.evaluate(
    () => (window.readTable = () => ({ rows: [], time: 1770000000 })),
  );
  await v.locator("#scan").click();
  await v.locator("#stop").waitFor({ state: "hidden" });
  const addresses = await p.evaluate(() =>
    ["radar", "second", "remote", "light"].map(
      (id) => h.devices[id].identifiers[0][1],
    ),
  );
  assert.deepEqual(await p.evaluate(() => radio().slice(1)), addresses);
  assert.equal(
    await p.evaluate(() =>
      calls
        .filter((q) => q.type === "sonoff_toolkit/bindings" && q.ieee)
        .every((q) => q.batch === true),
    ),
    true,
  );
  assert.match(
    await v.locator("#status").innerText(),
    /本次全网读取.*成功 4 台/,
  );
  assert.match(await v.locator("#coverage").textContent(), /4 \/ 5/);
  assert.match(await other.locator("#coverage").textContent(), /4 \/ 5/);
  await v.locator("#sources summary").click();
  assert.match(await v.locator("#sources").textContent(), /离线/);
  await p.evaluate(() => depart(["second"]));
  // Drop the departed source and keep the rest of the network visible.
  assert.equal(await block.evaluate((el) => el.open), true);
  await v.locator("#coverage").filter({ hasText: "/ 4" }).waitFor();
  await v.locator("#scan").click();
  await v.locator("#stop").waitFor({ state: "hidden" });
  assert.deepEqual(
    await p.evaluate(() => radio().slice(5)),
    addresses.filter((_, i) => i !== 1),
  );
  await p.evaluate(() => refresh({ user: { is_admin: false } }));
  assert.equal(await block.isVisible(), false);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

// Preloaded ZDO records only. Opening or exploring the map must never use the radio.
async function mapData(p) {
  await p.evaluate(() => {
    const id = (name) => h.devices[name].identifiers[0][1];
    const row = {
      source: id("remote"),
      source_ep: 1,
      target: id("light"),
      target_ep: 2,
      cluster: 6,
      label: "On/Off",
    };
    const group = {
      source: id("remote"),
      source_ep: 3,
      group: 42,
      cluster: 8,
      label: "Level",
    };
    const stamp = { time: 1770000000 };
    window.groups = [
      {
        group_id: 42,
        name: "Kitchen <b>1</b>",
        members: [
          { endpoint_id: 7, device: { ieee: id("radar") } },
          { endpoint_id: 8, device: { ieee: id("light") } },
          { endpoint_id: 9, device: { ieee: id("light") } },
        ],
      },
    ];
    window.cache = {
      [id("remote")]: {
        ...stamp,
        rows: [
          row,
          { ...row },
          { ...row, source_ep: 2 },
          { ...row, cluster: 8, label: "Level" },
          group,
          { ...row, target: id("coordinator") },
        ],
      },
      [id("first")]: {
        ...stamp,
        error: "timeout",
        rows: [
          { ...row, source: id("first"), target: "10:20:30:40:50:60:70:80" },
        ],
      },
    };
  });
  const block = p.locator("#binding-center");
  await block.locator(":scope > summary").click();
  const v = block.locator("sonoff-toolkit-bindings");
  await v.locator("#graph .wire").first().waitFor();
  return v;
}

test("registry refresh keeps the scan open and reopening reuses the last complete ZHA table", async (t) => {
  const p = await demo(t);
  const v = await mapData(p);
  const panel = p.locator("#binding-center");
  await p.evaluate(() => {
    window.confirm = () => true;
    window.readTable = (id) =>
      new Promise((resolve) => {
        window.finish = () => {
          const table = {
            time: 1770000001,
            rows: [
              {
                source: id,
                source_ep: 1,
                cluster: 8,
                target: h.devices.coordinator.identifiers[0][1],
                target_ep: 1,
              },
            ],
          };
          cache[id] = table;
          resolve(table);
        };
      });
  });
  await v.locator("#scan").click();
  await p.evaluate(() => {
    const devices = structuredClone(h.devices);
    devices.invalid.name = "Another non-Zigbee device";
    refresh({ devices });
  });
  assert.equal(await v.locator("#stop").isVisible(), true);
  await v.locator("#stop").click();
  await p.evaluate(() => finish());
  await v.locator("#stop").waitFor({ state: "hidden" });
  await v.locator("#list-mode").click();
  await v.locator("select").selectOption("coordinator");
  assert.equal(await v.locator("article").count(), 2);
  await panel.locator(":scope > summary").click();
  await v.waitFor({ state: "detached" });
  await panel.locator(":scope > summary").click();
  await v.locator(".wire").first().waitFor();
  await v.locator("#list-mode").click();
  await v.locator("select").selectOption("coordinator");
  assert.equal(await v.locator("article").count(), 2);
  await p.evaluate(() => {
    window.readTable = () => ({ error: "busy" });
  });
  await v.locator("#sources summary").click();
  await v.locator("#sources button").first().click();
  assert.equal(await v.locator("article").count(), 2);
  assert.match(await v.locator("#results").textContent(), /上次结果/);
  await p.evaluate(() => {
    window.readTable = () => ({ rows: [], time: 1770000002 });
  });
  await v.locator("#sources button").first().click();
  assert.equal(await v.locator("article").count(), 1);
  assert.equal(
    await p.evaluate(
      () =>
        calls.filter((q) => q.type === "sonoff_toolkit/bindings" && q.ieee)
          .length,
    ),
    3,
  );
});

test("an in-flight ZHA read follows the user into a newly opened binding view", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    window.confirm = () => true;
    window.readTable = (id) =>
      new Promise((resolve) => {
        window.finish = () =>
          resolve({
            time: 1770000001,
            rows: [
              {
                source: id,
                source_ep: 1,
                cluster: 6,
                target: h.devices.coordinator.identifiers[0][1],
                target_ep: 1,
              },
            ],
          });
      });
  });
  const panel = p.locator("#binding-center");
  const toggle = panel.locator(":scope > summary");
  await toggle.click();
  await panel.locator("#scan").click();
  await toggle.click();
  await panel.locator("sonoff-toolkit-bindings").waitFor({ state: "detached" });
  const card = p.locator(radar);
  await card.locator("#binding").click();
  await card.locator("#coverage").filter({ hasText: "/ 5" }).waitFor();
  await p.evaluate(() => finish());
  await card
    .locator("#results article")
    .filter({ hasText: "协调器" })
    .waitFor();
  assert.equal(
    await p.evaluate(
      () =>
        calls.filter((q) => q.type === "sonoff_toolkit/bindings" && q.ieee)
          .length,
    ),
    1,
  );
});

test("binding graph uses the same photos as cards and keeps icons for unknown nodes", async (t) => {
  const p = await demo(t);
  await p.route("https://raw.githubusercontent.com/**", (r) =>
    r.fulfill(loadCards.picture),
  );
  await p.evaluate(async () => {
    const { setOnlinePictures } = await import("/device-image.js");
    refresh({ user: { id: "owner", is_admin: true } });
    setOnlinePictures(h, true);
    Object.assign(h.devices.remote, {
      manufacturer: "IKEA of Sweden",
      model: "TRADFRI on/off switch",
    });
  });
  const graph = (await mapData(p)).locator("#graph");
  await graph.locator('.vertex .avatar img[src$="/E1743.png"]').waitFor();
  assert.equal(await graph.locator(".vertex.group .avatar svg").count(), 1);
  assert.equal(await graph.locator(".vertex.unknown .avatar svg").count(), 1);
  assert.deepEqual(
    await p.evaluate(() => [
      writes,
      calls.filter((c) => c.type === "sonoff_toolkit/bindings" && c.ieee),
    ]),
    [[], []],
  );
});

test("binding map separates cluster arrows from group membership and shares list filters", async (t) => {
  const p = await demo(t);
  const v = await mapData(p),
    g = v.locator("#graph");
  assert.equal(
    await v.locator("#map-mode").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await v.locator("select").inputValue(), "all");
  assert.equal(await g.locator(".vertex").count(), 7);
  assert.equal(await g.locator(".wire.member").count(), 2);
  assert.equal(await g.locator(".wire.member [marker-end]").count(), 0);
  assert.equal(await g.locator(".wire [marker-end]").count(), 5);
  assert.equal(await g.locator(".coordinator").count(), 1);
  assert.equal(await v.locator("#graph-note").count(), 0);
  assert.equal(
    await g.locator(".vertex.group b").textContent(),
    "Kitchen <b>1</b>",
  );
  assert.equal(await g.locator(".vertex.group b b").count(), 0);
  assert.equal(await g.locator(".vertex.warning").count(), 2);
  assert.equal(await g.locator(".vertex.unknown").count(), 1);
  await g.locator(".vertex.unknown").click();
  assert.match(
    await g.locator(".detail").textContent(),
    /上次结果.*目标未识别/,
  );
  const edge = g.locator(
    '.wire[aria-label*="remote"][aria-label*="lamp"][aria-label*="On/Off"]',
  );
  await edge.press("Enter");
  assert.match(
    await g.locator(".detail").textContent(),
    /EP 1.*EP 2.*0x0006.*重复 ×2/,
  );
  assert.equal(await g.locator(".detail div").count(), 2);
  assert.equal(await g.locator(".wire:not(.dim)").count(), 1);
  await g.locator(".vertex.group").click();
  assert.equal(await g.locator(".wire:not(.dim)").count(), 3);
  assert.match(await g.locator(".detail").textContent(), /EP 7.*EP 8.*EP 9/);
  await v.locator("select").selectOption("coordinator");
  assert.equal(await g.locator(".wire").count(), 1);
  await v.locator("#list-mode").click();
  assert.match(await v.locator("#results article").innerText(), /协调器/);
  await v.locator("#map-mode").click();
  await v.locator("select").selectOption("all");
  assert.equal(await g.locator(".wire [marker-end]").count(), 5);
  await v.locator("input").fill("0x002a");
  assert.equal(await g.locator(".vertex").count(), 4);
  await v.locator("#list-mode").click();
  assert.equal(await v.locator("#results article").count(), 1);
  assert.equal(await g.isVisible(), false);
  await v.locator("#map-mode").click();
  assert.equal(await g.locator(".wire [marker-end]").count(), 1);
  await v.locator("input").fill("no matching device");
  assert.equal(await g.isVisible(), false);
  assert.match(await v.locator("#results").textContent(), /没有符合条件/);
  await v.locator("input").clear();
  assert.equal(await g.locator(".detail").isVisible(), false);
  await v.locator("select").selectOption("review");
  assert.equal(await g.locator(".wire").count(), 2);
  assert.deepEqual(
    await p.evaluate(() => [
      writes,
      calls.filter((c) => c.type === "sonoff_toolkit/bindings" && c.ieee),
    ]),
    [[], []],
  );
});

test("device map follows an incoming group, fits phones and closes on loss of access", async (t) => {
  const p = await demo(t);
  await mapData(p);
  await p.setViewportSize({ width: 360, height: 860 });
  const card = p.locator(radar);
  await card.locator("#binding").click();
  const v = card.locator("sonoff-toolkit-bindings"),
    g = v.locator("#graph");
  assert.equal(await g.isVisible(), false);
  await v.locator("select").selectOption("in");
  await v.locator("#map-mode").click();
  await g.locator(".vertex.anchor").click();
  assert.equal(await g.locator(".wire:not(.dim)").count(), 2);
  assert.match(await g.locator(".detail").textContent(), /EP 3.*0x002A.*EP 7/);
  await g.locator("#expand").click();
  await g.locator("dialog[open]").waitFor();
  const bound = g.locator(".world"),
    before = await bound.boundingBox();
  await g.locator("#plus").click();
  assert.ok((await bound.boundingBox()).width > before.width);
  await g.locator("#minus").click();
  await g.locator("#fit").click();
  assert.ok(
    await g
      .locator(".viewport")
      .evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          el.scrollHeight <= el.clientHeight + 1,
      ),
  );
  await p.keyboard.press("Escape");
  assert.equal(await g.locator("dialog[open]").count(), 0);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= 360),
  );
  await g.locator("#expand").click();
  await p.evaluate(() => refresh({ user: { is_admin: false } }));
  assert.equal(await p.locator("dialog[open]").count(), 0);
  assert.equal(
    await p.locator("sonoff-toolkit-binding-map:visible").count(),
    0,
  );
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("reciprocal and self bindings preserve endpoints and distinct paths after a live refresh", async (t) => {
  const p = await demo(t);
  const v = await mapData(p);
  await p.evaluate(() => {
    const addr = (id) => h.devices[id].identifiers[0][1];
    const row = {
      source: addr("light"),
      source_ep: 2,
      cluster: 6,
      label: "On/Off",
      target: addr("remote"),
      target_ep: 1,
    };
    window.readTable = () => ({
      time: 1770000001,
      rows: [row, { ...row, target: row.source, target_ep: 3 }],
    });
  });
  await v.locator("#sources summary").click();
  await v
    .locator("#sources .unit")
    .filter({ hasText: "lamp" })
    .getByRole("button")
    .click();
  await v.locator("input").fill("On/Off");
  const g = v.locator("#graph");
  assert.equal(await g.locator(".vertex").count(), 5);
  assert.equal(await g.locator(".vertex.coordinator").count(), 1);
  const paths = await g
    .locator(".stroke")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("d")));
  assert.equal(paths.length, 5);
  assert.equal(new Set(paths).size, paths.length);
  assert.ok(paths.every((path) => !/(undefined|NaN|Infinity)/.test(path)));
  await g.locator(".wire").last().press("Space");
  assert.match(await g.locator(".detail").textContent(), /EP 2.*EP 3/);
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("coordinator-only map shows every source immediately and supports fit and search", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const zha = h.callWS;
    const hub = h.devices.coordinator.identifiers[0][1];
    const rows = Array.from({ length: 32 }, (_, i) => ({
      ieee: "00:aa:bb:cc:dd:ee:ff:" + i.toString(16).padStart(2, "0"),
      name: "Switch " + i,
      available: true,
    }));
    window.cache = Object.fromEntries(
      rows.map(({ ieee }) => [
        ieee,
        {
          time: 1770000000,
          rows: [
            {
              source: ieee,
              source_ep: 1,
              target: hub,
              target_ep: 1,
              cluster: 6,
              label: "On/Off",
            },
          ],
        },
      ]),
    );
    refresh({
      language: "en-GB",
      callWS: async (data) =>
        data.type === "zha/devices"
          ? [...(await zha(data)), ...rows]
          : zha(data),
    });
  });
  const block = p.locator("#binding-center");
  await block.locator(":scope > summary").click();
  const v = block.locator("sonoff-toolkit-bindings"),
    graph = v.locator("#graph");
  await graph.locator(".vertex.coordinator").waitFor();
  assert.equal(await v.locator("select").inputValue(), "all");
  assert.equal(
    await v.getByRole("button", { name: "Show all bindings" }).count(),
    0,
  );
  assert.equal(await graph.locator(".coordinator").count(), 1);
  assert.equal(await graph.locator(".wire").count(), 32);
  await v.locator("#list-mode").click();
  assert.equal(await v.locator("#results article").count(), 32);
  await v.locator("#map-mode").click();
  await graph.locator("#fit").click();
  assert.ok(
    await graph
      .locator(".viewport")
      .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  );
  await v.locator("input").fill("Switch 26");
  assert.equal(await graph.locator(".wire").count(), 1);
  assert.match(
    await graph.locator(".count").textContent(),
    /2 devices · 1 binding$/,
  );
  await graph.locator(".vertex.coordinator").click();
  assert.match(
    await graph.locator(".detail").textContent(),
    /Switch 26.*→ Coordinator/,
  );
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("confirmed binding and unbinding recheck both devices after availability changes", async (t) => {
  const p = await demo(t),
    s = p.locator(siren).first();
  const source = "00:11:22:33:10:00:00:01";
  const target = "00:11:22:33:10:00:00:02";
  await p.evaluate(() => {
    const ws = h.callWS;
    refresh({
      callWS: async (q) => {
        const rows = await ws(q);
        if (!["zha/devices", "zha/devices/bindable"].includes(q.type))
          return rows;
        return rows.map((r) => ({ ...r, available: r.ieee !== window.lost }));
      },
    });
  });
  await s.locator("#binding").click();
  await s.locator("#source").selectOption(source);
  await s.locator("#target").selectOption(target);
  for (const [op, lost] of [
    ["bind", source],
    ["unbind", target],
  ]) {
    await s.locator("#" + op).click();
    await p.evaluate((id) => {
      window.lost = id;
    }, lost);
    await s.locator("#confirm").click();
    await s.locator("#feedback[role=alert]").waitFor();
    assert.deepEqual(await p.evaluate(() => writes), []);
  }
});

test("a lost binding reply releases the form and never repeats the request", async (t) => {
  const p = await demo(t),
    s = p.locator(siren).first();
  await p.clock.install();
  await p.evaluate(() => {
    const ws = h.callWS;
    refresh({
      callWS: async (q) => {
        const response = await ws(q);
        if (q.type === "zha/devices/bind") return new Promise(() => {});
        return response;
      },
    });
  });
  await s.locator("#binding").click();
  await s.locator("#source").selectOption("00:11:22:33:10:00:00:01");
  await s.locator("#target").selectOption("00:11:22:33:10:00:00:02");
  await s.locator("#bind").click();
  await s.locator("#confirm").click();
  await p.waitForFunction(() => writes.length === 1);
  await p.clock.fastForward(16000);
  await s.locator("#feedback[role=alert]").waitFor();
  assert.match(await s.locator("#feedback").textContent(), /超时.*绑定表/);
  assert.equal(await s.locator("#bind").isEnabled(), true);
  assert.equal(await p.evaluate(() => writes.length), 1);
});
