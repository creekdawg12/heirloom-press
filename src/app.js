'use strict';
{
const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v, wait = ms => new Promise(r => setTimeout(r, ms));
// ------------------------------------------------ choices
const STYLES = {
  lino: { name: 'Classic linocut', contrast: 54, smooth: 2, line: 60, hatch: 40, specks: 4 },
  ink: { name: 'Ink portrait', contrast: 80, smooth: 1.5, line: 85, hatch: 30, specks: 3 },
  engrave: { name: 'Engraved', contrast: 36, smooth: 2, line: 55, hatch: 100, specks: 3 },
  bold: { name: 'Bold stencil', contrast: 32, smooth: 4.5, line: 8, hatch: 0, specks: 9 },
  fine: { name: 'Fine detail', contrast: 85, smooth: 1, line: 80, hatch: 0, specks: 3 },
  trace: { name: 'Trace artwork', contrast: 0, smooth: 1, line: 0, hatch: 0, specks: 2, trace: true }
};
const SLIDERS = {
  zoom: ['Zoom', 50, 400, 1, v => Math.round(v) + '%', 'main4'],
  cover: ['Black coverage', 5, 85, 1, v => Math.round(v), 'main4'],
  light: ['Light shading', 0, 100, 1, v => Math.round(v), 'main4'],
  contrast: ['Local contrast', 0, 100, 1, v => v, 'main4'],
  smooth: ['Smoothing', 0, 6, 0.5, v => v, 'main4'],
  line: ['Outlines', 0, 100, 1, v => v, 'more4'],
  hatch: ['Shading cuts', 0, 100, 1, v => v, 'more4'],
  specks: ['Clean up specks', 0, 12, 1, v => v, 'more4'],
  rot: ['Straighten', -20, 20, 0.5, v => (v > 0 ? '+' : '') + v + '°', 'more4']
};
const LEATHER = { natural: ['Natural', [214, 160, 104], [74, 41, 25]], saddle: ['Saddle tan', [170, 99, 51], [56, 27, 14]], chestnut: ['Chestnut', [118, 61, 37], [38, 18, 12]], black: ['Black', [64, 58, 54], [20, 18, 17]] };
const NUMS = { art: ['Art size, mm', 20, 254, 1], plate: ['Plate size, mm', 22, 256, 1], base: ['Base thickness, mm', 0.8, 25, 0.1], corner: ['Corner radius, mm', 0, 20, 0.5] };
const TONE_NAMES = [['Raised height'], ['Dark', 'Light'], ['Dark', 'Medium', 'Light'], ['Darkest', 'Dark', 'Medium', 'Light']];
const PAPER = [251, 249, 241], INK = [30, 28, 25], N = 1080, FULL = 1000;
// ------------------------------------------------ state
let S = { style: 'lino', levels: 1, zoom: 100, cx: 0.5, cy: 0.5, rot: 0, cover: null, light: null, clear: true, frame: 'square', ops: [], cut: false, mops: [] };   // ops are touch-ups to the ink, mops to the cutout
const pick = k => { const { contrast, smooth, line, hatch, specks } = STYLES[k]; return { contrast, smooth, line, hatch, specks }; };
Object.assign(S, pick('lino'));
let prefs = { view: 'leather', leather: 'natural', art: 92, plate: 100, base: 3, relief: 1.5, step: 0.4, corner: 1, nozzle: 0.4, mirror: true, name: '', kind: 'suit', hs: null, id: '', at: 0, seen: 0, sent: false };   // at: last change here. seen: the saved copy this one started from
let photo = null, photoId = 0, tool = 'move', brush = 5, C = null, H = [], owed = false;
let ask = 0, memo = {}, inkAt = 0, carry = null, lastAuto = null;      // ask counts requests for automatic tones, memo keeps the tones used at each number of heights
const auto = keep => { S.cover = S.light = null; carry = keep || null; ask++; };
// millimetres above the base, tallest first: the heights set by hand, or even steps down from the tallest that clear the base by at least 0.5
const goodHeights = (a, k) => Array.isArray(a) && a.length === k && a.every((v, i) => typeof v === 'number' && v >= 0.2 && v <= 6 && (!i || a[i - 1] - v > 0.049));
function heights() {
  const k = S.levels, own = k > 1 && prefs.hs && prefs.hs[k]; if (k > 1 && goodHeights(own, k)) return own.slice();
  const top = Math.max(prefs.relief, k > 1 ? Math.ceil((0.5 + prefs.step * (k - 1)) * 10 - 1e-6) / 10 : 0); return Array.from({ length: k }, (_, i) => +(top - i * prefs.step).toFixed(2));
}
// how dark each height comes out: as deep as it presses when the lowest one goes in a quarter of a millimetre
const tones = (hs = heights()) => { const low = hs[hs.length - 1] - 0.25; return hs.map(h => (h - low) / (hs[0] - low)); };
let vz = 1, vx = 0, vy = 0;                                            // magnifier for touch-up tools
const view = $('view'), cx2 = view.getContext('2d'), canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const pic = canvas(N, N), grab = canvas(8, 8), gx = grab.getContext('2d', { willReadFrequently: true });
const bare = canvas(540, 540); let bareKey = '', bareWant = '';
let shown = null;                                                      // crop that the current picture was made from

// ------------------------------------------------ geometry: photo units are pixels divided by the short side
const turn = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
const rad = () => S.rot * Math.PI / 180;
const toArt = (x, y) => { const p = turn(x - S.cx, y - S.cy, rad()); return [p[0] * S.zoom / 100 + 0.5, p[1] * S.zoom / 100 + 0.5]; };
const toPhoto = (a, b) => { const p = turn(a - 0.5, b - 0.5, -rad()); return [p[0] * 100 / S.zoom + S.cx, p[1] * 100 / S.zoom + S.cy]; };
const artBox = () => { const s = N * prefs.art / prefs.plate; return [(N - s) / 2, s]; };
const isCut = () => !!(S.cut && photo && photo.mask), cutIds = new WeakMap(); let cutCount = 0;
const cutId = () => { if (!cutIds.has(S.mops)) cutIds.set(S.mops, ++cutCount); return cutIds.get(S.mops); };
const cropKey = () => [photoId, S.zoom, S.cx.toFixed(5), S.cy.toFixed(5), S.rot, isCut() ? 'c' + cutId() : ''].join();
// halves a picture until it is small, into the same canvases each time
function halve(c, mips) { let p = c, i = 0; while (Math.min(p.width, p.height) > 520) { const q = mips[i] || (mips[i] = canvas(Math.round(p.width / 2), Math.round(p.height / 2))), z = q.getContext('2d'); z.clearRect(0, 0, q.width, q.height); z.imageSmoothingQuality = 'high'; z.drawImage(p, 0, 0, q.width, q.height); p = q; i++; } return mips; }
// the photo with everything but the person see-through, after the hand fixes in `fixes`
function cutLayer(fixes, id) {
  const L = photo.layer || (photo.layer = { id: 0, m: canvas(1, 1), c: canvas(photo.w, photo.h), mips: [] }); if (L.id === id) return L;
  const k = Math.min(1, 1000 / Math.max(photo.w, photo.h)), m = L.m, x = m.getContext('2d'), u = photo.min * k; m.width = Math.max(1, Math.round(photo.w * k)); m.height = Math.max(1, Math.round(photo.h * k));
  x.imageSmoothingQuality = 'high'; x.drawImage(photo.mask, 0, 0, m.width, m.height); x.lineCap = x.lineJoin = 'round';
  for (const o of fixes) { x.globalCompositeOperation = o.t === 'keep' ? 'source-over' : 'destination-out'; x.lineWidth = 2 * o.r * u; x.beginPath(); for (let i = 0; i < o.p.length; i += 2) if (i) x.lineTo(o.p[i] * u, o.p[i + 1] * u); else x.moveTo(o.p[0] * u, o.p[1] * u); if (o.p.length === 2) x.lineTo(o.p[0] * u + 0.01, o.p[1] * u); x.stroke(); }
  const y = L.c.getContext('2d'); y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, photo.w, photo.h); y.drawImage(photo.c, 0, 0); y.globalCompositeOperation = 'destination-in'; y.imageSmoothingQuality = 'high'; y.drawImage(m, 0, 0, photo.w, photo.h);
  halve(L.c, L.mips); L.id = id; return L;
}
function drawCrop(ctx, x, y, s, bleed, from) {
  const all = from || photo, k = s * S.zoom / 100, need = k / photo.min * vz; let src = all.c;
  for (const m of all.mips) if (m.width / photo.c.width >= need * 0.9) src = m;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, s, s); ctx.clip(); if (!from) { ctx.fillStyle = '#fff'; ctx.fillRect(x, y, s, s); }
  ctx.translate(x + s / 2, y + s / 2); ctx.rotate(rad()); ctx.scale(k, k); ctx.translate(-S.cx, -S.cy);
  const w = photo.w / photo.min, h = photo.h / photo.min, sw = src.width, sh = src.height, far = 9;
  ctx.imageSmoothingQuality = 'high';
  if (bleed) {                                                         // carry the border colours outward so the photo edge is not read as a line
    const sx = [[0, 1, -far, far], [0, sw, 0, w], [sw - 1, 1, w, far]], sy = [[0, 1, -far, far], [0, sh, 0, h], [sh - 1, 1, h, far]], e = 2 / k;
    sx.forEach((a, i) => sy.forEach((b, j) => { if (i !== 1 || j !== 1) ctx.drawImage(src, a[0], b[0], a[1], b[1], a[2] - (i === 2 ? e : 0), b[2] - (j === 2 ? e : 0), a[3] + (i === 1 ? 0 : e), b[3] + (j === 1 ? 0 : e)); }));
  }
  ctx.drawImage(src, 0, 0, w, h); ctx.restore();
}
function pixels(n, from) { if (grab.width !== n) grab.width = grab.height = n; const z = vz; vz = 1; gx.clearRect(0, 0, n, n); drawCrop(gx, 0, 0, n, true, from || (isCut() ? cutLayer(S.mops, cutId()) : null)); vz = z; return gx.getImageData(0, 0, n, n).data; }
function photoRect() {                                                 // null when the photo covers the whole frame
  const w = photo.w / photo.min, h = photo.h / photo.min, e = 0.002;
  if ([[0, 0], [1, 0], [0, 1], [1, 1]].every(c => { const p = toPhoto(c[0], c[1]); return p[0] > -e && p[1] > -e && p[0] < w + e && p[1] < h + e; })) return null;
  return { cx: S.cx, cy: S.cy, k: S.zoom / 100, c: Math.cos(rad()), s: Math.sin(rad()), w, h };
}

