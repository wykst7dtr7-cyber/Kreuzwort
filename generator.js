/* Kreuzworträtsel-Generator: Backtracking, läuft im Browser und in Node. */
(function (root) {
  'use strict';
  const SIZE = 13;                          // größtes Gitter (Tablet: 13 x 13)
  const MIN_WORDS = 15;
  const MAX_WORDS = 25;
  const ACROSS = 1, DOWN = 2;

  /** Großbuchstaben A-Z, Umlaute als AE/OE/UE, ß als SS. */
  function normalize(text) {
    return String(text).normalize('NFC').toUpperCase()
      .replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ẞ/g, 'SS')
      .normalize('NFD').replace(/[^A-Z]/g, '');
  }

  function shuffle(list, rnd) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /** Verrät der Hinweis von a die Antwort von b? */
  function mentions(a, b) {
    if (b.answer.length >= 5) return normalize(a.clue).includes(b.answer);
    return a.clue.split(/[^\p{L}]+/u).some(t => normalize(t) === b.answer);
  }

  /** Wortvorrat für einen Versuch: 40 % leicht, 40 % mittel, 20 % schwer. */
  function pickPool(words, recent, rnd, longest) {
    const quota = { 1: 56, 2: 56, 3: 28 };
    const pool = [];
    for (const level of [1, 2, 3]) {
      const all = shuffle(words.filter(w => w.difficulty === level && w.answer.length <= longest), rnd);
      const fresh = all.filter(w => !recent.has(w.answer));
      const old = all.filter(w => recent.has(w.answer));
      pool.push(...fresh.concat(old).slice(0, quota[level]));
    }
    return pool;
  }

  function attempt(pool, target, rnd, R, C) {
    const cells = new Array(R * C).fill('');
    const dirs = new Uint8Array(R * C);
    const placed = [];
    const used = new Set();
    let crossings = 0;
    let nodes = 0;
    let best = null;

    const byLetter = {};
    for (const w of pool) {
      for (let i = 0; i < w.answer.length; i++) {
        (byLetter[w.answer[i]] = byLetter[w.answer[i]] || []).push([w, i]);
      }
    }
    const at = (r, c) => (r < 0 || c < 0 || r >= R || c >= C) ? '' : cells[r * C + c];

    /** Anzahl Kreuzungen oder -1, wenn das Wort hier nicht erlaubt ist. */
    function fits(word, row, col, dir) {
      const n = word.length;
      const dr = dir === DOWN ? 1 : 0, dc = dir === ACROSS ? 1 : 0;
      if (row < 0 || col < 0 || row + dr * (n - 1) >= R || col + dc * (n - 1) >= C) return -1;
      if (at(row - dr, col - dc) || at(row + dr * n, col + dc * n)) return -1;
      let cross = 0;
      for (let i = 0; i < n; i++) {
        const r = row + dr * i, c = col + dc * i, k = r * C + c;
        if (cells[k]) {
          if (cells[k] !== word[i] || (dirs[k] & dir)) return -1;
          cross++;
        } else if (at(r + dc, c + dr) || at(r - dc, c - dr)) {
          return -1; // würde ein ungewolltes Nachbarwort bilden
        }
      }
      return cross;
    }

    function put(entry, row, col, dir, cross) {
      const fresh = [];
      for (let i = 0; i < entry.answer.length; i++) {
        const k = (row + (dir === DOWN ? i : 0)) * C + col + (dir === ACROSS ? i : 0);
        if (!cells[k]) { cells[k] = entry.answer[i]; fresh.push(k); }
        dirs[k] |= dir;
      }
      placed.push({ entry, row, col, dir });
      used.add(entry);
      crossings += cross;
      return fresh;
    }

    function undo(fresh, cross) {
      const p = placed.pop();
      for (let i = 0; i < p.entry.answer.length; i++) {
        const k = (p.row + (p.dir === DOWN ? i : 0)) * C + p.col + (p.dir === ACROSS ? i : 0);
        dirs[k] &= ~p.dir;
      }
      for (const k of fresh) cells[k] = '';
      used.delete(p.entry);
      crossings -= cross;
    }

    function options() {
      const found = [];
      const seen = new Set();
      for (let k = 0; k < cells.length; k++) {
        if (!cells[k] || dirs[k] === (ACROSS | DOWN)) continue;
        const dir = dirs[k] === ACROSS ? DOWN : ACROSS;
        const r = Math.floor(k / C), c = k % C;
        for (const [entry, i] of byLetter[cells[k]] || []) {
          if (used.has(entry)) continue;
          const row = dir === DOWN ? r - i : r, col = dir === ACROSS ? c - i : c;
          const cross = fits(entry.answer, row, col, dir);
          if (cross < 1) continue;
          const id = entry.answer + row + ',' + col + dir;
          if (seen.has(id)) continue;
          seen.add(id);
          const score = cross * 12 + entry.answer.length * 0.7 + rnd() * 5;
          found.push({ entry, row, col, dir, cross, score });
        }
      }
      return found.sort((a, b) => b.score - a.score);
    }

    const quality = () => crossings * 2 + placed.length;

    function search() {
      nodes++;
      if (!best || quality() > best.quality) best = { quality: quality(), crossings, placed: placed.slice() };
      if (placed.length >= target) return crossings >= target * 1.5;
      let tried = 0;
      for (const o of options()) {
        if (nodes > 90 || tried >= 3) return false;
        if (placed.some(p => mentions(p.entry, o.entry) || mentions(o.entry, p.entry))) continue;
        tried++;
        const fresh = put(o.entry, o.row, o.col, o.dir, o.cross);
        if (search()) return true;
        undo(fresh, o.cross); // Backtracking
      }
      return false;
    }

    const starts = pool.filter(w => w.answer.length >= 7 && w.answer.length <= C);
    const first = starts[Math.floor(rnd() * starts.length)];
    put(first, Math.floor(R / 2), Math.floor((C - first.answer.length) / 2), ACROSS, 0);
    search();
    return best;
  }

  /** Zuschneiden und klassisch nummerieren. */
  function finish(best) {
    const len = p => p.entry.answer.length;
    const top = Math.min(...best.placed.map(p => p.row));
    const left = Math.min(...best.placed.map(p => p.col));
    const rows = Math.max(...best.placed.map(p => p.row + (p.dir === DOWN ? len(p) : 1))) - top;
    const cols = Math.max(...best.placed.map(p => p.col + (p.dir === ACROSS ? len(p) : 1))) - left;
    const solution = new Array(rows * cols).fill('');
    const words = best.placed.map(p => {
      const start = (p.row - top) * cols + p.col - left;
      const step = p.dir === DOWN ? cols : 1;
      const idx = Array.from({ length: len(p) }, (_, i) => start + i * step);
      idx.forEach((k, i) => { solution[k] = p.entry.answer[i]; });
      return {
        dir: p.dir === DOWN ? 'down' : 'across', cells: idx, answer: p.entry.answer,
        clue: p.entry.clue, category: p.entry.category, difficulty: p.entry.difficulty
      };
    });
    const starts = [...new Set(words.map(w => w.cells[0]))].sort((a, b) => a - b);
    words.forEach(w => { w.number = starts.indexOf(w.cells[0]) + 1; });
    words.sort((a, b) => a.dir === b.dir ? a.number - b.number : a.dir === 'across' ? -1 : 1);
    return { rows, cols, solution, words, crossings: best.crossings };
  }

  /** Unabhängige Prüfung. Liefert eine Liste von Fehlern (leer = alles korrekt). */
  function validate(p) {
    const errors = [];
    const owners = p.solution.map(() => []);
    p.words.forEach((w, n) => {
      if (w.cells.length !== w.answer.length) errors.push('Länge: ' + w.answer);
      w.cells.forEach((k, i) => {
        if (p.solution[k] !== w.answer[i]) errors.push('Kreuzung falsch: ' + w.answer);
        if (owners[k]) owners[k].push(n);
      });
    });
    // Jede Buchstabenfolge ab zwei Feldern im Gitter muss genau ein gewolltes Wort sein.
    const runs = [];
    const scan = (outer, inner, key, dir) => {
      for (let a = 0; a < outer; a++) {
        let run = [];
        for (let b = 0; b <= inner; b++) {
          const k = b < inner ? key(a, b) : -1;
          if (k >= 0 && p.solution[k]) { run.push(k); continue; }
          if (run.length > 1) runs.push(dir + run.join());
          run = [];
        }
      }
    };
    scan(p.rows, p.cols, (r, c) => r * p.cols + c, 'across');
    scan(p.cols, p.rows, (c, r) => r * p.cols + c, 'down');
    const wanted = p.words.map(w => w.dir + w.cells.join());
    if (runs.slice().sort().join('|') !== wanted.slice().sort().join('|')) errors.push('Ungewollte Buchstabenfolge');
    if (new Set(p.words.map(w => w.answer)).size !== p.words.length) errors.push('Doppeltes Wort');
    // Zusammenhängend
    const reach = new Set([0]);
    const queue = [0];
    while (queue.length) {
      for (const k of p.words[queue.pop()].cells) {
        for (const n of owners[k]) if (!reach.has(n)) { reach.add(n); queue.push(n); }
      }
    }
    if (reach.size !== p.words.length) errors.push('Nicht zusammenhängend');
    if (owners.filter(o => o.length === 2).length !== p.crossings) errors.push('Kreuzungszahl');
    if (p.words.length < MIN_WORDS || p.words.length > MAX_WORDS) errors.push('Wortzahl ' + p.words.length);
    return errors;
  }

  /** opts: rows, cols (Standard 13 x 13), min/max Wörter als Ziel, recent (zuletzt benutzte Antworten), random */
  function generate(words, opts = {}) {
    const rnd = opts.random || Math.random;
    const recent = new Set(opts.recent || []);
    const { rows = SIZE, cols = SIZE, min = 19, max = 23 } = opts;
    let best = null;
    for (let i = 0; i < 40; i++) {
      const target = min + Math.floor(rnd() * (max - min + 1));
      const result = attempt(pickPool(words, recent, rnd, Math.max(rows, cols)), target, rnd, rows, cols);
      if (!best || result.quality > best.quality) best = result;
      if (i >= 15 && best.placed.length >= MIN_WORDS) break;
    }
    const puzzle = finish(best);
    const errors = validate(puzzle);
    if (errors.length) throw new Error(errors.join('; '));
    return puzzle;
  }

  /** Fertiges Gitter kurz aufschreiben: [Zeilen, Spalten, [Antwort, Startfeld, senkrecht?], ...] */
  function pack(p) {
    return [p.rows, p.cols, ...p.words.map(w => [w.answer, w.cells[0], w.dir === 'down' ? 1 : 0])];
  }
  function unpack([, cols, ...list], words) {
    const byAnswer = new Map(words.map(w => [w.answer, w]));
    const used = new Set();
    let letters = 0;
    const placed = list.map(([answer, start, down]) => {
      const entry = byAnswer.get(answer);
      if (!entry) throw new Error('Wort fehlt: ' + answer);
      letters += answer.length;
      for (let i = 0; i < answer.length; i++) used.add(start + i * (down ? cols : 1));
      return { entry, row: Math.floor(start / cols), col: start % cols, dir: down ? DOWN : ACROSS };
    });
    const puzzle = finish({ placed, crossings: letters - used.size });
    const errors = validate(puzzle);
    if (errors.length) throw new Error(errors.join('; '));
    return puzzle;
  }

  /** Zufall mit festem Startwert: gleicher Text ergibt überall dieselbe Folge. */
  function seeded(text) {
    let a = 2166136261;
    for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const PHONE = { rows: 13, cols: 11, min: 17, max: 20 }; // schmales Gitter fürs Handy

  const api = { generate, pack, unpack, seeded, PHONE, validate, normalize, mentions, SIZE, MIN_WORDS, MAX_WORDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Kreuzwort = api;
})(typeof self !== 'undefined' ? self : this);
