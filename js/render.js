// Bygger en visningslista (primitiver i världskoordinater) av ett ritningsblad.
// Samma lista används för skärmen, SVG-export och PDF-export.
//
// Primitiver:
//   { t:'pl', pts, stroke, w, dash, fill, closed, cap, join }
//   { t:'c', x, y, r, stroke, w, fill }
//   { t:'tx', x, y, text, s, anchor, fill, bold, halo, italic }

import { KINDS, mediumOf, sym, xf, labelPos, attachments, portWorld } from './model.js';
import { segIntersect, arcPts, rotPt } from './geom.js';
import { isoTextWidth, isoTextStrokes, isoStrokeWidth } from './isofont.js';

const INK = '#111111';
const LAYER = { duct: 0, pipe: 1, signal: 2, imp: 3, line: 4 };

export function lineStyle(l) {
  const k = KINDS[l.kind] || KINDS.pipe;
  const m = mediumOf(l.kind, l.medium);
  return { color: m.color, w: k.w, dash: m.dash || k.dash || null };
}

function drawLine(out, l, halos) {
  const st = lineStyle(l);
  for (const h of halos) out.push(h);
  if (l.kind === 'duct') {
    out.push({ t: 'pl', pts: l.pts, stroke: st.color, w: st.w, join: 'round', cap: 'butt' });
  } else {
    out.push({ t: 'pl', pts: l.pts, stroke: st.color, w: st.w, dash: st.dash, join: 'round', cap: l.kind === 'pipe' || l.kind === 'line' ? 'butt' : 'round' });
  }
}

function compPrims(out, project, c, opt) {
  const def = sym(c.type, project);
  const T = (x, y) => xf(c, x, y);
  const sw = 1.5;
  // fyll: 0 = vit, 1 = svart, 2 = vit bakgrundsyta utan kontur (gör symbolen täckande)
  const fillOf = (f) => (f === 1 ? INK : '#ffffff');
  const strokeOf = (f) => (f === 2 ? 'none' : INK);
  for (const d of def.draw) {
    const k = d[0];
    if (k === 'l' || k === 'd') out.push({ t: 'pl', pts: [T(d[1], d[2]), T(d[3], d[4])], stroke: INK, w: sw, dash: k === 'd' ? [3, 2.5] : null, cap: 'round' });
    else if (k === 'pl' || k === 'pg') {
      const pts = [];
      for (let i = 0; i < d[1].length; i += 2) pts.push(T(d[1][i], d[1][i + 1]));
      out.push({ t: 'pl', pts, stroke: k === 'pg' ? strokeOf(d[2]) : INK, w: sw, closed: k === 'pg', fill: k === 'pg' ? fillOf(d[2]) : null, join: 'round', cap: 'round' });
    } else if (k === 'c') {
      const p = T(d[1], d[2]);
      out.push({ t: 'c', x: p.x, y: p.y, r: d[3], stroke: strokeOf(d[4]), w: sw, fill: fillOf(d[4]) });
    } else if (k === 'r') {
      const [x, y, w, h] = [d[1], d[2], d[3], d[4]];
      out.push({ t: 'pl', pts: [T(x, y), T(x + w, y), T(x + w, y + h), T(x, y + h)], closed: true, stroke: strokeOf(d[5]), w: sw, fill: fillOf(d[5]), join: 'miter' });
    } else if (k === 'a') {
      out.push({ t: 'pl', pts: arcPts(d[1], d[2], d[3], d[4], d[5]).map((p) => T(p.x, p.y)), stroke: INK, w: sw * 0.9, cap: 'round' });
    } else if (k === 't') {
      const p = T(d[1], d[2]);
      out.push({ t: 'tx', x: p.x, y: p.y, text: d[3], s: d[4] || 8, anchor: 'middle', fill: INK, bold: true });
    }
  }
  // Beteckning
  const lp = labelPos(project, c);
  const anchor = Math.abs(lp.dx) > Math.abs(lp.dy) * 1.2 ? (lp.dx > 0 ? 'start' : 'end') : 'middle';
  if (c.tag) out.push({ t: 'tx', x: lp.x, y: lp.y, text: c.tag, s: 10.5, anchor, fill: INK, bold: false, halo: true, ref: { type: 'label', id: c.id } });
  else if (!opt.export && !def.noTag) out.push({ t: 'tx', x: lp.x, y: lp.y, text: (def.prefix || '') + '?', s: 10, anchor, fill: '#9e9e9e', bold: false, halo: true });
}

