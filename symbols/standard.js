/*
 * StyrDox Fältskiss – standardsymboler
 * ------------------------------------
 * Symbolerna följer svensk standard så som den redovisas i
 *   - Warfvinge & Dahlblom, Projektering av VVS-installationer, tabell 7.1 (s. 7:10–7:12)
 *     och figur 2.44 (s. 2:39), samt
 *   - Fastighetsautomation, figur 5:15–5:16 (givare enligt SS 32260, s. 180–181),
 *     5:25–5:27 (ställdon och ventiler, s. 186–187), 5:29 (spjäll, s. 192),
 *     5:4 (flödesschema, s. 162) och 5:34–5:35 (luftbehandlingsaggregat, s. 198–199).
 * Beteckningsprefixen följer böckerna (GT, GP, GM, GF, GX, SV, ST, TF, FF, LV, LK, LR …).
 *
 * Symbolerna är ren data och laddas före ritverktyget. Lägg egna symboler i
 * symbols/styrdox.js (samma format) så slipper du röra den här filen.
 *
 * Format för en symbol:
 *   id        unikt id (sparas i ritningen – byt aldrig id på en använd symbol)
 *   name      svenskt namn som visas i biblioteket och apparatlistan
 *   cat       kategori-id (se StyrDoxCategories nedan)
 *   prefix    förslag på beteckningsprefix, t.ex. "P" ger P01, P02 ...
 *   keywords  extra sökord
 *   inline    [portIn, portUt] – portar som kopplas när symbolen infogas i en ledning
 *   tap       port som kopplas till ledningen när en givare/mätare placeras på ett rör eller en kanal
 *   tapGap    avstånd mellan tap-porten och ledningen vid infogning (standard 14)
 *   label     [x, y] standardläge för beteckningen (valfritt)
 *   ports     anslutningspunkter: { id, name, x, y, dir, type }
 *               dir  = riktning ut från symbolen i grader (0 = höger, 90 = ned, 180 = vänster, 270 = upp)
 *               type = "pipe" (rör), "duct" (kanal), "signal" (styrsignal) eller "tap" (mätuttag)
 *   draw      ritprimitiver i lokala koordinater (y nedåt, symbolen centrerad kring 0,0):
 *               ["l",  x1, y1, x2, y2]                linje
 *               ["pl", [x,y, x,y, ...]]                polylinje (öppen)
 *               ["pg", [x,y, x,y, ...], fyll]          polygon (fyll 1 = svart, 0 = vit, 2 = vit yta utan kontur)
 *               ["c",  cx, cy, r, fyll]                cirkel
 *               ["r",  x, y, b, h, fyll]               rektangel
 *               ["a",  cx, cy, r, startGrad, slutGrad] cirkelbåge
 *               ["t",  x, y, "text", storlek]          text (hålls alltid upprätt)
 *               ["d",  x1, y1, x2, y2]                 streckad linje
 */
