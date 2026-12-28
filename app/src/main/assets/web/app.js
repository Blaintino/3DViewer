import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const $ = (id) => document.getElementById(id);
const android = window.Android;
const FANG_PIXEL = 28;

const buehne = $('buehne');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x15181c);
buehne.prepend(renderer.domElement);

const szene = new THREE.Scene();
const kamera = new THREE.PerspectiveCamera(35, 1, 0.1, 10000);
kamera.up.set(0, 0, 1); // Z zeigt nach oben
const licht = new THREE.DirectionalLight(0xffffff, 1.8);
licht.position.set(1, 1.5, 2);
kamera.add(licht); // Licht wandert mit der Ansicht
szene.add(kamera, new THREE.HemisphereLight(0xffffff, 0x556070, 1.2));

const linie = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff4000, depthTest: false }));
linie.renderOrder = 1;
linie.frustumCulled = false;
szene.add(linie);

let netze = [];                  // je Objekt ein Mesh
let mitte = new THREE.Vector3(); // nur für die Anzeige abgezogen
let punkte = [];                 // gewählte Punkte in Dateikoordinaten (mm)
let dateiName = '';
let steuerung = neueSteuerung();

function neueSteuerung() {
  const s = new OrbitControls(kamera, renderer.domElement);
  s.addEventListener('change', zeichne);
  return s;
}

let geplant = false;
function zeichne() {
  if (geplant) return;
  geplant = true;
  requestAnimationFrame(() => {
    geplant = false;
    renderer.render(szene, kamera);
    setzeMarken();
  });
}

new ResizeObserver(() => {
  const { clientWidth: b, clientHeight: h } = buehne;
  if (!b || !h) return;
  renderer.setSize(b, h, false);
  kamera.aspect = b / h;
  kamera.updateProjectionMatrix();
  zeichne();
}).observe(buehne);

const sichtbare = () => netze.filter((n) => n.visible);

/** Exakte Grenzen aus den Dateikoordinaten (nicht aus den gerundeten Anzeigewerten). */
function grenzen(liste) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const n of liste) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], n.userData.min[k]);
      max[k] = Math.max(max[k], n.userData.max[k]);
    }
  }
  return { min, max, groesse: max.map((w, k) => w - min[k]) };
}

const RICHTUNGEN = { start: [1, -1.3, 0.9], oben: [0, -0.0001, 1], vorne: [0, -1, 0], seite: [1, 0, 0] };

function ansicht(welche) {
  if (!netze.length) return;
  const { min, max } = grenzen(sichtbare());
  const ziel = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2).sub(mitte);
  const radius = Math.max(Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2, 0.01);
  const halb = THREE.MathUtils.degToRad(kamera.fov / 2);
  const abstand = (radius / Math.sin(Math.min(halb, Math.atan(Math.tan(halb) * kamera.aspect)))) * 1.05;
  kamera.near = abstand / 1000;
  kamera.far = abstand * 100;
  kamera.updateProjectionMatrix();
  // Neue Steuerung, damit kein Nachlauf der alten Bewegung übrig bleibt
  steuerung.dispose();
  kamera.position.copy(ziel).addScaledVector(new THREE.Vector3(...RICHTUNGEN[welche]).normalize(), abstand);
  steuerung = neueSteuerung();
  steuerung.target.copy(ziel);
  steuerung.update();
  zeichne();
}

function leere() {
  for (const n of netze) {
    szene.remove(n);
    n.geometry.dispose();
    n.material.dispose();
  }
  netze = [];
  punkte = [];
  zeigeMessung();
  $('masse').textContent = '';
  $('hinweise').textContent = '';
  $('objekt').hidden = true;
}

function baueNetz({ positionen, farben }) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positionen.length; i++) {
    const k = i % 3;
    if (positionen[i] < min[k]) min[k] = positionen[i];
    if (positionen[i] > max[k]) max[k] = positionen[i];
  }
  return { positionen, farben, min, max };
}

function zeigeModell(modell) {
  leere();
  const daten = modell.objekte.map(baueNetz);
  const alle = grenzen(daten.map((d) => ({ userData: d })));
  mitte.set(...alle.min.map((w, k) => (w + alle.max[k]) / 2));
  const m = mitte.toArray();

  netze = daten.map((d) => {
    const geometrie = new THREE.BufferGeometry();
    const lokal = new Float32Array(d.positionen.length);
    for (let i = 0; i < lokal.length; i++) lokal[i] = d.positionen[i] - m[i % 3];
    geometrie.setAttribute('position', new THREE.BufferAttribute(lokal, 3));
    if (d.farben) {
      const linear = new Float32Array(d.positionen.length);
      const c = new THREE.Color();
      for (let t = 0; t < d.farben.length; t += 3) {
        c.setRGB(d.farben[t] / 255, d.farben[t + 1] / 255, d.farben[t + 2] / 255, THREE.SRGBColorSpace);
        for (let e = 0; e < 3; e++) linear.set([c.r, c.g, c.b], t * 3 + e * 3);
      }
      geometrie.setAttribute('color', new THREE.BufferAttribute(linear, 3));
    }
    const material = new THREE.MeshStandardMaterial({
      color: d.farben ? 0xffffff : 0xb0bac6, vertexColors: !!d.farben,
      flatShading: true, side: THREE.DoubleSide, roughness: 0.75, metalness: 0.05,
    });
    const netz = new THREE.Mesh(geometrie, material);
    netz.userData = d;
    szene.add(netz);
    return netz;
  });

  const wahl = $('objekt');
  wahl.replaceChildren(new Option('Alle Objekte', ''), ...modell.objekte.map((o, i) => new Option(`${i + 1}: ${o.name}`, i)));
  wahl.hidden = modell.objekte.length < 2;
  $('hinweise').textContent = modell.hinweise.join('\n');
  $('meldung').hidden = true;
  zeigeMasse();
  zeigeMessung();
  ansicht('start');
}