export function compItems(project, c, opt = { export: true }) {
  const out = [];
  compPrims(out, project, c, opt);
  return out;
}

export function arrowPrims(out, sh, a) {
  if (a.kind === 'flow') {
    const l = sh.lines.find((x) => x.id === a.line);
    if (!l) return;
    let seg = 0, bd = Infinity;
    for (let i = 0; i < l.pts.length - 1; i++) {
      const p = l.pts[i], q = l.pts[i + 1];
      const minx = Math.min(p.x, q.x) - 0.5, maxx = Math.max(p.x, q.x) + 0.5, miny = Math.min(p.y, q.y) - 0.5, maxy = Math.max(p.y, q.y) + 0.5;
      const inside = a.x >= minx && a.x <= maxx && a.y >= miny && a.y <= maxy;
      const d = inside ? Math.abs((q.x - p.x) * (p.y - a.y) - (p.x - a.x) * (q.y - p.y)) / (Math.hypot(q.x - p.x, q.y - p.y) || 1) : Infinity;
      if (d < bd) { bd = d; seg = i; }
    }
    const p = l.pts[seg], q = l.pts[seg + 1] || p;
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    let ux = (q.x - p.x) / L, uy = (q.y - p.y) / L;
    if (a.rev) { ux = -ux; uy = -uy; }
    const big = l.kind === 'duct' ? 1.5 : 1;
    const len = 7 * big, hw = 5 * big;
    const tip = { x: a.x + ux * len, y: a.y + uy * len };
    const b1 = { x: a.x - ux * len + -uy * hw, y: a.y - uy * len + ux * hw };
    const b2 = { x: a.x - ux * len - -uy * hw, y: a.y - uy * len - ux * hw };
    if (a.style === 'chevron') {
      // Flödesriktningsvisare: öppen vinkel i ledningens färg (som i SWE-komponenterna och driftkort).
      const st = lineStyle(l);
      const k = l.kind === 'duct' ? 1.4 : 1;
      const first = l.pts[0], last = l.pts[l.pts.length - 1];
      const atStart = Math.hypot(a.x - first.x, a.y - first.y) < 2;
      const atEnd = atStart || Math.hypot(a.x - last.x, a.y - last.y) < 2;
      // I en ledningsände: vinkeln ritas strax utanför änden i ledningens färg (som i driftkort).
      // Mitt på en kanal: vit vinkel så att den syns mot kanalfärgen.
      let c = { x: a.x + ux * 3 * k, y: a.y + uy * 3 * k };
      if (atEnd) {
        const sd = atStart ? 0 : l.pts.length - 2;
        const p0 = l.pts[sd], p1 = l.pts[sd + 1];
        const sl = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
        let ox = (p1.x - p0.x) / sl, oy = (p1.y - p0.y) / sl;
        if (atStart) { ox = -ox; oy = -oy; } // utåt från ledningen
        const outflow = ox * ux + oy * uy > 0;
        const dd = outflow ? 8 * k : 3 * k;
        c = { x: a.x + ox * dd, y: a.y + oy * dd };
      }
      const pts = [
        { x: c.x - ux * 6 * k - uy * 6 * k, y: c.y - uy * 6 * k + ux * 6 * k },
        c,
        { x: c.x - ux * 6 * k + uy * 6 * k, y: c.y - uy * 6 * k - ux * 6 * k }
      ];
      const color = !atEnd && l.kind === 'duct' ? '#ffffff' : st.color;
      out.push({ t: 'pl', pts, stroke: color, w: l.kind === 'duct' ? 3 : 2.4, cap: 'round', join: 'miter' });
      return;
    }
    const fc = lineStyle(l).color; // flödespilen i ledningens färg
    out.push({ t: 'pl', pts: [tip, b1, b2], closed: true, fill: fc, stroke: fc, w: 1, join: 'miter', ref: { type: 'arrow', id: a.id } });
  } else {
    const dx = a.x2 - a.x1, dy = a.y2 - a.y1, L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    const base = { x: a.x2 - ux * 9, y: a.y2 - uy * 9 };
    out.push({ t: 'pl', pts: [{ x: a.x1, y: a.y1 }, base], stroke: INK, w: 1.4, cap: 'round' });
    out.push({ t: 'pl', pts: [{ x: a.x2, y: a.y2 }, { x: base.x - uy * 4.5, y: base.y + ux * 4.5 }, { x: base.x + uy * 4.5, y: base.y - ux * 4.5 }], closed: true, fill: INK, stroke: INK, w: 1, join: 'miter' });
    if (a.text) {
      const tp = refTextPos(a);
      out.push({ t: 'tx', x: tp.x, y: tp.y, text: a.text, s: 11, anchor: tp.anchor, fill: INK, bold: true, halo: true });
    }
  }
}

