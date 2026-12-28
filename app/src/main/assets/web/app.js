import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { LineSegments2 } from './vendor/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/lines/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import * as G from './messen/geometrie.js';
import { bericht, messText, konturText, f2, fv, fn } from './messen/bericht.js';

const $ = (id) => document.getElementById(id);
const android = window.Android;
const ACC = 0xff5a1f;
const ANZAHL = { punkt: 1, abstand: 2, winkel: 3, kreis: 3 };
const HINWEIS = {
  punkt: 'Punkt setzen', abstand: 'Abstand', winkel: 'Winkel (2. Punkt ist der Scheitel)',
  kreis: 'Kreis: 3 Punkte auf dem Rand', flaeche: 'Ebene Fläche antippen', drehen: 'Nur drehen',
};

// ---------- Szene ----------
const buehne = $('buehne');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x15181c);
renderer.localClippingEnabled = true;
buehne.prepend(renderer.domElement);

const szene = new THREE.Scene();
const kamera = new THREE.PerspectiveCamera(35, 1, 0.1, 10000);
kamera.up.set(0, 0, 1); // Z zeigt nach oben
const licht = new THREE.DirectionalLight(0xffffff, 1.8);
licht.position.set(1, 1.5, 2);
kamera.add(licht);
szene.add(kamera, new THREE.HemisphereLight(0xffffff, 0x556070, 1.2));

const hilfen = new THREE.Group();   // Raster, Achsen, Bounding Box
const auflage = new THREE.Group();  // Messlinien und Flächen
const schnittbild = new THREE.Group();
szene.add(hilfen, auflage, schnittbild);
const clip = new THREE.Plane();
const liniengroesse = new THREE.Vector2(1, 1);

// ---------- Zustand ----------
let objekte = [];                // { name, positionen, farben, min, max, netz, baum, analyse }
let mitte = [0, 0, 0];           // nur für die Anzeige abgezogen
let punkte = [], messungen = [], offen = [], verlauf = [];
let naechstePunktNr = 1, naechsteMessNr = 1;
let werkzeug = 'punkt';
let dateiName = '';
let schnitt = null;              // { achse, wert, seite, zweiD, strecken, konturen, texte }
let beschriftungen = [];         // { p, el }
let steuerung = neueSteuerung();

const lokal = (p) => new THREE.Vector3(p[0] - mitte[0], p[1] - mitte[1], p[2] - mitte[2]);
const sichtbare = () => objekte.filter((o) => o.sichtbar);

function neueSteuerung() {
  const s = new OrbitControls(kamera, renderer.domElement);
  s.zoomToCursor = true;
  if (schnitt?.zweiD) {
    s.enableRotate = false;
    s.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    s.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  }
  s.addEventListener('change', zeichne);
  return s;
}

let geplant = false;
function zeichne() {
  if (geplant) return;
  geplant = true;
  requestAnimationFrame(() => {
    geplant = false;
    // Sichtbereich an die Zoomtiefe anpassen, damit man beliebig nah heran kann
    const d = kamera.position.distanceTo(steuerung.target) || 1;
    kamera.near = d / 500;
    kamera.far = d * 50 + 5000;
    kamera.updateProjectionMatrix();
    renderer.render(szene, kamera);
    for (const { p, el } of beschriftungen) {
      const s = aufSchirm(p);
      el.hidden = !s.sichtbar;
      el.style.left = `${s.x}px`;
      el.style.top = `${s.y}px`;
    }
  });
}

new ResizeObserver(() => {
  const { clientWidth: b, clientHeight: h } = buehne;
  if (!b || !h) return;
  renderer.setSize(b, h, false);
  // Abstand mit dem Seitenverhältnis anpassen: Das Modell behält seinen Platz im Bild,
  // Drehung und Zoom bleiben (Menüs ein/aus, Handy drehen)
  const faktor = einpassen(b / h) / einpassen(kamera.aspect);
  kamera.position.sub(steuerung.target).multiplyScalar(faktor).add(steuerung.target);
  kamera.aspect = b / h;
  kamera.updateProjectionMatrix();
  liniengroesse.set(b, h);
  for (const k of schnittbild.children) if (k.material.isLineMaterial) k.material.resolution.copy(liniengroesse);
  zeichne();
}).observe(buehne);

/** Kameraabstand je Kugelradius, damit die Kugel ganz ins Bild passt. */
function einpassen(seitenverhaeltnis) {
  const halb = THREE.MathUtils.degToRad(kamera.fov / 2);
  return 1 / Math.sin(Math.min(halb, Math.atan(Math.tan(halb) * seitenverhaeltnis)));
}

function grenzen(liste = sichtbare()) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const o of liste.length ? liste : objekte) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], o.min[k]);
      max[k] = Math.max(max[k], o.max[k]);
    }
  }
  return { min, max, groesse: max.map((w, k) => w - min[k]), mitte: max.map((w, k) => (w + min[k]) / 2) };
}

const RICHTUNGEN = {
  start: [1, -1.3, 0.9], oben: [0, -0.0001, 1], unten: [0, -0.0001, -1], vorne: [0, -1, 0],
  hinten: [0, 1, 0], rechts: [1, 0, 0], links: [-1, 0, 0],
};

