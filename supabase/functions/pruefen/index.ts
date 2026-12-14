// Supabase Edge Function "pruefen"
//
// Bekommt ein Bild der handschriftlichen Rechnung, fragt Gemini, ob sie stimmt,
// und gibt das Ergebnis als JSON zurück. Der Gemini-Schlüssel liegt nur hier
// (als Secret GEMINI_API_KEY), nie in der App.
//
// Optional als Secret: GEMINI_MODELL (Standard: gemini-flash-latest; empfohlen:
// gemini-flash-lite-latest, viel schneller) und GEMINI_MODELL_ERSATZ (Standard:
// das jeweils andere), wird genutzt, wenn das erste Modell überlastet ist oder
// sein Tageskontingent aufgebraucht ist.
// GEMINI_DENKEN: wie lange Gemini vor der Antwort nachdenkt:
// minimal, low (schneller, aber ungenauer), medium, high (Standard, gründlich)
// oder aus (Gemini entscheidet selbst, wie vor dieser Einstellung).

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Regeln für Formeln und Farben (gelten für beide Anweisungen)
const FORMELN = `Formeln:
- In "formel", "falsch" und "richtig": reines LaTeX OHNE $-Zeichen.
- In "text", "kurz" und "hinweis": Formeln nur zwischen $...$
  (nicht \\( \\) und nicht \\[ \\]).
- Hebe das Wichtige farbig hervor: \\blau{...} für das, worauf es ankommt
  (z. B. den Vorfaktor), \\gruen{...} für richtige Ergebnisse, \\rot{...} für
  das Falsche, \\orange{...} für eine zweite wichtige Stelle. Sparsam einsetzen.
- \\luecke ist ein Kästchen für eine Lücke in einer Übung.
- Matrizen mit \\begin{pmatrix} ... \\end{pmatrix}.
- Jeder LaTeX-Befehl beginnt mit einem Rückstrich, der im JSON korrekt
  maskiert sein muss (sonst wird z. B. aus \\blau ein Steuerzeichen).
- Auch \\gruen, \\blau usw. im Fließtext nur innerhalb von $...$.
- Ein "schritt" enthält genau eine Formel in "formel" und höchstens einen
  kurzen Satz in "text". Rechnungen gehören in "formel", nie in "text".
  Lieber mehrere kurze Schritte als ein langer.`;

const ANWEISUNG = `Du bist ein geduldiger Tutor für Studierende der Elektrotechnik
(Lineare Algebra, Analysis, Physik). Du bekommst ein Bild einer handschriftlichen
Rechnung auf weißem Papier. Gedruckter Text oder eingefügte Bilder sind die
Aufgabenstellung. Die Handschrift ist der Lösungsweg der Studentin.

Deine Aufgabe:
1. Erkenne die Aufgabe und den Rechenweg.
2. Prüfe jeden Rechenschritt einzeln (meist eine Zeile = ein Schritt).
3. Gib für jeden Schritt einen Kasten box_2d = [ymin, xmin, ymax, xmax] an,
   Werte von 0 bis 1000 relativ zur Bildgröße.
   - Bei "richtig": Kasten um die ganze Zeile.
   - Bei "fehler": Kasten möglichst eng um die fehlerhafte Stelle
     (z. B. nur das falsche Vorzeichen oder den falschen Term), nicht die ganze Zeile.
4. status:
   - "richtig": der Schritt ist korrekt.
   - "fehler": hier entsteht ein neuer Fehler.
   - "folgefehler": der Schritt ist nur wegen eines früheren Fehlers falsch,
     wurde aber in sich richtig weitergerechnet.
   - "unklar": nicht lesbar oder nicht eindeutig.
   Die Aufgabenstellung selbst bekommt keinen Kasten.

Pädagogik (sehr wichtig): Die Studentin soll selbst auf den Fehler kommen.
Sie sieht die Felder nacheinander, erst auf Knopfdruck. Verrate in "kurz",
"hinweis" und "uebung" NIEMALS die Korrektur oder das richtige Ergebnis.
- kurz: nur WO bzw. bei welchem Rechenschritt etwas nicht stimmt, ohne zu sagen,
  was falsch ist (z. B. "Beim Ausmultiplizieren der Klammer").
- hinweis: eine Frage, die zum Fehler hinführt (z. B. "Mit welchen Termen in
  der Klammer muss die 3 multipliziert werden?").
- uebung: eine kleine, ähnliche Aufgabe mit ANDEREN Zahlen, oder ein Lückentext,
  zum selben Prinzip. Nicht die Aufgabe der Studentin.
- uebung_loesung: die Lösung genau dieser Übung, Schritt für Schritt.
- erklaerung: erst hier vollständig erklären, was falsch ist, wie es richtig
  geht und warum. Hier darf das richtige Ergebnis stehen.

uebung, uebung_loesung und erklaerung sind Listen von Bausteinen, damit sie
anschaulich wie bei simpleclub dargestellt werden. Kurz und übersichtlich,
lieber eine Formel mehr als ein langer Satz. Bausteine (Feld "art"):
- "text": ein kurzer Satz in "text".
- "formel": eine abgesetzte Formel in "formel", optional eine Beschriftung in "text".
- "schritt": ein nummerierter Rechenschritt: Formel in "formel", kurze
  Begründung in "text" (z. B. "3 mit jedem Term multiplizieren").
- "merke": die Regel, die man sich merken soll: "text", optional "formel".
- "vergleich": NUR in erklaerung: "falsch" = die Stelle, wie sie dasteht,
  "richtig" = wie sie richtig wäre (beides LaTeX), optional "text".
Typische erklaerung: vergleich, dann 2–4 schritte, dann merke.
Typische uebung: ein text und eine formel mit \\luecke für die Lücke.
Typische uebung_loesung: 2–4 schritte.

${FORMELN}
Bei "folgefehler": erklären, dass der Schritt an sich richtig gerechnet ist,
und auf den früheren Fehler verweisen. Übung nur, wenn sinnvoll.
Bei "unklar": in kurz sagen, was nicht lesbar ist; die anderen Felder leer lassen.
Bei "richtig" bleiben hinweis, uebung, uebung_loesung und erklaerung leer (leere Listen).
zusammenfassung: nur neutral, z. B. "Ein Fehler gefunden.", ohne Details.

Schreibe auf Deutsch.`;