export function refTextPos(a) {
  const dx = a.x2 - a.x1, dy = a.y2 - a.y1, L = Math.hypot(dx, dy) || 1;
  let ux = dx / L, uy = dy / L;
  let bx = a.x2, by = a.y2;
  if (a.textAt === 'tail') { ux = -ux; uy = -uy; bx = a.x1; by = a.y1; }
  let x = bx + ux * 5, y = by + uy * 5, anchor = 'middle';
  if (Math.abs(ux) >= Math.abs(uy)) anchor = ux > 0 ? 'start' : 'end';
  else y += uy > 0 ? 8 : -8;
  if (a.lbl) { x += a.lbl.dx; y += a.lbl.dy; }
  return { x, y, anchor };
}

export function buildDisplay(project, sh, opt = {}) {
  // Ritordning: varje objekt kan ha z (standard 0). Utan z ritas allt som tidigare:
  // kanaler, rör, signaler, mätledningar och linjer, sedan komponenter, pilar och texter.
  const groups = [];
  const zOf = (o) => o.z || 0;
  const lines = sh.lines.map((l, i) => ({ l, i })).sort((p, q) => zOf(p.l) - zOf(q.l) || (LAYER[p.l.kind] ?? 1) - (LAYER[q.l.kind] ?? 1) || p.i - q.i).map((x) => x.l);
  const noHalo = (l) => l.kind === 'imp' || l.kind === 'line';
  // Ledningar med brytning där de korsar utan förbindelse.
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const out = [];
    const halos = [];
    if (!noHalo(l)) {
      const st = lineStyle(l);
      for (let j = 0; j < i; j++) {
        const u = lines[j];
        if (noHalo(u)) continue;
        const uw = lineStyle(u).w;
        for (let s = 0; s < l.pts.length - 1; s++)
          for (let t = 0; t < u.pts.length - 1; t++) {
            const x = segIntersect(l.pts[s], l.pts[s + 1], u.pts[t], u.pts[t + 1], 3);
            if (!x) continue;
            const half = uw / 2 + 1.5;
            halos.push({ t: 'pl', pts: [{ x: x.x - x.dir.x * half, y: x.y - x.dir.y * half }, { x: x.x + x.dir.x * half, y: x.y + x.dir.y * half }], stroke: '#ffffff', w: st.w + 9, cap: 'butt' });
          }
      }
    }
    drawLine(out, l, halos);
    // Mätuttag via mätledning (ring). Givare direkt på ledningen ritas utan ring, som i driftkort.
    for (const e of ['a', 'b'])
      if (l[e] && l[e].k === 'tap') {
        const p = l.pts[e === 'a' ? 0 : l.pts.length - 1];
        const q = l.pts[e === 'a' ? l.pts.length - 1 : 0];
        if (Math.hypot(p.x - q.x, p.y - q.y) < 1) continue;
        out.push({ t: 'c', x: p.x, y: p.y, r: 3.2, stroke: INK, w: 1.2, fill: '#ffffff' });
      }
    groups.push({ z: zOf(l), order: i, out });
  }
  // Förgreningar ritas inte med punkt (som i driftkort). De finns kvar i ritningsdatan, och en
  // korsning utan förbindelse syns ändå tydligt genom att den undre ledningen bryts.
  sh.comps.forEach((c, i) => { const out = []; compPrims(out, project, c, opt); groups.push({ z: zOf(c), order: 1e5 + i, out }); });
  sh.arrows.forEach((a, i) => { const out = []; arrowPrims(out, sh, a); groups.push({ z: zOf(a), order: 2e5 + i, out }); });
  sh.texts.forEach((t, i) => groups.push({ z: zOf(t), order: 3e5 + i, out: [{ t: 'tx', x: t.x, y: t.y, text: t.text, s: t.size || 12, anchor: 'start', fill: INK, bold: false, halo: true }] }));
  // Former (rektangel, ellips) ritas som standard underst, som ramar runt annat.
  (sh.shapes || []).forEach((f, i) => groups.push({ z: zOf(f), order: -1e5 + i, out: shapePrims(f) }));
  groups.sort((p, q) => p.z - q.z || p.order - q.order);
  const out = [];
  for (const g of groups) out.push(...g.out);
  return out;
}

