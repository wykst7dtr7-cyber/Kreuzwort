// Vor jedem Hochladen ausführen, mit Zielgerät und kurzem Text:
//   node tools/release.js beide  "Neue Wörter"
//   node tools/release.js handy  "Größere Tasten"
//   node tools/release.js tablet "Bessere Handschrift"
// Ohne Text wird nur die laufende Version neu eingetragen, --check prüft nur.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const files = ['index.html', 'style.css', 'phone.css', 'app.js', 'ink.js', 'net.js', 'backup.js', 'generator.js', 'recognizer.js', 'model.bin', 'words.json', 'news.json', 'daily.json',
  'manifest.webmanifest', 'logo.svg', 'apple-touch-icon.png', 'checkstdu-180.png', 'checkstdu-192.png', 'checkstdu-512.png'];
const [fuer, text] = process.argv.slice(2);
if (text) {
  if (!['beide', 'handy', 'tablet'].includes(fuer)) { console.error('Für wen? beide, handy oder tablet'); process.exit(1); }
  const file = path.join(root, 'news.json'), list = JSON.parse(fs.readFileSync(file, 'utf8'));
  list.unshift({ version: list[0].version + 1, datum: new Date().toISOString().slice(0, 10), fuer, text });
  fs.writeFileSync(file, '[\n' + list.map(n => '  ' + JSON.stringify(n)).join(',\n') + '\n]\n');
}
const sums = files.map(f => `  '${f}': '${crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex').slice(0, 16)}'`);
const sw = path.join(root, 'sw.js'), old = fs.readFileSync(sw, 'utf8');
const next = old.replace(/const FILES = \{[^}]*\};/, `const FILES = {\n${sums.join(',\n')}\n};`);
if (process.argv.includes('--check')) {
  if (next !== old) { console.error('sw.js ist veraltet: node tools/release.js ausführen'); process.exit(1); }
  console.log('OK: Version aktuell');
} else { fs.writeFileSync(sw, next); console.log(next === old ? 'Nichts Neues' : 'Neue Version eingetragen'); }
