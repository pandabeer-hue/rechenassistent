// Export als PDF mit A4-Seiten (mit Karomuster), z. B. für GoodNotes.
import { DOK_BREITE, KARO, kurvenStueck } from './leinwand.js?v=18';
import { SEITEN_HOEHE } from './seiten.js?v=18';

// Bibliothek jsPDF vom CDN (fertig gebündelte Fassung)
const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js';

let laden = null;

// jsPDF schon beim Start laden, damit der Export-Knopf sofort reagiert
export function jsPdfVorladen() {
  if (!laden) {
    laden = new Promise((fertig, fehler) => {
      const script = document.createElement('script');
      script.src = JSPDF_URL;
      script.onload = () => fertig(window.jspdf.jsPDF);
      script.onerror = () => { laden = null; fehler(new Error('PDF-Bibliothek konnte nicht geladen werden. Besteht eine Internetverbindung?')); };
      document.head.appendChild(script);
    });
  }
  return laden;
}

// Erstellt das PDF und gibt es als Datei zurück
export async function pdfErstellen(leinwand, dateiname) {
  const jsPDF = await jsPdfVorladen();
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const mm = 210 / DOK_BREITE;  // Millimeter pro Dokument-Einheit
  const farbe = leinwand.farbe;

  leinwand.seitenListe().forEach(([oben, unten], nr) => {
    if (nr > 0) pdf.addPage();

    // Karomuster über die ganze Seite, passend zum Raster beim Schreiben
    pdf.setDrawColor(farbe.karo);
    pdf.setLineWidth(0.15);
    for (let x = KARO; x < DOK_BREITE; x += KARO) pdf.line(x * mm, 0, x * mm, 297);
    for (let y = Math.ceil(oben / KARO) * KARO; y < oben + SEITEN_HOEHE; y += KARO) {
      pdf.line(0, (y - oben) * mm, 210, (y - oben) * mm);
    }

    // Alles Weitere nur bis zum Seitenschnitt zeigen (sonst doppelt auf zwei Seiten)
    pdf.saveGraphicsState();
    pdf.rect(0, 0, 210, (unten - oben) * mm, null);
    pdf.clip();
    pdf.discardPath();

    // Eingefügte Bilder (unter der Schrift)
    for (const b of leinwand.bilder) {
      if (b.box.y2 < oben || b.box.y1 >= unten) continue;
      const format = b.daten.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      pdf.addImage(b.daten, format, b.x * mm, (b.y - oben) * mm, b.b * mm, b.h * mm, b.id);
    }

    // Alle Striche, die auf dieser Seite liegen
    pdf.setLineCap('round');
    pdf.setLineJoin('round');
    for (const s of leinwand.striche) {
      if (s.box.y2 < oben || s.box.y1 >= unten) continue;
      const tinte = farbe.tinten[s.farbe];
      const pk = s.punkte;
      const n = pk.length / 3;
      const breite = (d) => s.breite * (0.8 + d * 0.4) * mm;

      // Erster Punkt als kleiner Kreis (z. B. i-Punkte)
      pdf.setFillColor(tinte);
      pdf.circle(pk[0] * mm, (pk[1] - oben) * mm, breite(pk[2]) / 2, 'F');

      // Weiche Kurven wie auf dem Bildschirm (als Bézier-Kurven im PDF)
      pdf.setDrawColor(tinte);
      for (let i = 1; i <= (n >= 2 ? n : 0); i++) {
        const k = kurvenStueck(pk, i);
        const ax = k.ax * mm, ay = (k.ay - oben) * mm;
        const cx = k.cx * mm, cy = (k.cy - oben) * mm;
        const bx = k.bx * mm, by = (k.by - oben) * mm;
        // Umrechnung der Kurve in die PDF-Form (Werte relativ zum Startpunkt)
        const c1x = ax + (2 / 3) * (cx - ax), c1y = ay + (2 / 3) * (cy - ay);
        const c2x = bx + (2 / 3) * (cx - bx), c2y = by + (2 / 3) * (cy - by);
        pdf.setLineWidth(breite(k.d));
        pdf.lines([[c1x - ax, c1y - ay, c2x - ax, c2y - ay, bx - ax, by - ay]], ax, ay, [1, 1], 'S');
      }
    }
    pdf.restoreGraphicsState();
  });

  const blob = pdf.output('blob');
  return new File([blob], dateiname, { type: 'application/pdf' });
}