// Formens omslutande ruta (rektangel/ellips via två hörn, moln via sina punkter).
export function shapeBox(f) {
  if (f.kind === 'cloud') {
    const xs = f.pts.map((p) => p.x), ys = f.pts.map((p) => p.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  return { x0: Math.min(f.x1, f.x2), y0: Math.min(f.y1, f.y2), x1: Math.max(f.x1, f.x2), y1: Math.max(f.y1, f.y2) };
}

// Revideringsmoln: varje kant delas i bågar som alltid buktar utåt från molnet.
export function cloudPoints(pts) {
  if (!pts || pts.length < 2) return pts || [];
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a.x * b.y - b.x * a.y; }
  const sgn = area >= 0 ? 1 : -1;
  const out = [];
  const R = 14; // ungefärlig bågbredd
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    if (L < 0.5) continue;
    const ux = dx / L, uy = dy / L, nx = sgn * uy, ny = -sgn * ux;
    const n = Math.max(1, Math.round(L / R)), c = L / n, r = c / 2;
    for (let k = 0; k < n; k++) {
      const cx = a.x + ux * (k + 0.5) * c, cy = a.y + uy * (k + 0.5) * c;
      for (let j = k === 0 && i === 0 ? 0 : 1; j <= 8; j++) {
        const t = (j / 8) * Math.PI;
        out.push({ x: cx - ux * Math.cos(t) * r + nx * Math.sin(t) * r * 0.75, y: cy - uy * Math.cos(t) * r + ny * Math.sin(t) * r * 0.75 });
      }
    }
  }
  return out;
}

export function shapePoints(f) {
  if (f.kind === 'cloud') return f.pts.map((p) => ({ ...p }));
  const x0 = Math.min(f.x1, f.x2), x1 = Math.max(f.x1, f.x2), y0 = Math.min(f.y1, f.y2), y1 = Math.max(f.y1, f.y2);
  if (f.kind !== 'ellipse') return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, out = [];
  for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2; out.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }); }
  return out;
}
export function shapePrims(f) {
  return [{ t: 'pl', pts: f.kind === 'cloud' ? cloudPoints(f.pts) : shapePoints(f), closed: true, stroke: INK, w: 1.4, dash: f.dash ? [6, 4] : null, fill: f.fill ? '#ffffff' : null, join: f.kind === 'rect' ? 'miter' : 'round' }];
}

// ------------------------------------------------------------------ SVG
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n = (v) => Math.round(v * 100) / 100;

