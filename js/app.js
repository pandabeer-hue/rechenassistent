// Startpunkt der App: verbindet die Knöpfe mit der Schreibfläche.
// ?v=… sorgt dafür, dass Safari nach einem Update die neue Datei lädt
import { Leinwand, STIFT_STAERKEN } from './leinwand.js?v=4';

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
function markieren(knopf, an) {
  knopf.classList.toggle('aktiv', an);
  knopf.setAttribute('aria-pressed', String(an));
}

function werkzeugWaehlen(name) {
  leinwand.werkzeug = name;
  for (const [id, w] of [['btn-stift', 'stift'], ['btn-radierer', 'radierer']]) {
    markieren($(id), w === name);
  }
  // Beim Radierer ist keine Stiftstärke ausgewählt
  for (const k of document.querySelectorAll('.staerke')) {
    markieren(k, name === 'stift' && STIFT_STAERKEN[k.dataset.staerke] === leinwand.stiftBreite);
  }
}

// Stiftstärke wählen (schaltet automatisch auf den Stift)
for (const k of document.querySelectorAll('.staerke')) {
  k.addEventListener('click', () => {
    leinwand.stiftBreite = STIFT_STAERKEN[k.dataset.staerke];
    werkzeugWaehlen('stift');
  });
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