(function () {
  'use strict';
  var C = (window.StyrDoxCategories = window.StyrDoxCategories || []);
  var S = (window.StyrDoxSymbols = window.StyrDoxSymbols || []);

  C.push(
    { id: 'ror', name: 'Rör' },
    { id: 'vent', name: 'Ventilation' },
    { id: 'givare', name: 'Givare och mätare' },
    { id: 'rum', name: 'Rumsstyrning' }
  );

  // ------------------------------------------------------------ hjälpare
  function pipeIO(h, y) {
    y = y || 0;
    return [
      { id: 'in', name: 'Inlopp', x: -h, y: y, dir: 180, type: 'pipe' },
      { id: 'ut', name: 'Utlopp', x: h, y: y, dir: 0, type: 'pipe' }
    ];
  }
  function ductIO(h) {
    return [
      { id: 'in', name: 'Inlopp', x: -h, y: 0, dir: 180, type: 'duct' },
      { id: 'ut', name: 'Utlopp', x: h, y: 0, dir: 0, type: 'duct' }
    ];
  }
  function sig(x, y, dir, id, name) {
    return { id: id || 'sig', name: name || 'Styrsignal', x: x, y: y, dir: dir, type: 'signal' };
  }
  function cat(arr) { return [].concat.apply([], arr); }

  // Ventil (2-vägs, allmän symbol): två trianglar spets mot spets.
  var BOWTIE = [['pg', [-12, -7, 0, 0, -12, 7], 0], ['pg', [12, -7, 0, 0, 12, 7], 0]];
  // Ställdon, grundsymbol enligt SS 32260: ring på skaft.
  function actuator(y0, m) {
    var out = [['l', 0, y0, 0, y0 - 11], ['c', 0, y0 - 16, 5, 0]];
    if (m) out.push(['t', 0, y0 - 16, 'M', 6]);
    return out;
  }
  // Givare enligt SS 32260: kon (▽) med rundad ovansida, spets nedåt i (0,0).
  var CONE = [['pl', [-7, -11, 0, 0, 7, -11]], ['a', 0, -11, 7, 180, 360]];
  function cone(dx, dy) {
    return CONE.map(function (p) {
      var q = p.slice();
      if (q[0] === 'pg' || q[0] === 'pl') q[1] = q[1].map(function (v, i) { return v + (i % 2 ? dy : dx); });
      else if (q[0] === 'a') { q[1] += dx; q[2] += dy; }
      else if (q[0] === 'l') { q[1] += dx; q[2] += dy; q[3] += dx; q[4] += dy; }
      return q;
    });
  }
  // Rektangulär aggregatdel (kanalkomponent) med in-/utlopp.
  function box(w, h) { return ['r', -w / 2, -h / 2, w, h, 0]; }

  // ================================================================ RÖR
  S.push({
    id: 'pump', name: 'Pump', cat: 'ror', prefix: 'P', keywords: ['cirkulationspump', 'cp', 'p'],
    inline: ['in', 'ut'], label: [0, -20],
    ports: pipeIO(12).concat([sig(0, -12, 270)]),
    // Pump: ring med liten triangel – spetsen mot ringen, basen i mitten (skiljer den från fläkten).
    draw: [['c', 0, 0, 12, 0], ['pg', [0, -6.4, 12, 0, 0, 6.4], 0]]
  });
  S.push({
    id: 'fo', name: 'Frekvensomformare', cat: 'ror', prefix: 'FO', keywords: ['fo', 'varvtalsstyrning', 'vfd', 'frekvensomriktare'],
    label: [14, 0],
    ports: [sig(0, -6, 270, 'mot', 'Mot pump/fläkt'), sig(0, 6, 90, 'sig', 'Styrsignal')],
    draw: [['r', -9, -6, 18, 12, 0], ['t', 0, 0, 'FO', 6.5]]
  });
  S.push({
    id: 'ventil2', name: 'Styrventil, 2-vägs', cat: 'ror', prefix: 'SV', keywords: ['tvåvägsventil', 'reglerventil', 'rv', 'ställdon'],
    inline: ['in', 'ut'], label: [10, -18],
    ports: pipeIO(12).concat([sig(0, -21, 270)]),
    draw: BOWTIE.concat(actuator(0))
  });
  S.push({
    id: 'ventil3', name: 'Styrventil, 3-vägs', cat: 'ror', prefix: 'SV', keywords: ['trevägsventil', 'shunt', 'blandningsventil', 'ställdon'],
    inline: ['a', 'ab'], label: [10, -18],
    ports: [
      { id: 'a', name: 'Port A', x: -12, y: 0, dir: 180, type: 'pipe' },
      { id: 'ab', name: 'Port AB (gemensam)', x: 12, y: 0, dir: 0, type: 'pipe' },
      { id: 'b', name: 'Port B (bypass)', x: 0, y: 12, dir: 90, type: 'pipe' },
      sig(0, -21, 270)
    ],
    draw: BOWTIE.concat([['pg', [-7, 12, 0, 0, 7, 12], 0]], actuator(0))
  });
  S.push({
    id: 'ventil2m', name: 'Styrventil, 2-vägs, elmotor (M)', cat: 'ror', prefix: 'SV', keywords: ['tvåvägsventil', 'motorventil', 'ställdon', 'm'],
    inline: ['in', 'ut'], label: [10, -18],
    ports: pipeIO(12).concat([sig(0, -21, 270)]),
    draw: BOWTIE.concat(actuator(0, true))
  });
  S.push({
    id: 'avst', name: 'Avstängningsventil', cat: 'ror', prefix: 'AV', keywords: ['kulventil', 'avstängning', '2-vägsventil allmän'],
    inline: ['in', 'ut'], label: [0, -14],
    ports: pipeIO(12),
    draw: BOWTIE
  });
  S.push({
    id: 'injv', name: 'Injusteringsventil', cat: 'ror', prefix: 'IV', keywords: ['injustering', 'stamregulator', 'strypventil'],
    inline: ['in', 'ut'], label: [0, -20],
    ports: pipeIO(12),
    draw: BOWTIE.concat([['l', 0, 0, 0, -10], ['l', -5, -10, 5, -10]])
  });
  S.push({
    id: 'back', name: 'Backventil', cat: 'ror', prefix: 'BV', keywords: ['backventil', 'kontraventil'],
    inline: ['in', 'ut'], label: [0, -14],
    ports: pipeIO(12),
    // Markerat fält: flödet går från omarkerat till markerat fält (Fastighetsautomation s. 187).
    draw: [['pg', [-12, -7, 0, 0, -12, 7], 0], ['pg', [12, -7, 0, 0, 12, 7], 1]]
  });
  S.push({
    id: 'sakv', name: 'Säkerhetsventil', cat: 'ror', prefix: 'SÄV', keywords: ['säkerhetsventil', 'säv', 'tryckavlastning'],
    inline: ['in', 'ut'], label: [10, -16],
    ports: pipeIO(12),
    draw: BOWTIE.concat([['l', 0, -14, 0, -3], ['pg', [-3, -6, 0, -1, 3, -6], 1]])
  });
  S.push({
    id: 'smuts', name: 'Smutsfilter', cat: 'ror', prefix: 'SIL', keywords: ['silfilter', 'filter', 'smutsfångare', 'sil'],
    inline: ['in', 'ut'], label: [0, -14],
    ports: pipeIO(10),
    draw: [['r', -10, -7, 20, 14, 0], ['l', -10, -3, -8, -7], ['l', -10, 7, -3, -7], ['l', -5, 7, 2, -7],
      ['l', 0, 7, 7, -7], ['l', 5, 7, 10, -3]]
  });
  S.push({
    id: 'vvx', name: 'Värmeväxlare', cat: 'ror', prefix: 'VVX', keywords: ['vvx', 'plattvärmeväxlare', 'undercentral', 'vp'],
    label: [0, -46],
    ports: [
      { id: 'p1', name: 'Primär in', x: -16, y: -26, dir: 180, type: 'pipe' },
      { id: 'p2', name: 'Primär ut', x: -16, y: 26, dir: 180, type: 'pipe' },
      { id: 's1', name: 'Sekundär in', x: 16, y: 26, dir: 0, type: 'pipe' },
      { id: 's2', name: 'Sekundär ut', x: 16, y: -26, dir: 0, type: 'pipe' }
    ],
    draw: [['r', -16, -38, 32, 76, 0], ['pl', [0, -38, 0, -28, 10, -19, -10, -6, 10, 6, -10, 19, 0, 28, 0, 38]]]
  });
  // Kyl- och värmeproduktion (jfr driftkort S-81-8-006 KB10).
  S.push({
    id: 'tank', name: 'Ackumulatortank', cat: 'ror', prefix: 'TK', keywords: ['tank', 'ackumulator', 'buffert', 'kärl'],
    label: [0, -52],
    ports: [
      { id: 'v1', name: 'Vänster övre', x: -16, y: -26, dir: 180, type: 'pipe' },
      { id: 'v2', name: 'Vänster nedre', x: -16, y: 26, dir: 180, type: 'pipe' },
      { id: 'h1', name: 'Höger övre', x: 16, y: -26, dir: 0, type: 'pipe' },
      { id: 'h2', name: 'Höger nedre', x: 16, y: 26, dir: 0, type: 'pipe' }
    ],
    draw: [['c', 0, -32, 16, 2], ['c', 0, 32, 16, 2], ['r', -16, -32, 32, 64, 2],
      ['l', -16, -32, -16, 32], ['l', 16, -32, 16, 32], ['a', 0, -32, 16, 180, 360], ['a', 0, 32, 16, 0, 180],
      ['l', -16, -32, 16, -32], ['l', -16, 32, 16, 32]]
  });
  S.push({
    id: 'expkarl', name: 'Expansionskärl', cat: 'ror', prefix: 'EXP', keywords: ['expansion', 'tryckkärl', 'kärl'],
    tap: 'm', tapGap: 0, label: [0, -35],
    ports: [{ id: 'm', name: 'Anslutning', x: 0, y: 0, dir: 90, type: 'tap' }],
    draw: [['l', 0, 0, 0, -6], ['l', -6, -10, -6, -22], ['l', 6, -10, 6, -22], ['a', 0, -10, 6, 0, 180], ['a', 0, -22, 6, 180, 360],
      ['l', -6, -16, 6, -16]]
  });
  S.push({
    id: 'kylmaskin', name: 'Kylmaskin / vätskekylaggregat', cat: 'ror', prefix: 'KY', keywords: ['kylaggregat', 'vka', 'vätskekylaggregat', 'värmepump', 'ky'],
    label: [0, -26],
    ports: [
      { id: 'v1', name: 'Förångare in', x: -36, y: -10, dir: 180, type: 'pipe' },
      { id: 'v2', name: 'Förångare ut', x: -36, y: 10, dir: 180, type: 'pipe' },
      { id: 'h1', name: 'Kondensor ut', x: 36, y: -10, dir: 0, type: 'pipe' },
      { id: 'h2', name: 'Kondensor in', x: 36, y: 10, dir: 0, type: 'pipe' },
      sig(0, -18, 270)
    ],
    draw: [['r', -36, -18, 72, 36, 0], ['l', -12, -18, -12, 18], ['l', 12, -18, 12, 18],
      ['c', -24, 0, 9, 0], ['l', -29, 0, -19, 0],
      ['c', 0, 0, 9, 0], ['a', -8, 0, 9, -35, 35], ['a', 8, 0, 9, 145, 215],
      ['c', 24, 0, 9, 0], ['l', 19, 0, 29, 0], ['l', 24, -5, 24, 5]]
  });
  S.push({
    id: 'kmk', name: 'Kylmedelkylare', cat: 'ror', prefix: 'KMK', keywords: ['kmk', 'torrkylare', 'återkylare', 'kylmedel'],
    label: [0, -32],
    ports: [
      { id: 'in', name: 'Inlopp', x: -40, y: -12, dir: 180, type: 'pipe' },
      { id: 'ut', name: 'Utlopp', x: -40, y: 12, dir: 180, type: 'pipe' },
      sig(0, -24, 270)
    ],
    draw: [['r', -40, -24, 80, 48, 0], ['l', -40, 0, 40, 0],
      ['c', -24, -12, 9, 0], ['pg', [-24, -19, -31.5, -7.5, -16.5, -7.5], 0],
      ['c', 0, -12, 9, 0], ['pg', [0, -19, -7.5, -7.5, 7.5, -7.5], 0],
      ['c', 24, -12, 9, 0], ['pg', [24, -19, 16.5, -7.5, 31.5, -7.5], 0],
      ['c', 0, 12, 9, 0], ['l', -5, 12, 5, 12]]
  });
  S.push({
    id: 'aluft', name: 'Avluftningsventil', cat: 'ror', prefix: 'AL', keywords: ['avluftare', 'luftare', 'automatluftare'],
    tap: 'm', tapGap: 0, label: [0, -21],
    ports: [{ id: 'm', name: 'Anslutning', x: 0, y: 0, dir: 90, type: 'tap' }],
    draw: [['l', 0, 0, 0, -12], ['a', 0, -9, 5, 180, 360]]
  });
  S.push({
    id: 'mp', name: 'Tryckmätare (manometer)', cat: 'ror', prefix: 'MP', keywords: ['manometer', 'tryckmätare', 'mp'],
    tap: 'm', tapGap: 0, label: [0, -26],
    ports: [{ id: 'm', name: 'Mätpunkt', x: 0, y: 0, dir: 90, type: 'tap' }],
    draw: [['l', 0, 0, 0, -9], ['c', 0, -14, 5, 0], ['l', -3, -11, 3, -17]]
  });
  S.push({
    id: 'mt', name: 'Termometer', cat: 'ror', prefix: 'MT', keywords: ['termometer', 'mt'],
    tap: 'm', tapGap: 0, label: [0, -25],
    ports: [{ id: 'm', name: 'Mätpunkt', x: 0, y: 0, dir: 90, type: 'tap' }],
    draw: [['l', 0, 0, 0, -18], ['l', -4, -6, 4, -10], ['l', -4, -10, 4, -14], ['l', -4, -14, 4, -18]]
  });

  // ================================================================ VENTILATION
  function fan(id, name, prefix, kw) {
    S.push({
      id: id, name: name, cat: 'vent', prefix: prefix, keywords: kw,
      inline: ['in', 'ut'], label: [0, -28],
      ports: ductIO(20).concat([sig(0, -20, 270), sig(0, 20, 90, 'fo', 'Till FO')]),
      draw: [['c', 0, 0, 20, 0], ['pg', [-10, -17.3, 20, 0, -10, 17.3], 0]]
    });
  }
  fan('flakt_tf', 'Tilluftsfläkt', 'TF', ['fläkt', 'tilluft', 'tf']);
  fan('flakt_ff', 'Frånluftsfläkt', 'FF', ['fläkt', 'frånluft', 'ff']);
  fan('flakt', 'Fläkt', 'F', ['fläkt']);
  S[S.length - 1].hidden = true; // äldre id, behålls så att gamla ritningar öppnas
  // Spjäll enligt SS 32260: ruta med snett streck och vridpunkt (Fastighetsautomation fig. 5:29).
  var DAMPER = [box(14, 28), ['l', -5, 9, 5, -9], ['c', 0, 0, 1.8, 1]];
  S.push({
    id: 'spjall', name: 'Spjäll', cat: 'vent', prefix: 'SP', keywords: ['injusteringsspjäll', 'luftspjäll', 'vridspjäll', 'sp'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: ductIO(7),
    draw: DAMPER
  });
  S.push({
    id: 'spjall_st', name: 'Spjäll med ställdon', cat: 'vent', prefix: 'ST', keywords: ['spjällställdon', 'uteluftsspjäll', 'avluftsspjäll', 'st'],
    inline: ['in', 'ut'], label: [10, -26],
    ports: ductIO(7).concat([sig(0, -35, 270)]),
    draw: DAMPER.concat(actuator(-14))
  });
  S.push({
    id: 'spjall_av', name: 'Avstängningsspjäll', cat: 'vent', prefix: 'SP', keywords: ['spjäll rakt streck', 'avstängning'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: ductIO(7),
    draw: [box(14, 28), ['l', 0, 9, 0, -9], ['c', 0, 0, 1.8, 1]]
  });
  S.push({
    id: 'brandspjall', name: 'Brandspjäll', cat: 'vent', prefix: 'BSP', keywords: ['brandgasspjäll', 'brand', 'qjc'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: ductIO(7).concat([sig(0, -14, 270)]),
    draw: [box(14, 28), ['l', -7, -14, 7, 14], ['l', 7, -14, -7, 14], ['c', 0, 0, 1.8, 1]]
  });
  S.push({
    id: 'filter', name: 'Luftfilter', cat: 'vent', prefix: 'LR', keywords: ['filter', 'påsfilter', 'luftrenare', 'lr'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: ductIO(8),
    draw: [box(16, 28), ['pl', [-8, -14, 8, -7, -8, 0, 8, 7, -8, 14]]]
  });
  S.push({
    id: 'vb', name: 'Luftvärmare (värmebatteri)', cat: 'vent', prefix: 'LV', keywords: ['värmebatteri', 'eftervärmare', 'vb', 'lv'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: ductIO(9).concat([
      { id: 'vin', name: 'Vatten in', x: -5, y: 14, dir: 90, type: 'pipe' },
      { id: 'vut', name: 'Vatten ut', x: 5, y: 14, dir: 90, type: 'pipe' }
    ]),
    draw: [box(18, 28), ['c', 0, 0, 6, 0], ['l', -4, 0, 4, 0], ['l', 0, -4, 0, 4]]
  });
  S.push({
    id: 'kb', name: 'Luftkylare (kylbatteri)', cat: 'vent', prefix: 'LK', keywords: ['kylbatteri', 'kyla', 'kb', 'lk'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: ductIO(9).concat([
      { id: 'vin', name: 'Köldbärare in', x: -5, y: 14, dir: 90, type: 'pipe' },
      { id: 'vut', name: 'Köldbärare ut', x: 5, y: 14, dir: 90, type: 'pipe' }
    ]),
    draw: [box(18, 28), ['c', 0, 0, 6, 0], ['l', -4, 0, 4, 0]]
  });
  // Värmeåtervinnare: hög del som spänner över både frånlufts- (övre) och tilluftsraden (nedre),
  // med raderna 120 enheter isär – proportioner som i driftkort (jfr S-81-8-001 LA01).
  var HX_PORTS = [
    { id: 'ul', name: 'Uteluft in', x: -15, y: 60, dir: 180, type: 'duct' },
    { id: 'tl', name: 'Tilluft ut', x: 15, y: 60, dir: 0, type: 'duct' },
    { id: 'fl', name: 'Frånluft in', x: 15, y: -60, dir: 0, type: 'duct' },
    { id: 'al', name: 'Avluft ut', x: -15, y: -60, dir: 180, type: 'duct' }
  ];
  var LAMELLER = [];
  [-48, -42, -36, -30, -24, 24, 30, 36, 42, 48].forEach(function (y) { LAMELLER.push(['l', -8, y, 8, y]); });
  S.push({
    id: 'rvvx', name: 'Roterande värmeväxlare', cat: 'vent', prefix: 'RVX', keywords: ['rotor', 'roterande', 'återvinning', 'rvå', 'qfb', 'vvx'],
    inline: ['ul', 'tl'], label: [0, -108],
    ports: HX_PORTS.concat([sig(0, -103, 270, 'sig', 'Rotormotor')]),
    draw: [['r', -15, -76, 30, 152, 0],
      ['c', 0, -62, 6, 0], ['l', -3.5, -62, 3.5, -62],
      ['c', 0, 62, 6, 0], ['l', -3.5, 62, 3.5, 62], ['l', 0, 58.5, 0, 65.5]]
      .concat(LAMELLER, [['a', 0, 0, 9, -50, 200], ['pg', [-7.4, -5.9, -6.45, -1.3, -11.15, -3], 1]],
        [['l', 0, -76, 0, -82], ['c', 0, -90, 8, 0], ['t', 0, -90, 'M', 8]])
  });
  S.push({
    id: 'pvvx', name: 'Plattvärmeväxlare', cat: 'vent', prefix: 'PVX', keywords: ['korsströms', 'platt', 'återvinning', 'qfb', 'vvx'],
    inline: ['ul', 'tl'], label: [0, -84],
    ports: HX_PORTS.concat([sig(0, -76, 270, 'sig', 'Förbigångsspjäll')]),
    draw: [['r', -15, -76, 30, 152, 0], ['l', -15, -76, 15, 76], ['l', 15, -76, -15, 76]]
  });
  S.push({
    id: 'vav', name: 'VAV-spjäll', cat: 'vent', prefix: 'VAV', keywords: ['vav', 'flödesregulator', 'variabelt flöde'],
    inline: ['in', 'ut'], label: [10, -26],
    ports: ductIO(7).concat([sig(0, -35, 270)]),
    draw: DAMPER.concat(actuator(-14), [['t', 0, 20, 'VAV', 5.5]])
  });
  S.push({
    id: 'ljud', name: 'Ljuddämpare', cat: 'vent', prefix: 'LD', keywords: ['ljuddämpare', 'ld'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: ductIO(8),
    draw: [box(16, 28), ['l', -2.5, -8, -2.5, 8], ['l', 2.5, -8, 2.5, 8]]
  });
  S.push({
    id: 'fukt', name: 'Luftfuktare', cat: 'vent', prefix: 'LF', keywords: ['befuktare', 'lf'],
    inline: ['in', 'ut'], label: [0, -22],
    ports: ductIO(8),
    draw: [box(16, 28), ['l', 5, -8, -3, 0], ['l', -3, 0, 5, 8]]
  });
  S.push({
    id: 'galler', name: 'Intags-/ytterväggsgaller', cat: 'vent', prefix: 'UD', keywords: ['uteluftsgaller', 'avluftsgaller', 'yvg', 'huv'],
    label: [0, -24],
    ports: [{ id: 'ut', name: 'Kanal', x: 12, y: 0, dir: 0, type: 'duct' }],
    draw: [['r', -6, -16, 10, 32, 0], ['l', -6, -10, 4, -16], ['l', -6, -4, 4, -10], ['l', -6, 2, 4, -4],
      ['l', -6, 8, 4, 2], ['l', -6, 14, 4, 8], ['l', 4, 0, 12, 0]]
  });

  // ================================================================ GIVARE OCH MÄTARE
  // Givare med mätställe i rör eller kanal: kon på skaft ned mot ledningen.
  function tapSensor(id, name, prefix, keywords, extra) {
    S.push({
      id: id, name: name, cat: 'givare', prefix: prefix, keywords: keywords, tap: 'm', tapGap: 0, label: [0, -25],
      ports: [{ id: 'm', name: 'Mätpunkt', x: 0, y: 16, dir: 90, type: 'tap' }, sig(0, -18, 270)],
      draw: cone(0, 0).concat([['l', 0, 0, 0, 16]], extra || [])
    });
  }
  tapSensor('gt_ror', 'Temperaturgivare rör', 'GT', ['dykrör', 'framledningsgivare', 'returgivare', 'temperatur', 'ubb']);
  tapSensor('gt_kanal', 'Temperaturgivare kanal', 'GT', ['kanalgivare', 'tilluftsgivare', 'temperatur', 'ubb']);
  tapSensor('gp', 'Tryckgivare', 'GP', ['tryck', 'statiskt tryck', 'ubc']);
  tapSensor('gf', 'Flödesgivare/flödesmätare', 'GF', ['flöde', 'energimätare', 'flödesmätare', 'ube']);
  tapSensor('gm_kanal', 'Fuktgivare kanal', 'GM', ['fukt', 'rf', 'luftfuktighet', 'ubd']);
  tapSensor('gx_kanal', 'Givare övrigt (kanal/rör)', 'GX', ['co2 kanal', 'koncentration', 'övrigt', 'ubk']);
  S.push({
    id: 'gdp', name: 'Differenstryckgivare', cat: 'givare', prefix: 'GP', keywords: ['dp', 'differenstryck', 'tryckskillnad', 'gdp'],
    tap: 'plus', tapGap: 0, label: [0, -25],
    ports: [
      { id: 'plus', name: '+ (högtryck)', x: -9, y: 16, dir: 90, type: 'tap' },
      { id: 'minus', name: '− (lågtryck)', x: 9, y: 16, dir: 90, type: 'tap' },
      sig(0, -18, 270)
    ],
    draw: cone(0, 0).concat([['l', 0, 0, 0, 5], ['l', -9, 5, 9, 5], ['l', -9, 5, -9, 16], ['l', 9, 5, 9, 16],
      ['t', -14, 12, '+', 8], ['t', 14, 12, '−', 8]])
  });
  // Rumsmonterade givare: konen utan skaft, signal nedåt (fig. 5:16 x.2).
  function roomSensor(id, name, prefix, keywords, extra) {
    S.push({
      id: id, name: name, cat: 'givare', prefix: prefix, keywords: keywords, label: [0, -22],
      ports: [sig(0, 0, 90)],
      draw: cone(0, 0).concat(extra || [])
    });
  }
  roomSensor('gt_rum', 'Temperaturgivare rum', 'GT', ['rumsgivare', 'temperatur', 'rumsmonterad']);
  roomSensor('gq', 'CO₂-givare rum', 'GX', ['koldioxid', 'co2', 'luftkvalitet', 'koncentration']);
  roomSensor('gm_rum', 'Fuktgivare rum', 'GM', ['fukt', 'rf', 'rumsmonterad']);
  roomSensor('gn', 'Närvarogivare', 'GX', ['närvaro', 'rörelsevakt', 'pir']);
  S.push({
    id: 'gt_ute', name: 'Utegivare (temperatur)', cat: 'givare', prefix: 'GT', keywords: ['utomhus', 'utetemperatur', 'utegivare'],
    label: [0, -22],
    ports: [sig(0, 0, 90)],
    draw: cone(0, 0).concat([['l', 7, -6, 13, -6], ['l', 13, -18, 13, 4], ['l', 13, -16, 18, -20], ['l', 13, -9, 18, -13],
      ['l', 13, -2, 18, -6], ['l', 13, 4, 18, 0]])
  });

  // ================================================================ RUMSSTYRNING
  S.push({
    id: 'rc', name: 'Rumsregulator', cat: 'rum', prefix: 'RC', keywords: ['rumsstyrning', 'regulator', 'styrenhet'],
    label: [0, -18],
    ports: [sig(-16, 0, 180, 's1', 'Signal V'), sig(16, 0, 0, 's2', 'Signal H'), sig(0, 10, 90, 's3', 'Signal ned'), sig(0, -10, 270, 's4', 'Signal upp')],
    draw: [['r', -16, -10, 32, 20, 0], ['t', 0, 0, 'RC', 8]]
  });
  S.push({
    id: 'bvo', name: 'Börvärdesomställare', cat: 'rum', prefix: 'BO', keywords: ['börvärde', 'rumsenhet', 'vred'],
    label: [0, -18],
    ports: [sig(0, 10, 90)],
    draw: [['r', -10, -10, 20, 20, 0], ['t', 0, 0, '±', 11]]
  });
  S.push({
    id: 'stalldon', name: 'Ventilställdon', cat: 'rum', prefix: 'ST', keywords: ['ställdon', 'termoelektriskt', 'grundsymbol', 'uec'],
    label: [10, -14],
    ports: [sig(0, -21, 270, 'sig', 'Styrsignal'), { id: 'mek', name: 'Mot ventil', x: 0, y: 0, dir: 90, type: 'signal' }],
    draw: actuator(0)
  });
  S.push({
    id: 'radiator', name: 'Radiator', cat: 'rum', prefix: 'RA', keywords: ['element', 'värme', 'värmare'],
    inline: ['in', 'ut'], label: [0, -12],
    ports: [
      { id: 'in', name: 'Tillopp', x: -18, y: 5, dir: 90, type: 'pipe' },
      { id: 'ut', name: 'Retur', x: 18, y: 5, dir: 90, type: 'pipe' }
    ],
    draw: [['r', -24, -5, 48, 10, 0]]
  });
  S.push({
    id: 'kylbaffel', name: 'Kylbaffel', cat: 'rum', prefix: 'KBF', keywords: ['baffel', 'kyla', 'aktiv baffel'],
    inline: ['in', 'ut'], label: [0, -16],
    ports: [
      { id: 'in', name: 'Köldbärare in', x: -14, y: 8, dir: 90, type: 'pipe' },
      { id: 'ut', name: 'Köldbärare ut', x: 14, y: 8, dir: 90, type: 'pipe' }
    ],
    draw: [['r', -24, -8, 48, 16, 0], ['l', -18, 8, -10, -8], ['l', -8, 8, 0, -8], ['l', 2, 8, 10, -8], ['l', 12, 8, 20, -8]]
  });

  void cat;
})();
