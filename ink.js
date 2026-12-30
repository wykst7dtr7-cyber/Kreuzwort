'use strict';
/* Pencil-Tinte über den Kästchen. Jeder Strich wird einem Kästchen zugeordnet;
   nach einer kurzen Pause geht das Gezeichnete an die Handschrifterkennung.
   Kästchen sind alle Elemente mit data-k innerhalb der übergebenen Flächen. */
window.createInk = function ({ surfaces, onTap, onLetter, onWide, mayWrite }) {
  const PAUSE = 600;        // so lange nach dem letzten Strich wird gelesen
  const PAUSE_NEXT = 200;   // schneller, wenn schon im nächsten Kästchen geschrieben wird
  const JOIN = 1300;        // so lange darf ein Nachzügler-Strich (z. B. vom T) noch dazu
  const TAP = 7;            // weniger Bewegung als das (px) ist ein Tippen

  const canvas = document.createElement('canvas');
  canvas.id = 'ink';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const groups = new Map();
  let stroke = null, frame = 0, model = null;

  fetch('model.bin').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(b => { model = Handschrift.parse(b); }).catch(() => {});

  function resize() {
    const d = devicePixelRatio || 1;
    canvas.width = innerWidth * d; canvas.height = innerHeight * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    paint();
  }
  addEventListener('resize', resize);

  function paint() {
    frame = 0;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink');
    const all = [...groups.values()].filter(g => !g.read).flatMap(g => g.strokes);
    if (stroke) all.push(stroke);
    for (const s of all) {
      ctx.lineWidth = s.width;
      ctx.beginPath();
      s.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      if (s.points.length === 1) ctx.lineTo(s.points[0][0] + 0.1, s.points[0][1]);
      ctx.stroke();
    }
  }
  const repaint = () => { frame = frame || requestAnimationFrame(paint); };

  const box = points => {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    return { w: r - l, h: b - t, x: (l + r) / 2, y: (t + b) / 2 };
  };

  /** Kästchen, in dem die meisten Punkte liegen, sonst das nächste. */
  function owner(s, b) {
    let best = null, score = -Infinity;
    for (const el of s.surface.querySelectorAll('[data-k]')) {
      const r = el.getBoundingClientRect();
      const inside = s.points.filter(([x, y]) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom).length;
      const value = inside || -Math.hypot(b.x - r.left - r.width / 2, b.y - r.top - r.height / 2);
      if (value > score) { score = value; best = el; }
    }
    // Ein langer Strich, der klar in einem Kästchen liegt, gehört dorthin, auch dicht am Rand (linker Strich vom N).
    const size = best ? best.getBoundingClientRect().width : 0;
    if (score >= s.points.length * 0.6 && Math.max(b.w, b.h) > size * 0.35) return best;
    // Kurze oder überstehende Nachzügler (Querstrich, i-Punkt) gehören zum gerade beschriebenen Kästchen
    const active = [...groups.values()].filter(g => g.surface === s.surface && performance.now() - g.last < JOIN)
      .sort((a, c) => c.last - a.last)[0];
    if (active) {
      const r = active.el.getBoundingClientRect(), m = r.width * 0.2;
      if (b.x > r.left - m && b.x < r.right + m && b.y > r.top - m && b.y < r.bottom + m) return active.el;
    }
    return best;
  }

  function drop(g) {
    clearTimeout(g.timer);
    g.el.classList.remove('inking');
    groups.delete(g.el);
    repaint();
  }

  function read(g) {
    const now = performance.now();
    if (!model) { drop(g); onLetter(g.k, null); return; }
    const guess = strokes => Handschrift.classify(model, Handschrift.rasterize(strokes.map(s => s.points)));
    let result = guess(g.strokes);
    if (g.old.length) {
      // Kam der Strich zum alten Buchstaben dazu, oder wurde neu geschrieben? Das Klarere gewinnt.
      const joined = guess(g.old.concat(g.strokes));
      const dot = g.strokes.every(s => { const b = box(s.points); return Math.max(b.w, b.h) < TAP; });
      if (dot || joined[0].p >= result[0].p) { result = joined; g.strokes = g.old.concat(g.strokes); }
      g.old = [];
    }
    g.read = now;
    g.el.classList.remove('inking');
    g.timer = setTimeout(() => drop(g), JOIN);
    repaint();
    onLetter(g.k, result);
  }

  function schedule(current) {
    for (const g of groups.values()) {
      if (g.read) continue;
      clearTimeout(g.timer);
      g.timer = setTimeout(() => read(g), g === current ? PAUSE : PAUSE_NEXT);
    }
  }

  function finish() {
    const s = stroke, b = box(s.points), now = performance.now();
    stroke = null;
    const el = owner(s, b);
    if (!el) { repaint(); return; }
    let g = groups.get(el);
    const recent = g && now - g.last < JOIN;
    if (Math.max(b.w, b.h) < TAP && !recent) { repaint(); schedule(null); if (s.el) onTap(+s.el.dataset.k, s.surface); return; }
    const size = el.getBoundingClientRect().width;
    if (Math.max(b.w, b.h) > size * 1.9) { repaint(); schedule(null); onWide(); return; }
    if (!mayWrite(+el.dataset.k)) { repaint(); schedule(null); return; }
    if (g && g.read) {
      clearTimeout(g.timer);
      g.old = recent ? g.strokes : [];
      g.strokes = []; g.read = 0;
    }
    if (!g) { g = { el, k: +el.dataset.k, surface: s.surface, strokes: [], old: [], read: 0 }; groups.set(el, g); }
    g.strokes.push(s); g.last = now;
    el.classList.add('inking');
    schedule(g);
    repaint();
  }

  for (const surface of surfaces) {
    // Verhindert, dass iPadOS den Strich als Scrollen oder Scribble übernimmt
    for (const type of ['touchstart', 'touchmove']) {
      surface.addEventListener(type, e => {
        if ([...e.changedTouches].some(t => t.touchType === 'stylus')) e.preventDefault();
      }, { passive: false });
    }
  }

  resize();
  return {
    start(e, surface) {
      const el = e.target.closest('[data-k]'); // darf fehlen: Striche beginnen oft knapp neben dem Kästchen
      for (const g of groups.values()) if (!g.read) clearTimeout(g.timer);
      const any = el || surface.querySelector('[data-k]');
      const width = Math.max(2.5, any.getBoundingClientRect().width * 0.075);
      stroke = { id: e.pointerId, el, surface, width, points: [[e.clientX, e.clientY]] };
      repaint();
    },
    move(e) {
      if (!stroke || e.pointerId !== stroke.id) return;
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const p of list.length ? list : [e]) stroke.points.push([p.clientX, p.clientY]);
      repaint();
    },
    end(e) { if (stroke && e.pointerId === stroke.id) { if (e.type === 'pointerup') finish(); else { stroke = null; schedule(null); repaint(); } } },
    /** Noch nicht gelesene Tinte sofort auswerten */
    flush() { for (const g of [...groups.values()]) if (!g.read) { clearTimeout(g.timer); read(g); } },
    clear() { stroke = null; for (const g of [...groups.values()]) drop(g); }
  };
};
