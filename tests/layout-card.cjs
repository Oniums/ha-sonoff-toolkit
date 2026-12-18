const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const loadCards = require("./load.cjs");

function setup(models) {
  const devices = {},
    entities = {},
    states = {};
  window.writes = [];
  const versions = ["0x00001000", "0x00001004", "0x00002202", "0x00009101"];
  models.forEach((model, i) => {
    const id = "sample" + i,
      platform = model.startsWith("SNZT") ? "matter" : "zha";
    devices[id] = {
      id,
      name: model,
      model,
      manufacturer: "SONOFF",
      sw_version: versions[i] || "1.2.3",
      identifiers: [
        [
          platform,
          platform === "zha"
            ? `00:11:22:33:44:5${i % 10}:10:${String(i).padStart(2, "0")}`
            : "matter_" + id,
        ],
      ],
    };
    function add(name, key, state, attributes = {}) {
      const entity_id = name + "_" + i;
      entities[entity_id] = {
        entity_id,
        device_id: id,
        platform,
        translation_key: key,
      };
      states[entity_id] = {
        entity_id,
        state,
        attributes,
        last_changed: "2026-12-14T05:28:11Z",
      };
    }
    if (model === "SNZB-09P") {
      add("switch.active", "alarm_active", "off");
      add("sensor.cell", null, "100.0", {
        device_class: "battery",
        unit_of_measurement: "%",
      });
      add("binary_sensor.case", "tamper", "on");
      add("binary_sensor.supply", "external_power", "off");
      add("number.duration", "alarm_duration", "4", {
        min: 1,
        max: 900,
        step: 1,
      });
      add("select.tone", "alarm_sound_type", "Classic Siren", {
        options: ["Classic Siren", "Doorbell"],
      });
      add("select.volume", "alarm_volume_level", "LOW", {
        options: ["LOW", "HIGH"],
      });
      add("switch.sound", "alarm_sound_enable", "on");
      add("switch.light", "alarm_light_enable", "on");
    } else if (model === "SNZB-06P24") {
      add("binary_sensor.motion", "occupancy", "on", {
        device_class: "occupancy",
      });
      add("sensor.lux", "illuminance", "84", {
        device_class: "illuminance",
        unit_of_measurement: "lx",
      });
      add("button.learn", "spatial_learning", "unknown");
      add("sensor.phase", "spatial_learning_ui_state", "idle");
      add("number.delay", "pir_o_to_u_delay", "15", { min: 15, max: 43199 });
      add("number.trim", "fine_tune_sensitivity", "0");
      add("number.offset", "illumination_offset", "0");
      for (const k of [0, 2, 3, 4, 5, 6, 7])
        add("switch.zone" + k, `zone_${k}_enable`, "on");
    } else if (model.includes("01")) {
      add("event.press", "button", "2026-12-14T05:57:00Z", {
        device_class: "button",
        friendly_name: model.endsWith("1P")
          ? "eWeLink SNZB-01P Button"
          : "Button 3",
        event_type: "long_press_start",
      });
    } else {
      const door = model.includes("04");
      add("binary_sensor.state", null, door ? "off" : "on", {
        device_class: door ? "door" : "motion",
      });
      if (model !== "SNZB-06P")
        add("sensor.cell", null, "92.0", {
          device_class: "battery",
          unit_of_measurement: "%",
        });
      if (door)
        add("binary_sensor.case", "tamper", "off", { device_class: "tamper" });
      else {
        add("sensor.ambient", "last_illumination_state", "dark");
        add("number.delay", "presence_detection_timeout", "30", {
          min: 5,
          max: 60,
          step: 1,
        });
      }
    }
  });
  window.h = {
    devices,
    entities,
    states,
    language: "zh-Hans",
    user: { is_admin: true },
    areas: {},
    callService: async (...args) => writes.push(args),
    callWS: async (msg) => {
      if (msg.type === "device_automation/trigger/list") return [];
      if (msg.type === "zha/device")
        return {
          ieee: msg.ieee,
          device_reg_id: "sample0",
          model: "SNZB-09P",
          device_type: "EndDevice",
          signature: {},
          neighbors: [],
        };
      if (msg.type === "search/related") return {};
      throw Error(msg.type);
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

const models = [
  "SNZB-09P",
  "SNZB-06P24",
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
async function demo(t, count = 4) {
  const browser = await chromium.launch({
    channel: "chrome",
    executablePath: process.env.CHROME_BIN || undefined,
    chromiumSandbox: process.env.CHROME_SANDBOX === "1",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    hasTouch: true,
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
  await page.evaluate(setup, models.slice(0, count));
  return page;
}

async function boxes(page) {
  // Wait for resize observation and the grid layout it schedules.
  return page.locator("ha-card").evaluateAll(async (cards) => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    return cards.map((c) => c.getBoundingClientRect().toJSON());
  });
}
function checkPacking(items, columns) {
  const first = items.slice(0, columns);
  assert.equal(new Set(items.map((b) => b.left)).size, columns);
  assert.ok(first.every((b) => b.top === first[0].top));
  const bottoms = new Map();
  for (const b of items) {
    if (bottoms.has(b.left)) {
      const previous = bottoms.get(b.left);
      assert.ok(previous - Math.min(...bottoms.values()) < 4);
      assert.ok(b.top - previous >= 15.9 && b.top - previous < 20.1);
    }
    bottoms.set(b.left, b.bottom);
  }
}
test("persisted manual types select each exact model on supported transports", async (t) => {
  const p = await demo(t, models.length);
  for (const via of ["zha", "matter"]) {
    const matched = await p.evaluate(
      ({ via, models }) => {
        const devices = {},
          entities = {};
        for (const [id, d] of Object.entries(h.devices))
          devices[id] = { ...d, identifiers: [[via, d.identifiers[0][1]]] };
        for (const [id, e] of Object.entries(h.entities))
          entities[id] = { ...e, platform: via };
        return models.map((model, i) => {
          const conf = {
            device: "sample" + i,
            type:
              "custom:sonoff-toolkit-" +
              model.toLowerCase().replace("-", "") +
              "-card",
          };
          const card = document.createElement(conf.type.slice(7));
          card.setConfig(JSON.parse(JSON.stringify(conf)));
          card.hass = { ...h, devices, entities };
          document.body.append(card);
          const match =
            !card.hidden &&
            card.deviceId === conf.device &&
            card.entries.length > 0 &&
            card.entries.every((e) => e.device_id === conf.device);
          card.remove();
          return match;
        });
      },
      { via, models },
    );
    assert.deepEqual(
      matched,
      models.map((m) => via === "zha" || m.startsWith("SNZT-")),
    );
  }
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("registered models reflow in both themes, locales and keyboard navigation", async (t) => {
  const p = await demo(t, models.length);
  const table = readFileSync(path.join(__dirname, "../README.md"), "utf8");
  const rows = [...table.matchAll(/^\| (SNZ[BT]-[A-Z0-9]+) \| ([^|]+) \|/gm)];
  assert.deepEqual(rows.map((m) => m[1]).sort(), [...models].sort());
  for (const [, model, via] of rows)
    assert.equal(via, model.startsWith("SNZT") ? "ZHA / Matter" : "ZHA");
  assert.deepEqual(
    await p.evaluate(async () =>
      [...(await import("/shared.js")).products.keys()].sort(),
    ),
    ["@entities", ...models].sort(),
  );
  for (const language of ["en", "zh-Hans"]) {
    for (const theme of ["light", "dark"]) {
      await p.evaluate(
        ({ language, theme }) => {
          const dark = theme === "dark";
          document.body.style.cssText = `color-scheme:${theme};background:${dark ? "#121212" : "#f3f5f7"};
          --card-background-color:${dark ? "#202124" : "#fff"};
          --primary-text-color:${dark ? "#fff" : "#172842"};
          --secondary-text-color:${dark ? "#cad6e2" : "#536271"}`;
          refresh({ language });
        },
        { language, theme },
      );
      for (const width of [320, 390, 768, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        const layout = await boxes(p);
        assert.equal(layout.length, models.length);
        assert.equal(
          await p.evaluate(() => document.documentElement.scrollWidth),
          width,
        );
        for (const [i, a] of layout.entries()) {
          assert.ok(a.left >= 0 && a.right <= width && a.bottom > a.top);
          for (const b of layout.slice(i + 1))
            assert.ok(
              a.right <= b.left ||
                b.right <= a.left ||
                a.bottom <= b.top ||
                b.bottom <= a.top,
              "overlap",
            );
        }
        if (process.env.TOOLKIT_SCREENSHOTS && [390, 1440].includes(width))
          await p.screenshot({
            timeout: 15000,
            fullPage: true,
            path: `${process.env.TOOLKIT_SCREENSHOTS}/${theme}-${language}-${width}.png`,
          });
      }
    }
  }
  await p.locator("sonoff-toolkit-snzb09p-card summary").focus();
  await p.keyboard.press("Enter");
  assert.ok(await p.locator("#alarm_duration").isVisible());
  await p.keyboard.press("Space");
  assert.ok(await p.locator("#alarm_duration").isHidden());
  await p.setViewportSize({ width: 390, height: 820 });
  await p.locator("sonoff-toolkit-snzb09p-card summary").tap();
  assert.ok(await p.locator("#alarm_duration").isVisible());
  await p.locator("sonoff-toolkit-snzb09p-card summary").tap();
  assert.ok(await p.locator("#alarm_duration").isHidden());
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("sidebar and dashboard reflow under the shortest card while an alarm draft is open", async (t) => {
  const p = await demo(t);
  const size = (width) => p.setViewportSize({ width, height: 900 });
  await size(1619);
  checkPacking(await boxes(p), 4);
  await size(1200);
  let layout = await boxes(p);
  checkPacking(layout, 3);
  assert.equal(layout[3].left, layout[2].left);
  await size(820);
  checkPacking(await boxes(p), 2);
  await p.locator("sonoff-toolkit-snzb09p-card summary").click();
  await p.locator("#alarm_duration").fill("24");
  const expanded = await boxes(p);
  checkPacking(expanded, 2);
  await size(370);
  checkPacking(await boxes(p), 1);
  await p.evaluate(() => {
    const list = panel.shadowRoot.querySelector("sonoff-toolkit-devices");
    list.removeAttribute("panel");
    document.body.append(list);
    panel.remove();
  });
  await size(1200);
  checkPacking(await boxes(p), 3);
  assert.equal(await p.locator("#alarm_duration").inputValue(), "24");
  await p.locator("sonoff-toolkit-snzb09p-card summary").click();
  checkPacking(await boxes(p), 3);
  assert.deepEqual(await p.evaluate(() => writes), []);
});
test("all supported models share firmware, icons and visible labels in both languages", async (t) => {
  const p = await demo(t, models.length);
  for (const language of ["en", "zh-Hans"]) {
    await p.evaluate((language) => refresh({ language }), language);
    const metrics = await p.locator(".metrics").evaluateAll((blocks) =>
      blocks.map((b) =>
        Array.from(b.children)
          .filter((r) => !r.hidden)
          .map((r) => ({
            key: r.dataset.metric,
            path: r.querySelector("svg path").getAttribute("d"),
            label: r.querySelector(".label").innerText,
            value: r.querySelector("b").innerText,
          })),
      ),
    );
    assert.equal(metrics.length, models.length);
    const icons = new Map();
    for (const [i, fields] of metrics.entries()) {
      assert.equal(fields[0].key, "firmware", models[i]);
      assert.equal(fields[0].label, language === "en" ? "Firmware" : "固件");
      assert.equal(
        fields[0].value,
        ["0x00001000", "0x00001004", "0x00002202", "0x00009101"][i] || "1.2.3",
      );
      for (const field of fields) {
        assert.ok(field.path && field.label && field.value);
        if (icons.has(field.key))
          assert.equal(field.path, icons.get(field.key));
        icons.set(field.key, field.path);
      }
    }
    assert.deepEqual(
      metrics[0].map((m) => m.key),
      ["firmware", "battery", "power", "tamper"],
    );
    assert.equal(metrics[0][1].value, "100%");
    assert.equal(metrics[1][1].value, "84 lx");
    assert.equal(
      metrics[4].find((m) => m.key === "light").value,
      language === "en" ? "Dark" : "暗",
    );
    assert.equal(icons.size, 5);
    const badges = await p
      .locator("header .status")
      .evaluateAll((els) =>
        els.map((el) => [
          el.textContent,
          el.dataset.state,
          getComputedStyle(el).color,
        ]),
      );
    assert.deepEqual(badges[1], badges[models.indexOf("SNZB-06P")]);
    checkPacking(await boxes(p), 3);
  }
  assert.equal(await p.locator(".insight b").first().innerText(), "长按");
  assert.match(await p.locator(".insight b").nth(1).innerText(), /3.*长按/);
});
test("zero, unavailable, disabled, missing and unknown stay distinct", async (t) => {
  const p = await demo(t);
  const read = (state) =>
    p.evaluate((value) => {
      const id = "sensor.cell_0",
        ref = { ...h.entities[id], disabled_by: null };
      const states = { ...h.states, [id]: { ...h.states[id], state: value } };
      const entities = { ...h.entities, [id]: ref };
      if (value === "disabled") ref.disabled_by = "user";
      if (value === "missing") delete entities[id];
      refresh({ language: "en", entities, states });
      return panel.shadowRoot
        .querySelector("sonoff-toolkit-devices")
        .cards.get("sample0")
        .shadowRoot.querySelector("#battery").textContent;
    }, state);
  for (const [key, expected] of [
    ["0", "0%"],
    ["unknown", "Unknown"],
    ["unavailable", "Unavailable"],
    ["disabled", "Disabled"],
    ["missing", "No entity"],
  ])
    assert.equal(await read(key), expected);
});

test("firmware fallback cannot borrow an available upgrade, another device, transport or disabled entity", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const devices = { ...h.devices },
      states = { ...h.states },
      entities = { ...h.entities };
    for (const [id, d] of Object.entries(devices))
      devices[id] = {
        ...d,
        sw_version: id === "sample3" ? "0xabc" : "unknown",
      };
    function add(id, device, version, config = {}) {
      const entity_id = "update." + id;
      entities[entity_id] = {
        entity_id,
        device_id: "sample" + device,
        platform: "zha",
        ...config,
      };
      states[entity_id] = {
        entity_id,
        attributes: {
          device_class: "firmware",
          installed_version: version,
          latest_version: "9.9.9",
        },
      };
    }
    add("other", 1, "1.0.4");
    add("disabled", 0, "8.8.8", { disabled_by: "user" });
    add("matter", 0, "7.7.7", { platform: "matter" });
    add("update", 0, null);
    add("priority", 3, "1.0.9");
    refresh({ devices, entities, states });
  });
  const versions = p.locator(".metrics #firmware");
  assert.deepEqual(await versions.allInnerTexts(), [
    "—",
    "1.0.4",
    "—",
    "0x00000ABC",
  ]);
  await p.evaluate(() =>
    refresh({
      states: {
        ...h.states,
        "update.update": {
          entity_id: "update.update",
          attributes: { installed_version: "0Xab34", device_class: "firmware" },
        },
      },
    }),
  );
  assert.deepEqual(await versions.allInnerTexts(), [
    "0x0000AB34",
    "1.0.4",
    "—",
    "0x00000ABC",
  ]);
  await p.locator("#manage").first().click();
  await p.locator("dialog .summary").waitFor();
  assert.match(await p.locator("dialog:visible").innerText(), /0x0000AB34/);
});

test("narrow columns, long device names and expanded settings keep all controls inside the card", async (t) => {
  const p = await demo(t, models.length);
  const issues = await p.evaluate(async () => {
    const result = [];
    const list = panel.shadowRoot.querySelector("sonoff-toolkit-devices");
    const cards = [...list.cards.values()];
    cards[0].shadowRoot.querySelector("details").open = true;
    const devices = {
      ...h.devices,
      sample2: {
        ...h.devices.sample2,
        area_id: "hall",
        name_by_user: "HallwayButtonWithAnUnusuallyLongName",
        sw_version: "Test-VendorBuild_2026.12.14.1.1234567890",
      },
    };
    for (const language of ["en", "zh-Hans"]) {
      refresh({
        language,
        devices,
        areas: { hall: { name: "Upstairs hallway by the bedroom window" } },
      });
      for (const width of [
        240, 280, 300, 320, 350, 365, 380, 400, 440, 510, 640,
      ]) {
        for (const card of cards) card.style.width = width + "px";
        for (const card of cards) {
          const root = card.shadowRoot;
          const nav = root.querySelector("sonoff-toolkit-links").shadowRoot;
          for (const node of [
            ...root.querySelectorAll(
              "ha-card, header, .device, .identity, .body, .metric, .settings, .adjust, .line, .insight, .setting, .status",
            ),
            ...nav.querySelectorAll("nav, nav button"),
          ]) {
            if (node.clientWidth && node.scrollWidth > node.clientWidth + 1)
              result.push([
                language,
                width,
                card.localName,
                node.className || node.localName,
                node.scrollWidth - node.clientWidth,
              ]);
          }
          // A star on its own line still fits inside the card, so check both axes.
          const id = root.querySelector(".identity").getBoundingClientRect();
          const pin = root.querySelector(".favorite").getBoundingClientRect();
          if (
            !pin.width ||
            pin.left < id.right - 1 ||
            Math.abs(pin.top + pin.height / 2 - id.top - id.height / 2) > 1
          )
            result.push([
              language,
              width,
              card.localName,
              "misaligned favorite",
            ]);
          const action = nav.querySelector("#automation span");
          if (action.offsetHeight > 23)
            result.push([
              language,
              width,
              card.localName,
              "split automation label",
            ]);
        }
      }
    }
    return result;
  });
  assert.deepEqual(issues, []);
});

test("manual cards and the list share live readings, hide admin tools and disable preview commands", async (t) => {
  const p = await demo(t);
  await p.evaluate(() => {
    const list = panel.shadowRoot.querySelector("sonoff-toolkit-devices");
    window.manual = document.createElement(list.cards.get("sample0").localName);
    manual.setConfig({ device: "sample0" });
    manual.hass = h;
    document.body.append(manual);
    const states = {
      ...h.states,
      "sensor.cell_0": { ...h.states["sensor.cell_0"], state: "91.0" },
    };
    refresh({ states, user: { is_admin: false } });
    manual.hass = h;
  });
  assert.deepEqual(await p.locator("#battery:visible").allInnerTexts(), [
    "91%",
    "91%",
  ]);
  assert.equal(await p.evaluate(() => manual.$(".favorite").offsetWidth), 0);
  assert.equal(
    await p.locator("#manage:visible, sonoff-toolkit-links:visible").count(),
    0,
  );
  await p.evaluate(() => {
    refresh({ user: { is_admin: true } });
    panel.shadowRoot.querySelector("sonoff-toolkit-devices").preview = true;
    manual.preview = true;
  });
  assert.equal(await p.locator("#firmware-center:visible").count(), 0);
  assert.equal(
    await p.locator("#manage:visible, sonoff-toolkit-links:visible").count(),
    0,
  );
  assert.equal(
    await p
      .locator(
        "#alarm:enabled, .setting input:enabled, .zone:enabled, #open:enabled",
      )
      .count(),
    0,
  );
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("inventory filters by room, address, availability and pin without losing edits", async (t) => {
  const p = await demo(t, 11);
  await p.evaluate(() => {
    refresh({
      user: { is_admin: true, id: "resident" },
      devices: {
        ...h.devices,
        sample0: { ...h.devices.sample0, area_id: "a" },
      },
      areas: { a: { name: "Kitchen" } },
      states: Object.fromEntries(
        Object.entries(h.states).map(([id, e]) => [
          id,
          {
            ...e,
            state: id.endsWith("_2")
              ? "unavailable"
              : id === "sensor.cell_0"
                ? "0"
                : e.state,
          },
        ]),
      ),
    });
  });
  const count = () => p.locator("ha-card:visible").count();
  assert.equal(await p.locator('[data-kind="low"] b').innerText(), "1");
  await p.locator('[data-kind="offline"]').click();
  assert.equal(await count(), 1);
  await p.locator("#reset").click();
  await p.locator("#room").selectOption("a");
  assert.equal(await count(), 1);
  const header = p.locator("ha-card:visible header");
  const before = await header.boundingBox();
  await p.locator(".favorite:visible").click();
  assert.equal(
    await p.locator(".favorite:visible").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal((await header.boundingBox()).height, before.height);
  await p.locator("#reset").click();
  await p.locator('[data-kind="pinned"]').click();
  assert.equal(await count(), 1);
  await p.locator("#reset").click();
  await p.locator("#category").selectOption("button");
  assert.equal(await count(), 2);
  await p.locator("#search").fill("0011223344521002");
  assert.equal(await count(), 1);
  await p.evaluate(() => refresh({ user: { is_admin: true, id: "another" } }));
  assert.equal(await count(), 11);
  assert.equal(await p.locator('[data-kind="pinned"] b').innerText(), "0");
  assert.deepEqual(await p.evaluate(() => writes), []);
});

test("Spanish regional locale covers all models and switches back to English without resetting the list", async (t) => {
  const p = await demo(t, 11);
  await p.setViewportSize({ width: 320, height: 800 });
  await p.evaluate(() => refresh({ language: "es-MX" }));
  assert.equal(
    await p.locator("[data-kind=all] span").innerText(),
    "Dispositivos",
  );
  assert.match(
    await p.locator("sonoff-toolkit-snzb01m-card h2").innerText(),
    /Interruptor/,
  );
  assert.match(
    await p.locator("sonoff-toolkit-snzb09p-card h2").innerText(),
    /Sirena/,
  );
  assert.match(
    await p.locator("sonoff-toolkit-snzb06p24-card h2").innerText(),
    /Sensor de presencia/,
  );
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await p.evaluate(() => refresh({ language: "fr" }));
  assert.equal(
    await p.locator("[data-kind=all] span").innerText(),
    "All devices",
  );
  assert.equal(await p.locator("ha-card").count(), 11);
});

test("each header uses its local product image and falls back on PNG failure", async (t) => {
  const page = await demo(t, models.length);
  const photos = page.locator("ha-card header > img");
  await photos.nth(models.length - 1).waitFor();
  assert.deepEqual(
    await photos.evaluateAll((imgs) =>
      imgs.map((img) => img.naturalWidth > 0 && img.src),
    ),
    models.map((m) => `https://toolkit.test/devices/${m}.png`),
  );
  await page.locator("#manage").first().click();
  await page.locator('dialog header img[src$="/SNZB-09P.png"]').waitFor();
  // An already decoded image can be reused without a second network request.
  const fresh = await demo(t, 0);
  await fresh.route("**/devices/*.png", (r) => r.abort());
  const error = fresh.waitForEvent("requestfailed", (r) =>
    r.url().endsWith("SNZB-09P.png"),
  );
  await fresh.evaluate(() => {
    panel.remove();
  });
  await fresh.evaluate(setup, [models[0]]);
  await error;
  await fresh.locator("ha-card header > svg.siren").waitFor();
});
