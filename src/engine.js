'use strict';
/* Heirloom Press engine: photo tone to clean, printable ink shapes.
   Pure functions on square rasters. Lengths marked mm are multiplied by u (pixels per mm). */

// ---------------------------------------------------------------- raster helpers
function boxH(s, d, w, h, r) {
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let a = s[o] * (r + 1);
    for (let i = 1; i <= r; i++) a += s[o + (i < w ? i : w - 1)];
    for (let x = 0; x < w; x++) {
      d[o + x] = a * k;
      const p = x + r + 1, q = x - r;
      a += s[o + (p < w ? p : w - 1)] - s[o + (q > 0 ? q : 0)];
    }
  }
}
function boxV(s, d, w, h, r) {
  const k = 1 / (2 * r + 1), a = new Float64Array(w);
  for (let x = 0; x < w; x++) a[x] = s[x] * (r + 1);
  for (let i = 1; i <= r; i++) { const o = (i < h ? i : h - 1) * w; for (let x = 0; x < w; x++) a[x] += s[o + x]; }
  for (let y = 0; y < h; y++) {
    const o = y * w, p = (y + r + 1 < h ? y + r + 1 : h - 1) * w, q = (y - r > 0 ? y - r : 0) * w;
    for (let x = 0; x < w; x++) { d[o + x] = a[x] * k; a[x] += s[p + x] - s[q + x]; }
  }
}
function blur(s, w, h, sigma) {
  if (sigma < 0.35) return Float32Array.from(s);
  const t = new Float32Array(w * h), d = new Float32Array(w * h);
  if (sigma <= 3.2) {
    const r = Math.max(1, Math.ceil(sigma * 2.8)), k = new Float32Array(r + 1);
    let sum = 0;
    for (let i = 0; i <= r; i++) { k[i] = Math.exp(-i * i / (2 * sigma * sigma)); sum += i ? 2 * k[i] : k[i]; }
    for (let i = 0; i <= r; i++) k[i] /= sum;
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) {
        let a = s[o + x] * k[0];
        for (let i = 1; i <= r; i++) a += k[i] * (s[o + (x - i > 0 ? x - i : 0)] + s[o + (x + i < w ? x + i : w - 1)]);
        t[o + x] = a;
      }
    }
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) d[o + x] = t[o + x] * k[0];
      for (let i = 1; i <= r; i++) {
        const p = (y - i > 0 ? y - i : 0) * w, q = (y + i < h ? y + i : h - 1) * w, c = k[i];
        for (let x = 0; x < w; x++) d[o + x] += c * (t[p + x] + t[q + x]);
      }
    }
    return d;
  }
  // three box passes stand in for a wide Gaussian
  const wi = Math.sqrt(12 * sigma * sigma / 3 + 1);
  let wl = Math.floor(wi); if (wl % 2 === 0) wl--;
  const m = Math.round((12 * sigma * sigma - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  let a = s;
  for (let i = 0; i < 3; i++) {
    const r = ((i < m ? wl : wl + 2) - 1) / 2;
    boxH(a, t, w, h, r); boxV(t, d, w, h, r); a = d;
  }
  return d;
}
function mean(s, w, h, r) { const t = new Float32Array(w * h), d = new Float32Array(w * h); boxH(s, t, w, h, r); boxV(t, d, w, h, r); return d; }
// self guided filter: flattens grain and skin texture, leaves edges where they are
function guided(g, w, h, r, eps) {
  const N = w * h, sq = new Float32Array(N);
  for (let i = 0; i < N; i++) sq[i] = g[i] * g[i];
  const m = mean(g, w, h, r), c = mean(sq, w, h, r);
  for (let i = 0; i < N; i++) { const v = Math.max(0, c[i] - m[i] * m[i]), a = v / (v + eps); c[i] = a; m[i] *= 1 - a; }
  const A = mean(c, w, h, r), B = mean(m, w, h, r);
  for (let i = 0; i < N; i++) B[i] += A[i] * g[i];
  return B;
}

// ---------------------------------------------------------------- stage A: everything that depends on the photo and its crop
/* solid: how solid each pixel is when the background was removed (0 to 1), else null. The empty ground then does not count
   toward the tone around a spot, so a face looks the same with or without what was behind it */
function analyse(tone, n, u, sm, wantHatch, spacing, quick, solid) {
  const N = n * n;
  const r = Math.max(1, Math.round(u * (0.09 + 0.07 * sm))), eps = Math.pow(0.018 + 0.019 * sm, 2);
  let G = guided(tone, n, n, r, eps);
  if (sm >= 1) G = guided(G, n, n, r, eps * 0.7);
  // smoothed structure tensor gives the direction the form runs
  const E = new Float32Array(N), F = new Float32Array(N), H = new Float32Array(N);
  for (let y = 0; y < n; y++) {
    const y0 = (y ? y - 1 : 0) * n, y1 = y * n, y2 = (y < n - 1 ? y + 1 : y) * n;
    for (let x = 0; x < n; x++) {
      const a = x ? x - 1 : 0, b = x < n - 1 ? x + 1 : x;
      const gx = (G[y0 + b] + 2 * G[y1 + b] + G[y2 + b] - G[y0 + a] - 2 * G[y1 + a] - G[y2 + a]) / 8;
      const gy = (G[y2 + a] + 2 * G[y2 + x] + G[y2 + b] - G[y0 + a] - 2 * G[y0 + x] - G[y0 + b]) / 8;
      E[y1 + x] = gx * gx; F[y1 + x] = gx * gy; H[y1 + x] = gy * gy;
    }
  }
  const sc = u * (0.28 + 0.06 * sm), e = blur(E, n, n, sc), f = blur(F, n, n, sc), hh = blur(H, n, n, sc);
  const tx = new Float32Array(N), ty = new Float32Array(N), edge = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const q = 0.5 * Math.atan2(2 * f[i], e[i] - hh[i]);
    tx[i] = -Math.sin(q); ty[i] = Math.cos(q);
    const tr = e[i] + hh[i], df = Math.sqrt((e[i] - hh[i]) * (e[i] - hh[i]) + 4 * f[i] * f[i]);
    edge[i] = Math.sqrt(Math.max(0, (tr + df) / 2)) * u;             // tone change per mm
  }
  // difference of Gaussians finds the lines, then both tone and lines are smoothed along the form
  const s1 = u * (0.13 + 0.028 * sm), g1 = blur(G, n, n, s1), g2 = blur(G, n, n, s1 * 1.6), D = new Float32Array(N);
  for (let i = 0; i < N; i++) D[i] = g1[i] - g2[i];
  const [L, d] = along(g1, D, tx, ty, n, u * (0.45 + 0.16 * sm));
  const M = blur(solid ? G.map((v, i) => v * solid[i]) : G, n, n, u * 7);
  if (solid) { const w = blur(solid, n, n, u * 7); for (let i = 0; i < N; i++) M[i] = solid[i] > 0.02 ? M[i] / Math.max(1e-4, w[i]) : L[i]; }
  const out = { n, u, L, d, M, edge };
  if (wantHatch) out.hatch = hatchField(G, n, u, spacing, quick ? 2 : 4);
  return out;
}
function along(A, B, tx, ty, n, len) {
  const N = n * n, a = new Float32Array(N), b = B ? new Float32Array(N) : null;
  const step = Math.max(1, len / 7), K = Math.max(1, Math.round(len / step)), w = new Float32Array(K + 1), mx = n - 1.001;
  let sum = 0;
  for (let k = 0; k <= K; k++) { w[k] = Math.exp(-2 * (k / K) * (k / K)); sum += k ? 2 * w[k] : w[k]; }
  for (let k = 0; k <= K; k++) w[k] /= sum;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    let sa = A[i] * w[0], sb = B ? B[i] * w[0] : 0;
    for (let s = -1; s <= 1; s += 2) {
      let px = x, py = y, vx = tx[i] * s, vy = ty[i] * s;
      for (let k = 1; k <= K; k++) {
        px += vx * step; py += vy * step;
        if (px < 0) px = 0; else if (px > mx) px = mx;
        if (py < 0) py = 0; else if (py > mx) py = mx;
        const ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy, j = iy * n + ix;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy, c = w[k];
        sa += c * (A[j] * w00 + A[j + 1] * w10 + A[j + n] * w01 + A[j + n + 1] * w11);
        if (B) sb += c * (B[j] * w00 + B[j + 1] * w10 + B[j + n] * w01 + B[j + n + 1] * w11);
        const q = (fy > 0.5 ? j + n : j) + (fx > 0.5 ? 1 : 0);
        let nx = tx[q], ny = ty[q];
        if (nx * vx + ny * vy < 0) { nx = -nx; ny = -ny; }
        vx = nx; vy = ny;
      }
    }
    a[i] = sa; if (B) b[i] = sb;
  }
  return [a, b];
}

