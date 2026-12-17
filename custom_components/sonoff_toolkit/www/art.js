// Original vector illustrations. No remote resources in dashboards.
export function illustration(product) {
  const dot = (cx, cy, r = 1.8) =>
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#96aac6"/>`;
  const oval = (cx, cy, rx, ry, fill = "url(#face)") =>
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="#afc1dc" stroke-width="1.1"/>`;
  const pill = (x, y, w, h, r = 9) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#shell)" stroke="#b2c3de" stroke-width="1.2"/>`;
  const body = () => {
    switch (product) {
      case "SNZB-01P":
        return `${pill(5, 27, 90, 59, 30)}${oval(50, 43, 45, 34)}${oval(50, 41, 26, 20, "url(#lens)")}${oval(30, 76, 4, 3)}`;
      case "SNZB-01M":
        return `${oval(50, 53, 44, 44, "url(#shell)")}${oval(50, 48, 44, 44)}<path d="M50 5v86M7 48h86" fill="none" stroke="#aec0d7" stroke-width="2"/>${dot(31, 29)}${dot(66, 29)}${dot(72, 29)}${dot(27, 66)}${dot(33, 66)}${dot(30, 71)}${dot(66, 66)}${dot(72, 66)}${dot(66, 72)}${dot(72, 72)}`;
      case "SNZT-03P":
        return `<g transform="rotate(21 50 50)">${oval(15, 46, 12, 29, "url(#shell)")}${pill(14, 36, 30, 19)}${pill(23, 15, 64, 64, 25)}${oval(72, 47, 24, 31)}${oval(72, 45, 13, 16, "url(#lens)")}${dot(72, 67, 3)}</g>`;
      case "SNZB-04P":
        return `${pill(9, 6, 52, 89, 12)}${pill(67, 23, 24, 47, 6)}<path d="M49 47h7m16 0h6" stroke="#879ebe" stroke-width="2"/>`;
      case "SNZB-04PR2":
      case "SNZT-04P":
        return `${pill(12, 3, 43, 94, 8)}${pill(65, 4, 22, 31, 5)}<path d="M20 8v79M70 7v25" stroke="#c8d6ea" stroke-width="2"/><path d="M44 20h7m17 0h6" stroke="#8ea1c1" stroke-width="1.8"/>`;
      default: {
        const radar = product === "SNZB-06P";
        return `${pill(17, 82, 66, 14, 7)}${oval(50, 22, radar ? 26 : 14, radar ? 12 : 17, "url(#lens)")}<path d="M22 18Q50 14 78 18V56Q78 85 51 85Q22 85 22 56Z" fill="url(#shell)" stroke="#b3c5df" stroke-width="1.4"/><path d="M22 55h56" stroke="#d3dff2"/>${oval(50, radar ? 43 : 30, 5, 4)}${radar ? dot(50, 43, 2) : ""}`;
      }
    }
  };
  return `<svg class="product" aria-hidden="true" viewBox="0 0 100 100"><defs>
 <linearGradient id="shell"><stop stop-color="#c9d8ef"/><stop offset=".25" stop-color="#fcfdff"/><stop offset=".7" stop-color="#e9eefc"/><stop offset="1" stop-color="#b8cbe7"/></linearGradient>
 <linearGradient id="face" x2=".6" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#e2ebfb"/></linearGradient>
 <radialGradient id="lens" cx=".4" cy=".25" r=".9"><stop stop-color="white"/><stop offset="1" stop-color="#b7ceee"/></radialGradient>
 </defs>${body()}</svg>`;
}
