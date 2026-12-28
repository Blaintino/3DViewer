import { lese } from './index.js';
import { DateiFehler } from './fehler.js';

onmessage = ({ data }) => {
  try {
    const modell = lese(new Uint8Array(data));
    const puffer = modell.objekte.flatMap((o) => [o.positionen.buffer, ...(o.farben ? [o.farben.buffer] : [])]);
    postMessage({ modell }, puffer);
  } catch (e) {
    postMessage({ fehler: e instanceof DateiFehler ? e.message : 'Die Datei konnte nicht gelesen werden (beschädigt oder zu groß).' });
  }
};
