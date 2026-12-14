// Die Schreibfläche: Apple Pencil schreibt, ein Finger scrollt, zwei Finger zoomen.
//
// Alle Striche werden in "Dokument-Einheiten" gespeichert: Die Seite ist
// immer 1000 Einheiten breit, egal ob das iPad hoch- oder quer gehalten wird.
// Ein Strich ist { id, punkte: [x, y, druck, x, y, druck, ...] }.
// Ein Bild ist { id, x, y, b (Breite), h (Höhe), daten (Bilddatei als Text), img }.

import { DOK_BREITE, SEITEN_HOEHE, seitenAufteilen } from './seiten.js?v=21';
export { DOK_BREITE };
export const KARO = 25;              // Kästchengröße des Karopapiers
// Die drei Stiftstärken (Grundbreite in Dokument-Einheiten)
export const STIFT_STAERKEN = { fein: 1.0, mittel: 1.6, dick: 2.4 };
// Die Stiftfarben (die Farbwerte stehen in css/style.css)
export const STIFT_FARBEN = ['schwarz', 'blau', 'rot', 'gruen'];
const RADIERER_RADIUS = 14;   // so nah muss der Radierer an einen Strich
const MIN_HOEHE = 2000;       // Mindesthöhe des Dokuments
const PLATZ_UNTEN = 1200;     // so viel Platz bleibt unter dem letzten Strich
const ZOOM_MAX = 5;           // höchstens 5-fach vergrößern
const GRIFF = 22;             // Pixel: Größe des Griffs zum Ändern der Bildgröße
const MIN_BILD = 40;          // so schmal darf ein Bild höchstens werden
const KONTEXT_HOEHE = 200;    // so viel schon Geprüftes über den neuen Zeilen mitschicken

export class Leinwand {
  constructor(canvas, beiAenderung, beiZoom) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.beiAenderung = beiAenderung; // wird nach jeder Änderung aufgerufen
    this.beiZoom = beiZoom;           // wird aufgerufen, wenn sich der Zoom ändert

    this.striche = [];      // alle Striche, nach id sortiert
    this.bilder = [];       // eingefügte Bilder (liegen unter der Schrift)
    this.auswahl = null;    // gerade ausgewähltes Bild
    this.ziehen = null;     // Bild wird gerade verschoben oder vergrößert
    this.beiAuswahl = null; // wird aufgerufen, wenn ein Bild (ab)gewählt wird
    this.markierungen = []; // Ergebnis der Prüfung: Haken und Kästen
    this.beiMarkierung = null; // wird aufgerufen, wenn eine Markierung angetippt wird
    this.aktiveMarkierung = null;    // die gerade angetippte Markierung (hervorgehoben)
    this.geprueft = new Set();       // Striche, die Gemini schon geprüft hat
    this.beiMarkierungWeg = null;    // wird aufgerufen, wenn Markierungen verschwinden
    this.naechsteId = 1;
    this.rueckgaengig = []; // Stapel für "Zurück"
    this.wiederholen = [];  // Stapel für "Vor"
    this.werkzeug = 'stift';
    this.stiftBreite = STIFT_STAERKEN.mittel;
    this.stiftFarbe = 'schwarz';
    this.seiten = null;      // A4-Aufteilung (wird bei Bedarf neu berechnet)

    this.zoom = 1;          // 1 = ganze Seitenbreite sichtbar
    this.scrollX = 0;       // sichtbare linke obere Ecke (Dokument-Einheiten)
    this.scrollY = 0;
    this.obenFrei = 0;      // Platz über der Seite für die Leiste (Pixel)
    this.stift = null;      // laufende Eingabe mit dem Stift
    this.finger = new Map(); // Finger auf dem Bildschirm: id -> {x, y}
    this.schwung = { x: 0, y: 0 }; // Tempo nach dem Loslassen (Nachgleiten)

    this.farbenLesen();
    this.groesseAnpassen();
    new ResizeObserver(() => this.groesseAnpassen()).observe(canvas);

    // iPad: Touch-Events. Safari meldet damit jede Berührung sofort, auch
    // leichten Pencil-Druck, und sagt, ob es der Stift oder ein Finger ist.
    const touch = (aktion) => (e) => {
      e.preventDefault();  // Safari soll nichts selbst deuten (Kritzeln, Zoom, Markieren)
      for (const t of e.changedTouches) {
        this[aktion]({
          id: 't' + t.identifier,
          art: t.touchType === 'stylus' ? 'stift' : 'finger',
          clientX: t.clientX,
          clientY: t.clientY,
          druck: t.force > 0 ? Math.min(1, t.force) : 0.5,
          zeit: e.timeStamp,
        });
      }
    };
    canvas.addEventListener('touchstart', touch('runter'), { passive: false });
    canvas.addEventListener('touchmove', touch('bewegt'), { passive: false });
    canvas.addEventListener('touchend', touch('hoch'), { passive: false });
    canvas.addEventListener('touchcancel', touch('hoch'), { passive: false });