function setzeKamera(ziel, richtung, oben = [0, 0, 1]) {
  const { groesse } = grenzen();
  const radius = Math.max(Math.hypot(...groesse) / 2, 0.01);
  const abstand = radius * einpassen(kamera.aspect) * 1.05;
  steuerung.dispose(); // neue Steuerung: kein Nachlauf, neue Hochachse
  kamera.up.set(...oben);
  kamera.position.copy(ziel).addScaledVector(new THREE.Vector3(...richtung).normalize(), abstand);
  steuerung = neueSteuerung();
  steuerung.target.copy(ziel);
  steuerung.update();
  zeichne();
}

function ansicht(welche) {
  if (!objekte.length) return;
  if (schnitt?.zweiD) {
    $('schnitt2d').checked = false;
    aktualisiereSchnitt();
  }
  setzeKamera(lokal(grenzen().mitte), RICHTUNGEN[welche]);
}

// ---------- Modell ----------
function entsorge(gruppe) {
  for (const k of [...gruppe.children]) {
    gruppe.remove(k);
    k.geometry?.dispose();
    k.material?.dispose();
  }
}

function leere() {
  for (const o of objekte) {
    szene.remove(o.netz);
    o.netz.geometry.dispose();
    o.netz.material.dispose();
  }
  objekte = [];
  farbwahl = null;
  schnitt = null;
  $('schnittAn').checked = $('schnitt2d').checked = false;
  loescheMessungen();
  entsorge(hilfen);
  entsorge(schnittbild);
  for (const id of ['objekte', 'info', 'konturen', 'hinweise']) $(id).textContent = '';
  for (const id of ['masse', 'werkzeughinweis', 'cursor', 'ziel']) $(id).hidden = true;
  zeigeAlles();
}

function zeigeModell(modell) {
  leere();
  objekte = modell.objekte.map((o) => ({ ...o, ...G.grenzen(o.positionen), sichtbar: true }));
  mitte = grenzen().mitte;
  for (const o of objekte) {
    const geometrie = new THREE.BufferGeometry();
    const ecken = new Float32Array(o.positionen.length);
    for (let i = 0; i < ecken.length; i++) ecken[i] = o.positionen[i] - mitte[i % 3];
    geometrie.setAttribute('position', new THREE.BufferAttribute(ecken, 3));
    if (o.farben) {
      const linear = new Float32Array(o.positionen.length);
      const c = new THREE.Color();
      for (let t = 0; t < o.farben.length; t += 3) {
        c.setRGB(o.farben[t] / 255, o.farben[t + 1] / 255, o.farben[t + 2] / 255, THREE.SRGBColorSpace);
        for (let e = 0; e < 3; e++) linear.set([c.r, c.g, c.b], t * 3 + e * 3);
      }
      geometrie.setAttribute('color', new THREE.BufferAttribute(linear, 3));
    }
    o.netz = new THREE.Mesh(geometrie, new THREE.MeshStandardMaterial({
      color: o.farben ? 0xffffff : 0xb0bac6, vertexColors: !!o.farben,
      flatShading: true, side: THREE.DoubleSide, roughness: 0.75, metalness: 0.05,
      wireframe: $('gitter').checked,
    }));
    szene.add(o.netz);
  }
  $('hinweise').textContent = modell.hinweise.join('\n');
  $('meldung').hidden = true;
  zeigeObjekte();
  nachSichtwechsel();
  ansicht('start');
}

// Ersatzfarben für schlecht sichtbare Teile; Orange fehlt, weil es die Messungen markiert
const FARBEN = [['Hellgrau', '#b0bac6'], ['Weiß', '#ffffff'], ['Gelb', '#ffd54f'], ['Grün', '#66bb6a'],
  ['Blau', '#4fc3f7'], ['Pink', '#f06292']];
let farbwahl = null; // Objekt mit offener Farbauswahl, oder 'alle'

const dateifarbe = (o) => (o.farben ? `rgb(${o.farben.slice(0, 3).join(',')})` : '#b0bac6');

function faerbe(o, farbe) {
  o.ersatz = farbe;
  const m = o.netz.material;
  m.vertexColors = !farbe && !!o.farben;
  m.color.set(farbe ?? (o.farben ? 0xffffff : 0xb0bac6));
  m.needsUpdate = true;
}

function knopfFarbe(name, farbe, onclick) {
  const k = Object.assign(document.createElement('button'), { className: 'farbe', title: name, ariaLabel: name });
  k.style.background = farbe;
  k.onclick = onclick;
  return k;
}

function farbzeile(ziele) {
  const waehle = (farbe) => {
    for (const o of ziele) faerbe(o, farbe);
    farbwahl = null;
    zeigeObjekte();
    zeichne();
  };
  const zeile = Object.assign(document.createElement('div'), { className: 'zeile palette' });
  const original = Object.assign(document.createElement('button'), { textContent: 'Original' });
  original.onclick = () => waehle(null);
  zeile.append(original, ...FARBEN.map(([name, f]) => knopfFarbe(name, f, () => waehle(f))));
  return zeile;
}

