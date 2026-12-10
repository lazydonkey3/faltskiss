// Geometrihjälpare. Världskoordinater: x åt höger, y nedåt (som SVG).

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const snap = (v, g) => Math.round(v / g) * g;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const r2 = (v) => Math.round(v * 100) / 100;
export const P = (x, y) => ({ x: r2(x), y: r2(y) });

export function rotPt(x, y, deg) {
  const d = ((deg % 360) + 360) % 360;
  if (d === 0) return { x, y };
  if (d === 90) return { x: -y, y: x };
  if (d === 180) return { x: -x, y: -y };
  if (d === 270) return { x: y, y: -x };
  const r = (d * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return { x: x * c - y * s, y: x * s + y * c };
}

export function normDeg(d) {
  let v = ((d % 360) + 360) % 360;
  const k = Math.round(v / 90) * 90;
  if (Math.abs(v - k) < 0.5) v = k % 360;
  return r2(v);
}

// Närmaste punkt på en sträcka a–b.
export function projSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  let t = L ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L : 0;
  t = clamp(t, 0, 1);
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { t, q, d: dist(p, q) };
}

export function nearestOnPolyline(p, pts) {
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const r = projSeg(p, pts[i], pts[i + 1]);
    if (!best || r.d < best.d) best = { ...r, seg: i };
  }
  if (!best) best = { t: 0, q: { ...pts[0] }, d: dist(p, pts[0]), seg: 0 };
  return best;
}

// Skärningspunkt mellan två sträckor (inte i ändpunkterna).
export function segIntersect(a, b, c, d, endTol = 2) {
  const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  const lr = Math.hypot(r.x, r.y), ls = Math.hypot(s.x, s.y);
  if (t * lr < endTol || (1 - t) * lr < endTol || u * ls < endTol || (1 - u) * ls < endTol) return null;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * r.x, y: a.y + t * r.y, dir: { x: r.x / lr, y: r.y / lr } };
}

// Tar bort dubbletter och mellanpunkter på en rak linje.
export function simplify(pts) {
  const out = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
    out.push({ x: r2(p.x), y: r2(p.y) });
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    if (Math.abs(cross) < 0.01 && dot >= 0) out.splice(i, 1);
  }
  if (out.length === 1) out.push({ ...out[0] });
  return out;
}

export function bboxOf(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x0, y0, x1, y1 };
}

export function arcPts(cx, cy, r, a0, a1, n = 12) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return out;
}
