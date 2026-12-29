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

Pencil: In **Einstellungen → Apple Pencil** muss **Kritzeln** (Scribble) an sein, und Deutsch muss als Tastatur eingerichtet sein.

## Wörter ändern

`words.json` bearbeiten: `answer` nur A-Z (AE, OE, UE, SS), 3 bis 13 Buchstaben, `difficulty` 1 bis 3.
Änderungen erscheinen beim übernächsten Öffnen der App mit Internet.

## Tests

`node tests/test.js 300` prüft die Wortliste und 300 frisch erzeugte Rätsel.


