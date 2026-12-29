'use strict';
(async function () {
  const $ = id => document.getElementById(id);
  const KEY = 'kreuzwort-v1';
  const { generate, normalize } = window.Kreuzwort;
  const input = $('write');

  // ---------- Speicher ----------
  let store = {};
  try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* neu anfangen */ }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); }
    catch (e) { say('Speichern klappt gerade nicht. Ist der private Modus an?'); }
  }

  // ---------- Darstellung ----------
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    const dark = store.theme ? store.theme === 'dark' : systemDark.matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]').content = dark ? '#11151d' : '#e8ecf2';
    $('theme').textContent = dark ? 'Hell' : 'Dunkel';
  }
  systemDark.addEventListener('change', applyTheme);
  $('theme').onclick = () => {
    store.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    save(); applyTheme();
  };
  applyTheme();

  // ---------- Zustand ----------
  let words = null;
  let game = store.game || null;    // { puzzle, letters, locked, bad, done }
  let word = null;                  // ausgewähltes Wort
  let cell = null;                  // zuletzt angetipptes Feld (Gitterindex)
  let single = false;               // nur dieses eine Feld beschreiben
  let base = [];                    // Buchstaben vor der aktuellen Eingabe
  let erasing = false;
  let idle = 0;
  let cellEls = [];

  const say = text => { $('message').textContent = text; };
  const wordsAt = k => game.puzzle.words.filter(w => w.cells.includes(k));
  const isFull = w => w.cells.every(k => game.letters[k]);
  const isRight = k => game.letters[k] === game.puzzle.solution[k];

  // ---------- Zeichnen ----------
  function build() {
    const p = game.puzzle;
    const grid = $('grid');
    grid.style.setProperty('--rows', p.rows);
    grid.style.setProperty('--cols', p.cols);
    grid.replaceChildren();
    cellEls = p.solution.map((s, k) => {
      if (!s) return null;
      const el = document.createElement('div');
      el.className = 'cell';
      el.dataset.k = k;
      el.style.gridArea = `${Math.floor(k / p.cols) + 1} / ${k % p.cols + 1}`;
      const first = p.words.find(w => w.cells[0] === k);
      if (first) el.append(Object.assign(document.createElement('small'), { textContent: first.number }));
      el.append(document.createElement('span'));
      grid.append(el);
      return el;
    });
    for (const dir of ['across', 'down']) {
      $(dir).replaceChildren(...p.words.filter(w => w.dir === dir).map(w => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.append(Object.assign(document.createElement('b'), { textContent: w.number }),
          Object.assign(document.createElement('span'), { textContent: `${w.clue} (${w.answer.length})` }));
        b.onclick = () => select(w, null);
        li.append(b);
        return li;
      }));
      $(dir).scrollTop = 0;
    }
  }

  function draw() {
    if (!game) return;
    const p = game.puzzle;
    cellEls.forEach((el, k) => {
      if (!el) return;
      el.lastChild.textContent = game.letters[k];
      el.classList.toggle('in-word', !!word && word.cells.includes(k));
      el.classList.toggle('now', k === cell);
      el.classList.toggle('good', !!game.locked[k]);
      el.classList.toggle('bad', !!game.bad[k]);
    });
    for (const dir of ['across', 'down']) {
      p.words.filter(w => w.dir === dir).forEach((w, i) => {
        const b = $(dir).children[i].firstChild;
        b.setAttribute('aria-current', w === word);
        b.classList.toggle('solved', w.cells.every(k => game.locked[k]));
        b.classList.toggle('full', isFull(w));
      });
    }
    const total = p.solution.filter(Boolean).length;
    $('progress').textContent = `${game.letters.filter(Boolean).length} von ${total} Feldern` +
      (store.solved ? ` · ${store.solved} gelöst` : '');
    $('slots').replaceChildren(...(word ? word.cells : []).map((k, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'slot' + (k === cell ? ' now' : '') + (game.locked[k] ? ' good' : '') + (game.bad[k] ? ' bad' : '');
      b.textContent = game.letters[k];
      b.setAttribute('aria-label', `Buchstabe ${i + 1}: ${game.letters[k] || 'leer'}`);
      b.onclick = () => {
        if (erasing) { wipe(k); return; }
        single = true; cell = k; startInput();
        say(game.locked[k] ? 'Dieser Buchstabe stimmt schon.' : 'Schreib jetzt nur diesen einen Buchstaben.');
        draw();
      };
      return b;
    }));
    $('clue-no').textContent = word ? `${word.number} ${word.dir === 'across' ? 'waagerecht' : 'senkrecht'}` : '';
    $('clue-text').textContent = word ? `${word.clue} (${word.answer.length})` : 'Tippe ein Feld oder einen Hinweis an.';
  }

  // ---------- Auswahl ----------
  function startInput() {
    clearTimeout(idle);
    if (input.value) input.value = '';
    base = game.letters.slice();
  }

  function select(w, k) {
    word = w; cell = k; single = false;
    startInput(); say(''); draw();
    const i = game.puzzle.words.filter(x => x.dir === w.dir).indexOf(w);
    const item = $(w.dir).children[i], list = $(w.dir);
    if (item.offsetTop - list.offsetTop < list.scrollTop ||
        item.offsetTop - list.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = item.offsetTop - list.offsetTop - list.clientHeight / 3;
    }
  }

  function tapCell(k) {
    const options = wordsAt(k);
    let next = options[0];
    if (word && options.includes(word)) {
      // zweites Tippen auf dieselbe Kreuzung wechselt die Richtung
      next = (k === cell && options.length > 1) ? options.find(w => w !== word) : word;
    } else if (word) {
      next = options.find(w => w.dir === word.dir) || next;
    }
    select(next, k);
  }

  const cellFrom = e => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const c = el && el.closest('.cell');
    return c ? +c.dataset.k : null;
  };
  let rubbing = false;
  $('grid').addEventListener('pointerdown', e => {
    if (!game) return;
    const k = cellFrom(e);
    if (k === null) return;
    e.preventDefault();
    if (erasing) { rubbing = true; wipe(k); return; }
    tapCell(k);
    // Mit Maus/Tastatur direkt lostippen; bei Pencil und Finger soll keine Bildschirmtastatur aufgehen.
    if (e.pointerType === 'mouse') input.focus();
  });
  addEventListener('pointermove', e => {
    if (!rubbing) return;
    const k = cellFrom(e);
    if (k !== null) wipe(k);
  });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { rubbing = false; });

  // ---------- Schreiben ----------
  // Scribble liefert den Text stückweise. Das Feld selbst wird dabei nicht angefasst,
  // sonst bricht iPadOS die Erkennung ab. Verteilt wird nur ins Gitter.
  const LOOKALIKE = { '0': 'O', '1': 'I', '5': 'S', '8': 'B', '|': 'I' };
  input.addEventListener('input', () => {
    if (!word) { say('Wähl zuerst ein Feld oder einen Hinweis aus.'); return; }
    clearTimeout(idle);
    const typed = normalize(input.value.replace(/[0158|]/g, c => LOOKALIKE[c]));
    const targets = single ? [cell] : word.cells;
    targets.forEach((k, i) => {
      if (game.locked[k]) return;
      const letter = typed[i] || base[k];
      if (letter !== game.letters[k]) { game.letters[k] = letter; game.bad[k] = 0; }
    });
    say(typed.length > targets.length && !single ? `Das Wort hat nur ${targets.length} Buchstaben, der Rest fällt weg.` : '');
    save(); draw();
    if (typed.length >= targets.length) {
      // Kurz warten, dann das Feld frei machen, damit ein neuer Versuch von vorn beginnt.
      idle = setTimeout(() => { single = false; startInput(); draw(); finishCheck(); }, 1500);
    }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('check').click(); } });

  // ---------- Werkzeuge ----------
  function wipe(k) {
    if (game.locked[k] || !game.letters[k]) return;
    game.letters[k] = ''; game.bad[k] = 0;
    startInput(); save(); draw();
  }

  $('clear').onclick = () => {
    if (!word) return;
    word.cells.forEach(k => { if (!game.locked[k]) { game.letters[k] = ''; game.bad[k] = 0; } });
    single = false;
    startInput(); say(''); save(); draw();
  };

  $('erase').onclick = () => {
    erasing = !erasing;
    $('erase').setAttribute('aria-pressed', erasing);
    document.body.classList.toggle('erasing', erasing);
    say(erasing ? 'Radierer an: über Felder tippen oder streichen.' : '');
  };

  $('check').onclick = () => {
    if (!word) { say('Wähl zuerst ein Wort aus.'); return; }
    const filled = word.cells.filter(k => game.letters[k]);
    if (!filled.length) { say('Hier steht noch nichts.'); return; }
    const wrong = filled.filter(k => !isRight(k));
    wrong.forEach(k => { game.bad[k] = 1; });
    single = false; startInput();
    if (wrong.length) say(wrong.length === 1 ? '1 Buchstabe stimmt nicht.' : `${wrong.length} Buchstaben stimmen nicht.`);
    else if (filled.length < word.cells.length) say('Bis hierhin richtig, es fehlt aber noch was.');
    else { word.cells.forEach(k => { game.locked[k] = 1; }); say('Richtig!'); }
    save(); draw(); finishCheck();
  };

  $('reveal').onclick = () => {
    if (!word) { say('Wähl zuerst ein Wort aus.'); return; }
    const open = word.cells.filter(k => !isRight(k));
    if (!open.length) { say('Hier stimmt schon alles.'); return; }
    const k = open.includes(cell) ? cell : open[0];
    game.letters[k] = game.puzzle.solution[k];
    game.locked[k] = 1; game.bad[k] = 0;
    single = false; startInput(); say(''); save(); draw(); finishCheck();
  };

  function finishCheck() {
    if (game.done) return;
    const all = game.puzzle.solution.map((s, k) => k).filter(k => game.puzzle.solution[k]);
    if (!all.every(k => game.letters[k])) return;
    const wrong = all.filter(k => !isRight(k)).length;
    if (wrong) { say('Alles ausgefüllt, aber irgendwo steckt noch ein Fehler.'); return; }
    game.done = true;
    all.forEach(k => { game.locked[k] = 1; });
    store.solved = (store.solved || 0) + 1;
    save(); draw();
    ask('Gelöst!', `Alle ${game.puzzle.words.length} Wörter stimmen.`, 'Neues Rätsel', 'Gitter anschauen', newGame);
  }

  function ask(title, text, yes, no, action) {
    $('dialog-title').textContent = title;
    $('dialog-text').textContent = text;
    $('dialog-yes').textContent = yes;
    $('dialog-no').textContent = no;
    $('dialog-yes').onclick = () => { $('dialog').close(); action(); };
    $('dialog-no').onclick = () => $('dialog').close();
    $('dialog').showModal();
  }

  function newGame() {
    if (!words) { say('Die Wortliste fehlt. Öffne die App einmal mit Internet.'); return; }
    clearTimeout(idle);
    let puzzle;
    try { puzzle = generate(words, { recent: store.recent }); }
    catch (e) { say('Das hat nicht geklappt. Tipp nochmal auf „Neues Rätsel“.'); return; }
    const n = puzzle.solution.length;
    game = store.game = { puzzle, letters: Array(n).fill(''), locked: Array(n).fill(0), bad: Array(n).fill(0), done: false };
    store.recent = puzzle.words.map(w => w.answer).concat(store.recent || []).slice(0, 150);
    word = null; cell = null; single = false;
    if (erasing) $('erase').click();
    build(); select(puzzle.words[0], null); save();
  }

  $('new').onclick = () => {
    if (game && !game.done && game.letters.some(Boolean)) {
      ask('Neues Rätsel?', 'Dein aktuelles Rätsel ist dann weg.', 'Neues Rätsel', 'Weiter lösen', newGame);
    } else newGame();
  };

  // ---------- Start ----------
  if (game) { build(); select(game.puzzle.words[0], null); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  try { words = await (await fetch('words.json')).json(); } catch (e) { /* Hinweis kommt in newGame */ }
  if (!game) newGame();
})();
