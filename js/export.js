// Export: SVG, PDF, CSV (apparatlista) och projektfil. Import av projektfil.

import { buildDisplay, itemsToSVG, itemsBBox, lineStyle, compItems } from './render.js';
import { makePDF, pdfTextWidth } from './pdf.js';
import { deviceList, embedSymbols, normalizeProject, mediumOf, KINDS, sym, categories } from './model.js';

const PAGES = { A4: [841.89, 595.28], A3: [1190.55, 841.89] };

export function safeName(s) {
  return (String(s || 'ritning').normalize('NFC').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || 'ritning').slice(0, 80);
}
const today = () => new Date().toISOString().slice(0, 10);

function scaleItems(items, s, ox, oy) {
  return items.map((it) => {
    if (it.t === 'pl') return { ...it, pts: it.pts.map((p) => ({ x: p.x * s + ox, y: p.y * s + oy })), w: Math.max(0.35, (it.w || 1) * s), dash: it.dash ? it.dash.map((d) => d * s) : null };
    if (it.t === 'c') return { ...it, x: it.x * s + ox, y: it.y * s + oy, r: it.r * s, w: Math.max(0.35, (it.w || 1) * s) };
    if (it.t === 'tx') return { ...it, x: it.x * s + ox, y: it.y * s + oy, s: it.s * s };
    return it;
  });
}

// Sätter ritningen på ett liggande A4/A3-ark med ram, legend och namnruta.
export function composePage(project, sheet, size = 'A4', opts = {}) {
  const [W, H] = PAGES[size] || PAGES.A4;
  const M = 22, TB = 74;
  const items = [];
  const box = (x, y, w, h, lw = 0.8) => items.push({ t: 'pl', pts: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], closed: true, stroke: '#111', w: lw, join: 'miter' });
  const text = (x, y, t, s, bold, anchor = 'start', fill = '#111') => items.push({ t: 'tx', x, y, text: t, s, bold, anchor, fill });

  const draw = buildDisplay(project, sheet, { export: true });
  const area = { x: M + 10, y: M + 10, w: W - 2 * M - 20, h: H - 2 * M - TB - 24 };
  // Förklaringar (endast PDF): ruta uppe till höger, ritningen får resten av ytan.
  if (opts.legend) {
    const lg = legendItems(project, sheet, W - M, M, H - 2 * M - TB - 14);
    if (lg) { items.push(...lg.items); area.w -= lg.w + 10; }
  }
  const bb = itemsBBox(draw);
  if (bb) {
    const bw = Math.max(bb.x1 - bb.x0, 1), bh = Math.max(bb.y1 - bb.y0, 1);
    const s = Math.min(area.w / bw, area.h / bh, 2.2);
    const ox = area.x + (area.w - bw * s) / 2 - bb.x0 * s;
    const oy = area.y + (area.h - bh * s) / 2 - bb.y0 * s;
    items.push(...scaleItems(draw, s, ox, oy));
  } else {
    text(W / 2, H / 2 - TB / 2, 'Tomt ritningsblad', 14, false, 'middle', '#777');
  }

  box(M, M, W - 2 * M, H - 2 * M, 1.2);
  // Namnruta
  const tw = 300, ty = H - M - TB, tx = W - M - tw;
  items.push({ t: 'pl', pts: [{ x: tx, y: ty }, { x: tx + tw, y: ty }, { x: tx + tw, y: ty + TB }, { x: tx, y: ty + TB }], closed: true, fill: '#ffffff', stroke: '#111', w: 1 });
  const rows = [['Projekt', project.name], ['Blad', sheet.name], ['System', sheet.system || '–'], ['Rum', sheet.room || '–'], ['Datum', today()]];
  const rh = TB / rows.length;
  rows.forEach(([k, v], i) => {
    const y = ty + rh * i;
    if (i) items.push({ t: 'pl', pts: [{ x: tx, y }, { x: tx + tw, y }], stroke: '#111', w: 0.5 });
    text(tx + 6, y + rh / 2, k, 7.5, false, 'start', '#555');
    let val = String(v || '');
    while (val.length > 3 && pdfTextWidth(val, 9.5, true) > tw - 70) val = val.slice(0, -2);
    text(tx + 56, y + rh / 2, val, 9.5, true);
  });
  items.push({ t: 'pl', pts: [{ x: tx + 50, y: ty }, { x: tx + 50, y: ty + TB }], stroke: '#111', w: 0.5 });
  text(tx + tw, ty - 6, 'StyrDox Fältskiss', 7, false, 'end', '#777');

  // Legend för använda medier
  // Medier med samma färg slås ihop, t.ex. "Värme sek. framledning/retur".
  const used = [];
  for (const l of sheet.lines) {
    if (l.kind === 'imp' || l.kind === 'line') continue;
    const m = mediumOf(l.kind, l.medium);
    const key = l.kind + ':' + m.color.toLowerCase();
    const u = used.find((x) => x.key === key);
    if (!u) used.push({ key, l, names: [m.name] });
    else if (!u.names.includes(m.name)) u.names.push(m.name);
  }
  const joinNames = (names) => {
    if (names.length === 1) return names[0];
    const words = names.map((n) => n.split(' '));
    let k = 0;
    while (words.every((w) => w.length > k + 1 && w[k] === words[0][k])) k++;
    return words[0].slice(0, k).concat([words.map((w) => w.slice(k).join(' ')).join('/')]).join(' ');
  };
  let lx = M + 8, ly = H - M - TB + 8;
  for (const u of used) {
    const st = lineStyle(u.l);
    const name = joinNames(u.names);
    const w = 30 + pdfTextWidth(name, 8, false) + 14;
    if (lx + w > tx - 8) { lx = M + 8; ly += 14; }
    if (ly > H - M - 6) break;
    const pts = [{ x: lx, y: ly }, { x: lx + 24, y: ly }];
    if (u.l.kind === 'duct') items.push({ t: 'pl', pts, stroke: st.color, w: 5 });
    else items.push({ t: 'pl', pts, stroke: st.color, w: Math.max(st.w * 0.8, 1), dash: st.dash });
    text(lx + 30, ly, name, 8, false);
    lx += w;
  }
  return { w: W, h: H, items };
}

