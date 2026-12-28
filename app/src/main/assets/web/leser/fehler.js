// Fehler mit einer Meldung, die so angezeigt werden kann.
export class DateiFehler extends Error {}

export const MAX_DATEI = 200 * 1024 * 1024;
export const MAX_ENTPACKT = 400 * 1024 * 1024;
export const MAX_DREIECKE = 3_000_000;

export function pruefeDreiecke(anzahl) {
  if (anzahl > MAX_DREIECKE) {
    throw new DateiFehler(`Das Modell hat mehr als ${MAX_DREIECKE.toLocaleString('de-DE')} Dreiecke und ist für die App zu groß.`);
  }
}