    // Computer: Maus schreibt wie ein Stift (nur zum Testen)
    const maus = (aktion) => (e) => {
      if (e.pointerType !== 'mouse') return;      // Finger und Stift laufen über Touch-Events
      if (aktion === 'runter' && e.button !== 0) return;
      this[aktion]({ id: 'maus', art: 'stift', clientX: e.clientX, clientY: e.clientY, druck: 0.5, zeit: e.timeStamp });
    };
    canvas.addEventListener('pointerdown', maus('runter'));
    canvas.addEventListener('pointermove', maus('bewegt'));
    canvas.addEventListener('pointerup', maus('hoch'));

    // Safari-eigene Zoom-Gesten abschalten, wir zoomen selbst
    for (const art of ['gesturestart', 'gesturechange', 'gestureend']) {
      document.addEventListener(art, (e) => e.preventDefault(), { passive: false });
    }
    // Mausrad/Trackpad (zum Testen am Computer): scrollen, mit Strg zoomen
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey) this.zoomenUm(Math.exp(-e.deltaY / 100), e.clientX, e.clientY);
      else this.scrollenUm(e.deltaX / this.massstab, e.deltaY / this.massstab);
    }, { passive: false });
  }

  // ----- Farben aus den CSS-Variablen holen -----
  farbenLesen() {
    const css = getComputedStyle(document.documentElement);
    this.farbe = {
      papier: css.getPropertyValue('--papier').trim(),
      hintergrund: css.getPropertyValue('--hintergrund').trim(),
      karo: css.getPropertyValue('--karo').trim(),
      seitenlinie: css.getPropertyValue('--seitenlinie').trim(),
      akzent: css.getPropertyValue('--akzent').trim(),
      richtig: css.getPropertyValue('--pruef-richtig').trim(),
      fehler: css.getPropertyValue('--pruef-fehler').trim(),
      folgefehler: css.getPropertyValue('--pruef-folgefehler').trim(),
      unklar: css.getPropertyValue('--pruef-unklar').trim(),
      tinten: {},
    };
    for (const f of STIFT_FARBEN) {
      this.farbe.tinten[f] = css.getPropertyValue('--tinte-' + f).trim();
    }
  }

  // ----- Größe, Zoom und Umrechnung -----
  groesseAnpassen() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.breitePx = r.width;
    this.hoehePx = r.height;
    this.massstabBerechnen();
    this.scrollenUm(0, 0);
    this.zeichnen();
  }

  massstabBerechnen() {
    this.massstab = (this.breitePx / DOK_BREITE) * this.zoom; // Pixel pro Einheit
    this.sichtBreite = this.breitePx / this.massstab;         // sichtbar, in Einheiten
    this.sichtHoehe = this.hoehePx / this.massstab;
  }

  // Bildschirm-Position -> Dokument-Position
  zuDokument(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / this.massstab + this.scrollX,
      y: (e.clientY - r.top) / this.massstab + this.scrollY,
    };
  }

  dokumentHoehe() {
    let unten = 0;
    for (const s of this.striche) unten = Math.max(unten, s.box.y2);
    for (const b of this.bilder) unten = Math.max(unten, b.box.y2);
    return Math.max(MIN_HOEHE, unten + PLATZ_UNTEN);
  }

  scrollenUm(dx, dy) {
    const maxX = Math.max(0, DOK_BREITE - this.sichtBreite);
    const maxY = Math.max(0, this.dokumentHoehe() - this.sichtHoehe);
    this.scrollX = Math.min(maxX, Math.max(0, this.scrollX + dx));
    // Ganz oben darf man etwas über den Seitenanfang hinaus, damit die
    // schwebende Leiste die erste Zeile nicht verdeckt
    const minY = -this.obenFrei / this.massstab;
    this.scrollY = Math.min(Math.max(minY, maxY), Math.max(minY, this.scrollY + dy));
    this.neuZeichnenBald();
  }

  // Wie viel Platz (in Pixeln) oben für die Leiste frei bleiben soll
  obenFreiSetzen(px) {
    const warGanzOben = this.scrollY <= -this.obenFrei / this.massstab + 0.5;
    this.obenFrei = px;
    if (warGanzOben) this.scrollY = -px / this.massstab;
    this.scrollenUm(0, 0);
  }

  // Zoomen um "faktor"; der Punkt unter (bildX, bildY) bleibt an seinem Platz
  zoomenUm(faktor, bildX, bildY) {
    const r = this.canvas.getBoundingClientRect();
    const fest = this.zuDokument({ clientX: bildX, clientY: bildY });
    this.zoom = Math.min(ZOOM_MAX, Math.max(1, this.zoom * faktor));
    this.massstabBerechnen();
    this.scrollX = fest.x - (bildX - r.left) / this.massstab;
    this.scrollY = fest.y - (bildY - r.top) / this.massstab;
    this.scrollenUm(0, 0);
    if (this.beiZoom) this.beiZoom(this.zoom);
  }

  zoomZuruecksetzen() {
    const r = this.canvas.getBoundingClientRect();
    this.zoomenUm(1 / this.zoom, r.left, r.top + r.height / 2);
  }

  // ----- Eingabe -----
  // e = { id, art: 'stift' oder 'finger', clientX, clientY, druck, zeit }
  runter(e) {
    if (this.ziehen) return;  // während ein Bild gezogen wird, nichts anderes
    // Ist ein Bild ausgewählt? Dann verschiebt jede Berührung darauf das Bild.
    if (this.auswahl && !this.stift && this.finger.size === 0) {
      const p = this.zuDokument(e);
      const art = this.bildTreffer(this.auswahl, p);
      if (art) {
        const b = this.auswahl;
        this.ziehen = { id: e.id, art, start: p, vorher: { x: b.x, y: b.y, b: b.b, h: b.h } };
        return;
      }
      this.auswahlAufheben();  // daneben getippt: Auswahl beenden
    }
    if (e.art === 'finger') {
      // Finger: nur scrollen und zoomen, nie während geschrieben wird
      if (this.stift) return;
      this.schwung = { x: 0, y: 0 };
      this.finger.set(e.id, { x: e.clientX, y: e.clientY, zeit: e.zeit, vx: 0, vy: 0,
                              startX: e.clientX, startY: e.clientY, startZeit: e.zeit });
      return;
    }
    // Stift: schreiben bzw. radieren
    if (this.stift) this.abschliessen();  // falls ein Strich nicht sauber beendet wurde
    this.finger.clear();   // Handballen-Scrollen sofort beenden
    this.schwung = { x: 0, y: 0 };
    const p = this.zuDokument(e);

    if (this.werkzeug === 'radierer') {
      this.stift = { id: e.id, geloescht: [] };
      this.radieren(p);
    } else {
      const strich = { id: this.naechsteId++, breite: this.stiftBreite, farbe: this.stiftFarbe, punkte: [p.x, p.y, e.druck] };
      this.stift = { id: e.id, strich };
      this.punktZeichnen(strich, 0);
    }
  }

  bewegt(e) {
    if (this.ziehen) {
      if (e.id === this.ziehen.id) this.bildZiehen(this.zuDokument(e));
      return;
    }
    const f = this.finger.get(e.id);
    if (f) { this.fingerBewegt(e, f); return; }
    if (!this.stift || e.id !== this.stift.id) return;

    const p = this.zuDokument(e);
    if (this.stift.strich) {
      const pk = this.stift.strich.punkte;
      // Winzige Bewegungen überspringen
      const dx = p.x - pk[pk.length - 3], dy = p.y - pk[pk.length - 2];
      if (dx * dx + dy * dy < 0.25 / (this.zoom * this.zoom)) return;
      pk.push(p.x, p.y, e.druck);
      this.punktZeichnen(this.stift.strich, pk.length / 3 - 1);
    } else {
      this.radieren(p);
    }
  }

  fingerBewegt(e, f) {
    if (this.finger.size >= 2) {
      // Zwei Finger: zoomen und verschieben
      const [a, b] = [...this.finger.values()];
      const vorher = { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, abstand: Math.hypot(a.x - b.x, a.y - b.y) };
      f.x = e.clientX; f.y = e.clientY;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const abstand = Math.hypot(a.x - b.x, a.y - b.y);
      this.scrollenUm((vorher.mx - mx) / this.massstab, (vorher.my - my) / this.massstab);
      if (vorher.abstand > 0) this.zoomenUm(abstand / vorher.abstand, mx, my);
      return;
    }
    // Ein Finger: verschieben
    const dx = f.x - e.clientX, dy = f.y - e.clientY;
    const dt = Math.max(1, e.zeit - f.zeit);
    f.vx = dx / dt; f.vy = dy / dt;  // Pixel pro Millisekunde
    f.x = e.clientX; f.y = e.clientY; f.zeit = e.zeit;
    this.scrollenUm(dx / this.massstab, dy / this.massstab);
  }

  hoch(e) {
    if (this.ziehen) {
      if (e.id === this.ziehen.id) this.ziehenBeenden();
      return;
    }
    const f = this.finger.get(e.id);
    if (f) {
      const warAllein = this.finger.size === 1;
      this.finger.delete(e.id);
      // Kurzer Tipp ohne Bewegung auf ein Bild: Bild auswählen
      const weg = Math.hypot(e.clientX - f.startX, e.clientY - f.startY);
      if (warAllein && weg < 10 && e.zeit - f.startZeit < 300) {
        const p = this.zuDokument(e);
        // Zuerst Markierungen der Prüfung (z. B. roter Kasten), dann Bilder
        const rand = 8 / this.massstab;
        const m = this.markierungen.find((k) => k.status !== 'richtig' &&
          p.x > k.x1 - rand && p.x < k.x2 + rand && p.y > k.y1 - rand && p.y < k.y2 + rand);
        if (m && this.beiMarkierung) { this.beiMarkierung(m); return; }
        const bild = [...this.bilder].reverse().find((b) => this.bildTreffer(b, p));
        if (bild) { this.auswaehlen(bild); return; }
      }
      // Nachgleiten, wenn ein einzelner Finger schnell war
      if (warAllein) {
        this.schwung = { x: f.vx * 16 / this.massstab, y: f.vy * 16 / this.massstab };
        this.nachgleiten();
      }
      return;
    }
    if (this.stift && e.id === this.stift.id) this.abschliessen();
  }

  // Laufenden Strich bzw. Radiervorgang fertig machen
  abschliessen() {
    const s = this.stift;
    this.stift = null;
    if (s.strich) {
      // Letztes Stück bis zum Endpunkt zeichnen
      const n = s.strich.punkte.length / 3;
      if (n >= 2) this.punktZeichnen(s.strich, n);
      s.strich.box = rahmen(s.strich.punkte);
      this.striche.push(s.strich);
      this.aktionMerken({ typ: 'neu', striche: [s.strich] });
      this.markierungenBeiAenderung([s.strich]);
    } else if (s.geloescht.length) {
      this.aktionMerken({ typ: 'weg', striche: s.geloescht });
      this.markierungenBeiAenderung(s.geloescht);
    }
  }

  nachgleiten() {
    const v = this.schwung;
    if ((Math.abs(v.x) < 0.3 && Math.abs(v.y) < 0.3) || this.finger.size) return;
    this.scrollenUm(v.x, v.y);
    v.x *= 0.94; v.y *= 0.94;
    requestAnimationFrame(() => this.nachgleiten());
  }

  // Alle Striche entfernen, die der Radierer berührt
  radieren(p) {
    const r2 = RADIERER_RADIUS * RADIERER_RADIUS;
    const treffer = this.striche.filter((s) => {
      const b = s.box;
      if (p.x < b.x1 - RADIERER_RADIUS || p.x > b.x2 + RADIERER_RADIUS ||
          p.y < b.y1 - RADIERER_RADIUS || p.y > b.y2 + RADIERER_RADIUS) return false;
      for (let i = 0; i < s.punkte.length; i += 3) {
        const dx = s.punkte[i] - p.x, dy = s.punkte[i + 1] - p.y;
        if (dx * dx + dy * dy < r2) return true;
      }
      return false;
    });
    if (!treffer.length) return;
    this.striche = this.striche.filter((s) => !treffer.includes(s));
    this.stift.geloescht.push(...treffer);
    this.zeichnen();
  }

  // ----- Zurück / Vor / Leeren -----
  aktionMerken(aktion) {
    this.seiten = null;
    this.rueckgaengig.push(aktion);
    this.wiederholen = [];
    this.beiAenderung();
  }

  ausfuehren(aktion, rueckwaerts) {
    if (aktion.typ === 'aendern') {
      // Bild verschoben oder vergrößert: alte bzw. neue Lage wiederherstellen
      Object.assign(aktion.bild, rueckwaerts ? aktion.vorher : aktion.nachher);
      aktion.bild.box = bildRahmen(aktion.bild);
    } else {
      // "neu" rückwärts = entfernen; "weg" rückwärts = wieder einfügen
      const einfuegen = (aktion.typ === 'neu') !== rueckwaerts;
      const striche = aktion.striche || [], bilder = aktion.bilder || [];
      if (einfuegen) {
        this.striche.push(...striche);
        this.striche.sort((a, b) => a.id - b.id);
        this.bilder.push(...bilder);
      } else {
        this.striche = this.striche.filter((s) => !striche.includes(s));
        this.bilder = this.bilder.filter((b) => !bilder.includes(b));
        if (bilder.includes(this.auswahl)) this.auswahlAufheben();
      }
    }
    this.seiten = null;
    this.scrollenUm(0, 0);
    this.zeichnen();
    this.beiAenderung();
  }

  zurueck() {
    const a = this.rueckgaengig.pop();
    if (!a) return;
    this.wiederholen.push(a);
    this.ausfuehren(a, true);
  }

  vor() {
    const a = this.wiederholen.pop();
    if (!a) return;
    this.rueckgaengig.push(a);
    this.ausfuehren(a, false);
  }

  leeren() {
    if (!this.striche.length && !this.bilder.length) return;
    const striche = this.striche, bilder = this.bilder;
    this.auswahlAufheben();
    this.striche = [];
    this.bilder = [];
    this.scrollY = -this.obenFrei / this.massstab;
    this.zeichnen();
    this.aktionMerken({ typ: 'weg', striche, bilder });
  }

  // ----- Bilder -----
  // Neues Bild einfügen: mittig im sichtbaren Bereich, nicht seitenfüllend
  bildEinfuegen(id, daten, img) {
    const verhaeltnis = img.naturalHeight / img.naturalWidth;
    // Bildschirmfotos sind doppelt so viele Pixel wie Punkte -> durch 2
    let b = Math.min(DOK_BREITE * 0.6, img.naturalWidth / 2, this.sichtBreite * 0.8);
    b = Math.max(b, Math.min(200, DOK_BREITE * 0.6));
    const h = b * verhaeltnis;
    const x = this.scrollX + (this.sichtBreite - b) / 2;
    const y = Math.max(0, this.scrollY) + (this.obenFrei + 20) / this.massstab;
    const bild = { id, x, y, b, h, daten, img };
    bild.box = bildRahmen(bild);
    this.bilder.push(bild);
    this.aktionMerken({ typ: 'neu', bilder: [bild] });
    this.auswaehlen(bild);
  }

  // Gespeicherte Bilder beim Start wieder einsetzen
  bilderSetzen(liste) {
    this.bilder = liste.map((b) => ({ ...b, box: bildRahmen(b) }));
    this.seiten = null;
    this.zeichnen();
  }

  // Liegt p auf dem Bild? 'groesse' = auf dem Griff, 'schieben' = im Bild
  bildTreffer(b, p) {
    const g = GRIFF / this.massstab;
    if (Math.hypot(p.x - (b.x + b.b), p.y - (b.y + b.h)) < g) return 'groesse';
    if (p.x >= b.x && p.x <= b.x + b.b && p.y >= b.y && p.y <= b.y + b.h) return 'schieben';
    return null;
  }

  bildZiehen(p) {
    const z = this.ziehen, b = this.auswahl, v = z.vorher;
    if (z.art === 'schieben') {
      b.x = v.x + p.x - z.start.x;
      b.y = Math.max(0, v.y + p.y - z.start.y);
    } else {
      // Größe ändern, Seitenverhältnis bleibt gleich
      b.b = Math.max(MIN_BILD, v.b + p.x - z.start.x);
      b.h = b.b * (v.h / v.b);
    }
    b.box = bildRahmen(b);
    this.neuZeichnenBald();
  }

  ziehenBeenden() {
    const z = this.ziehen, b = this.auswahl;
    this.ziehen = null;
    const nachher = { x: b.x, y: b.y, b: b.b, h: b.h };
    if (JSON.stringify(nachher) !== JSON.stringify(z.vorher)) {
      this.aktionMerken({ typ: 'aendern', bild: b, vorher: z.vorher, nachher });
    }
    this.zeichnen();
  }

  auswaehlen(bild) {
    this.auswahl = bild;
    if (this.beiAuswahl) this.beiAuswahl(true);
    this.zeichnen();
  }

  auswahlAufheben() {
    if (!this.auswahl) return;
    this.auswahl = null;
    this.ziehen = null;
    if (this.beiAuswahl) this.beiAuswahl(false);
    this.zeichnen();
  }

  bildLoeschen() {
    const b = this.auswahl;
    if (!b) return;
    this.auswahlAufheben();
    this.bilder = this.bilder.filter((x) => x !== b);
    this.zeichnen();
    this.aktionMerken({ typ: 'weg', bilder: [b] });
  }

  // ----- Speichern und Laden (als einfache Liste) -----
  alsDaten() {
    // Auf eine Nachkommastelle runden, damit es klein bleibt
    // b = Stiftstärke, f = Farbe, p = Punkte
    return this.striche.map((s) => ({ b: s.breite, f: s.farbe, p: s.punkte.map((z) => Math.round(z * 10) / 10) }));
  }

  // Lage der Bilder zum Speichern (die Bilddateien selbst speichert bilder.js)
  bilderDaten() {
    return this.bilder.map((b) => ({ id: b.id, x: b.x, y: b.y, b: b.b, h: b.h }));
  }

  ausDaten(daten) {
    this.striche = daten.map((d, i) => {
      // Ältere Speicherstände waren nur eine Liste von Punkten
      const punkte = Array.isArray(d) ? d : d.p;
      const breite = Array.isArray(d) ? 2.4 : d.b;   // ganz alte Speicherstände
      const farbe = (!Array.isArray(d) && d.f) || 'schwarz';
      return { id: i + 1, breite, farbe, punkte, box: rahmen(punkte) };
    });
    this.naechsteId = this.striche.length + 1;
    this.seiten = null;
    this.scrollenUm(0, 0);
    this.zeichnen();
  }

  // ----- Prüfen -----
  // Bild der Rechnung für Gemini: weißer Hintergrund, ohne Karos, nur der beschriebene Bereich
  // Bild für Gemini. nurNeu: nur die neuen Striche (plus etwas darüber als
  // Zusammenhang); die Aufgabenstellung kommt dann als zweites Bild mit.
  // Ergebnis: { base64, bereich, grenze, kontext, striche } oder { nichtsNeu: true } oder null
  bildFuerPruefung(nurNeu = false) {
    const alles = [...this.striche, ...this.bilder];
    if (!alles.length) return null;
    let y1 = Math.max(0, Math.min(...alles.map((x) => x.box.y1)) - 20);
    let y2 = Math.max(...alles.map((x) => x.box.y2)) + 20;
    let grenze = null;   // ab hier ist es neu (Dokument-Koordinate)
    let kontext = null;  // zweites Bild: die Aufgabenstellung

    const neu = this.striche.filter((s) => !this.geprueft.has(s));
    // Nur Neues, wenn noch geprüfte Striche auf der Seite sind
    const alteDa = this.striche.some((s) => this.geprueft.has(s));
    if (nurNeu && alteDa) {
      if (!neu.length) return { nichtsNeu: true };
      const ny1 = Math.min(...neu.map((s) => s.box.y1));
      const ny2 = Math.max(...neu.map((s) => s.box.y2));
      grenze = ny1 - 10;
      y1 = Math.max(y1, ny1 - KONTEXT_HOEHE);
      y2 = ny2 + 20;
      // Eingefügte Bilder (Aufgabe), die nicht ganz im Ausschnitt liegen, extra mitschicken
      const aussen = this.bilder.filter((b) => b.box.y1 < y1 || b.box.y2 > y2);
      if (aussen.length) kontext = this.ausschnittBild(aussen, [], null);
    }
    const base64 = this.ausschnittBild(this.bilder, this.striche, { y1, y2, grenze });
    return { base64, bereich: { y1, y2 }, grenze, kontext, striche: [...this.striche] };
  }

  // Bilder und Striche in ein JPEG zeichnen (weiß, ohne Karos), 1200 Pixel breit.
  // b = { y1, y2, grenze } oder null (dann so hoch wie die Bilder)
  ausschnittBild(bilder, striche, b) {
    const y1 = b ? b.y1 : Math.min(...bilder.map((x) => x.box.y1)) - 10;
    const y2 = b ? b.y2 : Math.max(...bilder.map((x) => x.box.y2)) + 10;
    // sehr lange Ausschnitte werden verkleinert (höchstens 4000 hoch)
    const f = Math.min(1.2, 4000 / (y2 - y1));
    const c = document.createElement('canvas');
    c.width = Math.round(DOK_BREITE * f);
    c.height = Math.round((y2 - y1) * f);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(f, 0, 0, f, 0, -y1 * f);
    for (const x of bilder) ctx.drawImage(x.img, x.x, x.y, x.b, x.h);
    // Striche mit derselben Zeichen-Methode wie auf dem Bildschirm
    const bildschirm = this.ctx;
    this.ctx = ctx;
    for (const s of striche) this.strichZeichnen(s);
    this.ctx = bildschirm;
    // Graue gestrichelte Linie: darüber ist schon geprüft
    if (b && b.grenze !== null && b.grenze > y1 + 10) {
      ctx.strokeStyle = '#9AA3B2';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(0, b.grenze);
      ctx.lineTo(DOK_BREITE, b.grenze);
      ctx.stroke();
    }
    return c.toDataURL('image/jpeg', 0.85).split(',')[1];
  }

  // Nach erfolgreicher Prüfung: diese Striche gelten als geprüft
  alsGeprueftMerken(striche) {
    for (const s of striche) this.geprueft.add(s);
  }

  // Alles wieder als ungeprüft ansehen (z. B. „Ganze Seite prüfen“)
  geprueftVergessen() {
    this.geprueft.clear();
  }

  // Ergebnis von Gemini auf die Seite legen. box_2d = [ymin, xmin, ymax, xmax] von 0 bis 1000
  // anhaengen: alte Markierungen behalten; grenze: nur Markierungen darunter übernehmen
  markierungenSetzen(schritte, bereich, anhaengen = false, grenze = null) {
    const hoehe = bereich.y2 - bereich.y1;
    const neue = (schritte || [])
      .filter((s) => Array.isArray(s.box_2d) && s.box_2d.length === 4)
      .map((s) => {
        const [ymin, xmin, ymax, xmax] = s.box_2d;
        return {
          ...s,
          x1: (xmin / 1000) * DOK_BREITE, x2: (xmax / 1000) * DOK_BREITE,
          y1: bereich.y1 + (ymin / 1000) * hoehe, y2: bereich.y1 + (ymax / 1000) * hoehe,
        };
      })
      .filter((m) => grenze === null || (m.y1 + m.y2) / 2 > grenze);
    this.markierungen = anhaengen ? [...this.markierungen, ...neue] : neue;
    this.zeichnen();
    return neue;
  }

  markierungenLoeschen() {
    this.markierungen = [];
    this.aktiveMarkierung = null;
    this.zeichnen();
  }

  // Angetippte Markierung hervorheben (null = keine)
  markierungAktivieren(m) {
    this.aktiveMarkierung = m;
    this.zeichnen();
  }

  // Wird an einer markierten Stelle geschrieben oder radiert,
  // verschwindet die Markierung dort (sie passt ja nicht mehr)
  markierungenBeiAenderung(striche) {
    const rand = 4;  // etwas Spielraum in Dokument-Einheiten
    const beruehrt = (m) => striche.some((s) => s.box &&
      s.box.x1 < m.x2 + rand && s.box.x2 > m.x1 - rand &&
      s.box.y1 < m.y2 + rand && s.box.y2 > m.y1 - rand);
    const weg = this.markierungen.filter(beruehrt);
    if (!weg.length) return;
    this.markierungen = this.markierungen.filter((m) => !weg.includes(m));
    if (weg.includes(this.aktiveMarkierung)) this.aktiveMarkierung = null;
    this.zeichnen();
    if (this.beiMarkierungWeg) this.beiMarkierungWeg(weg, this.markierungen);
  }

  markierungenZeichnen() {
    const ctx = this.ctx, px = 1 / this.massstab;  // 1 Bildschirm-Pixel
    for (const m of this.markierungen) {
      const farbe = this.farbe[m.status] || this.farbe.unklar;
      ctx.strokeStyle = farbe;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (m.status === 'richtig') {
        // Grüner Haken rechts neben der Zeile
        const g = 14 * px, x = Math.min(m.x2 + 10 * px, DOK_BREITE - 2 * g), y = (m.y1 + m.y2) / 2;
        ctx.lineWidth = 3 * px;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + g * 0.4, y + g * 0.45);
        ctx.lineTo(x + g, y - g * 0.55);
        ctx.stroke();
      } else {
        // Kasten um die Stelle; Folgefehler und Unklares gestrichelt.
        // Der angetippte Kasten wird dicker, kräftiger gefüllt und bekommt einen Schein.
        const aktiv = m === this.aktiveMarkierung;
        const r = (aktiv ? 6 : 4) * px;
        if (aktiv) {
          ctx.save();
          ctx.lineWidth = 10 * px;
          ctx.strokeStyle = farbe + '33';
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.roundRect(m.x1 - r, m.y1 - r, m.x2 - m.x1 + 2 * r, m.y2 - m.y1 + 2 * r, 8 * px);
          ctx.stroke();
          ctx.restore();
        }
        ctx.lineWidth = (aktiv ? 4 : 2.5) * px;
        ctx.setLineDash(m.status === 'fehler' ? [] : [6 * px, 4 * px]);
        ctx.fillStyle = farbe + (aktiv ? '2E' : '14');  // zarte Füllung, angetippt kräftiger
        ctx.beginPath();
        ctx.roundRect(m.x1 - r, m.y1 - r, m.x2 - m.x1 + 2 * r, m.y2 - m.y1 + 2 * r, (aktiv ? 8 : 6) * px);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }

  // ----- Zeichnen -----
  neuZeichnenBald() {
    if (this.geplant) return;
    this.geplant = true;
    requestAnimationFrame(() => { this.geplant = false; this.zeichnen(); });
  }

  // Umrechnung Dokument -> Canvas-Pixel einstellen
  transformSetzen() {
    const f = this.massstab * this.dpr;
    this.ctx.setTransform(f, 0, 0, f, -this.scrollX * f, -this.scrollY * f);
  }

  zeichnen() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.farbe.hintergrund;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.transformSetzen();

    // Papier (beginnt bei y = 0)
    ctx.fillStyle = this.farbe.papier;
    ctx.fillRect(0, 0, DOK_BREITE, this.scrollY + this.sichtHoehe + 10);

    // Karopapier, nur im sichtbaren Bereich
    const oben = Math.max(0, this.scrollY), unten = this.scrollY + this.sichtHoehe;
    const links = this.scrollX, rechts = this.scrollX + this.sichtBreite;
    ctx.strokeStyle = this.farbe.karo;
    ctx.lineWidth = 1 / this.massstab;  // immer 1 Bildschirm-Pixel
    ctx.beginPath();
    for (let x = KARO; x < DOK_BREITE; x += KARO) {
      ctx.moveTo(x, oben); ctx.lineTo(x, unten);
    }
    for (let y = Math.ceil(oben / KARO) * KARO; y < unten; y += KARO) {
      ctx.moveTo(0, y); ctx.lineTo(DOK_BREITE, y);
    }
    ctx.stroke();

    // Bilder (unter der Schrift)
    for (const b of this.bilder) {
      if (b.box.y2 < oben || b.box.y1 > unten) continue;
      if (b.img.complete) ctx.drawImage(b.img, b.x, b.y, b.b, b.h);
    }

    // Gestrichelte Linien: hier endet beim Export eine A4-Seite
    ctx.strokeStyle = this.farbe.seitenlinie;
    ctx.lineWidth = 1.5 / this.massstab;
    ctx.setLineDash([10 / this.massstab, 7 / this.massstab]);
    ctx.beginPath();
    for (const y of this.seitenGrenzen()) {
      if (y < oben || y > unten) continue;
      ctx.moveTo(0, y); ctx.lineTo(DOK_BREITE, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Striche, nur die sichtbaren
    for (const s of this.striche) {
      if (s.box.y2 < oben - 10 || s.box.y1 > unten + 10 ||
          s.box.x2 < links - 10 || s.box.x1 > rechts + 10) continue;
      this.strichZeichnen(s);
    }
    if (this.stift && this.stift.strich) this.strichZeichnen(this.stift.strich);

    // Ergebnis der Prüfung
    if (this.markierungen.length) this.markierungenZeichnen();

    // Ausgewähltes Bild: Rahmen und runder Griff unten rechts
    const a = this.auswahl;
    if (a) {
      ctx.strokeStyle = this.farbe.akzent;
      ctx.lineWidth = 2 / this.massstab;
      ctx.strokeRect(a.x, a.y, a.b, a.h);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(a.x + a.b, a.y + a.h, 9 / this.massstab, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // A4-Aufteilung (nur neu berechnen, wenn sich etwas geändert hat)
  seitenListe() {
    if (!this.seiten) this.seiten = seitenAufteilen([...this.striche, ...this.bilder]);
    return this.seiten;
  }

  // Alle Seitenenden bis zum Ende des Dokuments
  seitenGrenzen() {
    const grenzen = this.seitenListe().map((s) => s[1]);
    let y = grenzen[grenzen.length - 1];
    const bis = this.dokumentHoehe();
    while (y + SEITEN_HOEHE < bis) { y += SEITEN_HOEHE; grenzen.push(y); }
    return grenzen;
  }

  strichZeichnen(s) {
    const n = s.punkte.length / 3;
    // Stück 0 = Anfangspunkt, Stücke 1 bis n-1 = Kurven, Stück n = Ende
    for (let i = 0; i <= (n >= 2 ? n : 0); i++) this.punktZeichnen(s, i, true);
  }

  // Zeichnet Stück i eines Strichs (beim Schreiben immer das neueste Stück)
  punktZeichnen(s, i, transformIstGesetzt = false) {
    const ctx = this.ctx, pk = s.punkte;
    if (!transformIstGesetzt) this.transformSetzen();
    const k = kurvenStueck(pk, i);
    const breite = s.breite * (0.8 + k.d * 0.4);  // auch leichter Druck gibt eine gut sichtbare Linie
    if (i === 0) {
      // Erster Punkt als kleiner gefüllter Kreis (sonst fehlen i-Punkte)
      ctx.fillStyle = this.farbe.tinten[s.farbe];
      ctx.beginPath();
      ctx.arc(k.bx, k.by, breite / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.strokeStyle = this.farbe.tinten[s.farbe];
    ctx.lineCap = 'round';
    ctx.lineWidth = breite;
    ctx.beginPath();
    ctx.moveTo(k.ax, k.ay);
    ctx.quadraticCurveTo(k.cx, k.cy, k.bx, k.by);
    ctx.stroke();
  }
}

// Weiche Kurven: Statt die Punkte mit geraden Linien zu verbinden, geht jedes
// Stück von der Mitte zwischen zwei Punkten zur nächsten Mitte und biegt sich
// dabei zum Punkt dazwischen hin. So entstehen keine Ecken.
// Gibt Start (a), Biegepunkt (c), Ende (b) und Druck (d) von Stück i zurück.
export function kurvenStueck(pk, i) {
  const n = pk.length / 3;
  const px = (j) => pk[j * 3], py = (j) => pk[j * 3 + 1];
  const mx = (j) => (px(j) + px(j + 1)) / 2, my = (j) => (py(j) + py(j + 1)) / 2;
  if (i === 0) {
    return { ax: px(0), ay: py(0), cx: px(0), cy: py(0), bx: px(0), by: py(0), d: pk[2] };
  }
  if (i >= n) {
    // Ende: gerade von der letzten Mitte bis zum letzten Punkt
    const ax = mx(n - 2), ay = my(n - 2);
    return { ax, ay, cx: ax, cy: ay, bx: px(n - 1), by: py(n - 1), d: pk[(n - 1) * 3 + 2] };
  }
  const ax = i === 1 ? px(0) : mx(i - 2), ay = i === 1 ? py(0) : my(i - 2);
  return { ax, ay, cx: px(i - 1), cy: py(i - 1), bx: mx(i - 1), by: my(i - 1), d: pk[i * 3 + 2] };
}

// Umgebendes Rechteck eines Bildes
function bildRahmen(b) {
  return { x1: b.x, y1: b.y, x2: b.x + b.b, y2: b.y + b.h };
}

// Umgebendes Rechteck eines Strichs (für schnelles Radieren und Zeichnen)
function rahmen(pk) {
  const b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  for (let i = 0; i < pk.length; i += 3) {
    b.x1 = Math.min(b.x1, pk[i]); b.x2 = Math.max(b.x2, pk[i]);
    b.y1 = Math.min(b.y1, pk[i + 1]); b.y2 = Math.max(b.y2, pk[i + 1]);
  }
  return b;
}