// Förklaringar: varje använd symbol med sitt namn – inga fabrikat eller övrig information.
function legendItems(project, sheet, right, top, maxH) {
  const seen = new Map();
  for (const c of sheet.comps) {
    const def = sym(c.type, project);
    if (def.noTag || seen.has(c.type)) continue;
    seen.set(c.type, def);
  }
  if (!seen.size) return null;
  const catOrder = categories().map((c) => c.id);
  const defs = [...seen.values()].sort((a, b) => (catOrder.indexOf(a.cat) - catOrder.indexOf(b.cat)) || a.name.localeCompare(b.name, 'sv'));
  const rowH = 17, symW = 24, symH = 13, fs = 7.5, headH = 22;
  const perCol = Math.max(1, Math.floor((maxH - headH - 6) / rowH));
  const cols = Math.ceil(defs.length / perCol);
  const nameW = Math.min(118, Math.max(...defs.map((d) => pdfTextWidth(d.name, fs))) + 4);
  const colW = 8 + symW + 8 + nameW;
  const w = cols * colW + 6;
  const x0 = right - w, out = [];
  const rows = Math.min(perCol, defs.length);
  const h = headH + rows * rowH + 6;
  out.push({ t: 'pl', pts: [{ x: x0, y: top }, { x: right, y: top }, { x: right, y: top + h }, { x: x0, y: top + h }], closed: true, fill: '#ffffff', stroke: '#111', w: 0.8, join: 'miter' });
  out.push({ t: 'tx', x: x0 + 8, y: top + 11, text: 'FÖRKLARINGAR', s: 10, anchor: 'start', fill: '#111' });
  out.push({ t: 'pl', pts: [{ x: x0 + 8, y: top + 17 }, { x: x0 + 8 + pdfTextWidth('FÖRKLARINGAR', 10), y: top + 17 }], stroke: '#111', w: 0.6 });
  defs.forEach((def, i) => {
    const col = Math.floor(i / perCol), row = i % perCol;
    const cx = x0 + 6 + col * colW + 8 + symW / 2, cy = top + headH + row * rowH + rowH / 2;
    const its = compItems(project, { id: 'lg', type: def.id, x: 0, y: 0, rot: 0, tag: '' });
    const bb = itemsBBox(its);
    if (bb) {
      const sc = Math.min(symW / Math.max(bb.x1 - bb.x0, 1), symH / Math.max(bb.y1 - bb.y0, 1), 0.6);
      out.push(...scaleItems(its, sc, cx - ((bb.x0 + bb.x1) / 2) * sc, cy - ((bb.y0 + bb.y1) / 2) * sc));
    }
    let name = def.name;
    while (name.length > 3 && pdfTextWidth(name, fs) > nameW) name = name.slice(0, -2) + '…';
    out.push({ t: 'tx', x: cx + symW / 2 + 8, y: cy, text: name, s: fs, anchor: 'start', fill: '#111' });
  });
  return { items: out, w };
}

export function sheetSVG(project, sheet, size = 'A4') {
  const pg = composePage(project, sheet, size);
  const mm = size === 'A3' ? ['420mm', '297mm'] : ['297mm', '210mm'];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${mm[0]}" height="${mm[1]}" viewBox="0 0 ${pg.w.toFixed(2)} ${pg.h.toFixed(2)}">\n` +
    `<title>${escX(project.name + ' – ' + sheet.name)}</title>\n<rect width="100%" height="100%" fill="#ffffff"/>\n` +
    itemsToSVG(pg.items, { font: 'Helvetica, Arial, sans-serif' }) + '\n</svg>\n';
}
const escX = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export function sheetPDF(project, sheets, size = 'A4') {
  return makePDF(sheets.map((s) => composePage(project, s, size, { legend: true })), { title: project.name });
}

export function deviceCSV(project) {
  const q = (v) => {
    const s = String(v ?? '');
    return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const head = ['System', 'Rumsnummer', 'Beteckning', 'Komponenttyp', 'Kommentar', 'Blad', 'Internt ID'];
  const lines = [head.join(';')];
  for (const r of deviceList(project)) lines.push([r.system, r.room, r.tag, r.type, r.comment, r.sheet.name, r.id].map(q).join(';'));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function projectFile(project) {
  const p = JSON.parse(JSON.stringify(project));
  p.symbols = embedSymbols(project);
  p.exported = new Date().toISOString();
  p.app = 'StyrDox Fältskiss';
  return JSON.stringify(p, null, 1);
}

export function parseProjectFile(text) {
  let data;
  try { data = JSON.parse(text.replace(/^﻿/, '')); } catch (e) { throw new Error('Filen gick inte att läsa som projektfil (ogiltig JSON).'); }
  return normalizeProject(data);
}

// Leverans: iOS-delning (Spara i Filer, AirDrop, Mail …) eller nedladdning.
export function canShareFiles() {
  try {
    const f = new File(['x'], 'x.txt', { type: 'text/plain' });
    return !!(navigator.canShare && navigator.canShare({ files: [f] }));
  } catch (e) { return false; }
}

export async function deliver(data, filename, mime, mode) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  if (mode === 'share') {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'aborted';
        // faller tillbaka till nedladdning
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
  return 'downloaded';
}

export { KINDS };
