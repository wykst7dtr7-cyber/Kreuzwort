// Start: node tests/test.js [Anzahl Rätsel]
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const G = require('../generator.js');
const words = JSON.parse(fs.readFileSync(path.join(__dirname, '../words.json'), 'utf8'));

// Wortliste
assert(words.length >= 300, 'mindestens 300 Einträge');
assert.strictEqual(new Set(words.map(w => w.answer)).size, words.length, 'keine Dubletten');
assert.strictEqual(new Set(words.map(w => w.clue)).size, words.length, 'keine doppelten Hinweise');
for (const w of words) {
  assert(/^[A-Z]{3,13}$/.test(w.answer), w.answer);
  assert(w.clue && w.category && [1, 2, 3].includes(w.difficulty), w.answer);
  assert(!G.mentions(w, w), 'Hinweis verrät Lösung: ' + w.answer);
}
assert.strictEqual(G.normalize('Köln größe Ä ß é'), 'KOELNGROESSEAESSE');

// Rätsel
const count = +process.argv[2] || 300;
const stats = { n: [], x: [], ms: [], size: [] };
const seen = new Set(), used = new Set();
let recent = [];
for (let i = 0; i < count; i++) {
  const t = performance.now();
  const p = G.generate(words, { recent });
  stats.ms.push(performance.now() - t);
  assert.deepStrictEqual(G.validate(p), []);
  assert(p.crossings >= p.words.length, 'zu wenig verschränkt');
  assert(p.rows <= G.SIZE && p.cols <= G.SIZE);
  for (const a of p.words) for (const b of p.words) assert(a === b || !G.mentions(a, b), a.answer + ' verrät ' + b.answer);
  // Nummern: links oben beginnend aufsteigend, gleiche Startzelle = gleiche Nummer
  const byNo = p.words.slice().sort((a, b) => a.cells[0] - b.cells[0]);
  byNo.forEach((w, j) => { if (j) assert(w.number - byNo[j - 1].number === (w.cells[0] === byNo[j - 1].cells[0] ? 0 : 1)); });
  // Gegenprobe: ein absichtlich falscher Buchstabe muss auffallen
  const bad = JSON.parse(JSON.stringify(p));
  bad.solution[bad.words[0].cells[0]] = '?';
  assert(G.validate(bad).length > 0);
  seen.add(p.words.map(w => w.answer).sort().join());
  p.words.forEach(w => used.add(w.answer));
  recent = p.words.map(w => w.answer).concat(recent).slice(0, 150);
  stats.n.push(p.words.length); stats.x.push(p.crossings); stats.size.push(p.rows * p.cols);
}
assert.strictEqual(seen.size, count, 'alle Rätsel verschieden');
const f = a => `min ${Math.min(...a).toFixed(0)}  Schnitt ${(a.reduce((s, v) => s + v) / a.length).toFixed(1)}  max ${Math.max(...a).toFixed(0)}`;
console.log(`OK: ${words.length} Einträge, ${count} Rätsel geprüft, ${used.size} verschiedene Wörter benutzt`);
console.log('Wörter    ', f(stats.n)); console.log('Kreuzungen', f(stats.x)); console.log('Dauer ms  ', f(stats.ms));