export function itemsToSVG(items, opt = {}) {
  const font = opt.font || "-apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif";
  let s = '';
  for (const it of items) {
    if (it.t === 'pl') {
      const d = it.pts.map((p, i) => (i ? 'L' : 'M') + n(p.x) + ' ' + n(p.y)).join('') + (it.closed ? 'Z' : '');
      s += `<path d="${d}" fill="${it.fill || 'none'}" stroke="${it.stroke || 'none'}" stroke-width="${n(it.w || 1)}"` +
        (it.dash ? ` stroke-dasharray="${it.dash.map(n).join(' ')}"` : '') +
        ` stroke-linejoin="${it.join || 'round'}" stroke-linecap="${it.cap || 'butt'}"/>`;
    } else if (it.t === 'c') {
      s += `<circle cx="${n(it.x)}" cy="${n(it.y)}" r="${n(it.r)}" fill="${it.fill || 'none'}" stroke="${it.stroke || 'none'}" stroke-width="${n(it.w || 1)}"/>`;
    } else if (it.t === 'tx') {
      // ISO-enkelstreckstext ritas som linjer; texten följer med som title för sökbarhet.
      const strokes = isoTextStrokes(it.text, it.x, it.y, it.s, it.anchor || 'start');
      const d = strokes.map((st) => st.map((p, i) => (i ? 'L' : 'M') + n(p.x) + ' ' + n(p.y)).join('')).join('');
      const sw = isoStrokeWidth(it.s, it.bold);
      if (!d) continue;
      if (it.halo) s += `<path d="${d}" fill="none" stroke="#fff" stroke-width="${n(sw + Math.max(2.2, it.s * 0.28))}" stroke-linecap="round" stroke-linejoin="round"/>`;
      s += `<path d="${d}" fill="none" stroke="${it.fill || '#111'}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"><title>${esc(it.text)}</title></path>`;
    }
  }
  return s;
}

// Liten förhandsvisning av en symbol för biblioteket.
export function symbolPreviewSVG(project, def, size = 56) {
  const items = [];
  const c = { id: 'p', type: def.id, x: 0, y: 0, rot: 0, tag: '' };
  compPrims(items, project, c, { export: true });
  // portar som små ringar
  for (const p of def.ports) {
    const col = p.type === 'duct' ? '#1565c0' : p.type === 'signal' ? '#6a1b9a' : p.type === 'tap' ? '#555' : '#d32f2f';
    items.push({ t: 'c', x: p.x, y: p.y, r: 2.2, stroke: col, w: 1, fill: '#fff' });
  }
  const b = def.bb;
  const pad = 4;
  const w = b.x1 - b.x0 + pad * 2, h = b.y1 - b.y0 + pad * 2;
  const m = Math.max(w, h, 30);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return `<svg viewBox="${n(cx - m / 2)} ${n(cy - m / 2)} ${n(m)} ${n(m)}" width="${size}" height="${size}" aria-hidden="true">${itemsToSVG(items)}</svg>`;
}

export function textWidth(text, s) {
  return isoTextWidth(text, s);
}
export { isoTextStrokes, isoStrokeWidth };

export function itemsBBox(items) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
  for (const it of items) {
    if (it.t === 'pl') for (const p of it.pts) { add(p.x - it.w / 2, p.y - it.w / 2); add(p.x + it.w / 2, p.y + it.w / 2); }
    else if (it.t === 'c') { add(it.x - it.r, it.y - it.r); add(it.x + it.r, it.y + it.r); }
    else if (it.t === 'tx') {
      const w = textWidth(it.text, it.s, it.bold);
      const x = it.anchor === 'middle' ? it.x - w / 2 : it.anchor === 'end' ? it.x - w : it.x;
      add(x, it.y - it.s * 0.6); add(x + w, it.y + it.s * 0.6);
    }
  }
  if (x0 === Infinity) return null;
  return { x0, y0, x1, y1 };
}

export { rotPt, portWorld };