// ---------------------------------------------------------------- cut marks: stripes that follow the light, grown from noise
function hatchField(G, n, u, spacing, rounds) {
  const q = Math.max(1, Math.floor(u * spacing / 4.6)), m = Math.ceil(n / q), N = m * m, lam = u * spacing / q;
  const g = new Float32Array(N);
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
    let a = 0, c = 0;
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const X = x * q + i, Y = y * q + j; if (X < n && Y < n) { a += G[Y * n + X]; c++; } }
    g[y * m + x] = a / c;
  }
  const b = blur(g, m, m, u * 1.6 / q), E = new Float32Array(N), F = new Float32Array(N), H = new Float32Array(N);
  for (let y = 1; y < m - 1; y++) for (let x = 1; x < m - 1; x++) {
    const i = y * m + x, gx = b[i + 1] - b[i - 1], gy = b[i + m] - b[i - m];
    E[i] = gx * gx; F[i] = gx * gy; H[i] = gy * gy;
  }
  const s = u * 3.2 / q, e = blur(E, m, m, s), f = blur(F, m, m, s), h = blur(H, m, m, s);
  // strokes run from dark to light; flat areas fall back to one hand angle
  const ang = -0.95, bx = Math.cos(ang), by = Math.sin(ang), tx = new Float32Array(N), ty = new Float32Array(N);
  let av = 0; for (let i = 0; i < N; i++) av += e[i] + h[i];
  const k = av / N * 0.35 + 1e-9;
  for (let i = 0; i < N; i++) {
    const t = 0.5 * Math.atan2(2 * (f[i] + k * bx * by), e[i] + k * bx * bx - h[i] - k * by * by);
    tx[i] = Math.cos(t); ty[i] = Math.sin(t);
  }
  let seed = 20261223;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let z = new Float32Array(N);
  for (let i = 0; i < N; i++) z[i] = rnd() - 0.5;
  for (let it = 0; it < rounds; it++) {
    z = along(z, null, tx, ty, m, lam * 2.4)[0];
    const p = blur(z, m, m, lam * 0.17), o = blur(z, m, m, lam * 0.36);
    for (let i = 0; i < N; i++) z[i] = p[i] - o[i];
    const v = new Float32Array(N);
    for (let i = 0; i < N; i++) v[i] = z[i] * z[i];
    const rm = blur(v, m, m, lam * 1.3);
    for (let i = 0; i < N; i++) z[i] = Math.max(-1.3, Math.min(1.3, z[i] / Math.sqrt(2 * rm[i] + 1e-12)));
  }
  // no marks on flat walls and skies: weight by how strongly the tone turns
  for (let i = 0; i < N; i++) { const g2 = (e[i] + h[i]) / 4 * u * u / (q * q), w = g2 / (g2 + 0.0006), c = g2 / 0.0062; const r = Math.sqrt((E[i] + H[i]) / (e[i] + h[i] + 1e-12)); z[i] *= w * Math.sqrt(w) / (1 + c * c) * Math.max(0, Math.min(1, (r - 0.18) / 0.35)); }     // and fade out at hard outlines
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = Math.min(m - 1.001, Math.max(0, (y + 0.5) / q - 0.5)), iy = fy | 0, wy = fy - iy;
    for (let x = 0; x < n; x++) {
      const fx = Math.min(m - 1.001, Math.max(0, (x + 0.5) / q - 0.5)), ix = fx | 0, wx = fx - ix, j = iy * m + ix;
      out[y * n + x] = (z[j] * (1 - wx) + z[j + 1] * wx) * (1 - wy) + (z[j + m] * (1 - wx) + z[j + m + 1] * wx) * wy;
    }
  }
  return out;
}

