// Startpunkt der App: verbindet die Knöpfe mit der Schreibfläche.
// ?v=… sorgt dafür, dass Safari nach einem Update die neue Datei lädt
import { Leinwand, STIFT_STAERKEN } from './leinwand.js?v=22';
import { jsPdfVorladen, pdfErstellen } from './export.js?v=22';
import { istAngemeldet, anmelden, rechnungPruefen } from './pruefen.js?v=22';
import { bildVorbereiten, ausZwischenablage, ausDatei, bildSpeichern, bilderLaden, neueBildId } from './bilder.js?v=22';
import { erklaerungEinrichten } from './erklaerung.js?v=22';
import { doppeltippEinrichten, hinweisZeigen } from './doppeltipp.js?v=22'; // AUSPROBIEREN (Doppeltipp)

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
  const gespeichert = JSON.parse(localStorage.getItem(SPEICHER_NAME) || 'null');
  if (Array.isArray(gespeichert)) {
    leinwand.ausDaten(gespeichert);            // älterer Speicherstand: nur Striche
  } else if (gespeichert) {
    leinwand.ausDaten(gespeichert.striche);
    // Bilder liegen in der Browser-Datenbank und kommen etwas später dazu
    bilderLaden(gespeichert.bilder || [])
      .then((liste) => leinwand.bilderSetzen(liste))
      .catch((fehler) => console.warn('Bilder konnten nicht geladen werden', fehler));
  }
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
    leinwand.markierungenLoeschen();
    $('ergebnis-insel').hidden = true;
    erklaerung.verstecken();
  }
});

// ----- Bilder einfügen -----
async function bildHinzufuegen(holen) {
  try {
    const blob = await holen();
    if (!blob) return;                        // abgebrochen
    const { daten, img } = await bildVorbereiten(blob);
    const id = neueBildId();
    await bildSpeichern(id, daten);
    leinwand.bildEinfuegen(id, daten, img);
  } catch (fehler) {
    // "NotAllowedError": die „Einfügen“-Blase wurde nicht angetippt
    if (fehler.name === 'NotAllowedError') return;
    alert('Einfügen hat nicht geklappt: ' + fehler.message);
  }
}

// „+“-Knopf öffnet ein kleines Menü direkt darunter
function menueZeigen(an) {
  const menue = $('plus-menue'), knopf = $('btn-plus');
  menue.hidden = !an;
  knopf.setAttribute('aria-expanded', String(an));
  knopf.classList.toggle('aktiv', an);
  if (an) {
    const r = knopf.getBoundingClientRect(), bereich = $('leinwand').getBoundingClientRect();
    menue.style.top = (r.bottom - bereich.top + 8) + 'px';
    menue.style.right = Math.max(8, bereich.right - r.right) + 'px';
  }
}
$('btn-plus').addEventListener('click', () => menueZeigen($('plus-menue').hidden));
$('leinwand').addEventListener('touchstart', () => menueZeigen(false));
$('leinwand').addEventListener('pointerdown', () => menueZeigen(false));

// Aus der Zwischenablage (z. B. kopierter Ausschnitt aus GoodNotes)
$('btn-einfuegen').addEventListener('click', () => { menueZeigen(false); bildHinzufuegen(ausZwischenablage); });

// Aus der Dateien-App (Bild oder PDF)
$('btn-datei').addEventListener('click', () => { menueZeigen(false); $('datei-wahl').click(); });
$('datei-wahl').addEventListener('change', (e) => {
  const datei = e.target.files[0];
  e.target.value = '';                        // damit dieselbe Datei nochmal gewählt werden kann
  if (datei) bildHinzufuegen(() => ausDatei(datei));
});

// Mit Tastatur (Cmd+V) einfügen
document.addEventListener('paste', (e) => {
  const datei = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
  if (datei) { e.preventDefault(); bildHinzufuegen(() => datei); }
});

// Ausgewähltes Bild: kleine Insel unten mit „Löschen“ und „Fertig“
leinwand.beiAuswahl = (an) => { $('bild-insel').hidden = !an; };
$('btn-bild-loeschen').addEventListener('click', () => leinwand.bildLoeschen());
$('btn-bild-fertig').addEventListener('click', () => leinwand.auswahlAufheben());

// ----- Prüfen -----
function ergebnisZeigen(text) {
  $('ergebnis-text').textContent = text;
  $('ergebnis-insel').hidden = false;
}

$('btn-ergebnis-zu').addEventListener('click', () => {
  $('ergebnis-insel').hidden = true;
  leinwand.markierungenLoeschen();
});

