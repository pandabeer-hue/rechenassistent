// Erklärung in Stufen: Tippen auf einen Kasten öffnet diese Karte.
// Stufe 1 Denkanstoß → Stufe 2 Übung → Lösung der Übung → Stufe 3 ganze Erklärung.
// Alles steht schon in der Antwort von Gemini, es kostet also keine weitere Anfrage.

const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/contrib/auto-render.mjs';
let katexLaden = null;

// Formeln zwischen $…$ schön setzen (KaTeX wird erst beim ersten Mal geladen)
async function formelnSetzen(element) {
  try {
    katexLaden ??= import(KATEX);
    const { default: renderMathInElement } = await katexLaden;
    renderMathInElement(element, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
      ],
      throwOnError: false,
    });
  } catch {
    katexLaden = null;   // ohne Internet bleiben die Formeln als Text stehen
  }
}

const ART = { fehler: 'Fehler', folgefehler: 'Folgefehler', unklar: 'Nicht lesbar' };

// Die Stufen, die es für diese Markierung gibt (leere werden übersprungen)
function stufenVon(m) {
  return [
    { titel: 'Denkanstoß', text: m.hinweis, knopf: 'Denkanstoß zeigen' },
    { titel: 'Übung', text: m.uebung, knopf: 'Übung zeigen' },
    { titel: 'Lösung der Übung', text: m.uebung_loesung, knopf: 'Lösung der Übung zeigen' },
    { titel: 'Erklärung', text: m.erklaerung, knopf: 'Ganze Erklärung zeigen' },
  ].filter((s) => s.text && s.text.trim());
}

export function erklaerungEinrichten() {
  const karte = document.getElementById('erklaer-karte');
  const inhalt = document.getElementById('erklaer-inhalt');
  const weiter = document.getElementById('btn-erklaer-weiter');
  let stufen = [];
  let gezeigt = 0;

  // Einen Abschnitt (Überschrift + Text) unten anhängen
  function abschnitt(titel, text, klasse) {
    const teil = document.createElement('section');
    teil.className = 'erklaer-teil ' + (klasse || '');
    if (titel) {
      const h = document.createElement('h3');
      h.textContent = titel;
      teil.append(h);
    }
    const p = document.createElement('p');
    p.textContent = text;   // textContent: kein HTML von außen
    teil.append(p);
    inhalt.append(teil);
    formelnSetzen(teil);
    return teil;
  }

  function knopfAktualisieren() {
    const naechste = stufen[gezeigt];
    weiter.hidden = !naechste;
    if (naechste) weiter.textContent = naechste.knopf;
  }

  weiter.addEventListener('click', () => {
    const s = stufen[gezeigt++];
    if (!s) return;
    const teil = abschnitt(s.titel, s.text);
    knopfAktualisieren();
    teil.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  document.getElementById('btn-erklaer-zu').addEventListener('click', () => { karte.hidden = true; });

  return {
    // Karte für eine angetippte Markierung öffnen
    zeigen(m) {
      inhalt.replaceChildren();
      abschnitt(ART[m.status] || 'Hinweis', m.kurz || '', 'kopf ' + m.status);
      stufen = stufenVon(m);
      gezeigt = 0;
      // Der Denkanstoß kommt sofort mit, die anderen Stufen auf Knopfdruck
      if (stufen[0]?.titel === 'Denkanstoß') weiter.click();
      knopfAktualisieren();
      karte.hidden = false;
      inhalt.scrollTop = 0;
    },
    verstecken() { karte.hidden = true; },
  };
}
