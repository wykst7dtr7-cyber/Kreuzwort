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

## Updates

1. Dateien ändern. Alles auf `main` ist sofort live.
2. `node tools/release.js` trägt die neue Version in `sw.js` ein.
3. Hochladen. Das iPad holt sich die neue Version beim nächsten Öffnen mit Internet von selbst.

## Wörter ändern

`words.json` bearbeiten: `answer` nur A-Z (AE, OE, UE, SS), 3 bis 13 Buchstaben, `difficulty` 1 bis 3.

## Tests

`node tests/test.js 300` prüft Wortliste, Handschrifterkennung, Version und 300 frisch erzeugte Rätsel.



## Handschrifterkennung

`model.bin` ist ein kleines neuronales Netz, trainiert mit EMNIST (Cohen, Afshar, Tapson, van Schaik 2017, [arXiv:1702.05373](https://arxiv.org/abs/1702.05373)), abgeleitet aus der NIST Special Database 19.
