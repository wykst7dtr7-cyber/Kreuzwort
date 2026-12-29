/* Handschrifterkennung für einzelne Buchstaben (A-Z), komplett auf dem Gerät.
   Kleines neuronales Netz, trainiert mit EMNIST (NIST Special Database 19). Läuft im Browser und in Node. */
(function (root) {
  'use strict';
  const N = 28, S = 4, M = N * S, RADIUS = 1.2 * S;
  const SHAPES = [[1, 16], [16, 16], [16, 32], [32, 32]];

  // Wie oft A-Z in der Wortliste vorkommen (Promille). Hilft bei Zweifelsfällen wie U/V oder O/Q.
  const COMMON = [113, 30, 26, 33, 121, 18, 28, 34, 75, 8, 30, 59, 44, 74, 70, 29, 5, 74, 59, 58, 35, 10, 14, 7, 15, 14];
  const TRUST = 0.5;

  /** Striche ([[x, y], …]) auf ein 28x28-Bild zeichnen: längste Seite 20 Pixel, mittig. */
  function rasterize(strokes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) for (const [x, y] of s) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const scale = 20 / Math.max(x1 - x0, y1 - y0, 1e-3);
    const tx = x => ((x - (x0 + x1) / 2) * scale + N / 2) * S;
    const ty = y => ((y - (y0 + y1) / 2) * scale + N / 2) * S;
    const big = new Uint8Array(M * M);
    const line = (ax, ay, bx, by) => {
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const t0 = Math.max(0, Math.floor(Math.min(ay, by) - RADIUS)), t1 = Math.min(M - 1, Math.ceil(Math.max(ay, by) + RADIUS));
      const l0 = Math.max(0, Math.floor(Math.min(ax, bx) - RADIUS)), l1 = Math.min(M - 1, Math.ceil(Math.max(ax, bx) + RADIUS));
      for (let y = t0; y <= t1; y++) for (let x = l0; x <= l1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
        const ex = px - t * dx, ey = py - t * dy;
        if (ex * ex + ey * ey <= RADIUS * RADIUS) big[y * M + x] = 1;
      }
    };
    for (const s of strokes) {
      for (let i = 0; i < s.length; i++) {
        const a = s[Math.max(0, i - 1)], b = s[i];
        line(tx(a[0]), ty(a[1]), tx(b[0]), ty(b[1]));
      }
    }
    const out = new Float32Array(N * N);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) out[(y >> 2) * N + (x >> 2)] += big[y * M + x] / (S * S);
    return out;
  }

  function parse(buffer) {
    const view = new DataView(buffer);
    let at = 0;
    const layer = (count, bias) => {
      const scale = view.getFloat32(at, true); at += 4;
      const w = Float32Array.from(new Int8Array(buffer, at, count), v => v * scale); at += count;
      const b = new Float32Array(bias);
      for (let i = 0; i < bias; i++, at += 4) b[i] = view.getFloat32(at, true);
      return { w, b };
    };
    const layers = SHAPES.map(([i, o]) => layer(9 * i * o, o));
    layers.push(layer(1568 * 64, 64), layer(64 * 26, 26));
    if (at !== buffer.byteLength) throw new Error('Modell passt nicht');
    return layers;
  }

  function conv(x, size, inC, outC, { w, b }) {
    const y = new Float32Array(size * size * outC);
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      const o = (r * size + c) * outC;
      for (let k = 0; k < outC; k++) y[o + k] = b[k];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const rr = r + i, cc = c + j;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const p = (rr * size + cc) * inC, q = ((i + 1) * 3 + j + 1) * inC * outC;
        for (let m = 0; m < inC; m++) {
          const v = x[p + m];
          if (v) for (let k = 0; k < outC; k++) y[o + k] += v * w[q + m * outC + k];
        }
      }
      for (let k = 0; k < outC; k++) if (y[o + k] < 0) y[o + k] = 0;
    }
    return y;
  }

  function pool(x, size, ch) {
    const half = size / 2, y = new Float32Array(half * half * ch);
    for (let r = 0; r < half; r++) for (let c = 0; c < half; c++) for (let k = 0; k < ch; k++) {
      const p = ((2 * r) * size + 2 * c) * ch + k;
      y[(r * half + c) * ch + k] = Math.max(x[p], x[p + ch], x[p + size * ch], x[p + size * ch + ch]);
    }
    return y;
  }

  function dense(x, out, { w, b }) {
    const y = Float32Array.from(b);
    for (let i = 0; i < x.length; i++) if (x[i]) for (let k = 0; k < out; k++) y[k] += x[i] * w[i * out + k];
    return y;
  }

  /** Bild → Buchstaben, wahrscheinlichster zuerst: [{ letter, p }, …] */
  function classify(layers, image) {
    let x = conv(image, 28, 1, 16, layers[0]);
    x = pool(conv(x, 28, 16, 16, layers[1]), 28, 16);
    x = conv(x, 14, 16, 32, layers[2]);
    x = pool(conv(x, 14, 32, 32, layers[3]), 14, 32);
    x = dense(x, 64, layers[4]).map(v => Math.max(0, v));
    x = dense(x, 26, layers[5]).map((v, i) => v + TRUST * Math.log(COMMON[i]));
    const top = Math.max(...x), e = Array.from(x, v => Math.exp(v - top)), sum = e.reduce((a, v) => a + v);
    return e.map((v, i) => ({ letter: String.fromCharCode(65 + i), p: v / sum })).sort((a, b) => b.p - a.p);
  }

  const api = { rasterize, parse, classify };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Handschrift = api;
})(typeof self !== 'undefined' ? self : this);
