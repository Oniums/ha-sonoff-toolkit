// Shared by card headers, device management and the binding graph. Pictures
// never select a card, grant a capability, or alter the HA device registry.
import { catalog } from "./catalog.js";
import { transport } from "./identity.js";

const slots = new WeakMap();
const session = new Map();
const keyFor = (h) => h?.user?.id && "sonoff-toolkit:pictures:" + h.user.id;

/** The preference belongs to one HA account in this browser. */
export function onlinePictures(h) {
  const key = keyFor(h);
  if (!key) return false;
  if (session.has(key)) return session.get(key);
  try {
    return localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

/** If browser storage is blocked, retain the user's choice for this page. */
export function setOnlinePictures(h, enabled) {
  const key = keyFor(h);
  if (!key) return;
  try {
    localStorage.setItem(key, enabled ? "on" : "off");
    session.delete(key);
  } catch {
    session.set(key, enabled);
  }
}

const clean = (s) =>
  typeof s === "string" ? s.replace(/\0+$/, "").trim().toLowerCase() : "";

/** Resolve locally. Only filenames from the pinned index can reach GitHub.
 * A missing module (e.g. during an update) leaves the original icon intact. */
export async function matchPicture(via, d) {
  if (via !== "mqtt" && via !== "zha") return;
  const vendor = clean(d.manufacturer);
  const code =
    via === "mqtt"
      ? clean(d.model_id) || clean(d.model)
      : clean(d.model) || clean(d.model_id);
  if (!vendor || !code || vendor.includes("|") || code.includes("|")) return;
  const index = await import("./picture-index.js").catch(() => null);
  const key = vendor + "|" + code;
  const file = index?.common[key] || index?.[via][key];
  if (file)
    return `https://raw.githubusercontent.com/Koenkk/zigbee2mqtt.io/${index.revision}/public/images/devices/${encodeURIComponent(file)}.png`;
}

/** A new dialog needs its own fallback, even if the card has finished loading. */
export function cloneDeviceIcon(header) {
  return (
    slots.get(header)?.icon || header.querySelector(":scope > svg")
  )?.cloneNode(true);
}

/** Render a local catalog photo first. For other Zigbee devices, keep the
 * type icon visible until a permitted, current request has actually loaded. */
export function showDeviceImage(header, product, d, h) {
  const local = catalog.get(product);
  const via = !local && d && onlinePictures(h) && transport(d);
  const key = via
    ? JSON.stringify([h.user.id, via, d.manufacturer, d.model_id, d.model])
    : product;
  const prior = slots.get(header);
  if (prior && prior.key === key) return;
  const icon = prior?.icon || header.querySelector(":scope > svg");
  if (!icon) return;
  header.querySelector(":scope > img")?.replaceWith(icon);
  const slot = { key, icon };
  slots.set(header, slot);
  // Compare slot identity, not just the model. In A → B → A the first
  // request must not overwrite the second selection of A.
  function load(url) {
    if (!url || slots.get(header) !== slot || (via && !onlinePictures(h)))
      return;
    const photo = new Image();
    photo.alt = "";
    // A plain no-referrer image also avoids sending HA's Origin in a CORS request.
    if (via) photo.referrerPolicy = "no-referrer";
    photo.onload = () => {
      photo.onload = null;
      if (slots.get(header) === slot && (!via || onlinePictures(h)))
        icon.replaceWith(photo);
    };
    photo.src = url;
  }
  if (local?.photo)
    load(new URL(`./devices/${local.photo}.png`, import.meta.url).href);
  else if (via) matchPicture(via, d).then(load);
}