// ------------------------------------------------ talking to the worker
let worker; const code = $('worker').textContent;
try { worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))); } catch (_) { worker = onPage(); }
function onPage() {                                                    // same tools on the page itself, for browsers that refuse a worker here
  const box = window.heirloomTools = { postMessage: m => setTimeout(() => worker.onmessage({ data: m }), 0) }, s = document.createElement('script');
  s.textContent = '(self=>{const postMessage=self.postMessage;' + code + '\n})(window.heirloomTools)'; document.head.append(s);
  return { postMessage: m => setTimeout(() => box.onmessage({ data: m }), 0) };
}
let seq = 0, fullCrop = '', flying = null, wantLive = false, wantFull = false, fullTimer = 0, liveN = 420, spinner = 0;
const sent = { live: '', full: '' }, files = new Map();
function params() {
  const st = STYLES[S.style], fine = prefs.nozzle < 0.3, eng = S.style === 'engrave';
  return { S: prefs.art, trace: !!st.trace, contrast: S.contrast, smooth: S.smooth, line: S.line, hatch: S.hatch, specks: S.specks, levels: S.levels, cover: S.cover, light: S.light, carry: S.cover == null ? carry : null, cut: isCut(), clear: S.clear, thin: fine ? 0.24 : 0.42, spacing: (fine ? 0.8 : 1.25) * (eng ? 0.88 : 1), frame: S.frame, rect: photoRect() };
}
function look(kind, n, whole) {
  const hs = heights(), o = { kind, N: n, plate: prefs.plate, tones: tones(hs), depth: hs.map(h => h / hs[0]) };
  if (kind === 'leather') return Object.assign(o, { base: LEATHER[prefs.leather][1], dark: LEATHER[prefs.leather][2] });
  if (kind === 'stamp') return Object.assign(o, { relief: hs[0], mirror: prefs.mirror, low: [146, 149, 143], high: [224, 222, 213], tint: hs.map((_, i) => 1 - i * 0.24) });
  return Object.assign(o, whole ? { plate: prefs.art, base: [255, 255, 255], dark: [0, 0, 0] } : { base: PAPER, dark: INK });
}
function job(cmd, tier, extra, force) {
  const crop = cropKey(), n = tier === 'full' ? FULL : crop === fullCrop ? liveN : 300, k = crop + '|' + n, z = S.zoom / 100 * n;
  const ops = S.ops.map(o => { const p = []; for (let i = 0; i < o.p.length; i += 2) { const a = toArt(o.p[i], o.p[i + 1]); p.push(a[0] * n - 0.5, a[1] * n - 0.5); } return { t: o.t, r: Math.max(0.8, o.r * z), p, tap: o.tap, h: o.h }; });
  const m = Object.assign({ cmd, id: ++seq, tier, n, crop, P: params(), ops, px: null }, extra), move = [];
  if (force || sent[tier] !== k) { m.px = pixels(n); move.push(m.px.buffer); sent[tier] = k; }
  worker.postMessage(m, move); return m;
}
const crop = () => ({ zoom: S.zoom, cx: S.cx, cy: S.cy, rot: S.rot });
function pump() {
  if (flying || !photo || !(wantLive || wantFull)) return;
  const tier = wantLive ? 'live' : 'full'; if (wantLive) wantLive = false; else wantFull = false;
  const kind = prefs.view === 'photo' ? 'ink' : prefs.view, at = crop(), m = job('draw', tier, { pic: look(kind, tier === 'live' ? 540 : vz > 1.5 ? 1600 : N) });
  flying = { id: m.id, tier, at, view: prefs.view, crop: m.crop, n: m.n, ask };
  if (tier === 'full') { clearTimeout(spinner); spinner = setTimeout(() => $('busy').classList.add('on'), 260); }
}
function live() { wantLive = true; clearTimeout(fullTimer); fullTimer = setTimeout(full, 260); pump(); }
function full() { clearTimeout(fullTimer); wantLive = false; wantFull = true; pump(); }
let heard = false;
const hear = e => {
  const m = e.data; heard = true;
  if (m.cmd === 'blank') { bare.getContext('2d').putImageData(new ImageData(m.px, m.N, m.N), 0, 0); bareKey = m.key; return; }
  if (m.cmd === 'load') { if (m.id === photoId) ready(m.art); return; }
  if (m.cmd === 'testpic') { if (m.id === testId) showTest(m); return; }
  if (m.cmd === 'person' || m.cmd === 'fail' && finding && m.id === photoId) { if (m.why) console.warn(m.why); const f = finding; if (m.id === photoId) { finding = null; if (f) f(m); } return; }
  if (files.has(m.id)) { const f = files.get(m.id); files.delete(m.id); if (m.cmd === 'need') { const j = job(f.cmd, 'full', f.extra, true); files.set(j.id, f); } else if (m.cmd === 'fail') f.no(new Error(m.why)); else f.yes(m); return; }
  if (!flying || m.id !== flying.id) return;
  const f = flying; flying = null; clearTimeout(spinner); $('busy').classList.remove('on');
  if (m.cmd === 'need') { sent[f.tier] = ''; if (f.tier === 'live') wantLive = true; else wantFull = true; pump(); return; }
  if (m.cmd === 'draw') {
    if (pic.width !== m.N) pic.width = pic.height = m.N;
    pic.getContext('2d').putImageData(new ImageData(m.px, m.N, m.N), 0, 0); shown = Object.assign(f.at, { view: f.view });
    if (f.ask === ask && (S.cover == null || S.light == null)) { if (S.cover == null) S.cover = m.cover; if (S.light == null) S.light = m.light; if (!carry || !carry[2]) lastAuto = [S.cover, S.light]; carry = null; sync(); if (owed) { owed = false; commit(); } else { C = snap(); if (prefs.kind === 'own' && !prefs.sent) later(300); } }
    if (f.tier === 'full') {
      const a = m.area, all = a[a.length - 1]; fullCrop = f.crop; areas = a; pressure();
      $('area').textContent = `${(all / 645.16).toFixed(1)} sq in (${Math.round(all / 100)} cm²)` + (a.length > 1 ? `, with ${(a[0] / 645.16).toFixed(1)} sq in at full height` : '');
    }
    else if (!wantLive && f.n !== 300) { if (m.ms > 120) liveN = Math.max(300, Math.round(liveN * 0.86)); else if (m.ms < 40) liveN = Math.min(600, Math.round(liveN * 1.15)); }
    paint();
    const bk = prefs.leather + prefs.plate; if (f.tier === 'full' && prefs.view === 'leather' && bareWant !== bk) { bareWant = bk; worker.postMessage({ cmd: 'blank', key: bk, pic: look('leather', 540) }); }
  }
  if (m.cmd === 'draw' && f.tier === 'full' && !wantLive && !wantFull && prefs.view !== 'photo' && sent.live !== cropKey() + '|' + liveN && f.crop === cropKey()) job('warm', 'live');   // get the quick pass ready for the next slider
  if (m.cmd === 'fail') console.warn(m.why), toast('That step did not work. Undo it and try again.');
  pump();
};
worker.onmessage = hear;
worker.onerror = e => {
  if (e.preventDefault) e.preventDefault();
  if (heard) { toast('That step did not work. Undo it and try again.'); flying = null; if (finding) { finding(null); finding = null; } return; }
  heard = true; worker = onPage(); worker.onmessage = hear; sent.live = sent.full = ''; flying = null;
  if (photo) { const px = pixels(256); worker.postMessage({ cmd: 'load', id: photoId, px, n: 256 }); }
};

