// Die Schreibfläche: Apple Pencil schreibt, Finger scrollt.
//
// Alle Striche werden in "Dokument-Einheiten" gespeichert: Die Seite ist
// immer 1000 Einheiten breit, egal ob das iPad hoch- oder quer gehalten wird.
// Ein Strich ist { id, punkte: [x, y, druck, x, y, druck, ...] }.

export const DOK_BREITE = 1000;
const KARO = 25;              // Kästchengröße des Karopapiers
const STIFT_BREITE = 2.4;     // Grundbreite des Stifts
const RADIERER_RADIUS = 14;   // so nah muss der Radierer an einen Strich
const MIN_HOEHE = 2000;       // Mindesthöhe des Dokuments
const PLATZ_UNTEN = 1200;     // so viel Platz bleibt unter dem letzten Strich

export class Leinwand {
  constructor(canvas, beiAenderung) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.beiAenderung = beiAenderung; // wird nach jeder Änderung aufgerufen

    this.striche = [];      // alle Striche, nach id sortiert
    this.naechsteId = 1;
    this.rueckgaengig = []; // Stapel für "Zurück"
    this.wiederholen = [];  // Stapel für "Vor"
    this.werkzeug = 'stift';

    this.scrollY = 0;       // wie weit nach unten gescrollt ist (Dokument-Einheiten)
    this.stift = null;      // laufende Eingabe mit dem Stift
    this.finger = null;     // laufendes Scrollen mit dem Finger
    this.schwung = 0;       // Geschwindigkeit nach dem Loslassen (Nachgleiten)

    this.farbenLesen();
    this.groesseAnpassen();
    new ResizeObserver(() => this.groesseAnpassen()).observe(canvas);