// ---------------------------------------------------------------- stage B: ink decision and cleanup
function toneAt(A, i, c) { return A.L[i] + c * (A.L[i] - A.M[i]); }
// tone level below which `cover` percent of the reference photo falls
function level(ref, contrast, cover) {
  const c = contrast / 100 * 2.2, N = ref.n * ref.n, B = 1024, h = new Uint32Array(B);
  for (let i = 0; i < N; i++) { const v = (toneAt(ref, i, c) + 1) / 3 * B; h[v < 0 ? 0 : v >= B ? B - 1 : v | 0]++; }
  const want = N * cover / 100;
  let a = 0;
  for (let b = 0; b < B; b++) { if (a + h[b] >= want && h[b]) return ((b + (want - a) / h[b]) / B) * 3 - 1; a += h[b]; }
  return 2;
}
// ref.on marks the person when the background was removed; tones are then chosen from the person alone
function autoCover(ref, contrast) {
  const c = contrast / 100 * 2.2, all = ref.n * ref.n, on = ref.on, B = 256, h = new Float64Array(B); let N = 0;
  for (let i = 0; i < all; i++) { if (on && !on[i]) continue; N++; const v = (toneAt(ref, i, c) + 0.5) / 2 * B; h[v < 0 ? 0 : v >= B ? B - 1 : v | 0]++; }
  let mu = 0; for (let b = 0; b < B; b++) mu += b * h[b] / N;
  let w = 0, m = 0, best = -1, at = 0.4;
  for (let b = 0; b < B - 1; b++) {
    w += h[b] / N; m += b * h[b] / N;
    if (w <= 0 || w >= 1) continue;
    const s = Math.pow(mu * w - m, 2) / (w * (1 - w));
    if (s > best) { best = s; at = w; }
  }
  return Math.round(on ? Math.max(0.2, Math.min(0.8, at)) * N / all * 100 : Math.max(16, Math.min(62, at * 100)));
}
/* a plain light background, found by spreading in from the top and sides over smooth ground. Marks its pixels with 1.
   Gaps narrower than about 2.5 mm do not let it leak into the figure */
