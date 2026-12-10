/*
 * Kompletterande symboler efter SWE-standardkomponenterna (EcoStruxure, "SWE Kurvor").
 * Ritade som platta linjesymboler – inga skuggor, toningar eller 3D.
 * Formatet beskrivs överst i symbols/standard.js.
 */
(function () {
  'use strict';
  var C = (window.StyrDoxCategories = window.StyrDoxCategories || []);
  var S = (window.StyrDoxSymbols = window.StyrDoxSymbols || []);
  C.push({ id: 'brand', name: 'Brandlarm' });

  function sig(x, y, dir, id, name) {
    return { id: id || 'sig', name: name || 'Styrsignal', x: x, y: y, dir: dir, type: 'signal' };
  }
  function pipe(id, name, x, y, dir) { return { id: id, name: name, x: x, y: y, dir: dir, type: 'pipe' }; }
  function duct(id, name, x, y, dir) { return { id: id, name: name, x: x, y: y, dir: dir, type: 'duct' }; }
  var BOWTIE = [['pg', [-12, -7, 0, 0, -12, 7], 0], ['pg', [12, -7, 0, 0, 12, 7], 0]];
  var BOWTIE3 = BOWTIE.concat([['pg', [-7, 12, 0, 0, 7, 12], 0]]);
  var PORTS2 = [pipe('in', 'Inlopp', -12, 0, 180), pipe('ut', 'Utlopp', 12, 0, 0)];
  var PORTS3 = [pipe('a', 'Port A', -12, 0, 180), pipe('ab', 'Port AB (gemensam)', 12, 0, 0), pipe('b', 'Port B (bypass)', 0, 12, 90)];
  function bolt(dx, dy) {
    var p = [1.8, -6, -2.6, 0.5, 0, 0.5, -1.8, 6, 2.6, -0.5, 0, -0.5];
    return ['pg', p.map(function (v, i) { return v + (i % 2 ? dy : dx); }), 1];
  }
  function pumpAt(x, y, r) {
    return [['c', x, y, r, 0], ['pg', [x - r / 2, y - r * 0.866, x + r, y, x - r / 2, y + r * 0.866], 0]];
  }
  var CONE = [['pl', [-7, -11, 0, 0, 7, -11]], ['a', 0, -11, 7, 180, 360]];
  function cone(dx, dy) {
    return CONE.map(function (p) {
      var q = p.slice();
      if (q[0] === 'pl') q[1] = q[1].map(function (v, i) { return v + (i % 2 ? dy : dx); });
      else { q[1] += dx; q[2] += dy; }
      return q;
    });
  }
  function arrow(x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1, L = Math.sqrt(dx * dx + dy * dy), ux = dx / L, uy = dy / L;
    var bx = x2 - ux * 4, by = y2 - uy * 4;
    return [['l', x1, y1, bx, by], ['pg', [x2, y2, bx - uy * 2.2, by + ux * 2.2, bx + uy * 2.2, by - ux * 2.2], 1]];
  }
  // Ställdon: ring på skaft. spring = pil mot spjället/ventilen (stänger vid spänningsbortfall).
  function actuator(y0, spring, slash) {
    var out = [['l', 0, y0, 0, y0 - 11], ['c', 0, y0 - 16, 5, 0]];
    if (spring) out.push(['pg', [0, y0 - 2, -2.6, y0 - 7, 2.6, y0 - 7], 1]);
    if (slash) out.push(['l', -3.5, y0 - 12.5, 3.5, y0 - 19.5]);
    return out;
  }

  // ============================================================== RÖR / VÄRME / KYLA
  S.push({
    id: 'parpump', name: 'Parpump (dubbelpump)', cat: 'ror', prefix: 'P', keywords: ['dubbelpump', 'tvillingpump', 'parpump'],
    inline: ['in', 'ut'], label: [0, -30],
    ports: [pipe('in', 'Inlopp', -22, 0, 180), pipe('ut', 'Utlopp', 22, 0, 0), sig(0, -21, 270, 'sa', 'Pump A'), sig(0, 21, 90, 'sb', 'Pump B')],
    draw: pumpAt(0, -11, 9).concat(pumpAt(0, 11, 9), [
      ['l', -22, 0, -14, 0], ['l', -14, -11, -14, 11], ['l', -14, -11, -9, -11], ['l', -14, 11, -9, 11],
      ['l', 22, 0, 14, 0], ['l', 14, -11, 14, 11], ['l', 9, -11, 14, -11], ['l', 9, 11, 14, 11]])
  });
  S.push({
    id: 'magnet2', name: 'Magnetventil, 2-vägs', cat: 'ror', prefix: 'MV', keywords: ['magnetventil', 'solenoid', 'mv'],
    inline: ['in', 'ut'], label: [10, -16],
    ports: PORTS2.concat([sig(0, -20, 270)]),
    draw: BOWTIE.concat([['l', 0, 0, 0, -10], ['r', -5, -20, 10, 10, 0], ['l', -5, -10, 5, -20]])
  });
  S.push({
    id: 'magnet3', name: 'Magnetventil, 3-vägs', cat: 'ror', prefix: 'MV', keywords: ['magnetventil', 'solenoid', 'mv', 'trevägs'],
    inline: ['a', 'ab'], label: [10, -16],
    ports: PORTS3.concat([sig(0, -20, 270)]),
    draw: BOWTIE3.concat([['l', 0, 0, 0, -10], ['r', -5, -20, 10, 10, 0], ['l', -5, -10, 5, -20]])
  });
  var SELF = [['d', 5, -16, 18, -16], ['l', 18, -16, 18, -13]].concat(cone(18, -2));
  S.push({
    id: 'sjalv2', name: 'Självverkande ventil, 2-vägs', cat: 'ror', prefix: 'SV', keywords: ['termostatventil', 'självverkande', 'termostat'],
    inline: ['in', 'ut'], label: [-10, -24],
    ports: PORTS2,
    draw: BOWTIE.concat(actuator(0, false, true), SELF)
  });
  S.push({
    id: 'sjalv3', name: 'Självverkande ventil, 3-vägs', cat: 'ror', prefix: 'SV', keywords: ['termostatventil', 'självverkande', 'termostat', 'trevägs'],
    inline: ['a', 'ab'], label: [-10, -24],
    ports: PORTS3,
    draw: BOWTIE3.concat(actuator(0, false, true), SELF)
  });
  S.push({
    id: 'kompressor', name: 'Kompressor', cat: 'ror', prefix: 'KM', keywords: ['kompressor', 'km', 'dx', 'köldmedium'],
    inline: ['in', 'ut'], label: [0, -20],
    ports: [pipe('in', 'Sugsida', -12, 0, 180), pipe('ut', 'Trycksida', 12, 0, 0), sig(0, 12, 90)],
    draw: [['c', 0, 0, 12, 0], ['pg', [-4, -10.4, 4, -10.4, 8, 8.9, -8, 8.9], 0]]
  });
  function heater(id, name, coil, el) {
    var d = [['r', -14, -36, 28, 72, 0]];
    var ports = [pipe('vv', 'Varmvatten ut', -14, -26, 180), pipe('kv', 'Kallvatten in', -14, 26, 180), pipe('vvc', 'VVC retur', -14, 10, 180)];
    if (coil) {
      d.push(['pl', [14, -14, 5, -14, 5, -11, -5, -7, 5, -3, -5, 1, 5, 5, -5, 9, 5, 11, 5, 14, 14, 14]]);
      ports.push(pipe('s1', 'Slinga in', 14, -14, 0), pipe('s2', 'Slinga ut', 14, 14, 0));
    }
    if (el) { d.push(bolt(coil ? -7 : 0, -24)); ports.push(sig(0, -36, 270, 'el', 'Elpatron')); }
    S.push({ id: id, name: name, cat: 'ror', prefix: 'BER', keywords: ['varmvattenberedare', 'vvb', 'beredare', 'ber', 'tappvarmvatten'], label: [0, -44], ports: ports, draw: d });
  }
  heater('vvb_el', 'Varmvattenberedare, el', false, true);
  heater('vvb_slinga', 'Varmvattenberedare, slinga', true, false);
  heater('vvb_slinga_el', 'Varmvattenberedare, slinga och el', true, true);
  S.push({
    id: 'vvx_tvv', name: 'Värmeväxlare tappvarmvatten', cat: 'ror', prefix: 'VVX', keywords: ['tappvarmvatten', 'vvx', 'varmvatten', 'vv'],
    label: [0, -46],
    ports: [pipe('p1', 'Primär in', -16, -26, 180), pipe('p2', 'Primär ut', -16, 26, 180),
      pipe('kv', 'Kallvatten in', 16, 26, 0), pipe('vv', 'Varmvatten ut', 16, -26, 0)],
    draw: [['r', -16, -38, 32, 76, 0], ['pl', [0, -38, 0, -28, 10, -19, -10, -6, 10, 6, -10, 19, 0, 28, 0, 38]], ['t', 9, 30, 'VV', 6]]
  });
  S.push({
    id: 'mq', name: 'Energimätare', cat: 'ror', prefix: 'MQ', keywords: ['energimätare', 'mätare', 'värmemängdsmätare', 'mq', 'm-bus'],
    tap: 'm', tapGap: 0, label: [12, -16],
    ports: [{ id: 'm', name: 'Mätpunkt', x: 0, y: 0, dir: 90, type: 'tap' }, sig(0, -22, 270, 'bus', 'M-bus/kommunikation')],
    draw: [['l', 0, 0, 0, -8], ['r', -7, -22, 14, 14, 0], ['r', -4.5, -19.5, 9, 5, 0]]
  });
  S.push({
    id: 'golvvarme', name: 'Golv-/markvärme', cat: 'rum', prefix: 'GV', keywords: ['golvvärme', 'markvärme', 'förbrukare', 'slinga'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: [pipe('in', 'Tillopp', -18, 14, 90), pipe('ut', 'Retur', 18, 14, 90)],
    draw: [['r', -24, -14, 48, 28, 0], ['pl', [-18, 14, -18, -8, -12, -8, -12, 8, -6, 8, -6, -8, 0, -8, 0, 8, 6, 8, 6, -8, 12, -8, 12, 8, 18, 8, 18, 14]]]
  });
  S.push({
    id: 'konvektor', name: 'Konvektor', cat: 'rum', prefix: 'KO', keywords: ['konvektor', 'fläktkonvektor', 'förbrukare'],
    inline: ['in', 'ut'], label: [0, -26],
    ports: [pipe('in', 'Tillopp', -14, 8, 90), pipe('ut', 'Retur', 14, 8, 90)],
    draw: [['r', -22, -8, 44, 16, 0], ['c', 0, 0, 5, 0], ['l', -3, 0, 3, 0], ['l', 0, -3, 0, 3]]
      .concat(arrow(-12, -10, -12, -19), arrow(0, -10, 0, -19), arrow(12, -10, 12, -19))
  });
  S.push({
    id: 'varmebaffel', name: 'Värmebaffel', cat: 'rum', prefix: 'VBF', keywords: ['baffel', 'värme', 'förbrukare'],
    inline: ['in', 'ut'], label: [0, -16],
    ports: [pipe('in', 'Tillopp', -14, -8, 270), pipe('ut', 'Retur', 14, -8, 270)],
    draw: [['r', -24, -8, 48, 16, 0], ['c', 0, 0, 5, 0], ['l', -3, 0, 3, 0], ['l', 0, -3, 0, 3]]
      .concat(arrow(-14, 10, -14, 19), arrow(0, 10, 0, 19), arrow(14, 10, 14, 19))
  });

  // ============================================================== VENTILATION
  function coil(id, name, prefix, kw, extra, pipes) {
    S.push({
      id: id, name: name, cat: 'vent', prefix: prefix, keywords: kw,
      inline: ['in', 'ut'], label: [0, -22],
      ports: [duct('in', 'Inlopp', -9, 0, 180), duct('ut', 'Utlopp', 9, 0, 0)].concat(pipes || []),
      draw: [['r', -9, -14, 18, 28, 0]].concat(extra)
    });
  }
  var WATER = [pipe('vin', 'Vatten in', -5, 14, 90), pipe('vut', 'Vatten ut', 5, 14, 90)];
  coil('elbatteri', 'Elbatteri (ELV)', 'ELV', ['elvärme', 'elbatteri', 'elv', 'eftervärmare el'],
    [['c', 0, 6, 5, 0], ['l', -3, 6, 3, 6], ['l', 0, 3, 0, 9], bolt(0, -6)], [sig(0, -14, 270, 'sig', 'Styrning/steg')]);
  coil('dxbatteri', 'DX-kylbatteri', 'LK', ['dx', 'direktförångning', 'kyla', 'köldmedium'],
    [['c', 0, 4, 5, 0], ['l', -3, 4, 3, 4], ['t', 0, -7, 'DX', 6]],
    [pipe('vin', 'Köldmedium in', -5, 14, 90), pipe('vut', 'Köldmedium ut', 5, 14, 90)]);
  coil('kombibatteri', 'Kombibatteri (värme/kyla)', 'LVK', ['kombi', 'värme kyla', 'batteri'],
    [['c', 0, 0, 6, 0], ['l', -4, -2, 4, -2], ['l', 0, -6, 0, 2], ['l', -4, 3, 4, 3]], WATER);
  coil('vabatteri', 'Återvinningsbatteri (vätskeburen)', 'VÅ', ['vätskeburen', 'återvinning', 'vå', 'qfb.5'],
    [['c', 0, 0, 6, 0], ['t', 0, 0, 'VÅ', 5]], WATER);
  var DAMPER_ST = [['r', -7, -14, 14, 28, 0], ['l', 0, 9, 0, -9], ['c', 0, 0, 1.8, 1]];
  S.push({
    id: 'spjall_2l', name: 'Spjäll tvåläges med ställdon', cat: 'vent', prefix: 'ST', keywords: ['tvåläges', 'on/off', 'spjällställdon', 'st'],
    inline: ['in', 'ut'], label: [10, -26],
    ports: [duct('in', 'Inlopp', -7, 0, 180), duct('ut', 'Utlopp', 7, 0, 0), sig(0, -35, 270)],
    draw: DAMPER_ST.concat(actuator(-14))
  });
  S.push({
    id: 'spjall_fj', name: 'Spjäll med ställdon, fjäderåtergång', cat: 'vent', prefix: 'ST', keywords: ['fjäder', 'fjäderåtergång', 'spänningslöst stängt', 'st'],
    inline: ['in', 'ut'], label: [10, -26],
    ports: [duct('in', 'Inlopp', -7, 0, 180), duct('ut', 'Utlopp', 7, 0, 0), sig(0, -35, 270)],
    draw: [['r', -7, -14, 14, 28, 0], ['l', -5, 9, 5, -9], ['c', 0, 0, 1.8, 1]].concat(actuator(-14, true))
  });
  S.push({
    id: 'brandspjall_st', name: 'Brandspjäll med ställdon', cat: 'vent', prefix: 'ST', keywords: ['brandgasspjäll', 'brand', 'qjc.11', 'fjäder'],
    inline: ['in', 'ut'], label: [10, -26],
    ports: [duct('in', 'Inlopp', -7, 0, 180), duct('ut', 'Utlopp', 7, 0, 0), sig(0, -35, 270)],
    draw: [['r', -7, -14, 14, 28, 0], ['l', -7, -14, 7, 14], ['l', 7, -14, -7, 14], ['c', 0, 0, 1.8, 1]].concat(actuator(-14, true))
  });

  // ============================================================== GIVARE / RUM
  S.push({
    id: 'gx_lux', name: 'Ljusgivare (lux)', cat: 'givare', prefix: 'GX', keywords: ['lux', 'ljus', 'ljussensor', 'belysning'],
    label: [12, -12],
    ports: [sig(0, 0, 90)],
    draw: cone(0, 0).concat(arrow(-22, -24, -9, -15), arrow(-24, -14, -11, -7))
  });
  S.push({
    id: 'skymning', name: 'Skymningsrelä', cat: 'givare', prefix: 'GX', keywords: ['skymning', 'skymningsrelä', 'ljus', 'ute'],
    label: [-14, -12],
    ports: [sig(0, 0, 90)],
    draw: cone(0, 0).concat(arrow(-22, -24, -9, -15), arrow(-24, -14, -11, -7),
      [['l', 13, -18, 13, 4], ['l', 13, -16, 18, -20], ['l', 13, -9, 18, -13], ['l', 13, -2, 18, -6], ['l', 13, 4, 18, 0], ['l', 7, -6, 13, -6]])
  });
  S.push({
    id: 'belysning', name: 'Belysning', cat: 'rum', prefix: 'BEL', keywords: ['lampa', 'armatur', 'ljus'],
    label: [0, -14],
    ports: [sig(0, 8, 90)],
    draw: [['c', 0, 0, 8, 0], ['l', -5.7, -5.7, 5.7, 5.7], ['l', 5.7, -5.7, -5.7, 5.7]]
  });
  S.push({
    id: 'vagg', name: 'Vägg', cat: 'rum', prefix: '', noTag: true, keywords: ['vägg', 'yttervägg', 'skraffering'],
    ports: [],
    draw: [['l', 0, -20, 0, 20], ['l', 0, -16, 6, -22], ['l', 0, -8, 6, -14], ['l', 0, 0, 6, -6], ['l', 0, 8, 6, 2], ['l', 0, 16, 6, 10]]
  });

  // ============================================================== BRANDLARM
  function fire(id, name, prefix, kw, draw, label) {
    S.push({ id: id, name: name, cat: 'brand', prefix: prefix, keywords: kw, label: label || [0, -16], ports: [sig(0, 10, 90, 'sig', 'Slinga/signal')], draw: draw });
  }
  fire('bl_rok', 'Rökdetektor', 'RD', ['rök', 'detektor', 'optisk'],
    [['c', 0, 0, 10, 0], ['pl', [-6, 7, 0, -2, 6, 7]], ['c', 0, -5, 2.5, 0]]);
  fire('bl_varme', 'Värmedetektor', 'VD', ['värme', 'detektor', 'termisk'],
    [['c', 0, 0, 10, 0], ['l', -7.5, -4, 0.5, 4], ['l', 0.5, -4, -7.5, 4], ['l', -0.5, -4, 7.5, 4], ['l', 7.5, -4, -0.5, 4]]);
  fire('bl_knapp', 'Larmknapp', 'LKN', ['larmknapp', 'manuell', 'brandlarmknapp'],
    [['r', -12, -7, 24, 14, 0], ['c', 0, 0, 4.5, 0]], [0, -14]);
  fire('bl_akust', 'Larmdon, akustiskt', 'LD', ['siren', 'klocka', 'larmdon', 'ljud'],
    [['l', -5, -10, -5, 10], ['a', -5, 0, 10, -90, 90]]);
  fire('bl_optisk', 'Larmdon, optiskt', 'LD', ['blixtljus', 'larmdon', 'optisk', 'ljus'],
    [['c', 0, 0, 9, 0], ['pg', [0, 0, 0, -9, 3.4, -8.3, 6.4, -6.4, 8.3, -3.4, 9, 0], 1], ['pg', [0, 0, 0, 9, -3.4, 8.3, -6.4, 6.4, -8.3, 3.4, -9, 0], 1]]);
  fire('bl_central', 'Brandlarmcentral', 'BC', ['centralapparat', 'brandlarmcentral', 'bc'],
    [['r', -16, -9, 32, 18, 0], ['pg', [-16, 9, 16, -9, 16, 9], 1]]);
  fire('bl_adress', 'Adressenhet', 'AE', ['adressenhet', 'in/ut-enhet', 'modul'],
    [['r', -10, -10, 20, 20, 0], ['t', 0, 0, 'A', 10]]);
})();