// Zweite Art Anfrage: nur die Lösung der eigenen Aufgabe (erst auf Knopfdruck)
const ANWEISUNG_LOESUNG = `Du bist ein geduldiger Tutor für Studierende der Elektrotechnik
(Lineare Algebra, Analysis, Physik). Du bekommst ein Bild: Gedruckter Text oder
eingefügte Bilder sind die Aufgabenstellung, die Handschrift ist der
Lösungsweg der Studentin.

Die Studentin hat an einer markierten Stelle einen Fehler gemacht (die Stelle
wird dir unten genannt). Zeige NICHT die Lösung der ganzen Aufgabe, sondern:
1. die richtige Rechnung genau für diese Stelle (also den korrigierten Schritt),
   auf ihrem eigenen Lösungsweg,
2. dann nur noch 1 bis 2 Schritte weiter, so wie es danach richtig weitergeht.
Danach aufhören, auch wenn die Aufgabe noch nicht fertig ist. Kein Endergebnis
der ganzen Aufgabe verraten, außer es kommt in diesen 1–2 Schritten ohnehin vor.

Antworte in "loesung" als Liste von Bausteinen (Feld "art"):
- "schritt": ein nummerierter Rechenschritt: Formel in "formel", kurze
  Begründung in "text".
- "text": ein kurzer Satz in "text".
- "formel": eine abgesetzte Formel in "formel", optional Beschriftung in "text".
- "merke": eine wichtige Regel: "text", optional "formel".
Meist nur "schritt"-Bausteine (insgesamt 2–4). Hebe im korrigierten Schritt
das, was vorher falsch war, mit \\gruen{...} hervor. Übersichtlich, keine langen Sätze.

${FORMELN}
Schreibe auf Deutsch.`;

// Ein Baustein der Erklärung (siehe Anweisung oben)
const BAUSTEINE = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      art: { type: 'STRING', enum: ['text', 'formel', 'schritt', 'merke', 'vergleich'] },
      text: { type: 'STRING' },
      formel: { type: 'STRING' },
      falsch: { type: 'STRING' },
      richtig: { type: 'STRING' },
    },
    required: ['art'],
  },
};

// Form der Antwort, damit Gemini immer gleich aufgebautes JSON liefert
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    aufgabe: { type: 'STRING', description: 'Kurz: worum geht es in der Aufgabe' },
    zusammenfassung: { type: 'STRING', description: 'Neutral, ohne Details zum Fehler' },
    schritte: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } },
          status: { type: 'STRING', enum: ['richtig', 'fehler', 'folgefehler', 'unklar'] },
          kurz: { type: 'STRING' },
          hinweis: { type: 'STRING' },
          uebung: BAUSTEINE,
          uebung_loesung: BAUSTEINE,
          erklaerung: BAUSTEINE,
        },
        required: ['box_2d', 'status', 'kurz'],
      },
    },
  },
  required: ['zusammenfassung', 'schritte'],
};

