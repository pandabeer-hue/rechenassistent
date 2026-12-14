// Anmeldung bei Supabase und Anfrage an die Edge Function "pruefen".
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, PRUEF_FUNKTION } from './konfig.js?v=22';

const SITZUNG = 'rechenassistent-sitzung';

// ----- Anmeldung -----
function sitzungLesen() {
  try { return JSON.parse(localStorage.getItem(SITZUNG) || 'null'); } catch { return null; }
}

function sitzungSpeichern(daten) {
  // läuft ab = jetzt + Gültigkeit (mit einer Minute Puffer)
  const sitzung = {
    access_token: daten.access_token,
    refresh_token: daten.refresh_token,
    laeuftAb: Date.now() + (daten.expires_in - 60) * 1000,
  };
  localStorage.setItem(SITZUNG, JSON.stringify(sitzung));
  return sitzung;
}

async function authAnfrage(art, inhalt) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${art}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(inhalt),
  });
  if (!r.ok) {
    const f = await r.json().catch(() => ({}));
    throw new Error(f.error_description || f.msg || 'Anmeldung fehlgeschlagen');
  }
  return sitzungSpeichern(await r.json());
}

export function istAngemeldet() {
  return !!sitzungLesen();
}

export async function anmelden(email, passwort) {
  try {
    await authAnfrage('password', { email, password: passwort });
  } catch (fehler) {
    if (/invalid/i.test(fehler.message)) throw new Error('E-Mail oder Passwort stimmt nicht.');
    throw fehler;
  }
}

export function abmelden() {
  localStorage.removeItem(SITZUNG);
}

// Gültiges Anmelde-Token holen (bei Bedarf automatisch erneuern)
async function token() {
  let s = sitzungLesen();
  if (!s) return null;
  if (Date.now() > s.laeuftAb) {
    try {
      s = await authAnfrage('refresh_token', { refresh_token: s.refresh_token });
    } catch {
      abmelden();
      return null;
    }
  }
  return s.access_token;
}

// ----- Prüfen -----
// Fehler mit .art: 'anmelden' | 'kontingent' | 'netz' | 'sonstiges'
function fehler(art, text) {
  const f = new Error(text);
  f.art = art;
  return f;
}

// art: 'pruefen' (Kästen und Erklärungen) oder 'loesung' (Lösung der ganzen Aufgabe)
// kontext: zweites Bild mit der Aufgabenstellung (oder null)
// nurNeu: im Bild ist nur der Teil unter der grauen Linie neu
// stelle: bei 'loesung' die angetippte Markierung ({ box_2d, status, kurz })
export async function rechnungPruefen(bildBase64, art = 'pruefen', kontext = null, nurNeu = false, stelle = null) {
  const t = await token();
  if (!t) throw fehler('anmelden', 'Bitte zuerst anmelden.');

  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/${PRUEF_FUNKTION}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${t}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ bild: bildBase64, art, kontext, nurNeu, stelle }),
    });
  } catch {
    throw fehler('netz', 'Keine Verbindung. Ist das iPad online? (Supabase-Projekt evtl. pausiert)');
  }

  const daten = await r.json().catch(() => ({}));
  if (r.status === 401) { abmelden(); throw fehler('anmelden', 'Bitte neu anmelden.'); }
  if (r.status === 429) throw fehler('kontingent', 'Das kostenlose Tageskontingent von Gemini ist aufgebraucht. Morgen geht es wieder.');
  if (!r.ok) throw fehler('sonstiges', daten.fehler || `Fehler ${r.status}`);
  return daten;
}
