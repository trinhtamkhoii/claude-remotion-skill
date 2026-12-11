/* stick-lab.js: LAB COPY of stick.js for taste tests (script.look = a|b|c). Not used by the feed.
   stick.js v2: code-drawn 2D reels on a canvas from a JSON script.
   Stick.play(canvas, script, {speak, env, safe})
   safe {top, bottom, left, right}: px of the 1080x1920 frame kept clear of captions, logo and AI label (or set window.STICK_SAFE before play) -> {pause, resume, seek, time, duration, rate, stop, onend, ontime}
   Shot fields: bg, mood (day|sunset|night|dawn), shot (wide|close|ots|insert|peep), focus, zoom, dof, insert{...},
   cam {z0,z1,x,x1,cy}, actors, fx, line/say, hold, min, duration, shake, nocap. */
(() => {
'use strict';
const W = 1080, H = 1920, GROUND = 1405, PI = Math.PI, RAD = PI / 180, OL = 6;
const INK = [24, 20, 30], LIME = [190, 242, 40], RED = [255, 64, 72], WHITE = [255, 255, 255], PINK = [255, 45, 85], GOLD = [246, 196, 70];
const FONTS = { bold: '800 #px Poppins, system-ui, sans-serif', black: '900 #px Poppins, system-ui, sans-serif',
  anton: '#px Anton, Impact, "Arial Narrow Bold", sans-serif', emo: '#px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif' };
let c = null, UI = {};
let LOOK = 'a', SIL = 0;  // look; silhouette pass (1 body, 2 rim, 3 ink); audio level
const SILC = [14, 10, 22], PAPER = [247, 244, 236], MOUTH = [120, 24, 40];
let RIM = [255, 150, 100];
const sil = (col) => !SIL ? col : SIL === 2 ? RIM : SIL === 3 ? (col === WHITE ? PAPER : INK) : col === WHITE ? WHITE : col === MOUTH ? RIM : SILC;
const hsh = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
function dart(t, ph) {  // eye darts: hold a gaze target ~1.2 s, jump to the next in 60 ms
  const u = t * 0.8 + ph * 9, n = Math.floor(u), k = Math.min(1, (u - n) / 0.06);
  const tg = (m) => hsh(m + ph * 50) < 0.45 ? [0, 0] : [hsh(m * 1.7) * 2 - 1, hsh(m * 2.3) * 2 - 1];
  const a = tg(n - 1), b = tg(n); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
let LVL = 0, AUD = false, SAFE = null;  // voice level 0..1 of the line now playing (mouths), and whether a level curve drives them
const T = (k, d) => UI[k] || d;

// ---------------------------------------------------------------- drawing kit
const colCache = new Map();
function css(col, a = 255) {
  const key = ((col[0] * 256 + col[1]) * 256 + col[2]) * 256 + (a | 0);
  let s = colCache.get(key);
  if (!s) colCache.set(key, s = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${(a / 255).toFixed(3)})`);
  return s;
}
let DK = 1;  // <1 dims everything drawn (back-row actors)
const dk = (col) => DK === 1 ? col : [col[0] * DK, col[1] * DK, col[2] * DK];
const fill = (col, a) => { c.fillStyle = css(dk(sil(col)), a); c.fill(); };
const stroke = (col, w, a) => { c.strokeStyle = css(dk(sil(col)), a); c.lineWidth = w; c.stroke(); };
const fs = (col, w = OL, a) => { fill(col, a); stroke(INK, w, a); };
const shade = (col, k) => [Math.min(255, col[0] * k), Math.min(255, col[1] * k), Math.min(255, col[2] * k)];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function rrp(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2)); c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
const circ = (x, y, r) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, 2 * PI); };
const oval = (x, y, rx, ry) => { c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), 0, 0, 2 * PI); };
const rect = (l, t, r, b, col, a) => { c.fillStyle = css(col, a); c.fillRect(l, t, r - l, b - t); };
const line = (x0, y0, x1, y1, col, w, a) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); stroke(col, w, a); };
const poly = (pts) => { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); };
const font = (k, s) => { c.font = FONTS[k].replace('#', s.toFixed(1)); };
const wCache = new Map();
function measure(k, s, txt) {
  const key = k + s + '|' + txt; let w = wCache.get(key);
  if (w === undefined) { font(k, s); w = c.measureText(txt).width; if (wCache.size > 4000) wCache.clear(); wCache.set(key, w); }
  return w;
}
function text(txt, x, y, k, s, col, st = 0, scol = INK, a = 255, align = 'center') {
  font(k, s); c.textAlign = align;
  if (st) { c.strokeStyle = css(scol, a); c.lineWidth = st; c.strokeText(txt, x, y); }
  c.fillStyle = css(col, a); c.fillText(txt, x, y);
}
function wrap(txt, k, s, maxW) {
  const out = []; let cur = '';
  for (const w of String(txt).split(/\s+/).filter(Boolean)) { const t = cur ? cur + ' ' + w : w; if (cur && measure(k, s, t) > maxW) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur); return out;
}
function emoji(ch, x, y, size, a = 1) {
  if (size < 1) return;
  font('emo', size); c.textAlign = 'center'; c.globalAlpha = a; c.fillStyle = '#000'; c.fillText(ch, x, y + size * 0.36); c.globalAlpha = 1;
}
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (k) => Math.max(0, Math.min(1, k));
const ease = (k) => (k = clamp01(k), k * k * (3 - 2 * k));
const back = (k) => (k = clamp01(k), 1 + 2.9 * (k - 1) ** 3 + 1.9 * (k - 1) ** 2);
const antic = (k) => k <= 0 ? 0 : k >= 1 ? 1 : k < 0.18 ? -0.1 * Math.sin(k / 0.18 * PI) : back((k - 0.18) / 0.82);  // anticipation, then overshoot
function rng(seed) {  // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
let fr = Math.random;
const uni = (a, b) => a + (b - a) * fr();
const glows = new Map();
function glow(x, y, r, sigma, col, a) {
  const key = r + ',' + sigma + ',' + col + ',' + a; let g = glows.get(key);
  const R = r + 2 * sigma;
  if (!g) { g = c.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, css(col, a)); g.addColorStop(Math.max(0, (r - sigma) / R), css(col, a * 0.55)); g.addColorStop(1, css(col, 0)); glows.set(key, g); }
  c.save(); c.translate(x, y); c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, 2 * PI); c.fill(); c.restore();
}
const grads = new Map();
function grad(y0, y1, c0, c1, x0 = -400, x1 = W + 400) {
  const key = y0 + ',' + y1 + ',' + c0 + ',' + c1; let g = grads.get(key);
  if (!g) { g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, css(c0)); g.addColorStop(1, css(c1)); grads.set(key, g); }
  c.fillStyle = g; c.fillRect(x0, y0, x1 - x0, y1 - y0);
}
const mk = (w, h) => { const v = document.createElement('canvas'); v.width = Math.max(1, w | 0); v.height = Math.max(1, h | 0); return v; };

// ---------------------------------------------------------------- poses
function ik(o, t, a, b, bend) {
  const dx = t[0] - o[0], dy = t[1] - o[1], L = Math.hypot(dx, dy);
  const d = Math.max(1e-3, Math.min(L, a + b - 0.5)), base = Math.atan2(dy, dx);
  const ang = base + bend * Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const k = d / Math.max(1e-3, L);
  return [[o[0] + Math.cos(ang) * a, o[1] + Math.sin(ang) * a], [o[0] + dx * k, o[1] + dy * k]];
}
const P_ = (lh, rh, lf, rf, o = {}) => Object.assign({ lh, rh, lf, rf }, o);
const POSES = {  // hand / foot targets relative to the hip, at scale 1 (legs 2 x 118)
  stand: P_([-60, 22], [60, 22], [-28, 236], [28, 236]),
  sad: P_([-46, 34], [46, 34], [-24, 236], [24, 236], { tilt: 12 }),
  arms_up: P_([-150, -330], [150, -330], [-40, 234], [40, 234]),
  point_r: P_([-60, 22], [215, -175], [-28, 236], [28, 236]),
  point_l: P_([-215, -175], [60, 22], [-28, 236], [28, 236]),
  yell_r: P_([-66, 0], [215, -185], [-44, 232], [36, 235], { lean: 8 }),
  hold: P_([-28, -40], [28, -40], [-28, 236], [28, 236]),
  carry: P_([-40, -50], [40, -50], [-26, 236], [26, 236], { tilt: 10 }),
  shove_r: P_([175, -150], [205, -128], [-56, 228], [44, 235], { lean: 14 }),
  phone: P_([-24, -60], [24, -60], [-28, 236], [28, 236]),
  phone_up: P_([-16, -230], [16, -230], [-36, 234], [36, 234], { lean: -6 }),
  film: P_([-60, 22], [190, -235], [-28, 236], [28, 236]),
  laugh: P_([-34, -40], [34, -40], [-34, 236], [34, 236], { lean: -8 }),
  cheeks: P_([-104, -238], [104, -238], [-26, 236], [26, 236]),
  beg: P_([-10, -175], [10, -175], [-34, 116], [34, 116], { kneel: true }),
  bow: P_([-30, 60], [30, 60], [-26, 236], [26, 236], { lean: 24, bow: true }),
  sit: P_([-52, 30], [52, 30], [-44, 150], [44, 150], { seat: true }),
  sit_feet: P_([-58, -300], [58, -300], [215, -40], [235, -60], { lean: -14, sit: true }),
  contract: P_([-60, 22], [95, -335], [-28, 236], [28, 236]),
  cross: P_([42, -105], [-42, -105], [-36, 236], [36, 236]),
  grab_r: P_([-60, 22], [160, -150], [-36, 236], [36, 236]),
  dragged: P_([-160, -230], [-120, -260], [60, 228], [120, 222], { lean: -22 }),
  shock: P_([-140, -205], [140, -205], [-40, 234], [40, 234]),
  drop_cup: P_([-140, -205], [130, -90], [-40, 234], [40, 234]),
};
const PK = ['lh', 'rh', 'lf', 'rf'];
function walkPose(ph, base = 'stand') {
  const p = Object.assign({}, POSES[base]), s = Math.sin(ph * 2 * PI);
  p.lf = [-24 + s * 55, 236 - Math.max(0, s) * 30]; p.rf = [24 - s * 55, 236 - Math.max(0, -s) * 30];
  if (base === 'stand') { p.lh = [-58 - s * 40, 14]; p.rh = [58 + s * 40, 14]; }
  return p;
}
function mixPose(a, b, k) {
  const o = {};
  for (const key of PK) o[key] = [lerp(a[key][0], b[key][0], k), lerp(a[key][1], b[key][1], k)];
  o.lean = lerp(a.lean || 0, b.lean || 0, k); o.tilt = lerp(a.tilt || 0, b.tilt || 0, k);
  o.kneel = k > 0.5 ? b.kneel : a.kneel; o.sit = k > 0.5 ? b.sit : a.sit; o.bow = k > 0.5 ? b.bow : a.bow; o.seat = k > 0.5 ? b.seat : a.seat;
  return o;
}

// ---------------------------------------------------------------- characters
const SK = { a: [255, 224, 200], b: [242, 196, 162], c: [216, 162, 122], d: [178, 122, 86], e: [122, 80, 56] };
const LOOKS = {
  leo: { skin: SK.a, eye: [120, 78, 40], hair: [82, 52, 34], style: 'swoop', outfit: 'hoodie', top: [86, 94, 118], pants: [46, 52, 70], shoes: [236, 236, 240] },
  mia: { skin: SK.b, hair: [48, 30, 26], style: 'long', outfit: 'dress', top: [214, 36, 70], shoes: [40, 24, 34], lash: 1, lips: 1, earring: 1 },
  max: { skin: SK.a, eye: [70, 130, 200], hair: [222, 178, 96], style: 'quiff', outfit: 'blazer', top: [34, 42, 70], shirt: [240, 240, 246], pants: [30, 34, 52], watch: 1, chain: 1 },
  cw_blue: { skin: SK.d, hair: [26, 22, 22], style: 'short', outfit: 'vest', top: [32, 30, 40], shirt: [250, 250, 250], pants: [32, 30, 40], bow: 1, poses: { beg: 'bow' } },
  dan: { skin: SK.e, hair: [22, 20, 20], style: 'capback', cap: [210, 44, 54], outfit: 'tee', top: [36, 36, 44], pants: [64, 92, 140], stubble: 1, shoes: [236, 236, 240] },
  boss: { skin: SK.b, hair: [168, 168, 176], style: 'bald', outfit: 'suit', top: [40, 40, 52], shirt: WHITE, tie: [200, 30, 44], pants: [40, 40, 52], mustache: 1, glasses: 1, watch: 1, bw: 118 },
  me: { skin: SK.a, hair: [112, 68, 38], style: 'bun', outfit: 'tee', top: [88, 196, 170], pants: [60, 70, 104], glasses: 1, lips: 1, lash: 1, earring: 1 },
  me_suit: { skin: SK.a, hair: [112, 68, 38], style: 'bun', outfit: 'suit', top: [34, 34, 44], shirt: WHITE, pants: [34, 34, 44], glasses: 1, lips: 1, lash: 1 },
  nephew: { skin: SK.a, hair: [250, 206, 70], style: 'swoop', outfit: 'hoodie', top: [146, 84, 206], pants: [40, 44, 60], shades: 1, chain: 1 },
  cw_red: { skin: SK.a, hair: [214, 60, 44], style: 'bob', outfit: 'blazer', top: [118, 70, 170], shirt: [246, 240, 250], pants: [44, 40, 58], lash: 1, lips: 1, earring: 1 },
  cw_beard: { skin: SK.c, hair: [110, 66, 34], style: 'short', outfit: 'tee', top: [250, 196, 30], beard: 1, bw: 104 },
  guard: { skin: SK.c, hair: [30, 26, 26], style: 'cap', cap: [40, 56, 104], outfit: 'tee', top: [40, 56, 104], badge: 1, bw: 106 },
  sam: { skin: SK.a, hair: [200, 140, 60], style: 'short', outfit: 'tee', top: [70, 160, 230], glasses: 1 },
  gran: { skin: SK.b, hair: [220, 220, 226], style: 'bun', outfit: 'tee', top: [196, 112, 168], glasses: 1, pants: [120, 100, 130] },
};
LOOKS.tom = Object.assign({}, LOOKS.cw_blue, { tag: 'TOM' });
LOOKS.father = LOOKS.boss;

function limb(pts, col, w) {
  c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.strokeStyle = css(sil(INK)); c.lineWidth = w + OL * 2; c.stroke(); c.strokeStyle = css(sil(col)); c.lineWidth = w; c.stroke();
}
const at = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

function hairBack(lk, r) {
  const hc = lk.hair, st = lk.style;
  if (st === 'long') {
    c.beginPath(); c.moveTo(-r * 0.9, -r * 0.6);
    c.bezierCurveTo(-r * 1.35, r * 0.2, -r * 0.95, r * 0.9, -r * 1.3, r * 1.55);
    c.quadraticCurveTo(-r * 0.6, r * 1.75, 0, r * 1.5); c.quadraticCurveTo(r * 0.6, r * 1.75, r * 1.3, r * 1.55);
    c.bezierCurveTo(r * 0.95, r * 0.9, r * 1.35, r * 0.2, r * 0.9, -r * 0.6); c.closePath(); fs(hc);
  } else if (st === 'bob') { rrp(-r * 1.14, -r * 1.1, r * 2.28, r * 1.95, r * 0.72); fs(hc); }
  else if (st === 'capback') { oval(-r * 0.7, -r * 1.02, r * 0.46, r * 0.17); fs(shade(lk.cap, 0.8)); }
}
function hairFront(lk, r) {
  const st = lk.style, hc = lk.hair, hl = mix(hc, WHITE, 0.3);
  c.beginPath();
  if (st === 'swoop') {  // soft side-swept fringe
    c.moveTo(-r * 0.98, r * 0.05); c.bezierCurveTo(-r * 1.1, -r * 1.3, r * 1.1, -r * 1.36, r * 1.0, -r * 0.05);
    c.bezierCurveTo(r * 0.92, -r * 0.42, r * 0.7, -r * 0.5, r * 0.5, -r * 0.46);
    c.quadraticCurveTo(r * 0.2, -r * 0.62, -r * 0.2, -r * 0.42); c.quadraticCurveTo(-r * 0.55, -r * 0.6, -r * 0.8, -r * 0.3);
    c.quadraticCurveTo(-r * 0.92, -r * 0.15, -r * 0.98, r * 0.05); c.closePath(); fs(hc);
    c.beginPath(); c.moveTo(-r * 0.2, -r * 0.42); c.quadraticCurveTo(r * 0.05, -r * 0.8, r * 0.5, -r * 0.88); stroke(shade(hc, 0.7), 5);
    c.beginPath(); c.moveTo(-r * 0.55, -r * 0.88); c.quadraticCurveTo(-r * 0.1, -r * 1.06, r * 0.35, -r * 0.98); stroke(hl, 7);
  } else if (st === 'long') {
    c.moveTo(-r * 1.0, r * 0.1); c.bezierCurveTo(-r * 1.12, -r * 1.25, r * 1.12, -r * 1.25, r * 1.0, r * 0.1);
    c.bezierCurveTo(r * 0.9, -r * 0.45, r * 0.55, -r * 0.62, r * 0.1, -r * 0.62);
    c.bezierCurveTo(-r * 0.35, -r * 0.45, -r * 0.7, -r * 0.35, -r * 1.0, r * 0.1); c.closePath(); fs(hc);
    for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(sx * r * 0.98, -r * 0.1); c.quadraticCurveTo(sx * r * 1.12, r * 0.5, sx * r * 0.86, r * 0.95); c.quadraticCurveTo(sx * r * 0.84, r * 0.4, sx * r * 0.8, -r * 0.2); c.closePath(); fs(hc); }
    c.beginPath(); c.moveTo(-r * 0.4, -r * 0.92); c.quadraticCurveTo(r * 0.1, -r * 1.06, r * 0.55, -r * 0.84); stroke(hl, 7);
  } else if (st === 'quiff') {
    c.moveTo(-r * 0.97, -r * 0.12); c.bezierCurveTo(-r * 1.0, -r * 0.9, -r * 0.6, -r * 1.42, r * 0.2, -r * 1.42);
    c.bezierCurveTo(r * 0.85, -r * 1.42, r * 1.12, -r * 0.8, r * 0.98, -r * 0.14);
    c.quadraticCurveTo(r * 0.9, -r * 0.5, r * 0.62, -r * 0.6); c.quadraticCurveTo(0, -r * 0.7, -r * 0.62, -r * 0.55);
    c.quadraticCurveTo(-r * 0.86, -r * 0.45, -r * 0.97, -r * 0.12); c.closePath(); fs(hc);
    c.beginPath(); c.moveTo(-r * 0.5, -r * 0.95); c.quadraticCurveTo(0, -r * 1.3, r * 0.6, -r * 1.12); stroke(hl, 8);
  } else if (st === 'short' || st === 'bob') {
    c.moveTo(-r * 0.99, -r * 0.08); c.bezierCurveTo(-r * 1.08, -r * 1.28, r * 1.08, -r * 1.28, r * 0.99, -r * 0.08);
    c.bezierCurveTo(r * 0.85, -r * 0.5, r * 0.4, -r * 0.62, -r * 0.2, -r * 0.6);
    c.bezierCurveTo(-r * 0.6, -r * 0.58, -r * 0.9, -r * 0.4, -r * 0.99, -r * 0.08); c.closePath(); fs(hc);
    line(-r * 0.25, -r * 0.62, -r * 0.35, -r * 0.98, shade(hc, 0.6), 5);
  } else if (st === 'bun') {
    circ(0, -r * 1.1, r * 0.4); fs(hc);
    c.beginPath(); c.moveTo(-r, -r * 0.02); c.bezierCurveTo(-r * 1.05, -r * 1.25, r * 1.05, -r * 1.25, r, -r * 0.02);
    c.bezierCurveTo(r * 0.55, -r * 0.62, -r * 0.2, -r * 0.7, -r, -r * 0.02); c.closePath(); fs(hc);
  } else if (st === 'bald') {
    for (const sx of [-1, 1]) {
      c.beginPath(); c.moveTo(sx * r * 0.99, r * 0.1); c.quadraticCurveTo(sx * r * 1.16, -r * 0.4, sx * r * 0.8, -r * 0.62);
      c.quadraticCurveTo(sx * r * 0.82, -r * 0.2, sx * r * 0.99, r * 0.1); fs(hc, 5);
    }
    c.beginPath(); c.ellipse(-r * 0.3, -r * 0.7, r * 0.26, r * 0.2, 0, 200 * RAD, 270 * RAD); stroke(WHITE, 7, 200);
  } else if (st === 'cap' || st === 'capback') {
    const cc = lk.cap || lk.top;
    c.moveTo(-r * 1.0, -r * 0.3); c.bezierCurveTo(-r * 1.0, -r * 1.38, r * 1.0, -r * 1.38, r * 1.0, -r * 0.3); c.closePath(); fs(cc);
    if (st === 'cap') { rrp(-r * 1.16, -r * 0.44, r * 2.32, r * 0.24, r * 0.12); fs(shade(cc, 0.7), 5); circ(0, -r * 0.78, r * 0.14); fill(GOLD); }
    else { c.beginPath(); c.ellipse(0, -r * 0.3, r * 0.3, r * 0.2, 0, PI, 2 * PI); fs(lk.hair, 5); line(-r * 1.0, -r * 0.3, r * 1.0, -r * 0.3, INK, OL); }
  }
}

function face(lk, r, ex, t, talk, ph = 0, turn = 0) {
  const ey = r * 0.04, big = ex === 'shock' || ex === 'scared', [DX, DY] = dart(t, ph);
  const per = 2 + ph * 2, blink = ((t + ph * 3.1) % per < 0.13 && !big) || ex === 'bow';
  const brow = lk.hair[0] + lk.hair[1] > 330 ? mix(lk.hair, INK, 0.45) : shade(lk.hair, 0.75);
  if (ex === 'smile' || ex === 'laugh') for (const sx of [-1, 1]) { oval(sx * r * 0.56, r * 0.4, r * 0.15, r * 0.08); fill([255, 120, 130], 45); }
  for (const sx of [-1, 1]) {
    const x = sx * r * 0.35;
    if (ex === 'laugh' || blink) { c.beginPath(); c.moveTo(x - r * 0.16, ey + r * 0.04); c.quadraticCurveTo(x, ey - r * 0.16, x + r * 0.16, ey + r * 0.04); stroke(INK, 7); }
    else {
      const rx = r * (big ? 0.2 : 0.165), ry = r * (big ? 0.25 : 0.2), ir = r * (big ? 0.085 : 0.125);
      const ix = x - sx * r * 0.012 + turn * r * 0.05 + DX * r * 0.055 + (ex === 'smug' ? r * 0.045 : 0), py = ey + DY * r * 0.035 + (ex === 'sad' || ex === 'cry' ? r * 0.04 : r * 0.01);
      oval(x, ey, rx, ry); fill(WHITE);
      c.save(); oval(x, ey, rx, ry); c.clip();
      circ(ix, py, ir); fill(lk.eye || [92, 62, 40]); circ(ix, py, ir * 0.52); fill(INK);
      circ(ix - ir * 0.38, py - ir * 0.42, ir * 0.36); fill(WHITE); circ(ix + ir * 0.38, py + ir * 0.36, ir * 0.16); fill(WHITE);
      c.restore();
      if (ex === 'smug' || ex === 'evil' || ex === 'angry' || ex === 'sad' || ex === 'cry') {
        c.save(); oval(x, ey, rx, ry); c.clip(); c.beginPath();
        if (ex === 'angry' || ex === 'evil') { c.moveTo(x - sx * rx * 1.2, ey - ry * 0.05); c.lineTo(x + sx * rx * 1.2, ey - ry * 1.2); c.lineTo(x - sx * rx * 1.2, ey - ry * 1.2); }
        else if (ex === 'smug') { c.moveTo(x - rx * 1.2, ey - ry * (sx > 0 ? 0.62 : 0.5)); c.lineTo(x + rx * 1.2, ey - ry * (sx > 0 ? 0.5 : 0.62)); c.lineTo(x + rx * 1.2, ey - ry * 1.2); c.lineTo(x - rx * 1.2, ey - ry * 1.2); }
        else { c.moveTo(x + sx * rx * 1.2, ey - ry * 0.15); c.lineTo(x - sx * rx * 1.2, ey - ry * 1.2); c.lineTo(x + sx * rx * 1.2, ey - ry * 1.2); }
        c.closePath(); fill(lk.skin); stroke(INK, 5); c.restore();
      }
      oval(x, ey, rx, ry); stroke(INK, 4);
      c.beginPath(); c.ellipse(x, ey, rx * 1.04, ry * 1.04, 0, PI * 1.05, PI * 1.95); stroke(INK, 8);
      if (lk.lash) { line(x + sx * rx * 0.8, ey - ry * 0.65, x + sx * rx * 1.35, ey - ry * 1.0, INK, 5); line(x + sx * rx * 0.4, ey - ry * 0.95, x + sx * rx * 0.75, ey - ry * 1.35, INK, 5); }
    }
    const by = ey - r * 0.36; c.beginPath();
    if (ex === 'angry' || ex === 'evil') { c.moveTo(x - sx * r * 0.2, by + r * 0.12); c.lineTo(x + sx * r * 0.16, by - r * 0.06); }
    else if (ex === 'sad' || ex === 'cry' || ex === 'scared') { c.moveTo(x - sx * r * 0.18, by - r * 0.08); c.lineTo(x + sx * r * 0.16, by + r * 0.05); }
    else if (ex === 'shock') { c.moveTo(x - r * 0.17, by - r * 0.04); c.quadraticCurveTo(x, by - r * 0.2, x + r * 0.17, by - r * 0.04); }
    else if (ex === 'smug' && sx > 0) { c.moveTo(x - r * 0.17, by - r * 0.06); c.quadraticCurveTo(x, by - r * 0.18, x + r * 0.17, by - r * 0.08); }
    else { c.moveTo(x - r * 0.17, by + r * 0.02); c.quadraticCurveTo(x, by - r * 0.07, x + r * 0.17, by + r * 0.02); }
    stroke(SIL === 1 ? MOUTH : brow, 11);
  }
  if (lk.glasses) { for (const sx of [-1, 1]) { rrp(sx * r * 0.35 - r * 0.27, ey - r * 0.22, r * 0.54, r * 0.44, r * 0.14); stroke(INK, 6); } line(-r * 0.08, ey - r * 0.04, r * 0.08, ey - r * 0.04, INK, 6); }
  if (lk.shades) {
    for (const sx of [-1, 1]) { rrp(sx * r * 0.35 - r * 0.28, ey - r * 0.18, r * 0.56, r * 0.34, r * 0.13); fill(INK); line(sx * r * 0.35 - r * 0.15, ey - r * 0.1, sx * r * 0.35, ey - r * 0.1, [120, 140, 180], 5); }
    line(-r * 0.1, ey - r * 0.08, r * 0.1, ey - r * 0.08, INK, 6);
  }
  const nd = turn < 0 ? -1 : 1; c.beginPath(); c.moveTo(-nd * r * 0.02, r * 0.18); c.quadraticCurveTo(nd * r * 0.12, r * 0.3, -nd * r * 0.04, r * 0.33); stroke(shade(lk.skin, 0.72), 5);
  let my = r * 0.5;
  if (lk.stubble) { c.beginPath(); c.ellipse(0, r * 0.62, r * 0.55, r * 0.3, 0, 0, PI); fill(shade(lk.skin, 0.82)); }
  if (lk.mustache) {
    c.beginPath(); c.moveTo(-r * 0.42, my - r * 0.02); c.quadraticCurveTo(-r * 0.2, my - r * 0.3, 0, my - r * 0.16);
    c.quadraticCurveTo(r * 0.2, my - r * 0.3, r * 0.42, my - r * 0.02); c.quadraticCurveTo(0, my - r * 0.04, -r * 0.42, my - r * 0.02); fs(mix(lk.hair, INK, 0.5), 4);
    my += r * 0.08;
  }
  if (lk.beard) {
    c.beginPath(); c.moveTo(-r * 0.97, 0); c.bezierCurveTo(-r * 0.9, r * 1.4, r * 0.9, r * 1.4, r * 0.97, 0);
    c.bezierCurveTo(r * 0.6, r * 0.42, -r * 0.6, r * 0.42, -r * 0.97, 0); fs(lk.hair, 5);
  }
  const lipc = lk.lips ? [196, 30, 54] : INK, wide = ex === 'laugh' || big;
  if (wide || talk > 0.15) {
    const hgt = r * (ex === 'evil' ? 0.22 : wide ? 0.42 : 0.12 + 0.3 * talk), wid = r * (ex === 'shock' ? 0.26 : ex === 'evil' ? 0.46 : 0.38);
    c.beginPath();
    if (ex === 'laugh' || ex === 'evil') { c.moveTo(-wid, my - r * 0.06); c.quadraticCurveTo(0, my + r * 0.02, wid, my - r * 0.06 - (ex === 'evil' ? r * 0.08 : 0)); c.quadraticCurveTo(wid * 0.75, my + hgt, 0, my + hgt); c.quadraticCurveTo(-wid * 0.75, my + hgt, -wid, my - r * 0.06); }
    else if (ex === 'sad' || ex === 'cry') c.ellipse(0, my + hgt * 0.2, wid * 0.8, hgt * 0.5, 0, 0, 2 * PI);
    else if (!big && ex !== 'angry' && ex !== 'scared') { const lift = ex === 'smug' ? r * 0.08 : 0; c.moveTo(-wid * 0.8, my - r * 0.02); c.quadraticCurveTo(0, my + r * 0.02, wid * 0.8, my - r * 0.02 - lift); c.quadraticCurveTo(wid * 0.6, my + hgt * 1.1, 0, my + hgt * 1.1); c.quadraticCurveTo(-wid * 0.6, my + hgt * 1.1, -wid * 0.8, my - r * 0.02); }  // smiling talk
    else c.ellipse(0, my + hgt * 0.15, wid * 0.75, hgt * 0.6, 0, 0, 2 * PI);
    fill(MOUTH); stroke(lk.lips ? lipc : INK, 5);
    if (ex === 'laugh') { c.save(); c.clip(); rect(-wid, my - r * 0.12, wid, my + hgt * 0.32, WHITE); c.restore(); }
    else if (hgt > r * 0.2) { c.save(); c.clip(); circ(0, my + hgt * 1.05, r * 0.16); fill([240, 110, 120]); c.restore(); }
  } else {
    c.beginPath();
    if (ex === 'evil') {
      c.moveTo(-r * 0.28, my + r * 0.02); c.quadraticCurveTo(r * 0.06, my + r * 0.16, r * 0.34, my - r * 0.16);
      c.moveTo(r * 0.3, my - r * 0.2); c.lineTo(r * 0.38, my - r * 0.1);
    } else if (ex === 'smile' || ex === 'smug') {
      const k = ex === 'smile' ? 0.3 : 0.2;
      c.moveTo(-r * 0.3, my - r * 0.04); c.quadraticCurveTo(r * (ex === 'smug' ? 0.05 : 0), my + r * k, r * 0.32, my - r * (ex === 'smug' ? 0.14 : 0.04));
    } else if (ex === 'sad' || ex === 'cry') { c.moveTo(-r * 0.26, my + r * 0.1); c.quadraticCurveTo(0, my - r * 0.14, r * 0.26, my + r * 0.1); }
    else if (ex === 'angry') { c.moveTo(-r * 0.26, my + r * 0.05); c.quadraticCurveTo(0, my - r * 0.04, r * 0.26, my + r * 0.05); }
    else { c.moveTo(-r * 0.17, my); c.quadraticCurveTo(0, my + r * 0.09, r * 0.17, my - r * 0.01); }
    stroke(SIL === 1 ? MOUTH : lipc, lk.lips ? 8 : 6.5);
  }
  if (ex === 'cry') for (const sx of [-1, 1]) {
    line(sx * r * 0.36, ey + r * 0.2, sx * r * 0.42, ey + r * 0.9, [120, 200, 255], 9, 210);
    const ph = (t * 2.2) % 1; circ(sx * r * (0.42 + ph * 0.06), ey + r * 0.25 + ph * r * 0.9, r * 0.075); fill([90, 180, 255]);
  }
  if (big || lk.sweat) { const ph = (t * 1.5) % 1; c.beginPath(); const sx = r * 0.95, sy = -r * 0.55 + ph * r * 0.5; c.moveTo(sx, sy - r * 0.14); c.quadraticCurveTo(sx + r * 0.1, sy, sx, sy + r * 0.06); c.quadraticCurveTo(sx - r * 0.1, sy, sx, sy - r * 0.14); fs([140, 210, 255], 4); }
  if (ex === 'angry') {
    c.save(); c.translate(r * 0.72, -r * 0.82);
    for (const a of [0, 90]) { c.save(); c.rotate((a + 45) * RAD); line(-r * 0.16, 0, -r * 0.04, 0, RED, 7); line(r * 0.04, 0, r * 0.16, 0, RED, 7); c.restore(); }
    c.restore();
  }
}

const HR = 98, TOP = -196, HEADY = TOP - HR * 0.84, LEGK = 1.22;  // adult build (~4 heads tall): head radius, shoulder line, head centre (relative to the hip), leg stretch
const feetOf = (p) => p.kneel ? 124 : p.sit || p.seat ? 150 : Math.max(p.lf[1], p.rf[1]) * LEGK;
const footT = (p, key) => p.kneel || p.sit || p.seat ? p[key] : [p[key][0], p[key][1] * LEGK];  // head radius, shoulder line, head centre (all relative to the hip)
function torsoPath(bw, top) {
  c.beginPath(); c.moveTo(-bw / 2 + 14, top); c.quadraticCurveTo(-bw / 2 - 4, top + 2, -bw / 2 - 2, top + 38);
  c.lineTo(-bw * 0.45, 14); c.quadraticCurveTo(0, 22, bw * 0.45, 14); c.lineTo(bw / 2 + 2, top + 38);
  c.quadraticCurveTo(bw / 2 + 4, top + 2, bw / 2 - 14, top); c.closePath();
}
const STAIN = [[0, 62, 44], [-24, 96, 34], [22, 112, 30], [-6, 142, 24], [30, 70, 22], [-34, 56, 20], [8, 30, 26]];
function stain(bw, top, w) {  // wet patch that spreads over the shirt and stays for the shot
  const g = ease(w.k / 0.9); if (g <= 0) return;
  c.save(); torsoPath(bw, top); c.clip(); c.beginPath();
  for (const [x, y, r] of STAIN) { c.moveTo(x + r * g, top + y); c.arc(x, top + y, r * g, 0, 2 * PI); }
  for (const [x, y, r] of STAIN) if (r > 25) { const L = 55 * ease((w.k - 0.3) / 1.2); c.moveTo(x + 6, top + y); c.arc(x, top + y + L, 6, 0, 2 * PI); c.rect(x - 6, top + y, 12, L); }
  fill(shade(w.col, 0.95), 215); c.restore();
}
function shoe(f, side, lk) {
  const sc = lk.shoes || [34, 30, 40], light = sc[0] + sc[1] + sc[2] > 450;
  c.save(); c.translate(f[0] + side * 10, f[1] - 4); c.scale(side, 1);
  c.beginPath(); c.moveTo(-30, 8); c.quadraticCurveTo(-32, -24, 0, -24); c.quadraticCurveTo(26, -24, 40, -6); c.quadraticCurveTo(50, 0, 48, 8); c.closePath(); fs(sc, 5);
  c.beginPath(); c.moveTo(14, -20); c.quadraticCurveTo(30, -14, 42, -2); stroke(shade(sc, 0.75), 4);
  rrp(-34, 4, 86, 16, 8); fs(light ? [70, 70, 84] : [236, 236, 240], 4);
  c.restore();
}
function seatBehind(kind) {  // chair or booth drawn behind a sitting actor
  if (kind === 'booth') { rrp(-130, -330, 260, 380, 60); fs([150, 30, 44]); rrp(-150, 20, 300, 40, 16); fs([120, 24, 36]); return; }
  rrp(-82, -250, 164, 40, 12); fs([120, 76, 46]); for (const x of [-74, 62]) { rrp(x, -230, 12, 250, 6); fs([120, 76, 46]); }
  rrp(-96, 16, 192, 26, 10); fs([140, 90, 54]); for (const x of [-84, 72]) { rrp(x, 40, 12, 112, 6); fs([110, 70, 42]); }
}
function torso(lk, bw, top, wet) {
  const o = lk.outfit, tc = lk.top;
  torsoPath(bw, top); fill(o === 'vest' ? lk.shirt : tc);
  if (wet) stain(bw, top, wet);
  torsoPath(bw, top); stroke(INK, OL);
  if (o === 'hoodie') {
    rrp(-bw * 0.32, top + 106, bw * 0.64, 54, 16); fs(shade(tc, 0.85), 4);
    line(-12, top + 18, -15, top + 78, WHITE, 5); line(12, top + 18, 15, top + 78, WHITE, 5);
  } else if (o === 'blazer' || o === 'suit') {
    poly([-24, top + 2, 0, top + 82, 24, top + 2]); fs(lk.shirt || WHITE, 4);
    if (lk.tie) { poly([-9, top + 8, 9, top + 8, 13, top + 96, 0, top + 116, -13, top + 96]); fs(lk.tie, 4); }
    for (const sx of [-1, 1]) { poly([sx * 24, top + 2, sx * 4, top + 84, sx * 30, top + 44, sx * 40, top + 6]); fs(shade(tc, 0.75), 4); }
    circ(-4, top + 122, 5); fill(INK); circ(-4, top + 152, 5); fill(INK);
  } else if (o === 'vest') {
    for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(sx * 18, top + 4); c.lineTo(sx * (bw / 2 - 4), top + 32); c.lineTo(sx * bw * 0.44, 13); c.lineTo(sx * 2, 20); c.lineTo(sx * 2, top + 86); c.closePath(); fs(tc, 4); }
    for (let i = 0; i < 3; i++) { circ(-10, top + 102 + i * 26, 4); fill(GOLD); }
  } else if (o === 'tee') { c.beginPath(); c.arc(0, top + 2, 22, 0.1 * PI, 0.9 * PI); stroke(shade(tc, 0.7), 5); }
  if (lk.bow) { poly([0, top + 12, -24, top - 2, -24, top + 26]); fs(INK, 3); poly([0, top + 12, 24, top - 2, 24, top + 26]); fs(INK, 3); }
  if (lk.chain) { c.beginPath(); c.arc(0, top + 6, 30, 0.15 * PI, 0.85 * PI); stroke(GOLD, 6); }
  if (lk.badge) { circ(-bw * 0.22, top + 52, 13); fs(GOLD, 3); }
  if (lk.tag) { rrp(bw * 0.06, top + 46, 48, 22, 5); fs(WHITE, 3); text(lk.tag, bw * 0.06 + 24, top + 63, 'black', 15, INK); }
}
function headPath(r) {  // round skull, slightly smaller jaw
  c.beginPath(); c.moveTo(-r, 0); c.arc(0, 0, r, PI, 2 * PI);
  c.bezierCurveTo(r, r * 0.56, r * 0.56, r * 0.93, 0, r * 0.93); c.bezierCurveTo(-r * 0.56, r * 0.93, -r, r * 0.56, -r, 0); c.closePath();
}
function drips(r, w) {
  const g = clamp01((w.k - 0.1) / 1.1); if (g <= 0) return;
  c.save(); headPath(r); c.clip(); c.beginPath();
  for (const [x, y0, L] of [[-0.62, -0.62, 0.95], [-0.08, -0.85, 0.7], [0.6, -0.55, 1.05], [0.25, -0.3, 0.5]]) {
    const y1 = r * (y0 + L * g); c.moveTo(r * x + r * 0.04, r * y0); c.lineTo(r * x + r * 0.04, y1); c.arc(r * x, y1, r * 0.075, 0, PI); c.lineTo(r * x - r * 0.04, r * y0);
  }
  fill(w.col, 225); c.restore();
}

function figure(x, g, s, look, pose, ex, t, talk, flip, prop, trem, o = {}) {
  if (LOOK === 'b') return figB(x, g, s, look, pose, ex, t, talk, flip, prop, trem, o);
  const lk = LOOKS[look] || LOOKS.me, bw = lk.bw || 100, p = Object.assign({}, pose), pants = lk.pants || [52, 58, 80], ph = o.ph || 0;
  if (flip) { for (const k of PK) p[k] = [-p[k][0], p[k][1]]; p.lean = -(p.lean || 0); p.tilt = -(p.tilt || 0); }
  const feetY = feetOf(p), turn = o.turn || 0;
  const X = x + (trem ? uni(-trem, trem) : 0), Y = g - feetY * s;
  if (SIL !== 2) { oval(X, g + 4, 120 * s, 20 * s); fill(INK, 70); }
  c.save(); c.translate(X, Y); c.scale(s, s);
  if (p.sit) {
    rrp(-95, -250, 40, 270, 16); fs([60, 52, 70]); rrp(-95, 8, 200, 34, 14); fs([60, 52, 70]);
    rect(-6, 40, 8, 120, [60, 60, 70]); line(-70, 130, 80, 130, [60, 60, 70], 12);
    for (const wx of [-70, 80]) { circ(wx, 140, 12); fill(INK); }
  }
  if (p.seat && o.seat !== false) seatBehind(o.seat);
  const dress = lk.outfit === 'dress';
  for (const [side, key] of [[-1, 'lf'], [1, 'rf']]) {
    const hp = [side * 26, 0];
    let [knee, foot] = p.sit ? ik(hp, p[key], 118, 118, side) : ik(hp, footT(p, key), 118 * LEGK, 118 * LEGK, -side);
    if (p.kneel) { knee = [side * 34, 112]; foot = [side * 40, 122]; }
    if (p.seat) { knee = [side * 44, 26]; foot = p[key]; }  // thighs point at the camera
    limb([hp, knee, foot], dress ? lk.skin : pants, dress ? 20 : 50);
    if (!dress) { const hm = at(knee, foot, 0.86); line(hm[0] - 22, hm[1], hm[0] + 22, hm[1], shade(pants, 0.72), 5); }
    shoe(foot, side, lk);
  }
  if (!dress) { rrp(-bw * 0.52, -20, bw * 1.04, 52, 22); fs(pants); line(0, 4, 0, 28, shade(pants, 0.7), 4); }
  const lean = (p.lean || 0) * RAD, cl = Math.cos(lean), sl = Math.sin(lean), top = TOP;
  const br = Math.sin(t * 2.3 + ph * 6.3), bx = 1 + br * 0.004, by = (1 + br * 0.008) * (p.bow ? 0.84 : 1);  // breathing; a bow foreshortens the torso
  c.save(); c.rotate(lean); c.scale(bx, by);
  rrp(-18, top - 40, 36, 52, 12); fs(lk.skin, 5);
  if (dress) { c.beginPath(); c.moveTo(-bw * 0.44, -10); c.lineTo(-bw * 0.95, 140); c.quadraticCurveTo(0, 165, bw * 0.95, 140); c.lineTo(bw * 0.44, -10); c.closePath(); fs(lk.top); }
  torso(lk, bw, top, o.wet);
  if (dress) line(-bw * 0.44, 4, bw * 0.44, 4, shade(lk.top, 0.7), 6);
  else if (lk.outfit !== 'blazer' && lk.outfit !== 'suit') line(-bw * 0.44, 10, bw * 0.44, 10, shade(pants, 0.7), 8);
  const hands = {}, long = lk.outfit === 'hoodie' || lk.outfit === 'blazer' || lk.outfit === 'suit', sleeve = lk.outfit === 'vest' ? lk.shirt : lk.top;
  for (const [side, key] of [[-1, 'lh'], [1, 'rh']]) {
    const sh = [side * (bw / 2 - 14), top + 26]; let tgt = o.close && !prop ? (p.gk === key ? p[key] : POSES.stand[key]) : p[key];
    if (lean) tgt = [tgt[0] * cl + tgt[1] * sl, -tgt[0] * sl + tgt[1] * cl];
    tgt = [tgt[0] / bx, tgt[1] / by];
    const [el, hd] = ik(sh, tgt, 96, 92, -side);
    if (long || lk.outfit === 'vest') { limb([sh, el, hd], sleeve, 28); line(at(el, hd, 0.86)[0], at(el, hd, 0.86)[1], at(el, hd, 0.9)[0], at(el, hd, 0.9)[1], shade(sleeve, 0.75), 26); }
    else { limb([el, hd], lk.skin, 22); limb([sh, el], sleeve, 32); }
    if (lk.watch && side < 0) { const w = at(el, hd, 0.8), ang = Math.atan2(hd[1] - el[1], hd[0] - el[0]); c.save(); c.translate(w[0], w[1]); c.rotate(ang); rrp(-7, -16, 14, 32, 4); fs(GOLD, 3); c.restore(); }
    circ(hd[0], hd[1], 17); fs(lk.skin, 5);
    const hx = hd[0] * bx, hy = hd[1] * by;
    hands[key] = [X + s * (hx * cl - hy * sl), Y + s * (hx * sl + hy * cl)];
  }
  const r = HR;
  if (lk.outfit === 'hoodie') { c.beginPath(); c.ellipse(0, top + 4, 56, 22, 0, PI, 2 * PI); fs(shade(lk.top, 0.8), 5); }
  const tilt = (p.tilt || 0) + 1.5 * Math.sin(t * 0.9 + ph * 4) + (talk > 0 ? 4 * Math.sin(t * 2.7 + ph * 5) : 0);
  c.save(); c.translate(0, HEADY); c.rotate(tilt * RAD);
  hairBack(lk, r);
  for (const sx of [-1, 1]) { if (turn * sx > 0.3) continue; const ex_ = sx * r * (0.96 - Math.abs(turn) * 0.1); circ(ex_, r * 0.12, r * 0.18); fs(lk.skin, 5); if (lk.earring) { circ(ex_, r * 0.34, r * 0.07); fs(GOLD, 3); } }
  headPath(r); fs(lk.skin, 7);
  c.save(); c.translate(turn * r * 0.15, 0); face(lk, r, p.bow ? 'bow' : ex, t, talk, ph, turn); c.restore();
  if (o.wet) drips(r, o.wet);
  c.save(); c.translate(turn * r * 0.05, 0); hairFront(lk, r); c.restore();
  c.restore(); c.restore(); c.restore();
  hands.mid = [(hands.lh[0] + hands.rh[0]) / 2, (hands.lh[1] + hands.rh[1]) / 2];
  if (prop) drawProp(prop, hands, s, t);
}

// ---------------------------------------------------------------- LAB looks: B = pure stick figure, C = neon silhouettes
function figB(x, g, s, look, pose, ex, t, talk, flip, prop, trem, o) {
  const lk = LOOKS[look] || LOOKS.me, p = Object.assign({}, pose), ph = o.ph || 0, turn = o.turn || 0, LW = 15;
  if (flip) { for (const k of PK) p[k] = [-p[k][0], p[k][1]]; p.lean = -(p.lean || 0); p.tilt = -(p.tilt || 0); }
  const feetY = feetOf(p);
  const X = x + (trem ? uni(-trem, trem) : 0), Y = g - feetY * s;
  oval(X, g + 4, 80 * s, 10 * s); fill(INK, 35);
  c.save(); c.translate(X, Y); c.scale(s, s);
  const bone = (pts, w = LW) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); stroke(INK, w); };
  if (p.seat || p.sit) { c.beginPath(); c.moveTo(-80, -190); c.lineTo(-80, 150); c.moveTo(-80, 30); c.lineTo(90, 30); c.moveTo(80, 30); c.lineTo(80, 150); stroke(INK, 8, 140); }
  for (const [side, key] of [[-1, 'lf'], [1, 'rf']]) {
    const hp = [side * 6, 0]; let [knee, foot] = p.sit ? ik(hp, p[key], 118, 118, side) : ik(hp, footT(p, key), 118 * LEGK, 118 * LEGK, -side);
    if (p.kneel) { knee = [side * 34, 112]; foot = [side * 40, 122]; }
    if (p.seat) { knee = [side * 44, 26]; foot = p[key]; }
    bone([hp, knee, foot]); bone([foot, [foot[0] + side * 24, foot[1] + 2]]);
  }
  const lean = (p.lean || 0) * RAD, cl = Math.cos(lean), sl = Math.sin(lean), br = Math.sin(t * 2.3 + ph * 6.3) * 3;
  const hands = {};
  c.save(); c.rotate(lean); c.translate(0, br);
  if (lk.outfit === 'dress') { c.beginPath(); c.moveTo(-14, TOP + 30); c.lineTo(-70, 40); c.quadraticCurveTo(0, 56, 70, 40); c.lineTo(14, TOP + 30); c.closePath(); fill(lk.top); stroke(INK, 8); }
  bone([[0, 0], [0, TOP - 8]]);
  for (const [side, key] of [[-1, 'lh'], [1, 'rh']]) {
    const sh = [0, TOP + 16]; let tgt = o.close && !prop ? (p.gk === key ? p[key] : POSES.stand[key]) : p[key];
    if (lean) tgt = [tgt[0] * cl + tgt[1] * sl, -tgt[0] * sl + tgt[1] * cl];
    const [el, hd] = ik(sh, tgt, 100, 96, -side); bone([sh, el, hd]); circ(hd[0], hd[1], 10); fill(INK);
    const hy = hd[1] + br; hands[key] = [X + s * (hd[0] * cl - hy * sl), Y + s * (hd[0] * sl + hy * cl)];
  }
  const r = HR * 0.9, tilt = (p.tilt || 0) + 2 * Math.sin(t * 0.9 + ph * 4) + (talk > 0 ? 4 * Math.sin(t * 2.7 + ph * 5) : 0);
  c.save(); c.translate(0, HEADY + 16); c.rotate(tilt * RAD);
  SIL = 3; hairBack(lk, r); SIL = 0;
  circ(0, 0, r); fill(PAPER); stroke(INK, LW);
  faceB(r, p.bow ? 'bow' : ex, t, talk, ph, turn, lk);
  SIL = 3; c.save(); c.translate(turn * r * 0.05, 0); hairFront(lk, r); c.restore(); SIL = 0;
  if (lk.earring) for (const sx of [-1, 1]) { if (turn * sx > 0.3) continue; circ(sx * r * 1.0, r * 0.5, r * 0.09); fill(LIPB); stroke(INK, 5); }  // adult cue, same as looks A and C
  c.restore(); c.restore(); c.restore();
  hands.mid = [(hands.lh[0] + hands.rh[0]) / 2, (hands.lh[1] + hands.rh[1]) / 2];
  if (prop) drawProp(prop, hands, s, t);
}
const LIPB = [214, 36, 70];  // look B's one accent colour (lipstick, earrings)
function faceB(r, ex, t, talk, ph, turn, lk = {}) {
  const [DX, DY] = dart(t, ph), big = ex === 'shock' || ex === 'scared', ox = turn * r * 0.2;
  const blink = ((t + ph * 3.1) % (2 + ph * 2) < 0.13 && !big) || ex === 'bow';
  for (const sx of [-1, 1]) {
    const x = ox + sx * r * 0.34, y = -r * 0.04;
    if (blink || ex === 'laugh') { c.beginPath(); c.moveTo(x - r * 0.12, y + r * 0.02); c.quadraticCurveTo(x, y - r * 0.1, x + r * 0.12, y + r * 0.02); stroke(INK, 8); }
    else {
      const er = r * (big ? 0.15 : 0.1); circ(x + DX * r * 0.05 + turn * r * 0.04, y + DY * r * 0.04, er); fill(INK);
      if (big) { circ(x + DX * r * 0.05 + turn * r * 0.04 - er * 0.35, y - er * 0.35, er * 0.3); fill(PAPER); }
      if (ex === 'smug' || ex === 'evil') line(x - r * 0.16, y - r * 0.05, x + r * 0.16, y - r * 0.05, INK, 9);
    }
    const by = y - r * 0.3; c.beginPath();
    if (ex === 'angry' || ex === 'evil') { c.moveTo(x - sx * r * 0.18, by + r * 0.1); c.lineTo(x + sx * r * 0.14, by - r * 0.06); }
    else if (ex === 'sad' || ex === 'cry' || ex === 'scared') { c.moveTo(x - sx * r * 0.16, by - r * 0.08); c.lineTo(x + sx * r * 0.14, by + r * 0.04); }
    else if (ex === 'shock') { c.moveTo(x - r * 0.15, by - r * 0.06); c.quadraticCurveTo(x, by - r * 0.2, x + r * 0.15, by - r * 0.06); }
    else if (ex === 'smug' && sx > 0) { c.moveTo(x - r * 0.15, by - r * 0.1); c.lineTo(x + r * 0.15, by - r * 0.04); }
    else { c.moveTo(x - r * 0.14, by); c.quadraticCurveTo(x, by - r * 0.06, x + r * 0.14, by); }
    stroke(INK, 8);
  }
  const my = r * 0.42, wide = ex === 'laugh' || ex === 'shock';
  c.beginPath();
  if (wide || talk > 0.12) {
    const w = r * (ex === 'shock' ? 0.16 : 0.2 + 0.08 * talk), h = r * (wide ? 0.26 : 0.05 + 0.24 * talk);
    if (ex === 'laugh' || ex === 'smile' || ex === 'smug') { c.moveTo(ox - w, my - h * 0.2); c.quadraticCurveTo(ox, my - h * 0.05, ox + w, my - h * 0.2); c.quadraticCurveTo(ox + w * 0.7, my + h, ox, my + h); c.quadraticCurveTo(ox - w * 0.7, my + h, ox - w, my - h * 0.2); }
    else c.ellipse(ox, my + h * 0.2, w * 0.8, h * 0.6 + 2, 0, 0, 2 * PI);
    fill(INK);
  } else {
    if (ex === 'smile' || ex === 'smug' || ex === 'evil') { c.moveTo(ox - r * 0.22, my - r * 0.04); c.quadraticCurveTo(ox, my + r * 0.16, ox + r * 0.24, my - r * (ex === 'smile' ? 0.04 : 0.12)); }
    else if (ex === 'sad' || ex === 'cry' || ex === 'scared') { c.moveTo(ox - r * 0.2, my + r * 0.08); c.quadraticCurveTo(ox, my - r * 0.1, ox + r * 0.2, my + r * 0.08); }
    else { c.moveTo(ox - r * 0.14, my); c.lineTo(ox + r * 0.14, my); }
    stroke(lk.lips ? LIPB : INK, lk.lips ? 10 : 8);
  }
  if (ex === 'cry') for (const sx of [-1, 1]) { const k = (t * 2.2 + sx * 0.3) % 1; circ(ox + sx * r * 0.36, r * 0.1 + k * r * 0.7, r * 0.06); fill([90, 170, 255]); }
  if (big) { const k = (t * 1.5) % 1, sx = r * 0.98, sy = -r * 0.5 + k * r * 0.4; c.beginPath(); c.moveTo(sx, sy - r * 0.13); c.quadraticCurveTo(sx + r * 0.09, sy, sx, sy + r * 0.05); c.quadraticCurveTo(sx - r * 0.09, sy, sx, sy - r * 0.13); fill([90, 170, 255]); }
}
function shoulderB(left) {
  const x = left ? 90 : 990;
  c.beginPath(); c.moveTo(x - 520, 2000); c.quadraticCurveTo(x, 1640, x + 520, 2000); c.closePath(); fill(INK, 225);
  circ(x, 1380, 230); fill(INK, 225);
}
function bgB(name) {
  rect(-400, 0, W + 400, H, PAPER);
  const ln = (pts, w = 6, a = 120) => { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); stroke(INK, w, a); };
  ln([-400, 1150, W + 400, 1150], 6, 150);
  if (name === 'street') {
    for (const [bx, bw, bh] of [[-200, 260, 620], [90, 220, 760], [330, 300, 540], [660, 240, 820], [930, 280, 600]]) {
      rrp(bx, 1150 - bh, bw, bh, 4); stroke(INK, 6, 90);
      for (let yy = 1150 - bh + 50; yy < 1080; yy += 90) for (let xx = bx + 30; xx < bx + bw - 40; xx += 70) { rrp(xx, yy, 30, 44, 3); stroke(INK, 4, 60); }
    }
    ln([880, 1150, 880, 560], 10, 170); ln([880, 560, 960, 560], 10, 170); circ(960, 580, 18); stroke(INK, 6, 170);
    circ(200, 260, 70); stroke(INK, 6, 110);
  } else if (name === 'restaurant' || name === 'party') {
    for (const wx of [70, 700]) { rrp(wx, 240, 310, 560, 150); stroke(INK, 7, 110); ln([wx + 155, 260, wx + 155, 800], 5, 80); ln([wx, 520, wx + 310, 520], 5, 80); }
    for (const lx of [300, 780]) { ln([lx, 0, lx, 330], 4, 130); c.beginPath(); c.moveTo(lx - 60, 400); c.lineTo(lx - 34, 330); c.lineTo(lx + 34, 330); c.lineTo(lx + 60, 400); c.closePath(); stroke(INK, 6, 150); }
    oval(540, 1040, 150, 26); stroke(INK, 6, 130); ln([440, 1052, 430, 1150], 6, 130); ln([640, 1052, 650, 1150], 6, 130);
    ln([540, 1014, 540, 970], 6, 130); c.beginPath(); c.moveTo(540, 958); c.quadraticCurveTo(552, 945, 540, 925); c.quadraticCurveTo(528, 945, 540, 958); fill([255, 150, 60]);
    rrp(445, 540, 190, 130, 6); stroke(INK, 5, 90);
  } else {
    rrp(140, 420, 260, 300, 8); stroke(INK, 7, 110); rrp(700, 520, 200, 630, 6); stroke(INK, 7, 110); circ(870, 850, 8); fill(INK, 110);
  }
}
const RIMS = { restaurant: [255, 150, 100], party: [255, 150, 100], street: [255, 120, 150] };
function bgC(name) {
  const lg = (y0, y1, stops, x0 = -400, x1 = W + 400) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), css(s))); c.fillStyle = g; c.fillRect(x0, y0, x1 - x0, y1 - y0); };
  const sky = (y0, y1) => lg(y0, y1, [[34, 12, 70], [150, 40, 110], [255, 120, 90], [255, 200, 130]]);
  const city = (y, seed, col) => { const R = rng(seed); c.beginPath(); c.moveTo(-400, y); let xx = -400; while (xx < W + 400) { const w = 40 + R() * 90, h = 60 + R() * 260; c.lineTo(xx, y - h); c.lineTo(xx + w, y - h); xx += w; } c.lineTo(W + 400, y); c.closePath(); c.fillStyle = css(col); c.fill(); };
  if (name === 'street') {
    sky(0, 1150); circ(540, 1010, 270); c.fillStyle = css([255, 222, 160]); c.fill();
    city(1150, 3, [70, 24, 70]); city(1150, 9, SILC);
    for (const lx of [120, 900]) { rect(lx - 9, 520, lx + 9, 1150, SILC); rrp(lx - 50, 500, 100, 34, 14); c.fillStyle = css(SILC); c.fill(); }
    lg(1150, H, [[40, 14, 40], [8, 6, 14]]);
    c.save(); c.translate(540, 1170); c.scale(1, 0.18); circ(0, 0, 420); c.fillStyle = css([255, 170, 120], 70); c.fill(); c.restore();
  } else if (name === 'restaurant' || name === 'party') {
    lg(0, 1150, [[16, 8, 26], [36, 14, 44]]);
    for (const wx of [40, 400, 760]) {
      c.save(); rrp(wx, 180, 280, 760, 140); c.clip(); sky(180, 940); city(940, wx, SILC); c.restore();
      rrp(wx, 180, 280, 760, 140); c.lineWidth = 14; c.strokeStyle = css(SILC); c.stroke(); rect(wx + 134, 180, wx + 146, 940, SILC); rect(wx, 560, wx + 280, 572, SILC);
    }
    lg(1150, H, [[34, 14, 40], [6, 4, 12]]);
    for (const tx of [180, 900]) { oval(tx, 1090, 130, 22); c.fillStyle = css(SILC); c.fill(); rect(tx - 10, 1090, tx + 10, 1150, SILC); rect(tx - 60, 1144, tx + 60, 1152, SILC); }
    for (const lx of [300, 780]) { rect(lx - 3, 0, lx + 3, 330, SILC); c.beginPath(); c.moveTo(lx - 70, 400); c.quadraticCurveTo(lx, 290, lx + 70, 400); c.closePath(); c.fillStyle = css(SILC); c.fill(); }
  } else {
    lg(0, 1150, [[30, 14, 50], [120, 40, 90]]); lg(1150, H, [[30, 12, 36], [6, 4, 12]]);
  }
}
function lightsC(name, t) {
  if (name === 'restaurant' || name === 'party') {
    for (const lx of [300, 780]) { glow(lx, 410, 40, 60, [255, 200, 130], 170); c.save(); c.translate(lx, 1300); c.scale(1, 0.25); glow(0, 0, 200, 120, [255, 170, 110], 50); c.restore(); }
    glow(540, 560, 380, 260, [255, 120, 90], 26 + 6 * Math.sin(t * 1.3));
  } else if (name === 'street') glow(540, 1010, 300, 240, [255, 180, 120], 60);
  else glow(540, 700, 300, 260, [255, 140, 120], 40);
}

// ---------------------------------------------------------------- props
const PROP_AT = { cake: 'mid', box: 'mid', phone: 'mid' };
function drawProp(prop, hands, s, t) {
  const name = typeof prop === 'string' ? prop : prop.k, [x, y] = hands[PROP_AT[name] || 'rh'];
  c.save(); c.translate(x, y); c.scale(s, s);
  if (name === 'cake') {
    rrp(-95, -70, 190, 70, 18); fs([255, 160, 196]); rrp(-105, -8, 210, 18, 8); fs(WHITE, 5);
    for (let i = -2; i < 3; i++) { circ(i * 36, -60, 9); fill(WHITE); }
    for (const i of [-1, 0, 1]) { rrp(i * 42 - 6, -118, 12, 48, 4); fs([120, 190, 255], 3); oval(i * 42, -132 - 2 * Math.sin(t * 18 + i), 9, 14); fill([255, 190, 40]); }
  } else if (name === 'box') {
    rrp(-110, -90, 220, 130, 6); fs([206, 150, 92]); line(-110, -60, 110, -60, INK, 4);
    line(-50, -90, -50, -150, [60, 150, 60], 8); circ(-62, -150, 16); fs([80, 190, 80], 4); circ(-38, -140, 16); fs([80, 190, 80], 4);
    rrp(20, -138, 52, 52, 8); fs(WHITE, 4);
  } else if (name === 'phone' || name === 'phone_r') {
    glow(0, -20, 70, 34, [120, 230, 255], 120);
    rrp(-34, -72, 68, 116, 14); fs([30, 30, 38], 5); rrp(-26, -62, 52, 94, 8); fill([150, 236, 255]);
  } else if (name === 'cup') {
    rrp(-26, -60, 52, 66, 8); fs(WHITE, 5); rect(-26, -42, 26, -22, [150, 90, 50]);
  } else if (name === 'cup_fall') {
    const k = (t * 3) % 1;
    c.save(); c.translate(30, 40 + k * 160); c.rotate((120 * k + 40) * RAD);
    c.beginPath(); c.moveTo(-28, -64); c.lineTo(28, -64); c.lineTo(6, -10); c.lineTo(-6, -10); c.closePath(); fs([230, 240, 255], 5);
    line(0, -10, 0, 24, INK, 5); c.restore();
    for (let i = 0; i < 6; i++) { circ(10 + i * 14 - 30, 60 + k * 100 + (i % 3) * 25, 11 - i); fs([150, 30, 60], 3); }
  } else if (name === 'contract') {
    c.rotate(-10 * RAD); rrp(-50, -150, 110, 140, 6); fs(WHITE, 5);
    for (let i = 0; i < 5; i++) line(-34, -126 + i * 20, 42, -126 + i * 20, [150, 150, 160], 5);
    c.beginPath(); c.moveTo(-30, -30); c.bezierCurveTo(-10, -55, 0, -10, 20, -36); c.lineTo(44, -30); stroke([40, 80, 200], 4);
  }
  c.restore();
}

// ---------------------------------------------------------------- moods, skies, city
const MOODS = {
  day: { sky: [[110, 184, 250], [206, 234, 255]], lit: 0, tint: null, itint: null },
  sunset: { sky: [[72, 52, 128], [255, 146, 96]], lit: 0.6, tint: [255, 214, 196], itint: [255, 236, 220] },
  night: { sky: [[8, 12, 38], [44, 50, 104]], lit: 1, tint: [168, 178, 236], itint: [236, 212, 186] },
  dawn: { sky: [[96, 112, 186], [255, 200, 176]], lit: 0.3, tint: [236, 222, 240], itint: [244, 236, 240] },
};
function sky(m, y0, y1) {
  grad(y0, y1, m.sky[0], m.sky[1]);
  if (m.lit > 0.8) { const R = rng(5); c.beginPath(); for (let i = 0; i < 70; i++) { const x = -300 + R() * 1700, y = y0 + R() * (y1 - y0) * 0.6; c.moveTo(x + 3, y); c.arc(x, y, 1.5 + R() * 2, 0, 2 * PI); } fill(WHITE, 200); circ(860, y0 + 140, 46); fill([255, 246, 214]); circ(842, y0 + 128, 46); fill(m.sky[0], 200); }
}
const skylines = new Map();
function skyline(y, col, seed, lit, o = {}) {
  const key = y + ',' + seed + ',' + !!lit + ',' + (o.min || 0); let sk = skylines.get(key);
  if (!sk) {
    const R = rng(seed * 7919 + 1), ri = (a, b) => a + Math.floor(R() * (b - a + 1)), b = [], w = [];
    for (let x = -300; x < W + 300;) {
      const bw = ri(o.wmin || 90, o.wmax || 170), bh = ri(o.min || 160, o.max || 460); b.push(x, y - bh, bw, bh + 4);
      if (lit) for (let wy = y - bh + 24; wy < y - 20; wy += 40) for (let wx = x + 14; wx < x + bw - 22; wx += 28) if (R() < 0.5) w.push(wx, wy);
      x += bw + ri(4, 16);
    }
    skylines.set(key, sk = { b, w });
  }
  c.beginPath(); for (let i = 0; i < sk.b.length; i += 4) c.rect(sk.b[i], sk.b[i + 1], sk.b[i + 2], sk.b[i + 3]); fill(col);
  if (o.ol) stroke(INK, o.ol);
  if (lit) { c.beginPath(); for (let i = 0; i < sk.w.length; i += 2) c.rect(sk.w[i], sk.w[i + 1], 12, 18); fill(lit); }
}
function city(m, y) {  // far Manhattan skyline with a spire, lit by mood
  const n = m.lit > 0.4, far = mix(m.sky[1], m.sky[0], 0.5), mid = mix(m.sky[0], INK, n ? 0.55 : 0.25);
  skyline(y, mix(far, WHITE, n ? 0 : 0.15), 3, null, { min: 200, max: 560 });
  c.beginPath(); c.moveTo(560, y - 700); c.lineTo(574, y - 560); c.lineTo(600, y - 560); c.lineTo(604, y - 470); c.lineTo(640, y - 470); c.lineTo(648, y); c.lineTo(500, y); c.lineTo(508, y - 470); c.lineTo(546, y - 470); c.lineTo(550, y - 560); c.lineTo(560, y - 560); c.closePath(); fill(mix(far, INK, 0.2));
  skyline(y + 6, mid, 9, n ? [255, 214, 120] : null, { min: 140, max: 380, ol: 4 });
}
function win(x, y, w, h, m, arch, frame = [40, 30, 30]) {
  const path = () => { if (arch) { c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + w / 2); c.arc(x + w / 2, y + w / 2, w / 2, PI, 2 * PI); c.lineTo(x + w, y + h); c.closePath(); } else rrp(x, y, w, h, 8); };
  c.save(); path(); c.clip(); sky(m, y, y + h); c.translate(x - 200, 0); city(m, y + h); c.restore();
  path(); stroke(frame, 14); path(); stroke(INK, OL);
  line(x + w / 2, y + (arch ? 0 : 0), x + w / 2, y + h, frame, 10); line(x, y + h * 0.55, x + w, y + h * 0.55, frame, 10);
}
const floorPlanks = (y, col, gap = 70) => { rect(-300, y, W + 300, H, col); c.beginPath(); for (let yy = y + 30; yy < H; yy += gap * (0.6 + (yy - y) / 900)) { c.moveTo(-300, yy); c.lineTo(W + 300, yy); } stroke(shade(col, 0.8), 4); line(-300, y, W + 300, y, INK, OL); };
function lamp(x, y, col) { line(x, -40, x, y - 40, INK, 4); c.beginPath(); c.moveTo(x - 50, y); c.quadraticCurveTo(x, y - 80, x + 50, y); c.closePath(); fs(col); }
function plant(x, y, s = 1) {
  rrp(x - 50 * s, y - 90 * s, 100 * s, 90 * s, 14); fs([196, 96, 70]);
  for (const a of [-50, -22, 8, 34, 58]) { c.save(); c.translate(x, y - 86 * s); c.rotate(a * RAD); oval(0, -80 * s, 22 * s, 80 * s); fs([70, 160, 90], 5); c.restore(); }
}
const BALLOON = [[255, 80, 100], [255, 200, 40], [80, 190, 255], [150, 220, 80], [190, 110, 240]];

// ---------------------------------------------------------------- backgrounds: draw = static (cached), dyn = animated, lights = additive glows
function restaurant(m, party) {
  grad(0, 900, [86, 46, 38], [52, 28, 26], -300, W + 300);
  c.beginPath(); for (let x = -260; x < W + 300; x += 110) { c.moveTo(x, 0); c.lineTo(x, 640); } stroke([40, 20, 20], 6, 120);
  for (const x of [60, 410, 760]) win(x, 110, 260, 460, m, true, [150, 112, 60]);
  rect(-300, 610, W + 300, 640, [130, 90, 50]); line(-300, 610, W + 300, 610, INK, OL); line(-300, 640, W + 300, 640, INK, OL);
  floorPlanks(900, [96, 56, 40]);
  rrp(-300, -60, 230, 760, 10); fs([40, 24, 24]);                        // bar back shelf, left
  for (let r = 0; r < 4; r++) for (let i = 0; i < 5; i++) { const bx = -276 + i * 40, by = 120 + r * 130; rrp(bx, by, 22, 70, 6); fs([[120, 200, 120], [220, 160, 60], [170, 60, 70], [230, 220, 200]][(i + r) % 4], 3); }
  for (let r = 0; r < 4; r++) line(-290, 196 + r * 130, -80, 196 + r * 130, [150, 112, 60], 8);
  rrp(-310, 690, 300, 220, 10); fs([96, 56, 40]); rect(-310, 690, -10, 712, [150, 112, 60]);   // bar counter
  for (const bx of [-20, 335, 690, 1045]) {                              // red leather booths with silhouette diners
    rrp(bx - 150, 650, 300, 250, 40); fs([150, 30, 44]);
    c.beginPath(); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { c.moveTo(bx - 105 + i * 70 + 5, 700 + j * 60); c.arc(bx - 105 + i * 70, 700 + j * 60, 5, 0, 2 * PI); } fill([90, 14, 26]);
    if (bx !== 335) for (const dx of [-60, 70]) { circ(bx + dx, 720, 36); fill([96, 26, 40]); rrp(bx + dx - 56, 748, 112, 120, 50); fill([96, 26, 40]); }
  }
  for (const tx of [160, 515, 870]) {                                    // white-cloth tables
    oval(tx, 860, 140, 30); fs([248, 244, 236]); c.beginPath(); c.moveTo(tx - 140, 860); c.lineTo(tx - 132, 935); c.quadraticCurveTo(tx, 950, tx + 132, 935); c.lineTo(tx + 140, 860); fs([238, 232, 222]); oval(tx, 860, 140, 30); fs([248, 244, 236]);
    rrp(tx - 9, 810, 18, 46, 4); fs([250, 240, 220], 3); c.beginPath(); c.moveTo(tx + 50, 856); c.lineTo(tx + 38, 816); c.lineTo(tx + 62, 816); c.closePath(); fs([230, 240, 255], 3);
  }
  for (const x of [365, 715, 1110]) { rrp(x - 16, 300, 32, 60, 8); fs(GOLD, 4); c.beginPath(); c.moveTo(x - 30, 300); c.lineTo(x + 30, 300); c.lineTo(x + 20, 260); c.lineTo(x - 20, 260); c.closePath(); fs([255, 226, 160], 4); }
  for (const x of [300, 780]) lamp(x, 60, GOLD);
  if (party) {  // one tasteful banner across the middle window
    line(420, 70, 660, 70, GOLD, 4); c.beginPath(); c.moveTo(430, 72); c.quadraticCurveTo(540, 120, 650, 72); c.lineTo(640, 132); c.quadraticCurveTo(540, 176, 440, 132); c.closePath(); fs([250, 240, 220], 5);
    text('Happy Birthday', 540, 140, 'black', 30, [150, 30, 50]);
  }
}
const candles = [160, 515, 870];
const BG = {
  party: { mood: 'night', in: 1, draw: restaurant, dyn: restDyn, lights: restLights },
  restaurant: { mood: 'night', in: 1, draw: restaurant, dyn: restDyn, lights: restLights },
  street: { mood: 'night', draw: street, dyn: streetDyn, lights: (t, m) => { if (m.lit > 0.2) { glow(840, 520, 90, 60, [255, 210, 130], 150); glow(840, 1060, 260, 120, [255, 200, 120], 50); glow(250, 840, 130, 70, [255, 90, 140], 70); } } },
  park: { mood: 'day', draw: park, lights: (t, m) => { if (m.lit > 0.2) { glow(820, 470, 80, 60, [255, 220, 150], 160); oval(820, 1010, 260, 60); c.fillStyle = css([255, 210, 140], 40 * m.lit); c.fill(); } } },
  kitchen: { mood: 'day', in: 1, draw: kitchenHome, lights: (t, m) => glow(540, 120, 120, 120, [255, 236, 190], 60) },
  kitchen_pro: { mood: 'night', in: 1, draw: kitchenPro, dyn: (t) => { for (const x of [170, 330]) { const f = 1 + 0.15 * Math.sin(t * 20 + x); c.beginPath(); c.moveTo(x - 30, 790); c.quadraticCurveTo(x - 30, 790 - 40 * f, x, 790 - 70 * f); c.quadraticCurveTo(x + 30, 790 - 40 * f, x + 30, 790); c.closePath(); fs([255, 140, 40], 4); } },
    lights: (t) => { for (const x of [170, 330]) glow(x, 760, 50, 50, [255, 150, 60], 110 + 30 * Math.sin(t * 17 + x)); for (const x of [270, 810]) glow(x, 120, 90, 90, [255, 240, 200], 70); } },
  store: { mood: 'night', in: 1, draw: store, lights: (t) => { glow(870, 330, 60, 40, [255, 60, 100], 120 + 40 * Math.sin(t * 6)); for (const x of [200, 540, 880]) glow(x, 60, 120, 80, [220, 250, 255], 70); } },
  gym: { mood: 'day', in: 1, draw: gym, lights: () => { for (const x of [180, 540, 900]) glow(x, 40, 140, 90, [255, 252, 230], 60); } },
  bedroom: { mood: 'night', in: 1, draw: bedroom, lights: (t, m) => { glow(900, 740, 70, 90, [255, 214, 140], 140); for (let i = 0; i < 9; i++) glow(110 + i * 110, 92 + 22 * Math.sin(i * 1.3), 10, 16, BALLOON[i % 5], 150 + 60 * Math.sin(t * 3 + i)); } },
  house: { mood: 'sunset', draw: house, lights: (t, m) => { if (m.lit > 0.2) { for (const [x, y] of [[420, 690], [660, 690], [540, 520]]) glow(x, y, 60, 50, [255, 214, 130], 90 * m.lit); glow(960, 620, 60, 40, [255, 220, 150], 140 * m.lit); } } },
  office: { mood: 'day', in: 1, draw: (m) => office(m, false), lights: () => {} },
};
function restDyn(t) {
  for (const x of candles) { const f = 1 + 0.18 * Math.sin(t * 13 + x) + 0.08 * Math.sin(t * 31 + x); oval(x, 798 - 4 * f, 7, 13 * f); fill([255, 200, 70]); }
}
function restLights(t) {
  for (const x of candles) glow(x, 800, 40, 50, [255, 180, 80], 120 + 30 * Math.sin(t * 13 + x));
  for (const x of [365, 715, 1110]) glow(x, 300, 60, 60, [255, 210, 130], 120);
  for (const x of [300, 780]) { glow(x, 80, 60, 70, [255, 220, 150], 110); glow(x, 1380, 160, 140, [255, 200, 120], 26); }
  glow(-180, 300, 140, 120, [255, 170, 80], 50);
  for (const x of candles) { c.save(); c.translate(x, 862); c.scale(1, 0.28); glow(0, 0, 110, 70, [255, 196, 110], 70); c.restore(); }
}
function street(m) {
  sky(m, 0, 1000); c.save(); c.translate(0, 0); city(m, 700); c.restore();
  const n = m.lit > 0.4, litc = n ? [255, 214, 120] : [150, 200, 240];
  [[-300, 220, [150, 70, 56]], [-30, 300, [124, 90, 70]], [300, 260, [168, 92, 70]], [590, 240, [110, 72, 60]], [860, 300, [146, 80, 60]]].forEach(([x, top, col], k) => {
    rect(x, top, x + 280, 1004, col); rect(x, top, x + 280, 1004, INK, 0); c.beginPath(); c.rect(x, top, 280, 704); stroke(INK, OL);
    rect(x - 6, top - 20, x + 286, top, shade(col, 0.7)); c.beginPath(); c.rect(x - 6, top - 20, 292, 20); stroke(INK, 5);
    for (let wy = top + 40; wy < 760; wy += 130) for (const wx of [x + 34, x + 160]) { rrp(wx, wy, 86, 96, 4); fs((wx + wy + k) % 3 && n ? litc : mix(m.sky[1], INK, 0.3), 5); line(wx + 43, wy, wx + 43, wy + 96, INK, 4); }
    if (k % 2) { c.beginPath(); for (let wy = top + 140; wy < 760; wy += 130) { c.rect(x + 20, wy, 240, 8); c.moveTo(x + 30, wy + 8); c.lineTo(x + 250, wy + 122); } stroke([30, 30, 36], 5); }
  });
  rrp(150, 790, 380, 210, 6); fs([30, 34, 40]); rrp(170, 810, 340, 190, 4); fill(n ? [255, 220, 150] : [180, 210, 230]);
  c.beginPath(); c.moveTo(130, 790); c.lineTo(550, 790); c.lineTo(520, 730); c.lineTo(160, 730); c.closePath(); fs([30, 120, 70]);
  for (let i = 0; i < 6; i++) { poly([160 + i * 60, 730, 190 + i * 60, 730, 196 + i * 60, 790, 166 + i * 60, 790]); fill(WHITE); }
  rrp(170, 840, 160, 56, 12); fs([30, 20, 40], 4); text('OPEN', 250, 884, 'black', 38, [255, 90, 150]);
  rect(-300, 1000, W + 300, 1090, [168, 170, 180]); line(-300, 1000, W + 300, 1000, INK, OL); rect(-300, 1080, W + 300, 1096, [110, 112, 122]);
  rect(-300, 1096, W + 300, H, [52, 56, 70]); c.beginPath(); for (let x = -300; x < W + 300; x += 200) c.rect(x, 1500, 110, 14); fill([250, 210, 60]);
  rect(830, 480, 850, 1004, [30, 32, 40]); line(840, 490, 780, 480, [30, 32, 40], 14); circ(840, 500, 30); fs([255, 236, 170]);
  for (const [px, pw] of [[100, 160], [640, 220]]) { oval(px, 1300, pw, 24); fill(mix([52, 56, 70], [255, 214, 140], n ? 0.25 : 0.1)); }
}
function cab(x, y) {
  rrp(x - 170, y - 60, 340, 70, 20); fs([250, 200, 30]);
  c.beginPath(); c.moveTo(x - 100, y - 60); c.lineTo(x - 70, y - 120); c.lineTo(x + 70, y - 120); c.lineTo(x + 110, y - 60); c.closePath(); fs([250, 200, 30]);
  poly([x - 84, y - 64, x - 60, y - 110, x - 6, y - 110, x - 6, y - 64]); fs([60, 80, 110], 4); poly([x + 6, y - 64, x + 6, y - 110, x + 62, y - 110, x + 92, y - 64]); fs([60, 80, 110], 4);
  rrp(x - 30, y - 140, 60, 22, 5); fs(WHITE, 4); text('TAXI', x, y - 122, 'black', 15, INK);
  line(x - 170, y - 28, x + 170, y - 28, INK, 4); for (const wx of [-100, 100]) { circ(x + wx, y + 10, 34); fs([30, 30, 36]); circ(x + wx, y + 10, 14); fill([170, 170, 180]); }
  glow(x + 170, y - 30, 20, 30, [255, 240, 200], 200);
}
function streetDyn(t) { const k = (t * 0.18) % 1; cab(lerp(-500, 1600, k), 1240); cab(lerp(1700, -600, (t * 0.12 + 0.5) % 1), 1180); }
function park(m) {
  sky(m, 0, 900); c.save(); c.translate(-120, 0); city(m, 640); c.restore();
  const g1 = mix([110, 190, 90], m.sky[0], m.lit * 0.35), g2 = shade(g1, 0.82);
  c.beginPath(); c.moveTo(-300, 760); c.quadraticCurveTo(300, 640, 900, 740); c.lineTo(1400, 720); c.lineTo(1400, H); c.lineTo(-300, H); c.closePath(); fs(g2);
  for (const [x, y, r] of [[-120, 560, 160], [80, 520, 150], [980, 520, 170], [1200, 560, 160], [300, 600, 110], [700, 620, 100]]) {
    rect(x - 16, y + r * 0.4, x + 16, y + r * 1.4, [100, 70, 46]); c.beginPath(); c.rect(x - 16, y + r * 0.4, 32, r); stroke(INK, 5);
    c.beginPath(); for (const [dx, dy, rr] of [[0, 0, 1], [-0.6, 0.3, 0.7], [0.6, 0.3, 0.7], [0, -0.4, 0.7]]) { c.moveTo(x + dx * r + rr * r, y + dy * r); c.arc(x + dx * r, y + dy * r, rr * r, 0, 2 * PI); }
    fill(shade(g1, 0.75)); stroke(INK, OL);
  }
  rect(-300, 880, W + 300, H, g1); line(-300, 880, W + 300, 880, INK, OL);
  c.beginPath(); c.moveTo(250, H); c.bezierCurveTo(330, 1300, 640, 1100, 560, 880); c.lineTo(640, 880); c.bezierCurveTo(760, 1100, 640, 1400, 900, H); c.closePath(); fs([226, 206, 170]);
  for (const bx of [-180, 1050]) { oval(bx, 900, 120, 60); fs(shade(g1, 0.85)); }
  rrp(80, 960, 260, 22, 6); fs([140, 92, 60]); rrp(80, 910, 260, 18, 6); fs([140, 92, 60]); for (const lx of [100, 320]) line(lx, 982, lx, 1040, INK, 8);
  rect(812, 480, 828, 1010, [30, 34, 40]); c.beginPath(); c.moveTo(790, 480); c.lineTo(850, 480); c.lineTo(840, 440); c.lineTo(800, 440); c.closePath(); fs([30, 34, 40]); circ(820, 470, 16); fill([255, 240, 190]);
}
function kitchenHome(m) {
  grad(0, 900, [250, 240, 222], [238, 226, 204], -300, W + 300);
  win(380, 200, 320, 300, m, false, WHITE);
  for (const [x, w] of [[-260, 600], [740, 600]]) { rrp(x, 120, w, 260, 10); fs([236, 228, 214]); for (let i = 0; i < w / 150; i++) { rrp(x + 12 + i * 150, 140, 126, 220, 8); stroke(INK, 4); circ(x + 120 + i * 150, 250, 6); fill(INK); } }
  c.beginPath(); for (let y = 560; y < 800; y += 40) for (let x = -300; x < W + 300; x += 60) c.rect(x + ((y / 40) % 2) * 30, y, 58, 38); fill([210, 228, 236]); stroke(WHITE, 3);
  rrp(-300, 790, 1060, 130, 8); fs([200, 150, 100]); rect(-300, 780, 760, 800, [90, 90, 104]); line(-300, 780, 760, 780, INK, OL);
  rrp(120, 700, 160, 80, 30); fs([220, 226, 236]); line(200, 700, 200, 650, INK, 8); line(200, 650, 240, 650, INK, 8);
  for (const x of [-120, 0]) { oval(x, 772, 50, 12); fs([40, 40, 48]); }
  rrp(800, 330, 260, 590, 20); fs([236, 240, 246]); line(800, 560, 1060, 560, INK, OL); line(830, 400, 830, 500, INK, 8); line(830, 600, 830, 720, INK, 8);
  c.beginPath(); for (let y = 920; y < H; y += 90) for (let x = -300; x < W + 300; x += 90) if (((x + 300) / 90 + (y - 920) / 90) % 2 < 1) c.rect(x, y, 90, 90); rect(-300, 920, W + 300, H, [232, 214, 186]); fill([206, 180, 146]); line(-300, 920, W + 300, 920, INK, OL);
  lamp(540, 90, [250, 120, 90]);
}
function kitchenPro(m) {
  grad(0, 900, [214, 220, 226], [190, 198, 206], -300, W + 300);
  c.beginPath(); for (let y = 0; y < 760; y += 36) for (let x = -300; x < W + 300; x += 72) c.rect(x + ((y / 36) % 2) * 36, y, 70, 34); fill([236, 240, 242]); stroke([200, 206, 212], 2);
  rrp(40, 100, 420, 200, 8); fs([170, 178, 188]); poly([0, 300, 500, 300, 460, 360, 40, 360]); fs([150, 158, 168]);
  line(560, 140, 1040, 140, [120, 124, 130], 10);
  for (let i = 0; i < 6; i++) { const x = 600 + i * 78; line(x, 140, x, 190 + (i % 2) * 30, INK, 4); circ(x, 230 + (i % 2) * 30, 36 - (i % 3) * 6); fs([100, 104, 112]); }
  line(560, 360, 1040, 360, [150, 150, 158], 8); for (let i = 0; i < 6; i++) { rrp(580 + i * 76, 362, 54, 70, 2); fs([255, 252, 236], 3); for (let j = 0; j < 3; j++) line(590 + i * 76, 384 + j * 14, 624 + i * 76, 384 + j * 14, [160, 160, 170], 3); }
  rrp(-300, 790, W + 600, 130, 6); fs([196, 202, 210]); rect(-300, 780, W + 300, 800, [150, 156, 166]); line(-300, 780, W + 300, 780, INK, OL);
  for (const x of [170, 330]) { oval(x, 790, 60, 14); fs([40, 40, 48]); }
  rrp(560, 700, 140, 84, 10); fs([150, 156, 166]); rrp(760, 680, 100, 100, 12); fs([170, 174, 182]);
  rect(-300, 920, W + 300, H, [150, 60, 46]); c.beginPath(); for (let y = 920; y < H; y += 80) { c.moveTo(-300, y); c.lineTo(W + 300, y); } for (let x = -300; x < W + 300; x += 80) { c.moveTo(x, 920); c.lineTo(x, H); } stroke([120, 44, 34], 4); line(-300, 920, W + 300, 920, INK, OL);
  for (const x of [270, 810]) lamp(x, 70, [200, 206, 214]);
}
function store(m) {
  grad(0, 900, [236, 240, 236], [214, 222, 216], -300, W + 300);
  for (let r = 0; r < 4; r++) {
    rect(-300, 150 + r * 150, 640, 160 + r * 150, [150, 150, 160]); line(-300, 160 + r * 150, 640, 160 + r * 150, INK, 4);
    for (let i = 0; i < 22; i++) { const x = -290 + i * 42, h = 60 + ((i * 7 + r * 3) % 4) * 14; rrp(x, 150 + r * 150 - h, 36, h, 5); fs(BALLOON[(i + r) % 5], 3); }
  }
  rrp(700, 140, 360, 360, 10); fs([40, 40, 50]); text('LOTTO', 880, 210, 'anton', 64, GOLD);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { rrp(724 + i * 84, 240 + j * 120, 72, 104, 6); fs([[255, 90, 120], [90, 200, 255], [255, 210, 60], [150, 230, 90]][(i + j) % 4], 3); text('$' + (j ? 5 : 2), 760 + i * 84, 310 + j * 120, 'black', 26, INK); }
  rrp(800, 300, 140, 60, 10); c.globalAlpha = 0; c.globalAlpha = 1;
  rrp(780, 300, 180, 66, 14); fs([30, 20, 40], 4); text('OPEN', 870, 350, 'black', 42, [255, 70, 110]);
  rrp(-320, 700, W + 640, 220, 8); fs([200, 64, 50]); rect(-320, 700, W + 320, 730, [236, 236, 240]); line(-320, 730, W + 320, 730, INK, OL);
  rrp(600, 580, 200, 130, 10); fs([60, 64, 76]); rrp(620, 594, 160, 70, 6); fill([120, 230, 160]); text('$0.00', 700, 642, 'black', 30, INK);
  rrp(300, 620, 160, 90, 8); fs([240, 230, 200]); for (let i = 0; i < 4; i++) { rrp(312 + i * 36, 600, 30, 40, 4); fs(BALLOON[i], 3); }
  rect(-300, 920, W + 300, H, [220, 224, 228]); c.beginPath(); for (let x = -300; x < W + 300; x += 120) { c.moveTo(x, 920); c.lineTo(x * 1.4 - 216, H); } stroke([196, 200, 206], 4); line(-300, 920, W + 300, 920, INK, OL);
  for (const x of [200, 540, 880]) { rrp(x - 140, 20, 280, 26, 10); fs([250, 255, 255], 4); }
}
function gym(m) {
  grad(0, 900, [200, 204, 214], [176, 184, 196], -300, W + 300);
  rrp(330, 60, 420, 150, 10); fs([30, 30, 36]); text('HOME 42', 440, 150, 'anton', 52, [255, 80, 70]); text('GUEST 38', 640, 150, 'anton', 52, [255, 190, 50]);
  for (const [x, col, t] of [[-200, [200, 40, 50], 'GO TIGERS'], [880, [40, 80, 200], 'STATE CHAMPS']]) { poly([x, 40, x + 300, 40, x + 300, 180, x + 150, 230, x, 180]); fs(col); text(t, x + 150, 140, 'anton', 40, WHITE); }
  const R = rng(11), skins = [SK.a, SK.b, SK.c, SK.d, SK.e], tops = [[200, 40, 50], [250, 250, 250], [40, 80, 200], [250, 200, 40], [60, 60, 70]];
  for (let r = 0; r < 6; r++) {
    const y = 330 + r * 90;
    for (let x = -280 + (r % 2) * 22; x < W + 280; x += 46) { const tc = tops[(R() * 5) | 0]; rrp(x - 20, y - 12, 40, 44, 14); fs(tc, 3); circ(x, y - 26, 16); fs(skins[(R() * 5) | 0], 3); circ(x, y - 36, 12); fill([[40, 30, 26], [200, 150, 70], [30, 26, 26], [140, 70, 40]][(R() * 4) | 0]); }
    rect(-300, y + 30, W + 300, y + 52, [170, 120, 70]); line(-300, y + 30, W + 300, y + 30, INK, 4); line(-300, y + 52, W + 300, y + 52, INK, 4);
  }
  rect(-300, 880, W + 300, H, [222, 176, 110]); c.beginPath(); for (let x = -300; x < W + 300; x += 46) { c.moveTo(x, 880); c.lineTo((x - 540) * 1.6 + 540, H); } stroke([200, 154, 92], 3);
  c.beginPath(); c.ellipse(540, 1300, 360, 120, 0, 0, 2 * PI); stroke([200, 40, 50], 10); line(-300, 1300, W + 300, 1300, [200, 40, 50], 8); line(-300, 880, W + 300, 880, INK, OL);
}
function bedroom(m) {
  grad(0, 900, [120, 120, 190], [96, 98, 168], -300, W + 300);
  win(110, 220, 300, 340, m, false, WHITE);
  for (const [x, y, w, h, col, ch] of [[520, 220, 170, 230, [255, 90, 120], '★'], [720, 260, 150, 200, [60, 200, 200], '♪'], [-200, 260, 180, 240, [250, 200, 60], '☺']]) { c.save(); c.translate(x + w / 2, y + h / 2); c.rotate((x % 7 - 3) * RAD); rrp(-w / 2, -h / 2, w, h, 6); fs(col); text(ch, 0, 30, 'black', 90, WHITE); c.restore(); }
  c.beginPath(); c.moveTo(60, 80); for (let i = 0; i < 9; i++) c.quadraticCurveTo(110 + i * 110 - 55, 120, 110 + i * 110, 92 + 22 * Math.sin(i * 1.3)); stroke(INK, 3);
  for (let i = 0; i < 9; i++) { circ(110 + i * 110, 92 + 22 * Math.sin(i * 1.3), 10); fs(BALLOON[i % 5], 3); }
  floorPlanks(900, [150, 106, 80]);
  oval(540, 1100, 380, 90); fs([200, 120, 160]);
  rrp(-300, 640, 560, 300, 30); fs([110, 76, 60]); rrp(-300, 760, 600, 170, 30); fs([90, 120, 210]); rrp(-260, 700, 200, 90, 30); fs(WHITE);
  rrp(780, 760, 300, 160, 8); fs([170, 120, 80]); c.beginPath(); c.moveTo(860, 760); c.lineTo(880, 660); fs([60, 60, 70]); line(880, 760, 880, 690, INK, 8); c.beginPath(); c.moveTo(850, 700); c.lineTo(950, 700); c.lineTo(920, 640); c.lineTo(870, 640); c.closePath(); fs([255, 220, 150]);
}
function house(m) {
  sky(m, 0, 980);
  for (const [x, y, r] of [[-150, 760, 180], [1180, 780, 190]]) { rect(x - 20, y, x + 20, y + 240, [100, 70, 46]); c.beginPath(); c.rect(x - 20, y, 40, 240); stroke(INK, 5); c.beginPath(); for (const [dx, dy, rr] of [[0, -40, 1], [-0.6, 0.2, 0.7], [0.6, 0.2, 0.7]]) { c.moveTo(x + dx * r + rr * r, y + dy); c.arc(x + dx * r, y + dy, rr * r, 0, 2 * PI); } fs(mix([80, 150, 80], m.sky[0], m.lit * 0.3)); }
  const wall = mix([236, 226, 206], m.sky[1], 0.15), n = m.lit > 0.3;
  rect(200, 560, 880, 980, wall); c.beginPath(); c.rect(200, 560, 680, 420); stroke(INK, OL);
  poly([150, 580, 540, 300, 930, 580]); fs([150, 70, 60]); rect(700, 330, 760, 460, [130, 80, 70]); c.beginPath(); c.rect(700, 330, 60, 130); stroke(INK, OL);
  for (const [x, y] of [[360, 640], [600, 640]]) { rrp(x, y, 120, 110, 4); fs(n ? [255, 214, 130] : [170, 210, 236]); line(x + 60, y, x + 60, y + 110, INK, 5); line(x, y + 55, x + 120, y + 55, INK, 5); rect(x - 16, y, x, y + 110, [60, 90, 140]); rect(x + 120, y, x + 136, y + 110, [60, 90, 140]); }
  rrp(500, 470, 80, 90, 40); fs(n ? [255, 214, 130] : [170, 210, 236]);
  rrp(490, 800, 100, 180, 6); fs([170, 50, 50]); circ(570, 900, 7); fill(GOLD);
  rect(160, 960, 920, 990, [200, 196, 190]); c.beginPath(); c.rect(160, 960, 760, 30); stroke(INK, 5);
  rect(-300, 980, W + 300, H, mix([110, 190, 90], m.sky[0], m.lit * 0.3)); line(-300, 980, W + 300, 980, INK, OL);
  poly([480, 990, 600, 990, 720, H, 360, H]); fs([200, 196, 186]);
  c.beginPath(); for (let x = -300; x < W + 300; x += 50) { if (x > 330 && x < 760) continue; c.rect(x, 1000, 30, 120); c.moveTo(x, 1000); } fill(WHITE); stroke(INK, 4); rect(-300, 1040, 330, 1056, WHITE); rect(760, 1040, W + 300, 1056, WHITE);
  rect(950, 900, 966, 1060, [80, 70, 60]); rrp(910, 860, 100, 60, 20); fs([60, 90, 160]);
}
function office(m) {
  grad(0, 900, [246, 232, 214], [236, 218, 196], -300, W + 300);
  win(70, 220, 940, 560, m, false, WHITE); line(383, 220, 383, 780, WHITE, 12); line(696, 220, 696, 780, WHITE, 12);
  floorPlanks(900, [176, 130, 94]);
  for (const dx of [-60, 760]) {
    rrp(dx, 850, 380, 40, 8); fs([120, 84, 60]); rect(dx + 20, 890, dx + 40, 1040, [90, 62, 44]); rect(dx + 340, 890, dx + 360, 1040, [90, 62, 44]);
    rrp(dx + 110, 720, 160, 110, 10); fs([44, 48, 60]); rrp(dx + 122, 732, 136, 86, 6); fill([120, 200, 240]); rect(dx + 180, 830, dx + 200, 852, [44, 48, 60]);
  }
  plant(1000, 900, 1);
}

// ---------------------------------------------------------------- background cache (static layers -> one offscreen canvas per bg+mood)
const BX0 = -240, BXW = 1560, bgCache = new Map();
let CS = 1;
function getBg(name, mood, party) {
  const key = LOOK + name + '|' + mood + '|' + CS + (party ? '|p' : ''); let e = bgCache.get(key);
  if (e) { bgCache.delete(key); bgCache.set(key, e); return e; }
  const cv = mk(BXW * CS, H * CS), x = cv.getContext('2d'), prev = c;
  c = x; x.scale(CS, CS); x.translate(-BX0, 0); x.lineCap = x.lineJoin = 'round';
  if (LOOK === 'b') bgB(name); else if (LOOK === 'c') bgC(name); else BG[name].draw(MOODS[mood], !!party); c = prev;
  e = { img: cv, blur: null }; bgCache.set(key, e);
  if (bgCache.size > 4) bgCache.delete(bgCache.keys().next().value);
  return e;
}
function blurOf(e) {  // cheap, universal blur: halve 3 times (true 2x2 averaging), then scale back up once
  if (!e.blur) {
    let src = e.img;
    for (let k = 0; k < 3; k++) { const d = mk(src.width / 2, src.height / 2); d.getContext('2d').drawImage(src, 0, 0, d.width, d.height); src = d; }
    const up = mk(src.width * 2, src.height * 2); up.getContext('2d').drawImage(src, 0, 0, up.width, up.height); e.blur = up;
  }
  return e.blur;
}
function drawBg(name, mood, blur, party) {
  const e = getBg(name, mood, party); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = blur ? 'high' : 'medium';
  c.drawImage(blur ? blurOf(e) : e.img, BX0, 0, BXW, H);
}
let vign = null;
function vignette(a = 1) {
  if (!vign) { vign = c.createRadialGradient(540, 900, 420, 540, 960, 1250); vign.addColorStop(0, 'rgba(0,0,0,0)'); vign.addColorStop(1, 'rgba(8,4,20,0.62)'); }
  c.globalAlpha = a; c.fillStyle = vign; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
}

// ---------------------------------------------------------------- effects / HUD
let rainDrops = null;
function rain(t, a = 200) {
  if (!rainDrops) { const R = rng(7); rainDrops = []; for (let i = 0; i < 140; i++) rainDrops.push(-100 + R() * (W + 200), 1800 + R() * 800, R() * H); }
  c.beginPath();
  for (let i = 0; i < rainDrops.length; i += 3) { const x = rainDrops[i], y = ((rainDrops[i + 2] + t * rainDrops[i + 1]) % (H + 200)) - 100; c.moveTo(x, y); c.lineTo(x - 14, y + 46); }
  stroke([170, 200, 255], 4, a);
}
function splash(x, y, k, col = [150, 20, 50], dir = -1) {  // liquid hit: burst, flying arcs, droplets with gravity
  if (k < 0 || k > 1.2) return;
  const R = rng((x * 7 + y) | 0), hi = mix(col, WHITE, 0.35), lc = mix(col, [210, 30, 60], 0.35), fade = k < 0.75 ? 255 : 255 * (1.2 - k) / 0.45;
  if (k < 0.22) { const b = back(k / 0.12) * (1 - k / 0.22); c.beginPath(); for (let i = 0; i <= 14; i++) { const a = i / 14 * 2 * PI, r = 80 * b * (0.75 + 0.25 * Math.sin(i * 2.7)); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } fill(col); }
  for (let i = 0; i < 9; i++) {
    const a0 = -PI * 0.5 + dir * (0.15 + i * 0.16) + (R() - 0.5) * 0.25, a = a0, r0 = 40 + 220 * ease(k / 0.45), r1 = r0 + 50 + 50 * R(), w = 24 * (1 - k * 0.9);
    if (k > 0.6) continue;
    c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0 + 120 * k * k);
    c.quadraticCurveTo(x + Math.cos(a + dir * 0.18) * (r0 + r1) / 2, y + Math.sin(a + dir * 0.18) * (r0 + r1) / 2 + 160 * k * k, x + Math.cos(a + dir * 0.3) * r1, y + Math.sin(a + dir * 0.3) * r1 + 220 * k * k);
    stroke(lc, w, fade);
  }
  for (let i = 0; i < 22; i++) {
    const a = -PI * 0.5 + dir * (R() * 1.5 - 0.1), v = 500 + R() * 700, r = (6 + R() * 11) * (1 - k * 0.4);
    const dx = x + Math.cos(a) * v * k, dy = y + Math.sin(a) * v * k + 1300 * k * k;
    circ(dx, dy, r); fill(lc, fade); if (r > 11) { circ(dx - r * 0.3, dy - r * 0.3, r * 0.3); fill(hi, fade); }
  }
}
function bubble(txt, x, y, k, tail, col = WHITE, tcol = INK, size = 64) {
  if (k <= 0) return;
  const s = back(Math.min(1, k / 0.22)), lines = txt.split('|');
  const w = Math.max(...lines.map(l => measure('anton', size, l))) + 70, h = size * 1.15 * lines.length + 46;
  c.save(); c.translate(x, y); c.scale(s, s);
  if (tail) { poly([-30, h / 2 - 10, tail[0] - x, tail[1] - y, 30, h / 2 - 10]); fill(col); stroke(INK, 7); }
  rrp(-w / 2, -h / 2, w, h, 40); fill(col); stroke(INK, 7);
  if (tail) rect(-26, h / 2 - 16, 26, h / 2 - 2, col);
  lines.forEach((l, i) => text(l, 0, -h / 2 + 30 + size * 0.95 + i * size * 1.15, 'anton', size, tcol));
  c.restore();
}
function stamp(txt, x, y, k, rot = -12, col = RED) {
  if (k <= 0) return;
  const w = measure('anton', 150, txt), s = lerp(2.4, 1, ease(Math.min(1, k / 0.18))) * Math.min(1, 900 / (w + 72));
  c.save(); c.translate(x, y); c.rotate(rot * RAD); c.scale(s, s);
  rrp(-w / 2 - 36, -120, w + 72, 160, 18); fill(WHITE, 235); stroke(col, 14);
  text(txt, -w / 2, 18, 'anton', 150, col, 0, INK, 255, 'left'); c.restore();
}
function topBox(w, h) {  // with a safe box: fit a top-centre box (w x h, drawn around its centre) left of the logo; [] = phone layout
  if (!SAFE) return [0, 0, 1];
  const x0 = SAFE.left + 8, x1 = W - SAFE.right - 8 - (measure('anton', 92, 'ASKFIRST') + 44) * 0.62 - 28, k = Math.min(1, (x1 - x0) / w);
  return [x0 + w * k / 2, SAFE.top + 16 + h * k / 2, k];
}
function bank(v, red, k) {
  if (k <= 0) return;
  const s = back(Math.min(1, k / 0.25));
  const [bx, by, bs] = topBox(540, 172);
  c.save(); c.translate(bx || 540, by || 330); c.scale(s * bs, s * bs);
  rrp(-270, -86, 540, 172, 34); fill(WHITE); stroke(INK, 8);
  text(T('bank', 'MY BANK ACCOUNT'), 0, -36, 'bold', 34, [120, 120, 130]);
  text('$' + Math.trunc(v).toLocaleString('en-US'), 0, 58, 'anton', 96, red ? RED : v > 1000 ? [30, 180, 80] : INK);
  c.restore();
}
function meter(items, k) {
  if (k <= 0) return;
  let x = 40, tw = -18;
  for (const [lab, val] of items) tw += Math.max(measure('bold', 24, String(lab)), measure('anton', 64, String(val))) + 66;
  const [mx, my, ms] = topBox(tw, 126);
  c.save(); if (ms !== 1 || mx) { c.translate(mx - tw * ms / 2, my - 63 * ms); c.scale(ms, ms); c.translate(-40, -268); }
  for (const [lab, val] of items) {
    const w = Math.max(measure('bold', 24, String(lab)), measure('anton', 64, String(val))) + 48;
    rrp(x, 268, w, 126, 20); fill([24, 28, 40], 225); stroke(WHITE, 4, 120);
    text(String(lab), x + w / 2, 304, 'bold', 24, [200, 206, 220]); text(String(val), x + w / 2, 376, 'anton', 64, LIME);
    x += w + 18;
  }
  c.restore();
}
let money = null;
function moneyRain(t) {
  if (!money) { const R = rng(3); money = []; for (let i = 0; i < 26; i++) money.push(R() * W, 380 + R() * 260, -H * R()); }
  for (let i = 0; i < 26; i++) {
    const y = (((money[i * 3 + 2] + t * money[i * 3 + 1]) % (H + 300)) + H + 300) % (H + 300) - 150;
    c.save(); c.translate(money[i * 3], y); c.rotate(30 * Math.sin(t * 3 + i) * RAD);
    rrp(-60, -30, 120, 60, 6); fill([110, 200, 110]); stroke([40, 110, 50], 4);
    text('$', 0, 16, 'anton', 44, [40, 110, 50]); c.restore();
  }
}
function speedlines(t, cx = 540, cy = 900) {
  const R = rng((t * 12 | 0) + 99);
  for (let b = 0; b < 4; b++) {
    c.beginPath();
    for (let i = 0; i < 12; i++) { const a = R() * 2 * PI, r0 = 520 + R() * 180, ca = Math.cos(a), sa = Math.sin(a); c.moveTo(cx + ca * r0, cy + sa * r0); c.lineTo(cx + ca * 1500, cy + sa * 1500); }
    stroke(WHITE, 5 + b * 2.4, 150);
  }
}
function logo(x, y, s = 1, a = 255) {
  const t1 = 'ASKFIRST', t2 = T('tag', 'YOU DECIDE'), w1 = measure('anton', 92, t1) + 44, w2 = measure('black', 34, t2) + 36;
  c.save(); c.translate(x, y); c.scale(s, s); c.transform(1, 0, -0.2, 1, 0, 0);
  rect(-w1 + 8, 8, 8, 112, INK, a * 0.55); rect(-w1, 0, 0, 104, PINK, a);
  text(t1, -w1 + 22, 92, 'anton', 92, WHITE, 0, INK, a, 'left');
  rect(-w2 - 10, 100, -10, 150, INK, a); text(t2, -w2 + 8, 137, 'black', 34, WHITE, 0, INK, a, 'left');
  c.restore();
}

// ---------------------------------------------------------------- insert shots: a prop fills the frame, first person, with hands
function hand(x, y, rot, skin, sleeve) {
  c.save(); c.translate(x, y); c.rotate(rot * RAD);
  rrp(-70, 60, 140, 400, 50); fs(sleeve);
  rrp(-62, -40, 124, 140, 50); fs(skin);
  rrp(-80, -70, 46, 110, 22); fs(skin, 5);
  c.restore();
}
function phoneScreen(ins, lt) {  // iMessage-style chat; msgs: [{txt, t, me}] or strings
  const pw = 640, ph = 1180, x = 540 - pw / 2, y = 330;
  glow(540, 900, 380, 200, [150, 200, 255], 70);
  rrp(x - 22, y - 22, pw + 44, ph + 44, 92); fs([28, 28, 34], 8);
  rrp(x, y, pw, ph, 72); fill([246, 246, 250]);
  rrp(540 - 90, y + 18, 180, 46, 23); fill([18, 18, 22]);
  text(ins.time || '9:41', x + 90, y + 56, 'bold', 30, INK);
  rect(x, y + 90, x + pw, y + 250, [236, 236, 242]); line(x, y + 250, x + pw, y + 250, [210, 210, 218], 3);
  circ(540, y + 150, 46); fill([170, 174, 186]); text((ins.from || '?').trim()[0].toUpperCase(), 540, y + 168, 'black', 44, WHITE);
  text(ins.from || 'Unknown', 540, y + 230, 'bold', 28, INK);
  let by = y + 300; const msgs = (ins.msgs || []).map((mm, i) => typeof mm === 'string' ? { txt: mm, t: 0.3 + i * 0.7 } : mm);
  for (const mm of msgs) {
    const t0 = mm.t != null ? mm.t : 0.3, k = lt - t0;
    if (k < -0.6) break;
    const me = !!mm.me, lines = wrap(mm.txt, 'bold', 40, 400), bw = Math.max(...lines.map(l => measure('bold', 40, l))) + 60, bh = lines.length * 52 + 34;
    const bx = me ? x + pw - 30 - bw : x + 30;
    if (k < 0) {  // typing dots
      rrp(bx, by, 130, 76, 38); fill([229, 229, 234]);
      for (let i = 0; i < 3; i++) { circ(bx + 36 + i * 30, by + 38, 10); fill([140, 140, 150], 120 + 135 * Math.max(0, Math.sin(lt * 9 - i))); }
      break;
    }
    const s = back(Math.min(1, k / 0.2));
    c.save(); c.translate(bx + (me ? bw : 0), by + bh / 2); c.scale(s, s); c.translate(-(me ? bw : 0), -bh / 2);
    rrp(0, 0, bw, bh, 34); fill(mm.col || (me ? [10, 132, 255] : [229, 229, 234]));
    lines.forEach((l, i) => text(l, 30, 60 + i * 52, 'bold', 40, me || mm.col ? WHITE : INK, 0, INK, 255, 'left'));
    c.restore();
    by += bh + 22;
  }
}
function bill(ins, lt) {
  const s = ease(lt / 0.3);
  c.save(); c.translate(540, 940 - 60 * s); c.rotate(-3 * RAD);
  rrp(-300, -520, 600, 980, 10); fs([252, 250, 244], 8);
  text(ins.title || 'THE GOLDEN FORK', 0, -420, 'anton', 56, INK); text('NEW YORK, NY', 0, -372, 'bold', 24, [120, 120, 130]);
  c.setLineDash([12, 12]); line(-250, -340, 250, -340, [160, 160, 170], 4); c.setLineDash([]);
  (ins.items || [['Château Margaux 2015', '$780'], ['Truffle fries', '$45'], ['Wagyu sliders', '$75']]).forEach(([n, p], i) => { text(n, -250, -270 + i * 64, 'bold', 32, INK, 0, INK, 255, 'left'); text(p, 250, -270 + i * 64, 'bold', 32, INK, 0, INK, 255, 'right'); });
  line(-250, 60, 250, 60, INK, 5);
  text('TOTAL', -250, 160, 'anton', 64, INK, 0, INK, 255, 'left');
  const k = clamp01((lt - 0.4) / 0.25);
  if (k > 0) { c.save(); c.translate(140, 140); c.scale(lerp(1.8, 1, ease(k)), lerp(1.8, 1, ease(k))); text(ins.amount || '$900.00', 0, 20, 'anton', 110, RED); c.restore(); }
  text('Thank you!', 0, 360, 'bold', 30, [120, 120, 130]);
  c.restore();
}
function paper(ins, lt) {
  c.save(); c.translate(540, 920); c.rotate(2 * RAD);
  rrp(-320, -560, 640, 1080, 8); fs([252, 252, 248], 8);
  text(ins.title || 'INVESTMENT AGREEMENT', 0, -460, 'anton', 50, INK);
  for (let i = 0; i < 12; i++) line(-260, -380 + i * 50, 260 - (i % 4) * 50, -380 + i * 50, [176, 176, 186], 8);
  if (ins.fine) { rrp(-270, 240, 540, 90, 10); fill([255, 240, 120]); text(ins.fine, 0, 300, 'bold', 32, RED); }
  line(-240, 430, 100, 430, INK, 4); text('Sign here', -240, 470, 'bold', 26, [120, 120, 130], 0, INK, 255, 'left');
  const k = clamp01((lt - 0.4) / 0.8); if (k > 0) { c.save(); c.beginPath(); c.rect(-240, 340, 340 * k, 100); c.clip(); c.beginPath(); c.moveTo(-230, 420); c.bezierCurveTo(-180, 340, -120, 470, -60, 390); c.bezierCurveTo(-20, 340, 20, 440, 90, 400); stroke([30, 60, 200], 7); c.restore(); }
  c.restore();
}
function wallet(ins, lt) {
  c.save(); c.translate(540, 980);
  rrp(-330, -260, 660, 480, 50); fs([110, 70, 46], 8); rrp(-310, -240, 620, 200, 40); fs([130, 86, 56], 6);
  const n = ins.cash == null ? 1 : ins.cash;
  for (let i = 0; i < n; i++) { c.save(); c.rotate((i * 6 - 6) * RAD); rrp(-240, -360 - i * 10, 480, 200, 10); fs([150, 210, 140], 6); text('$' + (ins.bill || 10), 0, -230 - i * 10, 'anton', 90, [40, 110, 50]); c.restore(); }
  rrp(-200, 0, 260, 160, 16); fs([60, 120, 220], 5); rrp(-170, 40, 70, 50, 8); fill(GOLD);
  c.restore();
}
const INSERTS = { phone: phoneScreen, bill, contract: paper, wallet };
function insert(sh, lt) {
  const ins = sh.insert || {}, a = (sh.actors || [])[0], lk = LOOKS[ins.who || (a && a.who)] || LOOKS.leo;
  const z = lerp(1, 1.05, ease(lt / sh.dur));
  c.save(); c.translate(540, 960); c.scale(z, z); c.translate(-540, -960);
  (INSERTS[ins.k] || phoneScreen)(ins, lt);
  const sleeve = lk.outfit === 'vest' ? lk.shirt : lk.top;
  if (ins.k === 'phone' || !ins.k) { hand(205, 1330, 18, lk.skin, sleeve); hand(875, 1330, -18, lk.skin, sleeve); }
  else { hand(170, 1500, 25, lk.skin, sleeve); hand(910, 1500, -25, lk.skin, sleeve); }
  c.restore();
}

// ---------------------------------------------------------------- over-the-shoulder foreground (blurred, cached)
const fgCache = new Map();
function shoulder(who, left) {
  const key = who + left + LOOK; let cv = fgCache.get(key);
  if (!cv) {
    const lk = LOOKS[who] || LOOKS.leo, k = 1 / 6, prev = c; cv = mk(W * k, H * k); c = cv.getContext('2d'); c.scale(k, k);
    const x = left ? 90 : 990;
    c.globalAlpha = 0.92; oval(x, 2000, 470, 330); fill(shade(lk.top, 0.6));
    oval(x, 1420, 230, 250); fill(shade(lk.skin, 0.6));
    c.beginPath(); c.ellipse(x, 1340, 248, 215, 0, PI, 2 * PI); c.lineTo(x + 248, 1430); c.lineTo(x - 248, 1430); fill(shade(lk.style === 'capback' ? lk.cap : lk.hair, 0.6));
    c.globalAlpha = 1; c = prev; fgCache.set(key, cv);
  }
  c.imageSmoothingQuality = 'high'; c.drawImage(cv, 0, 0, W, H);
}

// ---------------------------------------------------------------- pill captions (sentence case, keywords lime / red)
const SX = () => SAFE ? (SAFE.left - SAFE.right) / 2 + 540 : 540;   // centre of the clean area
const SLAB = () => SAFE ? H - SAFE.bottom - 14 : 1900;               // AI label baseline
const SCAP = (ph) => SAFE ? SLAB() - 40 - ph / 2 : 1560;              // caption box centre for a box of height ph
function capLayout(sh) {
  const words = String(sh.line || '').replace(/\|/g, ' ').split(/\s+/).filter(Boolean).map(w => [w.replace(/[*~]/g, ''), w.includes('~') ? RED : w.includes('*') ? LIME : WHITE]);
  let size = 58, rows;
  for (;;) {
    rows = [[]]; let wsum = 0; const sp = measure('bold', size, ' ') + (UI.caption === 'karaoke' ? 24 : 0);  // karaoke needs room for the word pill
    for (const wc of words) { const ww = measure('bold', size, wc[0]); if (rows[rows.length - 1].length && wsum + sp + ww > (SAFE ? Math.min(880, W - SAFE.left - SAFE.right - 110) : 880)) { rows.push([]); wsum = 0; } wsum += (rows[rows.length - 1].length ? sp : 0) + ww; rows[rows.length - 1].push(wc); }
    if (rows.length <= 2 || size <= 40) break; size -= 4;
  }
  const sp = measure('bold', size, ' '), widths = rows.map(r => r.reduce((s, [w]) => s + measure('bold', size, w), 0) + sp * (r.length - 1));
  let acc = 0; const cum = words.map(([w]) => (acc += w.length + 2));  // word end times ~ letters spoken
  return { rows, size, sp, widths, n: words.length, cum: cum.map(v => v / acc) };
}
let SPOKEN = -1, VSH = null, VPOS = null;  // VSH: the shot whose recorded line is playing (karaoke follows its clock)  // word index from the voice's boundary events (-1 = none: estimate)
function karaoke(sh, L, lt) {  // current word in a white pill, spoken words white, upcoming hidden
  const p = VSH === sh && VPOS ? clamp01(VPOS() / sh.audio.dur) : clamp01(lt / Math.max(0.3, sh.vlen * 0.92));
  let cur = SPOKEN >= 0 && sh.sayN ? Math.min(L.n - 1, Math.floor(SPOKEN * L.n / sh.sayN)) : L.cum.findIndex(v => v >= p);
  if (cur < 0) cur = L.n - 1;
  const G = 24, lh = L.size * 1.34, rw = L.widths.map((w, i) => w + G * (L.rows[i].length - 1)), pw = Math.max(...rw) + 72;  // G: room for the word pill
  let idx = 0, rowsShown = 0; L.rows.forEach((r) => { if (idx <= cur) rowsShown++; idx += r.length; });
  const ph = lh * rowsShown + 34;
  c.save(); c.translate(SX(), SCAP(lh * L.rows.length + 34) - (L.rows.length - rowsShown) * lh / 2);
  rrp(-pw / 2, -ph / 2, pw, ph, 36); fill([14, 12, 22], 215);
  font('bold', L.size); c.textAlign = 'left'; idx = 0;
  L.rows.forEach((row, ri) => {
    let x = -rw[ri] / 2; const y = -ph / 2 + 17 + lh * ri + L.size * 1.05;
    for (const [w, col] of row) {
      const ww = measure('bold', L.size, w);
      if (idx === cur) {
        const k = 1 + 0.08 * Math.max(0, 1 - (lt - (cur ? L.cum[cur - 1] : 0) * sh.vlen * 0.92) / 0.12);
        c.save(); c.translate(x + ww / 2, y - L.size * 0.36); c.scale(k, k);
        rrp(-ww / 2 - 14, -L.size * 0.66, ww + 28, L.size * 1.3, L.size * 0.32); fill(col === WHITE ? WHITE : col);
        c.fillStyle = css(INK); c.fillText(w, -ww / 2, L.size * 0.36); c.restore();
      } else if (idx < cur) { c.fillStyle = css(col); c.fillText(w, x, y); }
      x += ww + L.sp + G; idx++;
    }
  });
  c.restore();
}
function caption(sh, lt) {
  if (!sh.cap) sh.cap = capLayout(sh);
  const L = sh.cap; if (!L.n || lt < 0) return;
  if (UI.caption === 'karaoke') return karaoke(sh, L, lt);
  const s = 0.86 + 0.14 * back(Math.min(1, lt / 0.16)), lh = L.size * 1.28, pw = Math.max(...L.widths) + 64, ph = lh * L.rows.length + 34;
  c.save(); c.translate(SX(), SCAP(ph)); c.scale(s, s);
  rrp(-pw / 2, -ph / 2, pw, ph, 36); fill([14, 12, 22], 215);
  font('bold', L.size); c.textAlign = 'left';
  let idx = 0; const shown = L.n * clamp01(lt / Math.max(0.3, sh.vlen * 0.8)) + 1;
  L.rows.forEach((row, ri) => {
    let x = -L.widths[ri] / 2; const y = -ph / 2 + 17 + lh * ri + L.size * 1.02;
    for (const [w, col] of row) { c.fillStyle = css(col, idx < shown ? 255 : 150); c.fillText(w, x, y); x += measure('bold', L.size, w) + L.sp; idx++; }
  });
  c.restore();
}

// ---------------------------------------------------------------- reel
const clean = (s) => String(s || '').replace(/[*~]/g, '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
function build(script) {
  let t = 0;
  const shots = (script.shots || []).map(src => {
    const say = clean(src.say != null ? src.say : src.line), words = say ? say.split(' ').length : 0, ad = src.audio && +src.audio.dur > 0 ? +src.audio.dur : 0;
    const speech = ad ? Math.max(0.6, ad + 0.02) : Math.max(1.6, 0.36 * words + 0.5);  // a recorded line sets the length; the script's hold is the only pause
    const dur = src.duration != null ? +src.duration : Math.max(src.min || 0, speech) + (src.hold || 0);
    const sh = Object.assign({}, src, { say, sayN: words, t0: t, dur, vlen: Math.min(dur, ad || speech - 0.12) });
    t += dur; return sh;
  });
  return { shots, T: t };
}
const talkEnv = (lt) => Math.max(0, Math.min(1, 0.55 + 0.45 * Math.sin(lt * 19) * Math.sin(lt * 7.3 + 1)));
function actorX(a, lt) {
  let x = a.x != null ? a.x : 540;
  for (const [t0, t1, x0, x1] of a.move || []) if (lt >= t0) x = lerp(x0, x1, ease((lt - t0) / Math.max(0.01, t1 - t0)));
  if (a.in && a.in !== 'pop') x = lerp(x + (a.in === 'left' ? -900 : a.in === 'right' ? 900 : 0), x, ease((lt - (a.in_t || 0)) / (a.in_d || 0.25)));
  return x;
}
function actorPose(a, lt) {
  const pm = (LOOKS[a.who] || {}).poses, P = (n) => POSES[pm && pm[n] || n] || POSES.stand;
  const keys = [[0, a.pose || 'stand', a.face || 'neutral']].concat(a.keys || []);
  let pose = P(keys[0][1]), ex = keys[0][2];
  if (keys[0][1] !== 'walk' && !a.walk) pose = mixPose(mixPose(pose, POSES.stand, 0.4), pose, antic(lt / 0.5));
  for (let i = 1; i < keys.length; i++) {
    const [kt, pn, fe] = keys[i];
    if (lt >= kt) { if (pn) pose = mixPose(pose, pn === 'walk' ? walkPose(lt * 1.8) : P(pn), antic((lt - kt) / 0.42)); if (fe) ex = fe; }
  }
  if ((a.walk && a.walk[0] <= lt && lt <= a.walk[1]) || keys[0][1] === 'walk') pose = walkPose(lt * 1.9);
  if (a.laughbob) pose = Object.assign({}, pose, { lean: (pose.lean || 0) + 6 * Math.sin(lt * 18) });
  return { pose, ex };
}
function headPos(a, lt, scale) {  // world position of an actor's head centre (camera framing)
  const p = actorPose(a, lt).pose, s = (a.s || 1) * scale, lean = (p.lean || 0) * (a.flip ? -1 : 1) * RAD;
  const feetY = feetOf(p), hy = (a.g != null ? a.g : GROUND) - feetY * s;
  const d = a.depth || 0;
  return [actorX(a, lt) - Math.sin(lean) * HEADY * s * (1 - 0.25 * d), hy - 170 * d + Math.cos(lean) * HEADY * s * (1 - 0.25 * d), s];
}
function actor(a, lt, talking, scale, wet, turn = 0, close = false) {
  const ap = actorPose(a, lt), ex = ap.ex, pose = Object.assign({}, ap.pose), tk = a.talks && talking;
  const ph0 = ((a.who || '').length * 0.37 + (a.x || 0) * 0.013) % 1, sway = Math.sin(lt * 1.4 + ph0 * 6.3);
  pose.lean = (pose.lean || 0) + 1.3 * sway;
  if (tk && !pose.kneel && !pose.sit && !pose.seat) {
    const gk = antic(lt / 0.45), lv = AUD ? LVL : 0.45 + 0.25 * Math.sin(lt * 5); let free = false;
    for (const [key, side] of [['rh', 1], ['lh', -1]]) {
      const h = pose[key]; if (h[1] < -10 || Math.abs(h[0]) > 110 || (a.prop && key === 'rh')) continue;
      pose[key] = [h[0] + side * (45 + 30 * lv) * gk, h[1] - (95 + 55 * lv + 18 * Math.sin(lt * 3.1 + side)) * gk]; pose.gk = key; free = true; break;
    }
    if (!free) for (const key of ['rh', 'lh']) pose[key] = [pose[key][0], pose[key][1] - 22 * lv];
    pose.tilt = (pose.tilt || 0) + 5 * lv * Math.sin(lt * 7);
  }
  const d = a.depth || 0, x = actorX(a, lt) + 6 * sway, g = (a.g != null ? a.g : GROUND) - 170 * d, inT = a.in_t || 0;
  if (a.in === 'pop' && lt < inT) return;
  const bob = Math.sin(lt * 5 + x) * (a.bob != null ? a.bob : 2);
  let s = (a.s || 1) * scale * (1 - 0.25 * d);
  if (a.in === 'pop') s *= back(Math.min(1, (lt - inT) / 0.25));
  let prop = a.prop;
  if (Array.isArray(prop)) { let cur = null; for (const [kt, nm] of prop) if (lt >= kt) cur = nm; prop = cur; }
  const ph = ((a.who || '').length * 0.37 + (a.x || 0) * 0.013) % 1;
  DK = 1 - 0.3 * d;
  const tv = tk ? (AUD ? Math.min(1, LVL * 1.15) : talkEnv(lt)) : 0, oo = { wet, ph, close, seat: a.seat, turn: a.turn != null ? a.turn : turn };
  if (LOOK === 'c') { SIL = 2; figure(x - 7, g + bob - 5, s, a.who, pose, ex, lt, tv, !!a.flip, prop, 0, oo); SIL = 1; }
  figure(x, g + bob, s, a.who, pose, ex, lt, tv, !!a.flip, prop, a.trem || 0, oo); SIL = 0;
  DK = 1;
}
function effect(fx, lt, t) {
  const k = fx.k, t0 = fx.t || 0;
  if (k === 'rain') rain(t);
  else if (k === 'splat') { if (t0 > 0) splash(fx.x, fx.y, lt - t0, fx.col, fx.x < 540 ? -1 : 1); }  // t:0 = already soaked, stain only
  else if (k === 'bubble') { if (lt >= t0 && lt <= (fx.until != null ? fx.until : 99)) bubble(fx.txt, fx.x, fx.y, lt - t0, fx.tail, fx.col, fx.tcol, fx.size); }
  else if (k === 'stamp') { if (lt >= t0) stamp(fx.txt, fx.x, fx.y, lt - t0, fx.rot != null ? fx.rot : -12, fx.col); }
  else if (k === 'emoji') { if (lt >= t0) emoji(fx.ch, fx.x, fx.y - 10 * Math.sin(lt * 6), (fx.size || 120) * back(Math.min(1, (lt - t0) / 0.25))); }
  else if (k === 'money') { if (lt >= t0) moneyRain(lt - t0); }
  else if (k === 'speed') { if (lt >= t0) speedlines(t, fx.x, fx.y); }
  else if (k === 'flash') { if (t0 <= lt && lt < t0 + 0.15) rect(-500, -500, W + 500, H + 500, WHITE, 255 * (1 - (lt - t0) / 0.15)); }
  else if (k === 'dark') rect(-500, -500, W + 500, H + 500, [10, 10, 30], 150 * ease((lt - t0) / 0.5));
}
function focusOf(sh) {
  const as = sh.actors || [], f = sh.focus;
  if (typeof f === 'number') return as[f];
  if (typeof f === 'string') return as.find(a => a.who === f);
  return as.find(a => a.talks) || as[0];
}
function frame(script, sh, i, lt, t, talking) {
  fr = rng(((t * 30) | 0) * 7 + i + 1); RIM = RIMS[sh.bg] || [255, 170, 110];
  const scale = script.scale || 1.25, st = sh.shot || 'wide', bgName = BG[sh.bg] ? sh.bg : 'office', bg = BG[bgName];
  const mood = MOODS[sh.mood] ? sh.mood : bg.mood, m = MOODS[mood], tint = bg.in ? m.itint : m.tint;
  let sx = 0, sy = 0;
  for (const [a, b, amp] of sh.shake || []) if (a <= lt && lt <= b) { sx += uni(-amp, amp); sy += uni(-amp, amp); }
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
  if (st === 'insert') {
    c.save(); c.translate(540, 960); c.scale(1.3, 1.3); c.translate(-540, -960); drawBg(bgName, mood, true, sh.party); c.restore();
    rect(0, 0, W, H, [10, 8, 20], 110);
    c.save(); c.translate(sx, sy); insert(sh, lt); for (const fx of sh.fx || []) if (fx.k === 'flash' || fx.k === 'splat' || fx.k === 'stamp' || fx.k === 'emoji') effect(fx, lt, t); c.restore();
  } else {
    const cam = sh.cam || {}, prog = ease(lt / sh.dur), foc = st === 'close' || st === 'ots' ? focusOf(sh) : null;
    let z, fx_, fy_, px = 540, py;
    if (foc) {
      const [hx, hy, hs] = headPos(foc, lt, scale);
      if (st === 'close') { z = (sh.zoom || 2.1) * (112 / HR) * lerp(1, 1.1, prog); fx_ = hx; fy_ = hy + HR * hs * 0.35; py = 760; }
      else { z = (sh.zoom || 1.7) * lerp(1, 1.05, prog); fx_ = hx; fy_ = hy + 150; px = hx >= 540 ? 660 : 420; py = 860; }
    } else {
      z = lerp(cam.z0 != null ? cam.z0 : 1, cam.z1 != null ? cam.z1 : 1.1, prog) * (st === 'peep' ? 1.15 : 1);
      fx_ = 540 - lerp(cam.x || 0, cam.x1 != null ? cam.x1 : cam.x || 0, prog); fy_ = py = cam.cy != null ? cam.cy : 1000;
    }
    z *= 0.965 + 0.035 * back(Math.min(1, lt / 0.45));
    c.save(); c.translate(px + sx, py + sy); c.scale(z, z); c.translate(-fx_, -fy_);
    drawBg(bgName, mood, st === 'close' || st === 'ots' || sh.dof, sh.party);
    const wet = new Map();
    for (const f of sh.fx || []) if (f.k === 'splat' && lt >= (f.t || 0)) {
      let best = null, bd = 260; for (const a of sh.actors || []) { const d = Math.abs(actorX(a, lt) - f.x); if (d < bd) { bd = d; best = a; } }
      if (best) wet.set(best, { k: f.t ? lt - f.t : 9, col: f.col || [150, 20, 50] });
    }
    if (bg.dyn && st !== 'close' && LOOK === 'a') bg.dyn(t, m);
    const as = sh.actors || [], turnOf = (a) => {
      let best = null, bd = 1e9; const ax = actorX(a, lt);
      for (const b of as) if (b !== a) { const dd = Math.abs(actorX(b, lt) - ax); if (dd < bd) { bd = dd; best = b; } }
      return best ? Math.sign(actorX(best, lt) - ax) * (a.talks ? 0.9 : 0.6) : 0;
    };
    if ((st === 'close' || st === 'ots') && foc) actor(foc, lt, talking, scale, wet.get(foc), turnOf(foc), st === 'close');
    else for (const a of as.slice().sort((p, q) => (q.depth || 0) - (p.depth || 0))) actor(a, lt, talking, scale, wet.get(a), turnOf(a));
    if (tint && LOOK === 'a') { c.globalCompositeOperation = 'multiply'; rect(-600, -600, W + 600, H + 600, tint); }
    c.globalCompositeOperation = 'lighter'; if (LOOK === 'a') bg.lights(t, m); else if (LOOK === 'c') lightsC(bgName, t); c.globalCompositeOperation = 'source-over';
    for (const fx of sh.fx || []) effect(fx, lt, t);
    c.restore();
    if (st === 'ots' && foc) { const o = (sh.actors || []).find(a => a !== foc); if (LOOK === 'b') shoulderB(px > 540); else { SIL = LOOK === 'c' ? 1 : 0; shoulder(sh.ots || (o ? o.who : 'leo'), px > 540); SIL = 0; } }
  }
  vignette(LOOK === 'b' ? 0.25 : LOOK === 'c' ? 1.4 : st === 'close' ? 1.15 : 1);
  if (st === 'peep') {
    c.beginPath(); c.rect(0, 0, W, H); c.arc(540, 900, 500, 0, 2 * PI, true); fill([4, 4, 8]);
    c.beginPath(); c.arc(540, 900, 500, 0, 2 * PI); stroke([60, 60, 70], 18);
    c.beginPath(); c.arc(540, 900, 430, 205 * RAD, 250 * RAD); stroke(WHITE, 14, 60);
  }
  for (const fx of sh.fx || []) {
    if (fx.k === 'bank') {
      const k0 = fx.t0 || 0, k1 = fx.t1 != null ? fx.t1 : k0;
      const kk = lt < k0 ? 0 : (lt >= k1 || k1 === k0) ? 1 : (lt - k0) / (k1 - k0);
      bank(fx.from + (fx.to - fx.from) * (1 - (1 - kk) ** 3), fx.red && kk < 1, lt + 0.3);
    } else if (fx.k === 'meter') meter(fx.items || [], lt - (fx.t || 0) + 0.3);
  }
  if (!sh.nocap) caption(sh, lt);
  logo(SAFE ? W - SAFE.right - 8 : 1050, SAFE ? SAFE.top + 16 : 70, 0.62);
  text(T('credit', 'Animated original story · AI voice'), SX(), SLAB(), 'bold', 20, WHITE, 4, INK, 150);
  if (lt < 0.08 && i > 0) rect(0, 0, W, H, WHITE, 200 * (1 - lt / 0.08));
  c.restore();
}

// ---------------------------------------------------------------- player
let voice = null;
function pickVoice(lang) {
  const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [], want = (lang || 'en').toLowerCase();
  const mine = vs.filter(v => v.lang.toLowerCase().startsWith(want));
  voice = mine.find(v => /samantha|google us english|aria|jenny|zira/i.test(v.name)) || mine.find(v => v.localService) || mine[0] || null;
}

// recorded lines: one decoded episode sprite per game, played with WebAudio (shot.audio = {buf, o, dur})
let ACX = null;
function unlock(ac) {  // call on a tap with the page's AudioContext; iOS needs a sound started inside a tap
  if (ac) ACX = ac;
  if (!ACX) return;
  if (ACX.state === 'suspended') ACX.resume();
  try { const b = ACX.createBufferSource(); b.buffer = ACX.createBuffer(1, 1, 22050); b.connect(ACX.destination); b.start(0); } catch (e) {}
}
function play(canvas, script, opts = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const { shots, T: total } = build(script);
  const synth = opts.speak && window.speechSynthesis ? speechSynthesis : null;
  if (synth) { pickVoice(script.lang); if (!voice) synth.addEventListener('voiceschanged', () => pickVoice(script.lang), { once: true }); }
  let time = 0, extra = 0, rate = 1, playing = true, raf = 0, last = 0, cur = -1, ended = false, done = false;
  let utter = null, speaking = false, started = false, aud = false, base = [1, 0, 0];
  let vnode = null, voff = 0, vat = 0; const ENV = opts.env || null, SAFE0 = (() => { const o = opts.safe || window.STICK_SAFE; return o ? { top: +o.top || 0, bottom: +o.bottom || 0, left: +o.left || 0, right: +o.right || 0 } : null; })();  // opts.env: voice level curve of the sprite, 60 values per second  // sprite playback: node, seconds into the line, context time of the last (re)start
  const vline = () => VSH && VSH.audio;
  function vpos() { return vnode ? voff + (ACX.currentTime - vat) * rate : voff; }
  function vstop() { if (vnode) { voff = vpos(); vnode.onended = null; try { vnode.stop(); } catch (e) {} vnode = null; } }
  function vstart() {
    const a = vline(); if (!a || voff >= a.dur - 0.02) { aud = speaking = false; return; }
    const n = ACX.createBufferSource(); n.buffer = a.buf; n.playbackRate.value = rate; n.connect(ACX.destination);
    n.onended = () => { if (vnode === n) { vnode = null; voff = a.dur; aud = speaking = false; } };
    vat = ACX.currentTime; n.start(0, a.o + voff, a.dur - voff); vnode = n;
  }

  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(r.width * dpr)), ch = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const k = Math.min(cw / W, ch / H); base = [k, (cw - W * k) / 2, (ch - H * k) / 2];
    CS = Math.min(1, Math.max(0.4, Math.round(k * 1.3 * 10) / 10));
    if (!playing) draw();
  }
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(canvas); else window.addEventListener('resize', resize);

  const shotAt = (t) => { for (let i = 0; i < shots.length; i++) if (t < shots[i].t0 + shots[i].dur || i === shots.length - 1) return i; return 0; };
  function hush() { if (utter) { utter.onend = utter.onerror = utter.onboundary = null; utter = null; } speaking = started = false; SPOKEN = -1; if (synth) synth.cancel();
    VSH = VPOS = null; vstop(); aud = false; }
  function speak(i) {
    hush();
    const a = shots[i] && shots[i].audio;
    if (opts.speak && ACX && a && a.buf) {  // a line from the episode sprite
      aud = speaking = started = true; VSH = shots[i]; voff = 0; VPOS = vpos; vstart();
      return;
    }
    if (!synth || !shots[i] || !shots[i].say) return;
    const u = new SpeechSynthesisUtterance(shots[i].say);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = script.lang || 'en-US';
    u.rate = Math.max(0.5, Math.min(2, 1.1 * rate));
    u.onstart = () => { if (utter === u) started = true; };
    u.onboundary = (e) => { if (utter === u && e.name === 'word') SPOKEN = u.text.slice(0, e.charIndex).split(/\s+/).filter(Boolean).length; };
    u.onend = u.onerror = () => { if (utter === u) { speaking = false; utter = null; } };
    utter = u; speaking = true; synth.speak(u);
  }
  function enter(i, fromStart) { cur = i; extra = 0; if (fromStart && playing) speak(i); else hush(); }

  function draw() {
    if (!shots.length) return;
    c = ctx; UI = script.ui || {}; LOOK = script.look || 'a'; AUD = aud && !!ENV;
    SAFE = SAFE0;
    if (AUD && vnode && VSH) LVL = Math.min(1, (ENV[((VSH.audio.o + vpos()) * 60) | 0] || 0) * 4.5); else LVL *= 0.7;
    const i = shotAt(time), sh = shots[i], lt = Math.min(time - sh.t0, sh.dur) + extra;
    ctx.setTransform(base[0], 0, 0, base[0], base[1], base[2]); ctx.lineCap = ctx.lineJoin = 'round';
    frame(script, sh, i, lt, time + extra, started ? speaking : lt < sh.vlen);
  }
  function tick(now) {
    raf = 0;
    if (!playing) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)) * rate; last = now;
    const i = shotAt(time), sh = shots[i], end = sh.t0 + sh.dur;
    if (i !== cur) enter(i, true);
    if (time + dt >= end && speaking && (started || aud) && extra < 6) { time = Math.max(time, end - 1e-4); extra += dt; }
    else time = Math.min(total, time + dt);
    const j = shotAt(time);
    if (j !== cur && time < total) enter(j, true);
    draw();
    if (ctl.ontime) ctl.ontime(time);
    if (time >= total && !(speaking && (started || aud) && extra < 6)) { playing = false; hush(); if (!done) { done = true; if (ctl.onend) ctl.onend(); } return; }
    raf = requestAnimationFrame(tick);
  }
  function loop() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  const ctl = {
    onend: null, ontime: null,
    pause() { if (!playing) return; playing = false; if (synth) synth.pause(); if (aud) vstop(); },
    resume() {
      if (playing || ended) return;
      if (time >= total) { time = 0; done = false; cur = -1; }
      playing = true; if (synth && speaking) synth.resume(); if (aud && !vnode) vstart(); loop();
    },
    seek(sec) {
      time = Math.max(0, Math.min(total, +sec || 0)); done = false;
      const i = shotAt(time); enter(i, time - shots[i].t0 < 0.15); draw(); if (ctl.ontime) ctl.ontime(time);
    },
    get time() { return time; },
    get duration() { return total; },
    set rate(r) { if (vnode) { voff = vpos(); vat = ACX.currentTime; } rate = Math.max(0.1, +r || 1); if (vnode) vnode.playbackRate.value = rate; },
    get paused() { return !playing; },
    get shot() { return shotAt(time); },
    next() { const i = shotAt(time); if (i >= shots.length - 1) return ctl.end(); hush(); time = shots[i + 1].t0; extra = 0; cur = -1; if (!playing && !ended) { playing = true; loop(); } },  // jump to the next shot
    end() { hush(); time = total; extra = 0; cur = shots.length - 1;  // no last-line voice on skip
      if (!playing && !ended) { playing = true; loop(); } },  // jump to the end (fires onend)
    silence() { hush(); },
    get rate() { return rate; },
    stop() { ended = true; playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; hush(); if (ro) ro.disconnect(); else window.removeEventListener('resize', resize); },
  };
  resize(); loop();
  return ctl;
}

function warm(canvas, script, n = 4) {
  LOOK = script.look || 'a';  // pre-build background caches for the first n backgrounds of a script, in idle time
  const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), k = Math.min(r.width * dpr / W, r.height * dpr / H);
  if (!(k > 0)) return;
  const todo = [], seen = new Set();
  for (const sh of script.shots || []) {
    const b = BG[sh.bg] ? sh.bg : 'office', m = MOODS[sh.mood] ? sh.mood : BG[b].mood, key = b + m + !!sh.party;
    if (!seen.has(key) && todo.length < n) { seen.add(key); todo.push([b, m, sh.party]); }
  }
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 60));
  const next = () => { const j = todo.shift(); if (!j) return; CS = Math.min(1, Math.max(0.4, Math.round(k * 1.3 * 10) / 10)); getBg(j[0], j[1], j[2]); idle(next); };
  idle(next);
}
function level(b) {  // voice level curve of a decoded sprite: 60 values per second, fast attack, short release
  const d = b.getChannelData(0), hop = Math.max(1, Math.round(b.sampleRate / 60)), n = Math.floor(d.length / hop), e = new Float32Array(n);
  let l = 0;
  for (let i = 0; i < n; i++) { let q = 0; for (let k = i * hop; k < (i + 1) * hop; k += 2) q += d[k] * d[k]; const v = Math.sqrt(q / (hop / 2)); l += (v - l) * (v > l ? 0.6 : 0.3); e[i] = l; }
  return e;
}
function trim(env, o, d) {  // the part of a line [o, o+d] where the voice sounds: silence before and after is cut
  const i0 = Math.max(0, Math.floor(o * 60)), i1 = Math.min(env.length, Math.ceil((o + d) * 60));
  let pk = 0; for (let i = i0; i < i1; i++) pk = Math.max(pk, env[i]);
  const th = Math.max(0.01, pk * 0.08); let a = i0, b = i1 - 1;
  while (a < b && env[a] < th) a++; while (b > a && env[b] < th) b--;
  const s = Math.max(o, a / 60 - 0.02), e = Math.min(o + d, (b + 1) / 60 + 0.03);
  return e - s > 0.2 ? { o: s, d: e - s } : { o, d };
}
window.Stick = { play, warm, unlock, level, trim, duration: (s) => build(s).T };
})();