// ------------------------------------------------ drawing the preview
let stroke = null, ring = 0;
const css = a => `rgb(${a.map(Math.round).join()})`, ground = () => prefs.view === 'leather' ? LEATHER[prefs.leather][1] : PAPER, dark = () => prefs.view === 'leather' ? LEATHER[prefs.leather][2] : INK, shade = t => ground().map((v, i) => v + (dark()[i] - v) * t);
function paint() { draw(); mirrorMini(); }
function draw() {
  const c = cx2, [m, s] = artBox(); c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingQuality = 'high';
  if (!photo) return;
  if (prefs.view === 'photo' || !shown || shown.view === 'photo' && prefs.view !== 'ink' || shown.view !== prefs.view && prefs.view !== 'photo' && shown.view !== 'photo') {
    if (prefs.view === 'photo' || !shown) {
      c.fillStyle = css(PAPER); c.fillRect(0, 0, N, N); if (prefs.view === 'photo') c.setTransform(vz, 0, 0, vz, vx, vy);
      if (isCut()) { c.globalAlpha = 0.2; drawCrop(c, m, m, s); c.globalAlpha = 1; drawCrop(c, m, m, s, false, cutLayer(S.mops, cutId())); } else drawCrop(c, m, m, s);
      if (prefs.view === 'photo') overlay(c, m, s);
    }
    return;
  }
  c.setTransform(vz, 0, 0, vz, vx, vy); c.drawImage(pic, 0, 0, N, N);
  if (shown.zoom !== S.zoom || shown.cx !== S.cx || shown.cy !== S.cy) {                          // slide the last picture until the new one lands
    const q = S.zoom / shown.zoom, d = turn(shown.cx - S.cx, shown.cy - S.cy, rad()), k = pic.width / N, flip = prefs.view === 'stamp' && prefs.mirror ? -1 : 1, x = m + s * (0.5 - q / 2 + flip * d[0] * S.zoom / 100), y = m + s * (0.5 - q / 2 + d[1] * S.zoom / 100);
    c.save(); c.beginPath(); c.rect(m, m, s, s); c.clip(); c.fillStyle = prefs.view === 'stamp' ? 'rgb(146,149,143)' : css(ground()); c.fillRect(m, m, s, s); if (prefs.view === 'leather' && bareKey === prefs.leather + prefs.plate) c.drawImage(bare, 0, 0, N, N); c.drawImage(pic, m * k, m * k, s * k, s * k, x, y, s * q, s * q); c.restore();
  }
  overlay(c, m, s);
}
function overlay(c, m, s) {                                            // the stroke under the finger, and the brush size while it is being set
  if (stroke && stroke.p.length) {
    const cutting = prefs.view === 'photo'; c.save(); c.beginPath(); c.rect(m, m, s, s); c.clip(); c.lineCap = c.lineJoin = 'round'; c.lineWidth = stroke.w; c.strokeStyle = cutting ? tool === 'erase' ? '#c8492c' : '#2f8f5b' : css(tool === 'erase' ? ground() : shade(tones()[inkAt])); c.globalAlpha = cutting ? 0.5 : 0.92; c.beginPath();
    stroke.p.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); if (stroke.p.length === 1) c.lineTo(stroke.p[0][0] + 0.01, stroke.p[0][1]); c.stroke(); c.restore();
  }
  if (ring) { c.setTransform(1, 0, 0, 1, 0, 0); c.lineWidth = 3; c.strokeStyle = '#fff'; c.beginPath(); c.arc(N / 2, N / 2, brush / 200 * s, 0, 7); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = '#000'; c.stroke(); }
}
// a small copy of the picture stays in sight while the settings are scrolled into view on a phone
const mini = $('mini'), mx = mini.getContext('2d'), mirrorMini = () => { if (mini.classList.contains('on')) { mx.imageSmoothingQuality = 'high'; mx.drawImage(view, 0, 0, 480, 480); } };
if (window.IntersectionObserver) {                                      // shown while the picture is out of sight and the settings are not
  let gone = false, near = false; const flip = () => { mini.classList.toggle('on', gone && near); mirrorMini(); };
  new IntersectionObserver(es => { const e = es[es.length - 1]; gone = e.intersectionRatio < 0.42 && e.boundingClientRect.top < 0; flip(); }, { threshold: [0, 0.2, 0.42, 0.6] }).observe($('stage'));
  new IntersectionObserver(es => { near = es[es.length - 1].isIntersecting; flip(); }, { rootMargin: '-200px 0px 0px 0px' }).observe(document.querySelector('.card'));
}
mini.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
let raf = 0; const repaint = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };

// ------------------------------------------------ history
const snap = () => Object.assign({}, S), same = (a, b) => a && Object.keys(b).every(k => a[k] === b[k]);
function commit() { if (S.cover == null || S.light == null) { owed = true; return; } if (!same(C, S)) { if (C) { H.push(C); if (H.length > 80) H.shift(); changed(); } C = snap(); } $('undo').disabled = !H.length; keep(); }
function undo() { if (!H.length) return; ask++; owed = false; carry = null; S = Object.assign({}, H.pop()); C = snap(); $('undo').disabled = !H.length; if (prefs.view === 'photo' && !isCut()) setTool('move'); changed(); sync(); repaint(); full(); keep(); }