function zeigeObjekte() {
  const klappe = (ziel) => () => {
    farbwahl = farbwahl === ziel ? null : ziel;
    zeigeObjekte();
  };
  const zeilen = objekte.flatMap((o) => {
    const zeile = Object.assign(document.createElement('div'), { className: 'objekt' });
    const label = document.createElement('label');
    const haken = Object.assign(document.createElement('input'), { type: 'checkbox', checked: o.sichtbar });
    haken.onchange = () => {
      o.sichtbar = haken.checked;
      nachSichtwechsel();
      ansicht('start');
    };
    label.append(haken, o.name);
    zeile.append(knopfFarbe(`Farbe von ${o.name} ändern`, o.ersatz ?? dateifarbe(o), klappe(o)), label);
    return farbwahl === o ? [zeile, farbzeile([o])] : [zeile];
  });
  if (objekte.length > 1) {
    const alle = Object.assign(document.createElement('button'), { textContent: 'Alle einfärben' });
    alle.onclick = klappe('alle');
    zeilen.push(alle, ...(farbwahl === 'alle' ? [farbzeile(objekte)] : []));
  }
  $('objekte').replaceChildren(...zeilen);
}

function nachSichtwechsel() {
  for (const o of objekte) o.netz.visible = o.sichtbar && !schnitt?.zweiD;
  baueHilfen();
  aktualisiereSchnitt();
  const [x, y, z] = grenzen().groesse;
  $('masse').textContent = `X ${f2(x)} · Y ${f2(y)} · Z ${f2(z)} mm`;
  $('masse').hidden = false;
  zeigeInfo();
  zeigeAlles();
}

function baueHilfen() {
  entsorge(hilfen);
  const { min, max, groesse } = grenzen();
  const spanne = Math.max(groesse[0], groesse[1], 20);
  const schritt = spanne > 300 ? 50 : spanne < 30 ? 5 : 10;
  // Raster unter dem Modell (nicht vom Ursprung aus: 3MF-Teile liegen oft weit davon entfernt)
  const felder = Math.ceil(spanne / schritt / 2) * 2 + 4;
  const raster = new THREE.GridHelper(felder * schritt, felder, 0x3a424c, 0x2c333b);
  raster.rotation.x = Math.PI / 2;
  raster.position.copy(lokal([0, 1].map((k) => Math.round((min[k] + max[k]) / 2 / schritt) * schritt).concat(0)));
  hilfen.add(raster);
  const achsen = new THREE.AxesHelper(spanne * 0.25);
  achsen.position.copy(lokal([0, 0, 0]));
  hilfen.add(achsen);
  if ($('kasten').checked) hilfen.add(new THREE.Box3Helper(new THREE.Box3(lokal(min), lokal(max)), ACC));
  hilfen.visible = !schnitt?.zweiD;
  zeichne();
}

function zeigeInfo() {
  if (!objekte.length || document.querySelector('[data-seite=modell]').hidden) return;
  const liste = sichtbare().length ? sichtbare() : objekte;
  let dreiecke = 0, flaeche = 0, volumen = 0, offeneKanten = 0;
  for (const o of liste) {
    o.analyse ??= G.analysiere(o.positionen);
    dreiecke += o.analyse.dreiecke;
    flaeche += o.analyse.flaeche;
    volumen += o.analyse.volumen;
    offeneKanten += o.analyse.offen;
  }
  const b = grenzen();
  const zeilen = [
    ...[0, 1, 2].map((k) => ['XYZ'[k], `${f2(b.min[k])} … ${f2(b.max[k])}`]),
    ['Größe', `${b.groesse.map(f2).join(' × ')} mm`], ['Mitte', fv(b.mitte)],
    ['Volumen', `${(volumen / 1000).toFixed(2)} cm³`], ['Oberfläche', `${(flaeche / 100).toFixed(1)} cm²`],
    ['Dreiecke', dreiecke.toLocaleString('de-DE')], ['Geschlossen', offeneKanten ? `nein, ${offeneKanten} offene Kanten` : 'ja'],
  ];
  $('info').replaceChildren(...zeilen.flatMap(([k, v]) => [
    Object.assign(document.createElement('dt'), { textContent: k }),
    Object.assign(document.createElement('dd'), { textContent: v }),
  ]));
}

// ---------- Treffer und Fang ----------
const strahl = new THREE.Raycaster();

function aufSchirm(p) {
  const v = lokal(p).project(kamera);
  return { x: ((v.x + 1) / 2) * buehne.clientWidth, y: ((1 - v.y) / 2) * buehne.clientHeight, sichtbar: v.z < 1 };
}

const behalten = (p) => !schnitt || (schnitt.seite ? p[schnitt.achse] >= schnitt.wert - 1e-6 : p[schnitt.achse] <= schnitt.wert + 1e-6);
const schnittNormale = () => [0, 1, 2].map((k) => (k === schnitt.achse ? (schnitt.seite ? -1 : 1) : 0));
const imBild = (a, x, y) => { const s = aufSchirm(a); return Math.hypot(s.x - x, s.y - y); };

function naechsterAufStrecke(p, a, b) {
  const ab = G.minus(b, a);
  const t = Math.min(1, Math.max(0, G.punktMal(G.minus(p, a), ab) / (G.punktMal(ab, ab) || 1)));
  return G.plus(a, ab, t);
}

