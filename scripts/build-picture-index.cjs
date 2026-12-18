// Run with a pinned zigbee-herdsman-converters on NODE_PATH and a recursive
// GitHub tree JSON as argv[2]. Only www/picture-index.js is regenerated.
// Neither HA nor the browser needs a running Z2M instance or converter code.
const { readFileSync, writeFileSync } = require("node:fs");
const { join, dirname } = require("node:path");
const assert = require("node:assert/strict");
const pkg = "zigbee-herdsman-converters";
const version = "26.139.0";
const revision = "96a293d11d1f276c54a7b744d57635f6fd877011";
assert.equal(require(pkg + "/package.json").version, version);
const definitions = require(pkg + "/devices/index").default;
const tree = JSON.parse(readFileSync(process.argv[2], "utf8"));
assert.equal(tree.sha, revision);
assert.equal(tree.truncated, false);
const files = new Set(
  tree.tree
    .filter((f) => f.type === "blob" && f.size > 0)
    .map((f) => f.path.match(/^public\/images\/devices\/([^/\\]+)\.png$/)?.[1])
    .filter(Boolean),
);

// Match Zigbee2MQTT's docgen filename convention, but never substitute a
// differently branded parent photo for a missing white-label picture.
function picture({ model }) {
  const name = model.replace(/[\/:' ]/g, "-");
  return files.has(name) ? name : null;
}

const mqtt = new Map(),
  zha = new Map();
const clean = (s) => s?.replace(/\0+$/, "").trim().toLowerCase();
function add(table, manufacturer, model, file) {
  const vendor = clean(manufacturer),
    code = clean(model);
  if (!vendor || !code || ["sonoff", "itead", "ewelink"].includes(vendor))
    return;
  assert(!vendor.includes("|") && !code.includes("|"));
  const key = vendor + "|" + code;
  // A collision stays unresolved even if a third definition repeats one side.
  table.set(key, table.has(key) && table.get(key) !== file ? null : file);
}

// HA's ZHA manufacturer strings for these brands differ from their Z2M names.
// Apply aliases only on ZHA, never to MQTT discovery.
const aliases = new Map([
  ["IKEA", "IKEA of Sweden"],
  ["Philips", "Signify Netherlands B.V."],
  ["Aqara", "LUMI"],
  ["Xiaomi", "LUMI"],
]);
function simple(f) {
  return Object.keys(f).every((k) =>
    ["manufacturerName", "modelID", "priority"].includes(k),
  );
}

// Evaluate the labels inside the matched parent, just as Z2M does. If a
// hardware revision or endpoint signature is needed, don't guess from HA.
function fingerprintPicture(def, manufacturer, model) {
  const matches = new Set();
  for (const label of def.whiteLabel || []) {
    for (const f of label.fingerprint || []) {
      if (
        (f.manufacturerName && f.manufacturerName !== manufacturer) ||
        (f.modelID && f.modelID !== model)
      )
        continue;
      if (!simple(f)) return null;
      matches.add(picture(label));
    }
  }
  if (matches.size > 1) return null;
  return matches.size ? [...matches][0] : picture(def);
}

const restricted = new Set(
  definitions
    .flatMap((d) => d.fingerprint || [])
    .filter((f) => f.modelID && !f.manufacturerName)
    .map((f) => clean(f.modelID)),
);
// A shared Tuya model ID or a revision-specific definition needs more
// information than the marketing vendor and a bare Zigbee model.
function allowModel(model) {
  const code = clean(model);
  return code && !/^ts[0-9a-f]{4}$/.test(code) && !restricted.has(code);
}

for (const def of definitions) {
  for (const product of [def, ...(def.whiteLabel || [])]) {
    const vendor = product.vendor ?? def.vendor;
    const file = picture(product);
    add(mqtt, vendor, product.model, file);
    // Some ZHA device entries already have the product SKU. Resolve it in
    // the same collision table as raw model IDs, including missing photos.
    if (allowModel(product.model)) {
      add(zha, vendor, product.model, file);
      add(zha, aliases.get(vendor), product.model, file);
    }
  }
  for (const model of def.zigbeeModel || []) {
    if (!allowModel(model)) continue;
    for (const vendor of [def.vendor, aliases.get(def.vendor)].filter(Boolean))
      add(zha, vendor, model, fingerprintPicture(def, vendor, model));
  }
  for (const f of def.fingerprint || []) {
    const { manufacturerName, modelID } = f;
    if (!manufacturerName || !modelID) continue;
    add(
      zha,
      manufacturerName,
      modelID,
      simple(f) && !restricted.has(clean(modelID))
        ? fingerprintPicture(def, manufacturerName, modelID)
        : null,
    );
  }
}

// Store identical pairs only once. Neither transport can fall through to
// matches that were rejected for it during generation.
const common = new Map();
for (const [key, file] of mqtt) {
  if (file && zha.get(key) === file) {
    common.set(key, file);
    mqtt.delete(key);
    zha.delete(key);
  }
}
assert(common.size > 4000, "incomplete picture index");
function writeTable(name, entries) {
  const keys = [...entries.keys()].filter((k) => entries.get(k)).sort();
  console.log(name, keys.length, "pairs");
  const rows = keys.map(
    (k) => `  ${JSON.stringify(k)}: ${JSON.stringify(entries.get(k))},`,
  );
  return `export const ${name} = {\n${rows.join("\n")}\n};\n`;
}
const license = readFileSync(
  join(dirname(require.resolve(pkg + "/package.json")), "LICENSE"),
  "utf8",
).trim();
writeFileSync(
  join(__dirname, "../custom_components/sonoff_toolkit/www/picture-index.js"),
  "// Generated by scripts/build-picture-index.cjs from " +
    pkg +
    " " +
    version +
    ".\n" +
    "// Only exact brand|model keys and PNGs in the pinned Z2M tree are included.\n" +
    "/*\n" +
    license +
    "\n*/\n" +
    "export const revision = " +
    JSON.stringify(revision) +
    ";\n" +
    writeTable("common", common) +
    writeTable("mqtt", mqtt) +
    writeTable("zha", zha),
);
