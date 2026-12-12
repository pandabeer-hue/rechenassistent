# Rechenassistent

Persönliche Web-App (PWA) fürs iPad: handschriftlich mit dem Apple Pencil rechnen,
auf Knopfdruck prüft eine KI (Google Gemini), ob die Rechnung stimmt.
Nur eine Person nutzt sie. Sprache der Oberfläche: Deutsch.
Einsatz: Uni, Elektrotechnik, vor allem Lineare Algebra und Physik.

## Arbeitsweise mit mir

- Ich bin Einsteiger ohne Programmiererfahrung. Erkläre jeden Schritt in einfachem Deutsch.
- Immer nur einen Schritt des Bauplans auf einmal. Danach teste ich auf dem iPad, bevor es weitergeht.
- Frag nach, bevor du größere Entscheidungen triffst oder vom Plan abweichst.
- Halte den Code einfach und lesbar. Kurze Kommentare auf Deutsch.
- Sag mir genau, was ich selbst tun muss (Klicks in Supabase, Google AI Studio oder GitHub, Werte kopieren).

## Kosten

- Es soll nichts kosten. Kein Bezahl-Abo, keine Kosten pro Anfrage.
- KI: Gemini-API im kostenlosen Zugang (Google AI Studio). Google darf die Daten dort nutzen; das ist für mich in Ordnung.
- Hosting: GitHub Pages (öffentliches Repository). Backend: Supabase Free-Plan.

## Technik

- Frontend: HTML, CSS und JavaScript (ES-Module), ohne Build-Schritt. Bibliotheken per CDN.
- PWA: manifest.json (display: standalone), damit die App auf dem Home-Bildschirm des iPads läuft.
- Nur iPad, kein iPhone. Offline-Betrieb ist nicht nötig.
- Supabase Edge Function als Vermittler: Sie bekommt das Bild der Seite, fragt Gemini und gibt das Ergebnis zurück.
- Anmeldung mit E-Mail und Passwort (Supabase Auth), damit nur ich die Edge Function und damit meinen Gemini-Zugang nutzen kann.

### Sicherheit

- Niemals geheime Schlüssel ins Repository: kein Gemini-API-Schlüssel, kein service_role- oder Secret-Key.
- Im Frontend sind nur die Supabase-Projekt-URL und der öffentliche (anon/publishable) Schlüssel erlaubt.
- Der Gemini-Schlüssel gehört in die Secrets der Supabase Edge Function.
- .gitignore für lokale Dateien mit Schlüsseln anlegen.

## Funktionen

### Schreibfläche

- Ein Dokument (keine Dateiverwaltung). Schreiben mit dem Apple Pencil, Finger nur zum Scrollen.
- Werkzeuge: Stift, Radierer, Rückgängig, Seite leeren.
- Export als PDF oder Bild über das Teilen-Menü des iPads (z. B. in die Dateien-App).

### Prüfen

- Nur auf Knopfdruck („Prüfen“), nicht automatisch.
- Die Seite wird als Bild an Gemini geschickt.
- Ergebnis direkt auf der Seite:
  - grüner Haken an richtigen Zeilen bzw. Schritten
  - roter Kasten um die fehlerhafte Stelle (z. B. ein falsches Vorzeichen)
- Hinweis: Gemini markiert Stellen nur ungefähr. Erst testen, wie genau es ist, dann verbessern.

### Erklärung zum Fehler (pädagogisch, kein Lösungsautomat)

- Tippen auf einen roten Kasten öffnet die Erklärung.
- Niemals sofort die richtige Lösung vorsagen. Ziel: Ich soll den Fehler selbst finden und verstehen.
- Stufen, jeweils erst auf Wunsch:
  1. Hinweis oder Frage, die zum Fehler führt
  2. Übung: Beispiel mit anderen Zahlen, Lückentext oder Teilfrage
  3. Erst ganz am Ende: Erklärung, wie es richtig geht
- Niveau: Uni, Elektrotechnik (Lineare Algebra, Physik). Fachbegriffe sind erlaubt.
- Formeln in den Erklärungen sauber darstellen (z. B. mit KaTeX).

## Bauplan

Nach jedem Schritt teste ich auf dem iPad.

1. Repository anlegen und Plan festhalten.
2. Schreibfläche: Apple Pencil, Radierer, Rückgängig, Leeren, PWA-Manifest, Veröffentlichung über GitHub Pages.
3. Export als PDF bzw. Bild.
4. Supabase-Projekt, Anmeldung und Gemini-Schlüssel einrichten (mache ich selbst, du führst mich).
5. Edge Function und Knopf „Prüfen“: Haken und rote Kästen.
6. Erklärung in Stufen beim Tippen auf einen Fehler.
7. Feinschliff (z. B. Genauigkeit der Kästen, Design).

## Offene Punkte

- Genauigkeit der roten Kästen nach den ersten Tests prüfen.
- Aktuelle Obergrenzen des kostenlosen Gemini-Zugangs prüfen, wenn wir bei Schritt 4 sind.
- Supabase Free pausiert Projekte nach etwa einer Woche ohne Nutzung; dann im Dashboard wieder starten.
