// ---------------------------------------------------------------- pictures of the result
/* Leather grain: small irregular cells with creases between them, broad tone drift, fine fibre fleck. Built once per size. */
const grains = [];
function grain(N, u) {
  const had = grains.find(g => g.N === N && g.u === u); if (had) return had;
  const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647 / 7 | 0); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const H = new Float32Array(N * N), tone = new Float32Array(N * N);
  const cells = (size, seed, amp) => {                               // distance to nearest and second nearest cell centre
    const G = Math.ceil(N / size) + 4, px = new Float32Array(G * G), py = new Float32Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { px[j * G + i] = (i - 1.5 + 0.92 * (hash(i, j, seed) - 0.5) + 0.0) * size; py[j * G + i] = (j - 1.5 + 0.92 * (hash(i, j, seed + 9) - 0.5)) * size; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const ci = Math.floor(x / size + 1.5), cj = Math.floor(y / size + 1.5); let a = 1e9, b = 1e9;
      for (let j = cj - 1; j <= cj + 2; j++) for (let i = ci - 1; i <= ci + 2; i++) { if (i < 0 || j < 0 || i >= G || j >= G) continue; const dx = px[j * G + i] - x, dy = (py[j * G + i] - y) * 1.18, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      const e = (Math.sqrt(b) - Math.sqrt(a)) / size; H[y * N + x] += amp * (e > 0.42 ? 1 : e / 0.42 * (2 - e / 0.42));
    }
  };
  cells(Math.max(3, u * 0.62), 11, 0.75); cells(Math.max(6, u * 1.7), 23, 0.35);
  const noise = (size, seed, amp, out) => {
    const G = Math.ceil(N / size) + 2, v = new Float32Array(G * G); for (let i = 0; i < G * G; i++) v[i] = hash(i % G, i / G | 0, seed) - 0.5;
    for (let y = 0; y < N; y++) { const fy = y / size, j = fy | 0, ty = fy - j, sy = ty * ty * (3 - 2 * ty); for (let x = 0; x < N; x++) { const fx = x / size, i = fx | 0, tx = fx - i, sx = tx * tx * (3 - 2 * tx), k = j * G + i; out[y * N + x] += amp * ((v[k] * (1 - sx) + v[k + 1] * sx) * (1 - sy) + (v[k + G] * (1 - sx) + v[k + G + 1] * sx) * sy); } }
  };
  noise(u * 38, 3, 0.13, tone); noise(u * 15, 4, 0.09, tone); noise(u * 5, 5, 0.05, tone); noise(u * 1.6, 6, 0.035, tone); noise(Math.max(1.5, u * 0.22), 7, 0.045, tone);
  grains.push({ N, u, H, tone }); if (grains.length > 4) grains.shift();
  return grains[grains.length - 1];
}
/* Lays the height fields over an N by N picture of the whole plate. fields[0] is the tallest. Gives one map per list of
   weights, where weights[i] is the value an area of field i should show and everything outside is 0. */
