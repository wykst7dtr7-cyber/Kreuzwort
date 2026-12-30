'use strict';
/* Zweite Kopie des Spielstands in IndexedDB. localStorage bleibt die Hauptkopie.
   Beim Start gewinnt pro Eintrag der neuere Stand, so übersteht der Spielstand den Verlust einer der beiden Kopien. */
window.createBackup = function (KEY) {
  const GAME = KEY + '-raetsel-';
  let db = null, ready = false; // erst spiegeln, wenn die alte Kopie sicher gelesen ist, sonst würde sie überschrieben
  const wait = req => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
  const parse = text => { try { return JSON.parse(text); } catch (e) { return null; } };
  const local = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const localKeys = () => { try { return Object.keys(localStorage).filter(k => k.startsWith(GAME)); } catch (e) { return []; } };

  async function readAll() {
    const open = indexedDB.open(KEY, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    db = await wait(open);
    db.onversionchange = () => { db.close(); db = null; };
    const kv = db.transaction('kv').objectStore('kv');
    const [keys, values] = await Promise.all([wait(kv.getAllKeys()), wait(kv.getAll())]);
    return new Map(keys.map((k, i) => [k, values[i]]));
  }

  function newer(a, b) {
    const x = parse(a), y = parse(b);
    if (!x || !y) return x ? a : y ? b : null;
    return (y.saved || 0) > (x.saved || 0) ? b : a;
  }

  /** Bringt localStorage auf den neuesten Stand. Liefert true, wenn etwas gerettet wurde. */
  async function restore() {
    const main = parse(local(KEY));
    // Eine hängende Datenbank darf den Start nicht blockieren. Ist sonst nichts da, lieber etwas länger warten.
    const limit = new Promise(ok => setTimeout(() => ok(null), main ? 1500 : 5000));
    const copy = await Promise.race([readAll().catch(() => null), limit]);
    let saved = false;
    const take = (key, text) => {
      if (!text || text === local(key)) return;
      try { localStorage.setItem(key, text); saved = true; } catch (e) { /* Speicher voll */ }
    };
    if (copy) take(KEY, newer(local(KEY), copy.get(KEY)));
    let index = parse(local(KEY));
    const lost = !index;
    index = index || {};
    const known = new Set(index.ids || []);
    if (copy) for (const [key, text] of copy) {
      if (key !== KEY && (lost || known.has(key.slice(GAME.length)))) take(key, newer(local(key), text));
    }
    // Verzeichnis weg, aber Rätsel noch da: aus den Rätseln neu aufbauen
    const found = lost ? localKeys().map(k => parse(local(k))).filter(g => g && g.id && g.puzzle) : [];
    if (found.length) {
      found.sort((a, b) => b.updated - a.updated);
      const stats = {};
      for (const g of found) if (!g.old && !g.again) for (const kind of Object.values(g.tally || {})) stats[kind] = (stats[kind] || 0) + 1;
      const timed = found.filter(g => g.counted && !g.old && !g.again && g.time && !Object.keys(g.help || {}).length).map(g => Math.max(1, Math.floor(g.time / 1000)));
      if (timed.length) Object.assign(stats, { best: Math.min(...timed), timed: timed.length, sum: timed.reduce((a, b) => a + b) });
      const day = found.filter(g => g.daily && g.counted && !g.old && !g.again).sort((a, b) => a.daily < b.daily ? 1 : -1)[0];
      if (day) Object.assign(stats, { day: day.daily, daySec: Math.max(1, Math.floor(day.time / 1000)), dayHelp: Object.keys(day.help || {}).length > 0 });
      take(KEY, JSON.stringify({ ids: found.map(g => g.id), count: Math.max(0, ...found.map(g => g.no || 0)), solved: found.filter(g => g.counted).length, stats }));
    }
    ready = !!copy;
    if (ready) { // Kopie auf denselben Stand bringen
      const all = [KEY, ...((parse(local(KEY)) || {}).ids || []).map(id => GAME + id)];
      write(all.map(k => [k, local(k)]).filter(([, text]) => text));
    }
    return saved;
  }

  function write(entries, gone = []) {
    if (!ready || !db) return;
    try {
      const kv = db.transaction('kv', 'readwrite').objectStore('kv');
      for (const [key, text] of entries) kv.put(text, key);
      for (const key of gone) kv.delete(key);
    } catch (e) { /* Datenbank zu: die Hauptkopie bleibt */ }
  }

  return { restore, write };
};