/** Punkt unter der Bildschirmstelle: { p, n, objekt, o, t, gefangen } oder null. */
function treffe(clientX, clientY) {
  if (!objekte.length) return null;
  const r = renderer.domElement.getBoundingClientRect();
  const x = clientX - r.left, y = clientY - r.top;
  strahl.setFromCamera(new THREE.Vector2((x / r.width) * 2 - 1, 1 - (y / r.height) * 2), kamera);
  const ursprung = strahl.ray.origin.toArray().map((w, k) => w + mitte[k]);
  const richtung = strahl.ray.direction.toArray();
  const fang = $('fang').value;
  const aufEbene = () => {
    const s = (schnitt.wert - ursprung[schnitt.achse]) / richtung[schnitt.achse];
    return s > 0 ? { p: G.plus(ursprung, richtung, s), s } : null;
  };

  let res = null;
  if (schnitt?.zweiD) {
    const e = aufEbene();
    if (e) res = { p: e.p, n: schnittNormale(), o: sichtbare()[0] ?? objekte[0], t: -1 };
  } else {
    let bester = null;
    for (const o of sichtbare()) {
      o.baum ??= G.suchbaum(o.positionen);
      const treffer = G.strahlTreffer(o.baum, ursprung, richtung, behalten);
      if (treffer && (!bester || treffer.abstand < bester.abstand)) bester = { ...treffer, o };
    }
    if (!bester) return null;
    const dr = G.dreieck(bester.o.positionen, bester.t);
    res = { p: bester.punkt, n: G.normale(dr), o: bester.o, t: bester.t };
    // Blick durch die Schnittöffnung auf eine Innenseite: der Punkt liegt auf der Schnittfläche
    const e = schnitt && G.punktMal(res.n, richtung) > 0 ? aufEbene() : null;
    if (e && e.s < bester.abstand) {
      res = { ...res, p: e.p, n: schnittNormale(), t: -1 };
    } else if (fang !== 'flaeche') {
      const naechste = (liste) => liste.reduce((a, b) => (imBild(a, x, y) <= imBild(b, x, y) ? a : b));
      const ecke = naechste(dr);
      if (fang === 'kante') res = { ...res, p: naechste(dr.map((a, i) => naechsterAufStrecke(bester.punkt, a, dr[(i + 1) % 3]))), gefangen: 'Kante' };
      else if (fang === 'ecke' || imBild(ecke, x, y) <= 20) res = { ...res, p: [...ecke], gefangen: 'Eckpunkt' };
    }
  }
  // Auf Ecken und Kanten der Schnittkontur fangen (in Bildschirmpunkten gemessen)
  if (res && schnitt && fang !== 'flaeche' && werkzeug !== 'flaeche') {
    let weite = 16;
    for (const s of schnitt.strecken) {
      const a = aufSchirm(s.a), b = aufSchirm(s.b);
      const dx = b.x - a.x, dy = b.y - a.y;
      let t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      if (fang !== 'kante') t = t < 0.5 ? 0 : 1;
      const d = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);
      if (d < weite) {
        weite = d;
        res = { p: G.plus(s.a, G.minus(s.b, s.a), t), n: schnittNormale(), o: s.o, t: s.t, gefangen: 'Schnitt' };
      }
    }
  }
  return res && { ...res, objekt: res.o.name };
}

// ---------- Messen ----------
function setze(treffer) {
  if (!treffer || werkzeug === 'drehen') return;
  if (werkzeug === 'flaeche') {
    if (treffer.t < 0) return meldeKurz('Ebene Flächen bitte am Modell antippen, nicht auf der Schnittfläche.');
    const o = treffer.o;
    o.analyse ??= G.analysiere(o.positionen);
    const toleranz = Math.max(1e-4, Math.hypot(...grenzen().groesse) * 2e-5);
    const flaeche = G.ebeneFlaeche(o.positionen, o.analyse, treffer.t, toleranz);
    const m = { id: naechsteMessNr++, art: 'flaeche', punkte: [], daten: { ...flaeche, objekt: o.name }, notiz: '' };
    messungen.push(m);
    verlauf.push({ messung: m.id });
  } else {
    const p = { id: naechstePunktNr++, p: treffer.p, n: treffer.n, objekt: treffer.objekt, notiz: '' };
    punkte.push(p);
    offen.push(p);
    verlauf.push({ punkt: p.id });
    if (offen.length >= ANZAHL[werkzeug]) schliesseMessung();
  }
  zeigeAlles();
}

function schliesseMessung() {
  const ps = offen.map((q) => q.p);
  const ids = offen.map((q) => q.id);
  offen = [];
  let daten = {};
  if (werkzeug === 'punkt') return;
  if (werkzeug === 'winkel') daten = { grad: G.winkel(...ps) };
  if (werkzeug === 'kreis') {
    daten = G.kreisDurch(...ps);
    if (!daten) return meldeKurz('Die drei Punkte liegen auf einer Linie, das ergibt keinen Kreis.');
  }
  messungen.push({ id: naechsteMessNr++, art: werkzeug, punkte: ids, daten, notiz: '' });
}

function loeschePunkt(id) {
  punkte = punkte.filter((p) => p.id !== id);
  offen = offen.filter((p) => p.id !== id);
  messungen = messungen.filter((m) => !m.punkte.includes(id));
  zeigeAlles();
}

