// StyrDox Fältskiss – ritverktyg och användargränssnitt.
import * as M from './model.js';
import * as R from './render.js';
import * as G from './geom.js';
import * as Store from './store.js';
import * as X from './export.js';

M.loadSymbols();

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = {
  stage: $('#stage'), cv: $('#cv'), world: $('#world'), draw: $('#draw'), over: $('#over'),
  pill: $('#pill'), ctx: $('#ctx'), tools: $('#tools'), panel: $('#panel'), pbody: $('#pbody'),
  dlg: $('#dlg'), toast: $('#toast'), tProject: $('#tProject'), tSheet: $('#tSheet')
};

const S = {
  project: null,
  tool: 'select',
  kind: Store.getPref('kind', 'pipe'),
  media: Store.getPref('media', { pipe: 'fl', duct: 'tl', signal: 'sig' }),
  ortho: Store.getPref('ortho', true),
  arrowMode: 'flow',
  flowStyle: Store.getPref('flowStyle', 'fill'),
  textMode: 'text', // text | rect | ellipse | cloud
  shapeDraft: null,
  cloudDraft: null,
  symbol: Store.getPref('symbol', null),
  sel: null, // {type, id, at}
  draft: null, // pågående ledning
  refDraft: null, // pågående hänvisningspil
  snap: null,
  ghost: null,
  view: { tx: 0, ty: 0, z: 1.3 },
  undo: [], redo: [],
  panel: null, panelOpts: {},
  libQ: '', libCat: 'all',
  ctxSub: null,
  ptype: 'touch',
  pageSize: Store.getPref('pageSize', 'A4'),
  saved: null
};

const sheet = () => S.project.sheets.find((s) => s.id === S.project.activeSheet) || S.project.sheets[0];
const project = () => S.project;
const tolPx = () => (S.ptype === 'mouse' ? 9 : 24);
const tolW = () => tolPx() / S.view.z;

// ================================================================ ändringar, ångra, spara
const snapshot = () => JSON.stringify(S.project);

function commit(fn) {
  const before = snapshot();
  const r = fn(sheet());
  M.syncSheet(S.project, sheet());
  pushUndo(before);
  changed();
  return r;
}
function pushUndo(before) {
  if (before === snapshot()) return;
  S.undo.push(before);
  if (S.undo.length > 120) S.undo.shift();
  S.redo = [];
}
function undo() {
  if (S.draft) { draftBack(); return; }
  if (!S.undo.length) return;
  S.redo.push(snapshot());
  S.project = JSON.parse(S.undo.pop());
  afterRestore();
}
function redo() {
  if (!S.redo.length) return;
  S.undo.push(snapshot());
  S.project = JSON.parse(S.redo.pop());
  afterRestore();
}
function afterRestore() {
  if (S.sel && !findSel(S.sel)) S.sel = null;
  changed();
}

let saveTimer = null;
function changed() {
  S.project.modified = M.now();
  Store.writeBackup(S.project);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 350);
  render();
  updateChrome();
  if (S.panel && S.panel !== 'lib') renderPanel();
}
function flushSave() {
  clearTimeout(saveTimer);
  if (!S.project) return;
  Store.putProject(S.project).then((ok) => { S.saved = new Date(); if (!ok) toast('Kunde inte spara i databasen – reservkopia finns.'); });
}