const zahl = (w) => (Math.abs(w) < 0.0005 ? 0 : w).toFixed(3);

function zeigeMasse() {
  const [x, y, z] = grenzen(sichtbare()).groesse;
  $('masse').textContent = `X ${zahl(x)} · Y ${zahl(y)} · Z ${zahl(z)} mm`;
}

// ---------- Messen ----------

const strahl = new THREE.Raycaster();

function aufSchirm(p) {
  const v = new THREE.Vector3(...p).sub(mitte).project(kamera);
  return { x: (v.x + 1) / 2 * buehne.clientWidth, y: (1 - v.y) / 2 * buehne.clientHeight, sichtbar: v.z < 1 };
}

function waehle(clientX, clientY) {
  const r = renderer.domElement.getBoundingClientRect();
  const x = clientX - r.left, y = clientY - r.top;
  strahl.setFromCamera(new THREE.Vector2((x / r.width) * 2 - 1, 1 - (y / r.height) * 2), kamera);
  const treffer = strahl.intersectObjects(sichtbare(), false)[0];
  if (!treffer) return;

  // Fang: der nächste Eckpunkt des getroffenen Dreiecks, falls nah genug am Finger
  const { positionen } = treffer.object.userData;
  let bester = null, weite = FANG_PIXEL;
  for (const i of [treffer.face.a, treffer.face.b, treffer.face.c]) {
    const p = [positionen[i * 3], positionen[i * 3 + 1], positionen[i * 3 + 2]];
    const s = aufSchirm(p);
    const d = Math.hypot(s.x - x, s.y - y);
    if (d <= weite) { weite = d; bester = p; }
  }
  const punkt = bester
    ? { p: bester, art: 'Eckpunkt' }
    : { p: treffer.point.clone().add(mitte).toArray(), art: 'Fläche' };
  punkte = punkte.length >= 2 ? [punkt] : [...punkte, punkt];
  zeigeMessung();
}

function messText() {
  const zeilen = punkte.map((q, i) => `P${i + 1} (${q.p.map(zahl).join(', ')}) – ${q.art}`);
  if (punkte.length === 2) {
    const d = punkte[1].p.map((w, k) => w - punkte[0].p[k]);
    zeilen.push(`Abstand P1–P2: ${zahl(Math.hypot(...d))} mm (ΔX ${zahl(d[0])}, ΔY ${zahl(d[1])}, ΔZ ${zahl(d[2])})`);
  }
  return zeilen.join('\n');
}

function zeigeMessung() {
  $('messung').textContent = punkte.length
    ? messText()
    : netze.length ? 'Zum Messen auf das Modell tippen.' : '';
  $('aktionen').hidden = !punkte.length;
  linie.geometry.dispose();
  linie.geometry = new THREE.BufferGeometry().setFromPoints(
    punkte.length === 2 ? punkte.map((q) => new THREE.Vector3(...q.p).sub(mitte)) : []);
  zeichne();
}

function setzeMarken() {
  document.querySelectorAll('.punkt').forEach((marke, i) => {
    const s = punkte[i] && aufSchirm(punkte[i].p);
    marke.hidden = !s?.sichtbar;
    if (s) { marke.style.left = `${s.x}px`; marke.style.top = `${s.y}px`; }
  });
}

// Antippen von Drehen/Zoomen unterscheiden
let tipp = null;
renderer.domElement.addEventListener('pointerdown', (e) => {
  tipp = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId } : null;
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (tipp && e.pointerId === tipp.id && e.timeStamp - tipp.t < 500 && Math.hypot(e.clientX - tipp.x, e.clientY - tipp.y) < 8) {
    waehle(e.clientX, e.clientY);
  }
  tipp = null;
});

// ---------- Laden ----------

let arbeiter = null;

function fehler(text) {
  arbeiter?.terminate();
  leere();
  const m = $('meldung');
  m.textContent = text;
  m.className = 'fehler';
  m.hidden = false;
  zeichne();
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
  const meiner = arbeiter = new Worker(new URL('./leser/worker.js', import.meta.url), { type: 'module' });
  try {
    const puffer = await hole();
    if (meiner !== arbeiter) return; // inzwischen wurde eine andere Datei geöffnet
    meiner.onmessage = ({ data }) => {
      meiner.terminate();
      if (data.fehler) return fehler(data.fehler);
      try {
        zeigeModell(data.modell);
      } catch {
        fehler('Das Modell ist zu groß, um es anzuzeigen.');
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
window.oeffne = ({ name, nummer }) => lade(name, holeAdresse(`/datei/${nummer}`));
window.zeigeFehler = fehler;

$('oeffnen').onclick = () => (android ? android.waehleDatei() : $('auswahl').click());
$('auswahl').onchange = (e) => {
  const datei = e.target.files[0];
  if (datei) lade(datei.name, () => datei.arrayBuffer());
  e.target.value = '';
};
for (const knopf of document.querySelectorAll('[data-ansicht]')) knopf.onclick = () => ansicht(knopf.dataset.ansicht);
$('objekt').onchange = (e) => {
  netze.forEach((n, i) => (n.visible = e.target.value === '' || Number(e.target.value) === i));
  punkte = [];
  zeigeMessung();
  zeigeMasse();
  ansicht('start');
};
$('kopieren').onclick = async () => {
  const text = `${dateiName}\n${messText()}`;
  if (android) android.kopiere(text);
  else await navigator.clipboard.writeText(text);
};
$('loeschen').onclick = () => { punkte = []; zeigeMessung(); };

android?.bereit();
