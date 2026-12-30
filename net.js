'use strict';
/* Freunde und Rekorde über Firebase, ohne Zusatzbibliothek (REST).
   Die Anmeldung ist anonym und passiert erst, wenn jemand einen Namen eingibt.
   Der Schlüssel ist öffentlich gedacht: Was erlaubt ist, regelt firestore.rules. */
window.createNet = function ({ state, save, onChange }) {
  const KEY = 'AIzaSyANuXRrvsGspeGyj6jfxaM-pJjJ7SD_voA', PROJECT = 'checkst-du-f18d7';
  const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
  const API = `https://firestore.googleapis.com/v1/${DOCS}`;
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne I, O, 0 und 1
  let token = '', expires = 0, running = null, again = false;

  class NetError extends Error { constructor(status, text) { super(text); this.status = status; } }

  async function send(url, options) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
    try {
      const res = await fetch(url, Object.assign({ method: 'POST', signal: stop.signal }, options));
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new NetError(res.status, ((body.error || (body[0] || {}).error || {}).message) || 'Fehler ' + res.status);
      return body;
    } finally { clearTimeout(timer); }
  }

  // ---------- Anmeldung ----------
  async function auth() {
    if (token && Date.now() < expires) return token;
    const me = state();
    if (me.refresh) {
      try {
        const r = await send(`https://securetoken.googleapis.com/v1/token?key=${KEY}`, {
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(me.refresh)
        });
        token = r.id_token; me.refresh = r.refresh_token; expires = Date.now() + (r.expires_in - 120) * 1000;
        save();
        return token;
      } catch (e) {
        if (!/TOKEN_EXPIRED|USER_NOT_FOUND|USER_DISABLED|INVALID_REFRESH_TOKEN/.test(e.message)) throw e;
        Object.assign(me, { refresh: '', uid: '', code: '', friends: [] }); // Konto gibt es nicht mehr: neu anlegen
      }
    }
    const r = await send(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, {
      headers: { 'content-type': 'application/json' }, body: '{"returnSecureToken":true}'
    });
    token = r.idToken; expires = Date.now() + (r.expiresIn - 120) * 1000;
    Object.assign(me, { uid: r.localId, refresh: r.refreshToken });
    save();
    return token;
  }

  async function call(path, body) {
    const bearer = await auth();
    return send(API + path, {
      method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
      headers: Object.assign({ authorization: 'Bearer ' + bearer }, body && { 'content-type': 'application/json' })
    });
  }

  // ---------- Firestore-Format ----------
  const wrap = v => typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
    : Array.isArray(v) ? { arrayValue: { values: v.map(wrap) } } : { integerValue: String(Math.round(v)) };
  const unwrap = v => 'integerValue' in v ? +v.integerValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(unwrap)
    : 'stringValue' in v ? v.stringValue : v.booleanValue;
  const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, wrap(v)]));
  const plain = doc => Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, unwrap(v)]));
  const put = (path, data, more) => Object.assign({ update: { name: `${DOCS}/${path}`, fields: fields(data) } }, more);
  const commit = writes => call(':commit', { writes });
  const pair = (a, b) => a < b ? `${a}_${b}` : `${b}_${a}`;

  // ---------- Abgleich ----------
  async function newCode() {
    const me = state();
    for (let i = 0; ; i++) {
      const code = [...crypto.getRandomValues(new Uint8Array(6))].map(n => LETTERS[n % 32]).join('');
      try {
        await commit([put('codes/' + code, { uid: me.uid, name: me.name }, { currentDocument: { exists: false } })]);
        me.code = code; me.codeName = me.name; save();
        return;
      } catch (e) { if (i > 3 || !(e.status === 409 || e.status === 403)) throw e; } // Code schon vergeben
    }
  }

  async function friends() {
    const me = state();
    const rows = await call(':runQuery', { structuredQuery: {
      from: [{ collectionId: 'links' }], limit: 100,
      where: { fieldFilter: { field: { fieldPath: 'users' }, op: 'ARRAY_CONTAINS', value: wrap(me.uid) } }
    } });
    const ids = rows.filter(r => r.document).map(r => plain(r.document).users.find(u => u !== me.uid));
    // Einzeln holen: beendet jemand gerade die Freundschaft, fehlt nur dieser eine
    const list = await Promise.all(ids.map(uid => call('/players/' + uid).then(d => Object.assign(plain(d), { uid }))
      .catch(e => { if (e.status === 404 || e.status === 403) return null; throw e; })));
    me.friends = list.filter(Boolean); me.at = Date.now();
  }

  async function round(stats) {
    await auth();
    const me = state();
    if (!me.code) await newCode();
    else if (me.codeName !== me.name) { await commit([put('codes/' + me.code, { uid: me.uid, name: me.name })]); me.codeName = me.name; }
    const now = stats(), text = JSON.stringify([me.uid, now]);
    if (me.sent !== text) { await commit([put('players/' + me.uid, Object.assign(now, { updated: Date.now() }))]); me.sent = text; }
    await friends();
    save();
  }

  /** Lädt eigene Rekorde hoch und holt die der Freunde. Ohne Internet bleibt alles gespeichert bis zum nächsten Mal. */
  function sync(stats) {
    if (!state().name) return Promise.resolve(false);
    if (running) { again = true; return running; }
    running = (async () => {
      try {
        do { again = false; await round(stats); } while (again);
        state().problem = '';
        return true;
      } catch (e) {
        state().problem = e.status === 403 ? 'gesperrt' : 'offline';
        return false;
      } finally { running = null; save(); onChange(); }
    })();
    return running;
  }

  const clean = text => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

  /** Sucht einen Code. Liefert { uid, name, code } oder einen Fehlertext. */
  async function find(text) {
    const code = clean(text), me = state();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return 'Der Code hat 6 Zeichen, ohne I, O, 0 und 1.';
    if (code === me.code) return 'Das ist dein eigener Code.';
    try { return Object.assign(plain(await call('/codes/' + code)), { code }); }
    catch (e) { return e.status === 404 ? 'Diesen Code gibt es nicht.' : 'Das geht gerade nicht. Hast du Internet?'; }
  }

  async function add(friend) {
    const me = state();
    try {
      await commit([put('links/' + pair(me.uid, friend.uid), { users: [me.uid, friend.uid].sort(), code: friend.code }, { currentDocument: { exists: false } })]);
    } catch (e) { if (e.status !== 409) throw e; } // schon befreundet
  }

  async function remove(uid) {
    const me = state();
    await commit([{ delete: `${DOCS}/links/${pair(me.uid, uid)}` }]);
    me.friends = me.friends.filter(f => f.uid !== uid); save();
  }

  /** Löscht alles, was online über diesen Spieler liegt. */
  async function leave() {
    if (running) await running;
    const me = state();
    if (me.uid) {
      const rows = await call(':runQuery', { structuredQuery: {
        from: [{ collectionId: 'links' }],
        where: { fieldFilter: { field: { fieldPath: 'users' }, op: 'ARRAY_CONTAINS', value: wrap(me.uid) } }
      } });
      const paths = rows.filter(r => r.document).map(r => r.document.name).concat(`${DOCS}/players/${me.uid}`, me.code ? `${DOCS}/codes/${me.code}` : []);
      await commit(paths.map(name => ({ delete: name })));
      await send(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, {
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: await auth() })
      });
    }
    token = ''; expires = 0;
  }

  return { sync, find, add, remove, leave };
};