function backdrop(A, contrast, dark) {
  const n = A.n, N = n * n, c = contrast / 100 * 2.2, ok = new Uint8Array(N), r = Math.max(1, Math.round(A.u * 1.2)), out = new Uint8Array(N);
  for (let i = 0; i < N; i++) ok[i] = A.edge[i] < 0.075 && toneAt(A, i, c) > dark ? 1 : 0;
  const d = nearest(ok, n, 1, r + 1), st = [], lim = (r + 0.5) * (r + 0.5), seen = new Uint8Array(N);
  const go = i => { if (!seen[i] && ok[i] && d[i] > lim) { seen[i] = 1; st.push(i); } };
  for (let i = 0; i < n; i++) { go(i); if (i < n * 0.8) { go(i * n); go(i * n + n - 1); } }
  for (let t = 0; t < st.length; t++) { const p = st[t], x = p % n; if (x) go(p - 1); if (x < n - 1) go(p + 1); if (p >= n) go(p - n); if (p < N - n) go(p + n); }
  if (st.length < N * 0.04) return null;                               // no plain background here
  const back = nearest(seen, n, 0, r + 2), far = (r + 1.2) * (r + 1.2);
  for (let i = 0; i < N; i++) out[i] = back[i] <= far && toneAt(A, i, c) > dark ? 1 : 0;
  return out;
}
// natural breaks in the tones of the figure: K limits that split it into K + 1 groups with the least spread
function natural(ref, contrast, K) {
  const c = contrast / 100 * 2.2, N = ref.n * ref.n, B = 96, h = new Float64Array(B), on = ref.on, bg = on ? null : backdrop(ref, contrast, 0.3);
  for (let i = 0; i < N; i++) if (on ? on[i] : !bg || !bg[i]) { const v = (toneAt(ref, i, c) + 0.1) / 1.2 * B; h[v < 0 ? 0 : v >= B ? B - 1 : v | 0]++; }
  const w = [0], m = [0], q = [0]; for (let b = 0; b < B; b++) { w.push(w[b] + h[b]); m.push(m[b] + h[b] * b); q.push(q[b] + h[b] * b * b); }
  const cost = (a, b) => { const W = w[b] - w[a]; if (!W) return 0; const M = m[b] - m[a]; return q[b] - q[a] - M * M / W; };
  let best = Array.from({ length: B + 1 }, (_, b) => cost(0, b)); const from = [];
  for (let k = 1; k <= K; k++) { const nx = new Array(B + 1).fill(Infinity), f = new Array(B + 1).fill(0); for (let b = 1; b <= B; b++) for (let a = 0; a < b; a++) { const v = best[a] + cost(a, b); if (v < nx[b]) { nx[b] = v; f[b] = a; } } best = nx; from.push(f); }
  const T = []; let b = B; for (let k = K - 1; k >= 0; k--) { b = from[k][b]; T.unshift(b / B * 1.2 - 0.1); }
  return T;
}
const share = (ref, contrast, T) => { const c = contrast / 100 * 2.2, N = ref.n * ref.n; let q = 0; for (let i = 0; i < N; i++) if (toneAt(ref, i, c) < T) q++; return q / N * 100; };
const brightest = (ref, contrast) => { const on = ref.on; let k = 1; if (on) { k = 0; for (let i = 0; i < on.length; i++) k += on[i]; k /= on.length; } return level(ref, contrast, 98.5 * k); };
// starting values for the two ends when the page asks for them
function autoTones(ref, P) {
  const K = P.levels || 1; if (P.trace) return { cover: P.cover == null ? (K > 1 ? 34 : 50) : P.cover, light: 80 };
  if (K === 1) return { cover: autoCover(ref, P.contrast), light: 50 };
  const T = natural(ref, P.contrast, K), lo = Math.max(T[0], 0.27), cover = P.cover == null ? Math.round(Math.max(10, Math.min(60, share(ref, P.contrast, lo)))) : P.cover;
  const a = level(ref, P.contrast, cover), top = brightest(ref, P.contrast);
  return { cover, light: Math.round(Math.max(12, Math.min(92, (T[K - 1] - a) / Math.max(0.05, top - a) * 100))) };
}
// tone breaks, darkest first
function breaks(ref, P) {
  const K = P.levels || 1; if (P.trace) return Array.from({ length: K }, (_, i) => (K === 1 ? P.cover : P.cover + (P.light - P.cover) * i / (K - 1)) / 100);
  const lo = level(ref, P.contrast, P.cover); if (K === 1) return [lo];
  const hi = lo + Math.max(0.03, (brightest(ref, P.contrast) - lo) * P.light / 100);
  return Array.from({ length: K }, (_, i) => lo + (hi - lo) * i / (K - 1));
}
/* height number for every pixel: 0 is bare leather, K is the tallest and darkest */
function toneMap(A, P, Ts) {
  const n = A.n, N = n * n, K = Ts.length, c = P.contrast / 100 * 2.2, k = P.line / 100 * 26, a = P.hatch / 100 * 0.5, m = new Uint8Array(N), h = A.hatch;
  A.bg = null;
  const { L, M, d, edge } = A, soft = K > 1 ? blur(L, n, n, A.u * 0.42) : L, bg = K > 1 && P.clear && !P.trace ? backdrop(A, P.contrast, Ts[0]) : null;
  A.bg = bg;
  for (let i = 0; i < N; i++) {
    let g = 0.6 / (M[i] + 0.09); g = g < 1 ? 1 : g > 4.2 ? 4.2 : g;     // shadows hold fainter detail, so read it louder there
    let e = d[i]; e = g * (e > 0.0034 ? e - 0.0034 : e < -0.0034 ? e + 0.0034 : 0);
    let w = 0;
    if (a && h) { const q = edge[i] / 0.16; w = a * h[i] / (1 + q * q); }
    if (Ts[0] - (L[i] + c * (L[i] - M[i])) - k * e + w > 0) { m[i] = K; continue; }
    if (bg && bg[i]) continue;
    const v = soft[i] + c * (soft[i] - M[i]) + k * 0.6 * e - w * 0.35;     // lighter steps are broad shading, so they stay smoother
    for (let j = 1; j < K; j++) if (v < Ts[j]) { m[i] = K - j; break; }
  }
  return m;
}
// flips pieces smaller than `amin` pixels; val picks ink (1) or gaps (0)
function dropSmall(m, n, val, amin) {
  const N = n * n, id = new Int32Array(N).fill(-1), st = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (m[s] !== val || id[s] >= 0) continue;
    let top = 0, tail = 0; st[top++] = s; id[s] = s;
    while (tail < top) {
      const p = st[tail++], x = p % n;
      if (x > 0 && m[p - 1] === val && id[p - 1] < 0) { id[p - 1] = s; st[top++] = p - 1; }
      if (x < n - 1 && m[p + 1] === val && id[p + 1] < 0) { id[p + 1] = s; st[top++] = p + 1; }
      if (p >= n && m[p - n] === val && id[p - n] < 0) { id[p - n] = s; st[top++] = p - n; }
      if (p < N - n && m[p + n] === val && id[p + n] < 0) { id[p + n] = s; st[top++] = p + n; }
    }
    if (top < amin) for (let i = 0; i < top; i++) { m[st[i]] = 1 - val; id[st[i]] = -1; }
  }
}
// squared distance to the nearest pixel where m !== val, exact up to `cap` pixels and larger than cap squared beyond
function nearest(m, n, val, cap) {
  const N = n * n, g = new Uint16Array(N), d = new Float32Array(N), C = cap + 1, sq = new Float32Array(C + 1);
  for (let i = 0; i <= C; i++) sq[i] = i * i;
  for (let x = 0; x < n; x++) { let r = C; for (let i = x; i < N; i += n) { r = m[i] === val ? (r < C ? r + 1 : C) : 0; g[i] = r; } }
  for (let x = 0; x < n; x++) { let r = C; for (let i = N - n + x; i >= 0; i -= n) { r = m[i] === val ? (r < C ? r + 1 : C) : 0; if (r < g[i]) g[i] = r; } }
  for (let y = 0; y < n; y++) {
    const o = y * n;
    for (let x = 0; x < n; x++) {
      let b = sq[g[o + x]];
      if (b) for (let k = 1; k <= cap && sq[k] < b; k++) {
        if (x >= k) { const q = sq[k] + sq[g[o + x - k]]; if (q < b) b = q; }
        if (x + k < n) { const q = sq[k] + sq[g[o + x + k]]; if (q < b) b = q; }
      }
      d[o + x] = b;
    }
  }
  return d;
}
// lines thinner than wpx are widened along their centre line instead of being dropped
function thicken(m, n, val, wpx) {
  const R = Math.ceil((wpx - 1) / 2); if (R < 1) return 0;
  const d = nearest(m, n, val, R + 2), N = n * n, core = new Uint8Array(N), seeds = [];
  let any = 0;
  for (let i = 0; i < N; i++) { if (d[i] > (R + 0.2) * (R + 0.2)) { core[i] = 1; any = 1; } d[i] = d[i] > 0 ? Math.sqrt(d[i]) : 0; }
  const far = any ? nearest(core, n, 0, R + 2) : null, lim = (R + 1.3) * (R + 1.3);   // beyond every full-width part
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = y * n + x, c = d[i];
    if (c <= 0 || c > R + 0.2 || (far && far[i] < lim)) continue;
    const a = c + 0.72, b = c + 1.02;
    if (d[i - 1] < a && d[i + 1] < a && d[i - n] < a && d[i + n] < a && d[i - n - 1] < b && d[i - n + 1] < b && d[i + n - 1] < b && d[i + n + 1] < b) seeds.push(i);
  }
  const off = [];
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= (R + 0.3) * (R + 0.3)) off.push(x, y);
  for (const i of seeds) {
    const x = i % n, y = (i - x) / n;
    for (let k = 0; k < off.length; k += 2) { const X = x + off[k], Y = y + off[k + 1]; if (X >= 0 && Y >= 0 && X < n && Y < n) m[Y * n + X] = val; }
  }
  return seeds.length;
}
/* the connected piece under a tap that stands out from what surrounds it (dir 1: this tall or taller, dir -1: this low or lower).
   Gives the pixels and the height around them, or null when the tap hit the main figure */
