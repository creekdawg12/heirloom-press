// ---------------------------------------------------------------- outlines from the smooth field
/* Marching squares with ink on the right hand of travel. Loops are Float64Array x,y,x,y in raster pixels;
   outer edges have positive area, holes negative. */
function contours(f, n, minArea) {
  const W = n + 2, at = (x, y) => (x < 1 || y < 1 || x > n || y > n) ? 0 : f[(y - 1) * n + x - 1];
  const next = new Int32Array(2 * W * W).fill(-1), starts = [];
  const link = (a, b) => { next[a] = b; starts.push(a); };
  let row0 = new Float32Array(W), row1 = new Float32Array(W);
  for (let y = 0; y < W - 1; y++) {
    for (let x = 0; x < W; x++) row1[x] = at(x, y + 1);
    for (let x = 0; x < W - 1; x++) {
      const a = row0[x], b = row0[x + 1], d = row1[x], c = row1[x + 1];
      const k = (a > 0.5 ? 1 : 0) | (b > 0.5 ? 2 : 0) | (c > 0.5 ? 4 : 0) | (d > 0.5 ? 8 : 0);
      if (k === 0 || k === 15) continue;
      const T = 2 * (y * W + x), L = T + 1, B = T + 2 * W, R = L + 2;
      switch (k) {
        case 1: link(T, L); break; case 14: link(L, T); break;
        case 2: link(R, T); break; case 13: link(T, R); break;
        case 4: link(B, R); break; case 11: link(R, B); break;
        case 8: link(L, B); break; case 7: link(B, L); break;
        case 3: link(R, L); break; case 12: link(L, R); break;
        case 6: link(B, T); break; case 9: link(T, B); break;
        case 5: if (a + b + c + d > 2) { link(T, R); link(B, L); } else { link(T, L); link(B, R); } break;
        case 10: if (a + b + c + d > 2) { link(L, T); link(R, B); } else { link(R, T); link(L, B); } break;
      }
    }
    const t = row0; row0 = row1; row1 = t;
  }
  const loops = [];
  for (const s of starts) {
    if (next[s] < 0) continue;
    const p = [];
    let e = s;
    while (next[e] >= 0) {
      const c = e >> 1, x = c % W, y = (c - x) / W, v0 = at(x, y);
      if (e & 1) { const v1 = at(x, y + 1); p.push(x - 0.5, y - 0.5 + (0.5 - v0) / (v1 - v0)); }
      else { const v1 = at(x + 1, y); p.push(x - 0.5 + (0.5 - v0) / (v1 - v0), y - 0.5); }
      const q = next[e]; next[e] = -1; e = q;
    }
    if (p.length < 8) continue;
    const l = Float64Array.from(p), ar = loopArea(l);
    if (Math.abs(ar) >= minArea) loops.push({ p: l, area: ar });
  }
  return loops;
}
function loopArea(p) {
  let a = 0; const m = p.length;
  for (let i = 0; i < m; i += 2) { const j = i + 2 < m ? i + 2 : 0; a += p[i] * p[j + 1] - p[j] * p[i + 1]; }
  return a / 2;
}
// Douglas and Peucker on a closed loop
function thin(p, tol) {
  const m = p.length / 2; if (m < 8) return p;
  let far = 0, best = -1;
  for (let i = 1; i < m; i++) { const d = (p[2 * i] - p[0]) ** 2 + (p[2 * i + 1] - p[1]) ** 2; if (d > best) { best = d; far = i; } }
  const keep = new Uint8Array(m + 1); keep[0] = keep[far] = keep[m] = 1;
  const st = [0, far, far, m], t2 = tol * tol, X = i => p[2 * (i % m)], Y = i => p[2 * (i % m) + 1];
  while (st.length) {
    const b = st.pop(), a = st.pop(); if (b - a < 2) continue;
    const ax = X(a), ay = Y(a), dx = X(b) - ax, dy = Y(b) - ay, l2 = dx * dx + dy * dy;
    let w = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const ex = X(i) - ax, ey = Y(i) - ay; let d;
      if (l2 < 1e-12) d = ex * ex + ey * ey; else { let t = (ex * dx + ey * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; d = (ex - t * dx) ** 2 + (ey - t * dy) ** 2; }
      if (d > w) { w = d; at = i; }
    }
    if (w > t2) { keep[at] = 1; st.push(a, at, at, b); }
  }
  const o = [];
  for (let i = 0; i < m; i++) if (keep[i]) o.push(p[2 * i], p[2 * i + 1]);
  return o.length >= 6 ? Float64Array.from(o) : p;
}

