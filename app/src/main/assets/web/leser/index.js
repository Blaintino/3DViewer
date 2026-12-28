import { DateiFehler, MAX_DATEI } from './fehler.js';
import { leseStl } from './stl.js';
import { lese3mf } from './dreimf.js';
import { leseObj } from './obj.js';

/** Erkennt das Format am Inhalt, nicht am Dateinamen. */
export function lese(bytes) {
  if (bytes.length === 0) throw new DateiFehler('Die Datei ist leer.');
  if (bytes.length > MAX_DATEI) throw new DateiFehler('Die Datei ist größer als 200 MB und für die App zu groß.');
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (zip) return lese3mf(bytes);
  return istObj(bytes) ? leseObj(bytes) : leseStl(bytes);
}

/** OBJ ist Text mit Zeilen „v x y z“ und „f …“ (eine ASCII-STL beginnt dagegen mit „solid“). */
function istObj(bytes) {
  const kopf = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  return !/^\s*solid\b/.test(kopf) && !kopf.includes('\0') && /(^|\n)v[ \t]+[-+.\d]/.test(kopf);
}