// Tippen auf einen Kasten öffnet die Erklärung in Stufen
// Beim Schließen der Karte die Hervorhebung des Kastens wegnehmen
const erklaerung = erklaerungEinrichten(() => leinwand.markierungAktivieren(null));
// Lösung der markierten Stelle (plus 1–2 Schritte weiter): erst beim Antippen
// holen, dann pro Kasten merken. Gemini bekommt dasselbe Bild wie beim Prüfen.
// Jede Markierung merkt sich ihre Prüfung ({ base64, kontext, nurNeu }) in m.pruefung
let loesungen = new Map();          // Markierung -> laufende oder fertige Anfrage
function loesungHolen(m) {
  if (!loesungen.has(m)) {
    const p = m.pruefung;
    const anfrage = rechnungPruefen(p.base64, 'loesung', p.kontext, p.nurNeu,
      { box_2d: m.box_2d, status: m.status, kurz: m.kurz })
      .then((e) => e.loesung || [])
      .catch((f) => { loesungen.delete(m); throw f; });   // beim nächsten Tippen neu versuchen
    loesungen.set(m, anfrage);
  }
  return loesungen.get(m);
}
leinwand.beiMarkierung = (m) => {
  $('ergebnis-insel').hidden = true;
  leinwand.markierungAktivieren(m);
  erklaerung.zeigen(m, () => loesungHolen(m));
};
// Schreibt man an einer markierten Stelle, verschwindet der Kasten (und seine Karte)
leinwand.beiMarkierungWeg = (weg) => {
  if (weg.includes(erklaerung.aktuell)) erklaerung.verstecken();
};

// Neutrale Zusammenfassung: zählt nur, verrät nichts über die Fehler
function zusammenfassen(schritte) {
  const zahl = (status) => schritte.filter((s) => s.status === status).length;
  const fehler = zahl('fehler'), folge = zahl('folgefehler'), unklar = zahl('unklar');
  if (!schritte.length) return 'Ich konnte keine Rechenschritte erkennen.';
  if (!fehler && !folge && !unklar) return 'Alles richtig 🎉';
  const teile = [];
  if (fehler) teile.push(`${fehler} Fehler`);
  if (folge) teile.push(`${folge} Folgefehler`);
  if (unklar) teile.push(`${unklar} unklare Stelle${unklar > 1 ? 'n' : ''}`);
  return `${teile.join(', ')} gefunden.\nTippe mit dem Finger auf einen Kasten.`;
}

// ganz = true: ganze Seite prüfen; sonst nur, was seit der letzten Prüfung neu ist
async function pruefenStarten(ganz = false) {
  if (!istAngemeldet()) { anmeldeDialogZeigen(); return; }
  const bild = leinwand.bildFuerPruefung(!ganz);
  if (!bild) { ergebnisZeigen('Die Seite ist noch leer. Schreib zuerst eine Rechnung.'); return; }
  if (bild.nichtsNeu) {
    ergebnisZeigen('Seit der letzten Prüfung ist nichts Neues dazugekommen.\nAlles noch einmal prüfen: + → „Ganze Seite prüfen“.');
    return;
  }
  const nurNeu = bild.grenze !== null;

  const knopf = $('btn-pruefen');
  knopf.disabled = true;
  knopf.classList.add('laeuft');
  if (!nurNeu) { leinwand.markierungenLoeschen(); leinwand.geprueftVergessen(); }
  erklaerung.verstecken();
  ergebnisZeigen(nurNeu ? 'Gemini prüft die neuen Zeilen …' : 'Gemini prüft deine Rechnung …');
  const start = performance.now();
  try {
    const e = await rechnungPruefen(bild.base64, 'pruefen', bild.kontext, nurNeu);
    if (!nurNeu) loesungen = new Map();
    const sekunden = Math.round((performance.now() - start) / 1000);
    const neue = leinwand.markierungenSetzen(e.schritte, bild.bereich, nurNeu, bild.grenze);
    const pruefung = { base64: bild.base64, kontext: bild.kontext, nurNeu };
    for (const m of neue) m.pruefung = pruefung;
    leinwand.alsGeprueftMerken(bild.striche);
    ergebnisZeigen(zusammenfassen(neue) + `\n(${nurNeu ? 'nur Neues ' : ''}geprüft in ${sekunden} s)`);
  } catch (fehler) {
    if (fehler.art === 'anmelden') { $('ergebnis-insel').hidden = true; anmeldeDialogZeigen(); }
    else ergebnisZeigen('⚠️ ' + fehler.message);
  } finally {
    knopf.disabled = false;
    knopf.classList.remove('laeuft');
  }
}
$('btn-pruefen').addEventListener('click', () => pruefenStarten(false));
$('btn-ganz-pruefen').addEventListener('click', () => { menueZeigen(false); pruefenStarten(true); });

// ----- Anmeldung -----
function anmeldeDialogZeigen() {
  $('anmelde-fehler').hidden = true;
  $('anmelde-dialog').showModal();
}
$('btn-anmelden-abbrechen').addEventListener('click', () => $('anmelde-dialog').close());
$('anmelde-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const knopf = $('btn-anmelden');
  knopf.disabled = true;
  try {
    await anmelden($('anmelde-email').value.trim(), $('anmelde-passwort').value);
    $('anmelde-dialog').close();
    $('anmelde-passwort').value = '';
    pruefenStarten();   // direkt weiter mit dem Prüfen
  } catch (fehler) {
    $('anmelde-fehler').textContent = fehler.message;
    $('anmelde-fehler').hidden = false;
  } finally {
    knopf.disabled = false;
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
      const daten = { striche: leinwand.alsDaten(), bilder: leinwand.bilderDaten() };
      localStorage.setItem(SPEICHER_NAME, JSON.stringify(daten));
    } catch (fehler) {
      console.warn('Speichern fehlgeschlagen (Speicher voll?)', fehler);
    }
  }, 500);
}
