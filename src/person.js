// ---------------------------------------------------------------- finds the person in a photo
/* Network and weights: MediaPipe Selfie Segmentation, Copyright Google LLC, Apache License 2.0
   (https://www.apache.org/licenses/LICENSE-2.0), from the npm package @mediapipe/selfie_segmentation 0.1.1675465747.
   Changed for this page: the weights are kept as text (16 bit floats) and the layers are written out in plain JavaScript. */
const PERSON = '/*PERSON*/';
let brain = null;
function readBrain() {
  if (brain) return brain;
  const s = atob(PERSON), n = s.length >> 1, W = new Float32Array(n);
  for (let i = 0; i < n; i++) {                                        // 16 bit float to number
    const h = s.charCodeAt(2 * i) | s.charCodeAt(2 * i + 1) << 8, e = h >> 10 & 31, f = h & 1023;
    W[i] = (h & 32768 ? -1 : 1) * (e ? Math.pow(2, e - 15) * (1 + f / 1024) : f / 16777216);
  }
  return (brain = W);
}
// 256 x 256 x 3 values from 0 to 1 in, 256 x 256 chances of being part of a person out
function network(img) {
  const W = readBrain(); let at = 0;
  const take = n => W.subarray(at, at += n), relu = x => { for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0; return x; }, sig = x => { for (let i = 0; i < x.length; i++) x[i] = 1 / (1 + Math.exp(-x[i])); return x; };
  const swish = x => { for (let i = 0; i < x.length; i++) { const v = x[i]; x[i] = v <= -3 ? 0 : v >= 3 ? v : v * (v + 3) / 6; } return x; };
  const mix = (x, a, b) => {                                           // 1 x 1 convolution, a channels to b
    const w = take(a * b), c = take(b), n = x.length / a, y = new Float32Array(n * b);
    for (let p = 0, i = 0, o = 0; p < n; p++, i += a, o += b) for (let j = 0, k = 0; j < b; j++, k += a) {
      let s = c[j]; for (let q = 0; q < a; q += 4) s += x[i + q] * w[k + q] + x[i + q + 1] * w[k + q + 1] + x[i + q + 2] * w[k + q + 2] + x[i + q + 3] * w[k + q + 3];
      y[o + j] = s;
    }
    return y;
  };
  const each = (x, n, c, k, st) => {                                   // depthwise k x k convolution, stride st
    const w = take(k * k * c), b = take(c), m = Math.ceil(n / st), pad = Math.max(0, (m - 1) * st + k - n) >> 1, y = new Float32Array(m * m * c);
    for (let Y = 0; Y < m; Y++) for (let X = 0; X < m; X++) {
      const o = (Y * m + X) * c; for (let q = 0; q < c; q++) y[o + q] = b[q];
      for (let j = 0; j < k; j++) { const sy = Y * st - pad + j; if (sy < 0 || sy >= n) continue; for (let i = 0; i < k; i++) { const sx = X * st - pad + i; if (sx < 0 || sx >= n) continue; const s = (sy * n + sx) * c, v = (j * k + i) * c; for (let q = 0; q < c; q++) y[o + q] += x[s + q] * w[v + q]; } }
    }
    return y;
  };
  const pool = (x, c) => { const y = new Float32Array(c), n = x.length / c; for (let i = 0; i < x.length; i += c) for (let q = 0; q < c; q++) y[q] += x[i + q]; for (let q = 0; q < c; q++) y[q] /= n; return y; };
  const scale = (x, s) => { const c = s.length, y = new Float32Array(x.length); for (let i = 0; i < x.length; i += c) for (let q = 0; q < c; q++) y[i + q] = x[i + q] * s[q]; return y; };
  const add = (x, y) => { const z = new Float32Array(x.length); for (let i = 0; i < z.length; i++) z[i] = x[i] + y[i]; return z; };
  const squeeze = (x, c, d) => scale(x, sig(mix(relu(mix(pool(x, c), c, d)), d, c)));
  const twice = (x, n, c) => {                                         // bilinear, two times larger
    const m = 2 * n, y = new Float32Array(m * m * c);
    for (let Y = 0; Y < m; Y++) { const fy = Math.max(0, (Y + 0.5) / 2 - 0.5), y0 = Math.min(n - 1, fy | 0), y1 = Math.min(n - 1, y0 + 1), ty = fy - y0; for (let X = 0; X < m; X++) { const fx = Math.max(0, (X + 0.5) / 2 - 0.5), x0 = Math.min(n - 1, fx | 0), x1 = Math.min(n - 1, x0 + 1), tx = fx - x0, a = (y0 * n + x0) * c, b = (y0 * n + x1) * c, d = (y1 * n + x0) * c, e = (y1 * n + x1) * c, o = (Y * m + X) * c; for (let q = 0; q < c; q++) y[o + q] = (x[a + q] * (1 - tx) + x[b + q] * tx) * (1 - ty) + (x[d + q] * (1 - tx) + x[e + q] * tx) * ty; } }
    return y;
  };
  const first = x => {                                                 // 3 x 3 convolution, 3 channels to 16, stride 2
    const w = take(16 * 27), b = take(16), y = new Float32Array(128 * 128 * 16);
    for (let Y = 0; Y < 128; Y++) for (let X = 0; X < 128; X++) for (let j = 0; j < 16; j++) { let s = b[j], k = j * 27; for (let v = 0; v < 3; v++) { const sy = 2 * Y + v; if (sy > 255) { k += 9; continue; } for (let u = 0; u < 3; u++, k += 3) { const sx = 2 * X + u; if (sx > 255) continue; const i = (sy * 256 + sx) * 3; s += x[i] * w[k] + x[i + 1] * w[k + 1] + x[i + 2] * w[k + 2]; } } y[(Y * 128 + X) * 16 + j] = s; }
    return y;
  };
  const block = (x, wide, slim) => add(mix(squeeze(swish(each(swish(mix(x, 32, wide)), 16, wide, 5, 1)), wide, slim), wide, 32), x);
  const join = (skip, up, n, c) => { const s = add(skip, up), a = sig(mix(relu(mix(pool(s, c), c, c)), c, c)), t = relu(mix(add(scale(skip, a), up), c, c)); return add(t, relu(each(t, n, c, 3, 1))); };
  const s128 = swish(first(img));
  const s64 = mix(squeeze(relu(each(relu(mix(s128, 16, 16)), 128, 16, 3, 2)), 16, 8), 16, 16);
  const t32 = mix(relu(each(relu(mix(s64, 16, 72)), 64, 72, 3, 2)), 72, 24), s32 = add(mix(relu(each(relu(mix(t32, 24, 88)), 32, 88, 3, 1)), 88, 24), t32);
  let x = mix(squeeze(swish(each(swish(mix(s32, 24, 96)), 32, 96, 5, 2)), 96, 24), 96, 32);
  x = block(block(block(block(x, 128, 32), 128, 32), 96, 24), 96, 24);
  const deep = relu(mix(x, 32, 128)); x = twice(scale(deep, sig(mix(pool(x, 32), 32, 128))), 16, 128);
  x = twice(join(s32, mix(x, 128, 24), 32, 24), 32, 24); x = twice(join(s64, mix(x, 24, 16), 64, 16), 64, 16); x = join(s128, mix(x, 16, 16), 128, 16);
  const w = take(64), b = take(1)[0], out = new Float32Array(65536);
  for (let Y = 0; Y < 128; Y++) for (let X = 0; X < 128; X++) { const i = (Y * 128 + X) * 16; for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { let s = b; const k = (v * 2 + u) * 16; for (let q = 0; q < 16; q++) s += x[i + q] * w[k + q]; out[(2 * Y + v) * 256 + 2 * X + u] = 1 / (1 + Math.exp(-s)); } }
  return out;
}
// scales a part of an RGBA picture to 256 x 256 and asks the network, then again mirrored, and averages the two answers
function lookAt(px, w, h, x0, y0, x1, y1) {
  const n = 256, taps = (a, b, size) => Array.from({ length: n }, (_, i) => {       // triangle filter, wide enough to average when shrinking
    const k = (b - a) / n, r = Math.max(1, k), c = a + (i + 0.5) * k - 0.5, lo = Math.ceil(c - r), v = []; let s = 0;
    for (let j = lo; j <= c + r; j++) { const q = Math.max(0, 1 - Math.abs(j - c) / r); if (q > 0) { v.push(Math.max(0, Math.min(size - 1, j)), q); s += q; } }
    for (let j = 1; j < v.length; j += 2) v[j] /= s; return v;
  }), X = taps(x0, x1, w), Y = taps(y0, y1, h), t = new Float32Array(n * h * 3), img = new Float32Array(n * n * 3), back = new Float32Array(n * n * 3);
  for (let y = Math.max(0, Math.floor(y0) - 9); y < Math.min(h, y1 + 9); y++) for (let x = 0; x < n; x++) { const v = X[x], o = (y * n + x) * 3; for (let j = 0; j < v.length; j += 2) { const i = (y * w + v[j]) * 4, q = v[j + 1] / 255; t[o] += px[i] * q; t[o + 1] += px[i + 1] * q; t[o + 2] += px[i + 2] * q; } }
  for (let y = 0; y < n; y++) { const v = Y[y]; for (let j = 0; j < v.length; j += 2) { const i = v[j] * n * 3, o = y * n * 3, q = v[j + 1]; for (let k = 0; k < n * 3; k++) img[o + k] += t[i + k] * q; } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) back[(y * n + n - 1 - x) * 3 + c] = img[(y * n + x) * 3 + c];
  const a = network(img), b = network(back);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) a[y * n + x] = (a[y * n + x] + b[y * n + n - 1 - x]) / 2;
  return a;
}
// pieces of a mask: a list of {list, box}, largest first
function pieces(m, w, h, val) {
  const N = w * h, seen = new Uint8Array(N), out = [];
  for (let s = 0; s < N; s++) {
    if (m[s] !== val || seen[s]) continue;
    const st = [s]; let a = w, b = 0, c = h, d = 0; seen[s] = 1;
    for (let t = 0; t < st.length; t++) {
      const p = st[t], x = p % w, y = (p - x) / w; if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y;
      if (x && m[p - 1] === val && !seen[p - 1]) { seen[p - 1] = 1; st.push(p - 1); } if (x < w - 1 && m[p + 1] === val && !seen[p + 1]) { seen[p + 1] = 1; st.push(p + 1); }
      if (y && m[p - w] === val && !seen[p - w]) { seen[p - w] = 1; st.push(p - w); } if (y < h - 1 && m[p + w] === val && !seen[p + w]) { seen[p + w] = 1; st.push(p + w); }
    }
    out.push({ list: st, box: [a, b, c, d] });
  }
  return out.sort((p, q) => q.list.length - p.list.length);
}
/* px: RGBA of the whole photo, w by h, about 640 on the long side. Gives how solid each pixel of the person is (0 to 255), or null when nobody is found */
function cutout(px, w, h) {
  const N = w * h, p = new Float32Array(N);
  const lay = (a, x0, y0, x1, y1, gain) => {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, x1); x++) {
      const fx = Math.max(0, Math.min(255, (x + 0.5 - x0) / (x1 - x0) * 256 - 0.5)), fy = Math.max(0, Math.min(255, (y + 0.5 - y0) / (y1 - y0) * 256 - 0.5)), i = Math.min(254, fx | 0), j = Math.min(254, fy | 0), u = fx - i, v = fy - j, k = j * 256 + i;
      p[y * w + x] += gain * ((a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + 256] * (1 - u) + a[k + 257] * u) * v);
    }
  }, solid = () => { const s = blur(p, w, h, Math.max(w, h) / 420), m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = s[i] > 0.5 ? 1 : 0; return m; };
  const main = m => { const a = pieces(m, w, h, 1); return a.length && a[0].list.length > N * 0.012 ? a.filter(q => q.list.length > a[0].list.length * 0.15) : []; };
  lay(lookAt(px, w, h, 0, 0, w, h), 0, 0, w, h, 1);
  let who = main(solid()); if (!who.length) return null;
  const a = Math.min(...who.map(q => q.box[0])), b = Math.max(...who.map(q => q.box[1])) + 1, c = Math.min(...who.map(q => q.box[2])), d = Math.max(...who.map(q => q.box[3])) + 1, mx = (b - a) / 2, my = (d - c) / 2;
  const x0 = Math.max(0, a - mx), x1 = Math.min(w, b + mx), y0 = Math.max(0, c - my), y1 = Math.min(h, d + my);
  if ((x1 - x0) * (y1 - y0) < N * 0.75) {                              // someone small in the photo gets a second, closer look
    const near = lookAt(px, w, h, x0, y0, x1, y1); for (let i = 0; i < N; i++) p[i] *= 0.3; lay(near, x0, y0, x1, y1, 0.7);
    who = main(solid()); if (!who.length) return null;
  }
  // slide the edge onto the nearest edge in the photo
  const g = new Float32Array(N), gp = new Float32Array(N), gg = new Float32Array(N), r = Math.max(2, Math.round(Math.max(w, h) / 90)); for (let i = 0; i < N; i++) { g[i] = (px[4 * i] * 0.27 + px[4 * i + 1] * 0.58 + px[4 * i + 2] * 0.15) / 255; gp[i] = g[i] * p[i]; gg[i] = g[i] * g[i]; }
  const mg = mean(g, w, h, r), mp = mean(p, w, h, r), A = mean(gp, w, h, r), V = mean(gg, w, h, r); for (let i = 0; i < N; i++) { A[i] = (A[i] - mg[i] * mp[i]) / (V[i] - mg[i] * mg[i] + 0.0025); mp[i] -= A[i] * mg[i]; }
  const ma = mean(A, w, h, r), mb = mean(mp, w, h, r); for (let i = 0; i < N; i++) p[i] = ma[i] * g[i] + mb[i];
  const m = solid(), keep = new Uint8Array(N); for (const q of main(m)) for (const i of q.list) keep[i] = 1;
  for (const q of pieces(keep, w, h, 0)) {                             // small holes inside the person are filled, real gaps stay open
    const [a, b, c, d] = q.box; if (a === 0 || c === 0 || b === w - 1 || d === h - 1) continue; let s = 0; for (const i of q.list) s += p[i];
    if (q.list.length < N * 0.0015 || q.list.length < N * 0.02 && s / q.list.length > 0.2) for (const i of q.list) keep[i] = 1;
  }
  const f = new Float32Array(N); for (let i = 0; i < N; i++) f[i] = keep[i];
  const s = blur(f, w, h, Math.max(w, h) / 500), out = new Uint8ClampedArray(N); for (let i = 0; i < N; i++) out[i] = 255 * ((s[i] - 0.5) * 1.8 + 0.5);
  return out;
}
