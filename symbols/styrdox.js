/*
 * Egna StyrDox-symboler
 * ---------------------
 * Lägg till egna symboler här. Formatet beskrivs överst i symbols/standard.js.
 * Efter ändring: höj CACHE_VERSION i sw.js så att telefonen hämtar den nya filen
 * nästa gång appen öppnas med nätverk.
 *
 * Symboler som används i en ritning sparas även i projektfilen, så ett projekt
 * kan öppnas på en dator som saknar dina egna symboler.
 */
(function () {
  'use strict';
  var C = (window.StyrDoxCategories = window.StyrDoxCategories || []);
  var S = (window.StyrDoxSymbols = window.StyrDoxSymbols || []);

  C.push({ id: 'styrdox', name: 'Egna (StyrDox)' });

  // Exempel: en styrenhet/DUC med fyra signalanslutningar.
  S.push({
    id: 'sdx_duc', name: 'Styrenhet (DUC)', cat: 'styrdox', prefix: 'DUC',
    keywords: ['undercentral', 'plc', 'controller', 'styrdator'],
    label: [0, -22],
    ports: [
      { id: 'ai', name: 'Analog in', x: -22, y: 0, dir: 180, type: 'signal' },
      { id: 'ao', name: 'Analog ut', x: 22, y: 0, dir: 0, type: 'signal' },
      { id: 'di', name: 'Digital in', x: 0, y: 13, dir: 90, type: 'signal' },
      { id: 'bus', name: 'Kommunikation', x: 0, y: -13, dir: 270, type: 'signal' }
    ],
    draw: [['r', -22, -13, 44, 26, 0], ['r', -18, -9, 36, 18, 0], ['t', 0, 0, 'DUC', 8]]
  });
})();
