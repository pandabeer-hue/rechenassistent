// Startpunkt der App: verbindet die Knöpfe mit der Schreibfläche.
// ?v=… sorgt dafür, dass Safari nach einem Update die neue Datei lädt
import { Leinwand, STIFT_STAERKEN } from './leinwand.js?v=10';
import { jsPdfVorladen, pdfErstellen } from './export.js?v=10';
import { doppeltippEinrichten, hinweisZeigen } from './doppeltipp.js?v=10'; // AUSPROBIEREN (Doppeltipp)

const SPEICHER_NAME = 'rechenassistent-dokument';
const $ = (id) => document.getElementById(id);

const leinwand = new Leinwand($('leinwand'), beiAenderung, beiZoom);

// Zoom-Anzeige aktualisieren
function beiZoom(zoom) {
  const prozent = Math.round(zoom * 100);
  $('btn-zoom').textContent = prozent + ' %';
  $('btn-zoom').setAttribute('aria-label', `Zoom: ${prozent} Prozent. Tippen zum Zurücksetzen`);
}

// Oben Platz für die schwebende Leiste lassen
new ResizeObserver(() => leinwand.obenFreiSetzen($('leiste').offsetHeight)).observe($('leiste'));

// Zuletzt geschriebenes Dokument wiederherstellen (bleibt auch nach dem Schließen)
try {
  const gespeichert = localStorage.getItem(SPEICHER_NAME);
  if (gespeichert) leinwand.ausDaten(JSON.parse(gespeichert));
} catch (fehler) {
  console.warn('Gespeichertes Dokument konnte nicht geladen werden', fehler);
}

// ----- Knöpfe -----
function markieren(knopf, an) {
  knopf.classList.toggle('aktiv', an);
  knopf.setAttribute('aria-pressed', String(an));
}

// Werkzeug wählen: 'stift' oder 'radierer'. Markiert die passenden Knöpfe.
function werkzeugWaehlen(name) {
  leinwand.werkzeug = name;
  const stift = name === 'stift';
  markieren($('btn-radierer'), !stift);
  // Beim Radierer ist keine Farbe und keine Stärke ausgewählt
  for (const k of document.querySelectorAll('.farbe')) {
    markieren(k, stift && k.dataset.farbe === leinwand.stiftFarbe);
  }
  for (const k of document.querySelectorAll('.staerke')) {
    markieren(k, stift && STIFT_STAERKEN[k.dataset.staerke] === leinwand.stiftBreite);
  }
  // Die Stärke-Punkte zeigen die aktuelle Farbe
  $('leiste').style.setProperty('--stift', `var(--tinte-${leinwand.stiftFarbe})`);
}

// Farbe wählen (schaltet automatisch auf den Stift)
for (const k of document.querySelectorAll('.farbe')) {
  k.addEventListener('click', () => {
    leinwand.stiftFarbe = k.dataset.farbe;
    werkzeugWaehlen('stift');
  });
}

// Stiftstärke wählen (schaltet automatisch auf den Stift)
for (const k of document.querySelectorAll('.staerke')) {
  k.addEventListener('click', () => {
    leinwand.stiftBreite = STIFT_STAERKEN[k.dataset.staerke];
    werkzeugWaehlen('stift');
  });
}

$('btn-radierer').addEventListener('click', () => werkzeugWaehlen('radierer'));

// AUSPROBIEREN (Doppeltipp): zweimal mit dem Finger tippen = Stift <-> Radierer
doppeltippEinrichten($('leinwand'), () => { const neu = leinwand.werkzeug === 'stift' ? 'radierer' : 'stift'; werkzeugWaehlen(neu); hinweisZeigen(neu === 'stift' ? 'Stift' : 'Radierer'); });
$('btn-zoom').addEventListener('click', () => leinwand.zoomZuruecksetzen());
$('btn-rueckgaengig').addEventListener('click', () => leinwand.zurueck());
$('btn-wiederholen').addEventListener('click', () => leinwand.vor());
$('btn-leeren').addEventListener('click', () => {
  if (confirm('Ganze Seite leeren? (Mit „Zurück“ lässt es sich rückgängig machen.)')) {
    leinwand.leeren();
  }
});

// ----- Export als PDF -----
jsPdfVorladen().catch(() => { /* Fehler wird beim Export gemeldet */ });

$('btn-export').addEventListener('click', async () => {
  const knopf = $('btn-export');
  knopf.disabled = true;
  try {
    const datum = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }); // 2026-12-12
    const datei = await pdfErstellen(leinwand, `Rechnung ${datum}.pdf`);

    if (navigator.canShare && navigator.canShare({ files: [datei] })) {
      // iPad: Teilen-Menü öffnen (GoodNotes, Dateien, AirDrop …)
      await navigator.share({ files: [datei] });
    } else {
      // Computer: Datei herunterladen
      const link = document.createElement('a');
      link.href = URL.createObjectURL(datei);
      link.download = datei.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
  } catch (fehler) {
    // "AbortError" heißt nur: Teilen-Menü wurde geschlossen
    if (fehler.name !== 'AbortError') alert('Export hat nicht geklappt: ' + fehler.message);
  } finally {
    knopf.disabled = false;
  }
});

// ----- Nach jeder Änderung: Knöpfe aktualisieren und speichern -----
let speicherTimer;
function beiAenderung() {
  $('btn-rueckgaengig').disabled = leinwand.rueckgaengig.length === 0;
  $('btn-wiederholen').disabled = leinwand.wiederholen.length === 0;

  // Kurz warten, damit nicht bei jedem Strich sofort gespeichert wird
  clearTimeout(speicherTimer);
  speicherTimer = setTimeout(() => {
    try {
      localStorage.setItem(SPEICHER_NAME, JSON.stringify(leinwand.alsDaten()));
    } catch (fehler) {
      console.warn('Speichern fehlgeschlagen (Speicher voll?)', fehler);
    }
  }, 500);
}