// ================================================================ vy
function stageSize() {
  const r = el.stage.getBoundingClientRect();
  return { w: r.width, h: r.height };
}
function applyView() {
  const v = S.view;
  el.world.setAttribute('transform', `translate(${v.tx} ${v.ty}) scale(${v.z})`);
  const g = (v.z < 0.6 ? 50 : 10) * v.z;
  el.stage.style.backgroundSize = `${g}px ${g}px`;
  el.stage.style.backgroundPosition = `${v.tx}px ${v.ty}px`;
  renderOverlay();
}
let viewTimer = null;
function viewChanged() {
  applyView();
  clearTimeout(viewTimer);
  viewTimer = setTimeout(saveView, 300);
}
function saveView() {
  if (!S.project) return;
  const views = Store.getPref('views', {});
  views[sheet().id] = S.view;
  Store.setPref('views', views);
}
function restoreView() {
  const v = Store.getPref('views', {})[sheet().id];
  if (v && isFinite(v.z)) { S.view = { ...v }; applyView(); } else fitView();
}
const toWorld = (sx, sy) => ({ x: (sx - S.view.tx) / S.view.z, y: (sy - S.view.ty) / S.view.z });
function stagePt(e) {
  const r = el.cv.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function zoomAt(sx, sy, nz) {
  nz = G.clamp(nz, 0.15, 8);
  const w = toWorld(sx, sy);
  S.view.z = nz;
  S.view.tx = sx - w.x * nz;
  S.view.ty = sy - w.y * nz;
  viewChanged();
}
function visibleArea() {
  const { w, h } = stageSize();
  let ah = h, aw = w;
  if (S.panel && !el.panel.hidden) {
    const pr = el.panel.getBoundingClientRect();
    if (isLandscape()) aw = w - pr.width;
    else ah = Math.max(120, h - pr.height);
  }
  return { w: aw, h: ah };
}
function fitView() {
  const items = R.buildDisplay(S.project, sheet());
  const bb = R.itemsBBox(items);
  const a = visibleArea();
  if (!bb) {
    S.view = { z: 1.3, tx: a.w / 2, ty: a.h / 2 };
  } else {
    const pad = 36;
    const z = G.clamp(Math.min((a.w - pad * 2) / Math.max(bb.x1 - bb.x0, 1), (a.h - pad * 2) / Math.max(bb.y1 - bb.y0, 1)), 0.2, 2.2);
    S.view = { z, tx: a.w / 2 - ((bb.x0 + bb.x1) / 2) * z, ty: a.h / 2 - ((bb.y0 + bb.y1) / 2) * z };
  }
  viewChanged();
}
function centerOn(p) {
  const a = visibleArea();
  S.view.tx = a.w / 2 - p.x * S.view.z;
  S.view.ty = a.h / 2 - p.y * S.view.z;
  viewChanged();
}
const isLandscape = () => window.matchMedia('(orientation: landscape) and (max-height: 540px)').matches;

// ================================================================ rendering
function render() {
  el.draw.innerHTML = R.itemsToSVG(R.buildDisplay(S.project, sheet()));
  renderOverlay();
  renderCtx();
}

const SEL = '#0a84ff';
function renderOverlay() {
  if (!S.project) return;
  const sh = sheet(), z = S.view.z, px = (v) => v / z;
  let s = '';
  const showPorts = S.tool === 'line' || S.tool === 'comp' || (S.sel && S.sel.type === 'comp') || (S.dragging && S.dragging.kind === 'end');
  // Portmarkeringar
  if (showPorts)
    for (const c of sh.comps) {
      const def = M.sym(c.type, S.project);
      for (const p of def.ports) {
        if (M.portBusy(sh, c.id, p.id) && p.type !== 'signal') continue;
        const w = M.portWorld(c, p);
        const col = portColor(p.type);
        s += `<circle cx="${w.x}" cy="${w.y}" r="${px(4)}" fill="#fff" stroke="${col}" stroke-width="${px(1.6)}"/>`;
        if (S.sel && S.sel.type === 'comp' && S.sel.id === c.id && p.type === 'tap')
          s += `<text x="${w.x + px(6)}" y="${w.y + px(12)}" font-size="${px(11)}" font-weight="700" fill="${col}">${R.esc(p.name.split(' ')[0])}</text>`;
      }
    }
  // Markering
  if (S.sel) s += selOverlay(sh, px);
  // Spökbild av komponent
  if (S.ghost) s += `<g opacity="0.55">${R.itemsToSVG(S.ghost)}</g>`;
  // Pågående ledning
  if (S.draft) {
    const d = S.draft;
    const pts = draftPreview(d, S.snap);
    const st = R.lineStyle({ kind: d.kind, medium: d.medium });
    s += `<path d="${pathD(pts)}" fill="none" stroke="${st.color}" stroke-width="${Math.max(st.w, px(2))}" stroke-opacity="0.75" stroke-dasharray="${st.dash ? st.dash.join(' ') : px(8) + ' ' + px(5)}" stroke-linejoin="round"/>`;
    for (const p of d.pts) s += `<rect x="${p.x - px(4)}" y="${p.y - px(4)}" width="${px(8)}" height="${px(8)}" fill="#fff" stroke="${st.color}" stroke-width="${px(1.5)}"/>`;
  }
  if (S.refDraft) {
    const a = S.refDraft;
    const p2 = S.snap ? orthoPt(a.p, S.snap.p) : a.p;
    s += `<path d="M${a.p.x} ${a.p.y}L${p2.x} ${p2.y}" stroke="#111" stroke-width="${px(1.6)}" stroke-dasharray="${px(6)} ${px(4)}"/>`;
    s += `<circle cx="${a.p.x}" cy="${a.p.y}" r="${px(4)}" fill="#111"/>`;
  }
  if (S.cloudDraft) {
    const pts = S.cloudDraft.pts.concat(S.snap && (S.pointerDown || S.ptype === 'mouse') ? [S.snap.p] : []);
    if (pts.length >= 2) s += `<path d="${pathD(R.cloudPoints(pts))}Z" fill="none" stroke="#111" stroke-width="${px(1.4)}" stroke-opacity="0.6"/>`;
    s += `<path d="${pathD(pts)}Z" fill="none" stroke="${SEL}" stroke-width="${px(1.2)}" stroke-dasharray="${px(5)} ${px(4)}"/>`;
    S.cloudDraft.pts.forEach((p, i) => { s += `<circle cx="${p.x}" cy="${p.y}" r="${px(i === 0 ? 7 : 4)}" fill="${i === 0 ? 'rgba(10,132,255,0.2)' : '#fff'}" stroke="${SEL}" stroke-width="${px(1.6)}"/>`; });
  }
  if (S.shapeDraft) {
    const a = S.shapeDraft.p, b = S.snap ? S.snap.p : a;
    const pts = R.shapePoints({ kind: S.textMode, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    s += `<path d="${pathD(pts)}Z" fill="none" stroke="#111" stroke-width="${px(1.6)}" stroke-dasharray="${px(6)} ${px(4)}"/>`;
    s += `<circle cx="${a.x}" cy="${a.y}" r="${px(4)}" fill="#111"/>`;
  }
  // Fästpunkt som kommer att väljas
  if (S.snap && (S.pointerDown || S.ptype === 'mouse') && ['line', 'comp', 'arrow'].includes(S.tool) || (S.snap && S.dragging && S.dragging.kind === 'end')) {
    const sn = S.snap;
    const col = sn.kind === 'free' ? '#888' : SEL;
    const r = sn.kind === 'free' ? 7 : 20;
    s += `<circle cx="${sn.p.x}" cy="${sn.p.y}" r="${px(r)}" fill="${sn.kind === 'free' ? 'none' : 'rgba(10,132,255,0.15)'}" stroke="${col}" stroke-width="${px(2.5)}"/>`;
    if (sn.kind !== 'free') s += `<circle cx="${sn.p.x}" cy="${sn.p.y}" r="${px(4.5)}" fill="${col}"/>`;
    else s += `<path d="M${sn.p.x - px(12)} ${sn.p.y}h${px(24)}M${sn.p.x} ${sn.p.y - px(12)}v${px(24)}" stroke="#888" stroke-width="${px(1)}"/>`;
  }
  el.over.innerHTML = s;
  updatePill();
}
const pathD = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join('');
const portColor = (t) => (t === 'duct' ? '#1565c0' : t === 'signal' ? '#6a1b9a' : t === 'tap' ? '#444' : '#d32f2f');

function selOverlay(sh, px) {
  const sel = S.sel;
  const o = findSel(sel);
  if (!o) return '';
  let s = '';
  const handle = (p, shape = 'c') =>
    shape === 'c'
      ? `<circle cx="${p.x}" cy="${p.y}" r="${px(7)}" fill="#fff" stroke="${SEL}" stroke-width="${px(2)}"/>`
      : `<rect x="${p.x - px(5)}" y="${p.y - px(5)}" width="${px(10)}" height="${px(10)}" fill="${SEL}" stroke="#fff" stroke-width="${px(1.5)}" transform="rotate(45 ${p.x} ${p.y})"/>`;
  if (sel.type === 'comp') {
    const b = M.compBBox(S.project, o);
    s += `<rect x="${b.x0 - px(6)}" y="${b.y0 - px(6)}" width="${b.x1 - b.x0 + px(12)}" height="${b.y1 - b.y0 + px(12)}" fill="rgba(10,132,255,0.07)" stroke="${SEL}" stroke-width="${px(1.5)}" stroke-dasharray="${px(5)} ${px(3)}" rx="${px(4)}"/>`;
    const lp = M.labelPos(S.project, o);
    s += `<circle cx="${lp.x}" cy="${lp.y}" r="${px(5)}" fill="${SEL}" opacity="0.5"/>`;
  } else if (sel.type === 'line') {
    const st = R.lineStyle(o);
    s += `<path d="${pathD(o.pts)}" fill="none" stroke="${SEL}" stroke-opacity="0.35" stroke-width="${st.w + px(10)}" stroke-linejoin="round"/>`;
    for (const e of [0, o.pts.length - 1]) s += handle(o.pts[e]);
    for (let i = 0; i < o.pts.length - 1; i++) {
      const a = o.pts[i], b = o.pts[i + 1];
      if (G.dist(a, b) * S.view.z > 34) s += handle({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 'd');
    }
  } else if (sel.type === 'jn') {
    s += `<circle cx="${o.x}" cy="${o.y}" r="${px(12)}" fill="none" stroke="${SEL}" stroke-width="${px(2)}"/>`;
  } else if (sel.type === 'arrow') {
    if (o.kind === 'flow') s += `<circle cx="${o.x}" cy="${o.y}" r="${px(14)}" fill="rgba(10,132,255,0.12)" stroke="${SEL}" stroke-width="${px(2)}"/>`;
    else {
      s += handle({ x: o.x1, y: o.y1 }) + handle({ x: o.x2, y: o.y2 });
      const tp = R.refTextPos(o);
      s += handle(tp, 'd');
    }
  } else if (sel.type === 'shape') {
    const bx = R.shapeBox(o);
    const r = [{ x: bx.x0, y: bx.y0 }, { x: bx.x1, y: bx.y0 }, { x: bx.x1, y: bx.y1 }, { x: bx.x0, y: bx.y1 }];
    s += `<path d="${pathD(r)}Z" fill="rgba(10,132,255,0.06)" stroke="${SEL}" stroke-width="${px(1.5)}" stroke-dasharray="${px(5)} ${px(3)}"/>`;
    for (const p of r) s += handle(p);
  } else if (sel.type === 'text') {
    const w = R.textWidth(o.text, o.size || 12);
    s += `<rect x="${o.x - px(4)}" y="${o.y - (o.size || 12) * 0.7}" width="${w + px(8)}" height="${(o.size || 12) * 1.4}" fill="none" stroke="${SEL}" stroke-width="${px(1.5)}" stroke-dasharray="${px(5)} ${px(3)}"/>`;
  }
  return s;
}

function findSel(sel) {
  if (!sel) return null;
  const sh = sheet();
  const map = { comp: sh.comps, line: sh.lines, jn: sh.junctions, arrow: sh.arrows, text: sh.texts, shape: sh.shapes || [] };
  return map[sel.type] ? M.byId(map[sel.type], sel.id) : null;
}

// ================================================================ fästpunkter (snap)
function compName(c) {
  return c.tag || M.sym(c.type, S.project).name;
}

function snapAt(w, opt = {}) {
  const sh = sheet(), tol = tolW();
  const cands = [];
  if (!opt.linesOnly) {
    for (const c of sh.comps) {
      const def = M.sym(c.type, S.project);
      for (const p of def.ports) {
        const pw = M.portWorld(c, p);
        const d = G.dist(w, pw);
        if (d < tol * 1.1) cands.push({ pri: 0, d, sn: { kind: 'port', c: c.id, port: p.id, ptype: p.type, p: pw, label: `${compName(c)} · ${p.name}` } });
      }
    }
    for (const j of sh.junctions) {
      const d = G.dist(w, j);
      if (d < tol) cands.push({ pri: 1, d, sn: { kind: 'jn', j: j.id, p: { x: j.x, y: j.y }, label: 'Befintlig förgrening' } });
    }
    for (const l of sh.lines) {
      if (l === opt.exclude || l.kind === 'imp') continue;
      for (const e of ['a', 'b']) {
        if (l[e]) continue;
        const p = l.pts[e === 'a' ? 0 : l.pts.length - 1];
        const d = G.dist(w, p);
        if (d < tol) cands.push({ pri: 2, d, sn: { kind: 'end', l: l.id, end: e, p: { ...p }, label: 'Fortsätt ' + M.mediumOf(l.kind, l.medium).name } });
      }
    }
  }
  for (const l of sh.lines) {
    if (l === opt.exclude || l.kind === 'imp') continue;
    const r = G.nearestOnPolyline(w, l.pts);
    if (r.d >= tol) continue;
    const a = l.pts[r.seg], b = l.pts[r.seg + 1];
    let q = { ...r.q };
    if (Math.abs(a.y - b.y) < 0.05) q.x = G.clamp(G.snap(q.x, M.GRID / 2), Math.min(a.x, b.x) + 2, Math.max(a.x, b.x) - 2);
    else if (Math.abs(a.x - b.x) < 0.05) q.y = G.clamp(G.snap(q.y, M.GRID / 2), Math.min(a.y, b.y) + 2, Math.max(a.y, b.y) - 2);
    const isEnd = G.dist(q, l.pts[0]) < 2 || G.dist(q, l.pts[l.pts.length - 1]) < 2;
    if (isEnd && !opt.linesOnly) continue;
    cands.push({ pri: 3, d: r.d, sn: { kind: 'line', l: l.id, seg: r.seg, p: q, label: M.mediumOf(l.kind, l.medium).name, lkind: l.kind } });
  }
  if (cands.length) {
    cands.sort((x, y) => x.pri - y.pri || x.d - y.d);
    return cands[0].sn;
  }
  return { kind: 'free', p: { x: G.snap(w.x, M.GRID), y: G.snap(w.y, M.GRID) } };
}

function snapText(sn) {
  if (!sn || sn.kind === 'free') return '';
  if (S.tool === 'line' || (S.dragging && S.dragging.kind === 'end')) {
    const kind = S.draft ? S.draft.kind : S.kind;
    if (sn.kind === 'port') return 'Ansluter till ' + sn.label;
    if (sn.kind === 'jn') return 'Ansluter till befintlig förgrening';
    if (sn.kind === 'end') return sn.label;
    if (sn.kind === 'line') return (sn.lkind === kind ? (kind === 'line' ? 'Ansluter till linje' : 'Ny förgrening på ' + sn.label) : kind === 'line' ? 'Linje vid ' + sn.label : 'Mätuttag på ' + sn.label);
  }
  if (S.tool === 'comp') {
    const def = S.symbol && M.sym(S.symbol, S.project);
    if (sn.kind === 'line' && def && (def.inline || def.tap)) return (def.inline ? 'Infogas i ' : 'Monteras på ') + sn.label;
    if (sn.kind === 'end' && def && def.inline) return 'Ansluts till änden av ' + sn.label.replace('Fortsätt ', '');
  }
  if (S.tool === 'arrow') {
    if (sn.kind === 'flowArrow') return 'Vänd flödespilen';
    if (sn.kind === 'line') return (S.arrowMode === 'flow' ? 'Flödespil på ' : 'Pil från ') + sn.label;
    if (sn.kind === 'end' || sn.kind === 'port') return 'Pil från ' + sn.label.replace('Fortsätt ', '');
  }
  return '';
}

function updatePill() {
  let t = '';
  if (S.snap && (S.pointerDown || S.ptype === 'mouse')) t = snapText(S.snap);
  if (!t && S.draft) t = S.draft.pts.length === 1 ? 'Tryck ut hörn eller slutpunkt' : 'Tryck på sista punkten igen eller Klar för att avsluta';
  if (!t && S.refDraft) t = 'Tryck där pilen ska peka';
  if (!t && S.shapeDraft) t = 'Tryck där motsatt hörn ska vara';
  if (!t && S.cloudDraft) t = S.cloudDraft.pts.length < 3 ? 'Tryck ut molnets hörn' : 'Tryck på startpunkten eller Klar för att stänga molnet';
  if (!t && S.tool === 'text' && S.textMode !== 'text' && !S.shapeDraft && !S.cloudDraft) t = S.textMode === 'cloud' ? 'Tryck ut molnets första hörn' : 'Tryck ut första hörnet';
  el.pill.textContent = t;
  el.pill.hidden = !t;
}

// ================================================================ ledningsverktyget
function orthoPt(last, p) {
  if (!S.ortho) return { ...p };
  return Math.abs(p.x - last.x) >= Math.abs(p.y - last.y) ? { x: p.x, y: last.y } : { x: last.x, y: p.y };
}

function routeTo(d, sn) {
  const last = d.pts[d.pts.length - 1], T = sn.p;
  if (!S.ortho || Math.abs(last.x - T.x) < 0.5 || Math.abs(last.y - T.y) < 0.5) return [{ ...T }];
  let horizFinal = null;
  const sh = sheet();
  if (sn.kind === 'port') {
    const c = M.getComp(sh, sn.c);
    const p = M.portOf(M.sym(c.type, S.project), sn.port);
    const dir = M.portDirWorld(c, p);
    horizFinal = dir === 0 || dir === 180;
  } else if (sn.kind === 'line') {
    const l = M.getLine(sh, sn.l);
    const a = l.pts[sn.seg], b = l.pts[sn.seg + 1];
    horizFinal = !(Math.abs(a.y - b.y) < 0.05);
  } else if (sn.kind === 'end') {
    const l = M.getLine(sh, sn.l);
    const i = sn.end === 'a' ? 0 : l.pts.length - 1, j = sn.end === 'a' ? 1 : l.pts.length - 2;
    horizFinal = Math.abs(l.pts[i].y - l.pts[j].y) < 0.05;
  } else horizFinal = false;
  const elbow = horizFinal ? { x: last.x, y: T.y } : { x: T.x, y: last.y };
  return [elbow, { ...T }];
}

function draftPreview(d, sn) {
  const pts = d.pts.slice();
  if (!sn || !S.pointerDown && S.ptype !== 'mouse') return pts;
  if (sn.kind !== 'free') return pts.concat(routeTo(d, sn));
  return pts.concat([orthoPt(pts[pts.length - 1], sn.p)]);
}

function startKindFor(sn) {
  let kind = S.kind, medium = S.media[S.kind] || M.MEDIA[S.kind][0].id;
  const sh = sheet();
  // Svarta linjer är fristående: de tar aldrig över rör-/kanaltyp från portar eller ledningsändar.
  if (S.kind === 'line') {
    if (sn.kind === 'end') { const l = M.getLine(sh, sn.l); if (l && l.kind === 'line') medium = l.medium; }
    return { kind, medium };
  }
  if (sn.kind === 'port') {
    if (sn.ptype === 'tap') { kind = 'imp'; medium = 'imp'; }
    else if (sn.ptype === 'signal') { kind = 'signal'; medium = S.media.signal; }
    else if (sn.ptype === 'duct') { kind = 'duct'; medium = S.media.duct; }
    else if (sn.ptype === 'pipe') { kind = 'pipe'; medium = S.media.pipe; }
  } else if (sn.kind === 'end') {
    const l = M.getLine(sh, sn.l);
    kind = l.kind; medium = l.medium;
  }
  return { kind, medium };
}

function linePoint(sn) {
  if (!S.draft) {
    const { kind, medium } = startKindFor(sn);
    S.draft = { kind, medium, pts: [{ ...sn.p }], start: sn, sheet: sheet().id };
    saveDraft();
    renderOverlay(); renderCtx();
    return;
  }
  const d = S.draft;
  const last = d.pts[d.pts.length - 1];
  if (sn.kind !== 'free') {
    if (sn.kind === 'port' && d.start.kind === 'port' && sn.c === d.start.c && sn.port === d.start.port) return;
    d.pts.push(...routeTo(d, sn));
    d.end = sn;
    finishDraft();
    return;
  }
  const np = orthoPt(last, sn.p);
  // Tryck på (eller alldeles intill) sista punkten avslutar ledningen.
  if (G.dist(sn.p, last) < tolW() || G.dist(np, last) < Math.max(tolW(), M.GRID * 1.5)) {
    if (d.pts.length >= 2) finishDraft();
    return;
  }
  d.pts.push(np);
  saveDraft();
  renderOverlay(); renderCtx();
}

function draftBack() {
  if (!S.draft) return;
  S.draft.pts.pop();
  if (!S.draft.pts.length) S.draft = null;
  saveDraft();
  renderOverlay(); renderCtx();
}
function cancelDraft() {
  S.draft = null; S.refDraft = null; S.shapeDraft = null; S.cloudDraft = null; S.snap = null;
  saveDraft();
  renderOverlay(); renderCtx();
}
function saveDraft() {
  Store.setPref('draft', S.draft);
}

const endAt = (line, p) => (G.dist(line.pts[0], p) <= G.dist(line.pts[line.pts.length - 1], p) ? 'a' : 'b');

// Kopplar den ände av ledningen som ligger vid sn.p till målet.
function attachEnd(sh, line, sn) {
  if (!sn || sn.kind === 'free' || !sh.lines.includes(line)) return line;
  const end = endAt(line, sn.p);
  if (sn.kind === 'port') { line[end] = { k: 'port', c: sn.c, p: sn.port }; return line; }
  if (sn.kind === 'jn') { if (M.getJn(sh, sn.j)) line[end] = { k: 'jn', j: sn.j }; return line; }
  if (sn.kind === 'end') {
    const L = M.getLine(sh, sn.l);
    if (!L || L === line) return line;
    const e2 = endAt(L, sn.p);
    const p2 = L.pts[e2 === 'a' ? 0 : L.pts.length - 1];
    if (G.dist(p2, sn.p) > 1 || L[e2]) return line;
    if (L.kind === line.kind) { line[end] = null; return M.mergeLines(sh, line, end, L, e2); }
    if (line.kind === 'imp' || line.kind === 'signal') line[end] = { k: 'tap', l: L.id };
    return line;
  }
  if (sn.kind === 'line') {
    let host = null;
    for (const L of sh.lines) {
      if (L === line || L.kind === 'imp') continue;
      const r = G.nearestOnPolyline(sn.p, L.pts);
      if (!host || r.d < host.r.d) host = { L, r };
    }
    if (!host || host.r.d > 1) return line;
    if (host.L.kind === line.kind) {
      const j = M.branchAt(sh, host.L, host.r.seg, host.r.q);
      line[end] = { k: 'jn', j: j.id };
    } else line[end] = { k: 'tap', l: host.L.id };
  }
  return line;
}

function finishDraft() {
  const d = S.draft;
  S.draft = null;
  saveDraft();
  const pts = G.simplify(d.pts);
  if (pts.length < 2 || G.dist(pts[0], pts[pts.length - 1]) < 1 && pts.length === 2) { renderOverlay(); renderCtx(); return; }
  let made = null;
  commit((sh) => {
    let line = { id: M.uid('l'), kind: d.kind, medium: d.medium, pts, a: null, b: null };
    sh.lines.push(line);
    const endSn = d.end ? { ...d.end, p: pts[pts.length - 1] } : null;
    const startSn = { ...d.start, p: pts[0] };
    line = attachEnd(sh, line, startSn);
    line = attachEnd(sh, line, endSn);
    made = line;
  });
  S.snap = null;
  toast(`${M.mediumOf(d.kind, d.medium).name} ritad`);
  return made;
}

// ================================================================ komponenter
function addRecent(id) {
  const r = Store.getPref('recent', []).filter((x) => x !== id);
  r.unshift(id);
  Store.setPref('recent', r.slice(0, 12));
}

function placeAtEnd(sh, def, L, end) {
  const n = L.pts.length;
  const tip = end === 'b' ? L.pts[n - 1] : L.pts[0];
  const prev = end === 'b' ? L.pts[n - 2] : L.pts[1];
  const th = (Math.atan2(tip.y - prev.y, tip.x - prev.x) * 180) / Math.PI;
  const pi = M.portOf(def, def.inline[0]), po = M.portOf(def, def.inline[1]);
  const phi = (Math.atan2(po.y - pi.y, po.x - pi.x) * 180) / Math.PI;
  const rot = G.normDeg(th - phi);
  const r = G.rotPt(pi.x, pi.y, rot);
  const c = M.newComp(def.id, tip.x - r.x, tip.y - r.y, rot);
  sh.comps.push(c);
  L[end] = { k: 'port', c: c.id, p: pi.id };
  return c;
}

function placeComp(sn, symbolId) {
  const def = M.sym(symbolId, S.project);
  let c = null;
  commit((sh) => {
    if (sn.kind === 'line' && (def.inline || def.tap)) {
      const L = M.getLine(sh, sn.l);
      const r = G.nearestOnPolyline(sn.p, L.pts);
      c = M.insertOnLine(S.project, sh, L, r.seg, sn.p, def);
    } else if (sn.kind === 'end' && def.inline) {
      c = placeAtEnd(sh, def, M.getLine(sh, sn.l), sn.end);
    } else {
      c = M.newComp(def.id, G.snap(sn.p.x, M.GRID), G.snap(sn.p.y, M.GRID));
      sh.comps.push(c);
    }
    avoidLabelOverlap(sh, c, M.prefixNumberTag(S.project, sh, def));
  });
  addRecent(def.id);
  S.sel = { type: 'comp', id: c.id };
  S.ghost = null;
  render();
  if (!def.noTag) openRename(c, true);
}

// Flyttar en ny etikett till andra sidan om den krockar med en befintlig etikett.
function labelBox(c, text) {
  const lp = M.labelPos(S.project, c);
  const w = R.textWidth(text || 'XX', 10.5, true) + 8;
  const anchor = Math.abs(lp.dx) > Math.abs(lp.dy) * 1.2 ? (lp.dx > 0 ? 'start' : 'end') : 'middle';
  const x0 = anchor === 'middle' ? lp.x - w / 2 : anchor === 'end' ? lp.x - w : lp.x;
  return { x0, x1: x0 + w, y0: lp.y - 6, y1: lp.y + 6 };
}
function avoidLabelOverlap(sh, c, guess) {
  const text = (sh.system ? sh.system + '-' : '') + guess;
  const ov = (b, ob) => b.x0 < ob.x1 && b.x1 > ob.x0 && b.y0 < ob.y1 && b.y1 > ob.y0;
  const segBoxes = [];
  for (const l of sh.lines) {
    if (l.kind === 'imp') continue;
    const hw = R.lineStyle(l).w / 2 + 1;
    for (let i = 0; i < l.pts.length - 1; i++) {
      const a = l.pts[i], q = l.pts[i + 1];
      segBoxes.push({ x0: Math.min(a.x, q.x) - hw, x1: Math.max(a.x, q.x) + hw, y0: Math.min(a.y, q.y) - hw, y1: Math.max(a.y, q.y) + hw });
    }
  }
  const hits = (b) => sh.comps.some((o) => o !== c && (ov(b, labelBox(o, o.tag)) || ov(b, M.compBBox(S.project, o)))) || segBoxes.some((sb) => ov(b, sb));
  if (!hits(labelBox(c, text))) return;
  const lp = M.labelPos(S.project, c);
  const b = M.compBBox(S.project, c);
  const tries = [{ dx: lp.dx, dy: -lp.dy }, { dx: 0, dy: b.y1 - c.y + 10 }, { dx: 0, dy: b.y0 - c.y - 10 },
    { dx: 0, dy: b.y0 - c.y - 24 }, { dx: 0, dy: b.y1 - c.y + 24 }, { dx: b.x1 - c.x + 4, dy: 0 }];
  for (const t of tries) {
    c.lbl = t;
    if (!hits(labelBox(c, text))) return;
  }
  c.lbl = tries[0];
}

function ghostFor(sn) {
  if (!S.symbol) return null;
  const def = M.sym(S.symbol, S.project);
  const clone = JSON.parse(JSON.stringify(sheet()));
  let c;
  if (sn.kind === 'line' && (def.inline || def.tap)) {
    const L = M.getLine(clone, sn.l);
    const r = G.nearestOnPolyline(sn.p, L.pts);
    c = M.insertOnLine(S.project, clone, L, r.seg, sn.p, def);
  } else if (sn.kind === 'end' && def.inline) c = placeAtEnd(clone, def, M.getLine(clone, sn.l), sn.end);
  else c = M.newComp(def.id, G.snap(sn.p.x, M.GRID), G.snap(sn.p.y, M.GRID));
  return R.compItems(S.project, c);
}

function rotateSel() {
  const c = selComp();
  if (!c) return;
  commit(() => { c.rot = G.normDeg((c.rot || 0) + 90); });
}
function duplicateSel() {
  const c = selComp();
  if (!c) return;
  const def = M.sym(c.type, S.project);
  let n;
  commit((sh) => {
    n = { ...JSON.parse(JSON.stringify(c)), id: M.uid('c'), x: c.x + 40, y: c.y + 40, tag: '' };
    const short = M.prefixNumberTag(S.project, sh, def);
    n.tag = c.tag ? M.composeTag(sh.system, short, c.tag.startsWith((sh.system || '§') + '-')) : '';
    sh.comps.push(n);
  });
  S.sel = { type: 'comp', id: n.id };
  render();
  toast('Kopia skapad' + (n.tag ? ': ' + n.tag : ''));
}
function deleteSel() {
  const o = findSel(S.sel);
  if (!o) return;
  const t = S.sel.type;
  commit((sh) => {
    if (t === 'comp') M.deleteComp(sh, o);
    else if (t === 'line') M.deleteLine(sh, o);
    else if (t === 'jn') M.deleteJunction(sh, o);
    else if (t === 'arrow') sh.arrows.splice(sh.arrows.indexOf(o), 1);
    else if (t === 'text') sh.texts.splice(sh.texts.indexOf(o), 1);
    else if (t === 'shape') sh.shapes.splice(sh.shapes.indexOf(o), 1);
  });
  S.sel = null;
  render();
}
const selComp = () => (S.sel && S.sel.type === 'comp' ? findSel(S.sel) : null);

// ================================================================ dialog ovanför tangentbordet
let dlgState = null;
function openDialog(opt) {
  closeDialog(true);
  const fields = opt.fields || [{ key: 'v', value: opt.value || '', placeholder: opt.placeholder || '', caps: opt.caps }];
  const tag = opt.tag;
  el.dlg.innerHTML = `
    <div class="dh"><button type="button" class="dcancel">Avbryt</button><div class="dt">${R.esc(opt.title)}</div><button type="button" class="dok">${R.esc(opt.okText || 'Klar')}</button></div>
    ${fields.map((f, i) => `
      <label class="dfield">${f.label ? `<span>${R.esc(f.label)}</span>` : ''}
        <input data-k="${f.key}" type="text" value="${R.esc(f.value || '')}" placeholder="${R.esc(f.placeholder || '')}"
          autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="${f.caps === false ? 'sentences' : 'characters'}"
          enterkeyhint="${i === fields.length - 1 ? 'done' : 'next'}">
      </label>`).join('')}
    ${tag ? `<div class="dsug">
        <label class="sw"><input type="checkbox" id="dPre" ${tag.usePrefix ? 'checked' : ''} ${tag.system ? '' : 'disabled'}><span>Systemprefix ${R.esc(tag.system || '(inget system på bladet)')}</span></label>
        <div class="dres">Sparas som <b id="dRes"></b></div>
      </div>` : ''}`;
  dlgState = { opt, view: { ...S.view } };
  el.dlg.hidden = false;
  document.body.classList.add('dlg-open');
  const inputs = $$('input[data-k]', el.dlg);
  const values = () => Object.fromEntries(inputs.map((i) => [i.dataset.k, i.value]));
  const result = () => {
    const v = values();
    if (tag) return M.composeTag(tag.system, v.v, $('#dPre').checked);
    return fields.length === 1 && !opt.fields ? v.v : v;
  };
  const upd = () => { if (tag) $('#dRes').textContent = result() || '–'; };
  inputs.forEach((inp, i) => {
    inp.addEventListener('input', upd);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (i < inputs.length - 1) inputs[i + 1].focus();
        else ok();
      } else if (e.key === 'Escape') cancel();
    });
  });
  if (tag) $('#dPre').addEventListener('change', upd);
  const ok = () => { const r = result(); closeDialog(); opt.onOk && opt.onOk(r); };
  const cancel = () => { closeDialog(); opt.onCancel && opt.onCancel(); };
  $('.dok', el.dlg).addEventListener('click', ok);
  $('.dcancel', el.dlg).addEventListener('click', cancel);
  upd();
  positionDialog();
  const first = inputs[0];
  first.focus({ preventScroll: true });
  try { first.setSelectionRange(0, first.value.length); } catch (e) { /* ignoreras */ }
  dlgState.focusTarget = first;
}
function closeDialog(silent) {
  if (!dlgState) return;
  const st = dlgState;
  dlgState = null;
  const a = document.activeElement;
  if (a && a.blur) a.blur();
  el.dlg.hidden = true;
  el.dlg.innerHTML = '';
  document.body.classList.remove('dlg-open');
  // Tillbaka till samma plats och zoomnivå
  const back = () => { window.scrollTo(0, 0); S.view = { ...st.view }; applyView(); };
  back();
  setTimeout(back, 60);
  setTimeout(back, 350);
}
function positionDialog() {
  if (el.dlg.hidden) return;
  const vv = window.visualViewport;
  const h = el.dlg.offsetHeight;
  const top = vv ? vv.offsetTop + vv.height - h : window.innerHeight - h;
  el.dlg.style.top = Math.max(vv ? vv.offsetTop : 0, top) + 'px';
}
if (window.visualViewport) {
  visualViewport.addEventListener('resize', positionDialog);
  visualViewport.addEventListener('scroll', positionDialog);
}

function stripSystem(tag, sys) {
  if (sys && tag.toUpperCase().startsWith(sys.toUpperCase() + '-')) return tag.slice(sys.length + 1);
  return tag;
}

function openRename(c, isNew) {
  const sh = sheet();
  const def = M.sym(c.type, S.project);
  const sys = (sh.system || '').trim();
  const usePrefix = !!sys && (!c.tag || c.tag.toUpperCase().startsWith(sys.toUpperCase() + '-'));
  const value = c.tag ? stripSystem(c.tag, sys) : M.prefixNumberTag(S.project, sh, def);
  openDialog({
    title: (isNew ? 'Döp ' : 'Beteckning – ') + def.name.toLowerCase(),
    value, placeholder: 't.ex. ' + (def.prefix || '') + '01',
    tag: { system: sys, usePrefix },
    onOk: (tag) => {
      if (tag === c.tag) return;
      commit((sh2) => { const cc = M.getComp(sh2, c.id); if (cc) cc.tag = tag; });
      toast(tag ? 'Beteckning: ' + tag : 'Beteckning borttagen');
    }
  });
}

function openTextDialog(title, value, onOk) {
  openDialog({ title, fields: [{ key: 't', value, caps: false, placeholder: 'Text' }], onOk: (v) => onOk((v.t || '').trim()) });
}

// ================================================================ pekare och gester
const pointers = new Map();
let gest = null;

el.cv.addEventListener('pointerdown', onDown);
el.cv.addEventListener('pointermove', onMove);
el.cv.addEventListener('pointerup', onUp);
el.cv.addEventListener('pointercancel', onCancel);
el.cv.addEventListener('lostpointercapture', (e) => { if (pointers.has(e.pointerId)) onCancel(e); });
el.cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pointers.size) { S.snap = null; S.ghost = null; renderOverlay(); } });
el.cv.addEventListener('contextmenu', (e) => e.preventDefault());
el.cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const p = stagePt(e);
  const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
  zoomAt(p.x, p.y, S.view.z * k);
}, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('gesturechange', (e) => e.preventDefault());
// Stoppa sidans egen scroll/zoom på ritytan – men låt verktygsraden och knapparna scrollas med fingret.
el.stage.addEventListener('touchmove', (e) => { if (!e.target.closest('#ctx, #zoom')) e.preventDefault(); }, { passive: false });
// iOS: tangentbordet får bara öppnas inifrån en användarhändelse.
el.cv.addEventListener('touchend', () => {
  if (dlgState && dlgState.focusTarget && document.activeElement !== dlgState.focusTarget) dlgState.focusTarget.focus();
});

