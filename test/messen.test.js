import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../app/src/main/assets/web/messen/geometrie.js';
import { bericht, konturText } from '../app/src/main/assets/web/messen/bericht.js';
import { lese } from '../app/src/main/assets/web/leser/index.js';
import { stlBinaer } from '../werkzeuge/testdaten.js';

const quader = lese(stlBinaer(20, 10, 5)).objekte[0].positionen;
const nah = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

/** Rohr um die Z-Achse: Außenradius ra, Loch ri, Höhe h. */
function rohr(ra, ri, h, n = 64) {
  const p = [];
  const bei = (r, i, z) => [r * Math.cos((i / n) * 2 * Math.PI) + 3, r * Math.sin((i / n) * 2 * Math.PI) + 4, z];
  const viereck = (a, b, c, d) => p.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < n; i++) {
    viereck(bei(ra, i, 0), bei(ra, i + 1, 0), bei(ra, i + 1, h), bei(ra, i, h));
    viereck(bei(ri, i + 1, 0), bei(ri, i, 0), bei(ri, i, h), bei(ri, i + 1, h));
    viereck(bei(ri, i, h), bei(ra, i, h), bei(ra, i + 1, h), bei(ri, i + 1, h));
    viereck(bei(ra, i, 0), bei(ri, i, 0), bei(ri, i + 1, 0), bei(ra, i + 1, 0));
  }
  return new Float64Array(p);
}

test('Modellwerte: Volumen, Oberfläche, geschlossen', () => {
  const a = G.analysiere(quader);
  nah(a.volumen, 1000); nah(a.flaeche, 700);
  assert.equal(a.offen, 0);
  assert.equal(G.analysiere(quader.slice(9)).offen, 3);
});

test('ebene Fläche: Deckel des Quaders', () => {
  const a = G.analysiere(quader);
  const t = [...Array(12).keys()].find((i) => G.normale(G.dreieck(quader, i))[2] > 0.9);
  const f = G.ebeneFlaeche(quader, a, t, 1e-3);
  nah(f.flaeche, 200); nah(f.d, 5);
  assert.deepEqual(f.schwerpunkt.map((w) => +w.toFixed(6)), [10, 5, 5]);
});

test('Kreis und Winkel', () => {
  const k = G.kreisDurch([5, 0, 2], [0, 5, 2], [-5, 0, 2]);
  nah(k.radius, 5); nah(k.mitte[0], 0); nah(k.mitte[2], 2); nah(Math.abs(k.achse[2]), 1);
  assert.equal(G.kreisDurch([0, 0, 0], [1, 0, 0], [2, 0, 0]), null);
  nah(G.winkel([1, 0, 0], [0, 0, 0], [0, 1, 0]), 90);
});

test('Schnitt durch ein Rohr: außen und Loch, beide als Kreis erkannt', () => {
  const k = G.konturen(G.schneide(rohr(8, 4, 10), 2, 5), 2);
  assert.equal(k.length, 2);
  assert.deepEqual(k.map((x) => x.loch), [false, true]);
  assert.ok(Math.abs(k[1].kreis.durchmesser - 8) < 0.01);
  assert.match(konturText(k[1], 2, 2, 5), /^K2 Loch: X -1\.00…7\.00, Y 0\.00…8\.00 .* kreisförmig Ø 8\.00, Mitte \(3\.00, 4\.00, 5\.00\)$/);
});

test('Suchbaum liefert dieselben Treffer wie die vollständige Suche', () => {
  const pos = rohr(8, 4, 10, 200);
  const baum = G.suchbaum(pos);
  const alles = G.suchbaum(pos, 1e9);
  let treffer = 0;
  for (let i = 0; i < 200; i++) {
    const o = [3 + 30 * Math.cos(i), 4 + 30 * Math.sin(i), (i % 13) - 1];
    const r = G.einheit(G.minus([3 + (i % 7) - 3, 4, 5], o));
    const a = G.strahlTreffer(baum, o, r);
    const b = G.strahlTreffer(alles, o, r);
    assert.equal(a?.abstand, b?.abstand);
    if (a) treffer++;
  }
  assert.ok(treffer > 100);
  // ausgeblendete Treffer werden übersprungen
  const oben = G.strahlTreffer(G.suchbaum(quader), [5, 5, 20], [0, 0, -1], (p) => p[2] < 4);
  nah(oben.punkt[2], 0);
});

test('Bericht im Format des Mesh-Messwerkzeugs', () => {
  const punkte = [
    { id: 1, p: [0, 0, 5], n: [0, 0, 1], objekt: 'Modell', notiz: 'hier Loch Ø 3 mm' },
    { id: 2, p: [20, 10, 5], n: [0, 0, 1], objekt: 'Modell', notiz: '' },
  ];
  const text = bericht({ name: 'quader.stl', objekte: ['Modell'], box: { min: [0, 0, 0], max: [20, 10, 5] }, punkte, messungen: [{ id: 1, art: 'abstand', punkte: [1, 2], daten: {} }], schnitt: null });
  assert.equal(text, [
    'Modell: quader.stl',
    'Einheit mm, Koordinaten wie in der Datei, Z = oben.',
    'Bounding Box: X 0.00…20.00, Y 0.00…10.00, Z 0.00…5.00 (Größe 20.00 × 10.00 × 5.00)',
    '',
    'Punkte:',
    'P1 (0.00, 0.00, 5.00), Flächennormale (0.000, 0.000, 1.000) – hier Loch Ø 3 mm',
    'P2 (20.00, 10.00, 5.00), Flächennormale (0.000, 0.000, 1.000)',
    '',
    'Messungen:',
    'M1 Abstand P1–P2: 22.36 mm (dX 20.00, dY 10.00, dZ 0.00)',
  ].join('\n'));
});
