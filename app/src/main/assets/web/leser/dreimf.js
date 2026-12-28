// Eigener 3MF-Leser nach der 3MF Core Specification
// (https://github.com/3MFConsortium/spec_core), mit Production Extension
// (Objekte in weiteren .model-Dateien), Materialfarben und den Zusatzdaten
// von Bambu Studio (Teile, Filamentfarben). Alle Werte werden in mm geliefert.
import { unzipSync } from '../vendor/fflate.module.js';
import { DateiFehler, MAX_ENTPACKT, pruefeDreiecke } from './fehler.js';
import { durchlaufe } from './xml.js';

const MM_JE_EINHEIT = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
const EINS = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const OHNE_FARBE = [176, 186, 198];
const MAX_INSTANZEN = 20000;

const kaputt = (was) => new DateiFehler(`Die 3MF-Datei ist beschädigt: ${was}.`);
const ohneSchraegstrich = (pfad) => pfad.replace(/^\/+/, '');

function entpacke(bytes) {
  let summe = 0;
  let zuGross = false;
  let dateien;
  try {
    dateien = unzipSync(bytes, {
      filter: (d) => {
        if (!/\.(model|rels)$|^Metadata\/(model|project)_settings\.config$/i.test(d.name)) return false;
        summe += d.originalSize;
        zuGross ||= summe > MAX_ENTPACKT;
        return !zuGross;
      },
    });
  } catch {
    throw new DateiFehler('Die 3MF-Datei ist beschädigt (ZIP nicht lesbar).');
  }
  if (zuGross) throw new DateiFehler('Die 3MF-Datei ist entpackt zu groß für die App.');
  return dateien;
}

const text = (bytes) => new TextDecoder().decode(bytes);

/** 3MF-Matrix (12 Zahlen, Zeilenvektoren); die Verschiebung wird in mm umgerechnet. */
function matrix(wert, mm) {
  if (wert === undefined) return EINS;
  const m = wert.trim().split(/\s+/).map(Number);
  if (m.length !== 12 || !m.every(Number.isFinite)) throw kaputt('ungültige Transformation');
  for (let i = 9; i < 12; i++) m[i] *= mm;
  return m;
}

/** Erst a, dann b anwenden. */
function verkette(a, b) {
  const r = new Array(12);
  for (let z = 0; z < 4; z++) {
    for (let s = 0; s < 3; s++) {
      r[z * 3 + s] = a[z * 3] * b[s] + a[z * 3 + 1] * b[3 + s] + a[z * 3 + 2] * b[6 + s] + (z === 3 ? b[9 + s] : 0);
    }
  }
  return r;
}