// ------------------------------------------------ controls
const setFill = el => el.style.setProperty('--p', (el.value - el.min) / (el.max - el.min) * 100 + '%');
for (const [k, [label, a, b, step, , box]] of Object.entries(SLIDERS)) {
  const d = document.createElement('div'); d.className = 'row'; d.id = 'row-' + k;
  d.innerHTML = `<label for="${k}">${label}<output id="${k}-o" for="${k}"></output></label><input type="range" id="${k}" min="${a}" max="${b}" step="${step}">`;
  $(box).append(d); const el = $(k);
  el.addEventListener('input', () => { S[k] = +el.value; if (k === 'zoom') hold(); show(k); repaint(); live(); });
  el.addEventListener('change', () => { commit(); full(); });
}
function show(k) { const el = $(k), v = S[k] == null ? 50 : S[k]; el.value = v; setFill(el); $(k + '-o').textContent = S[k] == null ? '' : SLIDERS[k][4](v); }
const hold = () => { if (!photo) return; S.cx = clamp(S.cx, 0, photo.w / photo.min); S.cy = clamp(S.cy, 0, photo.h / photo.min); };
$('style').innerHTML = Object.entries(STYLES).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('');
$('style').addEventListener('change', e => { setStyle(e.target.value); full(); });
function setStyle(k) { S.style = k; Object.assign(S, pick(k)); auto(); memo = {}; owed = true; sync(); }
// ---- background
let finding = null;
async function findPerson() {                                          // true once there is a cutout for this photo
  if (photo.mask) return true; const p = photo, k = Math.min(1, 640 / Math.max(p.w, p.h)), c = canvas(Math.max(8, Math.round(p.w * k)), Math.max(8, Math.round(p.h * k))), x = c.getContext('2d');
  let src = p.c; for (const m of p.mips) if (m.width >= c.width) src = m; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); const px = x.getImageData(0, 0, c.width, c.height).data;
  const wait4 = new Promise(y => finding = y); sync(); worker.postMessage({ cmd: 'person', id: photoId, px, w: c.width, h: c.height }, [px.buffer]);
  const m = await wait4; sync(); if (!m || !m.mask || p !== photo) return false;
  const d = new ImageData(m.w, m.h); for (let i = 0; i < m.mask.length; i++) d.data[4 * i + 3] = m.mask[i];
  const q = canvas(m.w, m.h); q.getContext('2d').putImageData(d, 0, 0); p.mask = q;
  // tones are measured on the crop a new photo starts with, or around the person when that crop misses most of them
  const go = start(), u = p.w / p.min / m.w, v = p.h / p.min / m.h; let n = 0, inside = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < m.mask.length; i++) if (m.mask[i] > 127) { const X = (i % m.w + 0.5) * u, Y = (Math.floor(i / m.w) + 0.5) * v; n++; if (Math.abs(X - go.cx) < 0.5 && Math.abs(Y - go.cy) < 0.5) inside++; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
  const away = inside < n * 0.7; if (away) Object.assign(go, { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: 100 / Math.max(0.1, x1 - x0, y1 - y0) }); p.found = away ? go : null;
  const was = crop(); Object.assign(S, go); const ref = pixels(256, cutLayer([], -1)), cut = S.cut; S.cut = false; const twin = away ? pixels(256) : null; S.cut = cut; Object.assign(S, was);
  worker.postMessage({ cmd: 'solo', px: ref, n: 256, twin }, twin ? [ref.buffer, twin.buffer] : [ref.buffer]); return true;
}
function flipCut(on) {
  const keep = S.cover != null && S.light != null ? [S.cover, S.light, !(lastAuto && lastAuto[0] === S.cover && lastAuto[1] === S.light)] : null; S.cut = on; memo = {}; auto(keep); owed = true; sync(); repaint(); full();
}
$('cut').addEventListener('click', async () => {
  if (!photo || finding) return; if (S.cut) { flipCut(false); if (prefs.view === 'photo') setTool('move'), sync(); return; }
  const p = photo, ok = await findPerson(); if (p !== photo) return;
  if (!ok) { toast('No person found in this photo. Use Erase on the background instead.'); return; }
  const a = start(); if (p.found && S.cx === a.cx && S.cy === a.cy && S.zoom === a.zoom && !S.rot) Object.assign(S, { cx: p.found.cx, cy: p.found.cy, zoom: Math.round(clamp(p.found.zoom * 0.96, 50, 400)) });   // someone off to one side comes into view
  flipCut(true); toast('Background removed. Tap Fix edges if something is missing.');
});
$('fix').addEventListener('click', () => { setView('photo'); setTool('paint'); sync(); $('stage').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
// ---- heights and the test stamp
function setHeights(hs) {
  if (hs.length === 1) prefs.relief = hs[0]; else prefs.hs = Object.assign({}, prefs.hs, { [hs.length]: hs });
  if (hs.length !== S.levels) setLevels(hs.length); else { sync(); keep(); full(); } changed();
}
$('hnums').innerHTML = [0, 1, 2, 3].map(i => `<label id="h${i}-l"><span></span><input type="number" inputmode="decimal" id="h${i}" min="0.2" max="6" step="0.1"></label>`).join('');
for (let i = 0; i < 4; i++) $('h' + i).addEventListener('change', e => {
  const v = parseFloat(e.target.value), hs = heights(); if (!Number.isFinite(v)) { sync(); return; }
  const r = q => Math.round(q * 20) / 20; hs[i] = r(clamp(v, 0.2, 6));    // neighbours move out of the way, so every height stays a step apart
  for (let j = i + 1; j < hs.length; j++) hs[j] = r(Math.min(hs[j], hs[j - 1] - 0.1));
  if (hs[hs.length - 1] < 0.2) hs[hs.length - 1] = 0.2; for (let j = hs.length - 2; j >= 0; j--) hs[j] = r(Math.max(hs[j], hs[j + 1] + 0.1));
  if (!i || hs.length === 1) prefs.relief = hs[0]; setHeights(hs); drawTest();
});
// six heights for the test, from the tallest down to about half a millimetre
const ladder = () => { const top = Math.max(1.5, Math.round(prefs.relief * 10) / 10), step = Math.max(0.1, Math.round((top - 0.5) * 2) / 10); return Array.from({ length: 6 }, (_, i) => +(top - i * step).toFixed(1)); };
let testId = 0, testKey = '', areas = null, spots = [];
function drawTest() {
  if (!$('hbox').open) return; const hs = ladder(), key = hs.join() + prefs.leather; if (key === testKey) return; testKey = key; testId = ++seq;
  worker.postMessage({ cmd: 'testpic', id: testId, heights: hs, pic: { N: 840, base: LEATHER[prefs.leather][1], dark: LEATHER[prefs.leather][2], tones: tones(hs), depth: hs.map(h => h / hs[0]) } });
}
function showTest(m) {
  const c = $('testpic'); c.width = m.W; c.height = m.H; c.getContext('2d').putImageData(new ImageData(m.px, m.W, m.H), 0, 0); $('test').style.aspectRatio = m.W + '/' + m.H;
  for (const b of spots) b.remove(); const pc = v => (v * 100).toFixed(2) + '%';
  spots = m.spots.map((q, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.z = q.z; Object.assign(b.style, { left: pc(q.x), top: pc(q.y), width: pc(q.w), height: pc(q.h) }); if (i < 6) b.setAttribute('aria-label', `Use ${q.z.toFixed(1)} mm`); else { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); } $('test').append(b); return b; }); marks();
}
const marks = () => { const hs = heights(), lad = ladder(), on = hs.every(h => lad.includes(h)) ? hs : []; for (const b of spots) b.setAttribute('aria-pressed', on.includes(+b.dataset.z)); return on; };
$('test').addEventListener('click', e => {
  const b = e.target.closest('[data-z]'); if (!b || !photo) return; const z = +b.dataset.z, on = marks(), next = on.includes(z) ? on.filter(h => h !== z) : on.concat(z).sort((p, q) => q - p);
  if (next.length > 4) toast('A stamp can have 4 heights at most. Tap one off first.'); else if (next.length) setHeights(next);
});
$('hbox').addEventListener('toggle', drawTest);
// how much harder the real stamp has to be pressed than the test, if pressure grows evenly with depth
function pressure() {
  const hs = heights(), lad = ladder(); $('force').hidden = !areas || areas.length !== hs.length; if ($('force').hidden) return;
  const d = hs.length > 1 ? hs[0] - hs[hs.length - 1] + 0.25 : Math.min(1, hs[0] * 0.7), sink = (h, top) => Math.max(0, d - (top - h));
  const plate = hs.reduce((a, h, i) => a + (areas[i] - (i ? areas[i - 1] : 0)) * sink(h, hs[0]), 0), test = lad.reduce((a, h) => a + 66 * sink(h, lad[0]), 50 * d), n = plate / test;
  $('force').hidden = n < 1.5; $('force').textContent = `Go easy with the press on the test. This portrait needs roughly ${n < 10 ? Math.round(n) : Math.round(n / 5) * 5} times as much force to press as deep.`;
}
$('teststl').addEventListener('click', e => { const hs = ladder(); save(e.currentTarget, `Heights test ${hs[0].toFixed(1)} to ${hs[5].toFixed(1)} mm.stl`, async () => new Blob([(await send('test', { heights: hs, out: { base: prefs.base } })).buf], { type: 'model/stl' })); });
$('levels').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b && photo && +b.dataset.k !== S.levels) setLevels(+b.dataset.k); });
function setLevels(k) {                                                // each number of heights keeps the tones it was last given
  if (S.cover != null && S.light != null) memo[S.levels] = [S.cover, S.light];
  S.levels = k; inkAt = 0; if (memo[k]) { [S.cover, S.light] = memo[k]; commit(); } else { auto(); owed = true; }
  sync(); full();
}
$('clear').addEventListener('change', e => { S.clear = e.target.checked; commit(); full(); });
$('inks').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { inkAt = +b.dataset.i; sync(); } });
$('frame').addEventListener('change', e => { S.frame = e.target.value; commit(); full(); });
$('brushrow').insertAdjacentHTML('beforeend', '<label for="brush">Brush size<output id="brush-o"></output></label><input type="range" id="brush" min="1" max="16" step="0.5" value="5">');
$('brush').addEventListener('input', e => { brush = +e.target.value; setFill(e.target); $('brush-o').textContent = brush; ring = 1; repaint(); clearTimeout(ring.t); });
$('brush').addEventListener('change', () => { ring = 0; repaint(); });
$('nums').innerHTML = Object.entries(NUMS).map(([k, [l, a, b, s]]) => `<label for="${k}" id="${k}-l"><span>${l}</span><input type="number" inputmode="decimal" id="${k}" min="${a}" max="${b}" step="${s}"></label>`).join('');
for (const k of Object.keys(NUMS)) $(k).addEventListener('change', e => {
  const [, a, b] = NUMS[k], v = parseFloat(e.target.value); if (Number.isFinite(v)) prefs[k] = clamp(v, a, b);
  if (prefs.art > prefs.plate - 2) { if (k === 'art') { prefs.plate = Math.min(256, prefs.art + 2); prefs.art = Math.min(prefs.art, prefs.plate - 2); } else prefs.art = prefs.plate - 2; toast(`The art needs a 1 mm border, so the art is ${prefs.art} mm on a ${prefs.plate} mm plate.`); }
  prefs.corner = Math.min(prefs.corner, prefs.plate / 2 - 1); changed(); sync(); keep(); repaint(); full();
});
$('nozzle').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) { prefs.nozzle = +b.dataset.n; changed(); sync(); keep(); full(); } });
$('mirror').addEventListener('change', e => { prefs.mirror = e.target.checked; changed(); sync(); keep(); if (prefs.view === 'stamp') full(); });
$('name').addEventListener('input', e => { prefs.name = e.target.value; changed(); keep(); });
$('views').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); });
function setView(v) { prefs.view = v; if (v === 'photo' || v === 'stamp') setTool('move'); fit(); sync(); keep(); paint(); full(); }
$('tools').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { setTool(b.dataset.t); if (tool !== 'move' && (prefs.view === 'photo' && !isCut() || prefs.view === 'stamp')) setView2('ink'); sync(); } });
function setView2(v) { prefs.view = v; fit(); paint(); full(); }
function setTool(t) { tool = t; if (t === 'move') fit(); }
function fit() { if (vz !== 1) { vz = 1; vx = vy = 0; repaint(); } $('fit').hidden = true; }
$('fit').addEventListener('click', () => { fit(); full(); });
$('undo').addEventListener('click', undo);
$('reset').addEventListener('click', () => { if (!photo) return; Object.assign(S, pick(S.style), start(), { frame: 'square', clear: true, ops: S.ops.length ? [] : S.ops, cut: false, mops: S.mops.length ? [] : S.mops }); auto(); memo = {}; owed = true; sync(); repaint(); full(); toast('Back to the starting settings. Undo brings your changes back.'); });
$('cap').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) { prefs.leather = b.dataset.l; changed(); sync(); keep(); full(); drawTest(); } });
const HINT = { move: 'Drag to position. Pinch or zoom below to crop.', erase: 'Tap to remove a whole mark, or drag to brush.', paint: 'Tap to fill a whole gap, or drag to add ink.' };
const CUTHINT = { move: 'Faded parts are gone. Fix them with Remove and Restore.', erase: 'Drag over anything that should go.', paint: 'Drag over anything that should stay.' };
let capNow = '';
function sync() {
  for (const k of Object.keys(SLIDERS)) show(k);
  const tr = !!STYLES[S.style].trace; for (const k of ['contrast', 'line', 'hatch']) $('row-' + k).hidden = tr;
  const K = S.levels, hs = heights(); inkAt = Math.min(inkAt, K - 1);
  const fixing = prefs.view === 'photo' && isCut(); $('row-light').hidden = K === 1; $('clearrow').hidden = K === 1 || tr; $('clear').checked = S.clear;
  $('hsum').textContent = hs.join(', ') + ' mm'; for (let i = 0; i < 4; i++) { const e = $('h' + i); $('h' + i + '-l').hidden = i >= K; if (i < K) { $('h' + i + '-l').firstChild.textContent = TONE_NAMES[K - 1][i] + ', mm'; if (document.activeElement !== e || +e.value !== hs[i]) e.value = hs[i]; } }
  marks(); pressure(); $('cut').textContent = finding ? 'Finding the person…' : S.cut ? 'Background removed' : 'Remove background'; $('cut').setAttribute('aria-pressed', !!S.cut); $('cut').disabled = !!finding; $('fix').hidden = !isCut();
  $('tools').querySelector('[data-t=erase]').textContent = fixing ? 'Remove' : 'Erase'; $('tools').querySelector('[data-t=paint]').textContent = fixing ? 'Restore' : 'Paint ink';
  for (const b of $('levels').querySelectorAll('[data-k]')) b.setAttribute('aria-pressed', +b.dataset.k === K);
  $('levelnote').textContent = ['Solid dark', 'Dark, light', 'Dark, medium, light', 'Four tones'][K - 1];
  $('inks').hidden = tool !== 'paint' || K === 1 || fixing;
  if (!$('inks').hidden) $('inks').innerHTML = '<span>Tone</span>' + TONE_NAMES[K - 1].map((t, i) => `<button class="sw" data-i="${i}" aria-pressed="${i === inkAt}" aria-label="${t}" title="${t}"><span style="background:${css(shade(tones(hs)[i]))}"></span></button>`).join('');
  $('style').value = S.style; $('frame').value = S.frame; $('undo').disabled = !H.length;
  for (const b of $('views').querySelectorAll('[data-v]')) b.setAttribute('aria-pressed', b.dataset.v === prefs.view);
  for (const b of $('tools').querySelectorAll('[data-t]')) b.setAttribute('aria-pressed', b.dataset.t === tool);
  for (const b of $('nozzle').querySelectorAll('[data-n]')) b.setAttribute('aria-pressed', +b.dataset.n === prefs.nozzle);
  for (const k of Object.keys(NUMS)) { const v = prefs[k]; if (document.activeElement !== $(k) || +$(k).value !== v) $(k).value = v; }
  $('mirror').checked = prefs.mirror; $('size').textContent = prefs.art + ' mm'; $('platesum').textContent = `${prefs.plate} mm plate, ${prefs.base} mm base`;
  $('brushrow').hidden = tool === 'move'; $('stage').classList.toggle('brush', tool !== 'move'); $('hint').textContent = (fixing ? CUTHINT : HINT)[tool]; setFill($('brush')); $('brush-o').textContent = brush;
  if (document.activeElement !== $('name')) $('name').value = prefs.name;
  $('png').textContent = { photo: 'Leather PNG', ink: 'Ink PNG', leather: 'Leather PNG', stamp: 'Plate PNG' }[prefs.view];
  $('note').textContent = K > 1 ? 'Leather colors are simulated. The STL has a flat step for each height, and the SVG keeps each height in its own group.' : prefs.view === 'ink' ? 'The PNG and SVG are pure black artwork.' : 'Leather colors are simulated. The SVG and STL use the black artwork.';
  const t = x => `<span class="t">${x}</span>`, cap = { photo: t(fixing ? 'Only the solid part is stamped' : prefs.kind !== 'own' ? `Sample ${prefs.kind === 'drawing' ? 'drawing' : 'photo'}, made by computer` : 'Your photo, cropped to the art'), ink: t(tool === 'move' ? (K > 1 ? 'Darker is taller on the plate' : 'Black is what the plate raises') : 'Pinch the picture to work up close'), stamp: t(prefs.mirror ? 'Backwards on purpose, so the leather reads right' : 'Not mirrored. Turn mirroring on for leather.'), leather: Object.entries(LEATHER).map(([k, l]) => `<button class="sw" data-l="${k}" aria-pressed="${k === prefs.leather}" aria-label="${l[0]} leather" title="${l[0]}"><span style="background:${css(l[1])}"></span></button>`).join('') }[prefs.view];
  if (cap !== capNow) { const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.l : ''; $('cap').innerHTML = capNow = cap; if (f) { const b = $('cap').querySelector(`[data-l="${f}"]`); if (b) b.focus(); } }
}

