// Datamodell för StyrDox Fältskiss.
//
// project { format, version, id, name, created, modified, sheets[], activeSheet, symbols{} }
// sheet   { id, name, system, room, comps[], lines[], junctions[], arrows[], texts[] }
// comp    { id, type, x, y, rot, tag, comment, lbl:{dx,dy}|null }
// line    { id, kind:'pipe'|'duct'|'signal'|'imp', medium, pts:[{x,y}], a:ref|null, b:ref|null }
//   ref   { k:'port', c:compId, p:portId }   ansluten till komponentport
//         { k:'jn',   j:junctionId }          förgrening (tre eller fler ledningar möts, ritas med punkt)
//         { k:'tap',  l:lineId }              mätuttag/anslutning på en annan ledning (ritas med ring)
//   Två ledningar som bara korsar varandra har ingen referens till varandra.
// junction { id, x, y }
// arrow   { id, kind:'flow', line, x, y, rev }                 flödespil fäst på ledning
//         { id, kind:'ref', x1,y1, x2,y2, text, line|null, lbl } hänvisningspil med text
// text    { id, x, y, text, size }

import { dist, rotPt, nearestOnPolyline, simplify, normDeg, P, snap, bboxOf, arcPts } from './geom.js';

export const FORMAT = 'styrdox-faltskiss';
export const VERSION = 1;
export const GRID = 10;

export const KINDS = {
  pipe: { name: 'Rör', w: 3 },
  duct: { name: 'Kanal', w: 7 },
  signal: { name: 'Styrsignal', w: 1.4, dash: [6, 4] },
  imp: { name: 'Mätledning', w: 1.2 },
  line: { name: 'Linje', w: 1.4 }
};

export const MEDIA = {
  // StyrDox färgstandard. Fram- och retur har samma färg; riktningen visas med flödespilar.
  // (Fastighetsautomation s. 162: färgstandard väljs i samråd med beställaren – ändra här vid behov.)
  // Id:n 'fl' och 'rl' behålls för äldre ritningar och avser värme sekundär.
  pipe: [
    { id: 'fl', name: 'Värme sek. framledning', color: '#F1CD45' },
    { id: 'rl', name: 'Värme sek. retur', color: '#F1CD45' },
    { id: 'vpf', name: 'Värme prim. framledning', color: '#800080' },
    { id: 'vpr', name: 'Värme prim. retur', color: '#800080' },
    { id: 'kbf', name: 'Köldbärare fram', color: '#006699' },
    { id: 'kbr', name: 'Köldbärare retur', color: '#006699' },
    { id: 'kv', name: 'Kallvatten', color: '#42B4E6' },
    { id: 'vv', name: 'Varmvatten', color: '#B10043' },
    { id: 'vvc', name: 'VVC', color: '#B10043' },
    { id: 'vå', name: 'Värmeåtervinning', color: '#339999' },
    { id: 'km', name: 'Köldmedium', color: '#009530' },
    { id: 'ror', name: 'Rör övrigt', color: '#37474f' }
  ],
  duct: [
    { id: 'ul', name: 'Uteluft', color: '#42B4E6' },
    { id: 'tl', name: 'Tilluft', color: '#B10043' },
    { id: 'fr', name: 'Frånluft', color: '#F1CD45' },
    { id: 'al', name: 'Avluft', color: '#63593D' },
    { id: 'ev', name: 'Evakuering', color: '#9FA0A4' }
  ],
  signal: [
    { id: 'sig', name: 'Styrsignal', color: '#424242' },
    { id: 'giv', name: 'Givarsignal', color: '#6a1b9a' },
    { id: 'bus', name: 'Buss/kommunikation', color: '#00695c' }
  ],
  imp: [{ id: 'imp', name: 'Mätledning', color: '#555555' }],
  // Svarta hjälplinjer, t.ex. ett rör som fortsätter till ett annat plan. Ingen koppling till rör.
  line: [
    { id: 'linje', name: 'Linje heldragen', color: '#111111' },
    { id: 'linje_s', name: 'Linje streckad', color: '#111111', dash: [6, 4] }
  ]
};