// ---------------------------------------------------------------- smooth curves (Schneider's curve fitting)
function fitLoop(p, tol) {
  const m = p.length / 2, k = Math.min(4, Math.floor(m / 6)), turn = new Float64Array(m), cor = [];
  for (let i = 0; i < m; i++) {
    const a = (i - k + m) % m, b = (i + k) % m;
    const ux = p[2 * i] - p[2 * a], uy = p[2 * i + 1] - p[2 * a + 1], vx = p[2 * b] - p[2 * i], vy = p[2 * b + 1] - p[2 * i + 1];
    turn[i] = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) + 1e-12);
  }
  for (let i = 0; i < m; i++) {
    if (turn[i] > 0.35) continue;
    let top = true;
    for (let j = 1; j <= k && top; j++) if (turn[(i + j) % m] < turn[i] || turn[(i - j + m) % m] <= turn[i]) top = false;
    if (top) cor.push(i);
  }
  const out = [], run = (a, b, closed) => {
    const c = b - a + 1, q = new Float64Array(2 * c);
    for (let i = 0; i < c; i++) { q[2 * i] = p[2 * ((a + i) % m)]; q[2 * i + 1] = p[2 * ((a + i) % m) + 1]; }
    let t1, t2;
    if (closed) { t1 = unit(q[4] - q[2 * c - 6], q[5] - q[2 * c - 5]); t2 = [-t1[0], -t1[1]]; }
    else { const s = Math.min(3, c - 1); t1 = unit(q[2 * s] - q[0], q[2 * s + 1] - q[1]); t2 = unit(q[2 * (c - 1 - s)] - q[2 * c - 2], q[2 * (c - 1 - s) + 1] - q[2 * c - 1]); }
    fitRun(q, 0, c - 1, t1, t2, tol * tol, out, 0);
  };
  if (!cor.length) run(0, m, true);
  else for (let i = 0; i < cor.length; i++) { const a = cor[i], b = i + 1 < cor.length ? cor[i + 1] : cor[0] + m; run(a, b, cor.length === 1 && false); }
  return out;
}
function unit(x, y) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
function fitRun(q, a, b, t1, t2, err, out, deep) {
  const n = b - a;
  if (n < 1) return;
  if (n === 1) { const d = Math.hypot(q[2 * b] - q[2 * a], q[2 * b + 1] - q[2 * a + 1]) / 3; out.push([q[2 * a], q[2 * a + 1], q[2 * a] + t1[0] * d, q[2 * a + 1] + t1[1] * d, q[2 * b] + t2[0] * d, q[2 * b + 1] + t2[1] * d, q[2 * b], q[2 * b + 1]]); return; }
  const u = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) u[i] = u[i - 1] + Math.hypot(q[2 * (a + i)] - q[2 * (a + i - 1)], q[2 * (a + i) + 1] - q[2 * (a + i - 1) + 1]);
  for (let i = 1; i <= n; i++) u[i] /= u[n] || 1;
  let c = null, worst = 0, at = a + (n >> 1);
  for (let it = 0; it < 4; it++) {
    c = solve(q, a, b, u, t1, t2);
    worst = 0;
    for (let i = 1; i < n; i++) {
      const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b3 = t * t * t;
      const ex = b0 * c[0] + b1 * c[2] + b2 * c[4] + b3 * c[6] - q[2 * (a + i)], ey = b0 * c[1] + b1 * c[3] + b2 * c[5] + b3 * c[7] - q[2 * (a + i) + 1], d = ex * ex + ey * ey;
      if (d > worst) { worst = d; at = a + i; }
    }
    if (worst <= err) { out.push(c); return; }
    if (worst > err * 16) break;
    for (let i = 1; i < n; i++) {                                  // Newton step on each parameter
      const t = u[i], s = 1 - t, x = q[2 * (a + i)], y = q[2 * (a + i) + 1];
      const px = s * s * s * c[0] + 3 * s * s * t * c[2] + 3 * s * t * t * c[4] + t * t * t * c[6] - x, py = s * s * s * c[1] + 3 * s * s * t * c[3] + 3 * s * t * t * c[5] + t * t * t * c[7] - y;
      const dx = 3 * (s * s * (c[2] - c[0]) + 2 * s * t * (c[4] - c[2]) + t * t * (c[6] - c[4])), dy = 3 * (s * s * (c[3] - c[1]) + 2 * s * t * (c[5] - c[3]) + t * t * (c[7] - c[5]));
      const ddx = 6 * (s * (c[4] - 2 * c[2] + c[0]) + t * (c[6] - 2 * c[4] + c[2])), ddy = 6 * (s * (c[5] - 2 * c[3] + c[1]) + t * (c[7] - 2 * c[5] + c[3]));
      const den = dx * dx + dy * dy + px * ddx + py * ddy;
      if (Math.abs(den) > 1e-9) u[i] = Math.min(1, Math.max(0, t - (px * dx + py * dy) / den));
    }
    for (let i = 1; i <= n; i++) if (u[i] < u[i - 1]) u[i] = u[i - 1];
  }
  const w = Math.min(2, at - a, b - at) || 1, tc = unit(q[2 * (at - w)] - q[2 * (at + w)], q[2 * (at - w) + 1] - q[2 * (at + w) + 1]);
  fitRun(q, a, at, t1, tc, err, out, deep + 1);
  fitRun(q, at, b, [-tc[0], -tc[1]], t2, err, out, deep + 1);
}
function solve(q, a, b, u, t1, t2) {
  const n = b - a, x0 = q[2 * a], y0 = q[2 * a + 1], x3 = q[2 * b], y3 = q[2 * b + 1];
  let c00 = 0, c01 = 0, c11 = 0, r0 = 0, r1 = 0;
  for (let i = 0; i <= n; i++) {
    const t = u[i], s = 1 - t, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b0 = s * s * s, b3 = t * t * t;
    const ax = t1[0] * b1, ay = t1[1] * b1, bx = t2[0] * b2, by = t2[1] * b2;
    c00 += ax * ax + ay * ay; c01 += ax * bx + ay * by; c11 += bx * bx + by * by;
    const ex = q[2 * (a + i)] - (x0 * (b0 + b1) + x3 * (b2 + b3)), ey = q[2 * (a + i) + 1] - (y0 * (b0 + b1) + y3 * (b2 + b3));
    r0 += ax * ex + ay * ey; r1 += bx * ex + by * ey;
  }
  const det = c00 * c11 - c01 * c01, len = Math.hypot(x3 - x0, y3 - y0);
  let l = Math.abs(det) > 1e-12 ? (r0 * c11 - r1 * c01) / det : 0, r = Math.abs(det) > 1e-12 ? (c00 * r1 - c01 * r0) / det : 0;
  const lim = 1e-6 * len;
  if (l < lim || r < lim || l > 4 * len + 2 || r > 4 * len + 2) l = r = len / 3;
  return [x0, y0, x0 + t1[0] * l, y0 + t1[1] * l, x3 + t2[0] * r, y3 + t2[1] * r, x3, y3];
}
/* true size SVG. levels[0] is the tallest. One height gives one black path; more give a group per height, lowest first,
   and each lower shape includes the taller ones that sit on it. o: {n, S, mirror, title, heights, shades} */