function spread(fields, o, gain, mirror, lists) {
  const { n, S, plate, N } = o, U = N / plate, off = (plate - S) / 2 * U, k = n / (S * U), out = lists.map(() => new Float32Array(N * N));
  const X0 = new Int32Array(N), TX = new Float32Array(N), W = n + 2;
  for (let x = 0; x < N; x++) { const X = mirror ? N - 1 - x : x, f = Math.max(-1, Math.min(n - 0.001, (X + 0.5 - off) * k - 0.5)); X0[x] = Math.floor(f) + 1; TX[x] = f - Math.floor(f); }
  fields.forEach((f, q) => {
    const st = lists.map(l => l[q] - (q + 1 < l.length ? l[q + 1] : 0)), g = new Float32Array(W * (n + 3));    // zero border, so edges need no checks
    for (let y = 0; y < n; y++) g.set(f.subarray(y * n, y * n + n), (y + 1) * W + 1);
    for (let y = 0; y < N; y++) {
      const fy = (y + 0.5 - off) * k - 0.5; if (fy < -1 || fy >= n) continue;
      const j = (Math.floor(fy) + 1) * W, ty = fy - Math.floor(fy), o_ = y * N;
      for (let x = 0; x < N; x++) {
        const i = j + X0[x], tx = TX[x], a = g[i], b = g[i + 1], c = g[i + W], d = g[i + W + 1], v = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
        if (v <= 0) continue; let p = (v - 0.5) * gain + 0.5; if (p <= 0) continue; if (p > 1) p = 1;
        for (let l = 0; l < out.length; l++) out[l][o_ + x] += p * st[l];
      }
    }
  });
  return out;
}
/* o: {n, S, plate, N, base:[r,g,b], dark:[r,g,b], tones, depth}. tones and depth run 0 to 1, tallest first. Light comes from the upper left. */
function leather(fields, o) {
  const { N, plate } = o, U = N / plate, g = grain(N, U), one = fields.length === 1, [P, T] = spread(fields, o, 2.6, false, one ? [o.depth] : [o.depth, o.tones]);
  const D = blur(P, N, N, U * 0.17), W = blur(P, N, N, U * 0.75), C = one ? D : blur(T, N, N, U * 0.17), R = new Uint8ClampedArray(N * N * 4), h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = g.H[i] * (0.055 - 0.040 * D[i]) - 0.62 * D[i] - 0.16 * W[i];     // mm, pressed areas sit low and lose their grain
  const [r0, g0, b0] = o.base, [r1, g1, b1] = o.dark, lx = -0.52, ly = -0.62, lz = 0.59, ea = U * 0.9;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = (h[y * N + (x < N - 1 ? x + 1 : x)] - h[y * N + (x ? x - 1 : x)]) * U / 2, dy = (h[(y < N - 1 ? y + 1 : y) * N + x] - h[(y ? y - 1 : y) * N + x]) * U / 2;
    const s = 0.62, nl = (-dx * s * lx - dy * s * ly + lz) / Math.sqrt(1 + s * s * (dx * dx + dy * dy)) / lz;
    const d = D[i], c = C[i], t = 1 + g.tone[i], edge = Math.min(x, y, N - 1 - x, N - 1 - y), rim = edge < ea ? 0.80 + 0.20 * edge / ea : 1;
    const fall = 1.045 - 0.10 * ((x + y) / (2 * N)), halo = 1 - 0.10 * (W[i] - d > 0 ? W[i] - d : 0) * 2;
    let sh = 0.30 + 0.70 * nl; sh = sh < 0.25 ? 0.25 : sh > 1.65 ? 1.65 : sh;
    const m = sh * t * rim * fall * halo, sp = nl > 1.05 ? (nl - 1.05) * (18 + 40 * d) : 0, q = i * 4;
    R[q] = (r0 + (r1 - r0) * c) * m + sp; R[q + 1] = (g0 + (g1 - g0) * c) * m + sp * 0.86; R[q + 2] = (b0 + (b1 - b0) * c) * m + sp * 0.7; R[q + 3] = 255;
  }
  return R;
}
/* the printed plate, face up, so the art reads backwards when mirror is on. depth is each height over the tallest, relief is the tallest in mm */
function plateView(fields, o) {
  const { plate, N, relief } = o, K = fields.length, U = N / plate, [P, T] = spread(fields, o, 4, o.mirror, K > 1 ? [o.depth, o.tint] : [o.depth]);
  const D = blur(P, N, N, U * 0.075), C = K > 1 ? T : D, R = new Uint8ClampedArray(N * N * 4), sx = Math.round(U * relief * 0.55), sy = Math.round(U * relief * 0.7), A = blur(P, N, N, U * relief * 0.5), ea = U * 0.5;
  const lw = Math.max(2.2, U * 0.42), steep = 0.16 * (K > 1 ? 1.5 : 1), lift = o.depth.map((v, i) => (v + (o.depth[i + 1] || 0)) / 2);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, d = D[i], dx = (D[y * N + (x < N - 1 ? x + 1 : x)] - D[y * N + (x ? x - 1 : x)]) * U * steep, dy = (D[(y < N - 1 ? y + 1 : y) * N + x] - D[(y ? y - 1 : y) * N + x]) * U * steep;
    let light = 1 + (dx * 0.62 + dy * 0.72); light = light < 0.45 ? 0.45 : light > 1.45 ? 1.45 : light;
    const cx = x - sx, cy = y - sy, c = cx >= 0 && cy >= 0 ? A[cy * N + cx] - d : 0, sh = c > 0 ? 1 - 0.46 * c : 1;                // shadow cast on lower ground
    let up = K; while (up && d <= lift[K - up]) up--;                    // print lines change direction at each height
    const line = up & 1 ? Math.sin((x + y) * 0.7071 * 2 * Math.PI / lw) : Math.sin((x - y) * 0.7071 * 2 * Math.PI / lw), tex = 1 + 0.022 * line;
    const e = Math.min(x, y, N - 1 - x, N - 1 - y), rim = e < ea ? 0.86 + 0.14 * e / ea : 1, fall = 1.04 - 0.10 * ((x + y) / (2 * N)), m = light * sh * tex * rim * fall, q = i * 4;
    const h = C[i]; R[q] = (o.low[0] + (o.high[0] - o.low[0]) * h) * m; R[q + 1] = (o.low[1] + (o.high[1] - o.low[1]) * h) * m; R[q + 2] = (o.low[2] + (o.high[2] - o.low[2]) * h) * m; R[q + 3] = 255;
  }
  return R;
}
// plain ink on paper; a plate the size of the art gives the art alone
function flat(fields, o) {
  const { n, S, plate, N, base, dark } = o, k = n * plate / (S * N), [T] = spread(fields, o, Math.max(1.6, 3.4 * k), false, [o.tones]), R = new Uint8ClampedArray(N * N * 4);
  for (let i = 0, q = 0; i < N * N; i++, q += 4) { const v = T[i]; R[q] = base[0] + (dark[0] - base[0]) * v; R[q + 1] = base[1] + (dark[1] - base[1]) * v; R[q + 2] = base[2] + (dark[2] - base[2]) * v; R[q + 3] = 255; }
  return R;
}
/* the heights test as it should look pressed into leather, N pixels wide. Gives the picture and where each patch sits in it, as shares of its size */
function testPicture(hs, o) {
  const plan = testPlan(hs), n = 760, S = plan.w, k = n / S, side = S + 5, fields = hs.map(() => new Float32Array(n * n)), put = (x0, x1, y0, y1, at, z) => {
    for (let y = Math.max(0, Math.floor(y0 * k + n / 2)); y < Math.min(n, y1 * k + n / 2); y++) for (let x = Math.max(0, Math.floor(x0 * k + n / 2)); x < Math.min(n, x1 * k + n / 2); x++) {
      const v = 0.5 + at((x + 0.5 - n / 2) / k, (y + 0.5 - n / 2) / k) * k / 2.4; if (v > 0) fields.forEach((f, i) => { if (hs[i] <= z + 1e-6) f[y * n + x] = Math.max(f[y * n + x], Math.min(1, v)); });
    }
  };
  for (const p of plan.parts) {
    const r = 0.7; put(p.x - p.w / 2 - 0.2, p.x + p.w / 2 + 0.2, p.y - p.h / 2 - 0.2, p.y + p.h / 2 + 0.2, (x, y) => { const a = Math.abs(x - p.x) - p.w / 2 + r, b = Math.abs(y - p.y) - p.h / 2 + r; return r - Math.hypot(Math.max(a, 0), Math.max(b, 0)) - Math.min(Math.max(a, b), 0); }, p.z);
    const at = numberField(p.label, (TEST.num - TEST.line) / 3.2, TEST.line); put(p.lx - 3.2, p.lx + 3.2, p.ly - 1.9, p.ly + 1.9, (x, y) => at(x - p.lx, y - p.ly), hs[0]);
  }
  const N = o.N, px = leather(fields, Object.assign({ n, S, plate: side }, o)), H = Math.round(N * (plan.h + 5) / side), y0 = Math.round((N - H) / 2), q = side, t = plan.h + 5;
  return { px: px.slice(y0 * N * 4, (y0 + H) * N * 4), W: N, H, spots: plan.parts.map(p => ({ z: p.z, x: (p.x - p.w / 2 + q / 2) / q, y: (p.y - p.h / 2 + t / 2) / t, w: p.w / q, h: p.h / t })) };
}
