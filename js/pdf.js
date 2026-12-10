// Minimal PDF-skrivare för vektorritningar (ingen extern kod, fungerar offline).
// Tar sidor med primitiver i punkter (pt), origo uppe till vänster.
import { isoTextStrokes, isoStrokeWidth, isoTextWidth } from './isofont.js';

const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

const MAP = { '−': '-', '–': '\x96', '—': '\x97', '”': '\x94', '“': '\x93', '’': '\x92', '‘': '\x91', '•': '\x95', '…': '\x85', '₂': '2', '²': '\xb2', '€': '\x80' };

function winAnsi(str) {
  let out = '';
  for (const ch of String(str)) {
    let c = MAP[ch] !== undefined ? MAP[ch] : ch;
    const code = c.charCodeAt(0);
    if (code > 255) c = '?';
    out += c;
  }
  return out;
}

export function pdfTextWidth(str, size) {
  return isoTextWidth(str, size);
}
void HELV;

function pdfStr(str) {
  let out = '(';
  for (const ch of winAnsi(str)) {
    const code = ch.charCodeAt(0);
    if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
    else if (code < 32 || code > 126) out += '\\' + code.toString(8).padStart(3, '0');
    else out += ch;
  }
  return out + ')';
}

const f = (v) => (Math.round(v * 100) / 100).toString();

function rgb(hex) {
  const h = (hex || '#000').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const v = parseInt(full, 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255].map((x) => f(x)).join(' ');
}

function circlePath(x, y, r) {
  const k = 0.5523 * r;
  return `${f(x + r)} ${f(y)} m ${f(x + r)} ${f(y + k)} ${f(x + k)} ${f(y + r)} ${f(x)} ${f(y + r)} c ` +
    `${f(x - k)} ${f(y + r)} ${f(x - r)} ${f(y + k)} ${f(x - r)} ${f(y)} c ` +
    `${f(x - r)} ${f(y - k)} ${f(x - k)} ${f(y - r)} ${f(x)} ${f(y - r)} c ` +
    `${f(x + k)} ${f(y - r)} ${f(x + r)} ${f(y - k)} ${f(x + r)} ${f(y)} c h`;
}

function pageContent(page) {
  const o = [];
  o.push(`1 0 0 -1 0 ${f(page.h)} cm`); // y nedåt
  for (const it of page.items) {
    if (it.t === 'pl' || it.t === 'c') {
      const stroke = it.stroke && it.stroke !== 'none';
      const fill = it.fill && it.fill !== 'none';
      if (!stroke && !fill) continue;
      o.push('q');
      if (stroke) o.push(`${rgb(it.stroke)} RG ${f(it.w || 1)} w`);
      if (fill) o.push(`${rgb(it.fill)} rg`);
      o.push(it.dash ? `[${it.dash.map(f).join(' ')}] 0 d` : '[] 0 d');
      o.push(`${it.join === 'miter' ? 0 : 1} j ${it.cap === 'round' ? 1 : 0} J`);
      if (it.t === 'c') o.push(circlePath(it.x, it.y, it.r));
      else {
        o.push(it.pts.map((p, i) => `${f(p.x)} ${f(p.y)} ${i ? 'l' : 'm'}`).join(' ') + (it.closed ? ' h' : ''));
      }
      o.push(fill && stroke ? 'B' : fill ? 'f' : 'S');
      o.push('Q');
    } else if (it.t === 'tx') {
      // ISO-enkelstreckstext som linjer (samma utseende som på skärmen).
      const strokes = isoTextStrokes(it.text, it.x, it.y, it.s, it.anchor || 'start');
      if (!strokes.length) continue;
      const path = strokes.map((st) => st.map((p, i) => `${f(p.x)} ${f(p.y)} ${i ? 'l' : 'm'}`).join(' ')).join(' ');
      const sw = isoStrokeWidth(it.s, it.bold);
      if (it.halo) o.push(`q 1 1 1 RG ${f(sw + Math.max(1.6, it.s * 0.25))} w 1 J 1 j [] 0 d ${path} S Q`);
      o.push(`q ${rgb(it.fill || '#111')} RG ${f(sw)} w 1 J 1 j [] 0 d ${path} S Q`);
    }
  }
  return o.join('\n');
}

export function makePDF(pages, meta = {}) {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(null);
  const pagesObj = add(null);
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const pg of pages) {
    const content = pageContent(pg);
    const cObj = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${f(pg.w)} ${f(pg.h)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cObj} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfStr(meta.title || 'Ritning')} /Producer (StyrDox Faltskiss) /Creator (StyrDox Faltskiss) >>`);

  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offs) out += String(o).padStart(10, '0') + ' 00000 n \n';
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}