function toSVG(levels, o) {
  const k = o.S / o.n, X = o.mirror ? x => o.S - x * k : x => x * k, f = v => { const s = v.toFixed(3); return s.indexOf('.') < 0 ? s : s.replace(/\.?0+$/, ''); };
  let segs = 0;
  const path = (loops, fill) => {
    let d = '';
    for (const l of loops) {
      const c = fitLoop(l.p, 0.32);
      if (!c.length) continue;
      d += `M${f(X(c[0][0]))} ${f(c[0][1] * k)}`;
      for (const s of c) d += `C${f(X(s[2]))} ${f(s[3] * k)} ${f(X(s[4]))} ${f(s[5] * k)} ${f(X(s[6]))} ${f(s[7] * k)}`;
      d += 'Z\n'; segs += c.length;
    }
    return `<path fill="${fill}" fill-rule="evenodd" d="${d}"/>\n`;
  };
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), K = levels.length;
  let body = '';
  if (K === 1) body = path(levels[0], '#000');
  else for (let i = K - 1; i >= 0; i--) if (levels[i].length) body += `<g id="height-${f(o.heights[i])}mm">\n${path(levels[i], o.shades[i])}</g>\n`;
  return { segs, svg: `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${f(o.S)}mm" height="${f(o.S)}mm" viewBox="0 0 ${f(o.S)} ${f(o.S)}">\n<title>${esc(o.title)}</title>\n${body}</svg>\n` };
}

