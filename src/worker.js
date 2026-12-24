// ---------------------------------------------------------------- worker: keeps the slow steps cached and answers the page
let photo = null, solo = null;                                    // measurements of the whole photo, and of the person alone. solo.twin is the photo on the same crop as solo
const slot = { live: {}, full: {} };                              // quick pass and full pass keep their own stages
// tone from 0 (black) to 1 (white). Where the background was removed the ground is brighter than white, so light skin still gets an outline against it
const GROUND = 1.7;
function toneOf(px, n, lv) {
  const t = new Float32Array(n * n), k = lv ? 1 / lv.k : 1, lo = lv ? lv.lo : 0;
  for (let i = 0, j = 0; i < n * n; i++, j += 4) { let v = ((px[j] * 0.27 + px[j + 1] * 0.58 + px[j + 2] * 0.15) / 255 - lo) * k; v = v < 0 ? 0 : v > 1 ? 1 : v; const a = px[j + 3]; t[i] = a === 255 ? v : (v * a + GROUND * (255 - a)) / 255; }
  return t;
}
const solidOf = (px, n) => { const a = new Float32Array(n * n); for (let i = 0; i < n * n; i++) a[i] = px[4 * i + 3] / 255; return a; };
// levels and a small copy of the photo to measure tones on
function measure(px, n) {
  const h = new Uint32Array(256); let N = 0; for (let i = 0; i < n * n * 4; i += 4) if (px[i + 3] > 127) { h[Math.round(px[i] * 0.27 + px[i + 1] * 0.58 + px[i + 2] * 0.15)]++; N++; }
  let a = 0, lo = 0, hi = 255; for (let i = 0; i < 256; i++) { a += h[i]; if (a > N * 0.008) { lo = i; break; } } a = 0; for (let i = 255; i >= 0; i--) { a += h[i]; if (a > N * 0.008) { hi = i; break; } }
  lo = Math.min(lo, hi - 41);                                       // a nearly blank page stays white
  let ends = 0; const s = hi - lo, on = new Uint8Array(n * n); for (let i = 0; i < n * n; i++) on[i] = px[4 * i + 3] > 127 ? 1 : 0; for (let i = 0; i < 256; i++) { const q = (i - lo) / s; if (q < 0.16 || q > 0.84) ends += h[i]; }
  return { px, n, lv: { lo: lo / 255, k: Math.max(0.16, s / 255) }, art: ends / N > 0.86, on, ref: null };
}
function traceStage(t, n, u, sm) { const L = blur(t, n, n, u * (0.02 + 0.045 * sm)), z = new Float32Array(n * n); return { n, u, L, M: L, d: z, edge: z }; }
const source = cut => cut && solo || photo;
// tone maps of the small copy, kept until the art size or smoothing changes. on marks the person when the background was removed
function measured(p, P) {
  const k = P.smooth + '|' + P.S; if (p.ref && p.ref.k === k) return p.ref;
  p.ref = analyse(toneOf(p.px, p.n, p.lv), p.n, p.n / P.S, P.smooth, false, 0, false, p === solo ? solidOf(p.px, p.n) : null); p.ref.k = k; p.ref.on = p === solo ? p.on : null; return p.ref;
}
const reference = P => measured(source(P.cut), P);
// the part of an area that is darker than a limit, and the limit that has a given part below it
function below(ref, contrast, T, on) { const c = contrast / 100 * 2.2; let q = 0, w = 0; for (let i = 0; i < on.length; i++) if (on[i]) { w++; if (toneAt(ref, i, c) < T) q++; } return q / Math.max(1, w); }
function limit(ref, contrast, part, on) { let a = -1, b = 2; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (below(ref, contrast, m, on) < part) a = m; else b = m; } return (a + b) / 2; }
/* When the background goes or comes back, the person keeps the same amount of each tone: this finds the settings that give it on
   the other picture. Automatic tones are chosen again when nearly all or nearly none of the person was inked */