    canvas.addEventListener('pointerdown', (e) => this.runter(e));
    canvas.addEventListener('pointermove', (e) => this.bewegt(e));
    canvas.addEventListener('pointerup', (e) => this.hoch(e));
    canvas.addEventListener('pointercancel', (e) => this.hoch(e));
    // Scrollen mit Mausrad/Trackpad (zum Testen am Computer)
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.scrollenUm(e.deltaY / this.massstab);
    }, { passive: false });
  }

  // ----- Farben aus den CSS-Variablen holen -----
  farbenLesen() {
    const css = getComputedStyle(document.documentElement);
    this.farbe = {
      papier: css.getPropertyValue('--papier').trim(),
      tinte: css.getPropertyValue('--tinte').trim(),
      karo: css.getPropertyValue('--karo').trim(),
    };
  }

  // ----- Größe und Umrechnung -----
  groesseAnpassen() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.massstab = r.width / DOK_BREITE;          // Bildschirm-Pixel pro Einheit
    this.sichtHoehe = r.height / this.massstab;    // sichtbare Höhe in Einheiten
    this.scrollenUm(0);
    this.zeichnen();
  }

  // Bildschirm-Position -> Dokument-Position
  zuDokument(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / this.massstab,
      y: (e.clientY - r.top) / this.massstab + this.scrollY,
    };
  }

  dokumentHoehe() {
    let unten = 0;
    for (const s of this.striche) unten = Math.max(unten, s.box.y2);
    return Math.max(MIN_HOEHE, unten + PLATZ_UNTEN);
  }

  scrollenUm(dy) {
    const max = Math.max(0, this.dokumentHoehe() - this.sichtHoehe);
    this.scrollY = Math.min(max, Math.max(0, this.scrollY + dy));
    this.neuZeichnenBald();
  }

  // ----- Eingabe -----
  runter(e) {
    if (e.pointerType === 'touch') {
      // Finger: nur scrollen, und nur wenn gerade nicht geschrieben wird
      if (this.stift || this.finger) return;
      this.schwung = 0;
      this.finger = { id: e.pointerId, y: e.clientY, zeit: e.timeStamp, tempo: 0 };
      return;
    }
    // Stift (oder Maus): schreiben bzw. radieren
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.finger = null;   // Handballen-Scrollen sofort beenden
    this.schwung = 0;
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.zuDokument(e);

    if (this.werkzeug === 'radierer') {
      this.stift = { id: e.pointerId, geloescht: [] };
      this.radieren(p);
    } else {
      const strich = { id: this.naechsteId++, punkte: [p.x, p.y, druck(e)] };
      this.stift = { id: e.pointerId, strich };
      this.punktZeichnen(strich, 0);
    }
  }

  bewegt(e) {
    if (this.finger && e.pointerId === this.finger.id) {
      const dy = this.finger.y - e.clientY;
      const dt = Math.max(1, e.timeStamp - this.finger.zeit);
      this.finger.tempo = dy / dt;  // Pixel pro Millisekunde
      this.finger.y = e.clientY;
      this.finger.zeit = e.timeStamp;
      this.scrollenUm(dy / this.massstab);
      return;
    }
    if (!this.stift || e.pointerId !== this.stift.id) return;

    // Zwischenpunkte nutzen, falls der Browser sie liefert (glattere Linien)
    const ereignisse = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (ereignisse.length ? ereignisse : [e])) {
      const p = this.zuDokument(ev);
      if (this.stift.strich) {
        const pk = this.stift.strich.punkte;
        // Winzige Bewegungen überspringen
        const dx = p.x - pk[pk.length - 3], dy = p.y - pk[pk.length - 2];
        if (dx * dx + dy * dy < 0.25) continue;
        pk.push(p.x, p.y, druck(ev));
        this.punktZeichnen(this.stift.strich, pk.length / 3 - 1);
      } else {
        this.radieren(p);
      }
    }
  }

  hoch(e) {
    if (this.finger && e.pointerId === this.finger.id) {
      // Nachgleiten, wenn der Finger schnell war
      this.schwung = this.finger.tempo * 16 / this.massstab;
      this.finger = null;
      this.nachgleiten();
      return;
    }
    if (!this.stift || e.pointerId !== this.stift.id) return;
    const s = this.stift;
    this.stift = null;

    if (s.strich) {
      s.strich.box = rahmen(s.strich.punkte);
      this.striche.push(s.strich);
      this.aktionMerken({ typ: 'neu', striche: [s.strich] });
    } else if (s.geloescht.length) {
      this.aktionMerken({ typ: 'weg', striche: s.geloescht });
    }
  }

  nachgleiten() {
    if (Math.abs(this.schwung) < 0.3 || this.finger) return;
    this.scrollenUm(this.schwung);
    this.schwung *= 0.94;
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
    this.rueckgaengig.push(aktion);
    this.wiederholen = [];
    this.beiAenderung();
  }

  ausfuehren(aktion, rueckwaerts) {
    // "neu" rückwärts = entfernen; "weg" rückwärts = wieder einfügen
    const einfuegen = (aktion.typ === 'neu') !== rueckwaerts;
    if (einfuegen) {
      this.striche.push(...aktion.striche);
      this.striche.sort((a, b) => a.id - b.id);
    } else {
      this.striche = this.striche.filter((s) => !aktion.striche.includes(s));
    }
    this.scrollenUm(0);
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
    if (!this.striche.length) return;
    const alle = this.striche;
    this.striche = [];
    this.scrollY = 0;
    this.zeichnen();
    this.aktionMerken({ typ: 'weg', striche: alle });
  }

  // ----- Speichern und Laden (als einfache Liste) -----
  alsDaten() {
    // Auf eine Nachkommastelle runden, damit es klein bleibt
    return this.striche.map((s) => s.punkte.map((z) => Math.round(z * 10) / 10));
  }

  ausDaten(daten) {
    this.striche = daten.map((punkte, i) => ({ id: i + 1, punkte, box: rahmen(punkte) }));
    this.naechsteId = this.striche.length + 1;
    this.scrollenUm(0);
    this.zeichnen();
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
    this.ctx.setTransform(f, 0, 0, f, 0, -this.scrollY * f);
  }

  zeichnen() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.farbe.papier;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.transformSetzen();

    // Karopapier, nur im sichtbaren Bereich
    const oben = this.scrollY, unten = this.scrollY + this.sichtHoehe;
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

    // Striche, nur die sichtbaren
    for (const s of this.striche) {
      if (s.box.y2 < oben - 10 || s.box.y1 > unten + 10) continue;
      this.strichZeichnen(s);
    }
    if (this.stift && this.stift.strich) this.strichZeichnen(this.stift.strich);
  }

  strichZeichnen(s) {
    for (let i = 0; i < s.punkte.length / 3; i++) this.punktZeichnen(s, i, true);
  }

  // Zeichnet das Stück vom vorigen Punkt bis Punkt i
  punktZeichnen(s, i, transformIstGesetzt = false) {
    const ctx = this.ctx, pk = s.punkte;
    if (!transformIstGesetzt) this.transformSetzen();
    const x = pk[i * 3], y = pk[i * 3 + 1], d = pk[i * 3 + 2];
    const vx = i > 0 ? pk[i * 3 - 3] : x, vy = i > 0 ? pk[i * 3 - 2] : y;
    ctx.strokeStyle = this.farbe.tinte;
    ctx.lineCap = 'round';
    ctx.lineWidth = STIFT_BREITE * (0.6 + d * 0.8);
    ctx.beginPath();
    ctx.moveTo(vx, vy);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
}

// Druck des Stifts (0 bis 1). Maus/unbekannt: mittlerer Wert.
function druck(e) {
  return e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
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
