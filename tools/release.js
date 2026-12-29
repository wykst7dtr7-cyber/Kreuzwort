// Vor jedem Hochladen ausführen: node tools/release.js   (mit --check nur prüfen)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const files = ['index.html', 'style.css', 'app.js', 'ink.js', 'generator.js', 'recognizer.js', 'model.bin', 'words.json',
  'manifest.webmanifest', 'logo.svg', 'apple-touch-icon.png', 'checkstdu-180.png', 'checkstdu-192.png', 'checkstdu-512.png'];
const sums = files.map(f => `  '${f}': '${crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex').slice(0, 16)}'`);
const sw = path.join(root, 'sw.js'), old = fs.readFileSync(sw, 'utf8');
const next = old.replace(/const FILES = \{[^}]*\};/, `const FILES = {\n${sums.join(',\n')}\n};`);
if (process.argv.includes('--check')) {
  if (next !== old) { console.error('sw.js ist veraltet: node tools/release.js ausführen'); process.exit(1); }
  console.log('OK: Version aktuell');
} else { fs.writeFileSync(sw, next); console.log(next === old ? 'Nichts Neues' : 'Neue Version eingetragen'); }
