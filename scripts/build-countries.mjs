// Jednorázově vytvoří zjednodušené hranice evropských států (Natural Earth 1:50m, public domain)
// pro odhad průjezdných zemí. Použití: node scripts/build-countries.mjs ne_50m_admin_0_countries.geojson
import { readFileSync, writeFileSync } from 'node:fs';
const src = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const BOX = [-25, 27, 50, 72];
const TOL = 0.015;
function dp(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let md = 0, mi = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b]; const dx = x2 - x1, dy = y2 - y1; const L = Math.hypot(dx, dy) || 1e-12;
    for (let i = a + 1; i < b; i++) { const d = L < 1e-9 ? Math.hypot(pts[i][0] - x1, pts[i][1] - y1) : Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const out = [];
for (const f of src.features) {
  const p = f.properties;
  let code = p.ISO_A2_EH && p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ISO_A2;
  if (p.ADMIN === 'Kosovo') code = 'XK';
  if (!code || code === "-99") continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const keep = [];
  for (const poly of polys) {
    const ring = poly[0];
    if (!ring.some(([x, y]) => x >= BOX[0] && x <= BOX[2] && y >= BOX[1] && y <= BOX[3])) continue;
    const s = dp(ring, TOL).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    if (s.length >= 4) keep.push(s);
  }
  if (!keep.length) continue;
  const all = keep.flat();
  const b = [Math.min(...all.map((q) => q[0])), Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[0])), Math.max(...all.map((q) => q[1]))];
  out.push({ c: code, b, p: keep });
}
writeFileSync(new URL('../src/features/travel/data/countries.json', import.meta.url), JSON.stringify(out));
console.log(out.length, 'zemí');