function onDown(e) {
  if (e.button === 2) { if (S.draft || S.refDraft) cancelDraft(); return; }
  S.ptype = e.pointerType || 'mouse';
  try { el.cv.setPointerCapture(e.pointerId); } catch (er) { /* ignoreras */ }
  const sp = stagePt(e);
  pointers.set(e.pointerId, sp);
  if (pointers.size === 1) {
    const pan = e.button === 1;
    gest = { type: pan ? 'pan' : 'tool', id: e.pointerId, s0: sp, w0: toWorld(sp.x, sp.y), moved: false, view0: { ...S.view } };
    S.pointerDown = true;
    if (!pan) toolDown(gest);
  } else if (pointers.size === 2) {
    if (gest && gest.type === 'tool') toolCancel(gest);
    const [a, b] = [...pointers.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    gest = { type: 'pinch', d0: Math.max(G.dist(a, b), 1), z0: S.view.z, wmid: toWorld(mid.x, mid.y) };
    S.pointerDown = false;
    S.snap = null; S.ghost = null;
    renderOverlay();
  }
}

function onMove(e) {
  const sp = stagePt(e);
  if (!pointers.has(e.pointerId)) {
    if (e.pointerType === 'mouse' && !e.buttons) { S.ptype = 'mouse'; toolHover(toWorld(sp.x, sp.y)); }
    return;
  }
  pointers.set(e.pointerId, sp);
  if (!gest) return;
  if (gest.type === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const z = G.clamp(gest.z0 * (G.dist(a, b) / gest.d0), 0.15, 8);
    S.view.z = z;
    S.view.tx = mid.x - gest.wmid.x * z;
    S.view.ty = mid.y - gest.wmid.y * z;
    viewChanged();
  } else if (gest.type === 'pan' && e.pointerId === gest.id) {
    S.view.tx = gest.view0.tx + sp.x - gest.s0.x;
    S.view.ty = gest.view0.ty + sp.y - gest.s0.y;
    viewChanged();
  } else if (gest.type === 'tool' && e.pointerId === gest.id) {
    const slop = S.ptype === 'mouse' ? 4 : 9;
    if (!gest.moved && G.dist(sp, gest.s0) > slop) gest.moved = true;
    gest.sp = sp;
    gest.w = toWorld(sp.x, sp.y);
    toolMove(gest);
  }
}

function onUp(e) {
  if (!pointers.has(e.pointerId)) return;
  const sp = stagePt(e);
  pointers.delete(e.pointerId);
  if (gest && gest.type === 'tool' && e.pointerId === gest.id) {
    gest.sp = sp;
    gest.w = toWorld(sp.x, sp.y);
    const g = gest;
    gest = null;
    S.pointerDown = false;
    toolUp(g);
  } else if (gest && gest.type === 'pinch') {
    if (pointers.size === 0) gest = null;
    else gest = { type: 'dead' };
  } else if (pointers.size === 0) gest = null;
  if (pointers.size === 0) { S.pointerDown = false; if (S.ptype !== 'mouse') { S.snap = null; S.ghost = null; } renderOverlay(); }
}

function onCancel(e) {
  pointers.delete(e.pointerId);
  if (gest && gest.type === 'tool') toolCancel(gest);
  if (!pointers.size) gest = null;
  S.pointerDown = false;
  S.snap = null; S.ghost = null;
  renderOverlay();
}

// ---------------------------------------------------------------- verktygslogik
function toolDown(g) {
  const w = g.w0;
  g.w = w;
  if (S.tool === 'select') {
    g.hit = hitTest(w);
  } else updateSnapFor(w);
  renderOverlay();
}

function toolHover(w) {
  if (S.tool === 'select') return;
  updateSnapFor(w);
  renderOverlay();
}

function updateSnapFor(w) {
  if (S.tool === 'line') S.snap = snapAt(w);
  else if (S.tool === 'comp') {
    const def = S.symbol && M.sym(S.symbol, S.project);
    const sn = snapAt(w, { linesOnly: !(def && def.inline) });
    S.snap = sn.kind === 'port' || sn.kind === 'jn' ? { kind: 'free', p: { x: G.snap(w.x, M.GRID), y: G.snap(w.y, M.GRID) } } : sn;
    if (S.snap.kind === 'line' && def && !def.inline && !def.tap) S.snap = { kind: 'free', p: { x: G.snap(w.x, M.GRID), y: G.snap(w.y, M.GRID) } };
    S.ghost = ghostFor(S.snap);
  } else if (S.tool === 'arrow') {
    if (S.arrowMode === 'flow') {
      const fa = hitFlowArrow(w);
      if (fa) S.snap = { kind: 'flowArrow', id: fa.id, p: { x: fa.x, y: fa.y } };
      else {
        const sn = snapAt(w, { linesOnly: true });
        S.snap = sn.kind === 'line' ? sn : { kind: 'free', p: sn.p };
      }
    } else S.snap = snapAt(w);
  } else if (S.tool === 'text') S.snap = { kind: 'free', p: { x: G.snap(w.x, M.GRID / 2), y: G.snap(w.y, M.GRID / 2) } };
}

function toolMove(g) {
  if (S.tool === 'select') return selectMove(g);
  if (S.ptype === 'mouse' && g.moved) {
    // Mus: dra för att panorera i ritverktygen
    S.view.tx = g.view0.tx + g.sp.x - g.s0.x;
    S.view.ty = g.view0.ty + g.sp.y - g.s0.y;
    g.panned = true;
    viewChanged();
    return;
  }
  updateSnapFor(g.w);
  renderOverlay();
}

function toolCancel(g) {
  if (g.drag && g.drag.before) {
    S.project = JSON.parse(g.drag.before);
  }
  S.dragging = null;
  g.cancelled = true;
  render();
}

function toolUp(g) {
  if (g.cancelled) return;
  if (S.tool === 'select') return selectUp(g);
  if (g.panned) return;
  updateSnapFor(g.w);
  const sn = S.snap;
  if (S.tool === 'line') linePoint(sn);
  else if (S.tool === 'comp') {
    if (!S.symbol) { openPanel('lib'); return; }
    placeComp(sn, S.symbol);
  } else if (S.tool === 'arrow') arrowTap(sn);
  else if (S.tool === 'text' && S.textMode === 'cloud') cloudTap(sn);
  else if (S.tool === 'text' && S.textMode !== 'text') shapeTap(sn);
  else if (S.tool === 'text') {
    const p = sn.p;
    openTextDialog('Ny text', '', (t) => {
      if (!t) return;
      let o;
      commit((sh) => { o = { id: M.uid('t'), x: p.x, y: p.y, text: t, size: 12 }; sh.texts.push(o); });
      S.sel = { type: 'text', id: o.id };
      render();
    });
  }
  if (S.ptype !== 'mouse') { S.snap = null; S.ghost = null; }
  renderOverlay();
}

function arrowTap(sn) {
  if (S.arrowMode === 'flow') {
    if (sn.kind === 'flowArrow') {
      commit((sh) => { const a = M.byId(sh.arrows, sn.id); a.rev = !a.rev; });
      toast('Flödespilen vänd');
      return;
    }
    if (sn.kind !== 'line') { toast('Tryck på en ledning för att sätta en flödespil'); return; }
    let a;
    commit((sh) => { a = { id: M.uid('a'), kind: 'flow', line: sn.l, x: sn.p.x, y: sn.p.y, rev: false, style: S.flowStyle }; sh.arrows.push(a); });
    S.sel = { type: 'arrow', id: a.id };
    render();
    return;
  }
  // Hänvisningspil
  if (!S.refDraft) {
    const lineId = sn.kind === 'line' || sn.kind === 'end' ? sn.l : null;
    S.refDraft = { p: { ...sn.p }, line: lineId };
    renderOverlay();
    return;
  }
  const rd = S.refDraft;
  const p2 = orthoPt(rd.p, sn.p);
  if (G.dist(p2, rd.p) < 8) { toast('Dra ut pilen längre'); return; }
  S.refDraft = null;
  // Pekar pilen in mot en ledning/komponent hamnar texten vid pilens bakände.
  const headOnTarget = !rd.line && ['line', 'end', 'port'].includes(sn.kind) && G.dist(sn.p, p2) < 1;
  openTextDialog('Text vid pilen', '', (t) => {
    let a;
    commit((sh) => { a = { id: M.uid('a'), kind: 'ref', x1: rd.p.x, y1: rd.p.y, x2: p2.x, y2: p2.y, text: t, line: rd.line, lbl: null, textAt: headOnTarget ? 'tail' : 'head' }; sh.arrows.push(a); });
    S.sel = { type: 'arrow', id: a.id };
    render();
  });
  renderOverlay();
}

// Moln: tryck ut hörnpunkter; det stängs alltid mot startpunkten.
function cloudTap(sn) {
  const p = { x: G.snap(sn.p.x, 5), y: G.snap(sn.p.y, 5) };
  if (!S.cloudDraft) { S.cloudDraft = { pts: [p] }; renderOverlay(); renderCtx(); return; }
  const pts = S.cloudDraft.pts;
  if (pts.length >= 3 && G.dist(p, pts[0]) < Math.max(tolW(), 8)) { finishCloud(); return; }
  if (G.dist(p, pts[pts.length - 1]) < 4) return;
  pts.push(p);
  renderOverlay(); renderCtx();
}
function finishCloud() {
  const d = S.cloudDraft;
  if (!d || d.pts.length < 3) { toast('Ett moln behöver minst tre hörn'); return; }
  S.cloudDraft = null;
  let f;
  commit((sh) => {
    if (!sh.shapes) sh.shapes = [];
    f = { id: M.uid('f'), kind: 'cloud', pts: d.pts.map((p) => ({ ...p })), dash: false, fill: false };
    sh.shapes.push(f);
  });
  S.sel = { type: 'shape', id: f.id };
  render();
}

// Form: första trycket = ett hörn, andra trycket = motsatt hörn.
function shapeTap(sn) {
  if (!S.shapeDraft) { S.shapeDraft = { p: { ...sn.p } }; renderOverlay(); renderCtx(); return; }
  const a = S.shapeDraft.p, b = sn.p;
  if (Math.abs(a.x - b.x) < 5 || Math.abs(a.y - b.y) < 5) { toast('Dra ut formen större'); return; }
  S.shapeDraft = null;
  let f;
  commit((sh) => {
    if (!sh.shapes) sh.shapes = [];
    f = { id: M.uid('f'), kind: S.textMode === 'ellipse' ? 'ellipse' : 'rect', x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y), dash: false, fill: false };
    sh.shapes.push(f);
  });
  S.sel = { type: 'shape', id: f.id };
  render();
}

