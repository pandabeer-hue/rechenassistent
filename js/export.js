// Export als PDF mit A4-Seiten (mit Karomuster), z. B. für GoodNotes.
import { DOK_BREITE, KARO } from './leinwand.js?v=5';
import { SEITEN_HOEHE } from './seiten.js?v=5';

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

    // Alle Striche, die auf dieser Seite liegen
    pdf.setLineCap('round');
    pdf.setLineJoin('round');
    for (const s of leinwand.striche) {
      if (s.box.y2 < oben || s.box.y1 >= unten) continue;
      const tinte = farbe.tinten[s.farbe];
      const pk = s.punkte;
      const pos = (i) => [pk[i * 3] * mm, (pk[i * 3 + 1] - oben) * mm];
      const breite = (i) => s.breite * (0.8 + pk[i * 3 + 2] * 0.4) * mm;

      // Erster Punkt als kleiner Kreis (z. B. i-Punkte)
      const [x0, y0] = pos(0);
      pdf.setFillColor(tinte);
      pdf.circle(x0, y0, breite(0) / 2, 'F');

      pdf.setDrawColor(tinte);
      for (let i = 1; i < pk.length / 3; i++) {
        const [vx, vy] = pos(i - 1);
        const [x, y] = pos(i);
        pdf.setLineWidth(breite(i));
        pdf.line(vx, vy, x, y);
      }
    }
  });

  const blob = pdf.output('blob');
  return new File([blob], dateiname, { type: 'application/pdf' });
}