function loescheMessungen() {
  punkte = []; messungen = []; offen = []; verlauf = [];
  naechstePunktNr = naechsteMessNr = 1;
}

function zuruecknehmen() {
  while (verlauf.length) {
    const s = verlauf.pop();
    if (s.punkt && punkte.some((p) => p.id === s.punkt)) return loeschePunkt(s.punkt);
    if (s.messung && messungen.some((m) => m.id === s.messung)) {
      messungen = messungen.filter((m) => m.id !== s.messung);
      return zeigeAlles();
    }
  }
}

// ---------- Anzeige der Messungen ----------
function beschrifte(p, text, klasse) {
  const el = Object.assign(document.createElement('div'), { className: klasse, textContent: text });
  $('marken').appendChild(el);
  beschriftungen.push({ p, el });
}

function linie(ps) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ps.map(lokal)), new THREE.LineBasicMaterial({ color: ACC, depthTest: false }));
  l.renderOrder = 9;
  auflage.add(l);
}

function zeigeAuflage() {
  entsorge(auflage);
  beschriftungen = [];
  $('marken').textContent = '';
  for (const p of punkte) beschrifte(p.p, `P${p.id}`, 'marke');
  const ort = (id) => punkte.find((p) => p.id === id).p;
  const zwischen = (a, b) => G.plus(a, G.minus(b, a), 0.5);
  for (const m of messungen) {
    const ps = m.punkte.map(ort), d = m.daten;
    if (m.art === 'abstand') {
      linie(ps);
      beschrifte(zwischen(...ps), `${f2(G.laenge(G.minus(ps[1], ps[0])))} mm`, 'mass');
    } else if (m.art === 'winkel') {
      linie(ps);
      beschrifte(zwischen(ps[1], zwischen(ps[0], ps[2])), `${d.grad.toFixed(1)}°`, 'mass');
    } else if (m.art === 'kreis') {
      const u = G.einheit(G.minus(ps[0], d.mitte)), w = G.kreuz(d.achse, u);
      linie(Array.from({ length: 73 }, (_, i) => {
        const t = (i / 72) * 2 * Math.PI;
        return G.plus(G.plus(d.mitte, u, Math.cos(t) * d.radius), w, Math.sin(t) * d.radius);
      }));
      beschrifte(d.mitte, `Ø ${f2(d.radius * 2)} mm`, 'mass');
    } else {
      const geometrie = new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: d.punkte.length / 3 }, (_, i) => lokal([d.punkte[i * 3], d.punkte[i * 3 + 1], d.punkte[i * 3 + 2]])));
      auflage.add(new THREE.Mesh(geometrie, new THREE.MeshBasicMaterial({
        color: ACC, transparent: true, opacity: 0.45, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      })));
      beschrifte(d.schwerpunkt, `F${m.id} · ${d.flaeche.toFixed(1)} mm²`, 'mass');
    }
  }
  if (schnitt) {
    for (const [p, text] of schnitt.marken) beschrifte(p, text, 'achse');
  }
}

function eintrag(titel, text, notiz, merke, weg) {
  const li = document.createElement('li');
  const kopf = Object.assign(document.createElement('div'), { className: 'kopf' });
  const span = document.createElement('span');
  span.append(Object.assign(document.createElement('b'), { textContent: `${titel} ` }), text);
  const knopf = Object.assign(document.createElement('button'), { className: 'weg', textContent: '×', ariaLabel: `${titel} löschen` });
  knopf.onclick = weg;
  kopf.append(span, knopf);
  const feld = Object.assign(document.createElement('input'), { type: 'text', value: notiz, placeholder: 'Notiz, z. B. „hier Loch Ø 3 mm“' });
  feld.oninput = () => { merke(feld.value); zeigeBericht(); };
  li.append(kopf, feld);
  return li;
}

function zeigeListe() {
  const zeilen = [
    ...messungen.map((m) => eintrag(`M${m.id}`, messText(m, punkte), m.notiz, (v) => (m.notiz = v), () => {
      messungen = messungen.filter((x) => x !== m);
      zeigeAlles();
    })),
    ...punkte.map((p) => eintrag(`P${p.id}`, `${fv(p.p)} · Normale ${fn(p.n)}`, p.notiz, (v) => (p.notiz = v), () => loeschePunkt(p.id))),
  ];
  if (!zeilen.length) {
    zeilen.push(Object.assign(document.createElement('li'), { textContent: 'Noch nichts gemessen. Werkzeug wählen und auf das Modell tippen.' }));
  }
  $('liste').replaceChildren(...zeilen);
  $('loeschenListe').hidden = !punkte.length;
}

function zeigeBericht() {
  $('ausgabe').value = !objekte.length ? '' : bericht({
    name: dateiName,
    objekte: sichtbare().map((o) => o.name),
    box: grenzen(),
    punkte, messungen,
    schnitt: schnitt && { achse: schnitt.achse, wert: schnitt.wert, texte: schnitt.texte },
  });
}