// ------------------------------------------------ fingers, mouse, keys
const pts = new Map(); let g = null;
const at = e => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * N, (e.clientY - r.top) / r.height * N]; };
const inner = p => [(p[0] - vx) / vz, (p[1] - vy) / vz];               // undo the magnifier
const artOf = p => { const [m, s] = artBox(), q = inner(p); return [(q[0] - m) / s, (q[1] - m) / s]; };
const flipX = () => prefs.view === 'stamp' && prefs.mirror ? -1 : 1;
const mid = () => { const [a, b] = [...pts.values()]; return { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; };
view.addEventListener('pointerdown', e => {
  if (!photo || (e.pointerType === 'mouse' && e.button)) return;
  try { view.setPointerCapture(e.pointerId); } catch (_) { }
  pts.set(e.pointerId, at(e));
  if (pts.size === 1) {
    const p = at(e); g = { kind: tool === 'move' ? 'pan' : 'brush', p0: p, last: p, moved: 0 };
    if (g.kind === 'brush') stroke = { w: brush / 100 * artBox()[1] / vz, p: [] };
  } else if (pts.size === 2) { stroke = null; const m = mid(); g = tool === 'move' ? { kind: 'crop', d: m.d, zoom: S.zoom, at: (a => toPhoto(flipX() < 0 ? 1 - a[0] : a[0], a[1]))(artOf(m.p)) } : { kind: 'lens', d: m.d, z: vz, at: inner(m.p) }; repaint(); }
});
view.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId) || !g) return;
  const p = at(e); pts.set(e.pointerId, p);
  if (g.kind === 'pan') {
    const s = artBox()[1], d = turn((p[0] - g.last[0]) / s * flipX(), (p[1] - g.last[1]) / s, -rad()); g.last = p; g.moved = 1;
    S.cx -= d[0] * 100 / S.zoom; S.cy -= d[1] * 100 / S.zoom; hold(); repaint(); if (prefs.view !== 'photo') live();
  } else if (g.kind === 'brush') {
    g.moved = Math.max(g.moved, Math.hypot(p[0] - g.p0[0], p[1] - g.p0[1]));
    if (g.moved > N * 0.018) { if (!stroke.p.length) stroke.p.push(inner(g.p0)); for (const q of e.getCoalescedEvents ? e.getCoalescedEvents() : [e]) stroke.p.push(inner(at(q))); repaint(); }
  } else if (pts.size === 2) {
    const m = mid();
    if (g.kind === 'crop') {
      S.zoom = Math.round(clamp(g.zoom * m.d / g.d, 50, 400)); const a = artOf(m.p), q = turn((flipX() < 0 ? 1 - a[0] : a[0]) - 0.5, a[1] - 0.5, -rad());
      S.cx = g.at[0] - q[0] * 100 / S.zoom; S.cy = g.at[1] - q[1] * 100 / S.zoom; hold(); show('zoom'); repaint(); if (prefs.view !== 'photo') live();
    } else { lens(clamp(g.z * m.d / g.d, 1, 6), g.at, m.p); }
  }
});
function lens(z, a, p) { vz = z; vx = clamp(p[0] - a[0] * z, N - N * z, 0); vy = clamp(p[1] - a[1] * z, N - N * z, 0); $('fit').hidden = z < 1.05; repaint(); }
const lift = e => {
  if (!pts.has(e.pointerId)) return; pts.delete(e.pointerId); if (!g) return;
  if (g.kind === 'pan') { if (g.moved) { commit(); full(); } g = null; }
  else if (g.kind === 'brush') {
    const gone = e.type === 'pointercancel', drag = stroke && stroke.p.length > 1, r = brush / 200 / vz * 100 / S.zoom;
    if (!gone) {
      const raw = drag ? stroke.p.map(q => { const [m, s] = artBox(); return [(q[0] - m) / s, (q[1] - m) / s]; }) : [artOf(g.p0)], p = []; let lx = 9, ly = 9;
      raw.forEach((q, i) => { const w = toPhoto(q[0], q[1]); if (i && i < raw.length - 1 && Math.hypot(w[0] - lx, w[1] - ly) < r * 0.2) return; lx = w[0]; ly = w[1]; p.push(+w[0].toFixed(5), +w[1].toFixed(5)); });
      if (prefs.view === 'photo' && isCut()) { S.mops = S.mops.concat([{ t: tool === 'paint' ? 'keep' : 'cut', r: +r.toFixed(5), p }]); stroke = null; commit(); paint(); full(); }
      else { S.ops = S.ops.concat([{ t: tool, r: +(drag ? r : Math.max(r, 0.02 / vz * 100 / S.zoom)).toFixed(5), p, tap: !drag, h: tool === 'paint' ? (S.levels - inkAt) / S.levels : undefined }]); commit(); full(); }
    } else stroke = null;
    const held = stroke; g = null; if (held) { const id = seq; setTimeout(() => { if (stroke === held && seq >= id) { stroke = null; repaint(); } }, 420); }
  } else if (pts.size < 2) { const k = g.kind; g = null; pts.clear(); if (k === 'crop') commit(); full(); }
};
view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
view.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey) || !photo) return; e.preventDefault(); const p = at(e), f = Math.exp(-e.deltaY * 0.006);
  if (tool !== 'move') { lens(clamp(vz * f, 1, 6), inner(p), p); clearTimeout(fullTimer); fullTimer = setTimeout(full, 260); return; }
  zoomAt(S.zoom * f, artOf(p)); settle();
}, { passive: false });
function zoomAt(z, a) { const w = toPhoto(a[0], a[1]); S.zoom = Math.round(clamp(z, 50, 400)); const q = turn(a[0] - 0.5, a[1] - 0.5, -rad()); S.cx = w[0] - q[0] * 100 / S.zoom; S.cy = w[1] - q[1] * 100 / S.zoom; hold(); show('zoom'); repaint(); live(); }
let settleT = 0; const settle = () => { clearTimeout(settleT); settleT = setTimeout(commit, 400); };
view.addEventListener('keydown', e => {
  const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], st = e.shiftKey ? 0.05 : 0.01;
  if (k) { const d = turn(k[0] * st * flipX(), k[1] * st, -rad()); S.cx -= d[0] * 100 / S.zoom; S.cy -= d[1] * 100 / S.zoom; hold(); repaint(); live(); settle(); e.preventDefault(); }
  else if (e.key === '+' || e.key === '=') { zoomAt(S.zoom * 1.03, [0.5, 0.5]); settle(); e.preventDefault(); }
  else if (e.key === '-') { zoomAt(S.zoom / 1.03, [0.5, 0.5]); settle(); e.preventDefault(); }
});
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/^(text|number)$/.test(e.target.type || '')) { e.preventDefault(); undo(); } });

