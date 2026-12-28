// Wavefront OBJ: nur Ecken und Flächen. Ohne Einheit: die Zahlen gelten als mm.
import { DateiFehler, pruefeDreiecke } from './fehler.js';

export function leseObj(bytes) {
  const ecken = [];
  const werte = [];
  for (const zeile of new TextDecoder().decode(bytes).split('\n')) {
    const teile = zeile.trim().split(/\s+/);
    if (teile[0] === 'v') ecken.push([Number(teile[1]), Number(teile[2]), Number(teile[3])]);
    else if (teile[0] === 'f') {
      const ids = teile.slice(1).map((s) => { const i = parseInt(s, 10); return i < 0 ? ecken.length + i : i - 1; });
      for (let k = 1; k < ids.length - 1; k++) {
        for (const i of [ids[0], ids[k], ids[k + 1]]) {
          const e = ecken[i];
          if (!e || !e.every(Number.isFinite)) throw new DateiFehler('Die OBJ-Datei ist beschädigt.');
          werte.push(...e);
        }
        pruefeDreiecke(werte.length / 9);
      }
    }
  }
  if (!werte.length) throw new DateiFehler('Keine Flächen in der OBJ-Datei gefunden.');
  return { format: 'OBJ', objekte: [{ name: 'Modell', positionen: new Float64Array(werte), farben: null }], hinweise: [] };
}
