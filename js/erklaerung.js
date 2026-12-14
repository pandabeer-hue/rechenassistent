// Erklärung in Stufen: Tippen auf einen Kasten öffnet diese Karte.
// Stufe 1 Denkanstoß → Stufe 2 Übung → Lösung der Übung → Stufe 3 ganze Erklärung.
// Alles steht schon in der Antwort von Gemini, es kostet also keine weitere Anfrage.
//
// Übung, Lösung und Erklärung bestehen aus „Bausteinen“ (art: text, formel,
// schritt, merke, vergleich), damit sie anschaulich dargestellt werden können.

const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/';

// Farben für Hervorhebungen in Formeln: \rot{…}, \gruen{…}, \blau{…}, \orange{…}
// und \luecke für eine Lücke zum Ausfüllen
const MAKROS = {
  '\\rot': '\\textcolor{##D93030}{#1}',
  '\\gruen': '\\textcolor{##138A4E}{#1}',
  '\\blau': '\\textcolor{##1F5BD8}{#1}',
  '\\orange': '\\textcolor{##E07A12}{#1}',
  '\\luecke': '\\boxed{\\textcolor{#8A93A3}{\\,?\\,}}',
};

let katexLaden = null;
function katexHolen() {
  katexLaden ??= Promise.all([import(KATEX + 'katex.mjs'), import(KATEX + 'contrib/auto-render.mjs')])
    .then(([k, a]) => ({ katex: k.default, autoRender: a.default }))
    .catch((f) => { katexLaden = null; throw f; });
  return katexLaden;
}

// Gemini schreibt Formeln nicht immer gleich: hier vereinheitlichen
function aufraeumen(text) {
  return String(text || '')
    // Kaputte Rückstriche reparieren: im JSON wird aus "\blau" sonst ein
    // Steuerzeichen + "lau" (\b, \f, \t, \r, \n sind dort Sonderzeichen)
    .replace(/\u0008/g, '\\b')
    .replace(/\u000C/g, '\\f')
    .replace(/\t(?=[a-zA-Z])/g, '\\t')
    .replace(/\r(?=[a-zA-Z])/g, '\\r')
    .replace(/\n(?=(eq|abla|u|ot|leq|geq|eg|i|mid|exists|subseteq|ewline)(?![a-zA-Z]))/g, '\\n')
    .replace(/\\\\(?=[a-zA-Z{}_])/g, '\\')     // doppelte Backslashes vor Befehlen
    .replace(/\\\[([\s\S]*?)\\\]/g, '$$$$$1$$$$') // \[ … \]  ->  $$ … $$
    .replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$');    // \( … \)  ->  $ … $
}

// Für normalen Text: Formel-Befehle, die ohne $…$ dastehen (z. B. \gruen{1}),
// in $…$ einpacken, damit sie als Formel gesetzt werden
const NACKTER_BEFEHL = /\\[a-zA-Z]+(?:\s*\{(?:[^{}]|\{[^{}]*\})*\})*/g;
function textAufraeumen(text) {
  return aufraeumen(text)
    .split(/(\$\$[\s\S]*?\$\$|\$[^$]*\$)/)   // Teile in $…$ bleiben, wie sie sind
    .map((teil, i) => (i % 2 ? teil : teil.replace(NACKTER_BEFEHL, (b) => `$${b}$`)))
    .join('');
}

// Formel-Text ohne $-Zeichen drumherum
function formelSauber(text) {
  return aufraeumen(text).trim().replace(/^\$+|\$+$/g, '').trim();
}

// Alle Formeln in einem Element setzen (sobald KaTeX geladen ist)
async function formelnSetzen(element) {
  try {
    const { katex, autoRender } = await katexHolen();
    for (const f of element.querySelectorAll('[data-formel]')) {
      katex.render(f.dataset.formel, f, { displayMode: true, throwOnError: false, macros: { ...MAKROS } });
    }
    autoRender(element, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
      ],
      ignoredClasses: ['formel'],
      throwOnError: false,
      macros: { ...MAKROS },
    });
  } catch {
    // ohne Internet bleiben die Formeln als Text stehen
  }
}

// ----- Bausteine in HTML umwandeln -----
function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text) e.textContent = textAufraeumen(text);   // textContent: kein HTML von außen
  return e;
}
function formelEl(latex) {
  const f = el('div', 'formel');
  f.dataset.formel = formelSauber(latex);
  f.textContent = f.dataset.formel;   // bis KaTeX da ist
  return f;
}

// Ältere Antworten (nur Text) in Bausteine umwandeln
function alsBausteine(wert) {
  if (Array.isArray(wert)) return wert.filter((b) => b && (b.text || b.formel || b.falsch || b.richtig));
  if (typeof wert === 'string' && wert.trim()) return [{ art: 'text', text: wert }];
  return [];
}