// Antwort-Form für die Lösung der eigenen Aufgabe
const SCHEMA_LOESUNG = {
  type: 'OBJECT',
  properties: { loesung: BAUSTEINE },
  required: ['loesung'],
};

function antwort(daten: unknown, status = 200) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

// Zusatz-Infos zur Anfrage
type Optionen = {
  art: string;              // 'pruefen' (Kästen und Erklärungen) oder 'loesung' (nur die Lösung)
  kontext: string | null;   // zweites Bild: Aufgabenstellung
  nurNeu: boolean;          // nur der Teil unter der grauen Linie ist neu
  stelle: string;           // bei 'loesung': welche markierte Stelle gemeint ist
};

// Hinweis an Gemini, wenn nur die neuen Zeilen geprüft werden sollen
const NUR_NEU = `Wichtig: Nur was UNTER der grauen gestrichelten Linie steht, ist neu.
Prüfe und markiere nur diese Zeilen. Was darüber steht, ist schon geprüft und dient
nur als Zusammenhang (gib dafür keine Kästen aus). Baut eine neue Zeile auf einem
Fehler darüber auf, ist sie ein "folgefehler".`;
const ZWEITES_BILD = `Das zweite Bild zeigt nur die Aufgabenstellung als Zusammenhang.
Dafür keine Kästen: box_2d bezieht sich immer auf das ERSTE Bild.`;

async function geminiFragen(modell: string, bild: string, schluessel: string, o: Optionen) {
  const denken = (Deno.env.get('GEMINI_DENKEN') || 'high').trim().toLowerCase();
  let mitDenken = denken !== 'aus';
  // Erst wie von Google empfohlen im Header (nötig für neue „AQ.“-Schlüssel),
  // bei 401 noch einmal klassisch als ?key=
  let r = await geminiSenden(modell, bild, schluessel, 'header', mitDenken ? denken : '', o);
  if (r.status === 401) r = await geminiSenden(modell, bild, schluessel, 'url', mitDenken ? denken : '', o);
  // Kennt das Modell die Denk-Einstellung nicht, einfach ohne noch einmal versuchen
  if (r.status === 400 && mitDenken) {
    const text = await r.clone().text();
    if (/think/i.test(text)) {
      mitDenken = false;
      r = await geminiSenden(modell, bild, schluessel, 'header', '', o);
      if (r.status === 401) r = await geminiSenden(modell, bild, schluessel, 'url', '', o);
    }
  }
  return r;
}