export function mediumOf(kind, id) {
  const list = MEDIA[kind] || MEDIA.pipe;
  return list.find((m) => m.id === id) || list[0];
}

export const now = () => new Date().toISOString();
export const uid = (p) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ------------------------------------------------------------------ symboler
const REG = new Map();
let CATS = [];

function prepSymbol(s) {
  const pts = [];
  for (const d of s.draw || []) {
    const [k] = d;
    if (k === 'l' || k === 'd') pts.push({ x: d[1], y: d[2] }, { x: d[3], y: d[4] });
    else if (k === 'pl' || k === 'pg') for (let i = 0; i < d[1].length; i += 2) pts.push({ x: d[1][i], y: d[1][i + 1] });
    else if (k === 'c' || k === 'a') pts.push({ x: d[1] - d[3], y: d[2] - d[3] }, { x: d[1] + d[3], y: d[2] + d[3] });
    else if (k === 'r') pts.push({ x: d[1], y: d[2] }, { x: d[1] + d[3], y: d[2] + d[4] });
    else if (k === 't') pts.push({ x: d[1] - 4, y: d[2] - 4 }, { x: d[1] + 4, y: d[2] + 4 });
  }
  const drawBB = pts.length ? bboxOf(pts) : { x0: -10, y0: -10, x1: 10, y1: 10 };
  for (const p of s.ports || []) pts.push(p);
  const bb = pts.length ? bboxOf(pts) : { x0: -10, y0: -10, x1: 10, y1: 10 };
  return { ...s, ports: s.ports || [], draw: s.draw || [], bb, label: fitLabel(s.label, drawBB) };
}

// Beteckningen får aldrig ligga ovanpå symbolen: krockar standardläget med ritningen
// centreras den ovanför symbolen med samma luft som för givarna.
function fitLabel(label, bb) {
  const above = [0, Math.round((bb.y0 - 7.5) * 10) / 10];
  if (!label) return above;
  const [lx, ly] = label;
  const w = 52; // typisk beteckning, t.ex. "LB01-GT01"
  const anchor = Math.abs(lx) > Math.abs(ly) * 1.2 ? (lx > 0 ? 'start' : 'end') : 'middle';
  const x0 = anchor === 'middle' ? lx - w / 2 : anchor === 'end' ? lx - w : lx;
  const hit = x0 < bb.x1 && x0 + w > bb.x0 && ly - 3.7 < bb.y1 + 0.5 && ly + 3.7 > bb.y0 - 2.5;
  return hit ? above : label;
}

export function loadSymbols() {
  REG.clear();
  for (const s of window.StyrDoxSymbols || []) if (s && s.id) REG.set(s.id, prepSymbol(s));
  CATS = (window.StyrDoxCategories || []).slice();
}
export const allSymbols = () => [...REG.values()].filter((s) => !s.hidden);
export const categories = () => CATS;

const UNKNOWN = prepSymbol({
  id: '?', name: 'Okänd symbol', prefix: 'X', ports: [],
  draw: [['r', -12, -12, 24, 24, 0], ['t', 0, 0, '?', 12]]
});

// Hämtar symbol: först biblioteket, sedan symboler som följt med projektfilen.
export function sym(id, project) {
  if (REG.has(id)) return REG.get(id);
  const emb = project && project.symbols && project.symbols[id];
  if (emb) {
    const s = prepSymbol(emb);
    return s;
  }
  return { ...UNKNOWN, id, name: 'Okänd symbol (' + id + ')' };
}

// Symboldefinitioner som används i projektet följer med projektfilen.
export function embedSymbols(project) {
  const out = { ...(project.symbols || {}) };
  for (const sh of project.sheets)
    for (const c of sh.comps) {
      const s = REG.get(c.type);
      if (s) {
        const { bb, ...raw } = s;
        out[c.type] = JSON.parse(JSON.stringify(raw));
      }
    }
  return out;
}

// ------------------------------------------------------------------ skapa
export function newSheet(name = 'Blad 1', system = '', room = '') {
  return { id: uid('sh'), name, system, room, comps: [], lines: [], junctions: [], arrows: [], texts: [], shapes: [] };
}