function carried(P) {
  if (P.trace || !solo) return { cover: P.carry[0], light: P.carry[1] };
  const c = P.contrast, on = solo.on, all = measured(photo, P), twin = measured(solo.twin, P), one = measured(solo, P), A = P.cut ? all : one, B = P.cut ? one : all, a = P.cut ? twin : one, b = P.cut ? one : twin, r = v => Math.round(v * 10) / 10;
  const lo = level(A, c, P.carry[0]), hi = lo + (brightest(A, c) - lo) * P.carry[1] / 100, part = below(a, c, lo, on); if (!P.carry[2] && (!P.cut || part < 0.08 || part > 0.92)) return autoTones(B, P);
  const cover = r(Math.max(5, Math.min(85, share(B, c, limit(b, c, part, on))))), l2 = level(B, c, cover); if (!(P.levels > 1)) return { cover, light: P.carry[1] };
  return { cover, light: r(Math.max(0, Math.min(100, (limit(b, c, below(a, c, hi, on), on) - l2) / Math.max(0.05, brightest(B, c) - l2) * 100))) };
}
function ink(m) {
  const P = m.P, u = m.n / P.S;
  if (P.cover == null || P.light == null) { const q = P.carry ? carried(P) : autoTones(P.trace ? null : reference(P), P); if (P.cover == null) P.cover = q.cover; if (P.light == null) P.light = q.light; }
  const c = slot[m.tier], kt = m.crop + '|' + m.n;
  if (c.kt !== kt) { c.tone = toneOf(m.px, m.n, source(P.cut).lv); c.solid = P.cut ? solidOf(m.px, m.n) : null; c.kt = kt; c.ka = c.kb = null; }
  const ka = [P.S, P.smooth, P.trace, P.hatch > 0 && !P.trace, P.spacing].join('|');
  if (c.ka !== ka) { c.A = P.trace ? traceStage(c.tone, m.n, u, P.smooth) : analyse(c.tone, m.n, u, P.smooth, P.hatch > 0, P.spacing, m.tier === 'live', c.solid); c.ka = ka; c.kb = null; }
  const kb = JSON.stringify([P, m.ops]);
  if (c.kb !== kb) { c.B = press(c.A, P, breaks(P.trace ? null : reference(P), P), m.ops); c.kb = kb; }
  return c.B;
}
// the page only sends pixels when this crop is not here yet
function hasCrop(m) { return slot[m.tier].kt === m.crop + '|' + m.n; }
function picture(r, m) { const o = Object.assign({ n: m.n, S: m.P.S }, m.pic); return (o.kind === 'leather' ? leather : o.kind === 'stamp' ? plateView : flat)(r.fields, o); }
if (typeof self !== 'undefined' && typeof postMessage === 'function') self.onmessage = e => {
  const m = e.data, t0 = performance.now();
  try {
    if (m.cmd === 'load') { photo = measure(m.px, m.n); solo = null; slot.live = {}; slot.full = {}; self.postMessage({ cmd: 'load', id: m.id, art: photo.art }); return; }
    if (m.cmd === 'solo') { solo = measure(m.px, m.n); solo.twin = m.twin ? Object.assign(measure(m.twin, m.n), { lv: photo.lv }) : photo; return; }
    if (m.cmd === 'person') { const a = cutout(m.px, m.w, m.h); self.postMessage({ cmd: 'person', id: m.id, mask: a, w: m.w, h: m.h }, a ? [a.buffer] : []); return; }
    if (m.cmd === 'test') { const t = testSTL(m.heights, m.out); self.postMessage({ cmd: 'file', id: m.id, buf: t.buf, tris: t.tris }, [t.buf]); return; }
    if (m.cmd === 'testpic') { const t = testPicture(m.heights, m.pic); self.postMessage(Object.assign({ cmd: 'testpic', id: m.id }, t), [t.px.buffer]); return; }
    if (m.cmd === 'blank') { const px = leather([new Float32Array(16)], Object.assign({ n: 4, S: m.pic.plate * 0.9 }, m.pic, { depth: [1], tones: [1] })); self.postMessage({ cmd: 'blank', key: m.key, N: m.pic.N, px }, [px.buffer]); return; }
    if (!m.px && !hasCrop(m)) { self.postMessage({ cmd: 'need', id: m.id }); return; }
    const r = ink(m);
    if (m.cmd === 'warm') return;
    if (m.cmd === 'draw') { const px = picture(r, m); self.postMessage({ cmd: 'draw', id: m.id, N: m.pic.N, px, area: r.area, cover: m.P.cover, light: m.P.light, ms: performance.now() - t0 }, [px.buffer]); return; }
    if (m.cmd === 'png') { const px = picture(r, m); self.postMessage({ cmd: 'file', id: m.id, N: m.pic.N, px }, [px.buffer]); return; }
    const u = m.n / m.P.S, trace = (fields, n, pad) => fields.map(f => { const L = contours(f, n, Math.max(4, 0.06 * u * u)); if (pad) for (const l of L) for (let i = 0; i < l.p.length; i++) l.p[i] -= pad; return L; }), o = Object.assign({ n: m.n, S: m.P.S }, m.out);
    const s = m.cmd === 'stl' ? stepOut(r, m.n) : { fields: r.fields, n: m.n, pad: 0 }, L = trace(s.fields, s.n, s.pad);
    if (!L[L.length - 1].length) throw new Error('empty');
    if (m.cmd === 'svg') self.postMessage({ cmd: 'file', id: m.id, text: toSVG(L, o).svg });
    else { const t = toSTL(L, o); self.postMessage({ cmd: 'file', id: m.id, buf: t.buf, tris: t.tris }, [t.buf]); }
  } catch (err) { self.postMessage({ cmd: 'fail', id: m.id, why: String(err && err.message || err) }); }
};