function bausteineBauen(bausteine) {
  const ganz = document.createDocumentFragment();
  let nummer = 0;
  for (const b of bausteine) {
    if (b.art === 'formel') {
      ganz.append(formelEl(b.formel || b.text));
      if (b.formel && b.text) ganz.append(el('p', 'klein mitte', b.text));
    } else if (b.art === 'schritt') {
      const s = el('div', 'schritt');
      s.append(el('span', 'nummer', String(++nummer)));
      const rechts = el('div', 'schritt-inhalt');
      if (b.formel) rechts.append(formelEl(b.formel));
      if (b.text) rechts.append(el('p', 'klein', b.text));
      s.append(rechts);
      ganz.append(s);
    } else if (b.art === 'merke') {
      const m = el('div', 'merke');
      m.append(el('strong', '', 'Merke'));
      if (b.text) m.append(el('p', '', b.text));
      if (b.formel) m.append(formelEl(b.formel));
      ganz.append(m);
    } else if (b.art === 'vergleich') {
      const v = el('div', 'vergleich');
      const falsch = el('div', 'falsch');
      falsch.append(el('span', 'etikett', '✗ So stand es da'), formelEl(b.falsch || ''));
      const richtig = el('div', 'richtig');
      richtig.append(el('span', 'etikett', '✓ So ist es richtig'), formelEl(b.richtig || ''));
      v.append(falsch, richtig);
      ganz.append(v);
      if (b.text) ganz.append(el('p', 'klein', b.text));
    } else {
      if (b.text) ganz.append(el('p', '', b.text));
      if (b.formel) ganz.append(formelEl(b.formel));
    }
  }
  return ganz;
}

const ART = { fehler: 'Fehler', folgefehler: 'Folgefehler', unklar: 'Nicht lesbar' };

// Die Stufen, die es für diese Markierung gibt (leere werden übersprungen).
// loesungHolen = Funktion, die die Lösung dieser Stelle (plus 1–2 Schritte)
// erst bei Bedarf von Gemini holt (ganz zum Schluss, kostet eine Anfrage)
function stufenVon(m, loesungHolen) {
  const mitLoesung = m.status === 'fehler' || m.status === 'folgefehler';
  return [
    { titel: 'Denkanstoß', inhalt: alsBausteine(m.hinweis), knopf: 'Denkanstoß zeigen', klasse: 'denkanstoss' },
    { titel: 'Übung', inhalt: alsBausteine(m.uebung), knopf: 'Übung zeigen', klasse: 'uebung' },
    { titel: 'Lösung der Übung', inhalt: alsBausteine(m.uebung_loesung), knopf: 'Lösung der Übung zeigen', klasse: 'loesung' },
    { titel: 'Erklärung', inhalt: alsBausteine(m.erklaerung), knopf: 'Ganze Erklärung zeigen', klasse: 'erklaerung' },
    { titel: 'Lösung dieser Stelle (und 1–2 Schritte weiter)', laden: mitLoesung ? loesungHolen : null, knopf: 'Lösung dieser Stelle zeigen', klasse: 'eigene' },
  ].filter((s) => s.laden || s.inhalt?.length);
}

export function erklaerungEinrichten(beimSchliessen) {
  const karte = document.getElementById('erklaer-karte');
  const inhalt = document.getElementById('erklaer-inhalt');
  const weiter = document.getElementById('btn-erklaer-weiter');
  let stufen = [];
  let gezeigt = 0;

  // Einen Abschnitt (Überschrift + Bausteine) unten anhängen
  function abschnitt(titel, bausteine, klasse) {
    const teil = el('section', 'erklaer-teil ' + (klasse || ''));
    teil.append(el('h3', '', titel), bausteineBauen(bausteine));
    inhalt.append(teil);
    formelnSetzen(teil);
    return teil;
  }

  function knopfAktualisieren() {
    const naechste = stufen[gezeigt];
    weiter.hidden = !naechste;
    if (naechste) weiter.textContent = naechste.knopf;
  }

  weiter.addEventListener('click', async () => {
    const s = stufen[gezeigt];
    if (!s) return;
    if (!s.laden) {
      gezeigt++;
      const teil = abschnitt(s.titel, s.inhalt, s.klasse);
      knopfAktualisieren();
      teil.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    // Stufe, die erst geholt werden muss (Lösung der eigenen Aufgabe)
    const fuer = aktuell;
    weiter.disabled = true;
    weiter.textContent = 'Gemini rechnet die Lösung …';
    try {
      const bausteine = alsBausteine(await s.laden());
      if (aktuell !== fuer) return;   // Karte inzwischen geschlossen oder gewechselt
      gezeigt++;
      const teil = abschnitt(s.titel, bausteine.length ? bausteine : [{ art: 'text', text: 'Gemini hat keine Lösung geschickt.' }], s.klasse);
      teil.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (f) {
      if (aktuell === fuer) {
        const teil = abschnitt(s.titel, [{ art: 'text', text: '⚠️ ' + f.message }], s.klasse);
        teil.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } finally {
      weiter.disabled = false;
      if (aktuell === fuer) knopfAktualisieren();
    }
  });

  function schliessen() {
    karte.hidden = true;
    aktuell = null;
    if (beimSchliessen) beimSchliessen();
  }
  let aktuell = null;   // Markierung, die gerade erklärt wird
  document.getElementById('btn-erklaer-zu').addEventListener('click', schliessen);

  return {
    // Karte für eine angetippte Markierung öffnen
    zeigen(m, loesungHolen) {
      aktuell = m;
      inhalt.replaceChildren();
      abschnitt(ART[m.status] || 'Hinweis', alsBausteine(m.kurz), 'kopf ' + m.status);
      stufen = stufenVon(m, loesungHolen);
      gezeigt = 0;
      // Der Denkanstoß kommt sofort mit, die anderen Stufen auf Knopfdruck
      if (stufen[0]?.titel === 'Denkanstoß') weiter.click();
      knopfAktualisieren();
      karte.hidden = false;
      inhalt.scrollTop = 0;
    },
    verstecken() { if (!karte.hidden) schliessen(); },
    // Die gerade erklärte Markierung (oder null)
    get aktuell() { return karte.hidden ? null : aktuell; },
  };
}