function zeigeHinweis() {
  const h = $('werkzeughinweis');
  const n = ANZAHL[werkzeug];
  h.textContent = n > 1 ? `${HINWEIS[werkzeug]} · Punkt ${offen.length + 1} von ${n}` : HINWEIS[werkzeug];
  h.hidden = !objekte.length;
}

function meldeKurz(text) {
  const h = $('werkzeughinweis');
  h.textContent = text;
  h.hidden = false;
}

function zeigeAlles() {
  zeigeAuflage();
  zeigeListe();
  zeigeBericht();
  zeigeHinweis();
  zeichne();
}

// ---------- Schnitt ----------
function dickeLinien(flach, breite) {
  const geometrie = new LineSegmentsGeometry();
  geometrie.setPositions(flach);
  const material = new LineMaterial({ color: ACC, linewidth: breite, depthTest: false, transparent: true });
  material.resolution.copy(liniengroesse);
  const l = new LineSegments2(geometrie, material);
  l.renderOrder = 8;
  return l;
}

function aktualisiereSchnitt() {
  if (!objekte.length) return;
  const war2d = !!schnitt?.zweiD, alteLage = schnitt && `${schnitt.achse}${schnitt.seite}`;
  entsorge(schnittbild);
  if (!$('schnittAn').checked) $('schnitt2d').checked = false;
  if ($('schnittAn').checked) {
    const achse = Number($('schnittAchse').value);
    const b = grenzen();
    const wert = b.min[achse] + b.groesse[achse] * Number($('schnittRegler').value);
    schnitt = { achse, wert, seite: $('schnittSeite').checked, zweiD: $('schnitt2d').checked, strecken: [], texte: [], marken: [] };
    if (document.activeElement !== $('schnittWert')) $('schnittWert').value = wert.toFixed(2);
  } else {
    schnitt = null;
  }
  const n = schnitt ? schnittNormale().map((w) => -w) : null;
  if (schnitt) clip.set(new THREE.Vector3(...n), -(n[schnitt.achse] * (schnitt.wert - mitte[schnitt.achse])));
  for (const o of objekte) {
    o.netz.material.clippingPlanes = schnitt ? [clip] : null;
    o.netz.material.needsUpdate = true;
    o.netz.visible = o.sichtbar && !schnitt?.zweiD;
  }
  hilfen.visible = !schnitt?.zweiD;

  $('konturen').textContent = '';
  if (!schnitt) {
    $('schnittInfo').textContent = 'Schneidet das Modell und listet die Konturen.';
    if (war2d) setzeKamera(lokal(grenzen().mitte), RICHTUNGEN.start);
    return;
  }
  const { achse, wert } = schnitt;
  for (const o of sichtbare()) for (const s of G.schneide(o.positionen, achse, wert)) schnitt.strecken.push({ ...s, o });
  const liste = G.konturen(schnitt.strecken, achse);
  schnitt.texte = liste.slice(0, 40).map((k, i) => konturText(k, i + 1, achse, wert));
  if (liste.length > 40) schnitt.texte.push(`… ${liste.length - 40} weitere Konturen`);
  $('schnittInfo').textContent = `Schnitt ${'XYZ'[achse]} = ${f2(wert)} mm · ${liste.length} Kontur(en)`;
  $('konturen').replaceChildren(...schnitt.texte.map((t) => Object.assign(document.createElement('li'), { textContent: t })));

  if (schnitt.strecken.length) {
    schnittbild.add(dickeLinien(schnitt.strecken.flatMap((s) => [...lokal(s.a).toArray(), ...lokal(s.b).toArray()]), schnitt.zweiD ? 3.5 : 2.5));
    // Schnittfläche füllen (nur geschlossene Konturen, Löcher ausgespart)
    const [u, v] = G.ebenenAchsen(achse);
    const flach = [];
    for (const k of liste) {
      if (!k.geschlossen || k.loch) continue;
      const loecher = liste.filter((l) => l.loch && l.eltern.includes(k) && l.eltern.length === k.eltern.length + 1);
      const aussen = k.eben.map((p) => new THREE.Vector2(...p));
      const innen = loecher.map((l) => l.eben.map((p) => new THREE.Vector2(...p)));
      const ecken = [aussen, ...innen].flat();
      for (const f of THREE.ShapeUtils.triangulateShape(aussen.slice(), innen.map((i) => i.slice()))) {
        for (const i of f) {
          const p = [0, 0, 0];
          p[achse] = wert; p[u] = ecken[i].x; p[v] = ecken[i].y;
          flach.push(...lokal(p).toArray());
        }
      }
    }
    if (flach.length) {
      const geometrie = new THREE.BufferGeometry();
      geometrie.setAttribute('position', new THREE.Float32BufferAttribute(flach, 3));
      schnittbild.add(new THREE.Mesh(geometrie, new THREE.MeshBasicMaterial({
        color: 0x6f7780, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      })));
    }
  }
  if (schnitt.zweiD) {
    zeichneRaster();
    if (!war2d || alteLage !== `${achse}${schnitt.seite}`) {
      const mittelpunkt = grenzen().mitte;
      mittelpunkt[achse] = wert;
      const richtung = schnittNormale();
      if (achse === 2) richtung[1] = -0.0001;
      setzeKamera(lokal(mittelpunkt), richtung, achse === 2 ? [0, 1, 0] : [0, 0, 1]);
    }
  } else if (war2d) {
    setzeKamera(lokal(grenzen().mitte), RICHTUNGEN.start);
  }
}

