import { catalog } from "./catalog.js";
const originals = new WeakMap();

// Keep a vector while the local PNG loads. A card editor can switch devices
// during the request, so never let a late image replace the new selection.
export function showDeviceImage(header, product) {
  if (header.dataset.picture === product) return;
  const current = header.querySelector(":scope > :is(svg,img)");
  if (!current) return;
  if (!originals.has(header)) originals.set(header, current);
  const fallback = originals.get(header);
  if (current !== fallback) current.replaceWith(fallback);
  header.dataset.picture = product;
  const file = catalog.get(product)?.photo;
  if (!file || fallback.localName === "img") return;
  const photo = new Image();
  photo.alt = "";
  photo.onload = () => {
    if (header.dataset.picture === product) fallback.replaceWith(photo);
  };
  photo.src = new URL(`./devices/${file}.png`, import.meta.url).href;
}