function hitFlowArrow(w) {
  const tol = tolW();
  let best = null;
  for (const a of sheet().arrows) if (a.kind === 'flow') {
    const d = G.dist(w, a);
    if (d < tol && (!best || d < best.d)) best = { a, d };
  }
  return best && best.a;
}

// ---------------------------------------------------------------- träffytor
// Komponenter som ligger överst träffas först.
function byZDesc(arr) {
  return arr.map((o, i) => ({ o, i })).sort((p, q) => (q.o.z || 0) - (p.o.z || 0) || q.i - p.i).map((x) => x.o);
}

function hitTest(w) {
  const sh = sheet(), tol = tolW();
  const sel = S.sel && findSel(S.sel);
  if (sel && S.sel.type === 'line') {
    for (const [i, e] of [[0, 'a'], [sel.pts.length - 1, 'b']]) if (G.dist(w, sel.pts[i]) < tol) return { type: 'end', id: sel.id, end: e };
    for (let i = 0; i < sel.pts.length - 1; i++) {
      const a = sel.pts[i], b = sel.pts[i + 1];
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (G.dist(a, b) * S.view.z > 34 && G.dist(w, m) < tol) return { type: 'segment', id: sel.id, i };
    }
  }
  if (sel && S.sel.type === 'shape') {
    const bx = R.shapeBox(sel);
    const r = [{ x: bx.x0, y: bx.y0 }, { x: bx.x1, y: bx.y0 }, { x: bx.x1, y: bx.y1 }, { x: bx.x0, y: bx.y1 }];
    for (let i = 0; i < 4; i++) if (G.dist(w, r[i]) < tol) return { type: 'shapeCorner', id: sel.id, i };
  }
  if (sel && S.sel.type === 'arrow' && sel.kind === 'ref') {
    if (G.dist(w, { x: sel.x2, y: sel.y2 }) < tol) return { type: 'refHead', id: sel.id };
    if (G.dist(w, { x: sel.x1, y: sel.y1 }) < tol) return { type: 'refTail', id: sel.id };
  }
  // Beteckningar
  for (const c of byZDesc(sh.comps)) {
    const lp = M.labelPos(S.project, c);
    const txt = c.tag || 'XX?';
    const tw = R.textWidth(txt, 10.5, true);
    const anchor = Math.abs(lp.dx) > Math.abs(lp.dy) * 1.2 ? (lp.dx > 0 ? 'start' : 'end') : 'middle';
    const x0 = anchor === 'middle' ? lp.x - tw / 2 : anchor === 'end' ? lp.x - tw : lp.x;
    const pad = Math.min(tol * 0.5, 8);
    if (w.x > x0 - pad && w.x < x0 + tw + pad && Math.abs(w.y - lp.y) < 7 + pad) return { type: 'label', id: c.id };
  }
  // Pilar
  let best = null;
  const take = (h, d) => { if (d < tol && (!best || d < best.d)) best = { h, d }; };
  for (const a of sh.arrows) {
    if (a.kind === 'flow') take({ type: 'arrow', id: a.id }, G.dist(w, a));
    else {
      take({ type: 'arrow', id: a.id }, G.projSeg(w, { x: a.x1, y: a.y1 }, { x: a.x2, y: a.y2 }).d);
      if (a.text) {
        const tp = R.refTextPos(a);
        const tw = R.textWidth(a.text, 11, true);
        const x0 = tp.anchor === 'middle' ? tp.x - tw / 2 : tp.anchor === 'end' ? tp.x - tw : tp.x;
        if (w.x > x0 - 4 && w.x < x0 + tw + 4 && Math.abs(w.y - tp.y) < 10) return { type: 'refText', id: a.id };
      }
    }
  }
  if (best) return best.h;
  // Former: träffas på kanten (eller inuti om de har vit fyllning, se längre ned).
  for (const f of byZDesc(sh.shapes || [])) {
    const pts = R.shapePoints(f);
    if (G.nearestOnPolyline(w, pts.concat([pts[0]])).d < tol * 0.8) return { type: 'shape', id: f.id };
  }
  for (const t of sh.texts) {
    const tw = R.textWidth(t.text, t.size || 12);
    if (w.x > t.x - 6 && w.x < t.x + tw + 6 && Math.abs(w.y - t.y) < (t.size || 12) * 0.7 + 6) return { type: 'text', id: t.id };
  }
  // Komponenter
  for (const c of byZDesc(sh.comps)) {
    const b = M.compBBox(S.project, c);
    const pad = tol * 0.35;
    if (w.x > b.x0 - pad && w.x < b.x1 + pad && w.y > b.y0 - pad && w.y < b.y1 + pad) {
      const d = G.dist(w, c);
      if (!best || d < best.d) best = { h: { type: 'comp', id: c.id }, d };
    }
  }
  if (best) return best.h;
  for (const j of sh.junctions) if (G.dist(w, j) < tol * 0.8) return { type: 'jn', id: j.id };
  for (const l of sh.lines) {
    const r = G.nearestOnPolyline(w, l.pts);
    if (r.d < tol && (!best || r.d < best.d)) best = { h: { type: 'line', id: l.id, at: { seg: r.seg, q: r.q } }, d: r.d };
  }
  if (best) return best.h;
  // Vitfylld form: träffas även inuti.
  for (const f of byZDesc(sh.shapes || [])) {
    if (!f.fill) continue;
    const { x0, x1, y0, y1 } = R.shapeBox(f);
    if (w.x > x0 && w.x < x1 && w.y > y0 && w.y < y1) return { type: 'shape', id: f.id };
  }
  return null;
}