export function newProject(name = 'Nytt projekt') {
  const s = newSheet('Blad 1');
  const t = now();
  return { format: FORMAT, version: VERSION, id: uid('prj'), name, created: t, modified: t, sheets: [s], activeSheet: s.id, symbols: {} };
}

// Kontrollerar och kompletterar ett inläst projekt.
export function normalizeProject(p) {
  if (!p || typeof p !== 'object') throw new Error('Filen innehåller inget projekt.');
  if (p.format && p.format !== FORMAT) throw new Error('Filen är inte ett StyrDox Fältskiss-projekt.');
  if (!Array.isArray(p.sheets)) throw new Error('Projektet saknar ritningsblad.');
  p.format = FORMAT;
  p.version = p.version || VERSION;
  p.id = p.id || uid('prj');
  p.name = p.name || 'Importerat projekt';
  p.symbols = p.symbols || {};
  for (const s of p.sheets) {
    s.id = s.id || uid('sh');
    s.name = s.name || 'Blad';
    s.system = s.system || '';
    s.room = s.room || '';
    for (const k of ['comps', 'lines', 'junctions', 'arrows', 'texts', 'shapes']) if (!Array.isArray(s[k])) s[k] = [];
    for (const c of s.comps) { c.rot = c.rot || 0; c.tag = c.tag || ''; c.comment = c.comment || ''; }
    for (const l of s.lines) { l.a = l.a || null; l.b = l.b || null; if (!l.medium) l.medium = mediumOf(l.kind).id; }
  }
  if (!p.sheets.length) p.sheets.push(newSheet());
  if (!p.sheets.find((s) => s.id === p.activeSheet)) p.activeSheet = p.sheets[0].id;
  return p;
}

// ------------------------------------------------------------------ uppslag
export const byId = (arr, id) => arr.find((o) => o.id === id);
export const getComp = (sh, id) => byId(sh.comps, id);
export const getLine = (sh, id) => byId(sh.lines, id);
export const getJn = (sh, id) => byId(sh.junctions, id);

export function xf(comp, x, y) {
  const r = rotPt(x, y, comp.rot || 0);
  return { x: comp.x + r.x, y: comp.y + r.y };
}
export function portOf(def, pid) {
  return def.ports.find((p) => p.id === pid);
}
export function portWorld(comp, port) {
  return xf(comp, port.x, port.y);
}
export function portDirWorld(comp, port) {
  return normDeg((port.dir || 0) + (comp.rot || 0));
}

// Linjer anslutna till en viss komponent/förgrening/linje.
export function attachments(sh, pred) {
  const out = [];
  for (const l of sh.lines) for (const e of ['a', 'b']) if (l[e] && pred(l[e])) out.push({ line: l, end: e });
  return out;
}
export const portBusy = (sh, cid, pid) => attachments(sh, (r) => r.k === 'port' && r.c === cid && r.p === pid).length > 0;

// ------------------------------------------------------------------ ledningsgeometri
function endIdx(line, end) {
  return end === 'a' ? [0, 1] : [line.pts.length - 1, line.pts.length - 2];
}

// Flyttar en ändpunkt och håller ledningen vinkelrät där den var det.
export function moveEnd(line, end, np) {
  const pts = line.pts;
  const [i, j] = endIdx(line, end);
  const old = pts[i];
  if (Math.abs(old.x - np.x) < 0.01 && Math.abs(old.y - np.y) < 0.01) return;
  const nb = pts[j];
  const wasH = Math.abs(old.y - nb.y) < 0.05;
  const wasV = Math.abs(old.x - nb.x) < 0.05;
  if (pts.length === 2) {
    pts[i] = P(np.x, np.y);
    const a = pts[i], b = nb;
    if ((wasH || wasV) && Math.abs(a.x - b.x) > 0.05 && Math.abs(a.y - b.y) > 0.05) {
      let mid;
      if (wasH) {
        const mx = snap((a.x + b.x) / 2, 5);
        mid = [P(mx, a.y), P(mx, b.y)];
      } else {
        const my = snap((a.y + b.y) / 2, 5);
        mid = [P(a.x, my), P(b.x, my)];
      }
      line.pts = end === 'a' ? [a, mid[0], mid[1], b] : [b, mid[1], mid[0], a];
    }
  } else {
    pts[i] = P(np.x, np.y);
    if (wasH && !wasV) pts[j] = P(nb.x, np.y);
    else if (wasV && !wasH) pts[j] = P(np.x, nb.y);
  }
  line.pts = simplify(line.pts);
}

