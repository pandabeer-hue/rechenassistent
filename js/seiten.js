// Aufteilen der endlosen Seite auf A4-Seiten.
//
// Regel: Eine A4-Seite ist 1000 Einheiten breit und 1414 hoch (wie 21 x 29,7 cm).
// Würde die Seitengrenze mitten durch Schrift gehen, wird stattdessen in der
// Lücke direkt über dieser Schrift geschnitten. Nur wenn es auf der Seite keine
// passende Lücke gibt, wird an der normalen A4-Grenze geschnitten.

export const DOK_BREITE = 1000;   // Breite der Seite in Dokument-Einheiten
export const SEITEN_HOEHE = DOK_BREITE * 297 / 210;
const ABSTAND = 6;        // so viel Luft bleibt mindestens zur Schrift
const MIN_ANTEIL = 0.6;   // eine Seite wird mindestens zu 60 % genutzt

// Gibt eine Liste von Seiten zurück: [[oben, unten], ...] in Dokument-Einheiten
export function seitenAufteilen(striche) {
  // 1. Wo ist Schrift? Bereiche von oben nach unten, überlappende zusammengefasst
  const bereiche = striche
    .map((s) => [s.box.y1 - ABSTAND, s.box.y2 + ABSTAND])
    .sort((a, b) => a[0] - b[0]);
  const belegt = [];
  for (const [a, b] of bereiche) {
    const letzter = belegt[belegt.length - 1];
    if (letzter && a <= letzter[1]) letzter[1] = Math.max(letzter[1], b);
    else belegt.push([a, b]);
  }
  const ende = belegt.length ? belegt[belegt.length - 1][1] : 0;

  // 2. Seite für Seite schneiden
  const seiten = [];
  let oben = 0;
  do {
    const grenze = oben + SEITEN_HOEHE;
    let schnitt = grenze;
    // Liegt die Grenze mitten in Schrift? Dann in der Lücke darüber schneiden.
    const getroffen = belegt.find(([a, b]) => a < grenze && b > grenze);
    if (getroffen && getroffen[0] >= oben + SEITEN_HOEHE * MIN_ANTEIL) {
      schnitt = getroffen[0];
    }
    seiten.push([oben, schnitt]);
    oben = schnitt;
  } while (oben < ende);

  return seiten;
}