// ---------------------------------------------------------------- markera/flytta
function selectMove(g) {
  if (!g.moved) return;
  const h = g.hit;
  const sh = sheet();
  if (!g.drag) {
    if (!h) { g.drag = { kind: 'pan' }; }
    else {
      g.drag = { kind: h.type, before: snapshot(), h };
      if (['comp', 'label', 'jn', 'text', 'arrow', 'refText', 'shape', 'shapeCorner'].includes(h.type)) S.sel = { type: h.type === 'label' ? 'comp' : h.type === 'refText' ? 'arrow' : h.type === 'shapeCorner' ? 'shape' : h.type, id: h.id };
      if (h.type === 'line') S.sel = { type: 'line', id: h.id, at: h.at };
      const o = findSel(S.sel);
      if (h.type === 'comp' || h.type === 'jn' || h.type === 'text') g.drag.off = { x: o.x - g.w0.x, y: o.y - g.w0.y };
      if (h.type === 'label') { const lp = M.labelPos(S.project, o); g.drag.off = { x: lp.dx - g.w0.x, y: lp.dy - g.w0.y }; }
      if (h.type === 'refText') g.drag.l0 = o.lbl ? { ...o.lbl } : { dx: 0, dy: 0 };
      if (h.type === 'shape' || h.type === 'shapeCorner') g.drag.f0 = JSON.parse(JSON.stringify(o));
      if (h.type === 'arrow' && o.kind === 'ref') g.drag.a0 = { ...o };
      if (h.type === 'line') {
        // Dra hela ledningen: flytta segmentet närmast fingret
        g.drag.kind = 'segment';
        g.drag.h = { type: 'segment', id: h.id, i: h.at.seg };
      }
      if (g.drag.kind === 'segment') prepSegmentDrag(g);
      if (g.drag.kind === 'end') {
        const l = M.getLine(sh, h.id);
        l[h.end] = null;
        S.dragging = { kind: 'end' };
      }
    }
  }
  const d = g.drag;
  const w = g.w;
  if (d.kind === 'pan') {
    S.view.tx = g.view0.tx + g.sp.x - g.s0.x;
    S.view.ty = g.view0.ty + g.sp.y - g.s0.y;
    viewChanged();
    return;
  }
  const o = findSel(S.sel);
  if (!o) return;
  if (d.kind === 'comp' || d.kind === 'jn' || d.kind === 'text') {
    const gs = d.kind === 'text' ? M.GRID / 2 : M.GRID;
    o.x = G.snap(w.x + d.off.x, gs);
    o.y = G.snap(w.y + d.off.y, gs);
  } else if (d.kind === 'shape') {
    const dx = G.snap(w.x - g.w0.x, 5), dy = G.snap(w.y - g.w0.y, 5);
    if (o.kind === 'cloud') o.pts = d.f0.pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    else Object.assign(o, { x1: d.f0.x1 + dx, y1: d.f0.y1 + dy, x2: d.f0.x2 + dx, y2: d.f0.y2 + dy });
  } else if (d.kind === 'shapeCorner' && o.kind === 'cloud') {
    // Skala molnet från motsatt hörn.
    const b = R.shapeBox(d.f0), i = d.h.i;
    const fx = i === 0 || i === 3 ? b.x1 : b.x0, fy = i === 0 || i === 1 ? b.y1 : b.y0;
    const ox = i === 0 || i === 3 ? b.x0 : b.x1, oy = i === 0 || i === 1 ? b.y0 : b.y1;
    const px = G.snap(w.x, 5), py = G.snap(w.y, 5);
    const sx = Math.abs(ox - fx) > 1 ? (px - fx) / (ox - fx) : 1, sy = Math.abs(oy - fy) > 1 ? (py - fy) / (oy - fy) : 1;
    if (sx > 0.05 && sy > 0.05) o.pts = d.f0.pts.map((p) => ({ x: G.r2(fx + (p.x - fx) * sx), y: G.r2(fy + (p.y - fy) * sy) }));
  } else if (d.kind === 'shapeCorner') {
    // Hörn 0..3 = uppe vänster, uppe höger, nere höger, nere vänster (av den normaliserade rutan)
    const x0 = Math.min(d.f0.x1, d.f0.x2), x1 = Math.max(d.f0.x1, d.f0.x2), y0 = Math.min(d.f0.y1, d.f0.y2), y1 = Math.max(d.f0.y1, d.f0.y2);
    const px = G.snap(w.x, 5), py = G.snap(w.y, 5), i = d.h.i;
    Object.assign(o, { x1: i === 0 || i === 3 ? px : x0, x2: i === 1 || i === 2 ? px : x1, y1: i === 0 || i === 1 ? py : y0, y2: i === 2 || i === 3 ? py : y1 });
  } else if (d.kind === 'label') {
    o.lbl = { dx: G.r2(w.x + d.off.x), dy: G.r2(w.y + d.off.y) };
  } else if (d.kind === 'arrow') {
    if (o.kind === 'flow') { o.x = w.x; o.y = w.y; }
    else {
      const dx = G.snap(w.x - g.w0.x, 5), dy = G.snap(w.y - g.w0.y, 5);
      Object.assign(o, { x1: d.a0.x1 + dx, y1: d.a0.y1 + dy, x2: d.a0.x2 + dx, y2: d.a0.y2 + dy, line: null });
    }
  } else if (d.kind === 'refText') {
    o.lbl = { dx: G.r2(d.l0.dx + w.x - g.w0.x), dy: G.r2(d.l0.dy + w.y - g.w0.y) };
  } else if (d.kind === 'refHead') {
    const p = orthoPt({ x: o.x1, y: o.y1 }, { x: G.snap(w.x, 5), y: G.snap(w.y, 5) });
    o.x2 = p.x; o.y2 = p.y;
  } else if (d.kind === 'refTail') {
    const sn = snapAt(w);
    S.snap = sn;
    const p = orthoPt({ x: o.x2, y: o.y2 }, sn.p);
    o.x1 = sn.kind === 'free' ? p.x : sn.p.x; o.y1 = sn.kind === 'free' ? p.y : sn.p.y;
    o.line = sn.kind === 'line' || sn.kind === 'end' ? sn.l : null;
  } else if (d.kind === 'segment') {
    segmentDrag(g);
  } else if (d.kind === 'end') {
    const sn = snapAt(w, { exclude: o });
    S.snap = sn;
    M.moveEnd(o, d.h.end === 'a' ? 'a' : (o.pts.length ? 'b' : 'b'), sn.p);
  }
  M.syncSheet(S.project, sheet());
  render();
}

function prepSegmentDrag(g) {
  const l = M.getLine(sheet(), g.drag.h.id);
  let i = g.drag.h.i;
  const a = l.pts[i], b = l.pts[i + 1];
  g.drag.horiz = Math.abs(a.y - b.y) < 0.05;
  g.drag.vert = Math.abs(a.x - b.x) < 0.05;
  if (i === 0) { l.pts.unshift({ ...l.pts[0] }); i++; }
  if (i + 1 === l.pts.length - 1) l.pts.push({ ...l.pts[l.pts.length - 1] });
  g.drag.i = i;
  g.drag.p0 = [{ ...l.pts[i] }, { ...l.pts[i + 1] }];
}
function segmentDrag(g) {
  const l = M.getLine(sheet(), g.drag.h.id);
  const { i, p0 } = g.drag;
  const dx = g.w.x - g.w0.x, dy = g.w.y - g.w0.y;
  if (g.drag.horiz) { const y = G.snap(p0[0].y + dy, M.GRID / 2); l.pts[i].y = y; l.pts[i + 1].y = y; }
  else if (g.drag.vert) { const x = G.snap(p0[0].x + dx, M.GRID / 2); l.pts[i].x = x; l.pts[i + 1].x = x; }
  else { for (const k of [0, 1]) { l.pts[i + k].x = G.snap(p0[k].x + dx, 5); l.pts[i + k].y = G.snap(p0[k].y + dy, 5); } }
}

function selectUp(g) {
  const d = g.drag;
  if (d) {
    if (d.kind === 'pan') return;
    const o = findSel(S.sel);
    if (d.kind === 'segment' && o) o.pts = G.simplify(o.pts);
    if (d.kind === 'end' && o) {
      const sn = S.snap;
      const line = attachEnd(sheet(), o, sn && sn.kind !== 'free' ? { ...sn, p: o.pts[d.h.end === 'a' ? 0 : o.pts.length - 1] } : null);
      if (line) S.sel = { type: 'line', id: line.id };
      M.cleanupJunctions(sheet());
    }
    S.dragging = null;
    S.snap = null;
    M.syncSheet(S.project, sheet());
    pushUndo(d.before);
    changed();
    return;
  }
  // Tryck
  const h = g.hit;
  if (!h) { S.sel = null; S.ctxSub = null; render(); return; }
  const prev = S.sel;
  if (h.type === 'label') { S.sel = { type: 'comp', id: h.id }; render(); openRename(M.getComp(sheet(), h.id), false); return; }
  if (h.type === 'refText') { S.sel = { type: 'arrow', id: h.id }; render(); editRefText(); return; }
  if (['end', 'segment', 'refHead', 'refTail', 'shapeCorner'].includes(h.type)) return;
  const same = prev && prev.type === h.type && prev.id === h.id;
  S.sel = { type: h.type, id: h.id, at: h.at };
  S.ctxSub = null;
  if (same && h.type === 'comp') { render(); openRename(M.getComp(sheet(), h.id), false); return; }
  if (same && h.type === 'arrow') {
    const a = findSel(S.sel);
    if (a.kind === 'flow') { commit(() => { a.rev = !a.rev; }); toast('Flödespilen vänd'); return; }
    editRefText();
    return;
  }
  if (same && h.type === 'text') { editText(); return; }
  render();
  if (S.panel === 'props') renderPanel();
}

