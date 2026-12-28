import { DateiFehler, MAX_DATEI } from './fehler.js';
import { leseStl } from './stl.js';
import { lese3mf } from './dreimf.js';

/** Erkennt das Format am Inhalt, nicht am Dateinamen. */
export function lese(bytes) {
  if (bytes.length === 0) throw new DateiFehler('Die Datei ist leer.');
  if (bytes.length > MAX_DATEI) throw new DateiFehler('Die Datei ist größer als 200 MB und für die App zu groß.');
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  return zip ? lese3mf(bytes) : leseStl(bytes);
}
