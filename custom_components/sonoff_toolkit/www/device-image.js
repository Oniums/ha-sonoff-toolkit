// Keep the original vector until the versioned, local PNG has loaded.
// Only pass a product from the bundled catalog, never a registry name.
export function showDeviceImage(header, product) {
  const fallback = header.querySelector(":scope > svg");
  if (!fallback || !product) return;
  const photo = new Image();
  photo.alt = "";
  photo.onload = () => fallback.replaceWith(photo);
  photo.src = new URL(
    `./devices/${encodeURIComponent(product)}.png`,
    import.meta.url,
  ).href;
}
