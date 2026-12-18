const path = require("node:path");
// Only the request path and decoding matter here. Reuse a bundled test image
// so browser tests never depend on GitHub or download a device picture.
module.exports = loadCards;
module.exports.picture = {
  path: path.resolve(
    __dirname,
    "../custom_components/sonoff_toolkit/www/devices/SNZB-01M.png",
  ),
  contentType: "image/png",
};
async function loadCards(page, file = "dashboard.js") {
  const dir =
    process.env.TOOLKIT_WWW ||
    path.resolve(__dirname, "../custom_components/sonoff_toolkit/www");
  await page.route("https://toolkit.test/**", (route) => {
    const filename = path.basename(new URL(route.request().url()).pathname);
    if (filename.endsWith(".png"))
      return route.fulfill({
        path: path.join(dir, "devices", filename),
        contentType: "image/png",
      });
    if (filename.endsWith(".yaml"))
      return route.fulfill({
        path: path.join(dir, "blueprints", filename),
        contentType: "application/yaml",
      });
    if (filename.endsWith(".js"))
      return route.fulfill({
        path: path.join(dir, filename),
        contentType: "text/javascript",
      });
    return route.fulfill({
      body: "<!DOCTYPE html><meta charset=utf-8><main></main>",
      contentType: "text/html",
    });
  });
  await page.goto("https://toolkit.test/");
  await page.evaluate(async (src) => {
    await import(src);
    await import(src + "?second");
  }, "/" + file);
}