export function refPos(project, sh, ref, cur) {
  if (!ref) return null;
  if (ref.k === 'port') {
    const c = getComp(sh, ref.c);
    if (!c) return null;
    const p = portOf(sym(c.type, project), ref.p);
    return p ? portWorld(c, p) : null;
  }
  if (ref.k === 'jn') {
    const j = getJn(sh, ref.j);
    return j ? { x: j.x, y: j.y } : null;
  }
  if (ref.k === 'tap') {
    const h = getLine(sh, ref.l);
    return h ? nearestOnPolyline(cur, h.pts).q : null;
  }
  return null;
}

// Låter ledningar, mätuttag och pilar följa komponenter och förgreningar.
export function syncSheet(project, sh) {
  for (const pass of [1, 2])
    for (const l of sh.lines)
      for (const e of ['a', 'b']) {
        const r = l[e];
        if (!r || (pass === 1) === (r.k === 'tap')) continue;
        const cur = l.pts[e === 'a' ? 0 : l.pts.length - 1];
        const p = refPos(project, sh, r, cur);
        if (!p) l[e] = null;
        else moveEnd(l, e, p);
      }
  sh.arrows = sh.arrows.filter((a) => {
    if (a.kind === 'flow') {
      const h = getLine(sh, a.line);
      if (!h) return false;
      const q = nearestOnPolyline(a, h.pts).q;
      a.x = q.x; a.y = q.y;
    } else if (a.kind === 'ref' && a.line) {
      const h = getLine(sh, a.line);
      if (!h) { a.line = null; return true; }
      const q = nearestOnPolyline({ x: a.x1, y: a.y1 }, h.pts).q;
      const dx = q.x - a.x1, dy = q.y - a.y1;
      a.x1 = q.x; a.y1 = q.y; a.x2 += dx; a.y2 += dy;
    }
    return true;
  });
}

export function reverseLine(sh, line) {
  line.pts.reverse();
  [line.a, line.b] = [line.b, line.a];
  for (const a of sh.arrows) if (a.kind === 'flow' && a.line === line.id) a.rev = !a.rev;
}

// Flyttar referenser (mätuttag, pilar) från en gammal ledning till närmaste av kandidaterna.
function reassignRefs(sh, oldId, cands) {
  const nearest = (pt) => {
    let best = null;
    for (const c of cands) {
      const d = nearestOnPolyline(pt, c.pts).d;
      if (!best || d < best.d) best = { c, d };
    }
    return best.c.id;
  };
  for (const l of sh.lines)
    for (const e of ['a', 'b'])
      if (l[e] && l[e].k === 'tap' && l[e].l === oldId) l[e].l = nearest(l.pts[e === 'a' ? 0 : l.pts.length - 1]);
  for (const a of sh.arrows) {
    if (a.kind === 'flow' && a.line === oldId) a.line = nearest(a);
    if (a.kind === 'ref' && a.line === oldId) a.line = nearest({ x: a.x1, y: a.y1 });
  }
}

// Delar en ledning i punkten q på sträcka seg. Returnerar [första, andra].
export function splitLine(sh, line, seg, q) {
  const p1 = simplify(line.pts.slice(0, seg + 1).concat([P(q.x, q.y)]));
  const p2 = simplify([P(q.x, q.y)].concat(line.pts.slice(seg + 1)));
  const l2 = { id: uid('l'), kind: line.kind, medium: line.medium, pts: p2, a: null, b: line.b };
  line.pts = p1;
  line.b = null;
  sh.lines.splice(sh.lines.indexOf(line) + 1, 0, l2);
  reassignRefs(sh, line.id, [line, l2]);
  return [line, l2];
}

// Förgrening: delar ledningen och lägger en förgreningspunkt.
export function branchAt(sh, line, seg, q) {
  const [l1, l2] = splitLine(sh, line, seg, q);
  const j = { id: uid('j'), x: q.x, y: q.y };
  sh.junctions.push(j);
  l1.b = { k: 'jn', j: j.id };
  l2.a = { k: 'jn', j: j.id };
  return j;
}

