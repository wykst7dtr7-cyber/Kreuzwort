'use strict';
(async function () {
  const $ = id => document.getElementById(id);
  const KEY = 'kreuzwort-v1';
  const { generate, normalize, unpack, seeded, PHONE } = window.Kreuzwort;
  const input = $('write');

  // ---------- Speicher ----------
  const backup = createBackup(KEY);
  await backup.restore();
  let store = {};
  try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* neu anfangen */ }
  // Jedes Rätsel liegt unter einem eigenen Schlüssel, store.ids kennt alle (neuestes zuerst).
  const gameKey = id => `${KEY}-raetsel-${id}`;
  function loadGame(id) {
    try { return JSON.parse(localStorage.getItem(gameKey(id))); } catch (e) { return null; }
  }
  function writeGame(g) {
    g.saved = Date.now();
    const text = JSON.stringify(g);
    backup.write([[gameKey(g.id), text]]); // zuerst, damit auch bei vollem localStorage eine Kopie bleibt
    localStorage.setItem(gameKey(g.id), text);
  }

  let savedLetters = '';
  function save() {
    try {
      if (game) {
        const now = game.letters.join();
        if (now !== savedLetters) { game.updated = Date.now(); savedLetters = now; }
        writeGame(game);
      }
      store.since = store.since || Date.now();
      store.saved = Date.now();
      const text = JSON.stringify(store);
      backup.write([[KEY, text]]);
      localStorage.setItem(KEY, text);
    }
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

  // ---------- Gerät ----------
  // Handy = schmaler oder flacher Bildschirm. Gilt auch für ein schmales iPad-Fenster in Split View.
  const phoneScreen = matchMedia('(max-width: 599px), (max-height: 499px)');
  const isPhone = () => phoneScreen.matches;
  function applyDevice() { document.body.classList.toggle('phone', isPhone()); }
  applyDevice();

  // ---------- Zustand ----------
  let words = null;
  let game = null;                  // offenes Rätsel: { id, no, puzzle, letters, locked, bad, done, updated }
  let word = null;                  // ausgewähltes Wort
  let cell = null;                  // zuletzt angetipptes Feld (Gitterindex)
  let single = false;               // nur dieses eine Feld beschreiben
  let base = [];                    // Buchstaben vor der aktuellen Eingabe
  let erasing = false;
  let idle = 0;
  let cellEls = [];

  let lastWritten = null;           // zuletzt beschriebenes Feld

  const say = text => { $('message').textContent = text; $('phone-message').textContent = text; };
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
        b.onclick = () => { closeSheet(); select(w, null); };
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
    $('phone-title').textContent = game.daily ? 'Tagesrätsel' : title(game);
    $('phone-count').textContent = game.done ? 'gelöst' : `${game.letters.filter(Boolean).length}/${total}`;
    drawClock();
    $('progress').textContent = `${title(game)} · ` +
      (game.done ? 'gelöst' : `${game.letters.filter(Boolean).length} von ${total} Feldern`);
    drawSlots();
    $('clue-no').textContent = word ? `${word.number} ${word.dir === 'across' ? 'waagerecht' : 'senkrecht'}` : '';
    $('phone-no').textContent = $('clue-no').textContent;
    $('phone-text').textContent = word ? `${word.clue} (${word.answer.length})` : '';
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
    if (k === null && isPhone()) k = nextCell(w, -1);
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
    if (isPhone() && word && k === cell && game.letters[k] && !game.locked[k]) {
      wipe(k); // nochmal auf den Buchstaben tippen nimmt ihn wieder raus
      return;
    }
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
    startInput(); say(''); save(); draw(); checkSoon(isPhone() ? 250 : 500);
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

  // ---------- Tippen: Handy-Tasten und echte Tastatur ----------
  /** Nächstes leeres Feld nach Position i, sonst das nächste änderbare, sonst das letzte. */
  function nextCell(w, i) {
    const open = w.cells.filter(k => !game.locked[k]);
    const after = open.filter(k => w.cells.indexOf(k) > i);
    const found = after.find(k => !game.letters[k]) ?? open.find(k => !game.letters[k]) ?? after[0];
    return found ?? (i >= 0 ? w.cells[i] : w.cells[0]);
  }

  function typeLetter(letter) {
    if (!game || !word || game.done) return;
    if (cell === null || !word.cells.includes(cell)) cell = nextCell(word, -1);
    if (game.locked[cell]) cell = nextCell(word, word.cells.indexOf(cell));
    if (game.locked[cell]) return; // Wort ist schon gelöst
    const k = cell, i = word.cells.indexOf(k), replaced = !!game.letters[k];
    // Beim Überschreiben ein Feld weiter, sonst zum nächsten leeren
    game.letters[k] = letter;
    const step = word.cells.slice(i + 1).find(x => !game.locked[x]);
    cell = replaced ? step ?? k : nextCell(word, i);
    setLetter(k, letter);
  }

  function backspace() {
    if (!game || !word || game.done) return;
    const at = word.cells.indexOf(cell);
    let k = at < 0 ? word.cells[word.cells.length - 1] : cell;
    if (!game.letters[k] || game.locked[k]) {
      k = word.cells.slice(0, Math.max(at, 0)).reverse().find(x => !game.locked[x]) ?? k;
    }
    cell = k;
    wipe(k); say(''); draw();
  }

  addEventListener('keydown', e => {
    if (!game || !word || e.metaKey || e.ctrlKey || e.altKey || $('dialog').open || $('sheet').open || e.target === input) return;
    if (/^[a-zäöüß]$/i.test(e.key)) for (const letter of normalize(e.key)) typeLetter(letter);
    else if (e.key === 'Backspace') { e.preventDefault(); backspace(); }
  });

  // pointerdown statt click: der Buchstabe steht sofort da, auch bei schnellem Tippen mit zwei Daumen
  $('keys').addEventListener('pointerdown', e => {
    const key = e.target.closest('[data-key]');
    if (!key || (e.pointerType === 'mouse' && e.button)) return;
    e.preventDefault();
    key.classList.add('down');
    const up = () => {
      key.classList.remove('down');
      for (const t of ['pointerup', 'pointercancel']) removeEventListener(t, up);
    };
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, up);
    if (key.dataset.key === 'back') backspace(); else typeLetter(key.dataset.key);
  });
  // Bedienung per VoiceOver oder Tab-Taste löst nur click aus (detail 0)
  $('keys').addEventListener('click', e => {
    const key = e.target.closest('[data-key]');
    if (!key || e.detail) return;
    if (key.dataset.key === 'back') backspace(); else typeLetter(key.dataset.key);
  });

  function step(by) {
    if (!game) return;
    const list = game.puzzle.words;
    // Gelöste Wörter überspringen, solange noch etwas offen ist
    const open = w => game.done || !w.cells.every(k => game.locked[k]);
    let i = list.indexOf(word);
    for (let n = 0; n < list.length; n++) {
      i = (i + by + list.length) % list.length;
      if (open(list[i])) break;
    }
    select(list[i], null);
  }
  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);

  // Hinweisliste auf dem Handy: dieselben Listen, nur in einem Blatt von unten
  const cluesHome = $('clues').parentNode;
  function closeSheet() { if ($('sheet').open) $('sheet').close(); }
  $('phone-clue').onclick = () => {
    if (!game) return;
    $('sheet-body').append($('clues'));
    $('sheet').showModal();
    const now = $('clues').querySelector('[aria-current="true"]');
    if (now) now.scrollIntoView({ block: 'center' });
  };
  $('sheet').addEventListener('close', () => cluesHome.append($('clues')));
  $('sheet').addEventListener('click', e => { if (e.target === $('sheet')) closeSheet(); });
  $('sheet-close').onclick = closeSheet;
  phoneScreen.addEventListener('change', () => {
    closeSheet(); applyDevice(); showNews();
    if (game) { ink.clear(); draw(); }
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
    // Solange noch rote Buchstaben im Wort stehen, wird es gerade verbessert: kein neuer Versuch
    const fixing = game.bad.slice(), given = game.locked.slice();
    for (const [i, w] of game.puzzle.words.entries()) {
      if (!isFull(w)) continue;
      if (w.cells.every(k => given[k])) { countWord(i); continue; } // ganz durch Aufdecken oder Kreuzungen
      const bad = w.cells.filter(k => !isRight(k));
      if (!bad.length) { w.cells.forEach(k => { game.locked[k] = 1; }); solved++; countWord(i); }
      else if (!w.cells.some(k => fixing[k])) game.miss[i] = (game.miss[i] || 0) + 1;
      for (const k of bad) if (!game.bad[k]) { game.bad[k] = 1; wrong++; }
    }
    if (solved) say('Richtig!');
    else if (wrong && !$('message').querySelector('.alt')) say(wrong === 1 ? '1 Buchstabe stimmt nicht.' : `${wrong} Buchstaben stimmen nicht.`);
    if (solved || wrong) { save(); draw(); }
    finishCheck();
    // Handy: ist das Wort gelöst, geht es direkt beim nächsten offenen weiter
    if (solved && !game.done && isPhone() && word && word.cells.every(k => game.locked[k])) { step(1); say('Richtig!'); }
  }

  $('reveal').onclick = () => {
    if (!word) { say('Wähl zuerst ein Wort aus.'); return; }
    const open = word.cells.filter(k => !isRight(k));
    if (!open.length) { say('Hier stimmt schon alles.'); return; }
    const k = open.includes(cell) ? cell : open[0];
    game.letters[k] = game.puzzle.solution[k];
    game.locked[k] = 1; game.bad[k] = 0;
    game.puzzle.words.forEach((w, i) => { if (w.cells.includes(k) && !game.tally[i]) game.help[i] = 1; });
    single = false; startInput(); say(''); save(); draw(); checkAll();
  };

  function finishCheck() {
    if (game.done) return;
    const all = game.puzzle.solution.map((s, k) => k).filter(k => game.puzzle.solution[k]);
    if (!all.every(isRight)) return;
    game.done = true;
    all.forEach(k => { game.locked[k] = 1; });
    const text = countGame();
    save(); draw(); syncNow();
    const share = game.daily && !game.again && !game.old;
    ask('Gelöst!', text, [
      ...(share ? [['Ergebnis teilen', shareDaily, 'primary']] : []),
      ['Neues Rätsel', newGame, share ? '' : 'primary'], ['Gitter ansehen'], ['Zur Übersicht', showHome]
    ]);
  }

  /** Dialog mit Knöpfen: [Text, Aktion, Klasse]. Ohne Aktion schließt der Knopf nur. */
  function ask(title, text, buttons) {
    $('dialog-title').textContent = title;
    $('dialog-text').textContent = text;
    $('dialog-buttons').replaceChildren(...buttons.map(([label, action, look]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = look || '';
      b.textContent = label;
      b.onclick = () => { $('dialog').close(); if (action) action(); };
      return b;
    }));
    if (!$('dialog').open) $('dialog').showModal();
  }

  // ---------- Rätsel öffnen ----------
  function openGame(g) {
    if (!g.miss) {
      // Rätsel aus der Zeit vor der Stoppuhr: zählt als gelöst, aber ohne Zeit und Versuche
      Object.assign(g, { time: 0, miss: {}, help: {}, tally: {}, old: g.letters.some(Boolean) || !!g.counted });
    }
    lastTick = performance.now();
    clearTimeout(idle); clearTimeout(checkTimer);
    game = g;
    savedLetters = g.letters.join();
    word = null; cell = null; single = false; lastWritten = null;
    ink.clear();
    if (erasing) $('erase').click();
    document.body.classList.remove('at-home');
    build(); select(g.puzzle.words[0], null); checkAll();
  }

  function newGame() {
    const fail = text => ask('Kein neues Rätsel', text, [['Okay', null, 'primary']]);
    if (!words) { fail('Die Wortliste fehlt. Öffne die App einmal mit Internet.'); return; }
    let puzzle;
    try { puzzle = generate(words, Object.assign({ recent: store.recent }, isPhone() ? PHONE : {})); }
    catch (e) { fail('Das hat nicht geklappt. Versuch es einfach nochmal.'); return; }
    // Nie angefangene Rätsel nicht ansammeln
    for (const g of store.ids.map(loadGame)) if (g && !g.done && !g.counted && !g.letters.some(Boolean) && g.daily !== today()) forget(g.id);
    const n = puzzle.solution.length;
    store.count = (store.count || 0) + 1;
    const g = {
      id: Date.now().toString(36), no: store.count, updated: Date.now(), done: false, puzzle,
      letters: Array(n).fill(''), locked: Array(n).fill(0), bad: Array(n).fill(0),
      time: 0, miss: {}, help: {}, tally: {}, old: false
    };
    store.ids.unshift(g.id);
    store.recent = puzzle.words.map(w => w.answer).concat(store.recent || []).slice(0, 300);
    openGame(g); save();
  }

  // ---------- Rätsel des Tages ----------
  // daily.json enthält pro Datum ein festes Gitter, damit alle dasselbe lösen, egal welche Version
  // oder welches Gerät. Der Tag wechselt für alle um Mitternacht deutscher Zeit.
  let daily = null;
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const dayText = (day, style) => new Date(day + 'T12:00').toLocaleDateString('de-DE', style);
  const title = g => g.daily ? `Tagesrätsel ${dayText(g.daily, { day: 'numeric', month: 'numeric' })}` : `Rätsel ${g.no}`;

  function openDaily() {
    const day = today(), id = 'tag-' + day, old = loadGame(id);
    if (old) { if (old.done || filled(old)) choose(old); else openGame(old); return; }
    let puzzle;
    try {
      puzzle = daily && daily[day] ? unpack(daily[day], words)
        : generate(words, Object.assign({ random: seeded(day) }, PHONE));
    } catch (e) { ask('Kein Tagesrätsel', 'Öffne die App einmal mit Internet und versuch es nochmal.', [['Okay', null, 'primary']]); return; }
    const n = puzzle.solution.length;
    const g = {
      id, daily: day, updated: Date.now(), done: false, puzzle,
      letters: Array(n).fill(''), locked: Array(n).fill(0), bad: Array(n).fill(0),
      time: 0, miss: {}, help: {}, tally: {}, old: false
    };
    store.ids = [id, ...store.ids.filter(x => x !== id)];
    store.recent = puzzle.words.map(w => w.answer).concat(store.recent || []).slice(0, 300);
    openGame(g); save();
  }

  function drawDaily() {
    const day = today(), g = loadGame('tag-' + day);
    $('daily-day').textContent = dayText(day, { day: 'numeric' });
    $('daily-month').textContent = dayText(day, { month: 'short' }).replace('.', '');
    $('daily-text').textContent = !g || !filled(g) ? 'Heute für alle dasselbe Gitter.'
      : g.done ? `Geschafft${g.time && !g.old ? ` in ${clock(g.time)}` : ''}! Morgen gibt es ein neues.` : `${filled(g)} von ${size(g)} Feldern ausgefüllt`;
    $('daily').textContent = !g || !filled(g) ? 'Heute spielen' : g.done ? 'Ansehen' : 'Weiterlösen';
  }

  function forget(id) {
    localStorage.removeItem(gameKey(id));
    backup.write([], [gameKey(id)]);
    store.ids = store.ids.filter(x => x !== id);
  }

  function restart(g) {
    for (const [list, empty] of [[g.letters, ''], [g.locked, 0], [g.bad, 0]]) list.fill(empty);
    g.done = false;
    // Einmal gelöst: jede weitere Runde ist nur zum Spaß. Sonst laufen Zeit und Versuche weiter.
    if (g.counted) Object.assign(g, { again: true, old: false, time: 0, miss: {}, help: {}, tally: {} });
    openGame(g); save();
  }

  // ---------- Stoppuhr, Versuche und Rekorde ----------
  // Pro Rätsel: time (ms), miss (falsche Versuche je Wort), help (aufgedeckt), tally (schon gezählt).
  // store.stats sammelt alles, was zum ersten Mal gelöst wurde.
  function clock(ms) {
    const s = Math.floor(ms / 1000), two = n => String(n).padStart(2, '0');
    return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  }
  function drawClock() {
    const text = !game || game.old ? '' : clock(game.time);
    $('clock').textContent = text; $('phone-clock').textContent = text;
  }

  let lastTick = 0, unsaved = 0;
  /** Zählt nur, solange das Rätsel offen und sichtbar ist. Pausen (iPad gesperrt) zählen nicht. */
  function tick() {
    const now = performance.now(), passed = now - lastTick;
    lastTick = now;
    if (!game || game.done || game.old || document.hidden || passed > 3000) return;
    game.time += passed; unsaved += passed;
    drawClock();
    if (unsaved > 5000) { unsaved = 0; save(); }
  }
  setInterval(tick, 500);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (game) save(); } else lastTick = performance.now();
  });
  addEventListener('pagehide', () => { if (game) save(); });

  const TRIES = ['first', 'second', 'third', 'more'];
  function countWord(i) {
    if (game.tally[i] || game.old) return;
    const kind = game.help[i] ? 'help' : TRIES[Math.min(game.miss[i] || 0, 3)];
    game.tally[i] = kind;
    if (!game.again) store.stats[kind] = (store.stats[kind] || 0) + 1;
  }

  /** Trägt ein gelöstes Rätsel ein und liefert den Text dazu. */
  function countGame() {
    const s = store.stats, total = game.puzzle.words.length;
    if (!game.counted) { store.solved = (store.solved || 0) + 1; game.counted = true; }
    if (game.old) return `Alle ${total} Wörter stimmen.`;
    tick();
    game.puzzle.words.forEach((w, i) => countWord(i));
    const sec = Math.max(1, Math.floor(game.time / 1000)), helped = Object.keys(game.help).length > 0;
    const first = Object.values(game.tally).filter(t => t === 'first').length;
    let text = `Zeit: ${clock(game.time)}. ${first} von ${total} Wörtern im 1. Versuch.`;
    if (game.again) return text + ' Diese Runde zählt nicht für deine Rekorde.';
    if (helped) text += ' Mit Aufdecken zählt die Zeit nicht als Bestzeit.';
    else if (!s.best || sec < s.best) { if (s.best) text += ' Neue Bestzeit!'; s.best = sec; }
    if (!helped) { s.timed = (s.timed || 0) + 1; s.sum = (s.sum || 0) + sec; }
    if (game.daily && game.daily >= (s.day || '')) Object.assign(s, { day: game.daily, daySec: sec, dayHelp: helped });
    return text;
  }

  function shareText(text) {
    if (navigator.share) { navigator.share({ text }).catch(() => {}); return; }
    navigator.clipboard.writeText(text).then(() => ask('Kopiert', 'Der Text liegt jetzt in deiner Zwischenablage.', [['Okay', null, 'primary']]), () => {});
  }
  const LINK = 'https://wykst7dtr7-cyber.github.io/Kreuzwort/';
  function shareDaily() {
    if (!game) return;
    const first = Object.values(game.tally).filter(t => t === 'first').length;
    shareText(`checkst du? Rätsel des Tages vom ${dayText(game.daily, { day: 'numeric', month: 'long' })}: ${clock(game.time)}${Object.keys(game.help).length ? ' (mit Aufdecken)' : ''}, ${first} von ${game.puzzle.words.length} Wörtern im 1. Versuch. Schaffst du das schneller? ${LINK}`);
  }

  function drawStats() {
    const s = store.stats, words = [...TRIES, 'help'].map(k => s[k] || 0), sum = words.reduce((a, b) => a + b);
    $('stat-solved').textContent = store.solved || 0;
    $('stat-best').textContent = s.best ? clock(s.best * 1000) : '–';
    $('stat-mean').textContent = s.timed ? clock(s.sum / s.timed * 1000) : '–';
    $('tries').replaceChildren(...['1. Versuch', '2. Versuch', '3. Versuch', 'Später', 'Aufgedeckt'].map((name, i) => {
      const li = document.createElement('li'), label = document.createElement('span'), bar = document.createElement('i'), n = document.createElement('b');
      label.textContent = name; n.textContent = words[i];
      bar.style.setProperty('--share', sum ? words[i] / sum : 0);
      li.append(label, bar, n);
      return li;
    }));
  }

  // ---------- Freunde ----------
  const net = createNet({ state: () => store.net, save, onChange: () => { if (!game) drawFriends(); } });
  const mine = () => {
    const s = store.stats, n = k => s[k] || 0;
    return {
      name: store.net.name, solved: store.solved || 0, best: n('best'), first: n('first'), second: n('second'), third: n('third'),
      more: n('more'), help: n('help'), day: s.day || '', daySec: n('daySec'), dayHelp: !!s.dayHelp
    };
  };
  const syncNow = () => net.sync(mine);
  addEventListener('online', syncNow);

  let order = 'day';
  function drawFriends() {
    const me = store.net, joined = !!me.name;
    $('join').hidden = joined; $('ranking').hidden = !joined;
    if (!joined) return;
    const now = today(), rows = [Object.assign(mine(), { me: true }), ...me.friends];
    const share = r => { const n = r.first + r.second + r.third + r.more + r.help; return n ? r.first / n : -1; };
    // Kleiner ist besser. Wer heute ohne Aufdecken gelöst hat, steht vor allen mit Hilfe.
    const rank = {
      day: r => r.day === now ? r.daySec + (r.dayHelp ? 1e8 : 0) : Infinity,
      best: r => r.best || Infinity, solved: r => -r.solved, first: r => -share(r)
    };
    const show = {
      day: r => r.day === now ? clock(r.daySec * 1000) + (r.dayHelp ? '*' : '') : '–',
      best: r => r.best ? clock(r.best * 1000) : '–', solved: r => String(r.solved),
      first: r => share(r) < 0 ? '–' : Math.round(share(r) * 100) + ' %'
    };
    const by = rank[order];
    rows.sort((a, b) => by(a) === by(b) ? a.name.localeCompare(b.name, 'de') : by(a) < by(b) ? -1 : 1);
    document.querySelectorAll('#table th[data-by]').forEach(th => th.setAttribute('aria-sort', th.dataset.by === order ? 'ascending' : 'none'));
    $('rows').replaceChildren(...rows.map(r => {
      const tr = document.createElement('tr'), first = document.createElement('th');
      first.scope = 'row';
      const place = document.createElement('b'), name = document.createElement(r.me ? 'span' : 'button');
      const valid = by(r) !== Infinity && !(order === 'first' && share(r) < 0);
      place.textContent = valid ? rows.filter(x => by(x) < by(r)).length + 1 : '–';
      name.textContent = r.name;
      if (!r.me) { name.type = 'button'; name.onclick = () => friendInfo(r); }
      first.append(place, name);
      tr.className = r.me ? 'me' : '';
      tr.append(first, ...['day', 'best', 'solved', 'first'].map(k => Object.assign(document.createElement('td'), { textContent: show[k](r), className: k === order ? 'by' : '' })));
      return tr;
    }));
    const notes = [];
    if (!me.friends.length) notes.push('Noch keine Freunde dabei. Tausch mit ihnen deinen Code.');
    if (rows.some(r => r.day === now && r.dayHelp)) notes.push('* mit Aufdecken gelöst.');
    if (me.problem === 'gesperrt') notes.push('Die Online-Rangliste wird noch eingerichtet. Deine Rekorde sind gespeichert.');
    else if (me.problem) notes.push('Gerade offline. Deine Rekorde sind gespeichert und werden später geteilt.');
    $('friends-note').textContent = notes.join(' ');
    $('friends-note').hidden = !notes.length;
  }
  document.querySelectorAll('#table th[data-by] button').forEach(b => { b.onclick = () => { order = b.parentNode.dataset.by; drawFriends(); }; });

  /** Eingabefenster. action liefert einen Fehlertext oder nichts, wenn alles geklappt hat. */
  function form({ title: head, text, label, value = '', max, code, yes, action, extra = [] }) {
    $('form-title').textContent = head;
    $('form-text').textContent = text;
    $('form-label').textContent = label;
    $('form-error').textContent = '';
    $('form-code').hidden = !code;
    if (code) $('my-code').textContent = code;
    const field = $('form-input');
    field.value = value; field.maxLength = max;
    field.autocapitalize = code ? 'characters' : 'words';
    const go = $('form-yes');
    go.textContent = yes; go.disabled = false;
    $('form-extra').replaceChildren(...extra.map(([name, run]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
      b.onclick = () => { $('form').close(); run(); };
      return b;
    }));
    $('form-body').onsubmit = async e => {
      e.preventDefault();
      if (go.disabled) return;
      go.disabled = true; $('form-error').textContent = '';
      const problem = await action(field.value.trim());
      go.disabled = false;
      if (problem) $('form-error').textContent = problem; else $('form').close();
    };
    $('form').showModal();
  }
  $('form-no').onclick = () => $('form').close();
  $('share-code').onclick = () => shareText(`Fordere mich bei „checkst du?“ heraus! Öffne ${LINK}, gib deinen Namen ein, tipp auf „Freund hinzufügen“ und gib meinen Code ein: ${store.net.code}`);

  function editName() {
    const old = store.net.name;
    form({
      title: old ? 'Dein Profil' : 'Wie heißt du?', label: 'Name', value: old, max: 16, yes: 'Speichern',
      text: 'Deine Freunde sehen deinen Namen, deine Zeiten und deine Versuche. Ein Spitzname reicht.',
      extra: old ? [['Online-Profil löschen', leave]] : [],
      action: name => {
        if (!name) return 'Gib einen Namen ein.';
        store.net.name = name.slice(0, 16); save(); drawFriends(); syncNow();
      }
    });
  }
  $('join-button').onclick = editName;
  $('profile').onclick = editName;

  $('add-friend').onclick = async () => {
    if (!store.net.code) {
      $('add-friend').disabled = true;
      await syncNow();
      $('add-friend').disabled = false;
      if (!store.net.code) {
        ask('Gerade nicht möglich', store.net.problem === 'gesperrt' ? 'Die Online-Rangliste wird noch eingerichtet. Versuch es später nochmal.' : 'Für Freunde brauchst du kurz Internet.', [['Okay', null, 'primary']]);
        return;
      }
    }
    form({
      title: 'Freund hinzufügen', text: 'Es reicht, wenn einer von euch den Code des anderen eingibt.',
      label: 'Code von deinem Freund', max: 9, code: store.net.code, yes: 'Hinzufügen',
      action: async text => {
        const friend = await net.find(text);
        if (typeof friend === 'string') return friend;
        try { await net.add(friend); } catch (e) { return 'Das hat nicht geklappt. Versuch es nochmal.'; }
        await syncNow();
      }
    });
  };

  function friendInfo(f) {
    ask(f.name, `${f.solved} Rätsel gelöst, Bestzeit ${f.best ? clock(f.best * 1000) : 'noch keine'}. Wörter im 1. Versuch: ${f.first}, im 2.: ${f.second}, im 3.: ${f.third}, später: ${f.more}, aufgedeckt: ${f.help}.`, [
      ['Okay', null, 'primary'],
      ['Freund entfernen', () => ask(`${f.name} entfernen?`, 'Ihr seht eure Ergebnisse dann gegenseitig nicht mehr.', [
        ['Entfernen', () => net.remove(f.uid).then(drawFriends, () => ask('Nicht entfernt', 'Dafür brauchst du kurz Internet.', [['Okay', null, 'primary']])), 'danger'], ['Behalten']
      ])]
    ]);
  }

  function leave() {
    ask('Online-Profil löschen?', 'Dein Name, deine Ergebnisse und deine Freundesliste werden online gelöscht. Deine Rätsel und deine Statistik bleiben auf diesem Gerät.', [
      ['Löschen', async () => {
        try { await net.leave(); } catch (e) { ask('Nicht gelöscht', 'Dafür brauchst du kurz Internet.', [['Okay', null, 'primary']]); return; }
        store.net = { name: '', friends: [] }; save(); drawFriends();
      }, 'danger'], ['Behalten']
    ]);
  }

  // ---------- Übersicht ----------
  const filled = g => g.letters.filter(Boolean).length;
  const size = g => g.puzzle.solution.filter(Boolean).length;

  function when(time) {
    const day = t => new Date(t).setHours(0, 0, 0, 0);
    const days = Math.round((day(Date.now()) - day(time)) / 864e5);
    if (days <= 0) return 'Heute';
    if (days === 1) return 'Gestern';
    return new Date(time).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  }

  /** Kleines Abbild des Gitters: leere und ausgefüllte Felder, ohne Buchstaben. */
  function preview(g) {
    const { rows, cols, solution } = g.puzzle;
    const path = test => solution.map((s, k) => s && test(k)
      ? `M${k % cols + 0.05} ${Math.floor(k / cols) + 0.05}h.9v.9h-.9z` : '').join('');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${cols} ${rows}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'preview');
    for (const [name, test] of [['open', k => !g.letters[k]], ['fill', k => g.letters[k]]]) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('class', name);
      p.setAttribute('d', path(test));
      svg.append(p);
    }
    return svg;
  }

  function choose(g) {
    const keep = !g.done && g.daily === today(); // das heutige Tagesrätsel lässt sich nicht löschen und mit neuer Zeit starten
    const name = title(g);
    const remove = ['Löschen', () => ask(`${name} löschen?`, 'Das lässt sich nicht rückgängig machen.', [
      ['Löschen', () => { forget(g.id); save(); showHome(); }, 'danger'], ['Behalten']
    ]), 'quiet'];
    if (g.done) {
      ask(name, 'Dieses Rätsel hast du gelöst. Willst du es so lassen oder nochmal von vorn beginnen?', [
        ['Gelöstes Gitter ansehen', () => openGame(g), 'primary'], ['Von vorn beginnen', () => restart(g)], ...(g.daily === today() ? [] : [remove])
      ]);
    } else if (filled(g)) {
      ask(name, `${filled(g)} von ${size(g)} Feldern sind ausgefüllt. Willst du beim gleichen Stand weitermachen oder von vorn beginnen?${g.old || g.again ? '' : ' Deine Zeit läuft in beiden Fällen weiter.'}`, [
        ['Weitermachen', () => openGame(g), 'primary'], ['Von vorn beginnen', () => restart(g)], ...(keep ? [] : [remove])
      ]);
    } else openGame(g);
  }

  function tile(g) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tile' + (g.done ? ' done' : '');
    const text = (tag, content) => Object.assign(document.createElement(tag), { textContent: content });
    const status = g.done ? `${g.time && !g.old ? clock(g.time) : 'Gelöst'} · ${when(g.updated)}` : filled(g) ? `${filled(g)} von ${size(g)} Feldern` : 'Noch leer';
    const frame = document.createElement('span');
    frame.className = 'frame';
    frame.append(preview(g));
    b.append(frame, text('strong', title(g)), text('small', status));
    b.onclick = () => choose(g);
    li.append(b);
    return li;
  }

  function showHome() {
    closeSheet();
    if (game) {
      ink.flush();
      checkAll();
      if ($('dialog').open) return; // gerade gelöst: erst gratulieren
      save();
    }
    clearTimeout(idle); clearTimeout(checkTimer);
    game = null; word = null; cell = null;
    document.body.classList.add('at-home');
    $('progress').textContent = '';

    const all = store.ids.map(loadGame).filter(Boolean).sort((a, b) => b.updated - a.updated);
    const open = all.filter(g => !g.done), done = all.filter(g => g.done);
    const last = open[0];
    $('resume').hidden = !last;
    $('home').classList.toggle('first', !last);
    if (last) {
      const share = filled(last) / size(last);
      $('resume-title').textContent = title(last);
      $('resume-text').textContent = filled(last) ? `${filled(last)} von ${size(last)} Feldern ausgefüllt` : `${last.puzzle.words.length} Wörter, noch leer`;
      $('resume-bar').style.setProperty('--share', share);
      $('resume-preview').replaceChildren(preview(last));
      $('continue').textContent = filled(last) ? 'Weiterlösen' : 'Loslegen';
      $('continue').onclick = () => openGame(last);
      $('options').hidden = !filled(last);
      $('options').onclick = () => choose(last);
    }
    const others = open.slice(1); // das letzte steht schon groß oben
    $('open-section').hidden = !others.length;
    $('open-list').replaceChildren(...others.map(tile));
    $('done-section').hidden = !done.length;
    $('done-count').textContent = done.length;
    $('done-list').replaceChildren(...done.map(tile));
    drawDaily(); drawStats(); drawFriends();
    if (store.net.problem || Date.now() - (store.net.at || 0) > 30000) syncNow();
    $('home').scrollTop = 0;
  }

  $('new').onclick = newGame;
  $('daily').onclick = openDaily;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !game) { drawDaily(); syncNow(); } });
  $('back').onclick = showHome;
  $('phone-back').onclick = showHome;
  $('phone-reveal').onclick = () => $('reveal').click();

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
    navigator.serviceWorker.addEventListener('controllerchange', async () => {
      if (!hadVersion) return; // allererste Installation
      if (!touched && performance.now() - fresh < 15000) { reload(); return; }
      // Mitten im Spiel nur melden, wenn das Update dieses Gerät betrifft. Sonst kommt es still beim nächsten Öffnen.
      const known = news.length ? news[0].version : 0;
      const next = await loadNews();
      const added = next.filter(n => n.version > known);
      if (!added.length || added.some(forMe)) {
        $('update').hidden = false; $('phone-update').hidden = false;
      }
    });
    function reload() {
      if (game) { ink.flush(); save(); sessionStorage.setItem('offen', game.id); } // danach im selben Rätsel weiter
      location.reload();
    }
    $('update').onclick = reload;
    $('phone-update').onclick = reload;
  }

  // news.json: jede Version mit "fuer": "beide", "handy" oder "tablet" (neueste zuerst)
  let news = [];
  const forMe = n => n.fuer === 'beide' || n.fuer === (isPhone() ? 'handy' : 'tablet');
  async function loadNews() {
    try { return await (await fetch('news.json')).json(); } catch (e) { return []; }
  }
  const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  // iPhone und iPad speichern Browser und App getrennt. Android teilt sich den Speicher, dort ist kein Hinweis nötig.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('install').hidden = !apple || installed();

  function showNews() {
    const mine = news.find(forMe);
    $('news').hidden = !mine;
    if (!mine) return;
    const target = { beide: 'Handy und Tablet', handy: 'Handy', tablet: 'Tablet' }[mine.fuer];
    $('news').textContent = `Version ${news[0].version}. Zuletzt neu (${target}): ${mine.text}`;
    if (store.since) {
      const since = new Date(store.since).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
      $('news').textContent += ` Spielstand ${installed() ? 'in der App' : 'im Browser'}, angelegt am ${since}.`;
    }
  }

  // ---------- Start ----------
  if (!store.ids) {
    // Umzug von der ersten Version, die nur ein einziges Rätsel kannte
    store.ids = [];
    store.count = store.solved || 0;
    if (store.game) {
      const old = store.game, done = !!old.done;
      if (!done) store.count++;
      const g = Object.assign(old, { id: Date.now().toString(36), no: Math.max(1, store.count), updated: Date.now(), counted: done });
      try { writeGame(g); store.ids.push(g.id); delete store.game; } catch (e) { store.ids = null; }
    }
    save();
  }
  store.stats = store.stats || {};
  store.net = store.net || { name: '', friends: [] };
  save(); // legt fest, seit wann es diesen Spielstand gibt
  const reopen = sessionStorage.getItem('offen');
  sessionStorage.removeItem('offen');
  const again = reopen && loadGame(reopen);
  showHome();
  if (again) openGame(again);
  startUpdates();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  loadNews().then(list => { news = list; showNews(); });
  fetch('daily.json').then(r => r.json()).then(d => { daily = d; }).catch(() => {});
  try { words = await (await fetch('words.json')).json(); } catch (e) { /* Hinweis kommt in newGame */ }
})();
