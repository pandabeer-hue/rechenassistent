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

- Ein Dokument (keine Dateiverwaltung). Schreiben mit dem Apple Pencil, ein Finger scrollt, zwei Finger zoomen (bis 500 %).
- Eingabe über Touch-Events (touchType 'stylus'), weil Safari Pointer-Events beim Pencil unzuverlässig meldet.
- Endlose Seite in A4-Breite (1000 Einheiten), Karopapier, weiche Kurven.
- Werkzeuge: 4 Farben (schwarz, blau, rot, grün), 3 Stärken (1,0 / 1,6 / 2,4), Radierer (ganze Striche), Zurück/Vor, Leeren.
- Leiste: „schwebende Inseln“ über dem Papier, in schmalen Fenstern seitlich wischbar.
- Doppeltipp mit dem Finger wechselt Stift/Radierer (js/doppeltipp.js, bleibt drin).
- Bilder einfügen über „+“: aus der Zwischenablage oder aus Dateien (Bild oder eine PDF-Seite über pdf.js); verschieben, am Griff vergrößern, löschen. Gespeichert in IndexedDB.
- Gestrichelte Linien zeigen die A4-Seitenenden. Aufteilen per Regel (js/seiten.js): Schnitt in der Lücke über einer Zeile, nicht durch Schrift oder Bilder.
- Export als PDF (A4, mit Karomuster und Bildern) über das Teilen-Menü, z. B. zu GoodNotes (jsPDF).
- Versionsnummer (?v=… und „vN“ in der Leiste) bei jedem Update erhöhen, damit Safari neu lädt.

### Prüfen

- Nur auf Knopfdruck („Prüfen“), nicht automatisch.
- Die Seite wird als Bild an Gemini geschickt, mit eingefügten Bildern (Aufgabenstellung) als Kontext.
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

1. Repository anlegen und Plan festhalten. (erledigt)
2. Schreibfläche: Apple Pencil, Radierer, Rückgängig, Leeren, PWA-Manifest, Veröffentlichung über GitHub Pages. (erledigt)
3. Export als PDF, dazu Farben, Bilder einfügen, neue Leiste. (erledigt)
4. Supabase-Projekt, Anmeldung und Gemini-Schlüssel einrichten (mache ich selbst, du führst mich). (erledigt)
5. Edge Function und Knopf „Prüfen“: Haken und rote Kästen. (erledigt)
6. Erklärung in Stufen beim Tippen auf einen Fehler. (erledigt)
7. Feinschliff (z. B. Genauigkeit der Kästen, Design).

## Offene Punkte

- Empfohlene Secrets: GEMINI_MODELL = gemini-flash-lite-latest und GEMINI_DENKEN = medium. Ergebnis im Test: ganze Seite 20 s, nur Neues 6 s, eingebauter Fehler gefunden (Flash mit medium: 96 s / 52 s). Ersatzmodell ist dann automatisch Flash.

- „Nur Neues prüfen“: Prüfen schickt nur Striche, die seit der letzten Prüfung dazugekommen sind (plus 200 Einheiten Zusammenhang darüber, getrennt durch eine graue gestrichelte Linie). Eingefügte Bilder außerhalb davon gehen als zweites Bild mit. „Ganze Seite prüfen“ im +-Menü prüft alles neu.

- „Lösung dieser Stelle“ wird erst beim Antippen geholt (zweite Anfrage mit art: "loesung" und der angetippten Markierung). Sie zeigt nur die korrigierte Stelle plus 1–2 Schritte weiter, nicht die ganze Aufgabe. Jede Markierung merkt sich ihr Prüfbild (m.pruefung).
- Denk-Stufe von Gemini über das Secret GEMINI_DENKEN (Standard high, 132 s). „low“ (30 s) hat einen Fehler erfunden; „medium“ (70 s) war richtig → als Secret medium gesetzt.

- Erklärungen kommen als Bausteine (text, formel, schritt, merke, vergleich); Farben in Formeln über \rot, \gruen, \blau, \orange, Lücken über \luecke (js/erklaerung.js).

- Die Edge Function heißt in Supabase „pruefen“, ihre Adresse (Slug) ist aber `super-processor` (steht in js/konfig.js).
- Gemini-Schlüssel aus AI Studio beginnen mit „AQ.“ und werden im Header `x-goog-api-key` geschickt. Klassische „AIza“-Schlüssel gibt es für Gemini nicht mehr.
- Bei Überlastung (503) oder aufgebrauchtem Kontingent (429) nimmt die Funktion das Ersatzmodell.

- Genauigkeit der roten Kästen nach den ersten Tests prüfen.
- Obergrenzen des kostenlosen Gemini-Zugangs: Google nennt sie nur pro Projekt in AI Studio. Laut Berichten (Okt. 2026) etwa 20 Anfragen/Tag bei Flash, ~500/Tag bei Flash-Lite. Modell daher austauschbar halten.
- Veröffentlichung: GitHub Pages aus dem Zweig claude/bold-ritchie-jw7ppr.
- Supabase Free pausiert Projekte nach etwa einer Woche ohne Nutzung; dann im Dashboard wieder starten.
