# checkst du?

Kreuzworträtsel fürs iPad, gelöst mit dem Apple Pencil. Reines HTML/CSS/JS, läuft offline.

## Aufs iPad bringen (GitHub Pages)

1. Auf github.com einloggen, oben rechts **+ → New repository**. Name z. B. `kreuzwort`, **Public**, dann **Create repository**.
2. Auf der leeren Repo-Seite **uploading an existing file** antippen. Alle Dateien aus diesem Ordner auswählen (der Ordner `tests` ist optional) und **Commit changes**.
   `index.html` muss direkt im Repo liegen, nicht in einem Unterordner.
3. **Settings → Pages**. Bei *Source* **Deploy from a branch**, bei *Branch* **main** und **/ (root)** wählen, **Save**.
4. Ein bis zwei Minuten warten. Die Adresse steht dann oben auf der Pages-Seite: `https://DEINNAME.github.io/kreuzwort/`
5. Adresse auf dem iPad in **Safari** öffnen, **Teilen → Zum Home-Bildschirm**.
6. Die App einmal mit Internet vom Home-Bildschirm starten. Danach läuft sie offline.

## Schreiben

Mit dem Pencil direkt in die Kästchen schreiben, ein Buchstabe pro Kästchen. Eine eigene Handschrifterkennung liest mit, komplett auf dem Gerät.
Wer lieber Apples Kritzeln (Scribble) oder die Bildschirmtastatur nutzt, schaltet **Schreibzeile** ein.

Am Handy (schmaler oder flacher Bildschirm) gibt es statt des Pencils Buchstabentasten. Nochmal auf einen Buchstaben tippen nimmt ihn wieder raus.
Handy-Aussehen: `phone.css`, alles andere: `style.css`. Es ist dieselbe App unter derselben Adresse.

## Updates

1. Dateien ändern. Alles auf `main` ist sofort live.
2. Version eintragen, mit Zielgerät (`beide`, `handy` oder `tablet`) und kurzem Text: `node tools/release.js beide "Neue Wörter"`.
3. Hochladen. Jedes Gerät holt sich die neue Version beim nächsten Öffnen mit Internet von selbst. Mitten im Spiel meldet sich ein Update nur auf Geräten, die es betrifft.

## Wörter ändern

`words.json` bearbeiten: `answer` nur A-Z (AE, OE, UE, SS), 3 bis 13 Buchstaben, `difficulty` 1 bis 3.

## Rätsel des Tages

`daily.json` enthält für jedes Datum ein festes Gitter, damit alle dasselbe lösen. Neue Tage anhängen: `node tools/daily.js 2028-12-31`.
Wörter, die dort vorkommen, nicht aus `words.json` löschen (der Test meldet es). Fehlt ein Tag, baut die App selbst eins aus dem Datum.

## Freunde und Rekorde

`net.js` spricht direkt mit Firebase (anonyme Anmeldung, Firestore). Online liegen nur Name, Freundescode, Ergebnisse und Freundschaften, und erst, wenn jemand einen Namen eingibt.
Wer was darf, steht in `firestore.rules`. Nach einer Änderung den Inhalt in der Firebase-Konsole unter Firestore Database → Regeln einfügen und veröffentlichen.
Der Schlüssel in `net.js` ist kein Geheimnis, er gehört bei Firebase in die App.

## Spielstand

Liegt nur auf dem Gerät, doppelt: in localStorage und als Kopie in IndexedDB (`backup.js`). Beim Start gewinnt der neuere Stand, eine verlorene Kopie wird ersetzt.
iPhone und iPad trennen den Speicher von Browser und App auf dem Home-Bildschirm. Unten auf der Übersicht steht, wo und seit wann der Spielstand besteht.

## Tests

`node tests/test.js 300` prüft Wortliste, Handschrifterkennung, Version und 300 frisch erzeugte Rätsel.



## Handschrifterkennung

`model.bin` ist ein kleines neuronales Netz, trainiert mit EMNIST (Cohen, Afshar, Tapson, van Schaik 2017, [arXiv:1702.05373](https://arxiv.org/abs/1702.05373)), abgeleitet aus der NIST Special Database 19.
