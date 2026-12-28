// Kleiner XML-Durchlauf für 3MF: meldet nur öffnende und schließende Tags.
// Läuft ohne DOMParser, also auch im Web Worker und in Node.
import { DateiFehler } from './fehler.js';

const TAG = /<(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
const ATTRIBUT = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITAETEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const defekt = () => new DateiFehler('Die 3MF-Datei enthält beschädigtes XML.');
const lokal = (name) => name.slice(name.indexOf(':') + 1);

function entschaerfe(wert) {
  if (!wert.includes('&')) return wert;
  return wert.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (alles, e) => {
    if (e[0] !== '#') return ENTITAETEN[e] ?? alles;
    const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : alles;
  });
}

function hinter(text, ende, ab) {
  const i = text.indexOf(ende, ab);
  if (i < 0) throw defekt();
  return i + ende.length;
}

/** auf(name, attribute) und zu(name); Namen ohne Präfix, Attributnamen mit Präfix. */
export function durchlaufe(text, auf, zu = () => {}) {
  const offen = [];
  let wurzelGesehen = false;
  for (let i = text.indexOf('<'); i >= 0; i = text.indexOf('<', i)) {
    if (text.startsWith('<!--', i)) { i = hinter(text, '-->', i + 4); continue; }
    if (text.startsWith('<![CDATA[', i)) { i = hinter(text, ']]>', i + 9); continue; }
    if (text.startsWith('<?', i)) { i = hinter(text, '?>', i + 2); continue; }
    TAG.lastIndex = i;
    const m = TAG.exec(text);
    if (!m) throw defekt();
    i = TAG.lastIndex;
    const name = lokal(m[2]);
    if (m[1]) {
      if (offen.pop() !== m[2]) throw defekt();
      zu(name);
      continue;
    }
    const attribute = {};
    ATTRIBUT.lastIndex = 0;
    for (let a; (a = ATTRIBUT.exec(m[3])); ) attribute[a[1]] = entschaerfe(a[2] ?? a[3]);
    wurzelGesehen = true;
    auf(name, attribute);
    if (m[4]) zu(name);
    else offen.push(m[2]);
  }
  if (offen.length || !wurzelGesehen) throw defekt();
}
