const path = require("node:path");
module.exports = async function loadCards(page, file = "dashboard.js") {
  const dir = path.resolve(
    __dirname,
    "../custom_components/zha_quirks_lab/www",
  );
  await page.route("https://lab.test/**", (route) => {
    const filename = path.basename(new URL(route.request().url()).pathname);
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
  await page.goto("https://lab.test/");
  await page.evaluate(async (src) => {
    await import(src);
    await import(src + "?second");
  }, "/" + file);
};