// ------------------------------------------------ photos in
const start = () => { const a = photo.w / photo.min, b = photo.h / photo.min; return { zoom: 100, rot: 0, cx: a / 2, cy: 0.5 + (b - 1) * 0.24 }; };
function setPhoto(img, name, kind, back) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height; if (!w || !h) throw new Error('empty');
  const k = Math.min(1, 2000 / Math.max(w, h)), c = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
  photo = { c, mips: halve(c, []), w: c.width, h: c.height, min: Math.min(c.width, c.height), back, mask: null, layer: null, asset: '' }; photoId = ++seq; sent.live = sent.full = ''; flying = null; shown = null; wantLive = wantFull = false; clearTimeout(fullTimer); fit();
  prefs.name = name; prefs.kind = kind; prefs.id = ''; prefs.at = prefs.seen = 0; prefs.sent = false; areas = null; lastAuto = null; if (finding) { finding(null); finding = null; }
  Object.assign(S, start(), { ops: [], cut: false, mops: [] }); auto(); memo = {}; owed = false; if (kind !== 'own') S.frame = 'square'; C = null; H = []; tool = 'move'; sync(); paint();
  const px = pixels(256); worker.postMessage({ cmd: 'load', id: photoId, px, n: 256 }, [px.buffer]);
}
// settings that were saved earlier, checked field by field
function take(q) {
  const num = (k, a, b) => { if (typeof q[k] === 'number' && Number.isFinite(q[k])) S[k] = clamp(q[k], a, b); }, list = a => Array.isArray(a) ? a.filter(o => o && Array.isArray(o.p) && o.p.length >= 2 && o.r > 0) : [];
  if (STYLES[q.style]) S.style = q.style; num('levels', 1, 4); S.levels = Math.round(S.levels); num('zoom', 50, 400); num('cx', -9, 9); num('cy', -9, 9); num('rot', -20, 20); for (const k of ['contrast', 'smooth', 'line', 'hatch', 'specks']) num(k, SLIDERS[k][1], SLIDERS[k][2]);
  S.cover = S.light = null; num('cover', 0, 100); num('light', 0, 100); S.clear = q.clear !== false; S.frame = ['square', 'border', 'round', 'oval'].includes(q.frame) ? q.frame : 'square'; S.ops = list(q.ops); S.cut = q.cut === true; S.mops = list(q.mops); hold();
}
async function ready(art) {
  const p = photo, b = p.back; p.back = null;
  if (b && b.S && STYLES[b.S.style]) { take(b.S); if (S.cut && !(await findPerson())) { if (p !== photo) return; S.cut = false; } if (p !== photo) return; }
  else { const k = art ? 'trace' : S.style === 'trace' ? 'lino' : S.style; if (k !== S.style) { Object.assign(S, { style: k }, pick(k)); if (art && prefs.kind === 'own') toast('This looks like a drawing, so I picked Trace artwork.'); } }
  C = S.cover == null || S.light == null ? null : snap(); sync(); if (S.cut) paint(); full(); if (C && prefs.kind === 'own' && !prefs.sent) later(300);
}
const decode = src => new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = () => no(new Error('decode')); i.src = src; });
async function open(file) {
  if (!file) return; opening++;
  const url = URL.createObjectURL(file);
  try { const i = await decode(url), n = (file.name || '').replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').trim(); setPhoto(i, /^(image|img|photo|dsc|pxl|screenshot|\d)[\s\d()]*/i.test(n) || !n ? 'Portrait' : n.slice(0, 60), 'own'); prefs.id = fresh(); prefs.at = Date.now(); touched = true; keepPhoto(); keep(); }
  catch (_) { toast('This browser cannot open that file. Save it as a JPEG or PNG and try again.'); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}
$('file').addEventListener('change', e => { open(e.target.files[0]); e.target.value = ''; });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); const f = [...(e.dataTransfer ? e.dataTransfer.files : [])].find(f => f.type.startsWith('image/')); if (f) open(f); });
addEventListener('paste', e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); open(f); } });
// The first one shows when there is no portrait to open. Until Dec 24, 2026 that was the man in the hat, saved as 'portrait'. A device that still has that saved opens the new one.
const NAMES = { suit: 'Sample portrait', hat: 'Sample portrait with hat', drawing: 'Sample drawing' };
const sample = async (k, back) => { setPhoto(await decode(SAMPLE[k]), back && back.prefs && back.prefs.name || NAMES[k], k, back); keep(); };
for (const [b, k] of [['s1', 'suit'], ['s2', 'hat'], ['s3', 'drawing']]) $(b).addEventListener('click', async () => { if (pushT) push(); opening++; touched = true; await sample(k); say(''); shelf(); scrollTo({ top: 0, behavior: 'smooth' }); });