/** Raster mit Koordinaten in der Schnittebene (2D-Ansicht). */
function zeichneRaster() {
  const { achse, wert } = schnitt;
  const [u, v] = G.ebenenAchsen(achse);
  const b = grenzen();
  const spanne = Math.max(b.groesse[u], b.groesse[v], 1);
  const schritt = spanne > 300 ? 50 : spanne > 80 ? 20 : spanne > 30 ? 10 : spanne > 8 ? 5 : 1;
  const von = [u, v].map((k) => Math.floor(b.min[k] / schritt) * schritt - schritt);
  const bis = [u, v].map((k) => Math.ceil(b.max[k] / schritt) * schritt + schritt);
  const bei = (x, y) => { const p = [0, 0, 0]; p[achse] = wert; p[u] = x; p[v] = y; return p; };
  const flach = [];
  for (let x = von[0]; x <= bis[0] + 1e-9; x += schritt) flach.push(bei(x, von[1]), bei(x, bis[1]));
  for (let y = von[1]; y <= bis[1] + 1e-9; y += schritt) flach.push(bei(von[0], y), bei(bis[0], y));
  const raster = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(flach.map(lokal)), new THREE.LineBasicMaterial({ color: 0x3a424c }));
  schnittbild.add(raster);
  for (let x = von[0] + schritt; x < bis[0]; x += schritt) schnitt.marken.push([bei(x, von[1]), `${'XYZ'[u]} ${+x.toFixed(3)}`]);
  for (let y = von[1] + schritt; y < bis[1]; y += schritt) schnitt.marken.push([bei(von[0], y), `${'XYZ'[v]} ${+y.toFixed(3)}`]);
}

let schnittGeplant = false;
function schnittNeu() {
  if (schnittGeplant) return;
  schnittGeplant = true;
  requestAnimationFrame(() => {
    schnittGeplant = false;
    aktualisiereSchnitt();
    zeigeAlles();
  });
}

// ---------- Stift, Finger, Maus ----------
let stiftAktiv = false;    // Stift berührt den Bildschirm
let stiftGesehen = false;
let tipp = null;
let zuletzt = null;        // zuletzt gewünschte Vorschaustelle

function vorschau(e) {
  const neu = !zuletzt;
  zuletzt = e && { x: e.clientX, y: e.clientY };
  if (!e) {
    $('ziel').hidden = $('cursor').hidden = true;
    return;
  }
  if (!neu) return; // höchstens eine Suche je Bild
  requestAnimationFrame(() => {
    if (!zuletzt) return;
    const t = werkzeug === 'drehen' ? null : treffe(zuletzt.x, zuletzt.y);
    zuletzt = null;
    $('ziel').hidden = $('cursor').hidden = !t;
    if (!t) return;
    const s = aufSchirm(t.p);
    Object.assign($('ziel').style, { left: `${s.x}px`, top: `${s.y}px` });
    $('ziel').classList.toggle('fang', !!t.gefangen);
    $('cursor').textContent = `${fv(t.p)}${t.gefangen ? ` · ${t.gefangen}` : ''}`;
  });
}

function stiftErkannt() {
  if (stiftGesehen) return;
  stiftGesehen = true;
  $('finger').checked = false; // ab jetzt: Stift misst, Finger dreht
}

// Der Stift wird vor der Kamerasteuerung abgefangen, außer beim Werkzeug „Drehen“.
const stiftMisst = (e) => e.pointerType === 'pen' && werkzeug !== 'drehen';

buehne.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'pen') stiftErkannt();
  if (stiftMisst(e)) {
    e.stopPropagation();
    e.preventDefault();
    stiftAktiv = true;
    try { buehne.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
    vorschau(e);
    return;
  }
  if (stiftAktiv) return e.stopPropagation(); // Handballen ignorieren
  tipp = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId } : null;
}, { capture: true });

buehne.addEventListener('pointermove', (e) => {
  if (stiftMisst(e)) {
    e.stopPropagation();
    vorschau(e); // schwebend oder aufgesetzt: zielen
  } else if (e.pointerType === 'mouse' && !e.buttons) {
    vorschau(e);
  }
}, { capture: true });

buehne.addEventListener('pointerup', (e) => {
  if (stiftMisst(e) && stiftAktiv) {
    e.stopPropagation();
    stiftAktiv = false;
    vorschau(null);
    setze(treffe(e.clientX, e.clientY)); // gesetzt wird dort, wo der Stift abhebt
    return;
  }
  const misst = e.pointerType !== 'touch' || $('finger').checked;
  if (misst && tipp && e.pointerId === tipp.id && e.timeStamp - tipp.t < 500 && Math.hypot(e.clientX - tipp.x, e.clientY - tipp.y) < 8) {
    setze(treffe(e.clientX, e.clientY));
  }
  tipp = null;
}, { capture: true });

buehne.addEventListener('pointercancel', () => { stiftAktiv = false; tipp = null; vorschau(null); }, { capture: true });
buehne.addEventListener('pointerleave', () => { if (!stiftAktiv) vorschau(null); });
buehne.addEventListener('contextmenu', (e) => e.preventDefault()); // Stifttaste öffnet kein Menü