function editRefText() {
  const a = findSel(S.sel);
  if (!a) return;
  openTextDialog('Text vid pilen', a.text || '', (t) => commit(() => { a.text = t; }));
}
function editText() {
  const t = findSel(S.sel);
  if (!t) return;
  openTextDialog('Ändra text', t.text, (v) => { if (v) commit(() => { t.text = v; }); });
}

// ================================================================ verktyg och kontextrad
const ICON = {
  select: '<path d="M6 3l12 9-5.5 1.2L10 19z"/>',
  line: '<path d="M4 19h6V7h10"/><circle cx="4" cy="19" r="1.6"/><circle cx="20" cy="7" r="1.6"/>',
  comp: '<circle cx="12" cy="12" r="7"/><path d="M8.5 6l10.5 6-10.5 6"/>',
  arrow: '<path d="M3 12h15M13 6l6 6-6 6"/>',
  text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-4"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h4"/>'
};
const TOOLS = [['select', 'Markera'], ['line', 'Ledning'], ['comp', 'Komponent'], ['arrow', 'Pil'], ['text', 'Text/Form']];
el.tools.innerHTML =
  TOOLS.map(([id, n]) => `<button type="button" class="tool" data-tool="${id}"><svg viewBox="0 0 24 24">${ICON[id]}</svg><span>${n}</span></button>`).join('') +
  `<span class="sep"></span>` +
  `<button type="button" class="tool" data-act="undo"><svg viewBox="0 0 24 24">${ICON.undo}</svg><span>Ångra</span></button>` +
  `<button type="button" class="tool" data-act="redo"><svg viewBox="0 0 24 24">${ICON.redo}</svg><span>Gör om</span></button>`;

el.tools.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tool) {
    if (b.dataset.tool === 'comp' && (S.tool === 'comp' || !S.symbol)) { setTool('comp'); openPanel('lib'); return; }
    setTool(b.dataset.tool);
  } else if (b.dataset.act === 'undo') undo();
  else if (b.dataset.act === 'redo') redo();
});

function setTool(t) {
  if (S.tool !== t) { S.draft = null; S.refDraft = null; S.shapeDraft = null; S.cloudDraft = null; saveDraft(); }
  S.tool = t;
  S.snap = null; S.ghost = null; S.ctxSub = null;
  if (t !== 'select') S.sel = null;
  render();
  updateChrome();
}

function chip(label, act, opts = {}) {
  return `<button type="button" class="chip${opts.on ? ' on' : ''}${opts.primary ? ' primary' : ''}${opts.danger ? ' danger' : ''}" data-act="${act}"${opts.val !== undefined ? ` data-val="${R.esc(opts.val)}"` : ''}>${opts.dot ? `<i style="background:${opts.dot}"></i>` : ''}${label}</button>`;
}

function renderCtx() {
  let rows = [];
  const sh = sheet();
  if (S.tool === 'line') {
    if (S.draft) {
      const m = M.mediumOf(S.draft.kind, S.draft.medium);
      rows.push(chip('Avbryt', 'cancelDraft', { danger: true }) + chip('↶ Punkt', 'draftBack') + `<span class="ctxinfo"><i style="background:${m.color}"></i>${R.esc(m.name)}</span>` + chip('Klar', 'finishDraft', { primary: true }));
    } else {
      rows.push(['pipe', 'duct', 'signal', 'line'].map((k) => chip(M.KINDS[k].name, 'kind', { val: k, on: S.kind === k })).join('') + chip(S.ortho ? '90°' : 'Fri', 'ortho', { on: S.ortho }));
      const cur = M.mediumOf(S.kind, S.media[S.kind]);
      if (S.ctxSub === 'pickMedium')
        rows.push({ wrap: true, html: M.MEDIA[S.kind].map((m) => chip(m.name, 'medium', { val: m.id, on: cur.id === m.id, dot: m.color })).join('') });
      else rows.push(chip(R.esc(cur.name) + ' ▾', 'pickMedium', { dot: cur.color }));
    }
  } else if (S.tool === 'comp') {
    const def = S.symbol && M.sym(S.symbol, S.project);
    rows.push((def ? `<span class="ctxinfo sym">${R.symbolPreviewSVG(S.project, def, 28)}${R.esc(def.name)}</span>` : '<span class="ctxinfo">Ingen komponent vald</span>') + chip('Bibliotek', 'openLib', { primary: !def }));
  } else if (S.tool === 'arrow') {
    rows.push(chip('Flödespil', 'arrowMode', { val: 'flow', on: S.arrowMode === 'flow' }) + chip('Hänvisningspil', 'arrowMode', { val: 'ref', on: S.arrowMode === 'ref' }) + (S.refDraft ? chip('Avbryt', 'cancelDraft', { danger: true }) : ''));
    if (S.arrowMode === 'flow') rows.push(chip('▶ Triangel', 'flowStyle', { val: 'fill', on: S.flowStyle !== 'chevron' }) + chip('› Vinkel', 'flowStyle', { val: 'chevron', on: S.flowStyle === 'chevron' }));
  } else if (S.tool === 'text') {
    rows.push(chip('Text', 'textMode', { val: 'text', on: S.textMode === 'text' }) + chip('▭ Rektangel', 'textMode', { val: 'rect', on: S.textMode === 'rect' }) + chip('◯ Cirkel/ellips', 'textMode', { val: 'ellipse', on: S.textMode === 'ellipse' }) + chip('☁ Moln', 'textMode', { val: 'cloud', on: S.textMode === 'cloud' }) + (S.shapeDraft ? chip('Avbryt', 'cancelDraft', { danger: true }) : ''));
    if (S.cloudDraft) rows.push(chip('Avbryt', 'cancelDraft', { danger: true }) + chip('↶ Punkt', 'cloudBack') + chip('Klar', 'cloudDone', { primary: true }));
  } else if (S.tool === 'select' && S.sel) {
    const o = findSel(S.sel);
    if (o) {
      const t = S.sel.type;
      if (t === 'comp') rows.push(chip('Byt namn', 'rename', { primary: true }) + chip('Rotera', 'rotate') + chip('Kopiera', 'dup') + chip('Radera', 'del', { danger: true }) + chip('Info', 'props') + chip('Överst', 'front') + chip('Underst', 'back'));
      else if (t === 'line') {
        if (S.ctxSub === 'medium') rows.push({ wrap: true, html: (o.kind === 'imp' ? [] : M.MEDIA[o.kind]).map((m) => chip(m.name, 'setMedium', { val: m.id, on: o.medium === m.id, dot: m.color })).join('') + chip('Tillbaka', 'ctxBack') });
        else {
          const m = M.mediumOf(o.kind, o.medium);
          rows.push(chip('Infoga komponent', 'insertComp', { primary: true }) + chip('Flödespil', 'addFlow') + (o.kind !== 'imp' ? chip(m.name, 'mediumMenu', { dot: m.color }) : '') + chip('Radera', 'del', { danger: true }) + chip('Överst', 'front') + chip('Underst', 'back'));
        }
      } else if (t === 'jn') rows.push('<span class="ctxinfo">Förgrening</span>' + chip('Radera', 'del', { danger: true }));
      else if (t === 'arrow') rows.push(o.kind === 'flow' ? chip('Vänd', 'flip', { primary: true }) + chip(o.style === 'chevron' ? '▶ Triangel' : '› Vinkel', 'toggleStyle') + chip('Radera', 'del', { danger: true }) + chip('Överst', 'front') + chip('Underst', 'back') : chip('Ändra text', 'editRef', { primary: true }) + chip('Text ⇄', 'textSide') + chip('Radera', 'del', { danger: true }) + chip('Överst', 'front') + chip('Underst', 'back'));
      else if (t === 'shape') rows.push(chip('Streckad', 'shapeDash', { on: !!o.dash }) + chip('Vit fyllning', 'shapeFill', { on: !!o.fill }) + chip('Överst', 'front') + chip('Underst', 'back') + chip('Radera', 'del', { danger: true }));
      else if (t === 'text') rows.push(chip('Ändra text', 'editText', { primary: true }) + chip('Radera', 'del', { danger: true }) + chip('Överst', 'front') + chip('Underst', 'back'));
    }
  }
  el.ctx.innerHTML = rows.map((r) => (typeof r === 'string' ? `<div class="ctxrow">${r}</div>` : `<div class="ctxrow${r.wrap ? ' wrap' : ''}">${r.html}</div>`)).join('');
  el.ctx.hidden = !rows.length;
}

el.ctx.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const v = b.dataset.val;
  const sel = findSel(S.sel);
  switch (b.dataset.act) {
    case 'kind': S.kind = v; Store.setPref('kind', v); break;
    case 'medium': S.media[S.kind] = v; Store.setPref('media', S.media); S.ctxSub = null; break;
    case 'pickMedium': S.ctxSub = S.ctxSub === 'pickMedium' ? null : 'pickMedium'; break;
    case 'ortho': S.ortho = !S.ortho; Store.setPref('ortho', S.ortho); break;
    case 'cancelDraft': cancelDraft(); break;
    case 'draftBack': draftBack(); break;
    case 'finishDraft': if (S.draft && S.draft.pts.length >= 2) finishDraft(); else toast('Lägg minst två punkter'); break;
    case 'openLib': openPanel('lib'); break;
    case 'arrowMode': S.arrowMode = v; S.refDraft = null; break;
    case 'flowStyle': S.flowStyle = v; Store.setPref('flowStyle', v); break;
    case 'toggleStyle': commit(() => { sel.style = sel.style === 'chevron' ? 'fill' : 'chevron'; }); return;
    case 'rename': openRename(sel, false); return;
    case 'rotate': rotateSel(); return;
    case 'dup': duplicateSel(); return;
    case 'props': openPanel('props'); return;
    case 'del': deleteSel(); return;
    case 'insertComp': {
      const at = S.sel.at || { q: sel.pts[0], seg: 0 };
      const q = at.q || G.nearestOnPolyline(sel.pts[0], sel.pts).q;
      openPanel('lib', { insert: { line: sel.id, q } });
      return;
    }
    case 'addFlow': {
      const q = (S.sel.at && S.sel.at.q) || midOf(sel.pts);
      let a;
      commit((sh) => { a = { id: M.uid('a'), kind: 'flow', line: sel.id, x: q.x, y: q.y, rev: false, style: S.flowStyle }; sh.arrows.push(a); });
      S.sel = { type: 'arrow', id: a.id };
      render();
      return;
    }
    case 'mediumMenu': S.ctxSub = 'medium'; break;
    case 'ctxBack': S.ctxSub = null; break;
    case 'setMedium': commit(() => { sel.medium = v; }); S.ctxSub = null; break;
    case 'flip': commit(() => { sel.rev = !sel.rev; }); return;
    case 'editRef': editRefText(); return;
    case 'front': case 'back': {
      // Lägg överst/underst: alla objekt har z = 0 tills du flyttar något.
      const sh2 = sheet();
      const all = [...sh2.lines, ...sh2.comps, ...sh2.arrows, ...sh2.texts, ...(sh2.shapes || [])];
      const zs = all.map((x) => x.z || 0);
      commit(() => { sel.z = b.dataset.act === 'front' ? Math.max(...zs) + 1 : Math.min(...zs) - 1; });
      toast(b.dataset.act === 'front' ? 'Lagd överst' : 'Lagd underst');
      return;
    }
    case 'textMode': S.textMode = v; S.shapeDraft = null; S.cloudDraft = null; break;
    case 'cloudBack': if (S.cloudDraft) { S.cloudDraft.pts.pop(); if (!S.cloudDraft.pts.length) S.cloudDraft = null; } break;
    case 'cloudDone': finishCloud(); return;
    case 'shapeDash': commit(() => { sel.dash = !sel.dash; }); return;
    case 'shapeFill': commit(() => { sel.fill = !sel.fill; }); return;
    case 'textSide': commit(() => { sel.textAt = sel.textAt === 'tail' ? 'head' : 'tail'; sel.lbl = null; }); return;
    case 'editText': editText(); return;
  }
  render();
});

function midOf(pts) {
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) total += G.dist(pts[i], pts[i + 1]);
  let half = total / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const L = G.dist(pts[i], pts[i + 1]);
    if (half <= L) return { x: pts[i].x + ((pts[i + 1].x - pts[i].x) * half) / L, y: pts[i].y + ((pts[i + 1].y - pts[i].y) * half) / L };
    half -= L;
  }
  return pts[0];
}

function updateChrome() {
  $$('[data-tool]', el.tools).forEach((b) => b.classList.toggle('on', b.dataset.tool === S.tool));
  $('[data-act="undo"]', el.tools).disabled = !S.undo.length && !S.draft;
  $('[data-act="redo"]', el.tools).disabled = !S.redo.length;
  const sh = sheet();
  el.tProject.textContent = S.project.name;
  el.tSheet.textContent = sh.name + (sh.system ? ' · ' + sh.system : '') + (sh.room ? ' · rum ' + sh.room : '');
  document.title = sh.name + ' – StyrDox Fältskiss';
}