// Slår ihop två ledningar som möts i ändarna e1 (l1) och e2 (l2).
export function mergeLines(sh, l1, e1, l2, e2) {
  if (l1 === l2) return l1;
  if (e1 === 'a') reverseLine(sh, l1);
  if (e2 === 'b') reverseLine(sh, l2);
  l1.pts = simplify(l1.pts.concat(l2.pts.slice(1)));
  l1.b = l2.b;
  sh.lines.splice(sh.lines.indexOf(l2), 1);
  reassignRefs(sh, l2.id, [l1]);
  return l1;
}

// Städar förgreningspunkter: 0–1 ledningar tas bort, 2 likadana slås ihop.
export function cleanupJunctions(sh) {
  for (const j of sh.junctions.slice()) {
    const att = attachments(sh, (r) => r.k === 'jn' && r.j === j.id);
    if (att.length >= 3) continue;
    if (att.length === 2 && att[0].line.kind !== att[1].line.kind) continue;
    if (att.length === 2 && att[0].line !== att[1].line) {
      att[0].line[att[0].end] = null;
      att[1].line[att[1].end] = null;
      mergeLines(sh, att[0].line, att[0].end, att[1].line, att[1].end);
    } else for (const a of att) a.line[a.end] = null;
    sh.junctions.splice(sh.junctions.indexOf(j), 1);
  }
}

// ------------------------------------------------------------------ komponenter
export function prefixNumberTag(project, sh, def) {
  const pre = def.prefix || 'X';
  const re = new RegExp('(?:^|-)' + pre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\d+)$', 'i');
  let max = 0;
  for (const c of sh.comps) {
    const m = re.exec(c.tag || '');
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return pre + String(max + 1).padStart(2, '0');
}

// Föreslår fullständig beteckning: VS01 + P01 => VS01-P01.
export function composeTag(system, text, usePrefix) {
  const t = (text || '').trim();
  const sys = (system || '').trim();
  if (!t || !usePrefix || !sys) return t;
  if (t.toUpperCase().startsWith(sys.toUpperCase() + '-') || t.toUpperCase() === sys.toUpperCase()) return t;
  return sys + '-' + t;
}

export function newComp(type, x, y, rot = 0) {
  return { id: uid('c'), type, x: P(x, 0).x, y: P(0, y).y, rot: normDeg(rot), tag: '', comment: '', lbl: null };
}

export function labelPos(project, c) {
  const def = sym(c.type, project);
  if (c.lbl) return { x: c.x + c.lbl.dx, y: c.y + c.lbl.dy, dx: c.lbl.dx, dy: c.lbl.dy };
  const o = rotPt(def.label[0], def.label[1], c.rot || 0);
  return { x: c.x + o.x, y: c.y + o.y, dx: o.x, dy: o.y };
}

export function compBBox(project, c) {
  const def = sym(c.type, project);
  const b = def.bb;
  const pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => xf(c, x, y));
  return bboxOf(pts);
}