// ---------------------------------------------------------------- watertight stamp plate
// drops points that lie on a straight run, because the triangulation skips them and the walls must use the same points
function straight(v) {
  for (let again = true; again && v.length > 3;) {
    again = false;
    const o = [];
    for (let i = 0; i < v.length; i++) {
      const a = o.length ? o[o.length - 1] : v[v.length - 1], p = v[i], b = v[(i + 1) % v.length];
      if (Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) < 1e-7) again = true; else o.push(p);
    }
    v = o;
  }
  return v;
}
// the loops that cross or touch another loop, or themselves
function clashes(loops) {
  const cell = 0.6, map = new Map(), bad = new Set();
  loops.forEach((l, n) => l.v.forEach((p, i) => {
    const q = l.v[(i + 1) % l.v.length], x0 = Math.floor(Math.min(p[0], q[0]) / cell), x1 = Math.floor(Math.max(p[0], q[0]) / cell), y0 = Math.floor(Math.min(p[1], q[1]) / cell), y1 = Math.floor(Math.max(p[1], q[1]) / cell), s = [n, i, p, q];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = x * 100003 + y, a = map.get(k); if (a) a.push(s); else map.set(k, [s]); }
  }));
  const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  for (const list of map.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const [n, a, p, q] = list[i], [m, b, r, s] = list[j];
    if (n === m) { const L = loops[n].v.length, d = Math.abs(a - b); if (d <= 1 || d === L - 1) continue; }
    if (Math.max(p[0], q[0]) < Math.min(r[0], s[0]) || Math.max(r[0], s[0]) < Math.min(p[0], q[0]) || Math.max(p[1], q[1]) < Math.min(r[1], s[1]) || Math.max(r[1], s[1]) < Math.min(p[1], q[1])) continue;
    if (side(p, q, r) * side(p, q, s) <= 1e-14 && side(r, s, p) * side(r, s, q) <= 1e-14) { bad.add(loops[n]); bad.add(loops[m]); }
  }
  return bad;
}
const insideLoop = (p, v) => { let r = false; for (let i = 0, j = v.length - 1; i < v.length; j = i++) { const a = v[i], b = v[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
// a tenth of a micron of noise, so no three points line up exactly and the triangulation keeps every one
function shaker() { let seed = 7; return () => { seed = Math.imul(seed, 1103515245) + 12345 & 0x7fffffff; return (seed / 0x7fffffff - 0.5) * 2e-4; }; }
// a closed edge in mm, wound so that material lies on its left
function shapeOf(v, solid) {
  let a = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < v.length; i++) { const p = v[i], r = v[(i + 1) % v.length]; a += p[0] * r[1] - r[0] * p[1]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  if ((a > 0) !== solid) v.reverse();                                  // material edges counter clockwise, gaps clockwise
  return { v, solid, area: Math.abs(a) / 2, box: [x0, x1, y0, y1] };
}
// a rectangle around 0, 0 with rounded corners, counter clockwise
function roundRect(w, h, r, ns) {
  const o = [], W = w / 2, H = h / 2; r = Math.max(0, Math.min(r, Math.min(W, H) - 0.5)); if (r <= 0.05) ns = 0;
  for (const [cx, cy, a0] of [[W - r, H - r, 0], [r - W, H - r, 1], [r - W, r - H, 2], [W - r, r - H, 3]]) for (let i = 0; i <= ns; i++) { const a = (a0 + (ns ? i / ns : 0)) * Math.PI / 2; o.push(ns ? [cx + r * Math.cos(a), cy + r * Math.sin(a)] : [Math.sign(cx || 1) * W, Math.sign(cy || 1) * H]); }
  return o;
}
// collects the faces of one closed solid and writes them as a binary STL
function mesher() {
  const tri = [], cap = (outer, holes, z, up) => {
    const f = [], h = [], P = []; for (const q of outer) { f.push(q[0], q[1]); P.push(q); }
    for (const g of holes) { h.push(P.length); for (const q of g) { f.push(q[0], q[1]); P.push(q); } }
    const t = earcut(f, h);
    let sum = 0; for (let i = 0; i < t.length; i += 3) { const a = P[t[i]], b = P[t[i + 1]], d = P[t[i + 2]]; sum += (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]); }
    for (let i = 0; i < t.length; i += 3) {
      const a = P[t[i]], b = P[t[i + 1]], d = P[t[i + 2]];
      if ((sum > 0) === up) tri.push(a[0], a[1], z, b[0], b[1], z, d[0], d[1], z); else tri.push(a[0], a[1], z, d[0], d[1], z, b[0], b[1], z);
    }
  }, wall = (v, a, b) => { for (let i = 0; i < v.length; i++) { const p = v[i], q = v[(i + 1) % v.length]; tri.push(p[0], p[1], a, q[0], q[1], a, q[0], q[1], b, p[0], p[1], a, q[0], q[1], b, p[0], p[1], b); } };
  // the flat ground of one step: everything in `own` that nothing in `above` stands on
  const ground = (own, above, z) => {
    const L = own.map(l => ({ v: l.v, on: l.solid, area: l.area, box: l.box, kids: [] })).concat(above.map(l => ({ v: l.v, on: !l.solid, area: l.area, box: l.box, kids: [] }))).sort((a, b) => b.area - a.area);
    for (let i = 0; i < L.length; i++) {
      const a = L[i], p = a.v[0]; if (a.on) continue;
      for (let j = i - 1; j >= 0; j--) { const b = L[j]; if (!b.on || p[0] < b.box[0] || p[0] > b.box[1] || p[1] < b.box[2] || p[1] > b.box[3]) continue; if (insideLoop(p, b.v)) { b.kids.push(a.v); break; } }
    }
    for (const l of L) if (l.on) cap(l.v, l.kids, z, true);
  };
  const write = head => {
    const nT = tri.length / 9, buf = new ArrayBuffer(84 + 50 * nT), dv = new DataView(buf);
    for (let i = 0; i < Math.min(79, head.length); i++) dv.setUint8(i, head.charCodeAt(i));
    dv.setUint32(80, nT, true);
    for (let i = 0, b = 84; i < nT; i++, b += 50) {
      const j = i * 9, ux = tri[j + 3] - tri[j], uy = tri[j + 4] - tri[j + 1], uz = tri[j + 5] - tri[j + 2], vx = tri[j + 6] - tri[j], vy = tri[j + 7] - tri[j + 1], vz = tri[j + 8] - tri[j + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
      dv.setFloat32(b, nx / l, true); dv.setFloat32(b + 4, ny / l, true); dv.setFloat32(b + 8, nz / l, true);
      for (let q = 0; q < 9; q++) dv.setFloat32(b + 12 + 4 * q, tri[j + q], true);
    }
    return { buf, tris: nT };
  };
  return { cap, wall, ground, write };
}
/* One closed solid: a base plate with a flat step for each height. levels[0] is the tallest, and each level must lie strictly
   inside the next (see stepOut). o: {n, S, plate, base, heights, corner, mirror}, in mm, art up */
function toSTL(levels, o) {
  const k = o.S / o.n, c = o.S / 2, sx = o.mirror ? -1 : 1, K = levels.length, tol = K > 1 ? 0.14 : 0.22, noise = shaker();
  const make = (l, tol) => {
    const q = tol ? thin(l.p, tol) : l.p, m = q.length / 2, v = new Array(m);
    for (let i = 0; i < m; i++) v[i] = [sx * (q[2 * i] * k - c), c - q[2 * i + 1] * k];
    return Object.assign(shapeOf(straight(v).map(p => [p[0] + noise(), p[1] + noise()]), l.area > 0), { from: l, raw: !tol });
  }, sets = levels.map(loops => loops.map(l => make(l, tol)).filter(l => l.v.length >= 3 && l.area > 1e-4));
  // trimming points can make two close edges cross; those edges go back to every point they had
  for (let pass = 0, again = true; again && pass < 6; pass++) {
    again = false;
    for (let i = 0; i < K; i++) for (const l of clashes(i ? sets[i].concat(sets[i - 1]) : sets[0])) if (!l.raw) { const j = i && sets[i].indexOf(l) < 0 ? i - 1 : i; sets[j][sets[j].indexOf(l)] = make(l.from, 0); again = true; }
  }
  const M = mesher(), rim = roundRect(o.plate, o.plate, o.corner, 8);
  M.cap(rim, [], 0, false); M.wall(rim, 0, o.base); M.ground([shapeOf(rim.slice(), true)], sets[K - 1], o.base);
  for (let i = K - 1; i >= 0; i--) {
    const z = o.base + o.heights[i], under = i + 1 < K ? o.base + o.heights[i + 1] : o.base;
    for (const l of sets[i]) M.wall(l.v, under, z);
    M.ground(sets[i], i ? sets[i - 1] : [], z);
  }
  return M.write('Heirloom Press stamp plate, units mm');
}

// ---------------------------------------------------------------- the heights test: a small stamp that presses six heights at once
const TEST = { pw: 5.6, ph: 6, gap: 1, num: 2.8, line: 0.56, edge: 1.4 };
// technical lettering, one stroke per line: points on a grid 2 wide and 3.2 tall
const DIGITS = (() => {
  const arc = (x, y, rx, ry, a, b) => { const o = [], n = Math.max(2, Math.ceil(Math.abs(b - a) / 9)); for (let i = 0; i <= n; i++) { const t = (a + (b - a) * i / n) * Math.PI / 180; o.push([x + rx * Math.cos(t), y + ry * Math.sin(t)]); } return o; };
  return {
    0: [2, [arc(1, 1, 1, 1, 180, 360).concat(arc(1, 2.2, 1, 1, 0, 180), [[0, 1]])]], 1: [0.75, [[[0, 0.75], [0.75, 0], [0.75, 3.2]]]],
    2: [1.9, [arc(0.95, 0.95, 0.95, 0.95, 190, 395).concat([[0, 3.2], [1.9, 3.2]])]], 3: [1.9, [arc(0.95, 0.85, 0.9, 0.85, 200, 450), arc(0.95, 2.4, 0.95, 0.8, -90, 160).map((p, i) => i ? p : [0.95, 1.7])]],
    4: [2, [[[1.45, 3.2], [1.45, 0], [0, 2.3], [2, 2.3]]]], 5: [1.9, [[[1.75, 0], [0.2, 0], [0.1, 1.45]].concat(arc(0.92, 2.2, 0.98, 1, -125, 150))]],
    6: [1.9, [[[1.35, 0], [0.12, 1.75]], arc(0.95, 2.25, 0.95, 0.95, 0, 360)]], 7: [1.8, [[[0, 0], [1.8, 0], [0.6, 3.2]]]],
    8: [1.9, [arc(0.95, 0.78, 0.8, 0.78, 0, 360), arc(0.95, 2.36, 0.95, 0.84, 0, 360)]], 9: [1.9, [arc(0.95, 0.95, 0.95, 0.95, 0, 360), [[1.78, 1.45], [0.55, 3.2]]]], '.': [0.01, [[[0, 3.2], [0.01, 3.2]]]]
  };
})();
/* where everything goes, in mm as it reads in the leather, y down, 0, 0 in the middle. Two rows in opposite order: the load is balanced,
   so the stamp presses level, and every height shows twice */
function testPlan(hs) {
  const { pw, ph, gap, num, edge } = TEST, n = hs.length, w = n * pw + (n - 1) * gap + 2 * edge, h = 2 * (edge + num + 0.95 + ph) + 1.1, parts = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) {
    const z = hs[r ? n - 1 - i : i], x = -w / 2 + edge + pw / 2 + i * (pw + gap), s = r ? 1 : -1;
    parts.push({ z, x, y: s * (0.55 + ph / 2), w: pw, h: ph, label: z.toFixed(1), lx: x, ly: s * (0.55 + ph + 0.95 + num / 2) });
  }
  return { w, h, parts };
}
// distance field of a number, in mm from its middle: positive inside the strokes
function numberField(text, scale, line) {
  const g = [...text].map(c => DIGITS[c]), sp = 1.25, W = g.reduce((a, d) => a + d[0], 0) + sp * (g.length - 1), seg = []; let x = -W / 2;
  for (const [w, paths] of g) { for (const p of paths) for (let i = 0; i + 1 < p.length; i++) seg.push((p[i][0] + x) * scale, (p[i][1] - 1.6) * scale, (p[i + 1][0] + x) * scale, (p[i + 1][1] - 1.6) * scale); x += w + sp; }
  return (px, py) => {
    let b = 1e9;
    for (let i = 0; i < seg.length; i += 4) { const ax = seg[i], ay = seg[i + 1], dx = seg[i + 2] - ax, dy = seg[i + 3] - ay, l = dx * dx + dy * dy || 1; let t = ((px - ax) * dx + (py - ay) * dy) / l; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - ax - t * dx, ey = py - ay - t * dy, d = ex * ex + ey * ey; if (d < b) b = d; }
    return line / 2 - Math.sqrt(b);
  };
}
// the test as one closed solid, mirrored so it reads right in the leather. o: {base}
function testSTL(hs, o) {
  const plan = testPlan(hs), noise = shaker(), top = hs[0], jig = v => v.map(p => [-(p[0]) + noise(), p[1] + noise()]), items = [];
  for (const p of plan.parts) {
    items.push({ z: p.z, loops: [shapeOf(jig(roundRect(p.w, p.h, 0.7, 5).map(q => [q[0] + p.x, q[1] - p.y])), true)] });
    const n = 180, k = 6.4 / n, f = new Float32Array(n * n), at = numberField(p.label, (TEST.num - TEST.line) / 3.2, TEST.line);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f[y * n + x] = Math.max(0, Math.min(1, 0.5 + at((x + 0.5) * k - 3.2, (y + 0.5) * k - 3.2) / (6 * k)));
    items.push({ z: top, loops: contours(f, n, 4).map(l => { const q = thin(l.p, 0.3), v = []; for (let i = 0; i < q.length; i += 2) v.push([q[i] * k - 3.2 + p.lx, 3.2 - q[i + 1] * k - p.ly]); return shapeOf(jig(straight(v)), l.area > 0); }) });
  }
  const M = mesher(), rim = roundRect(plan.w, plan.h, 1.5, 8), all = [].concat(...items.map(i => i.loops));
  M.cap(rim, [], 0, false); M.wall(rim, 0, o.base); M.ground([shapeOf(rim.slice(), true)], all, o.base);
  for (const i of items) { for (const l of i.loops) M.wall(l.v, o.base, o.base + i.z); M.ground(i.loops, [], o.base + i.z); }
  return M.write('Heirloom Press heights test, units mm');
}
if (typeof module !== 'undefined') module.exports = { contours, thin, fitLoop, toSVG, toSTL, testSTL, testPlan, numberField };