// ------------------------------------------------ files out
const saver = window.claude && claude.use ? claude.use('downloads').catch(() => null) : null;
const make = (cmd, extra) => new Promise((yes, no) => { const m = job(cmd, 'full', extra); files.set(m.id, { cmd, extra, yes, no }); });
const send = (cmd, data) => new Promise((yes, no) => { const id = ++seq; files.set(id, { yes, no }); worker.postMessage(Object.assign({ cmd, id }, data)); });
const fileName = (tail) => ((prefs.name || 'Portrait').normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || 'Portrait') + ' ' + tail;
async function save(btn, name, build) {
  const old = btn.textContent; btn.disabled = true; btn.textContent = 'Building…';
  try {
    const blob = await build(); btn.textContent = 'Saving…';
    if (saver) {
      const d = await Promise.race([saver, wait(9000)]); if (!d) throw { code: 'unavailable' };
      await d.save({ filename: name, data: blob });
    } else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    toast('Saved ' + name);
  } catch (err) {
    const c = err && err.code;
    if (c !== 'declined') toast(err && err.message === 'empty' ? 'There is no ink to save yet. Raise Black coverage.' : c === 'rate_limited' ? 'A save is already open. Finish it, then try again.' : c === 'host_unavailable' ? 'This app cannot save files. Open the page in a browser to save.' : 'Saving is not available in this view.');
  } finally { btn.disabled = false; btn.textContent = old; if (btn.id === 'png') sync(); }
}
const inked = () => photo && S.cover != null && S.light != null;
$('png').addEventListener('click', e => { if (!inked()) return; const kind = prefs.view === 'photo' ? 'leather' : prefs.view, size = kind === 'ink' ? 2400 : 1600; save(e.currentTarget, fileName({ leather: 'leather', ink: 'ink', stamp: 'plate' }[kind] + '.png'), async () => { const m = await make('png', { pic: look(kind, size, true) }), c = canvas(m.N, m.N); c.getContext('2d').putImageData(new ImageData(m.px, m.N, m.N), 0, 0); return new Promise((y, n) => c.toBlob(b => b ? y(b) : n(new Error('png')), 'image/png')); }); });
const tag = () => (S.levels > 1 ? ` ${S.levels} heights` : '') + (prefs.mirror ? ' mirrored' : '');
const grays = () => tones().map(t => { const v = Math.round(235 * (1 - t)).toString(16).padStart(2, '0'); return '#' + v + v + v; });
$('svg').addEventListener('click', e => inked() && save(e.currentTarget, fileName(`stamp ${prefs.art} mm${tag()}.svg`), async () => new Blob([(await make('svg', { out: { mirror: prefs.mirror, heights: heights(), shades: grays(), title: (prefs.name || 'Portrait') + ' stamp, ' + prefs.art + ' mm' + tag() } })).text], { type: 'image/svg+xml' })));
$('stl').addEventListener('click', e => inked() && save(e.currentTarget, fileName(`plate ${prefs.plate} mm${tag()}.stl`), async () => new Blob([(await make('stl', { out: { mirror: prefs.mirror, plate: prefs.plate, base: prefs.base, heights: heights(), corner: prefs.corner } })).buf], { type: 'model/stl' })));
$('copy').addEventListener('click', async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText($('prompt').textContent); b.textContent = 'Copied'; } catch (_) { const r = document.createRange(); r.selectNodeContents($('prompt')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Selected, now copy'; } setTimeout(() => b.textContent = 'Copy prompt', 2200); });
let toastT = 0; function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 4200); }

