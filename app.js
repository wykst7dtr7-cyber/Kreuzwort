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

  let lastWritten = null;           // zuletzt beschriebenes Feld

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
    drawSlots();
    $('clue-no').textContent = word ? `${word.number} ${word.dir === 'across' ? 'waagerecht' : 'senkrecht'}` : '';
    $('clue-text').textContent = word ? `${word.clue} (${word.answer.length})` : 'Tippe ein Feld oder einen Hinweis an.';
  }

  let slotWord = null;
  function drawSlots() {
    if (slotWord !== word) {
      slotWord = word;
      $('slots').style.setProperty('--n', word ? word.cells.length : 1);
      $('slots').replaceChildren(...(word ? word.cells : []).map(k => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.k = k;
        b.append(document.createElement('span'));
        b.onclick = () => tapSlot(k);
        return b;
      }));
    }
    [...$('slots').children].forEach((b, i) => {
      const k = word.cells[i];
      const inking = b.classList.contains('inking') ? ' inking' : '';
      b.className = 'slot' + (k === cell ? ' now' : '') + (game.locked[k] ? ' good' : '') + (game.bad[k] ? ' bad' : '') + inking;
      b.firstChild.textContent = game.letters[k];
      b.setAttribute('aria-label', `Buchstabe ${i + 1}: ${game.letters[k] || 'leer'}`);
    });
  }

  function tapSlot(k) {
    if (erasing) { wipe(k); return; }
    single = true; cell = k; startInput();
    say(game.locked[k] ? 'Dieser Buchstabe stimmt schon.' : '');
    draw();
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

  // ---------- Pencil, Finger, Maus ----------
  // Pencil schreibt direkt in die Kästchen, Finger und Maus wählen nur aus.
  const ink = window.createInk({
    surfaces: [$('grid'), $('slots')],
    onTap: (k, surface) => surface === $('slots') ? tapSlot(k) : tapCell(k),
    onWide: () => say('Schreib in jedes Kästchen einen einzelnen Buchstaben.'),
    mayWrite: k => { if (game.locked[k]) say('Dieser Buchstabe stimmt schon.'); return !game.locked[k]; },
    onLetter: writeLetter
  });

  /** Zum beschriebenen Feld das passende Wort markieren. */
  function follow(k) {
    if (!word || !word.cells.includes(k)) {
      const options = wordsAt(k);
      word = options.find(w => lastWritten !== null && w.cells.includes(lastWritten)) || options[0];
    }
    lastWritten = k; cell = k; single = false;
  }

  function writeLetter(k, guesses) {
    if (!guesses) { say('Die Handschrifterkennung lädt noch. Versuch es gleich nochmal.'); return; }
    follow(k);
    setLetter(k, guesses[0].letter);
    // Unsicher? Dann die nächstbesten Buchstaben zum Antippen anbieten.
    if (guesses[0].p < 0.8 && !game.done) {
      say(`${guesses[0].letter} erkannt. Oder doch:`);
      for (const g of guesses.slice(1, 4)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'alt';
        b.textContent = g.letter;
        b.onclick = () => { say(''); cell = k; setLetter(k, g.letter); };
        $('message').append(b);
      }
    }
  }

  function setLetter(k, letter) {
    if (game.locked[k]) return;
    game.letters[k] = letter; game.bad[k] = 0;
    startInput(); say(''); save(); draw(); checkSoon(500);
  }

  let rubbing = false, penDown = false, penSeen = false, penLast = -Infinity, touch = null;
  const palm = () => penDown || performance.now() - penLast < 800;

  for (const surface of [$('grid'), $('slots')]) {
    surface.addEventListener('pointerdown', e => {
      if (!game) return;
      const inGrid = surface === $('grid');
      if (e.pointerType === 'pen') {
        penSeen = penDown = true; touch = null;
        e.preventDefault();
        if (!erasing) { ink.start(e, surface); return; }
        const el = e.target.closest('[data-k]');
        rubbing = inGrid;
        if (el) wipe(+el.dataset.k);
        return;
      }
      if (!inGrid) return; // Finger und Maus auf dem Streifen: normaler Klick
      const k = cellFrom(e);
      if (k === null) return;
      if (e.pointerType === 'mouse') {
        e.preventDefault();
        if (document.activeElement && document.activeElement !== input) document.activeElement.blur();
        if (erasing) { rubbing = true; wipe(k); } else tapCell(k);
        return;
      }
      if (palm()) return; // aufgelegter Handballen
      if (erasing && !penSeen) { rubbing = true; wipe(k); return; }
      touch = { id: e.pointerId, k, x: e.clientX, y: e.clientY, t: performance.now() };
    });
  }
  addEventListener('pointermove', e => {
    if (e.pointerType === 'pen') ink.move(e);
    if (!rubbing || (e.pointerType === 'touch' && penSeen)) return;
    const k = cellFrom(e);
    if (k !== null) wipe(k);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, e => {
      if (e.pointerType === 'pen') { penDown = false; penLast = performance.now(); ink.end(e); }
      if (e.pointerType !== 'touch' || !penSeen) rubbing = false;
      if (e.pointerType === 'pen') rubbing = false;
      if (touch && e.pointerId === touch.id) {
        const t = touch;
        touch = null;
        if (type === 'pointerup' && !palm() && performance.now() - t.t < 500 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 12) {
          if (erasing) wipe(t.k); else tapCell(t.k);
        }
      }
    });
  }

  // Echte Tastatur: direkt ins markierte Wort tippen
  addEventListener('keydown', e => {
    if (!game || !word || e.metaKey || e.ctrlKey || e.altKey || $('dialog').open || e.target === input) return;
    const at = word.cells.indexOf(cell);
    if (/^[a-zäöüß]$/i.test(e.key)) {
      let i = at >= 0 ? at : Math.max(0, word.cells.findIndex(k => !game.letters[k]));
      for (const letter of normalize(e.key)) {
        if (i >= word.cells.length) break;
        const k = word.cells[i++];
        cell = word.cells[Math.min(i, word.cells.length - 1)];
        setLetter(k, letter);
      }
      draw();
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      const k = at < 0 ? word.cells[word.cells.length - 1] : !game.letters[cell] && at > 0 ? word.cells[at - 1] : cell;
      cell = k; wipe(k); draw();
    }
  });

  // Schreibzeile (Scribble oder Bildschirmtastatur) als Alternative
  function applyLine() {
    document.body.classList.toggle('with-line', !!store.line);
    $('line').setAttribute('aria-pressed', !!store.line);
  }
  $('line').onclick = () => { store.line = !store.line; save(); startInput(); applyLine(); };
  applyLine();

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
      idle = setTimeout(() => { single = false; startInput(); draw(); checkAll(); }, 1200);
    }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkAll(); } });

  // ---------- Werkzeuge ----------
  function wipe(k) {
    if (game.locked[k] || !game.letters[k]) return;
    game.letters[k] = ''; game.bad[k] = 0;
    startInput(); save(); draw();
  }

  $('clear').onclick = () => {
    if (!word) return;
    ink.clear();
    word.cells.forEach(k => { if (!game.locked[k]) { game.letters[k] = ''; game.bad[k] = 0; } });
    single = false;
    startInput(); say(''); save(); draw();
  };

  $('erase').onclick = () => {
    erasing = !erasing;
    $('erase').setAttribute('aria-pressed', erasing);
    document.body.classList.toggle('erasing', erasing);
    say(erasing ? 'Radierer an: über Felder tippen oder streichen.' : '');
    ink.clear();
  };

  // Volle Wörter werden von allein geprüft: richtig = grün und fest, falsche Buchstaben = rot.
  let checkTimer = 0;
  function checkSoon(ms) { clearTimeout(checkTimer); checkTimer = setTimeout(checkAll, ms); }

  function checkAll() {
    clearTimeout(checkTimer);
    if (!game || game.done) return;
    let solved = 0, wrong = 0;
    for (const w of game.puzzle.words) {
      if (!isFull(w) || w.cells.every(k => game.locked[k])) continue;
      const bad = w.cells.filter(k => !isRight(k));
      if (!bad.length) { w.cells.forEach(k => { game.locked[k] = 1; }); solved++; }
      for (const k of bad) if (!game.bad[k]) { game.bad[k] = 1; wrong++; }
    }
    if (solved) say('Richtig!');
    else if (wrong && !$('message').querySelector('.alt')) say(wrong === 1 ? '1 Buchstabe stimmt nicht.' : `${wrong} Buchstaben stimmen nicht.`);
    if (solved || wrong) { save(); draw(); }
    finishCheck();
  }

  $('reveal').onclick = () => {
    if (!word) { say('Wähl zuerst ein Wort aus.'); return; }
    const open = word.cells.filter(k => !isRight(k));
    if (!open.length) { say('Hier stimmt schon alles.'); return; }
    const k = open.includes(cell) ? cell : open[0];
    game.letters[k] = game.puzzle.solution[k];
    game.locked[k] = 1; game.bad[k] = 0;
    single = false; startInput(); say(''); save(); draw(); checkAll();
  };

  function finishCheck() {
    if (game.done) return;
    const all = game.puzzle.solution.map((s, k) => k).filter(k => game.puzzle.solution[k]);
    if (!all.every(isRight)) return;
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
    clearTimeout(idle); clearTimeout(checkTimer);
    let puzzle;
    try { puzzle = generate(words, { recent: store.recent }); }
    catch (e) { say('Das hat nicht geklappt. Tipp nochmal auf „Neues Rätsel“.'); return; }
    const n = puzzle.solution.length;
    game = store.game = { puzzle, letters: Array(n).fill(''), locked: Array(n).fill(0), bad: Array(n).fill(0), done: false };
    store.recent = puzzle.words.map(w => w.answer).concat(store.recent || []).slice(0, 300);
    word = null; cell = null; single = false; lastWritten = null;
    ink.clear();
    if (erasing) $('erase').click();
    build(); select(puzzle.words[0], null); save();
  }

  $('new').onclick = () => {
    if (game && !game.done && game.letters.some(Boolean)) {
      ask('Neues Rätsel?', 'Dein aktuelles Rätsel ist dann weg.', 'Neues Rätsel', 'Weiter lösen', newGame);
    } else newGame();
  };

  // ---------- Updates ----------
  // Der Service Worker lädt neue Versionen komplett im Hintergrund. Sobald eine bereit ist,
  // lädt die App neu: direkt nach dem Öffnen von allein, mitten im Rätseln erst auf Tippen.
  function startUpdates() {
    if (!('serviceWorker' in navigator)) return;
    let fresh = performance.now(), touched = false;
    const hadVersion = !!navigator.serviceWorker.controller;
    addEventListener('pointerdown', () => { touched = true; }, true);
    navigator.serviceWorker.register('sw.js').then(reg => {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        fresh = performance.now(); touched = false;
        reg.update().catch(() => {});
      });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadVersion) return; // allererste Installation
      if (!touched && performance.now() - fresh < 15000) location.reload();
      else $('update').hidden = false;
    });
    $('update').onclick = () => location.reload();
  }

  // ---------- Start ----------
  if (game) { build(); select(game.puzzle.words[0], null); checkAll(); }
  startUpdates();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  try { words = await (await fetch('words.json')).json(); } catch (e) { /* Hinweis kommt in newGame */ }
  if (!game) newGame();
})();