// ---------- Laden ----------
let arbeiter = null;

function fehler(text) {
  arbeiter?.terminate();
  leere();
  const m = $('meldung');
  m.textContent = text;
  m.className = 'fehler';
  m.hidden = false;
}

async function lade(name, hole) {
  arbeiter?.terminate();
  leere();
  dateiName = name;
  $('name').textContent = name;
  const m = $('meldung');
  m.textContent = 'Lädt …';
  m.className = '';
  m.hidden = false;
  const meiner = (arbeiter = new Worker(new URL('./leser/worker.js', import.meta.url), { type: 'module' }));
  try {
    const puffer = await hole();
    if (meiner !== arbeiter) return; // inzwischen wurde eine andere Datei geöffnet
    meiner.onmessage = ({ data }) => {
      meiner.terminate();
      if (data.fehler) return fehler(data.fehler);
      try {
        zeigeModell(data.modell);
      } catch (e) {
        console.error(e);
        fehler('Das Modell konnte nicht angezeigt werden (vermutlich zu groß).');
      }
    };
    meiner.onerror = () => fehler('Die Datei konnte nicht gelesen werden.');
    meiner.postMessage(puffer, [puffer]);
  } catch (e) {
    if (meiner === arbeiter) fehler(e.message || 'Die Datei konnte nicht geöffnet werden.');
  }
}

const holeAdresse = (adresse) => async () => {
  const antwort = await fetch(adresse);
  if (!antwort.ok) throw new Error('Die Datei konnte nicht geöffnet werden.');
  return antwort.arrayBuffer();
};

// Von der App aufgerufen
window.oeffne = ({ name, nummer, speicherbar }) => {
  $('speichern').hidden = !speicherbar; // nur für Dateien, die eine andere App übergeben hat
  lade(name, holeAdresse(`/datei/${nummer}`));
};
window.zeigeFehler = fehler;

// ---------- Bedienelemente ----------
$('speichern').onclick = () => android.speichere();
$('oeffnen').onclick = () => (android ? android.waehleDatei() : $('auswahl').click());
$('auswahl').onchange = (e) => {
  const datei = e.target.files[0];
  if (datei) lade(datei.name, () => datei.arrayBuffer());
  e.target.value = '';
};
$('ansicht').onchange = (e) => { ansicht(e.target.value); e.target.value = ''; };
$('zurueck').onclick = () => ansicht('start');
$('menue').onclick = () => {
  const voll = document.body.classList.toggle('voll');
  $('menue').setAttribute('aria-pressed', voll);
  $('menue').ariaLabel = voll ? 'Menüs einblenden' : 'Menüs ausblenden';
};
$('werkzeuge').addEventListener('click', (e) => {
  const knopf = e.target.closest('[data-werkzeug]');
  if (!knopf) return;
  werkzeug = knopf.dataset.werkzeug;
  for (const p of [...offen]) loeschePunkt(p.id); // angefangene Messung verwerfen
  for (const k of document.querySelectorAll('[data-werkzeug]')) k.setAttribute('aria-pressed', k === knopf);
  zeigeHinweis();
});
$('rueck').onclick = zuruecknehmen;
$('reiter').addEventListener('click', (e) => {
  const knopf = e.target.closest('[data-reiter]');
  if (!knopf) return;
  for (const k of document.querySelectorAll('[data-reiter]')) k.setAttribute('aria-selected', k === knopf);
  for (const s of document.querySelectorAll('[data-seite]')) s.hidden = s.dataset.seite !== knopf.dataset.reiter;
  zeigeInfo();
});
for (const id of ['schnittAn', 'schnittAchse', 'schnittSeite', 'schnittRegler']) $(id).addEventListener('input', schnittNeu);
$('schnitt2d').addEventListener('input', () => { if ($('schnitt2d').checked) $('schnittAn').checked = true; schnittNeu(); });
$('schnittRegler').step = 'any'; // der eingetippte Wert soll exakt gelten
$('schnittWert').addEventListener('change', (e) => {
  if (!objekte.length) return;
  const achse = Number($('schnittAchse').value), b = grenzen();
  $('schnittRegler').value = b.groesse[achse] ? (Number(e.target.value) - b.min[achse]) / b.groesse[achse] : 0.5;
  $('schnittAn').checked = true;
  schnittNeu();
});
$('kasten').onchange = baueHilfen;
$('gitter').onchange = () => { for (const o of objekte) o.netz.material.wireframe = $('gitter').checked; zeichne(); };
$('marker').oninput = () => document.documentElement.style.setProperty('--ms', $('marker').value);
$('loeschen').onclick = $('loeschenListe').onclick = () => { loescheMessungen(); zeigeAlles(); };
$('kopieren').onclick = async () => {
  if (android) android.kopiere($('ausgabe').value);
  else await navigator.clipboard.writeText($('ausgabe').value);
  $('kopieren').textContent = 'Kopiert';
  setTimeout(() => ($('kopieren').textContent = 'Kopieren'), 1500);
};
$('teilen').hidden = !android;
$('teilen').onclick = () => android.teile($('ausgabe').value);

zeigeAlles();
android?.bereit();