// ------------------------------------------------ remember the last portrait on this device
const db = new Promise(yes => { try { const r = indexedDB.open('heirloom-press', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => yes(r.result); r.onerror = r.onblocked = () => yes(null); } catch (_) { yes(null); } setTimeout(() => yes(null), 1500); });
const put = async (k, v) => { const d = await db; if (d) try { d.transaction('k', 'readwrite').objectStore('k').put(v, k); } catch (_) { } };
const get = async k => { const d = await db; if (!d) return; return new Promise(y => { try { const r = d.transaction('k').objectStore('k').get(k); r.onsuccess = () => y(r.result); r.onerror = () => y(); } catch (_) { y(); } }); };
let keepT = 0; const state = () => ({ v: 2, S: C ? Object.assign({}, C) : null, prefs: Object.assign({}, prefs) });
function keep() { clearTimeout(keepT); keepT = setTimeout(() => put('state', state()), 700); }
const jpeg = (c, q) => new Promise((y, n) => c.toBlob(b => b ? y(b) : n(new Error('jpeg')), 'image/jpeg', q));
async function keepPhoto() { const p = photo; try { const b = await jpeg(p.c, 0.92); if (p === photo) await put('photo', await b.arrayBuffer()); } catch (_) { } }

// ------------------------------------------------ portraits saved with the page, so they open on the person's other devices
const who = Math.random().toString(36).slice(2, 12), fresh = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const here = (u => /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || /Macintosh/.test(u) && navigator.maxTouchPoints > 2 ? 'iPad' : /Android/.test(u) ? 'phone' : /Macintosh/.test(u) ? 'Mac' : /Windows/.test(u) ? 'PC' : 'other device')(navigator.userAgent);
let store = null, saved = [], looked = false, booted = false, touched = false, pushT = 0, pushing = false, more = false, opening = 0, offer = null, seen;
const firstLook = new Promise(y => seen = y), last = new Map(), known = new Set(), OWN = ['art', 'plate', 'base', 'relief', 'step', 'corner', 'nozzle', 'mirror', 'leather', 'hs'];
function changed() { touched = true; prefs.at = Date.now(); later(); }
function later(ms) { if (!store || prefs.kind !== 'own' || !prefs.id || prefs.id === '-') return; clearTimeout(pushT); pushT = setTimeout(push, ms || 1500); }
document.addEventListener('visibilitychange', () => { if (document.hidden && pushT) push(); });
function say(t, act) { $('where').hidden = !t; $('where').firstElementChild.textContent = t; $('resave').hidden = !act; $('resave').textContent = act || ''; }
// strokes travel as small numbers, 8000 steps to the short side of the photo
const pack = a => a.map(o => { const n = Int16Array.from(o.p, v => clamp(Math.round(v * 8000), -32768, 32767)), b = new Uint8Array(n.buffer); let t = ''; for (let i = 0; i < b.length; i++) t += String.fromCharCode(b[i]); return Object.assign({}, o, { p: btoa(t) }); });
const unpack = a => (Array.isArray(a) ? a : []).map(o => { try { const t = atob(o.p), b = Uint8Array.from(t, c => c.charCodeAt(0)); return Object.assign({}, o, { p: Array.from(new Int16Array(b.buffer), v => v / 8000) }); } catch (_) { return null; } }).filter(Boolean);
function thumb() { const c = canvas(168, 168), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(view, 0, 0, 168, 168); return c.toDataURL('image/jpeg', 0.74); }
async function push() {
  clearTimeout(pushT); pushT = 0; if (!store || !photo || !C || prefs.kind !== 'own' || !prefs.id || prefs.id === '-') return;
  if (pushing) { more = true; return; }
  const p = photo, id = prefs.id, was = saved.find(d => d.id === id), at = prefs.at = Math.max(prefs.at || Date.now(), was ? was.at + 1 : 0), P = {}; for (const k of OWN) P[k] = prefs[k];
  const body = JSON.parse(JSON.stringify({ v: 1, name: prefs.name, S: Object.assign({}, C, { ops: pack(C.ops), mops: pack(C.mops) }), prefs: P })), text = JSON.stringify(body);
  if (p.asset && was && was.by === who && last.get(id) === text) { prefs.seen = prefs.at = was ? was.at : at; return; }
  pushing = true; say('Saving…');
  try {
    if (!p.asset) p.asset = (await store.assets.upload(await jpeg(p.c, 0.92), { type: 'image/jpeg' })).id;
    await store.list.doc(id).set(Object.assign(body, { photo: p.asset, thumb: p === photo ? thumb() : was && was.thumb || '', at, by: who, from: here }));
    last.set(id, text); if (prefs.id === id) { prefs.sent = true; prefs.seen = at; keep(); shelf(); say('Saved. It opens on your other devices too.'); }
  } catch (e) {
    const c = e && e.code; console.warn('save', c || e);
    if (prefs.id === id) say(/quota/.test(c || '') ? 'Storage for this page is full. Delete a portrait below to make room.' : c === 'invalid_argument' ? 'Not saved to your account. It is kept on this device.' : 'Kept on this device. Saving to your account did not work.', 'Try again');
  }
  pushing = false; if (more) { more = false; later(400); } else follow();           // another device may have saved in the meantime
}
$('resave').addEventListener('click', () => { if (prefs.id === '-') { prefs.id = fresh(); photo.asset = ''; } prefs.at = Date.now(); push(); });
async function openSaved(d) {                                          // same photo: only the settings change. Another photo: everything does
  const turnNo = ++opening, back = { S: Object.assign({}, d.S, { ops: unpack(d.S && d.S.ops), mops: unpack(d.S && d.S.mops) }) };
  try {
    let img = null; if (!photo || photo.asset !== d.photo || prefs.id !== d.id) { $('busy').classList.add('on'); const r = await fetch('/_blob/' + encodeURIComponent(d.photo)); if (!r.ok) throw new Error('photo ' + r.status); const u = URL.createObjectURL(await r.blob()); img = await decode(u); setTimeout(() => URL.revokeObjectURL(u), 4000); }
    if (turnNo !== opening) return false;
    for (const k of OWN) if (d.prefs && typeof d.prefs[k] === typeof prefs[k]) prefs[k] = d.prefs[k]; if (!LEATHER[prefs.leather]) prefs.leather = 'natural';
    if (img) { setPhoto(img, String(d.name || 'Portrait'), 'own', back); photo.asset = d.photo; keepPhoto(); }
    else { const old = C; prefs.name = String(d.name || 'Portrait'); ask++; owed = false; carry = null; take(back.S); if (S.cut && !(await findPerson())) S.cut = false; if (turnNo !== opening) return false; if (old) H.push(old); C = S.cover == null ? null : snap(); sync(); repaint(); full(); }
    prefs.id = d.id; prefs.at = prefs.seen = d.at; prefs.sent = true; keep(); say('Saved. It opens on your other devices too.'); shelf(); return true;
  } catch (e) { console.warn('open', e); $('busy').classList.remove('on'); toast('That portrait did not open. Check the connection and try again.'); return false; }
}
// decides what to show when the saved list arrives or changes
function follow() {
  if (!looked || !booted) return; const own = prefs.kind === 'own', cur = own ? saved.find(d => d.id === prefs.id) : null, news = saved.filter(d => !known.has(d.id) && d.by !== who), first = !known.size && !follow.ran; follow.ran = true;
  for (const d of saved) known.add(d.id);
  if (cur) { if (!photo.asset) photo.asset = cur.photo; }
  else if (own && prefs.sent) { prefs.id = '-'; prefs.sent = false; photo.asset = ''; keep(); say('Kept on this device. It was deleted from your account.', 'Save again'); }
  else if (own && prefs.id !== '-') { if (!prefs.id) prefs.id = fresh(); if (!prefs.at) prefs.at = Date.now(); keep(); later(200); return; }   // a portrait from before, or loaded while offline
  if (cur && cur.by !== who && cur.at !== prefs.seen && prefs.at === prefs.seen && !pushing) { openSaved(cur); return; }                  // changed on another device, and nothing unsaved here
  if (cur && first && prefs.at !== prefs.seen) later(200); else if (cur && first) say('Saved. It opens on your other devices too.');
  const top = first ? saved[0] : news.sort((a, b) => b.at - a.at)[0]; if (!top || cur && top.id === cur.id) return;
  if (!touched && (!own || first && top.at > prefs.at || !first)) openSaved(top); else if (!first) tell(top);
}
function tell(d) { offer = d; $('news').hidden = false; $('news').firstElementChild.textContent = `New portrait from your ${d.from || 'other device'}: ${d.name || 'Portrait'}`; }
$('newsgo').addEventListener('click', () => { const d = offer; $('news').hidden = true; if (d) { if (pushT) push(); touched = true; openSaved(d); scrollTo({ top: 0, behavior: 'smooth' }); } }); $('newsno').addEventListener('click', () => { $('news').hidden = true; });
let shelfKey = ''; function shelf() {
  const key = JSON.stringify([prefs.kind === 'own' ? prefs.id : '', saved.map(d => [d.id, d.name, d.at])]); $('shelf').hidden = !saved.length; if (key === shelfKey) return; shelfKey = key;
  $('list').replaceChildren(...saved.map(d => {
    const box = document.createElement('div'), b = document.createElement('button'), i = document.createElement('img'), t = document.createElement('span'), x = document.createElement('button'), m = document.createElement('b'), name = String(d.name || 'Portrait'), day = new Date(d.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    b.type = x.type = 'button'; b.className = 'pic'; i.alt = ''; if (/^data:image\/jpeg;base64,/.test(d.thumb || '')) i.src = d.thumb; t.textContent = name + ', ' + day; b.append(i, t); b.setAttribute('aria-current', prefs.kind === 'own' && prefs.id === d.id);
    b.addEventListener('click', () => { if (pushT) push(); touched = true; openSaved(d); scrollTo({ top: 0, behavior: 'smooth' }); });
    x.className = 'del'; m.textContent = '×'; x.append(m); x.setAttribute('aria-label', 'Delete ' + name); let sure = 0;
    x.addEventListener('click', async () => { if (!sure) { m.textContent = 'Delete?'; x.setAttribute('aria-label', 'Delete ' + name + '? Press again to delete it for good.'); sure = setTimeout(() => { sure = 0; m.textContent = '×'; x.setAttribute('aria-label', 'Delete ' + name); }, 3500); return; } clearTimeout(sure); x.disabled = true; await drop(d); });
    box.append(b, x); return box;
  }));
}
async function drop(d) {
  const mine = prefs.kind === 'own' && prefs.id === d.id; if (mine) { clearTimeout(pushT); pushT = 0; prefs.id = '-'; prefs.sent = false; }
  try { await store.list.doc(d.id).delete(); if (mine) { photo.asset = ''; keep(); say('Kept on this device only.', 'Save again'); } toast('Deleted ' + String(d.name || 'Portrait')); try { await store.assets.delete(d.photo); } catch (_) { } }
  catch (_) { if (mine) { prefs.id = d.id; prefs.sent = true; } toast('That did not work. Check the connection and try again.'); shelfKey = ''; shelf(); }
}
(async () => {
  if (!window.claude || !claude.use) { seen(); return; }
  const [db, assets, user] = await Promise.all(['db', 'assets', 'user'].map(n => claude.use(n).catch(() => null))); let id = null; try { id = db && assets && user ? await user.id() : null; } catch (_) { }
  if (!id) { seen(); return; }                                         // only people who may add files here can save to an account; for others all stays on the device
  store = { list: db.collection('data/users/' + id), assets }; $('foot').textContent = 'Photos are processed on this device and saved privately with this page.'; $('pchelp').hidden = false;
  store.list.onSnapshot(q => {
    saved = q.docs.map(d => Object.assign({}, d.data(), { id: d.id })).filter(d => d.v === 1 && typeof d.photo === 'string' && typeof d.at === 'number').sort((a, b) => b.at - a.at); shelf(); if (offer && !saved.some(d => d.id === offer.id)) { offer = null; $('news').hidden = true; }
    if (!q.metadata.fromCache) { looked = true; seen(); follow(); }
  }, e => { console.warn('list', e && e.code); store = null; $('shelf').hidden = true; if (prefs.kind === 'own') say('Kept on this device. Your account could not be reached.'); seen(); });
})();

const alike = (a, b) => { const g = i => { const c = canvas(16, 16), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0, 16, 16); return x.getImageData(0, 0, 16, 16).data; }, p = g(a), q = g(b); let s = 0; for (let i = 0; i < p.length; i++) s += Math.abs(p[i] - q[i]); return s / p.length < 6; };
const hot = window.claude && claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => { const o = state(); if (prefs.kind === 'own' && photo) { const k = Math.min(1, 1300 / Math.max(photo.w, photo.h)), c = canvas(Math.round(photo.w * k), Math.round(photo.h * k)); c.getContext('2d').drawImage(photo.c, 0, 0, c.width, c.height); o.img = c.toDataURL('image/jpeg', 0.86); } return o; });
async function boot(d) {
  sync(); let o = d && d.prefs ? d : null, img = o && o.img; const live = !!o;
  if (!o) { o = await get('state'); if (o && o.prefs && o.prefs.kind === 'own') { const b = await get('photo'); if (b) img = URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })); } }
  try {
    if (o && o.prefs) {
      for (const k of Object.keys(prefs)) if (typeof o.prefs[k] === typeof prefs[k]) prefs[k] = o.prefs[k];
      if (!LEATHER[prefs.leather]) prefs.leather = 'natural'; if (!['photo', 'ink', 'leather', 'stamp'].includes(prefs.view)) prefs.view = 'leather';
      if (prefs.kind === 'own' && img) {
        let i = await decode(img); if (live) try { const b = await get('photo'), j = b && await decode(URL.createObjectURL(new Blob([b], { type: 'image/jpeg' }))); if (j && j.naturalWidth > i.naturalWidth && alike(i, j)) i = j; } catch (_) { }   // the full size copy kept on this device
        const { id, at, seen, sent } = prefs; setPhoto(i, prefs.name, 'own', o); Object.assign(prefs, { id, at, seen, sent }); if (live) keepPhoto(); booted = true; follow(); return;
      }
    }
    if (!live && window.claude && claude.use && !photo) {              // on a new device, wait a moment for the saved portraits before showing the sample
      $('cap').innerHTML = capNow = '<span class="t">Looking for your portraits…</span>'; $('busy').classList.add('on'); await Promise.race([firstLook, wait(3000)]); $('busy').classList.remove('on'); prefs.kind = 'suit';
      if (!photo && looked && saved.length) { for (const d of saved) known.add(d.id); follow.ran = true; if (await openSaved(saved[0])) { booted = true; return; } }
    }
    if (!photo && o && o.prefs && SAMPLE[o.prefs.kind]) { await sample(o.prefs.kind, o); booted = true; follow(); return; }
  } catch (_) { }
  if (!photo) await sample('suit'); booted = true; follow();
}
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
}
