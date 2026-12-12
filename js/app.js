// Startpunkt der App: verbindet die Knöpfe mit der Schreibfläche.
// ?v=3 sorgt dafür, dass Safari nach einem Update die neue Datei lädt
import { Leinwand } from './leinwand.js?v=3';

const SPEICHER_NAME = 'rechenassistent-dokument';
const $ = (id) => document.getElementById(id);

const leinwand = new Leinwand($('leinwand'), beiAenderung, beiZoom);

// Zoom-Anzeige aktualisieren
function beiZoom(zoom) {
  const prozent = Math.round(zoom * 100);
  $('btn-zoom').textContent = prozent + ' %';
  $('btn-zoom').setAttribute('aria-label', `Zoom: ${prozent} Prozent. Tippen zum Zurücksetzen`);
}

// Zuletzt geschriebenes Dokument wiederherstellen (bleibt auch nach dem Schließen)
try {
  const gespeichert = localStorage.getItem(SPEICHER_NAME);
  if (gespeichert) leinwand.ausDaten(JSON.parse(gespeichert));
} catch (fehler) {
  console.warn('Gespeichertes Dokument konnte nicht geladen werden', fehler);
}

// ----- Knöpfe -----
function werkzeugWaehlen(name) {
  leinwand.werkzeug = name;
  for (const [id, w] of [['btn-stift', 'stift'], ['btn-radierer', 'radierer']]) {
    $(id).classList.toggle('aktiv', w === name);
    $(id).setAttribute('aria-pressed', String(w === name));
  }
}

$('btn-stift').addEventListener('click', () => werkzeugWaehlen('stift'));
$('btn-radierer').addEventListener('click', () => werkzeugWaehlen('radierer'));
$('btn-zoom').addEventListener('click', () => leinwand.zoomZuruecksetzen());
$('btn-rueckgaengig').addEventListener('click', () => leinwand.zurueck());
$('btn-wiederholen').addEventListener('click', () => leinwand.vor());
$('btn-leeren').addEventListener('click', () => {
  if (confirm('Ganze Seite leeren? (Mit „Zurück“ lässt es sich rückgängig machen.)')) {
    leinwand.leeren();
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
