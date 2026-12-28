// Rechnungen auf den Dreiecken (je 9 Zahlen, Dateikoordinaten in mm). Ohne three.js.

export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const plus = (a, b, f = 1) => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f];
export const punktMal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const laenge = (a) => Math.hypot(...a);
export const einheit = (a) => { const l = laenge(a); return l ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };

const ecke = (pos, i) => [pos[i], pos[i + 1], pos[i + 2]];
export const dreieck = (pos, t) => [ecke(pos, t * 9), ecke(pos, t * 9 + 3), ecke(pos, t * 9 + 6)];
export const normale = ([a, b, c]) => einheit(kreuz(minus(b, a), minus(c, a)));

export function grenzen(positionen) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positionen.length; i++) {
    const k = i % 3;
    if (positionen[i] < min[k]) min[k] = positionen[i];
    if (positionen[i] > max[k]) max[k] = positionen[i];
  }
  return { min, max };
}

/** Fläche, Volumen, Nachbarschaft über verschweißte Ecken, offene Kanten. */
export function analysiere(pos) {
  const n = pos.length / 9;
  const nummern = new Map();
  const ids = new Int32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const k = `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
    let id = nummern.get(k);
    if (id === undefined) nummern.set(k, (id = nummern.size));
    ids[i] = id;
  }
  const anzahl = nummern.size;
  const kante = (t, e) => {
    const u = ids[t * 3 + e], w = ids[t * 3 + ((e + 1) % 3)];
    return u < w ? u * anzahl + w : w * anzahl + u;
  };
  const kanten = new Map();
  let flaeche = 0, volumen = 0;
  for (let t = 0; t < n; t++) {
    const [a, b, c] = dreieck(pos, t);
    flaeche += laenge(kreuz(minus(b, a), minus(c, a))) / 2;
    volumen += punktMal(a, kreuz(b, c)) / 6;
    for (let e = 0; e < 3; e++) {
      const k = kante(t, e);
      const liste = kanten.get(k);
      if (liste) liste.push(t); else kanten.set(k, [t]);
    }
  }
  let offen = 0;
  for (const liste of kanten.values()) if (liste.length === 1) offen++;
  return { dreiecke: n, flaeche, volumen: Math.abs(volumen), offen, kanten, kante };
}

/** Zusammenhängende ebene Fläche rund um das Dreieck t0. */
export function ebeneFlaeche(pos, an, t0, toleranz) {
  const n = normale(dreieck(pos, t0));
  const d = punktMal(n, dreieck(pos, t0)[0]);
  const gesehen = new Set([t0]);
  const offen = [t0];
  while (offen.length) {
    const t = offen.pop();
    for (let e = 0; e < 3; e++) {
      for (const nachbar of an.kanten.get(an.kante(t, e))) {
        if (gesehen.has(nachbar)) continue;
        const dr = dreieck(pos, nachbar);
        const nn = normale(dr);
        if (punktMal(nn, n) > 0.9995 && Math.abs(punktMal(nn, dr[0]) - d) < toleranz) {
          gesehen.add(nachbar);
          offen.push(nachbar);
        }
      }
    }
  }
  const punkte = new Float64Array(gesehen.size * 9);
  let flaeche = 0, i = 0;
  let schwerpunkt = [0, 0, 0];
  for (const t of gesehen) {
    const [a, b, c] = dreieck(pos, t);
    const f = laenge(kreuz(minus(b, a), minus(c, a))) / 2;
    flaeche += f;
    schwerpunkt = plus(schwerpunkt, plus(plus(a, b), c), f / 3);
    punkte.set([...a, ...b, ...c], i);
    i += 9;
  }
  return { n, d, flaeche, schwerpunkt: schwerpunkt.map((w) => w / (flaeche || 1)), ...grenzen(punkte), punkte };
}

/** Kreis durch drei Punkte; null, wenn sie auf einer Linie liegen. */
export function kreisDurch(p1, p2, p3) {
  const a = minus(p1, p3), b = minus(p2, p3);
  const axb = kreuz(a, b);
  const nenner = 2 * punktMal(axb, axb);
  if (nenner < 1e-12) return null;
  const z = minus(b.map((w) => w * punktMal(a, a)), a.map((w) => w * punktMal(b, b)));
  const mitte = plus(p3, kreuz(z, axb), 1 / nenner);
  return { mitte, radius: laenge(minus(mitte, p3)), achse: einheit(axb) };
}

export function winkel(p1, scheitel, p2) {
  const a = minus(p1, scheitel), b = minus(p2, scheitel);
  return Math.atan2(laenge(kreuz(a, b)), punktMal(a, b)) * 180 / Math.PI;
}

/** Die beiden Achsen in der Schnittebene: Z → (X, Y), X → (Y, Z), Y → (X, Z). */
export const ebenenAchsen = (achse) => [achse === 0 ? 1 : 0, achse === 2 ? 1 : 2];

export function schneide(pos, achse, wert) {
  const strecken = [];
  for (let t = 0; t < pos.length / 9; t++) {
    const P = dreieck(pos, t);
    const d = P.map((p) => p[achse] - wert);
    const treffer = [];
    for (let k = 0; k < 3; k++) {
      const a = d[k], b = d[(k + 1) % 3];
      if ((a < 0) !== (b < 0)) {
        const s = plus(P[k], minus(P[(k + 1) % 3], P[k]), a / (a - b));
        s[achse] = wert;
        treffer.push(s);
      }
    }
    if (treffer.length === 2) strecken.push({ a: treffer[0], b: treffer[1], t });
  }
  return strecken;
}

const flaecheVon = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

function innen([x, y], poly) {
  let drin = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) drin = !drin;
  }
  return drin;
}

/** Schnittstrecken zu Konturen verketten; Löcher über die Verschachtelung, Kreise erkennen. */
export function konturen(strecken, achse) {
  const [u, v] = ebenenAchsen(achse);
  const schluessel = (p) => `${Math.round(p[u] * 1e4)},${Math.round(p[v] * 1e4)}`;
  const karte = new Map();
  strecken.forEach((s, i) => {
    for (const k of [schluessel(s.a), schluessel(s.b)]) {
      const l = karte.get(k);
      if (l) l.push(i); else karte.set(k, [i]);
    }
  });
  const benutzt = new Uint8Array(strecken.length);
  const liste = [];
  for (let i = 0; i < strecken.length; i++) {
    if (benutzt[i]) continue;
    benutzt[i] = 1;
    const punkte = [strecken[i].a, strecken[i].b];
    const anfang = schluessel(strecken[i].a);
    let ende = schluessel(strecken[i].b);
    let zu = false;
    for (;;) {
      if (ende === anfang) { zu = true; break; }
      const nr = karte.get(ende)?.find((j) => !benutzt[j]);
      if (nr === undefined) break;
      benutzt[nr] = 1;
      const s = strecken[nr];
      const weiter = schluessel(s.a) === ende ? s.b : s.a;
      ende = schluessel(weiter);
      punkte.push(weiter);
    }
    if (zu) punkte.pop();
    const eben = punkte.map((p) => [p[u], p[v]]);
    const min = [Math.min(...eben.map((p) => p[0])), Math.min(...eben.map((p) => p[1]))];
    const max = [Math.max(...eben.map((p) => p[0])), Math.max(...eben.map((p) => p[1]))];
    if (Math.hypot(max[0] - min[0], max[1] - min[1]) <= 1e-6) continue;
    const geschlossen = zu && punkte.length >= 3;
    liste.push({ punkte, eben, min, max, geschlossen, flaeche: geschlossen ? flaecheVon(eben) : 0, eltern: [], loch: false, kreis: null });
  }
  const zu = liste.filter((k) => k.geschlossen);
  for (const k of zu) {
    k.eltern = zu.filter((m) => m !== k && m.flaeche > k.flaeche && innen(k.eben[0], m.eben));
    k.loch = k.eltern.length % 2 === 1;
  }
  for (const k of zu) {
    if (k.punkte.length < 12) continue;
    // Mitte aus der umschließenden Box: unabhängig davon, wie dicht die Ecken liegen
    const c = [(k.min[0] + k.max[0]) / 2, (k.min[1] + k.max[1]) / 2];
    const r = k.eben.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
    const mittel = r.reduce((s, w) => s + w, 0) / r.length;
    if (mittel > 0 && (Math.max(...r) - Math.min(...r)) / mittel < 0.02) k.kreis = { mitte: c, durchmesser: mittel * 2 };
  }
  liste.sort((a, b) => Number(b.geschlossen) - Number(a.geschlossen) || Number(a.loch) - Number(b.loch) || b.flaeche - a.flaeche);
  return liste;
}

/**
 * Suchbaum über die Dreiecke, damit Strahltreffer auch bei großen Modellen
 * flüssig bleiben (nötig für die Vorschau unter dem schwebenden Stift).
 */
export function suchbaum(pos, blatt = 12) {
  const n = pos.length / 9;
  const folge = new Uint32Array(n);
  const mitten = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) {
    folge[t] = t;
    for (let k = 0; k < 3; k++) mitten[t * 3 + k] = (pos[t * 9 + k] + pos[t * 9 + 3 + k] + pos[t * 9 + 6 + k]) / 3;
  }
  function baue(von, bis) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const mmin = [Infinity, Infinity, Infinity], mmax = [-Infinity, -Infinity, -Infinity];
    for (let i = von; i < bis; i++) {
      const t = folge[i];
      for (let j = t * 9, e = j + 9; j < e; j++) {
        const k = j % 3;
        if (pos[j] < min[k]) min[k] = pos[j];
        if (pos[j] > max[k]) max[k] = pos[j];
      }
      for (let k = 0; k < 3; k++) {
        const m = mitten[t * 3 + k];
        if (m < mmin[k]) mmin[k] = m;
        if (m > mmax[k]) mmax[k] = m;
      }
    }
    const knoten = { min, max, von, bis, links: null, rechts: null };
    if (bis - von <= blatt) return knoten;
    let k = 0;
    for (let i = 1; i < 3; i++) if (mmax[i] - mmin[i] > mmax[k] - mmin[k]) k = i;
    const grenze = (mmin[k] + mmax[k]) / 2;
    let mitte = von;
    for (let i = von; i < bis; i++) {
      if (mitten[folge[i] * 3 + k] < grenze) {
        const h = folge[i]; folge[i] = folge[mitte]; folge[mitte] = h; mitte++;
      }
    }
    if (mitte === von || mitte === bis) mitte = (von + bis) >> 1;
    knoten.links = baue(von, mitte);
    knoten.rechts = baue(mitte, bis);
    return knoten;
  }
  return { pos, folge, wurzel: baue(0, n) };
}

function boxAbstand(o, inv, { min, max }) {
  let nah = 0, fern = Infinity;
  for (let k = 0; k < 3; k++) {
    let a = (min[k] - o[k]) * inv[k], b = (max[k] - o[k]) * inv[k];
    if (a > b) [a, b] = [b, a];
    if (a > nah) nah = a;
    if (b < fern) fern = b;
  }
  return nah <= fern * (1 + 1e-9) + 1e-9 ? nah : Infinity;
}

/** Nächster Treffer {t, abstand, punkt}; erlaubt(punkt) blendet z. B. Weggeschnittenes aus. */
export function strahlTreffer({ pos, folge, wurzel }, o, r, erlaubt = () => true) {
  const inv = r.map((w) => 1 / (w || 1e-30));
  let bester = null;
  const stapel = [wurzel];
  while (stapel.length) {
    const knoten = stapel.pop();
    if (boxAbstand(o, inv, knoten) > (bester?.abstand ?? Infinity)) continue;
    if (knoten.links) { stapel.push(knoten.links, knoten.rechts); continue; }
    for (let i = knoten.von; i < knoten.bis; i++) {
      const t = folge[i];
      const [a, b, c] = dreieck(pos, t);
      const e1 = minus(b, a), e2 = minus(c, a);
      const p = kreuz(r, e2);
      const det = punktMal(e1, p);
      if (Math.abs(det) < 1e-12) continue;
      const s = minus(o, a);
      const u = punktMal(s, p) / det;
      if (u < -1e-9 || u > 1 + 1e-9) continue;
      const q = kreuz(s, e1);
      const v = punktMal(r, q) / det;
      if (v < -1e-9 || u + v > 1 + 1e-9) continue;
      const abstand = punktMal(e2, q) / det;
      if (abstand <= 0 || abstand >= (bester?.abstand ?? Infinity)) continue;
      const punkt = plus(o, r, abstand);
      if (erlaubt(punkt)) bester = { t, abstand, punkt };
    }
  }
  return bester;
}
