const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

test("offline catalog uses the model table and preserves search across languages", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "toolkit-site-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync("python3", [join(__dirname, "../scripts/build_site.py"), dir]);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    channel: "chrome",
    chromiumSandbox: process.env.CHROME_SANDBOX === "1",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    locale: "en",
    offline: true,
    viewport: { width: 1280, height: 880 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL(join(dir, "index.html")).href);
  const models = page.locator("#models article");
  assert.equal(await models.count(), 79);
  assert.ok(
    await page.locator("header img").evaluate((el) => el.naturalWidth > 0),
  );
  assert.equal(await page.locator("h1").textContent(), "Find your device");
  assert.match(await page.locator("#guide").getAttribute("href"), /#installation$/);
  if (process.env.TOOLKIT_SCREENSHOTS)
    await page.screenshot({
      path: join(process.env.TOOLKIT_SCREENSHOTS, "catalog.png"),
      fullPage: true,
    });
  await page.selectOption("#via", "Zigbee2MQTT");
  assert.equal(await models.count(), 78);
  await page.selectOption("#via", "Matter");
  assert.deepEqual(await models.locator("h2").allTextContents(), [
    "SNZT-04P",
    "SNZT-03P",
  ]);
  await page.fill("#find", "01m");
  assert.equal(await models.count(), 0);
  await page.click("#reset");
  await page.fill("#find", "01m");
  assert.match(await models.textContent(), /16 gesture assignments/);
  await page.click("#language");
  assert.match(
    decodeURI(await page.locator("#guide").getAttribute("href")),
    /readme-zh\.md#首次安装$/,
  );
  assert.deepEqual(await models.locator("h2").allTextContents(), ["SNZB-01M"]);
  assert.match(await models.textContent(), /16 项手势配置/);
  await page.setViewportSize({ width: 320, height: 650 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.click("#reset");
  await page.locator("summary").first().click();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  assert.equal(await models.count(), 79);
  assert.deepEqual(errors, []);
});
