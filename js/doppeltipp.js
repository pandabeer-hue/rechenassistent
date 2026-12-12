// AUSPROBIEREN: Zweimal schnell mit einem Finger aufs Papier tippen
// wechselt zwischen Stift und Radierer (Ersatz für das Doppeltippen auf den
// Apple Pencil, das Web-Apps nicht bekommen).
// Zum Entfernen: diese Datei löschen und die zwei markierten Zeilen in app.js.

const MAX_DAUER = 250;     // ms: so kurz muss ein einzelner Tipp sein
const MAX_ABSTAND = 350;   // ms: so schnell muss der zweite Tipp folgen
const MAX_WEG = 12;        // px: so wenig darf sich der Finger bewegen
const STIFT_PAUSE = 600;   // ms: kurz nach dem Stift zählen Tipps nicht (Handballen)

export function doppeltippEinrichten(flaeche, beiDoppeltipp) {
  let start = null;        // aktueller Tipp
  let letzterTipp = null;  // vorheriger Tipp
  let letzterStift = -Infinity; // wann zuletzt der Stift auf dem Papier war

  flaeche.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    if (t.touchType === 'stylus') { letzterStift = e.timeStamp; start = null; return; }
    // Nur ein einzelner Finger zählt (zwei Finger = Zoomen)
    start = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, zeit: e.timeStamp } : null;
  });

  flaeche.addEventListener('touchmove', (e) => {
    const t = e.changedTouches[0];
    if (t.touchType === 'stylus') { letzterStift = e.timeStamp; return; }
    if (start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > MAX_WEG) start = null;
  });

  flaeche.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    if (t.touchType === 'stylus') { letzterStift = e.timeStamp; return; }
    if (!start || e.timeStamp - start.zeit > MAX_DAUER || e.timeStamp - letzterStift < STIFT_PAUSE) {
      start = null;
      return;
    }
    const tipp = { x: start.x, y: start.y, zeit: e.timeStamp };
    start = null;

    if (letzterTipp && tipp.zeit - letzterTipp.zeit < MAX_ABSTAND &&
        Math.hypot(tipp.x - letzterTipp.x, tipp.y - letzterTipp.y) < 40) {
      letzterTipp = null;
      beiDoppeltipp();
    } else {
      letzterTipp = tipp;
    }
  });
}

// Kleiner Hinweis unten in der Mitte, verschwindet von selbst
let hinweisTimer;
export function hinweisZeigen(text) {
  let el = document.getElementById('hinweis');
  if (!el) {
    el = document.createElement('div');
    el.id = 'hinweis';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;bottom:32px;transform:translateX(-50%);' +
      'padding:10px 18px;border-radius:999px;background:var(--leiste);color:var(--text);' +
      'box-shadow:var(--schatten);font-size:15px;pointer-events:none;transition:opacity .2s;';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(hinweisTimer);
  hinweisTimer = setTimeout(() => { el.style.opacity = '0'; }, 900);
}
