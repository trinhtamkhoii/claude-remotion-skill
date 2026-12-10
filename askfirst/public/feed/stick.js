/* Stick-man reels drawn live on a canvas from a JSON script (port of studio/stick.py).
   Stick.play(canvas, script, {speak}) -> {pause, resume, seek, time, duration, rate, stop, onend, ontime} */
(() => {
'use strict';
const W = 1080, H = 1920, GROUND = 1405, PI = Math.PI, RAD = PI / 180;
const INK = [22, 22, 28], LIME = [190, 242, 40], RED = [255, 64, 72], WHITE = [255, 255, 255], PINK = [255, 45, 85];
const FONTS = { bold: '800 #px Poppins, system-ui, sans-serif', black: '900 #px Poppins, system-ui, sans-serif',
  anton: '#px Anton, Impact, "Arial Narrow Bold", sans-serif', emo: '#px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif' };
let c = null, UI = {};               // current 2D context, script ui labels
const T = (k, d) => UI[k] || d;

// ---------------------------------------------------------------- tiny drawing kit
const colCache = new Map();
function css(col, a = 255) {
  const key = ((col[0] * 256 + col[1]) * 256 + col[2]) * 256 + (a | 0);
  let s = colCache.get(key);
  if (!s) colCache.set(key, s = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${(a / 255).toFixed(3)})`);
  return s;
}
const fill = (col, a) => { c.fillStyle = css(col, a); c.fill(); };
const stroke = (col, w, a) => { c.strokeStyle = css(col, a); c.lineWidth = w; c.stroke(); };
const fs = (col, w = 6, a) => { fill(col, a); stroke(INK, w, a); };   // fill then ink outline
function rrp(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2)); c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
const circ = (x, y, r) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, 2 * PI); };
const oval = (l, t, r, b) => { c.beginPath(); c.ellipse((l + r) / 2, (t + b) / 2, Math.abs(r - l) / 2, Math.abs(b - t) / 2, 0, 0, 2 * PI); };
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
function text(txt, x, y, k, s, col, st = 0, scol = INK, a = 255, align = 'center') {  // text_c / drawString
  font(k, s); c.textAlign = align;
  if (st) { c.strokeStyle = css(scol, a); c.lineWidth = st; c.strokeText(txt, x, y); }
  c.fillStyle = css(col, a); c.fillText(txt, x, y);
}
function emoji(ch, x, y, size, a = 1) {
  if (size < 1) return;
  font('emo', size); c.textAlign = 'center'; c.globalAlpha = a; c.fillStyle = '#000'; c.fillText(ch, x, y + size * 0.36); c.globalAlpha = 1;
}
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (k) => Math.max(0, Math.min(1, k));
const ease = (k) => (k = clamp01(k), k * k * (3 - 2 * k));
const back = (k) => (k = clamp01(k), 1 + 2.9 * (k - 1) ** 3 + 1.9 * (k - 1) ** 2);
function rng(seed) {  // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
let fr = Math.random;               // per-frame jitter source (reseeded every 1/30 s like the Python renderer)
const uni = (a, b) => a + (b - a) * fr();
const glows = new Map();            // soft radial glow at origin (replaces skia blur), cached
function glow(x, y, r, sigma, col, a) {
  const key = r + ',' + sigma + ',' + col + ',' + a; let g = glows.get(key);
  const R = r + 2 * sigma;
  if (!g) { g = c.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, css(col, a)); g.addColorStop(Math.max(0, (r - sigma) / R), css(col, a * 0.85)); g.addColorStop(1, css(col, 0)); glows.set(key, g); }
  c.save(); c.translate(x, y); c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, 2 * PI); c.fill(); c.restore();
}

// ---------------------------------------------------------------- figure
function ik(o, t, a, b, bend) {
  const dx = t[0] - o[0], dy = t[1] - o[1], L = Math.hypot(dx, dy);
  const d = Math.max(1e-3, Math.min(L, a + b - 0.5)), base = Math.atan2(dy, dx);
  const ang = base + bend * Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const k = d / Math.max(1e-3, L);
  return [[o[0] + Math.cos(ang) * a, o[1] + Math.sin(ang) * a], [o[0] + dx * k, o[1] + dy * k]];
}
const P_ = (lh, rh, lf, rf, o = {}) => Object.assign({ lh, rh, lf, rf }, o);
const POSES = {  // hand / foot targets relative to the hip, at scale 1
  stand: P_([-62, 18], [62, 18], [-30, 236], [30, 236]),
  sad: P_([-48, 30], [48, 30], [-24, 236], [24, 236], { tilt: 12 }),
  arms_up: P_([-110, -370], [110, -370], [-40, 234], [40, 234]),
  point_r: P_([-62, 18], [215, -180], [-30, 236], [30, 236]),
  point_l: P_([-215, -180], [62, 18], [-30, 236], [30, 236]),
  yell_r: P_([-70, -10], [215, -190], [-50, 232], [40, 236], { lean: 8 }),
  hold: P_([-26, -70], [26, -70], [-30, 236], [30, 236]),
  carry: P_([-40, -40], [40, -40], [-24, 236], [24, 236], { tilt: 10 }),
  shove_r: P_([170, -150], [200, -130], [-60, 230], [50, 236], { lean: 14 }),
  phone: P_([-14, -125], [14, -125], [-30, 236], [30, 236]),
  phone_up: P_([-16, -200], [16, -200], [-40, 234], [40, 234], { lean: -6 }),
  film: P_([-60, 18], [70, -300], [-30, 236], [30, 236]),
  laugh: P_([-30, -40], [30, -40], [-36, 236], [36, 236], { lean: -8 }),
  cheeks: P_([-74, -215], [74, -215], [-26, 236], [26, 236]),
  beg: P_([-10, -190], [10, -190], [-95, 112], [95, 112], { kneel: true }),
  sit_feet: P_([-58, -300], [58, -300], [215, -40], [235, -60], { lean: -14, sit: true }),
  contract: P_([-62, 18], [95, -370], [-30, 236], [30, 236]),
  cross: P_([40, -95], [-40, -95], [-40, 236], [40, 236]),
  grab_r: P_([-62, 18], [150, -150], [-40, 236], [40, 236]),
  dragged: P_([-160, -230], [-120, -260], [60, 228], [120, 222], { lean: -22 }),
  shock: P_([-120, -200], [120, -200], [-40, 234], [40, 234]),
  drop_cup: P_([-120, -200], [130, -90], [-40, 234], [40, 234]),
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
  o.kneel = k > 0.5 ? b.kneel : a.kneel; o.sit = k > 0.5 ? b.sit : a.sit;
  return o;
}
const L_ = (skin, shirt, hair, style, o = {}) => Object.assign({ skin, shirt, hair, style }, o);
const LOOKS = {
  me: L_([255, 222, 196], [88, 196, 170], [112, 68, 38], 'bun', { glasses: 1 }),
  me_suit: L_([255, 222, 196], [34, 34, 42], [112, 68, 38], 'bun', { glasses: 1, lips: 1, collar: 1 }),
  boss: L_([250, 210, 176], [250, 250, 250], INK, 'bald', { mustache: 1, tie: [222, 40, 52], bw: 118 }),
  nephew: L_([255, 224, 200], [146, 84, 206], [250, 206, 70], 'swoop', { shades: 1 }),
  cw_red: L_([255, 222, 200], [150, 92, 210], [236, 52, 44], 'bob'),
  cw_beard: L_([244, 196, 160], [250, 196, 30], [120, 72, 36], 'short', { beard: 1, bw: 100 }),
  cw_blue: L_([226, 176, 140], [52, 130, 236], [30, 26, 26], 'short'),
  guard: L_([214, 160, 120], [40, 56, 104], [30, 26, 26], 'cap', { badge: 1, bw: 104 }),
  leo: L_([250, 214, 184], [236, 120, 60], [70, 46, 30], 'swoop'),
  mia: L_([232, 184, 150], [240, 90, 150], [40, 30, 28], 'bob'),
  sam: L_([255, 226, 204], [70, 160, 230], [200, 140, 60], 'short', { glasses: 1 }),
  dan: L_([198, 146, 110], [60, 60, 72], [24, 22, 22], 'short'),
  max: L_([255, 218, 190], [120, 200, 90], [160, 90, 50], 'short'),
  gran: L_([250, 214, 190], [196, 112, 168], [214, 214, 220], 'bun', { glasses: 1 }),
};

function hairBack(lk, r) {
  if (lk.style === 'bob') { rrp(-r * 1.12, -r * 1.12, r * 2.24, r * 1.87, r * 0.7); fs(lk.hair); }
}
function hairFront(lk, r) {
  const st = lk.style, hc = lk.hair;
  if (st === 'bun') {
    circ(0, -r * 1.08, r * 0.42); fs(hc);
    c.beginPath(); c.moveTo(-r, -r * 0.05); c.bezierCurveTo(-r * 1.05, -r * 1.25, r * 1.05, -r * 1.25, r, -r * 0.05);
    c.bezierCurveTo(r * 0.55, -r * 0.62, -r * 0.2, -r * 0.7, -r, -r * 0.05); c.closePath(); fs(hc);
  } else if (st === 'short' || st === 'bob' || st === 'swoop') {
    c.beginPath(); c.moveTo(-r, -r * 0.1); c.bezierCurveTo(-r * 1.1, -r * 1.3, r * 1.1, -r * 1.3, r, -r * 0.1);
    if (st === 'swoop') { c.bezierCurveTo(r * 0.9, -r * 0.5, r * 0.2, -r * 0.55, -r * 0.3, -r * 0.62); c.lineTo(-r * 1.2, -r * 0.55); }
    else c.bezierCurveTo(r * 0.6, -r * 0.62, -r * 0.6, -r * 0.62, -r, -r * 0.1);
    c.closePath(); fs(hc);
  } else if (st === 'bald') {
    for (const sx of [-1, 1]) {
      c.beginPath(); c.moveTo(sx * r * 0.98, -r * 0.05); c.quadraticCurveTo(sx * r * 1.15, -r * 0.45, sx * r * 0.82, -r * 0.62);
      c.quadraticCurveTo(sx * r * 0.8, -r * 0.25, sx * r * 0.98, -r * 0.05); fill([60, 50, 46]); stroke(INK, 5);
    }
    c.beginPath(); c.ellipse(-r * 0.3, -r * 0.71, r * 0.25, r * 0.21, 0, 200 * RAD, 270 * RAD); stroke(WHITE, 6, 200);
  } else if (st === 'cap') {
    c.beginPath(); c.moveTo(-r, -r * 0.35); c.bezierCurveTo(-r, -r * 1.35, r, -r * 1.35, r, -r * 0.35); c.closePath(); fs(lk.shirt);
    rrp(-r * 1.15, -r * 0.48, r * 2.3, r * 0.24, r * 0.12); fill(INK);
    circ(0, -r * 0.8, r * 0.14); fill([250, 204, 60]);
  }
}

function face(lk, r, ex, t, talk) {
  const ey = -r * 0.05, big = ex === 'shock' || ex === 'scared';
  const blink = (t * 1.3) % 3.7 < 0.12 && !big;
  for (const sx of [-1, 1]) {
    const x = sx * r * 0.36;
    if (big) { circ(x, ey, r * 0.24); fs(WHITE, 5); circ(x, ey, r * 0.08); fill(INK); }
    else if (ex === 'laugh' || blink) { c.beginPath(); c.moveTo(x - r * 0.14, ey + r * 0.03); c.quadraticCurveTo(x, ey - r * 0.14, x + r * 0.14, ey + r * 0.03); stroke(INK, 6); }
    else if (ex === 'smug' || ex === 'evil') {
      circ(x, ey, r * 0.1); fill(INK); line(x - r * 0.16, ey - r * 0.06, x + r * 0.16, ey - r * 0.06, lk.skin, 9);
      line(x - r * 0.16, ey - r * 0.03, x + r * 0.16, ey - r * 0.03, INK, 5);
    } else { circ(x, ey, r * 0.1); fill(INK); }
    const by = ey - r * 0.32;
    if (ex === 'angry' || ex === 'evil') line(x - sx * r * 0.18, by + r * 0.1, x + sx * r * 0.14, by - r * 0.08, INK, 8);
    else if (ex === 'sad' || ex === 'cry' || ex === 'scared') line(x - sx * r * 0.16, by - r * 0.08, x + sx * r * 0.14, by + r * 0.04, INK, 7);
    else if (ex === 'smug') line(x - r * 0.15, by - (sx > 0 ? r * 0.1 : 0), x + r * 0.15, by - (sx > 0 ? r * 0.06 : 0), INK, 7);
    else if (big) line(x - r * 0.15, by - r * 0.14, x + r * 0.15, by - r * 0.14, INK, 7);
  }
  if (lk.glasses) { for (const sx of [-1, 1]) { circ(sx * r * 0.36, ey, r * 0.27); stroke(INK, 6); } line(-r * 0.09, ey, r * 0.09, ey, INK, 6); }
  if (lk.shades) {
    for (const sx of [-1, 1]) { rrp(sx * r * 0.36 - r * 0.27, ey - r * 0.16, r * 0.54, r * 0.32, r * 0.12); fill(INK); }
    line(-r * 0.12, ey - r * 0.06, r * 0.12, ey - r * 0.06, INK, 6);
  }
  let my = r * 0.45;
  const lipc = lk.lips ? [200, 30, 50] : INK;
  if (lk.mustache) {
    c.beginPath(); c.moveTo(-r * 0.42, my - r * 0.02); c.quadraticCurveTo(-r * 0.2, my - r * 0.3, 0, my - r * 0.16);
    c.quadraticCurveTo(r * 0.2, my - r * 0.3, r * 0.42, my - r * 0.02); c.quadraticCurveTo(0, my - r * 0.02, -r * 0.42, my - r * 0.02); fill([50, 40, 38]);
    my += r * 0.08;
  }
  if (lk.beard) {
    c.beginPath(); c.moveTo(-r * 0.95, -r * 0.05); c.bezierCurveTo(-r * 0.9, r * 1.35, r * 0.9, r * 1.35, r * 0.95, -r * 0.05);
    c.bezierCurveTo(r * 0.6, r * 0.4, -r * 0.6, r * 0.4, -r * 0.95, -r * 0.05); fill(lk.hair); stroke(INK, 5);
  }
  const wide = ex === 'laugh' || big;
  if (wide || talk > 0.15) {
    const hgt = r * (wide ? 0.42 : 0.12 + 0.3 * talk), wid = r * (ex !== 'shock' ? 0.42 : 0.3);
    c.beginPath();
    if (ex === 'laugh') {
      c.moveTo(-wid, my - r * 0.08); c.quadraticCurveTo(0, my - r * 0.02, wid, my - r * 0.08); c.quadraticCurveTo(wid * 0.8, my + hgt, 0, my + hgt);
      c.quadraticCurveTo(-wid * 0.8, my + hgt, -wid, my - r * 0.08);
    } else if (ex === 'sad' || ex === 'cry') c.ellipse(0, my + hgt * 0.2, wid * 0.8, hgt * 0.5, 0, 0, 2 * PI);
    else c.ellipse(0, my + hgt * 0.15, wid * 0.75, hgt * 0.6, 0, 0, 2 * PI);
    fill([150, 30, 40]); stroke(INK, 5);
    if (ex === 'laugh' || ex === 'cry' || hgt > r * 0.3) { circ(0, my + hgt * 0.5, r * 0.12); fill([240, 110, 120]); }
  } else {
    c.beginPath();
    if (ex === 'smile' || ex === 'smug' || ex === 'evil') {
      const k = ex === 'smile' ? 0.3 : 0.2;
      c.moveTo(-r * 0.3, my - r * 0.04); c.quadraticCurveTo(r * (ex === 'smug' ? 0.05 : 0), my + r * k, r * 0.32, my - r * (ex === 'smug' ? 0.12 : 0.04));
    } else if (ex === 'sad' || ex === 'cry') { c.moveTo(-r * 0.26, my + r * 0.1); c.quadraticCurveTo(0, my - r * 0.14, r * 0.26, my + r * 0.1); }
    else if (ex === 'angry') { c.moveTo(-r * 0.26, my + r * 0.04); c.lineTo(r * 0.26, my - r * 0.02); }
    else { c.moveTo(-r * 0.16, my); c.lineTo(r * 0.16, my); }
    stroke(lipc, lk.lips ? 7 : 6);
  }
  if (ex === 'cry') {
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) { const ph = (t * 2.2 + i / 3) % 1; circ(sx * r * (0.42 + ph * 0.08), ey + r * 0.2 + ph * r * 0.95, r * 0.075); fill([90, 180, 255]); }
      line(sx * r * 0.38, ey + r * 0.18, sx * r * 0.44, ey + r * 0.9, [120, 200, 255], 7, 200);
    }
  }
  if (big || lk.sweat) { const ph = (t * 1.5) % 1; circ(r * 0.95, -r * 0.55 + ph * r * 0.5, r * 0.1); fill([120, 200, 255]); }
  if (ex === 'angry') {
    c.save(); c.translate(r * 0.75, -r * 0.85);
    for (const a of [0, 90]) { c.save(); c.rotate((a + 45) * RAD); line(-r * 0.15, 0, -r * 0.04, 0, RED, 6); line(r * 0.04, 0, r * 0.15, 0, RED, 6); c.restore(); }
    c.restore();
  }
}

function figure(x, g, s, look, pose, ex, t, talk, flip, prop, trem) {
  const lk = LOOKS[look] || LOOKS.me, bw = lk.bw || 92, p = Object.assign({}, pose);
  if (flip) { for (const k of PK) p[k] = [-p[k][0], p[k][1]]; p.lean = -(p.lean || 0); p.tilt = -(p.tilt || 0); }
  const feetY = p.kneel ? 124 : p.sit ? 150 : Math.max(p.lf[1], p.rf[1]);
  const X = x + (trem ? uni(-trem, trem) : 0), Y = g - feetY * s;
  c.save(); c.translate(X, Y); c.scale(s, s);
  if (p.sit) {
    rrp(-95, -250, 40, 270, 16); fill([40, 40, 52]); rrp(-95, 8, 200, 34, 14); fill([40, 40, 52]);
    rect(-6, 40, 8, 120, [60, 60, 70]); line(-70, 130, 80, 130, [60, 60, 70], 12);
    for (const wx of [-70, 80]) { circ(wx, 140, 12); fill(INK); }
  }
  for (const [side, key] of [[-1, 'lf'], [1, 'rf']]) {
    const hp = [side * 22, 0];
    let [knee, foot] = ik(hp, p[key], 122, 122, -side * (p.sit ? -1 : 1));
    if (p.kneel) { knee = [side * 46, 112]; foot = [side * 150, 100]; }
    c.beginPath(); c.moveTo(hp[0], hp[1]); c.lineTo(knee[0], knee[1]); c.lineTo(foot[0], foot[1]); stroke(INK, 14);
    c.beginPath(); c.ellipse(foot[0] + side * 8, foot[1] + 1, 24, 11, 0, 0, 2 * PI); fill(INK);
  }
  const lean = (p.lean || 0) * RAD, cl = Math.cos(lean), sl = Math.sin(lean), top = -172;
  c.save(); c.rotate(lean);
  rrp(-bw / 2, top, bw, 14 - top, bw * 0.36); fs(lk.shirt);
  if (lk.tie) { poly([-9, top + 6, 9, top + 6, 14, top + 100, 0, top + 118, -14, top + 100]); fs(lk.tie, 4); }
  if (lk.collar) { poly([-24, top + 2, 0, top + 46, 24, top + 2]); fs(WHITE, 4); line(0, top + 46, 0, 10, [70, 70, 80], 3); }
  if (lk.badge) { circ(-bw * 0.22, top + 50, 13); fs([250, 204, 60], 3); }
  const hands = {};
  for (const [side, key] of [[-1, 'lh'], [1, 'rh']]) {
    const sh = [side * (bw / 2 - 14), top + 18]; let tgt = p[key];
    if (lean) tgt = [tgt[0] * cl + tgt[1] * sl, -tgt[0] * sl + tgt[1] * cl];   // undo the body lean for the hand target
    const [el, hd] = ik(sh, tgt, 96, 92, -side);
    c.beginPath(); c.moveTo(sh[0], sh[1]); c.lineTo(el[0], el[1]); c.lineTo(hd[0], hd[1]); stroke(INK, 14);
    circ(hd[0], hd[1], 13); fill(lk.skin); stroke(INK, 5);
    hands[key] = [X + s * (hd[0] * cl - hd[1] * sl), Y + s * (hd[0] * sl + hd[1] * cl)];
  }
  const r = 74;
  c.save(); c.translate(0, top - r + 8); c.rotate((p.tilt || 0) * RAD);
  hairBack(lk, r); circ(0, 0, r); fill(lk.skin); stroke(INK, 7);
  face(lk, r, ex, t, talk); hairFront(lk, r);
  c.restore(); c.restore(); c.restore();
  hands.mid = [(hands.lh[0] + hands.rh[0]) / 2, (hands.lh[1] + hands.rh[1]) / 2];
  if (prop) drawProp(prop, hands, s, t);
}

// ---------------------------------------------------------------- props
const PROP_AT = { cake: 'mid', box: 'mid', phone: 'mid' };
function drawProp(prop, hands, s, t) {
  const name = typeof prop === 'string' ? prop : prop.k, [x, y] = hands[PROP_AT[name] || 'rh'];
  c.save(); c.translate(x, y); c.scale(s, s);
  if (name === 'cake') {
    rrp(-95, -70, 190, 70, 18); fs([255, 160, 196]); rrp(-105, -8, 210, 18, 8); fs(WHITE, 5);
    for (let i = -2; i < 3; i++) { circ(i * 36, -60, 9); fill(WHITE); }
    for (const i of [-1, 0, 1]) { rrp(i * 42 - 6, -118, 12, 48, 4); fs([120, 190, 255], 3); oval(i * 42 - 9, -146 - 4 * Math.sin(t * 18 + i), i * 42 + 9, -118); fill([255, 190, 40]); }
  } else if (name === 'box') {
    rrp(-110, -90, 220, 130, 6); fs([206, 150, 92]); line(-110, -60, 110, -60, INK, 4);
    line(-50, -90, -50, -150, [60, 150, 60], 8); circ(-62, -150, 16); fill([80, 190, 80]); circ(-38, -140, 16); fill([80, 190, 80]);
    rrp(20, -138, 52, 52, 8); fs(WHITE, 4);
  } else if (name === 'phone' || name === 'phone_r') {
    glow(0, -20, 70, 30, [120, 230, 255], 140);
    rrp(-32, -70, 64, 112, 12); fill(INK); rrp(-25, -61, 50, 92, 7); fill([150, 236, 255]);
  } else if (name === 'cup') {
    rrp(-26, -60, 52, 66, 8); fs(WHITE, 5); rect(-26, -42, 26, -22, [150, 90, 50]);
  } else if (name === 'cup_fall') {
    const k = (t * 3) % 1;
    c.save(); c.translate(30, 40 + k * 160); c.rotate((120 * k + 40) * RAD); rrp(-26, -60, 52, 66, 8); fs(WHITE, 5); c.restore();
    for (let i = 0; i < 6; i++) { circ(10 + i * 14 - 30, 60 + k * 100 + (i % 3) * 25, 10 - i); fill([130, 80, 40]); }
  } else if (name === 'contract') {
    c.rotate(-10 * RAD); rrp(-50, -150, 110, 140, 6); fs(WHITE, 5);
    for (let i = 0; i < 5; i++) line(-34, -126 + i * 20, 42, -126 + i * 20, [150, 150, 160], 5);
    c.beginPath(); c.moveTo(-30, -30); c.bezierCurveTo(-10, -55, 0, -10, 20, -36); c.lineTo(44, -30); stroke([40, 80, 200], 4);
  }
  c.restore();
}

// ---------------------------------------------------------------- backgrounds
const grads = new Map();
function grad(y0, y1, c0, c1) {
  const key = y0 + ',' + y1 + ',' + c0 + ',' + c1; let g = grads.get(key);
  if (!g) { g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, css(c0)); g.addColorStop(1, css(c1)); grads.set(key, g); }
  c.fillStyle = g; c.fillRect(-400, y0, W + 800, y1 - y0);
}
const skylines = new Map();         // precomputed building + window rects per (y, seed)
function skyline(y, col, seed, lit) {
  const key = y + ',' + seed + ',' + !!lit; let sk = skylines.get(key);
  if (!sk) {
    const R = rng(seed * 7919 + 1), ri = (a, b) => a + Math.floor(R() * (b - a + 1)), b = [], w = [];
    for (let x = -300; x < W + 300;) {
      const bw = ri(90, 170), bh = ri(160, 460); b.push(x, y - bh, bw, bh + 4);
      if (lit) for (let wy = y - bh + 24; wy < y - 20; wy += 46) for (let wx = x + 16; wx < x + bw - 24; wx += 34) if (R() < 0.55) w.push(wx, wy);
      x += bw + ri(6, 20);
    }
    skylines.set(key, sk = { b, w });
  }
  c.beginPath(); for (let i = 0; i < sk.b.length; i += 4) c.rect(sk.b[i], sk.b[i + 1], sk.b[i + 2], sk.b[i + 3]); fill(col);
  if (lit) { c.beginPath(); for (let i = 0; i < sk.w.length; i += 2) c.rect(sk.w[i], sk.w[i + 1], 16, 22); fill(lit); }
}
function floor(col, y = 900) { rect(-400, y, W + 400, H + 400, col); rect(-400, y, W + 400, y + 14, col.map(v => Math.max(0, v - 30))); }
const BALLOON = [[255, 80, 100], [255, 200, 40], [80, 190, 255], [150, 220, 80], [190, 110, 240]];

function bgOffice(t, party) {
  grad(-300, 900, [246, 232, 214], [238, 220, 198]);
  rrp(70, 230, 940, 560, 16); fill([168, 214, 246]);
  skyline(790, [122, 168, 214], 3); skyline(790, [98, 146, 198], 9);
  rrp(70, 230, 940, 560, 16); stroke(WHITE, 16);
  for (const xx of [383, 696]) line(xx, 230, xx, 790, WHITE, 12);
  rect(-400, 900, W + 400, H + 400, [188, 140, 100]); grad(900, 1000, [170, 124, 88], [188, 140, 100]);
  for (const dx of [-60, 760]) {
    rrp(dx, 850, 380, 40, 8); fill([120, 84, 60]); rect(dx + 20, 890, dx + 40, 1040, [90, 62, 44]); rect(dx + 340, 890, dx + 360, 1040, [90, 62, 44]);
    rrp(dx + 110, 720, 160, 110, 10); fill([44, 48, 60]); rrp(dx + 122, 732, 136, 86, 6); fill([120, 200, 240]);
    rect(dx + 180, 830, dx + 200, 852, [44, 48, 60]);
  }
  rrp(470, 800, 140, 110, 14); fill([214, 96, 70]);
  for (const a of [-40, -15, 15, 40]) { c.save(); c.translate(540, 800); c.rotate(a * RAD); oval(-24, -170, 24, 0); fill([70, 170, 90]); c.restore(); }
  if (!party) return;
  [[90, 210], [150, 170], [210, 225], [880, 200], [950, 160], [1000, 230], [520, 120]].forEach(([bx, by], i) => {
    const yy = by + 8 * Math.sin(t * 2 + i);
    line(bx, yy + 60, bx + 10, yy + 230, [120, 120, 120], 3);
    oval(bx - 44, yy - 58, bx + 44, yy + 58); fill(BALLOON[i % 5]); oval(bx - 22, yy - 40, bx - 8, yy - 14); fill(WHITE, 150);
  });
  c.beginPath(); c.moveTo(0, 60); for (let i = 0; i < 12; i++) c.quadraticCurveTo(i * 95 + 47, 130, i * 95 + 95, 60); stroke([255, 120, 170], 10);
  for (let i = 0; i < 12; i++) { const x0 = i * 95 + 20; poly([x0, 80, x0 + 50, 80, x0 + 25, 140]); fill(BALLOON[i % 5]); }
  rrp(250, 300, 580, 110, 14); fill([255, 90, 140]); text(T('bday', 'HAPPY BIRTHDAY'), 540, 378, 'anton', 72, WHITE);
}
function bgStreet(t) {
  grad(-300, 1000, [14, 22, 52], [40, 54, 100]);
  skyline(1000, [26, 34, 70], 5, [255, 214, 110]); skyline(1010, [20, 26, 54], 11, [250, 190, 90]);
  rect(-400, 1000, W + 400, H + 400, [44, 50, 74]); rect(-400, 1000, W + 400, 1030, [70, 76, 104]);
  for (let i = 0; i < 6; i++) { oval(80 + i * 190, 1150 + (i % 2) * 120, 240 + i * 190, 1176 + (i % 2) * 120); fill([90, 110, 160], 120); }
  rect(860, 470, 880, 1010, [20, 22, 30]); line(870, 480, 790, 470, [20, 22, 30], 16);
  glow(780, 500, 110, 60, [255, 220, 140], 110); circ(780, 490, 26); fill([255, 236, 170]);
}
function bgTower(t) {
  grad(-300, 1300, [96, 186, 255], [196, 232, 255]);
  [[160, 260], [880, 380], [520, 170]].forEach(([cx, cy], i) => {
    const x = cx + 14 * Math.sin(t * 0.6 + i); c.beginPath();
    for (const [dx, dy, r] of [[0, 0, 60], [55, 10, 48], [-55, 12, 46], [25, -30, 50]]) { c.moveTo(x + dx + r, cy + dy); c.arc(x + dx, cy + dy, r, 0, 2 * PI); }
    fill(WHITE);
  });
  const tw = () => poly([300, 1300, 370, 230, 720, 230, 790, 1300]);
  tw(); fill([70, 130, 200]);
  c.beginPath();
  for (let i = 1; i < 24; i++) { const y = 230 + i * 46, k = (y - 230) / 1070; c.moveTo(370 - 70 * k, y); c.lineTo(720 + 70 * k, y); }
  stroke([150, 210, 255], 5);
  c.beginPath(); for (let j = 1; j < 6; j++) { c.moveTo(370 + j * 58, 230); c.lineTo(300 + j * 82, 1300); } stroke([40, 96, 160], 5);
  tw(); stroke(INK, 8);
  rect(-400, 1290, W + 400, H + 400, [150, 156, 170]);
  for (const tx of [120, 960]) {
    rect(tx - 10, 1150, tx + 10, 1300, [110, 76, 50]); circ(tx, 1110, 80); fill([90, 180, 90]);
    c.beginPath(); c.arc(tx - 50, 1150, 55, 0, 2 * PI); c.moveTo(tx + 105, 1150); c.arc(tx + 50, 1150, 55, 0, 2 * PI); fill([80, 170, 80]);
  }
}
function bgBedroom() {
  grad(-300, 900, [196, 210, 240], [176, 192, 230]); floor([150, 110, 84]);
  rrp(120, 260, 300, 330, 14); fill([40, 50, 100]); circ(330, 350, 34); fill([250, 240, 200]);
  for (let i = 0; i < 6; i++) { circ(160 + i * 45, 300 + (i * 37) % 200, 4); fill(WHITE); }
  rrp(120, 260, 300, 330, 14); stroke(WHITE, 14); line(270, 260, 270, 590, WHITE, 10);
  rrp(640, 300, 200, 260, 6); fs([255, 120, 90]); circ(740, 410, 60); fill([255, 210, 80]);
  rrp(560, 760, 520, 190, 30); fill([90, 120, 200]); rrp(560, 700, 140, 90, 30); fill([250, 250, 250]);
  rrp(540, 940, 560, 40, 10); fill([110, 76, 50]);
}
function bgGym() {
  grad(-300, 900, [210, 214, 222], [190, 196, 206]); floor([70, 74, 86]);
  rrp(90, 250, 520, 520, 12); fill([200, 228, 245]); stroke([150, 150, 160], 14);
  line(160, 300, 300, 700, WHITE, 10, 160);
  rrp(680, 560, 360, 26, 8); fill([60, 60, 70]);
  for (let i = 0; i < 5; i++) { const x = 710 + i * 68; circ(x, 640, 26); fill([40, 40, 48]); circ(x, 640, 12); fill([120, 120, 130]); }
  rrp(680, 700, 360, 26, 8); fill([60, 60, 70]);
  text('GYM', 860, 400, 'anton', 120, [230, 70, 60]);
}
function bgKitchen() {
  grad(-300, 900, [250, 240, 220], [240, 228, 204]); floor([200, 190, 176]);
  for (const odd of [0, 1]) {
    c.beginPath();
    for (let y = 560; y < 900; y += 60) for (let x = 0; x < W; x += 60) if (((x / 60 | 0) + (y / 60 | 0)) % 2 === odd) c.rect(x, y, 58, 58);
    fill(odd ? WHITE : [230, 238, 240]);
  }
  rrp(0, 820, 760, 90, 6); fill([170, 120, 80]); rrp(-20, 800, 800, 30, 6); fill([90, 90, 100]);
  for (const x of [200, 330]) { circ(x, 790, 46); fill([40, 40, 48]); }
  rrp(820, 380, 220, 530, 20); fs([235, 240, 245]); line(820, 560, 1040, 560, INK, 6);
  rrp(120, 300, 360, 180, 10); fill(WHITE); stroke([150, 120, 90], 10);
}
function bgPark(t) {
  grad(-300, 900, [120, 200, 255], [200, 236, 255]); floor([110, 190, 90]);
  [200, 760].forEach((cx, i) => { const x = cx + 10 * Math.sin(t * 0.5 + i); for (const [dx, r] of [[0, 56], [50, 44], [-50, 42]]) { circ(x + dx, 260, r); fill(WHITE); } });
  poly([380, H, 500, 900, 580, 900, 700, H]); fill([220, 200, 160]);
  for (const tx of [120, 960]) {
    rect(tx - 16, 640, tx + 16, 910, [110, 76, 50]); circ(tx, 560, 120); fill([70, 160, 80]);
    circ(tx - 70, 630, 80); fill([80, 170, 80]); circ(tx + 70, 630, 80); fill([80, 170, 80]);
  }
  rrp(700, 820, 220, 24, 6); fill([140, 90, 60]); rrp(700, 780, 220, 18, 6); fill([140, 90, 60]);
}
const FL = [WHITE, [255, 182, 200], [255, 140, 170], [250, 220, 230]];
function bgWedding(t) {
  grad(-300, 900, [252, 236, 226], [244, 220, 210]);
  for (let x = 40; x < W; x += 160) { rrp(x, 180, 120, 680, 18); fill([255, 246, 238]); }
  floor([196, 150, 112]);
  c.beginPath(); for (let i = 0; i < 9; i++) { c.moveTo(i * 135, 914); c.lineTo(i * 135 - 60, H); } stroke([176, 132, 96], 4);
  [70, 150, 230].forEach((y0, k) => {
    c.beginPath(); c.moveTo(-20, y0); c.quadraticCurveTo(270, y0 + 90, 540, y0 + 10); c.quadraticCurveTo(810, y0 + 90, 1100, y0); stroke([90, 80, 70], 3);
    for (let i = 0; i < 16; i++) {
      const u = i / 15, x = -20 + u * 1120, f = (u * 2) % 1, yy = y0 + 90 * 4 * f * (1 - f) * 0.5 + 6;
      const on = 0.65 + 0.35 * Math.sin(t * 3 + i * 1.7 + k);
      c.globalAlpha = on; glow(x, yy, 16, 10, [255, 214, 120], 110); c.globalAlpha = 1;
      circ(x, yy, 7); fill([255, 236, 160]);
    }
  });
  rect(330, 500, 356, 900, [236, 230, 220]); rect(724, 500, 750, 900, [236, 230, 220]);
  c.beginPath(); c.ellipse(540, 505, 197, 175, 0, PI, 2 * PI); stroke([236, 230, 220], 26);
  for (let i = 0; i < 26; i++) {
    const a = PI + PI * i / 25, x = 540 + 197 * Math.cos(a), y = 505 + 175 * Math.sin(a);
    circ(x, y, 26); fill([110, 170, 110]); circ(x + 6, y - 4, 20); fill(FL[i % 4]);
  }
  for (const side of [343, 737]) for (let j = 0; j < 6; j++) { circ(side + (j % 2 ? 8 : -8), 560 + j * 58, 20); fill(FL[(j + 1) % 4]); }
  rrp(360, 420, 360, 84, 14); fill([255, 90, 140]); text(T('bday', 'JUST MARRIED'), 540, 482, 'anton', 54, WHITE);
  for (const tx of [130, 950]) {
    oval(tx - 150, 820, tx + 150, 880); fill(WHITE);
    c.beginPath(); c.moveTo(tx - 150, 850); c.lineTo(tx - 165, 990); c.quadraticCurveTo(tx, 1020, tx + 165, 990); c.lineTo(tx + 150, 850); c.closePath();
    fill([250, 250, 250]); stroke([220, 214, 210], 4); oval(tx - 150, 820, tx + 150, 880); stroke([220, 214, 210], 4);
  }
  rect(124, 760, 136, 836, [200, 200, 210]);
  for (const [dx, dy, ci] of [[-18, 0, 1], [16, -6, 2], [0, -22, 0]]) { circ(130 + dx, 752 + dy, 16); fill(FL[ci]); }
  let y = 828;
  for (const [w, h] of [[150, 52], [110, 46], [72, 40]]) {
    y -= h; rrp(950 - w / 2, y, w, h, 8); fill([255, 252, 246]); stroke([230, 200, 190], 4);
    line(950 - w / 2 + 6, y + h * 0.35, 950 + w / 2 - 6, y + h * 0.35, [255, 170, 190], 5);
  }
  circ(950, 676, 12); fill([255, 120, 150]);
}
const BGS = { office: (t) => bgOffice(t, false), party: (t) => bgOffice(t, true), wedding: bgWedding, street: bgStreet,
  tower: bgTower, bedroom: bgBedroom, gym: bgGym, kitchen: bgKitchen, park: bgPark };

// ---------------------------------------------------------------- effects / HUD
let rainDrops = null;
function rain(t, a = 200) {
  if (!rainDrops) { const R = rng(7); rainDrops = []; for (let i = 0; i < 140; i++) rainDrops.push(-100 + R() * (W + 200), 1800 + R() * 800, R() * H); }
  c.beginPath();
  for (let i = 0; i < rainDrops.length; i += 3) {
    const x = rainDrops[i], y = ((rainDrops[i + 2] + t * rainDrops[i + 1]) % (H + 200)) - 100;
    c.moveTo(x, y); c.lineTo(x - 14, y + 46);
  }
  stroke([170, 200, 255], 4, a);
}
function splat(x, y, k, col = WHITE) {
  if (k <= 0 || k > 1.6) return;
  const s = back(Math.min(1, k / 0.25)), a = k < 1 ? 255 : 255 * (1.6 - k) / 0.6;
  c.save(); c.translate(x, y); c.scale(s, s); c.beginPath();
  for (let i = 0; i < 16; i++) { const ang = i / 16 * 2 * PI, r = i % 2 ? 60 : 120; c.lineTo(Math.cos(ang) * r, Math.sin(ang) * r); }
  c.closePath(); fill(col, a); stroke(INK, 7, a); c.restore();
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
  rrp(-w / 2 - 36, -120, w + 72, 160, 18); fill(WHITE, 230); stroke(col, 14);
  text(txt, -w / 2, 18, 'anton', 150, col, 0, INK, 255, 'left'); c.restore();
}
function bank(v, red, k) {
  if (k <= 0) return;
  const s = back(Math.min(1, k / 0.25));
  c.save(); c.translate(540, 330); c.scale(s, s);
  rrp(-270, -86, 540, 172, 34); fill(WHITE); stroke(INK, 8);
  text(T('bank', 'MY BANK ACCOUNT'), 0, -36, 'bold', 34, [120, 120, 130]);
  text('$' + Math.trunc(v).toLocaleString('en-US'), 0, 58, 'anton', 96, red ? RED : v > 1000 ? [30, 180, 80] : INK);
  c.restore();
}
function meter(items, k) {
  if (k <= 0) return;
  let x = 40;
  for (const [lab, val] of items) {
    const w = Math.max(measure('bold', 24, String(lab)), measure('anton', 64, String(val))) + 48;
    rrp(x, 268, w, 126, 20); fill([24, 28, 40], 225); stroke(WHITE, 4, 120);
    text(String(lab), x + w / 2, 304, 'bold', 24, [200, 206, 220]); text(String(val), x + w / 2, 376, 'anton', 64, LIME);
    x += w + 18;
  }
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
  for (let b = 0; b < 4; b++) {     // 4 stroke widths -> 4 draw calls instead of 48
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

// ---------------------------------------------------------------- viral captions
const isP = (s) => '.?!,:'.includes(s.slice(-1));   // same as Python `s[-1:] in ".?!,:"` (true for "")
function chunks(txt) {
  const words = txt.replace(/\|/g, ' ').split(/\s+/).filter(Boolean).map(wd =>
    [wd.replace(/[*~]/g, '').toUpperCase(), wd.includes('~') ? RED : wd.includes('*') ? LIME : WHITE]);
  const out = []; let cur = [];
  words.forEach((wc, i) => {
    cur.push(wc);
    const n = cur.length, short = cur.reduce((s, [w]) => s + w.length, 0) <= 13, nxt = i + 1 < words.length ? words[i + 1][0] : '';
    if (isP(wc[0]) || n >= 4 || (n === 3 && !((short && nxt.length <= 4) || isP(nxt)))) { out.push(cur); cur = []; }
  });
  if (cur.length) {
    const last = out[out.length - 1];
    if (last && cur.length === 1 && last.length < 4 && !isP(last[last.length - 1][0])) last.push(...cur); else out.push(cur);
  }
  const merged = [];
  for (const ch of out) {
    const p = merged[merged.length - 1];
    if (p && ch.length === 1 && ch[0][0].length <= 6 && p.length <= 4 && !isP(p[p.length - 1][0]) &&
        p.concat(ch).reduce((s, [w]) => s + w.length + 1, 0) <= 21) p.push(...ch);
    else merged.push(ch);
  }
  return merged;
}
function chunkTimes(cs, vlen) {
  const wts = cs.map(ch => ch.reduce((s, [w]) => s + w.length + 1, 0) + (isP(ch[ch.length - 1][0]) ? 4 : 0));
  const tot = wts.reduce((a, b) => a + b, 0) || 1; let t = 0;
  return wts.map(w => { const t0 = t; t += vlen * w / tot; return t0; });
}
function caption(sh, lt) {
  if (!sh.cs) { sh.cs = chunks(sh.line || ''); sh.ts = chunkTimes(sh.cs, sh.vlen); }
  const cs = sh.cs, ts = sh.ts;
  if (!cs.length || lt < 0) return;
  let i = 0; for (let j = 0; j < ts.length; j++) if (lt >= ts[j] - 0.05) i = j;
  const words = cs[i], k = lt - ts[i] + 0.05, sp = measure('black', 92, ' ') * 1.7;
  const tw = words.reduce((s, [w]) => s + measure('black', 92, w), 0) + sp * (words.length - 1);
  const s = Math.min(1, 980 / tw) * (0.75 + 0.25 * back(Math.min(1, k / 0.12)));
  c.save(); c.translate(540, 1440); c.scale(s, s);
  font('black', 92); c.textAlign = 'left'; c.lineWidth = 18; c.strokeStyle = '#000';
  let x = -tw / 2;
  for (const [w, col] of words) {
    c.fillStyle = 'rgba(0,0,0,0.47)'; c.fillText(w, x + 6, 8);
    c.strokeText(w, x, 0); c.fillStyle = css(col); c.fillText(w, x, 0);
    x += measure('black', 92, w) + sp;
  }
  c.restore();
}

// ---------------------------------------------------------------- reel
const clean = (s) => String(s || '').replace(/[*~]/g, '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
function build(script) {
  let t = 0;
  const shots = (script.shots || []).map(src => {
    const say = clean(src.say != null ? src.say : src.line), words = say ? say.split(' ').length : 0;
    const speech = Math.max(1.6, 0.36 * words + 0.5);
    const dur = src.duration != null ? +src.duration : Math.max(src.min || 0, speech) + (src.hold || 0);
    const sh = Object.assign({}, src, { say, t0: t, dur, vlen: Math.min(dur, speech - 0.12) });
    t += dur; return sh;
  });
  return { shots, T: t };
}
const talkEnv = (lt) => Math.max(0, Math.min(1, 0.55 + 0.45 * Math.sin(lt * 19) * Math.sin(lt * 7.3 + 1)));

function actor(a, lt, talking, scale) {
  const keys = [[0, a.pose || 'stand', a.face || 'neutral']].concat(a.keys || []);
  let pose = POSES[keys[0][1]] || POSES.stand, ex = keys[0][2];
  for (let i = 1; i < keys.length; i++) {
    const [kt, pn, fe] = keys[i];
    if (lt >= kt) {
      if (pn) pose = mixPose(pose, pn === 'walk' ? walkPose(lt * 1.8) : POSES[pn] || POSES.stand, ease((lt - kt) / 0.16));
      if (fe) ex = fe;
    }
  }
  if (a.walk && a.walk[0] <= lt && lt <= a.walk[1]) pose = walkPose(lt * 1.9);
  if (a.laughbob) pose = Object.assign({}, pose, { lean: (pose.lean || 0) + 6 * Math.sin(lt * 18) });
  let x = a.x != null ? a.x : 540;
  const g = a.g != null ? a.g : GROUND;
  for (const [t0, t1, x0, x1] of a.move || []) if (lt >= t0) x = lerp(x0, x1, ease((lt - t0) / Math.max(0.01, t1 - t0)));
  const inT = a.in_t || 0;
  if (a.in) {
    if (a.in === 'pop' && lt < inT) return;
    x = lerp(x + (a.in === 'left' ? -900 : a.in === 'right' ? 900 : 0), x, ease((lt - inT) / (a.in_d || 0.25)));
  }
  const bob = Math.sin(lt * 5 + x) * (a.bob != null ? a.bob : 3);
  let s = (a.s || 1) * scale;
  if (a.in === 'pop') s *= back(Math.min(1, (lt - inT) / 0.25));
  let prop = a.prop;
  if (Array.isArray(prop)) { let cur = null; for (const [kt, nm] of prop) if (lt >= kt) cur = nm; prop = cur; }
  figure(x, g + bob, s, a.who, pose, ex, lt, a.talks && talking ? talkEnv(lt) : 0, !!a.flip, prop, a.trem || 0);
}
function effect(fx, lt, t) {
  const k = fx.k, t0 = fx.t || 0;
  if (k === 'rain') rain(t);
  else if (k === 'splat') splat(fx.x, fx.y, lt - t0, fx.col);
  else if (k === 'bubble') { if (lt >= t0 && lt <= (fx.until != null ? fx.until : 99)) bubble(fx.txt, fx.x, fx.y, lt - t0, fx.tail, fx.col, fx.tcol, fx.size); }
  else if (k === 'stamp') { if (lt >= t0) stamp(fx.txt, fx.x, fx.y, lt - t0, fx.rot != null ? fx.rot : -12, fx.col); }
  else if (k === 'emoji') { if (lt >= t0) emoji(fx.ch, fx.x, fx.y - 10 * Math.sin(lt * 6), (fx.size || 120) * back(Math.min(1, (lt - t0) / 0.25))); }
  else if (k === 'money') { if (lt >= t0) moneyRain(lt - t0); }
  else if (k === 'speed') { if (lt >= t0) speedlines(t, fx.x, fx.y); }
  else if (k === 'flash') { if (t0 <= lt && lt < t0 + 0.15) rect(-500, -500, W + 500, H + 500, WHITE, 255 * (1 - (lt - t0) / 0.15)); }
  else if (k === 'dark') rect(-500, -500, W + 500, H + 500, [10, 10, 30], 150 * ease((lt - t0) / 0.5));
}
function frame(script, sh, i, lt, t, talking) {
  fr = rng(((t * 30) | 0) * 7 + i + 1);
  const cam = sh.cam || {}, z = lerp(cam.z0 != null ? cam.z0 : 1, cam.z1 != null ? cam.z1 : 1.07, ease(lt / sh.dur));
  let sx = 0, sy = 0;
  for (const [a, b, amp] of sh.shake || []) if (a <= lt && lt <= b) { sx += uni(-amp, amp); sy += uni(-amp, amp); }
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
  const cy = cam.cy != null ? cam.cy : 1000;
  c.save(); c.translate(540 + sx, cy + sy); c.scale(z, z); c.translate(-540 + (cam.x || 0), -cy);
  (BGS[sh.bg] || BGS.office)(t);
  const scale = script.scale || 1.25;
  for (const a of sh.actors || []) actor(a, lt, talking, scale);
  for (const fx of sh.fx || []) effect(fx, lt, t);
  c.restore();
  for (const fx of sh.fx || []) {
    if (fx.k === 'bank') {
      const k0 = fx.t0 || 0, k1 = fx.t1 != null ? fx.t1 : k0;
      const kk = lt < k0 ? 0 : (lt >= k1 || k1 === k0) ? 1 : (lt - k0) / (k1 - k0);
      bank(fx.from + (fx.to - fx.from) * (1 - (1 - kk) ** 3), fx.red && kk < 1, lt + 0.3);
    } else if (fx.k === 'meter') meter(fx.items || [], lt - (fx.t || 0) + 0.3);
  }
  if (!sh.nocap) caption(sh, lt);
  logo(1050, 70, 0.62);
  text(T('credit', 'Animated original story · AI voice'), 540, 1900, 'bold', 20, WHITE, 4, INK, 150);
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

function play(canvas, script, opts = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const { shots, T: total } = build(script);
  const synth = opts.speak && window.speechSynthesis ? speechSynthesis : null;
  if (synth) { pickVoice(script.lang); if (!voice) synth.addEventListener('voiceschanged', () => pickVoice(script.lang), { once: true }); }
  let time = 0, extra = 0, rate = 1, playing = true, raf = 0, last = 0, cur = -1, ended = false, done = false;
  let utter = null, speaking = false, started = false, base = [1, 0, 0];   // base = [scale, offX, offY]

  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(r.width * dpr)), ch = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const k = Math.min(cw / W, ch / H); base = [k, (cw - W * k) / 2, (ch - H * k) / 2];   // contain 9:16, like the feed videos
    if (!playing) draw();
  }
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(canvas); else window.addEventListener('resize', resize);

  const shotAt = (t) => { for (let i = 0; i < shots.length; i++) if (t < shots[i].t0 + shots[i].dur || i === shots.length - 1) return i; return 0; };
  function hush() { if (utter) { utter.onend = utter.onerror = null; utter = null; } speaking = started = false; if (synth) synth.cancel(); }
  function speak(i) {
    hush();
    if (!synth || !shots[i] || !shots[i].say) return;
    const u = new SpeechSynthesisUtterance(shots[i].say);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = script.lang || 'en-US';
    u.rate = Math.max(0.5, Math.min(2, 1.1 * rate));
    u.onstart = () => { if (utter === u) started = true; };   // no start (e.g. iOS without a tap) -> never hold the shot
    u.onend = u.onerror = () => { if (utter === u) { speaking = false; utter = null; } };
    utter = u; speaking = true; synth.speak(u);
  }
  function enter(i, fromStart) { cur = i; extra = 0; if (fromStart && playing) speak(i); else hush(); }

  function draw() {
    if (!shots.length) return;
    c = ctx; UI = script.ui || {};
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
    if (time + dt >= end && speaking && started && extra < 6) { time = Math.max(time, end - 1e-4); extra += dt; }  // hold for the voice
    else time = Math.min(total, time + dt);
    const j = shotAt(time);
    if (j !== cur && time < total) enter(j, true);
    draw();
    if (ctl.ontime) ctl.ontime(time);
    if (time >= total && !(speaking && started)) { playing = false; hush(); if (!done) { done = true; if (ctl.onend) ctl.onend(); } return; }
    raf = requestAnimationFrame(tick);
  }
  function loop() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  const ctl = {
    onend: null, ontime: null,
    pause() { if (!playing) return; playing = false; if (synth) synth.pause(); },
    resume() {
      if (playing || ended) return;
      if (time >= total) { time = 0; done = false; cur = -1; }
      playing = true; if (synth && speaking) synth.resume(); loop();
    },
    seek(sec) {
      time = Math.max(0, Math.min(total, +sec || 0)); done = false;
      const i = shotAt(time); enter(i, time - shots[i].t0 < 0.15); draw(); if (ctl.ontime) ctl.ontime(time);
    },
    get time() { return time; },
    get duration() { return total; },
    set rate(r) { rate = Math.max(0.1, +r || 1); },
    get rate() { return rate; },
    stop() { ended = true; playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; hush(); if (ro) ro.disconnect(); else window.removeEventListener('resize', resize); },
  };
  resize(); loop();
  return ctl;
}

window.Stick = { play, duration: (s) => build(s).T };
})();
