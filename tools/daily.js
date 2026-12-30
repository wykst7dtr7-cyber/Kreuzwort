// Rätsel des Tages im Voraus bauen: node tools/daily.js 2027-12-31
// Hängt fehlende Tage an daily.json an. Vorhandene Tage bleiben immer gleich, sonst hätten Freunde verschiedene Rätsel.
const fs = require('fs'), path = require('path');
const G = require('../generator.js'), words = require('../words.json');
const file = path.join(__dirname, '..', 'daily.json');
const days = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const until = process.argv[2];
if (!/^\d{4}-\d\d-\d\d$/.test(until || '')) { console.error('Bis wann? z. B. 2027-12-31'); process.exit(1); }
const known = Object.keys(days).sort();
let recent = known.slice(-20).reverse().flatMap(d => days[d].slice(2).map(w => w[0]));
const next = new Date(known.length ? Date.parse(known[known.length - 1]) + 864e5 : Date.parse('2026-12-30'));
for (; next.toISOString().slice(0, 10) <= until; next.setUTCDate(next.getUTCDate() + 1)) {
  const day = next.toISOString().slice(0, 10);
  const p = G.generate(words, Object.assign({ recent, random: G.seeded(day) }, G.PHONE));
  days[day] = G.pack(p);
  recent = p.words.map(w => w.answer).concat(recent).slice(0, 300);
}
fs.writeFileSync(file, '{\n' + Object.keys(days).sort().map(d => `"${d}":${JSON.stringify(days[d])}`).join(',\n') + '\n}\n');
console.log(Object.keys(days).length + ' Tage, bis ' + until);