function farbe(wert) {
  const m = /^#([0-9a-f]{6})/i.exec(wert ?? '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

const pfadAttribut = (a) => {
  const schluessel = Object.keys(a).find((k) => k === 'path' || k.endsWith(':path'));
  return schluessel ? ohneSchraegstrich(a[schluessel]) : null;
};

function leseModell(xml, hinweise) {
  const modell = { objekte: new Map(), farbgruppen: new Map(), build: [] };
  let mm = 1;
  let objekt = null;
  let gruppe = null;
  let gesehen = false;

  durchlaufe(xml, (name, a) => {
    switch (name) {
      case 'model': {
        mm = MM_JE_EINHEIT[a.unit ?? 'millimeter'];
        if (!mm) throw kaputt(`unbekannte Einheit „${a.unit}“`);
        gesehen = true;
        // Erforderliche Erweiterungen, die diese App nicht kennt
        for (const praefix of (a.requiredextensions ?? '').split(/\s+/).filter(Boolean)) {
          const raum = a[`xmlns:${praefix}`] ?? '';
          if (!/\/(production|material)\//.test(raum)) {
            throw new DateiFehler(`Diese 3MF-Datei braucht eine Erweiterung, die die App nicht unterstützt (${praefix}).`);
          }
        }
        break;
      }
      case 'basematerials':
      case 'colorgroup':
        gruppe = [];
        modell.farbgruppen.set(a.id, gruppe);
        break;
      case 'base': gruppe?.push(farbe(a.displaycolor) ?? OHNE_FARBE); break;
      case 'color': gruppe?.push(farbe(a.color) ?? OHNE_FARBE); break;
      case 'texture2d': hinweise.add('Texturen werden nicht angezeigt.'); break;
      case 'object':
        objekt = { name: a.name, pid: a.pid, pindex: a.pindex, ecken: [], dreiecke: [], eigenschaften: [], teile: [] };
        modell.objekte.set(a.id, objekt);
        break;
      case 'vertex': {
        const x = Number(a.x) * mm, y = Number(a.y) * mm, z = Number(a.z) * mm;
        if (!Number.isFinite(x + y + z)) throw kaputt('ungültige Koordinaten');
        objekt?.ecken.push(x, y, z);
        break;
      }
      case 'triangle': {
        if (!objekt) break;
        const n = objekt.ecken.length / 3;
        for (const v of [a.v1, a.v2, a.v3]) {
          const i = Number(v);
          if (!(Number.isInteger(i) && i >= 0 && i < n)) throw kaputt('Dreieck verweist auf fehlenden Eckpunkt');
          objekt.dreiecke.push(i);
        }
        if (a.pid !== undefined || a.p1 !== undefined) {
          objekt.eigenschaften[objekt.dreiecke.length / 3 - 1] = [a.pid, a.p1, a.p2, a.p3];
        }
        if (a.paint_color !== undefined || a['slic3rpe:mmu_segmentation'] !== undefined) {
          hinweise.add('Bemalte Flächen (Farbpinsel im Slicer) werden nicht angezeigt.');
        }
        pruefeDreiecke(objekt.dreiecke.length / 3);
        break;
      }
      case 'component':
        objekt?.teile.push({ id: a.objectid, pfad: pfadAttribut(a), m: matrix(a.transform, mm) });
        break;
      case 'item':
        modell.build.push({ id: a.objectid, pfad: pfadAttribut(a), m: matrix(a.transform, mm) });
        break;
    }
  }, (name) => {
    if (name === 'object') objekt = null;
    if (name === 'basematerials' || name === 'colorgroup') gruppe = null;
  });

  if (!gesehen) throw kaputt('kein 3MF-Modell');
  return modell;
}

/** Zusatzdaten von Bambu Studio / OrcaSlicer. */
function leseSlicerDaten(dateien) {
  const objekte = new Map();
  let filamente = [];
  const einstellungen = dateien['Metadata/model_settings.config'];
  if (einstellungen) {
    let objekt = null;
    let teil = null;
    durchlaufe(text(einstellungen), (name, a) => {
      if (name === 'object') {
        objekt = { teile: new Map() };
        objekte.set(a.id, objekt);
      } else if (name === 'part' && objekt) {
        teil = { art: a.subtype ?? 'normal_part' };
        objekt.teile.set(a.id, teil);
      } else if (name === 'metadata' && objekt) {
        const ziel = teil ?? objekt;
        if (a.key === 'name') ziel.name = a.value;
        if (a.key === 'extruder') ziel.extruder = Number(a.value);
      }
    }, (name) => {
      if (name === 'part') teil = null;
      if (name === 'object') objekt = null;
    });
  }
  const projekt = dateien['Metadata/project_settings.config'];
  if (projekt) {
    try {
      const farben = JSON.parse(text(projekt)).filament_colour;
      if (Array.isArray(farben)) filamente = farben.map(farbe);
    } catch { /* ohne Filamentfarben weiter */ }
  }
  return { objekte, filamente };
}

function wurzelPfad(dateien) {
  const rels = dateien['_rels/.rels'];
  let pfad = null;
  if (rels) {
    durchlaufe(text(rels), (name, a) => {
      if (name === 'Relationship' && /\/3dmodel$/.test(a.Type ?? '')) pfad = ohneSchraegstrich(a.Target ?? '');
    });
  }
  pfad ??= '3D/3dmodel.model';
  if (!dateien[pfad]) throw new DateiFehler('Keine 3MF-Datei: Das 3D-Modell im Archiv fehlt.');
  return pfad;
}

export function lese3mf(bytes) {
  const dateien = entpacke(bytes);
  const hinweise = new Set();
  const modelle = new Map();
  const modell = (pfad) => {
    if (!modelle.has(pfad)) {
      if (!dateien[pfad]) throw kaputt(`Teildatei „${pfad}“ fehlt`);
      modelle.set(pfad, leseModell(text(dateien[pfad]), hinweise));
    }
    return modelle.get(pfad);
  };
  const wurzel = wurzelPfad(dateien);
  const slicer = leseSlicerDaten(dateien);
  let gesamt = 0;
  let instanzen = 0;

  // Sammelt alle Netze eines Bauteils samt Lage. IDs gelten je Teildatei.
  function sammle(pfad, id, m, kontext, stapel, liste) {
    const schluessel = `${pfad}#${id}`;
    const objekt = modell(pfad).objekte.get(id);
    if (!objekt) throw kaputt(`Objekt ${id} fehlt`);
    if (stapel.has(schluessel) || stapel.size > 32 || ++instanzen > MAX_INSTANZEN) throw kaputt('Baugruppe verweist im Kreis oder ist zu tief');
    if (objekt.dreiecke.length) {
      gesamt += objekt.dreiecke.length / 3;
      pruefeDreiecke(gesamt);
      liste.push({ objekt, m, farbgruppen: modell(pfad).farbgruppen, filament: kontext.filament });
    }
    stapel.add(schluessel);
    for (const teil of objekt.teile) {
      // Bambu: nur normale Teile gehören zum Modell (keine Stützblocker, Modifikatoren, Negativteile)
      const info = kontext.teile?.get(teil.id);
      if (info && info.art !== 'normal_part') {
        hinweise.add('Hilfskörper des Slicers (Modifikatoren, Stützen, Negativteile) sind ausgeblendet; Negativteile werden nicht abgezogen.');
        continue;
      }
      sammle(teil.pfad ?? pfad, teil.id, verkette(teil.m, m), { filament: info?.extruder ?? kontext.filament }, stapel, liste);
    }
    stapel.delete(schluessel);
  }

  const objekte = [];
  modell(wurzel).build.forEach((item, nr) => {
    const info = slicer.objekte.get(item.id);
    const netze = [];
    sammle(item.pfad ?? wurzel, item.id, item.m, { teile: info?.teile, filament: info ? info.extruder ?? 1 : undefined }, new Set(), netze);
    if (!netze.length) return;
    const eigenerName = info?.name ?? modell(item.pfad ?? wurzel).objekte.get(item.id).name;
    objekte.push({ name: eigenerName || `Objekt ${nr + 1}`, ...baue(netze, slicer.filamente) });
  });

  if (!objekte.length) throw new DateiFehler('Die 3MF-Datei enthält kein sichtbares Modell.');
  return { format: '3MF', objekte, hinweise: [...hinweise] };
}

function baue(netze, filamente) {
  const anzahl = netze.reduce((s, n) => s + n.objekt.dreiecke.length / 3, 0);
  const positionen = new Float64Array(anzahl * 9);
  const farben = new Uint8Array(anzahl * 3);
  let hatFarbe = false;
  let p = 0;
  let f = 0;
  for (const { objekt, m, farbgruppen, filament } of netze) {
    const { ecken, dreiecke, eigenschaften } = objekt;
    const filamentFarbe = filament ? filamente[filament - 1] : null;
    for (let t = 0; t < dreiecke.length / 3; t++) {
      for (let k = 0; k < 3; k++) {
        const i = dreiecke[t * 3 + k] * 3;
        const x = ecken[i], y = ecken[i + 1], z = ecken[i + 2];
        positionen[p++] = x * m[0] + y * m[3] + z * m[6] + m[9];
        positionen[p++] = x * m[1] + y * m[4] + z * m[7] + m[10];
        positionen[p++] = x * m[2] + y * m[5] + z * m[8] + m[11];
      }
      const [pid = objekt.pid, p1 = objekt.pindex ?? 0, p2, p3] = eigenschaften[t] ?? [];
      const gruppe = farbgruppen.get(pid);
      const wahl = gruppe ? [p1, p2 ?? p1, p3 ?? p1].map((i) => gruppe[Number(i)]).filter(Boolean) : [];
      const c = filamentFarbe
        ?? (wahl.length ? [0, 1, 2].map((k) => Math.round(wahl.reduce((s, w) => s + w[k], 0) / wahl.length)) : null);
      if (c) hatFarbe = true;
      farben.set(c ?? OHNE_FARBE, f);
      f += 3;
    }
  }
  return { positionen, farben: hatFarbe ? farben : null };
}