// ================================================================ infällbar panel
const TABS = [['lib', 'Bibliotek'], ['props', 'Egenskaper'], ['list', 'Apparatlista'], ['proj', 'Projekt'], ['exp', 'Export']];
$('#ptabs').innerHTML = TABS.map(([id, n]) => `<button type="button" data-tab="${id}">${n}</button>`).join('');
$('#ptabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) openPanel(b.dataset.tab); });
$('#pclose').addEventListener('click', closePanel);
$('#pgrip').addEventListener('click', closePanel);
$('#btnProject').addEventListener('click', () => togglePanel('proj'));
$('#title').addEventListener('click', () => togglePanel('proj'));
$('#btnList').addEventListener('click', () => togglePanel('list'));
$('#btnExport').addEventListener('click', () => togglePanel('exp'));

function togglePanel(t) { if (S.panel === t) closePanel(); else openPanel(t); }
function openPanel(tab, opts) {
  S.panel = tab;
  S.panelOpts = opts || {};
  el.panel.hidden = false;
  document.body.classList.add('panel-open');
  $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  renderPanel();
}
function closePanel() {
  S.panel = null;
  S.panelOpts = {};
  el.panel.hidden = true;
  document.body.classList.remove('panel-open');
}

function renderPanel() {
  const t = S.panel;
  if (!t) return;
  if (t === 'lib') renderLib();
  else if (t === 'props') renderProps();
  else if (t === 'list') renderList();
  else if (t === 'proj') renderProj();
  else if (t === 'exp') renderExport();
}

// ---------------------------------------------------------------- bibliotek
function renderLib() {
  const ins = S.panelOpts.insert;
  const cats = [['all', 'Alla'], ['fav', '★ Favoriter'], ['recent', 'Senast använda'], ...M.categories().map((c) => [c.id, c.name])];
  el.pbody.innerHTML = `
    ${ins ? `<div class="banner">Infoga i ${R.esc(M.mediumOf(M.getLine(sheet(), ins.line)?.kind || 'pipe', M.getLine(sheet(), ins.line)?.medium).name)} – välj komponent <button type="button" class="link" data-act="cancelIns">Avbryt</button></div>` : ''}
    <input id="libQ" class="search" type="search" placeholder="Sök symbol, t.ex. pump, GT, spjäll" value="${R.esc(S.libQ)}" autocomplete="off" enterkeyhint="search">
    <div class="cats">${cats.map(([id, n]) => `<button type="button" class="chip${S.libCat === id ? ' on' : ''}" data-cat="${id}">${R.esc(n)}</button>`).join('')}</div>
    <div id="libGrid" class="grid"></div>`;
  $('#libQ').addEventListener('input', (e) => { S.libQ = e.target.value; renderLibGrid(); });
  $('#libQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  $('.cats', el.pbody).addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    S.libCat = b.dataset.cat;
    $$('[data-cat]', el.pbody).forEach((x) => x.classList.toggle('on', x === b));
    renderLibGrid();
  });
  const cancel = $('[data-act="cancelIns"]', el.pbody);
  if (cancel) cancel.addEventListener('click', () => { S.panelOpts = {}; renderLib(); });
  renderLibGrid();
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function renderLibGrid() {
  const favs = Store.getPref('favs', []);
  const recent = Store.getPref('recent', []);
  const q = norm(S.libQ.trim());
  let list = M.allSymbols();
  if (S.libCat === 'fav') list = favs.map((id) => list.find((s) => s.id === id)).filter(Boolean);
  else if (S.libCat === 'recent') list = recent.map((id) => list.find((s) => s.id === id)).filter(Boolean);
  else if (S.libCat !== 'all') list = list.filter((s) => s.cat === S.libCat);
  if (q) {
    const catName = (id) => (M.categories().find((c) => c.id === id) || {}).name;
    list = list.filter((s) => norm([s.name, s.prefix, catName(s.cat), ...(s.keywords || [])].join(' ')).includes(q));
  }
  const ins = S.panelOpts.insert;
  const grid = $('#libGrid');
  grid.innerHTML = list.length
    ? list.map((s) => {
        const usable = !ins || s.inline || s.tap;
        return `<div class="card${S.symbol === s.id && !ins ? ' on' : ''}${usable ? '' : ' dim'}" data-sym="${s.id}">
          <button type="button" class="fav${favs.includes(s.id) ? ' on' : ''}" data-fav="${s.id}" aria-label="Favorit">★</button>
          ${R.symbolPreviewSVG(S.project, s, 54)}<span>${R.esc(s.name)}</span></div>`;
      }).join('')
    : `<p class="empty">${S.libCat === 'fav' ? 'Inga favoriter ännu. Tryck på ★ på en symbol.' : S.libCat === 'recent' ? 'Inga använda symboler ännu.' : 'Inga träffar.'}</p>`;
}

el.pbody.addEventListener('click', (e) => {
  if (S.panel !== 'lib') return;
  const fav = e.target.closest('[data-fav]');
  if (fav) {
    const favs = Store.getPref('favs', []);
    const id = fav.dataset.fav;
    Store.setPref('favs', favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id]);
    renderLibGrid();
    return;
  }
  const card = e.target.closest('[data-sym]');
  if (!card) return;
  const id = card.dataset.sym;
  const def = M.sym(id, S.project);
  const ins = S.panelOpts.insert;
  if (ins) {
    if (!def.inline && !def.tap) { toast(def.name + ' kan inte infogas i en ledning'); return; }
    closePanel();
    setTool('select');
    placeComp({ kind: 'line', l: ins.line, p: ins.q }, id);
    return;
  }
  S.symbol = id;
  Store.setPref('symbol', id);
  closePanel();
  setTool('comp');
  toast(`Tryck i ritningen för att placera ${def.name.toLowerCase()}` + (def.inline || def.tap ? ' – tryck på en ledning för att infoga' : ''));
});

// ---------------------------------------------------------------- egenskaper
function describeRef(sh, r) {
  if (!r) return 'fri ände';
  if (r.k === 'port') { const c = M.getComp(sh, r.c); const p = c && M.portOf(M.sym(c.type, S.project), r.p); return c ? `${compName(c)} · ${p ? p.name : r.p}` : '?'; }
  if (r.k === 'jn') return 'förgrening';
  if (r.k === 'tap') { const l = M.getLine(sh, r.l); return 'uttag på ' + (l ? M.mediumOf(l.kind, l.medium).name : '?'); }
  return '';
}

function renderProps() {
  const sh = sheet();
  const o = findSel(S.sel);
  let h = '';
  if (o && S.sel.type === 'comp') {
    const def = M.sym(o.type, S.project);
    const conns = def.ports.map((p) => {
      const att = M.attachments(sh, (r) => r.k === 'port' && r.c === o.id && r.p === p.id);
      const txt = att.length ? att.map(({ line, end }) => {
        const other = end === 'a' ? line.b : line.a;
        return `${M.mediumOf(line.kind, line.medium).name} → ${describeRef(sh, other)}`;
      }).join('; ') : '<span class="muted">ej ansluten</span>';
      return `<tr><td>${R.esc(p.name)}</td><td>${txt}</td></tr>`;
    }).join('');
    h = `<div class="props">
      <div class="pv">${R.symbolPreviewSVG(S.project, def, 64)}<div><b>${R.esc(o.tag || '(ej döpt)')}</b><br>${R.esc(def.name)}</div></div>
      <button type="button" class="row" data-p="rename"><span>Beteckning</span><b>${R.esc(o.tag || '–')}</b></button>
      <button type="button" class="row" data-p="comment"><span>Kommentar</span><b>${R.esc(o.comment || '–')}</b></button>
      <div class="row"><span>Rotation</span><b>${o.rot}°</b><button type="button" class="chip" data-p="rotate">Rotera 90°</button></div>
      <div class="row"><span>Placering</span><b>${R.esc(sh.system || '–')} · rum ${R.esc(sh.room || '–')}</b></div>
      <h4>Anslutningar</h4><table class="conn">${conns || '<tr><td>Inga anslutningspunkter</td></tr>'}</table>
      <p class="muted small">Internt ID: ${o.id}</p></div>`;
  } else if (o && S.sel.type === 'line') {
    const m = M.mediumOf(o.kind, o.medium);
    h = `<div class="props">
      <div class="row"><span>Typ</span><b>${M.KINDS[o.kind].name}</b></div>
      <div class="row"><span>Medium</span><b><i class="dot" style="background:${m.color}"></i>${R.esc(m.name)}</b></div>
      ${o.kind === 'imp' ? '' : `<div class="chips">${M.MEDIA[o.kind].map((mm) => `<button type="button" class="chip${mm.id === o.medium ? ' on' : ''}" data-p="medium" data-v="${mm.id}"><i style="background:${mm.color}"></i>${R.esc(mm.name)}</button>`).join('')}</div>`}
      <div class="row"><span>Start</span><b>${R.esc(describeRef(sh, o.a))}</b></div>
      <div class="row"><span>Slut</span><b>${R.esc(describeRef(sh, o.b))}</b></div>
      <div class="chips"><button type="button" class="chip" data-p="reverse">Vänd ritriktning</button></div>
      <p class="muted small">Internt ID: ${o.id}</p></div>`;
  } else {
    h = `<div class="props"><p class="muted">Inget markerat. Tryck på en symbol eller ledning med verktyget Markera.</p>
      <h4>Ritningsblad</h4>
      <button type="button" class="row" data-p="sheet"><span>Namn</span><b>${R.esc(sh.name)}</b></button>
      <button type="button" class="row" data-p="sheet"><span>System</span><b>${R.esc(sh.system || '–')}</b></button>
      <button type="button" class="row" data-p="sheet"><span>Rumsnummer</span><b>${R.esc(sh.room || '–')}</b></button></div>`;
  }
  el.pbody.innerHTML = h;
}

el.pbody.addEventListener('click', (e) => {
  if (S.panel !== 'props') return;
  const b = e.target.closest('[data-p]');
  if (!b) return;
  const o = findSel(S.sel);
  switch (b.dataset.p) {
    case 'rename': openRename(o, false); break;
    case 'comment':
      openDialog({ title: 'Kommentar', fields: [{ key: 'c', value: o.comment || '', caps: false, placeholder: 'Kommentar till apparatlistan' }], onOk: (v) => commit(() => { o.comment = v.c.trim(); }) });
      break;
    case 'rotate': rotateSel(); break;
    case 'medium': commit(() => { o.medium = b.dataset.v; }); break;
    case 'reverse': commit((sh) => M.reverseLine(sh, o)); break;
    case 'sheet': editSheet(sheet()); break;
  }
});

