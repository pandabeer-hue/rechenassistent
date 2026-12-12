// Bilder: aus Zwischenablage oder Dateien holen, PDF-Seiten umwandeln,
// und dauerhaft im Browser speichern (IndexedDB, dort ist viel mehr Platz
// als im normalen Speicher).

const PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs';
const MAX_PIXEL = 2000;  // größere Bilder werden verkleinert (spart Speicher)

// ----- Bild vorbereiten -----
// Macht aus einer Datei/einem Blob ein geladenes Bild + Bilddaten als Text.
export async function bildVorbereiten(blob) {
  const img = await bildLaden(URL.createObjectURL(blob));
  const faktor = Math.min(1, MAX_PIXEL / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * faktor);
  c.height = Math.round(img.naturalHeight * faktor);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';                 // durchsichtige Stellen weiß machen
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  // Fotos als JPEG (klein), Bildschirmfotos und Ausschnitte als PNG (scharf)
  const daten = blob.type === 'image/jpeg' ? c.toDataURL('image/jpeg', 0.9) : c.toDataURL('image/png');
  return { daten, img: await bildLaden(daten) };
}

export function bildLaden(src) {
  return new Promise((fertig, fehler) => {
    const img = new Image();
    img.onload = () => fertig(img);
    img.onerror = () => fehler(new Error('Das Bild konnte nicht gelesen werden.'));
    img.src = src;
  });
}

// ----- Quelle 1: Zwischenablage -----
export async function ausZwischenablage() {
  if (!navigator.clipboard || !navigator.clipboard.read) {
    throw new Error('Dieser Browser erlaubt kein Einfügen aus der Zwischenablage.');
  }
  // Das iPad zeigt hier eine kleine „Einfügen“-Blase, die man antippen muss
  const eintraege = await navigator.clipboard.read();
  for (const eintrag of eintraege) {
    const typ = eintrag.types.find((t) => t.startsWith('image/'));
    if (typ) return eintrag.getType(typ);
  }
  throw new Error('In der Zwischenablage ist kein Bild. Kopiere zuerst einen Ausschnitt oder ein Bild.');
}

// ----- Quelle 2: Datei (Bild oder PDF) -----
// Gibt einen Bild-Blob zurück. Bei PDFs wird eine Seite in ein Bild umgewandelt.
export async function ausDatei(datei) {
  if (datei.type.startsWith('image/')) return datei;
  if (datei.type === 'application/pdf' || datei.name.toLowerCase().endsWith('.pdf')) {
    return pdfSeiteAlsBild(datei);
  }
  throw new Error('Diese Datei ist weder ein Bild noch ein PDF.');
}

async function pdfSeiteAlsBild(datei) {
  const pdfjs = await import(PDFJS_URL);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const pdf = await pdfjs.getDocument({ data: await datei.arrayBuffer() }).promise;

  // Bei mehreren Seiten nachfragen, welche
  let nr = 1;
  if (pdf.numPages > 1) {
    const antwort = prompt(`Das PDF hat ${pdf.numPages} Seiten. Welche Seite einfügen?`, '1');
    if (antwort === null) return null;  // abgebrochen
    nr = Math.min(pdf.numPages, Math.max(1, parseInt(antwort, 10) || 1));
  }

  const seite = await pdf.getPage(nr);
  const ansicht = seite.getViewport({ scale: 2 });  // doppelte Auflösung, damit es scharf bleibt
  const c = document.createElement('canvas');
  c.width = Math.round(ansicht.width);
  c.height = Math.round(ansicht.height);
  await seite.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: ansicht }).promise;
  return new Promise((fertig) => c.toBlob(fertig, 'image/png'));
}

// ----- Dauerhaft speichern (IndexedDB) -----
let dbVersprechen = null;
function db() {
  if (!dbVersprechen) {
    dbVersprechen = new Promise((fertig, fehler) => {
      const anfrage = indexedDB.open('rechenassistent', 1);
      anfrage.onupgradeneeded = () => anfrage.result.createObjectStore('bilder');
      anfrage.onsuccess = () => fertig(anfrage.result);
      anfrage.onerror = () => fehler(anfrage.error);
    });
  }
  return dbVersprechen;
}

function speicher(modus, arbeit) {
  return db().then((d) => new Promise((fertig, fehler) => {
    const tx = d.transaction('bilder', modus);
    const ergebnis = arbeit(tx.objectStore('bilder'));
    tx.oncomplete = () => fertig(ergebnis && ergebnis.result);
    tx.onerror = () => fehler(tx.error);
  }));
}

export function bildSpeichern(id, daten) {
  return speicher('readwrite', (s) => s.put(daten, id));
}

// Lädt alle Bilder, deren Lage gespeichert ist; löscht nicht mehr benutzte
export async function bilderLaden(lagen) {
  const ids = new Set(lagen.map((l) => l.id));
  const alleIds = await speicher('readonly', (s) => s.getAllKeys());
  await speicher('readwrite', (s) => { for (const id of alleIds) if (!ids.has(id)) s.delete(id); });

  const liste = [];
  for (const lage of lagen) {
    const daten = await speicher('readonly', (s) => s.get(lage.id));
    if (!daten) continue;
    liste.push({ ...lage, daten, img: await bildLaden(daten) });
  }
  return liste;
}

export function neueBildId() {
  return 'bild-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
}