// Infogar en komponent i en befintlig ledning. Returnerar komponenten.
export function insertOnLine(project, sh, line, seg, q, def) {
  const a = line.pts[seg], b = line.pts[seg + 1];
  const segLen = dist(a, b) || 1;
  const ux = (b.x - a.x) / segLen, uy = (b.y - a.y) / segLen;
  const th = (Math.atan2(uy, ux) * 180) / Math.PI;

  if (def.inline) {
    const pi = portOf(def, def.inline[0]), po = portOf(def, def.inline[1]);
    const phi = (Math.atan2(po.y - pi.y, po.x - pi.x) * 180) / Math.PI;
    const rot = normDeg(th - phi);
    const half = dist(pi, po) / 2;
    let s = dist(a, q);
    if (segLen >= 2 * half + 2) s = Math.min(Math.max(s, half + 1), segLen - half - 1);
    else s = segLen / 2;
    const qq = { x: a.x + ux * s, y: a.y + uy * s };
    if (Math.abs(uy) < 1e-6 && segLen >= 2 * half + 10) qq.x = Math.min(Math.max(snap(qq.x, 5), Math.min(a.x, b.x) + half), Math.max(a.x, b.x) - half);
    if (Math.abs(ux) < 1e-6 && segLen >= 2 * half + 10) qq.y = Math.min(Math.max(snap(qq.y, 5), Math.min(a.y, b.y) + half), Math.max(a.y, b.y) - half);
    const mr = rotPt((pi.x + po.x) / 2, (pi.y + po.y) / 2, rot);
    const c = newComp(def.id, qq.x - mr.x, qq.y - mr.y, rot);
    sh.comps.push(c);
    const Pin = portWorld(c, pi), Pout = portWorld(c, po);
    const p1 = simplify(line.pts.slice(0, seg + 1).concat([Pin]));
    const p2 = simplify([Pout].concat(line.pts.slice(seg + 1)));
    const l2 = { id: uid('l'), kind: line.kind, medium: line.medium, pts: p2, a: { k: 'port', c: c.id, p: po.id }, b: line.b };
    line.pts = p1;
    line.b = { k: 'port', c: c.id, p: pi.id };
    sh.lines.splice(sh.lines.indexOf(line) + 1, 0, l2);
    reassignRefs(sh, line.id, [line, l2]);
    return c;
  }

  if (def.tap) {
    const tp = portOf(def, def.tap);
    let nx = uy, ny = -ux; // vinkelrätt mot ledningen
    if (ny > 0.01 || (Math.abs(ny) <= 0.01 && nx > 0)) { nx = -nx; ny = -ny; } // helst ovanför/vänster
    const toPipe = (Math.atan2(-ny, -nx) * 180) / Math.PI;
    const rot = normDeg(toPipe - (tp.dir || 90));
    const gap = def.tapGap ?? 14;
    const pw = { x: q.x + nx * gap, y: q.y + ny * gap };
    const tr = rotPt(tp.x, tp.y, rot);
    const c = newComp(def.id, pw.x - tr.x, pw.y - tr.y, rot);
    sh.comps.push(c);
    const start = portWorld(c, tp);
    sh.lines.push({ id: uid('l'), kind: 'imp', medium: 'imp', pts: [P(start.x, start.y), P(q.x, q.y)], a: { k: 'port', c: c.id, p: tp.id }, b: { k: 'tap', l: line.id } });
    return c;
  }

  // Övriga: placeras bredvid ledningen.
  const c = newComp(def.id, snap(q.x, GRID), snap(q.y - 40, GRID), 0);
  sh.comps.push(c);
  return c;
}

export function deleteComp(sh, c) {
  for (const { line, end } of attachments(sh, (r) => r.k === 'port' && r.c === c.id)) {
    // Mätledningar som bara hör till komponenten tas bort.
    if (line.kind === 'imp') sh.lines.splice(sh.lines.indexOf(line), 1);
    else line[end] = null;
  }
  sh.comps.splice(sh.comps.indexOf(c), 1);
  cleanupJunctions(sh);
}

export function deleteLine(sh, l) {
  sh.lines.splice(sh.lines.indexOf(l), 1);
  for (const o of sh.lines) for (const e of ['a', 'b']) if (o[e] && o[e].k === 'tap' && o[e].l === l.id) o[e] = null;
  sh.arrows = sh.arrows.filter((a) => !(a.kind === 'flow' && a.line === l.id));
  for (const a of sh.arrows) if (a.kind === 'ref' && a.line === l.id) a.line = null;
  cleanupJunctions(sh);
}

export function deleteJunction(sh, j) {
  for (const { line, end } of attachments(sh, (r) => r.k === 'jn' && r.j === j.id)) line[end] = null;
  sh.junctions.splice(sh.junctions.indexOf(j), 1);
}

// Apparatlista för hela projektet.
export function deviceList(project) {
  const rows = [];
  for (const sh of project.sheets)
    for (const c of sh.comps) {
      const def = sym(c.type, project);
      if (def.noTag) continue;
      rows.push({ sheet: sh, comp: c, system: sh.system || '', room: sh.room || '', tag: c.tag || '', type: def.name, comment: c.comment || '', id: c.id });
    }
  return rows;
}

export { arcPts };