// ---------------------------------------------------------------- apparatlista
function renderList() {
  const rows = M.deviceList(S.project);
  rows.sort((a, b) => (a.sheet === b.sheet ? (a.tag || '~').localeCompare(b.tag || '~', 'sv', { numeric: true }) : 0));
  el.pbody.innerHTML = `
    <div class="listhead"><b>${rows.length} komponenter</b><button type="button" class="chip primary" data-l="csv">Exportera CSV</button></div>
    <div class="tablewrap"><table class="devs"><thead><tr><th>Beteckning</th><th>Typ</th><th>System</th><th>Rum</th><th>Kommentar</th></tr></thead><tbody>
    ${rows.map((r) => `<tr data-go="${r.sheet.id}|${r.id}"${r.sheet.id === sheet().id ? '' : ' class="other"'}><td><b>${R.esc(r.tag || '–')}</b></td><td>${R.esc(r.type)}</td><td>${R.esc(r.system)}</td><td>${R.esc(r.room)}</td><td>${R.esc(r.comment)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Inga komponenter ännu.</td></tr>'}
    </tbody></table></div>`;
}
el.pbody.addEventListener('click', (e) => {
  if (S.panel !== 'list') return;
  if (e.target.closest('[data-l="csv"]')) { exportCSV('share'); return; }
  const tr = e.target.closest('[data-go]');
  if (!tr) return;
  const [sid, cid] = tr.dataset.go.split('|');
  if (S.project.activeSheet !== sid) switchSheet(sid);
  const c = M.getComp(sheet(), cid);
  setTool('select');
  S.sel = { type: 'comp', id: cid };
  if (c) centerOn(c);
  render();
});

// ---------------------------------------------------------------- projekt och blad
async function renderProj() {
  const sh = sheet();
  el.pbody.innerHTML = `
    <div class="sect"><div class="sh"><h4>Projekt</h4><button type="button" class="chip" data-j="renameProject">Byt namn</button></div>
      <div class="big">${R.esc(S.project.name)}</div></div>
    <div class="sect"><div class="sh"><h4>Ritningsblad</h4><button type="button" class="chip primary" data-j="newSheet">+ Nytt blad</button></div>
      <ul class="sheets">${S.project.sheets.map((s) => `<li class="${s.id === sh.id ? 'on' : ''}">
        <button type="button" class="sopen" data-j="open" data-id="${s.id}"><b>${R.esc(s.name)}</b><span>${R.esc([s.system && 'System ' + s.system, s.room && 'Rum ' + s.room, s.comps.length + ' komp.'].filter(Boolean).join(' · '))}</span></button>
        <button type="button" class="chip" data-j="editSheet" data-id="${s.id}">Ändra</button>
        <button type="button" class="chip danger" data-j="delSheet" data-id="${s.id}" aria-label="Radera blad">✕</button></li>`).join('')}</ul></div>
    <div class="sect"><div class="sh"><h4>Alla projekt</h4><button type="button" class="chip primary" data-j="newProject">+ Nytt projekt</button></div>
      <ul class="projects" id="projList"><li class="muted">Läser …</li></ul>
      <div class="chips"><button type="button" class="chip" data-j="import">Importera projektfil</button><button type="button" class="chip danger" data-j="delProject">Radera detta projekt</button></div></div>`;
  const list = await Store.listProjects();
  const ul = $('#projList');
  if (!ul || S.panel !== 'proj') return;
  ul.innerHTML = list.map((p) => `<li class="${p.id === S.project.id ? 'on' : ''}"><button type="button" class="sopen" data-j="openProject" data-id="${p.id}"><b>${R.esc(p.name)}</b><span>${p.sheets} blad · ändrat ${R.esc((p.modified || '').slice(0, 16).replace('T', ' '))}</span></button></li>`).join('');
}

function editSheet(s, isNew) {
  openDialog({
    title: isNew ? 'Nytt ritningsblad' : 'Ändra blad',
    fields: [
      { key: 'name', label: 'Namn', value: s.name, caps: false, placeholder: 't.ex. Undercentral' },
      { key: 'system', label: 'System', value: s.system, placeholder: 't.ex. VS01' },
      { key: 'room', label: 'Rumsnummer (valfritt)', value: s.room, placeholder: 't.ex. 1012' }
    ],
    onOk: (v) => {
      commit((cur) => {
        let target = S.project.sheets.find((x) => x.id === s.id);
        if (!target) { target = s; S.project.sheets.push(s); }
        target.name = v.name.trim() || target.name || 'Blad';
        target.system = v.system.trim().toUpperCase();
        target.room = v.room.trim();
        if (isNew) S.project.activeSheet = target.id;
      });
      if (isNew) { S.sel = null; restoreView(); render(); }
    }
  });
}

function switchSheet(id) {
  saveView();
  S.project.activeSheet = id;
  S.sel = null; S.draft = null; S.refDraft = null;
  Store.writeBackup(S.project);
  flushSave();
  restoreView();
  render();
  updateChrome();
}

el.pbody.addEventListener('click', async (e) => {
  if (S.panel !== 'proj') return;
  const b = e.target.closest('[data-j]');
  if (!b) return;
  const id = b.dataset.id;
  switch (b.dataset.j) {
    case 'renameProject':
      openDialog({ title: 'Projektnamn', fields: [{ key: 'n', value: S.project.name, caps: false }], onOk: (v) => { if (v.n.trim()) commit(() => { S.project.name = v.n.trim(); }); } });
      break;
    case 'newSheet': editSheet(M.newSheet('Blad ' + (S.project.sheets.length + 1)), true); break;
    case 'open': switchSheet(id); renderProj(); break;
    case 'editSheet': editSheet(S.project.sheets.find((s) => s.id === id)); break;
    case 'delSheet': {
      const s = S.project.sheets.find((x) => x.id === id);
      if (S.project.sheets.length === 1) { toast('Ett projekt måste ha minst ett blad'); return; }
      if (!confirm(`Radera bladet ”${s.name}” med ${s.comps.length} komponenter? Det går att ångra med Ångra.`)) return;
      commit(() => {
        S.project.sheets.splice(S.project.sheets.indexOf(s), 1);
        if (S.project.activeSheet === id) S.project.activeSheet = S.project.sheets[0].id;
      });
      restoreView(); render();
      break;
    }
    case 'newProject':
      openDialog({ title: 'Nytt projekt', fields: [{ key: 'n', value: '', caps: false, placeholder: 't.ex. Kv. Lärkan UC1' }], onOk: async (v) => {
        flushSave();
        const p = M.newProject(v.n.trim() || 'Nytt projekt');
        await Store.putProject(p);
        loadProject(p);
        renderProj();
      } });
      break;
    case 'openProject': {
      if (id === S.project.id) return;
      flushSave();
      const p = await Store.getProject(id);
      if (p) { loadProject(p); renderProj(); }
      break;
    }
    case 'delProject': {
      if (!confirm(`Radera projektet ”${S.project.name}” från den här enheten? Det kan inte ångras. Exportera en projektfil först om du vill spara det.`)) return;
      const old = S.project.id;
      await Store.deleteProject(old);
      const list = (await Store.listProjects()).filter((p) => p.id !== old);
      let p = list.length ? await Store.getProject(list[0].id) : null;
      if (!p) { p = M.newProject('Nytt projekt'); await Store.putProject(p); }
      loadProject(p);
      renderProj();
      break;
    }
    case 'import': $('#fileImport').click(); break;
  }
});

// ---------------------------------------------------------------- export
function renderExport() {
  const share = X.canShareFiles();
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const row = (title, sub, key) => `<div class="exprow"><div><b>${title}</b><span>${sub}</span></div><div class="btns">
      ${share ? `<button type="button" class="chip primary" data-x="${key}" data-m="share">Dela / Spara i Filer</button>` : ''}
      <button type="button" class="chip${share ? '' : ' primary'}" data-x="${key}" data-m="download">Ladda ned</button></div></div>`;
  el.pbody.innerHTML = `
    <div class="sect"><div class="sh"><h4>Pappersformat</h4>
      <div class="seg">${['A4', 'A3'].map((s) => `<button type="button" class="chip${S.pageSize === s ? ' on' : ''}" data-size="${s}">${s} liggande</button>`).join('')}</div></div>
      ${row('PDF – detta blad', R.esc(sheet().name), 'pdf')}
      ${row('PDF – alla blad', S.project.sheets.length + ' sidor', 'pdfall')}
      ${row('SVG – detta blad', 'Vektorbild för vidare redigering', 'svg')}
      ${row('Apparatlista (CSV)', 'System, rumsnummer, beteckning, typ, kommentar', 'csv')}
      ${row('Projektfil', 'Hela projektet, redigerbart på annan enhet', 'proj')}
      <div class="exprow"><div><b>Importera projektfil</b><span>.json från StyrDox Fältskiss</span></div><div class="btns"><button type="button" class="chip" data-x="import">Välj fil</button></div></div>
    </div>
    <div class="sect status">
      <p>${S.saved ? 'Sparat på enheten ' + S.saved.toLocaleTimeString('sv-SE') : 'Sparas automatiskt på enheten efter varje ändring.'}</p>
      <p id="swStatus">${swStatusText()}</p>
      ${standalone ? '' : '<p><b>Installera på iPhone:</b> öppna sidan i Safari, tryck på Dela och välj ”Lägg till på hemskärmen”.</p>'}
    </div>`;
}

el.pbody.addEventListener('click', (e) => {
  if (S.panel !== 'exp') return;
  const sz = e.target.closest('[data-size]');
  if (sz) { S.pageSize = sz.dataset.size; Store.setPref('pageSize', S.pageSize); renderExport(); return; }
  const b = e.target.closest('[data-x]');
  if (!b) return;
  const m = b.dataset.m;
  const p = S.project, sh = sheet();
  const base = X.safeName(p.name);
  try {
    switch (b.dataset.x) {
      case 'pdf': report(X.deliver(X.sheetPDF(p, [sh], S.pageSize), `${base} - ${X.safeName(sh.name)}.pdf`, 'application/pdf', m)); break;
      case 'pdfall': report(X.deliver(X.sheetPDF(p, p.sheets, S.pageSize), `${base}.pdf`, 'application/pdf', m)); break;
      case 'svg': report(X.deliver(X.sheetSVG(p, sh, S.pageSize), `${base} - ${X.safeName(sh.name)}.svg`, 'image/svg+xml', m)); break;
      case 'csv': exportCSV(m); break;
      case 'proj': report(X.deliver(X.projectFile(p), `${base}.styrdox.json`, 'application/json', m)); break;
      case 'import': $('#fileImport').click(); break;
    }
  } catch (err) {
    toast('Exporten misslyckades: ' + err.message);
  }
});

function exportCSV(m) {
  report(X.deliver(X.deviceCSV(S.project), `${X.safeName(S.project.name)} - apparatlista.csv`, 'text/csv', m));
}
function report(promise) {
  promise.then((r) => { if (r === 'downloaded') toast('Filen har laddats ned'); else if (r === 'shared') toast('Delad'); });
}

$('#fileImport').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const p = X.parseProjectFile(await f.text());
    const existing = await Store.getProject(p.id);
    if (existing) {
      const replace = confirm(`Projektet ”${p.name}” finns redan på enheten.\n\nOK = ersätt med filens version\nAvbryt = importera som kopia`);
      if (!replace) { p.id = M.uid('prj'); p.name += ' (kopia)'; }
    }
    p.modified = M.now();
    flushSave();
    await Store.putProject(p);
    loadProject(p);
    const n = p.sheets.reduce((s, x) => s + x.comps.length, 0);
    toast(`Importerat: ${p.name} (${p.sheets.length} blad, ${n} komponenter)`);
    if (S.panel) renderPanel();
  } catch (err) {
    alert(err.message);
  }
});

// ================================================================ övrigt
let toastT = null;
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.toast.classList.remove('show'), 2400);
}

$('#zoom').addEventListener('click', (e) => {
  const b = e.target.closest('[data-z]');
  if (!b) return;
  const { w, h } = visibleArea();
  if (b.dataset.z === 'in') zoomAt(w / 2, h / 2, S.view.z * 1.35);
  else if (b.dataset.z === 'out') zoomAt(w / 2, h / 2, S.view.z / 1.35);
  else fitView();
});

document.addEventListener('keydown', (e) => {
  if (dlgState) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea') return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === 'escape') { if (S.draft || S.refDraft) cancelDraft(); else { S.sel = null; render(); } }
  else if (k === 'enter' && S.draft && S.draft.pts.length >= 2) finishDraft();
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSel(); }
  else if (k === 'v') setTool('select');
  else if (k === 'l') setTool('line');
  else if (k === 'k') { setTool('comp'); if (!S.symbol) openPanel('lib'); }
  else if (k === 'p') setTool('arrow');
  else if (k === 't') setTool('text');
  else if (k === 'r') rotateSel();
  else if (k === 'd') duplicateSel();
  else if (k === 'f') fitView();
});

document.addEventListener('visibilitychange', () => { if (document.hidden) { flushSave(); saveView(); } });
window.addEventListener('pagehide', () => { flushSave(); saveView(); });
// Vid vridning av telefonen: behåll samma punkt i ritningen i mitten av skärmen.
let lastStage = null;
function onResize() {
  const s = stageSize();
  if (lastStage && !dlgState && (Math.abs(s.w - lastStage.w) > 40 || Math.abs(s.h - lastStage.h) > 40) && s.w > 0) {
    S.view.tx += (s.w - lastStage.w) / 2;
    S.view.ty += (s.h - lastStage.h) / 2;
    viewChanged();
  } else applyView();
  lastStage = s;
  positionDialog();
}
window.addEventListener('resize', onResize);
new ResizeObserver(onResize).observe(el.stage);

function loadProject(p) {
  S.project = M.normalizeProject(p);
  M.syncSheet(S.project, sheet());
  S.undo = []; S.redo = []; S.sel = null; S.draft = null; S.refDraft = null;
  Store.setPref('lastProject', S.project.id);
  Store.writeBackup(S.project);
  restoreView();
  render();
  updateChrome();
}

// ---------------------------------------------------------------- offline (service worker)
let swState = 'okänt';
function swStatusText() {
  if (!('serviceWorker' in navigator)) return 'Offlineläge stöds inte i den här webbläsaren.';
  if (swState === 'ready') return 'Appen är nedladdad och fungerar utan nät (flygplansläge).';
  if (swState === 'error') return 'Offlineläget kunde inte aktiveras (kräver https).';
  return 'Laddar ned appen för offlinebruk …';
}
async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    swState = 'ready';
    if (!Store.getPref('offlineToastShown', false)) { Store.setPref('offlineToastShown', true); toast('Klar för offlinebruk'); }
  } catch (e) {
    swState = 'error';
  }
  const s = $('#swStatus');
  if (s) s.textContent = swStatusText();
}

async function boot() {
  let p = null;
  const lastId = Store.getPref('lastProject', null);
  if (lastId) p = await Store.getProject(lastId);
  if (!p) {
    const b = Store.readBackup();
    if (b) p = b;
  }
  if (!p) {
    const list = await Store.listProjects();
    if (list.length) p = await Store.getProject(list[0].id);
  }
  if (!p) { p = M.newProject('Mitt första projekt'); await Store.putProject(p); }
  loadProject(p);
  const d = Store.getPref('draft', null);
  if (d && d.sheet === sheet().id && d.pts && d.pts.length) { S.draft = d; S.tool = 'line'; render(); updateChrome(); }
  Store.requestPersist();
  registerSW();
  document.body.classList.add('ready');
}

boot();

// Exponeras för felsökning och automatiska tester.
window.SDX = { S, M, G, X, sheet, commit, snapAt, linePoint, placeComp, finishDraft, render, toWorld, flushSave };
