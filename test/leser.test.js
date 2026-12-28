import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lese } from '../app/src/main/assets/web/leser/index.js';
import { DateiFehler } from '../app/src/main/assets/web/leser/fehler.js';
import { BEISPIELE, dreimf, modellXml, netz, stlBinaer, stlAscii } from '../werkzeuge/testdaten.js';

function grenzen(objekt) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  objekt.positionen.forEach((w, i) => { min[i % 3] = Math.min(min[i % 3], w); max[i % 3] = Math.max(max[i % 3], w); });
  return { min, groesse: max.map((w, i) => +(w - min[i]).toFixed(6)) };
}
const item = '<item objectid="1"/>';

test('STL binär und ASCII', () => {
  assert.deepEqual(grenzen(lese(stlBinaer(20, 10, 5)).objekte[0]).groesse, [20, 10, 5]);
  assert.deepEqual(grenzen(lese(stlAscii(30, 20, 10)).objekte[0]).groesse, [30, 20, 10]);
});

test('binäre STL, deren Kopf mit „solid“ beginnt', () => {
  const daten = stlBinaer(1, 2, 3);
  daten.set(new TextEncoder().encode('solid facet'), 0);
  assert.deepEqual(grenzen(lese(daten).objekte[0]).groesse, [1, 2, 3]);
});

test('3MF: Einheit inch wird in mm umgerechnet, auch Verschiebungen', () => {
  const daten = dreimf(modellXml(netz(1, 1, 1, 1), '<item objectid="1" transform="1 0 0 0 1 0 0 0 1 2 0 0"/>', 'inch'));
  const g = grenzen(lese(daten).objekte[0]);
  assert.deepEqual(g.groesse, [25.4, 25.4, 25.4]);
  assert.equal(g.min[0], 50.8);
});

test('3MF: gleiche Objekt-ID in zwei Teildateien bleibt getrennt', () => {
  const teil = (id, datei) => `<object id="${id}" type="model"><components><component p:path="/3D/Objects/${datei}.model" objectid="1"/></components></object>`;
  const daten = dreimf(modellXml(teil(2, 'a') + teil(3, 'b'), '<item objectid="2"/><item objectid="3"/>'), {
    '3D/Objects/a.model': modellXml(netz(1, 10, 10, 10)),
    '3D/Objects/b.model': modellXml(netz(1, 20, 20, 20)),
  });
  assert.deepEqual(lese(daten).objekte.map((o) => grenzen(o).groesse[0]), [10, 20]);
});

test('3MF: verschachtelte Transformationen (erst Teil, dann Bauplatte)', () => {
  const baugruppe = '<object id="2" type="model"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 5 0 0"/></components></object>';
  // 90° um Z
  const daten = dreimf(modellXml(netz(1, 4, 2, 1) + baugruppe, '<item objectid="2" transform="0 1 0 -1 0 0 0 0 1 100 0 0"/>'));
  const g = grenzen(lese(daten).objekte[0]);
  assert.deepEqual(g.groesse, [2, 4, 1]);
  assert.deepEqual(g.min, [98, 5, 0]);
});

test('3MF: Materialfarben je Objekt', () => {
  const modell = lese(BEISPIELE['zwei-objekte-zweifarbig.3mf']());
  assert.deepEqual(modell.objekte.map((o) => [...o.farben.slice(0, 3)]), [[208, 48, 32], [32, 96, 208]]);
  assert.deepEqual(modell.objekte.map((o) => o.name), ['Würfel rot', 'Leiste blau']);
});

test('3MF: Bambu-Filamentfarben je Teil, Hilfskörper ausgeblendet', () => {
  const daten = dreimf(modellXml(
    netz(1, 10, 10, 10) + netz(3, 50, 50, 50) + '<object id="2" type="model"><components><component objectid="1"/><component objectid="3"/></components></object>',
    '<item objectid="2"/>'), {
    'Metadata/model_settings.config': '<config><object id="2"><metadata key="name" value="Hülle &amp; Deckel"/><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"><metadata key="extruder" value="2"/></part><part id="3" subtype="modifier_part"/></object></config>',
    'Metadata/project_settings.config': '{"filament_colour":["#565656","#FF0000"]}',
  });
  const { objekte, hinweise } = lese(daten);
  assert.equal(objekte[0].name, 'Hülle & Deckel');
  assert.deepEqual(grenzen(objekte[0]).groesse, [10, 10, 10]);
  assert.deepEqual([...objekte[0].farben.slice(0, 3)], [255, 0, 0]);
  assert.equal(hinweise.length, 1);
});

test('defekte und fremde Dateien geben eine verständliche Meldung', () => {
  const faelle = {
    leer: new Uint8Array(),
    text: new TextEncoder().encode('Hallo, ich bin keine STL-Datei. '.repeat(10)),
    stlAbgeschnitten: stlBinaer(1, 1, 1).slice(0, 200),
    asciiAbgeschnitten: stlAscii(1, 1, 1).slice(0, 200),
    zipAbgeschnitten: BEISPIELE['defekt-abgeschnitten.3mf'](),
    xmlKaputt: dreimf('<model><resources>'),
    fehlendeEcke: dreimf(modellXml('<object id="1"><mesh><vertices/><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>', item)),
    kreis: dreimf(modellXml('<object id="1"><components><component objectid="1"/></components></object>', item)),
    teildateiFehlt: dreimf(modellXml('<object id="1"><components><component p:path="/3D/x.model" objectid="1"/></components></object>', item)),
    leeresModell: dreimf(modellXml('', '')),
  };
  for (const [name, daten] of Object.entries(faelle)) {
    assert.throws(() => lese(daten), DateiFehler, name);
  }
});

test('OBJ', () => {
  const obj = new TextEncoder().encode('# x\nv 0 0 0\nv 4 0 0\nv 4 3 0\nv 0 3 0\nf 1/1 2/2 3/3 4/4\n');
  assert.deepEqual(grenzen(lese(obj).objekte[0]).groesse, [4, 3, 0]);
});
