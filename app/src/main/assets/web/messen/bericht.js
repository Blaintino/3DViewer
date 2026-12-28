// Textbericht zum Einfügen in ein Gespräch mit Claude.
// Gleiches Format wie das Mesh-Messwerkzeug im Browser.
import { ebenenAchsen, minus, laenge } from './geometrie.js';

export const f2 = (w) => (Math.abs(w) < 0.005 ? 0 : w).toFixed(2);
const f3 = (w) => (Math.abs(w) < 5e-4 ? 0 : w).toFixed(3);
export const fv = (p) => `(${p.map(f2).join(', ')})`;
export const fn = (n) => `(${n.map(f3).join(', ')})`;
const XYZ = 'XYZ';

export function messText(m, punkte) {
  const P = (id) => `P${id}`;
  const d = m.daten;
  const ps = m.punkte.map((id) => punkte.find((p) => p.id === id).p);
  if (m.art === 'abstand') {
    const v = minus(ps[1], ps[0]);
    return `Abstand ${m.punkte.map(P).join('–')}: ${f2(laenge(v))} mm (dX ${f2(v[0])}, dY ${f2(v[1])}, dZ ${f2(v[2])})`;
  }
  if (m.art === 'winkel') return `Winkel ${m.punkte.map(P).join('–')}: ${d.grad.toFixed(2)}°`;
  if (m.art === 'kreis') return `Kreis durch ${m.punkte.map(P).join(', ')}: Ø ${f2(d.radius * 2)} mm (r ${f2(d.radius)}), Mitte ${fv(d.mitte)}, Achse ${fn(d.achse)}`;
  const a = d.n.findIndex((w) => Math.abs(Math.abs(w) - 1) < 1e-4);
  const ebene = a >= 0 ? `Ebene ${XYZ[a]} = ${f2(d.d * Math.sign(d.n[a]))}` : `Ebene n·p = ${f2(d.d)}`;
  const bereich = [0, 1, 2].map((k) => `${XYZ[k]} ${f2(d.min[k])}…${f2(d.max[k])}`).join(' ');
  const groesse = [0, 1, 2].map((k) => f2(d.max[k] - d.min[k])).join(' × ');
  return `Ebene Fläche (${d.objekt}): Normale ${fn(d.n)}, ${ebene}, Fläche ${d.flaeche.toFixed(1)} mm², Schwerpunkt ${fv(d.schwerpunkt)}, Ausdehnung ${bereich} (${groesse})`;
}

export function konturText(k, nr, achse, wert) {
  const [u, v] = ebenenAchsen(achse);
  const art = !k.geschlossen ? 'offen' : k.loch ? 'Loch' : 'außen';
  let t = `K${nr} ${art}: ${XYZ[u]} ${f2(k.min[0])}…${f2(k.max[0])}, ${XYZ[v]} ${f2(k.min[1])}…${f2(k.max[1])} (${f2(k.max[0] - k.min[0])} × ${f2(k.max[1] - k.min[1])})`;
  if (k.geschlossen) t += `, Fläche ${k.flaeche.toFixed(1)} mm²`;
  if (k.kreis) {
    const m = [0, 0, 0];
    m[achse] = wert; m[u] = k.kreis.mitte[0]; m[v] = k.kreis.mitte[1];
    t += `, kreisförmig Ø ${f2(k.kreis.durchmesser)}, Mitte ${fv(m)}`;
  }
  if (!k.geschlossen) t += ' – Netz an dieser Stelle nicht geschlossen';
  return t;
}

export function bericht({ name, objekte, box, punkte, messungen, schnitt }) {
  const z = [
    `Modell: ${name}${objekte.length > 1 ? ` (sichtbar: ${objekte.join(', ')})` : ''}`,
    'Einheit mm, Koordinaten wie in der Datei, Z = oben.',
    `Bounding Box: ${[0, 1, 2].map((k) => `${XYZ[k]} ${f2(box.min[k])}…${f2(box.max[k])}`).join(', ')} (Größe ${[0, 1, 2].map((k) => f2(box.max[k] - box.min[k])).join(' × ')})`,
  ];
  if (punkte.length) {
    z.push('', 'Punkte:');
    for (const p of punkte) z.push(`P${p.id} ${fv(p.p)}, Flächennormale ${fn(p.n)}${objekte.length > 1 ? `, auf ${p.objekt}` : ''}${p.notiz ? ` – ${p.notiz}` : ''}`);
  }
  if (messungen.length) {
    z.push('', 'Messungen:');
    for (const m of messungen) z.push(`M${m.id} ${messText(m, punkte)}${m.notiz ? ` – ${m.notiz}` : ''}`);
  }
  if (schnitt) {
    z.push('', `Schnitt bei ${XYZ[schnitt.achse]} = ${f2(schnitt.wert)} (${schnitt.texte.length} Konturen):`);
    for (const t of schnitt.texte) z.push(`  ${t}`);
  }
  return z.join('\n');
}