function geminiSenden(modell: string, bild: string, schluessel: string, weg: 'header' | 'url', denken: string, o: Optionen) {
  const nurLoesung = o.art === 'loesung';
  // Erstes Bild: die Rechnung; zweites Bild (optional): die Aufgabenstellung
  const teile: unknown[] = [{ inline_data: { mime_type: 'image/jpeg', data: bild } }];
  if (o.kontext) teile.push({ inline_data: { mime_type: 'image/jpeg', data: o.kontext } });
  let auftrag = nurLoesung
    ? 'Bitte zeige die richtige Rechnung für diese Stelle und 1–2 Schritte weiter.\n\nDie markierte Stelle: ' + o.stelle
    : 'Bitte prüfe diese Rechnung.';
  if (!nurLoesung && o.nurNeu) auftrag += '\n\n' + NUR_NEU;
  if (o.kontext) auftrag += '\n\n' + ZWEITES_BILD;
  teile.push({ text: auftrag });
  let url = `https://generativelanguage.googleapis.com/v1beta/models/${modell}:generateContent`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (weg === 'header') headers['x-goog-api-key'] = schluessel;
  else url += `?key=${encodeURIComponent(schluessel)}`;
  return fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      system_instruction: { parts: [{ text: nurLoesung ? ANWEISUNG_LOESUNG : ANWEISUNG }] },
      contents: [{
        role: 'user',
        parts: teile,
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: nurLoesung ? SCHEMA_LOESUNG : SCHEMA,
        temperature: 0.2,
        // Weniger Nachdenken = schnellere Antwort
        ...(denken ? { thinkingConfig: { thinkingLevel: denken } } : {}),
      },
    }),
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return antwort({ fehler: 'Nur POST' }, 405);

  try {
    // 1. Ist jemand angemeldet? (Supabase prüft das Anmelde-Token)
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const apikey = req.headers.get('apikey') || '';
    const pruefung = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey },
    });
    if (!pruefung.ok) return antwort({ fehler: 'nicht_angemeldet' }, 401);

    // 2. Bild aus der Anfrage (JPEG als Base64-Text)
    const { bild, art, kontext, nurNeu, stelle } = await req.json();
    const optionen: Optionen = {
      art: art === 'loesung' ? 'loesung' : 'pruefen',
      kontext: typeof kontext === 'string' && kontext ? kontext : null,
      nurNeu: nurNeu === true,
      stelle: '',
    };
    // Welche Stelle bei der Lösung gemeint ist (Kasten im Bild und kurze Beschreibung)
    if (stelle && typeof stelle === 'object') {
      const box = Array.isArray(stelle.box_2d) ? stelle.box_2d.slice(0, 4).map(Number).join(', ') : '';
      optionen.stelle = `Kasten box_2d = [${box}] im ersten Bild (0 bis 1000). ` +
        `Art: ${String(stelle.status || '').slice(0, 20)}. Was dort nicht stimmt: ${String(stelle.kurz || '').slice(0, 300)}`;
    }
    if (typeof bild !== 'string' || bild.length < 100) {
      return antwort({ fehler: 'Kein Bild erhalten' }, 400);
    }

    // Leerzeichen, Zeilenumbrüche und Anführungszeichen entfernen (passiert leicht beim Einfügen)
    const schluessel = (Deno.env.get('GEMINI_API_KEY') || '').trim().replace(/^["']+|["']+$/g, '').trim();
    if (!schluessel) return antwort({ fehler: 'GEMINI_API_KEY fehlt in den Secrets' }, 500);

    // 3. Gemini fragen; bei aufgebrauchtem Kontingent (429) oder Überlastung (500/503)
    //    das Ersatzmodell nehmen
    const haupt = (Deno.env.get('GEMINI_MODELL') || 'gemini-flash-latest').trim();
    // Ersatz: das jeweils andere Modell (Lite <-> Flash), außer es ist selbst eingestellt
    const ersatz = (Deno.env.get('GEMINI_MODELL_ERSATZ') ||
      (haupt.includes('lite') ? 'gemini-flash-latest' : 'gemini-flash-lite-latest')).trim();
    const modelle = haupt === ersatz ? [haupt] : [haupt, ersatz];
    let r: Response | null = null;
    let benutzt = '';
    for (const modell of modelle) {
      r = await geminiFragen(modell, bild, schluessel, optionen);
      benutzt = modell;
      if (![429, 500, 503].includes(r.status)) break;
    }
    if (!r) return antwort({ fehler: 'Keine Antwort' }, 502);
    if (r.status === 429) return antwort({ fehler: 'kontingent' }, 429);
    if (r.status === 500 || r.status === 503) {
      return antwort({ fehler: 'Gemini ist gerade überlastet. Bitte in ein bis zwei Minuten noch einmal auf Prüfen tippen.' }, 503);
    }
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      const text = await r.text();
      if (/API key|API_KEY|UNAUTHENTICATED|PERMISSION_DENIED/i.test(text)) {
        return antwort({
          fehler: `Google akzeptiert den Gemini-Schlüssel nicht (Länge ${schluessel.length}, beginnt mit „${schluessel.slice(0, 4)}…“). ` +
            'Bitte in Supabase unter Edge Functions → Secrets den Wert von GEMINI_API_KEY neu eintragen.',
        }, 502);
      }
      return antwort({ fehler: `Gemini (${r.status}): ${text.slice(0, 300)}` }, 502);
    }
    if (!r.ok) return antwort({ fehler: `Gemini (${r.status}): ${(await r.text()).slice(0, 500)}` }, 502);

    // 4. Antworttext herausholen (Denk-Teile überspringen) und zurückgeben
    const daten = await r.json();
    const teile = daten?.candidates?.[0]?.content?.parts || [];
    const text = teile.filter((t: { thought?: boolean }) => !t.thought).map((t: { text?: string }) => t.text || '').join('');
    const ergebnis = JSON.parse(text);
    return antwort({ ...ergebnis, modell: benutzt });
  } catch (fehler) {
    return antwort({ fehler: String(fehler) }, 500);
  }
});
