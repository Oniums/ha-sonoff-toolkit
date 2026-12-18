/**
 * Compare the three public device tables with the shipped card registry.
 * Run with Node 22 and --write to replace only the marked Markdown sections.
 * In check mode any stale page exits nonzero, without modifying the checkout.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  catalog,
  dedicated,
  families,
} from "../custom_components/sonoff_toolkit/www/catalog.js";

const write = process.argv[2] === "--write";
const start = "<!-- device-catalog:start -->";
const end = "<!-- device-catalog:end -->";

for (const [file, language] of [
  ["README.md", "en"],
  ["readme-zh.md", "zh"],
  ["docs/devices.md", "both"],
]) {
  const label = (zh, en) =>
    language === "zh" ? zh : language === "en" ? en : zh + " / " + en;
  const rows = [
    `| ${label("类别", "Category")} | ${label("ZHA 专用卡", "Dedicated ZHA card")} (${dedicated.size}) | ${label("ZHA 通用卡", "Generic ZHA card")} (${catalog.size - dedicated.size}) |`,
    "| --- | --- | --- |",
  ];
  for (const [, zh, en, names] of families) {
    const models = names.split(" ");
    const column = (special) =>
      models
        .filter((model) => dedicated.has(model) === special)
        .map((model) => "`" + model + "`")
        .join(" · ") || "—";
    rows.push(`| ${label(zh, en)} | ${column(true)} | ${column(false)} |`);
  }

  const url = new URL("../" + file, import.meta.url);
  const text = readFileSync(url, "utf8");
  const parts = text.split(start);
  const tail = text.split(end);
  if (parts.length !== 2 || tail.length !== 2 || !parts[1].includes(end))
    throw new Error("Invalid device table markers in " + file);
  const next =
    parts[0] + start + "\n\n" + rows.join("\n") + "\n\n" + end + tail[1];
  if (next === text) continue;
  if (write) writeFileSync(url, next);
  else {
    console.error(
      file + " is stale. Run node scripts/sync-device-tables.mjs --write",
    );
    process.exitCode = 1;
  }
}
