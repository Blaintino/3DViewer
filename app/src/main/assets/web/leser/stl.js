// STL binär und ASCII. STL kennt keine Einheit: die Zahlen gelten als mm.
import { DateiFehler, pruefeDreiecke } from './fehler.js';

export function leseStl(bytes) {
  const kopf = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const anzahl = bytes.length >= 84 ? view.getUint32(80, true) : 0;
  const passtBinaer = bytes.length >= 84 && bytes.length === 84 + 50 * anzahl;
  const siehtNachAscii = /^\s*solid\b/.test(kopf) && /facet|endsolid/.test(kopf);

  if (siehtNachAscii && !passtBinaer) return ascii(bytes);
  if (bytes.length < 84 || anzahl === 0) throw new DateiFehler('Keine lesbare STL- oder 3MF-Datei.');
  const soll = 84 + 50 * anzahl;
  if (bytes.length < soll) throw new DateiFehler('Die STL-Datei ist unvollständig oder keine STL-Datei.');
  if (bytes.length - soll > 1024) throw new DateiFehler('Keine lesbare STL- oder 3MF-Datei.');
  pruefeDreiecke(anzahl);

  const positionen = new Float64Array(anzahl * 9);
  for (let i = 0, o = 84, p = 0; i < anzahl; i++, o += 50) {
    for (let k = 0; k < 9; k++, p++) {
      const wert = view.getFloat32(o + 12 + 4 * k, true);
      if (!Number.isFinite(wert)) throw new DateiFehler('Die STL-Datei enthält ungültige Koordinaten.');
      positionen[p] = wert;
    }
  }
  return ergebnis(positionen);
}

function ascii(bytes) {
  const text = new TextDecoder().decode(bytes);
  if (!/endsolid[^\n]*\s*$/.test(text.slice(-300))) throw new DateiFehler('Die ASCII-STL ist unvollständig (kein „endsolid“).');
  const werte = [];
  const muster = /\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  for (let m; (m = muster.exec(text)); ) {
    for (let k = 1; k <= 3; k++) {
      const wert = Number(m[k]);
      if (!Number.isFinite(wert)) throw new DateiFehler('Die STL-Datei enthält ungültige Koordinaten.');
      werte.push(wert);
    }
    pruefeDreiecke(werte.length / 9);
  }
  if (werte.length === 0 || werte.length % 9 !== 0) throw new DateiFehler('Die ASCII-STL ist beschädigt.');
  return ergebnis(new Float64Array(werte));
}

function ergebnis(positionen) {
  return { format: 'STL', objekte: [{ name: 'Modell', positionen, farben: null }], hinweise: [] };
}