function pieceAt(m, n, s, dir, limit) {
  const v = m[s], seen = new Uint8Array(n * n), st = [s], ok = q => dir > 0 ? m[q] >= v : m[q] <= v; let to = dir > 0 ? 0 : 255; seen[s] = 1;
  const go = q => { if (seen[q]) return; if (ok(q)) { seen[q] = 1; st.push(q); } else to = dir > 0 ? Math.max(to, m[q]) : Math.min(to, m[q]); };
  for (let t = 0; t < st.length; t++) {
    if (st.length > limit) return null;
    const p = st[t], x = p % n;
    if (x > 0) go(p - 1); if (x < n - 1) go(p + 1); if (p >= n) go(p - n); if (p < n * n - n) go(p + n);
  }
  return { list: st, to: to === 255 ? v : to };
}
// hand edits, already converted to raster coordinates: {t:'erase'|'paint', r, p:[x,y,...], tap, h: share of full height}
function applyEdits(m, n, K, ops) {
  for (const o of ops) {
    const up = o.t === 'paint', val = up ? Math.max(1, Math.min(K, Math.round((o.h || 1) * K))) : 0;
    if (o.tap) {
      const cx = Math.round(o.p[0]), cy = Math.round(o.p[1]);
      let hit = -1, best = 1e9; const R = Math.ceil(o.r);
      for (let y = Math.max(0, cy - R); y <= Math.min(n - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(n - 1, cx + R); x++) {
        const q = (x - cx) * (x - cx) + (y - cy) * (y - cy), v = m[y * n + x];
        if (q <= R * R && q < best && (up ? v < K : v > 0)) { best = q; hit = y * n + x; }
      }
      if (hit < 0) continue;
      const got = pieceAt(m, n, hit, up ? -1 : 1, n * n * 0.05);
      if (got) { for (const i of got.list) m[i] = got.to; continue; }
    }
    const r = o.r, r2 = r * r, p = o.p;
    for (let k = 0; k < p.length; k += 2) {
      const ax = p[k], ay = p[k + 1], bx = k + 2 < p.length ? p[k + 2] : ax, by = k + 2 < p.length ? p[k + 3] : ay;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx) + r));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(n - 1, Math.ceil(Math.max(ay, by) + r));
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        let t = ((x - ax) * dx + (y - ay) * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - ax - t * dx, ey = y - ay - t * dy;
        if (ex * ex + ey * ey <= r2) m[y * n + x] = val;
      }
    }
  }
}
function frameMask(m, n, u, frame, K) {
  if (!frame || frame === 'square') return;
  const c = (n - 1) / 2, b = u * 1.1, g = u * 1.3;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x; let q;                                   // distance inside the frame edge
    if (frame === 'oval') { const rx = n * 0.41, ry = n * 0.5, X = (x - c) / rx, Y = (y - c) / ry, k = Math.hypot(X, Y); q = k < 1e-6 ? n : (1 - k) * k / Math.hypot(X / rx, Y / ry); }
    else if (frame === 'round') q = n / 2 - Math.hypot(x - c, y - c);
    else q = Math.min(x, y, n - 1 - x, n - 1 - y) + 0.5;
    if (q < 0) m[i] = 0; else if (q < b) m[i] = K; else if (q < b + g) m[i] = 0;
  }
}
// no ink past the edge of the photo when it does not fill the frame
function trimToPhoto(m, n, r) {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (x + 0.5) / n - 0.5, b = (y + 0.5) / n - 0.5, px = (a * r.c + b * r.s) / r.k + r.cx, py = (b * r.c - a * r.s) / r.k + r.cy;
    if (px < 0 || py < 0 || px > r.w || py > r.h) m[y * n + x] = 0;
  }
}
// steps too narrow to print between a taller and a lower area are given to their neighbours, which keeps hard edges hard
function dropHairlines(m, n, K, w, bg, wide) {
  const N = n * n, cap = Math.ceil(w) + 2, bad = new Uint8Array(N); let any = false;
  for (let l = K - 1; l >= 1; l--) {
    const hi = new Uint8Array(N), lo = new Uint8Array(N);
    for (let i = 0; i < N; i++) { hi[i] = m[i] > l ? 1 : 0; lo[i] = m[i] >= l ? 1 : 0; }
    const a = nearest(hi, n, 0, cap), b = nearest(lo, n, 1, cap);
    for (let i = 0; i < N; i++) if (m[i] === l && Math.sqrt(a[i]) + Math.sqrt(b[i]) - 1 < w) { bad[i] = 1; any = true; }
  }
  if (bg) {                                                            // a dark outline against a clear background stays crisp
    const top = new Uint8Array(N), cap2 = Math.ceil(wide) + 2; for (let i = 0; i < N; i++) top[i] = m[i] === K ? 1 : 0;
    const a = nearest(top, n, 0, cap2), b = nearest(bg, n, 0, cap2);
    for (let i = 0; i < N; i++) if (m[i] && m[i] < K && Math.sqrt(a[i]) + Math.sqrt(b[i]) - 1 < wide) { bad[i] = 1; any = true; }
  }
  if (!any) return;
  const q = [];
  for (let i = 0; i < N; i++) if (!bad[i]) { const x = i % n; if ((x && bad[i - 1]) || (x < n - 1 && bad[i + 1]) || (i >= n && bad[i - n]) || (i < N - n && bad[i + n])) q.push(i); }
  for (let t = 0; t < q.length; t++) {
    const i = q[t], x = i % n, v = m[i], go = j => { if (bad[j]) { bad[j] = 0; m[j] = v; q.push(j); } };
    if (x) go(i - 1); if (x < n - 1) go(i + 1); if (i >= n) go(i - n); if (i < N - n) go(i + n);
  }
}
/* full pass. fields[0] is the tallest area, each later one holds the areas before it (inside where > 0.5) */
function press(A, P, Ts, ops) {
  const n = A.n, u = A.u, N = n * n, K = Ts.length, H = toneMap(A, P, Ts), sp = Math.pow(P.specks * 0.17, 2) * u * u;
  if (P.rect) trimToPhoto(H, n, P.rect);
  const cut = j => { const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = H[i] >= j ? 1 : 0; return m; };
  if (sp > 0) {
    const all = []; for (let j = 1; j <= K; j++) { const m = cut(j), s = j < K ? sp * 2.2 : sp; dropSmall(m, n, 1, s); dropSmall(m, n, 0, s * 0.8); all.push(m); }
    for (let i = 0; i < N; i++) { let v = 0; for (let j = 0; j < K; j++) if (all[j][i]) v = j + 1; H[i] = v; }
  }
  const w = P.thin * u;
  if (K > 1) dropHairlines(H, n, K, w * 1.15, A.bg, u * 1.5);
  if (ops && ops.length) applyEdits(H, n, K, ops);
  frameMask(H, n, u, P.frame, K);
  const sg = u * (0.05 + 0.028 * P.smooth), fields = [], area = [], masks = [];
  let above = null;
  for (let j = K; j >= 1; j--) {
    const m = cut(j);
    if (above) for (let i = 0; i < N; i++) m[i] |= above[i];
    thicken(m, n, 0, w * 0.85); thicken(m, n, 1, w);
    dropSmall(m, n, 1, w * w * 1.2); dropSmall(m, n, 0, w * w * 0.7);
    if (above) for (let i = 0; i < N; i++) m[i] |= above[i];
    const f = new Float32Array(N); let a = 0; for (let i = 0; i < N; i++) { f[i] = m[i]; a += m[i]; }
    fields.push(blur(f, n, n, sg)); area.push(a / (u * u)); masks.push(m); above = m;
  }
  return { fields, area, masks, sg };
}
/* for solids: every step is held half a pixel outside the one above it, so their edges never touch. A blurred mask never climbs
   faster than 1 / (2.5 * sigma) per pixel, so lowering the limit by 0.2 / sigma moves the edge out by at least half a pixel.
   Works on a raster with a blank rim, so the same holds at the edge of the art */
function stepOut(R, n) {
  if (R.fields.length === 1) return { fields: R.fields, n, pad: 0 };
  const pad = 5, M = n + 2 * pad, sg = Math.max(0.85, R.sg), gap = 0.2 / sg, out = [];
  for (const m of R.masks) {
    const f = new Float32Array(M * M); for (let y = 0; y < n; y++) for (let x = 0, i = y * n, j = (y + pad) * M + pad; x < n; x++, i++, j++) f[j] = m[i];
    const b = blur(f, M, M, sg), a = out[out.length - 1];
    if (a) for (let i = 0; i < b.length; i++) if (a[i] + gap > b[i] && a[i] > 0) b[i] = a[i] + gap;
    out.push(b);
  }
  return { fields: out, n: M, pad };
}
if (typeof module !== 'undefined') module.exports = { blur, guided, analyse, level, autoCover, autoTones, breaks, natural, backdrop, press, stepOut, dropSmall, nearest, thicken, applyEdits, pieceAt };
