// Erzeugt die Testdateien für Tests und Abnahme: node werkzeuge/testdaten.js
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { zipSync, strToU8 } from '../app/src/main/assets/web/vendor/fflate.module.js';

// Quader als 12 Dreiecke
const FLAECHEN = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
const ecken = (x, y, z) => [[0,0,0],[x,0,0],[x,y,0],[0,y,0],[0,0,z],[x,0,z],[x,y,z],[0,y,z]];

export function stlBinaer(x, y, z) {
  const daten = new Uint8Array(84 + 50 * 12);
  const view = new DataView(daten.buffer);
  view.setUint32(80, 12, true);
  const e = ecken(x, y, z);
  FLAECHEN.forEach((f, i) => f.forEach((v, k) => e[v].forEach((w, a) => view.setFloat32(84 + 50 * i + 12 + 12 * k + 4 * a, w, true))));
  return daten;
}

export function stlAscii(x, y, z) {
  const e = ecken(x, y, z);
  const facetten = FLAECHEN.map((f) => `facet normal 0 0 0\n outer loop\n${f.map((v) => `  vertex ${e[v].join(' ')}`).join('\n')}\n endloop\nendfacet`);
  return strToU8(`solid quader\n${facetten.join('\n')}\nendsolid quader\n`);
}

export function netz(id, x, y, z, extra = '') {
  return `<object id="${id}" type="model" ${extra}><mesh><vertices>${ecken(x, y, z).map((v) => `<vertex x="${v[0]}" y="${v[1]}" z="${v[2]}"/>`).join('')}</vertices><triangles>${FLAECHEN.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh></object>`;
}

export function modellXml(ressourcen, items = '', einheit = 'millimeter') {
  return `<?xml version="1.0" encoding="UTF-8"?><model unit="${einheit}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><resources>${ressourcen}</resources><build>${items}</build></model>`;
}

export function dreimf(modell, weitere = {}) {
  const rels = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  const typen = '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
  const dateien = { '[Content_Types].xml': typen, '_rels/.rels': rels, '3D/3dmodel.model': modell, ...weitere };
  return zipSync(Object.fromEntries(Object.entries(dateien).map(([n, t]) => [n, strToU8(t)])));
}

const farben = '<basematerials id="10"><base name="rot" displaycolor="#D03020"/><base name="blau" displaycolor="#2060D0"/></basematerials>';
export const BEISPIELE = {
  'quader-20x10x5-binaer.stl': () => stlBinaer(20, 10, 5),
  'quader-30x20x10-ascii.stl': () => stlAscii(30, 20, 10),
  'zwei-objekte-zweifarbig.3mf': () => dreimf(modellXml(
    farben + netz(1, 20, 20, 20, 'pid="10" pindex="0" name="Würfel rot"') + netz(2, 40, 10, 5, 'pid="10" pindex="1" name="Leiste blau"'),
    '<item objectid="1"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 30 0 0"/>')),
  'defekt-abgeschnitten.3mf': () => dreimf(modellXml(netz(1, 1, 1, 1), '<item objectid="1"/>')).slice(0, 300),
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('testdaten', { recursive: true });
  for (const [name, erzeuge] of Object.entries(BEISPIELE)) writeFileSync(`testdaten/${name}`, erzeuge());
}
