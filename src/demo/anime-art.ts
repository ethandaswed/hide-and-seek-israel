// Dessin « anime » de la présentation : les illustrations des personnages (détourées), les ciels, la ville, la carte et les effets.
export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ramp = (x, a, b) => clamp((x - a) / (b - a));
export const lerp = (a, b, k) => a + (b - a) * k;
export const ease = (k) => k * k * (3 - 2 * k);
export const out = (k) => 1 - Math.pow(1 - k, 3);
export const back = (k) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
export const rnd = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// Réglage partagé : graphismes simplifiés sur les téléphones lents
export const Q = { low: false };

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const cache = new Map();
const memo = (key, make) => cache.get(key) || (cache.set(key, make()), cache.get(key));

// ---------- Les personnages : tes illustrations ----------
export const KEYS = [
  'sentinelle',
  'spectre',
  'eclaireur',
  'leurre',
  'lievre',
  'artificier',
  'gardien',
  'ingenieur',
  'pisteur',
  'commandant',
];
// Hauteur des yeux dans le portrait (pour les gros plans)
const EYES = {
  sentinelle: 0.55,
  spectre: 0.58,
  eclaireur: 0.57,
  leurre: 0.52,
  lievre: 0.58,
  artificier: 0.57,
  gardien: 0.37,
  ingenieur: 0.59,
  pisteur: 0.31,
  commandant: 0.54,
};
const images = {};
export function load() {
  for (const n of ['soir', 'nuit', 'jour', 'victoire']) decor(n, innerWidth > innerHeight);
  for (const k of KEYS)
    for (const s of ['', '-tete'])
      if (!images[k + s]) {
        const i = new Image();
        i.decoding = 'async';
        i.src = 'images/anime/' + k + s + '.webp?v=1';
        images[k + s] = i;
      }
}
const ready = (i) => i && i.complete && i.naturalWidth > 0;

/* Décors peints (images/anime/decor) : lents travellings ; renvoie false tant que l’image n’est pas là */
const decors = {};
const decor = (name, wide) => {
  const n = name + (wide ? '-large' : '-haut');
  if (!decors[n]) {
    decors[n] = new Image();
    decors[n].src = 'images/anime/decor/' + n + '.webp?v=1';
  }
  return decors[n];
};
export function backdrop(g, W, H, name, t, o: any = {}) {
  const i = decor(name, W > H);
  if (!ready(i)) return false;
  const z = (o.zoom || 1.09) + 0.025 * Math.sin(t * 0.23),
    k = Math.max(W / i.naturalWidth, H / i.naturalHeight) * z,
    w = i.naturalWidth * k,
    h = i.naturalHeight * k;
  const ax = o.ax ?? 0.5 + 0.4 * Math.sin(t * 0.11),
    ay = o.ay ?? 0.75;
  g.drawImage(i, (W - w) * ax, (H - h) * ay, w, h);
  if (o.tint) {
    g.save();
    g.globalAlpha = o.a ?? 0.4;
    g.fillStyle = o.tint;
    g.fillRect(0, 0, W, H);
    g.restore();
  }
  return true;
}
const tinted = (name, color) =>
  memo('t' + name + color, () => {
    const i = images[name],
      c = canvas(Math.ceil(i.naturalWidth / 2), Math.ceil(i.naturalHeight / 2)),
      g = c.getContext('2d');
    g.drawImage(i, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  });

/* Personnages animés (video/anime) : l’image suit le temps de la scène */
const films = {};
export function film(k) {
  let v = films[k];
  if (!v) {
    v = films[k] = document.createElement('video');
    v.muted = v.playsInline = true;
    v.preload = 'auto';
    v.src = 'video/anime/' + k + '.mp4?v=1';
  }
  return v;
}
// Renvoie la vidéo calée sur l’instant demandé, ou null tant qu’elle n’est pas prête
export function roll(k, at, playing) {
  const v = film(k);
  if (v.readyState < 2) return null;
  const end = v.duration - 0.05,
    t = clamp(at, 0, end),
    live = playing && at < end;
  if (Math.abs(v.currentTime - t) > (live ? 0.3 : 0.08) && !v.seeking) v.currentTime = t;
  if (live) {
    if (v.paused) v.play().catch(() => {});
  } else if (!v.paused) v.pause();
  return v;
}
export const hush = (keep) => {
  for (const k in films) if (k !== keep && !films[k].paused) films[k].pause();
};
export const unload = () => {
  for (const k in films) {
    films[k].pause();
    films[k].removeAttribute('src');
    films[k].load();
    delete films[k];
  }
};

// Image découpée en bandes qui ondulent : cheveux et vêtements bougent, les pieds restent posés
function sway(g, src, x, y, w, h, t, wind) {
  const sw = src.naturalWidth || src.width,
    sh = src.naturalHeight || src.height,
    n = Q.low || h < 160 || !wind ? 1 : 26;
  if (n == 1) return g.drawImage(src, x, y, w, h);
  for (let i = 0; i < n; i++) {
    const v = (i + 0.5) / n,
      dx = h * 0.006 * wind * Math.sin(t * 2.3 - v * 5.5) * (1 - ramp(v, 0.65, 0.97)) * (0.35 + Math.abs(v - 0.5) * 1.3);
    g.drawImage(src, 0, (i * sh) / n, sw, sh / n + (i < n - 1 ? 1.5 : 0), x + dx, y + (i * h) / n, w, h / n + (i < n - 1 ? 0.8 : 0));
  }
}

// Personnage en pied : (x, y) = milieu des pieds, h = hauteur
export function art(g, k, x, y, h, o: any = {}) {
  const i = images[k];
  if (!ready(i) || h < 4) return 0;
  const { t = 0, alpha = 1, flip = false, lean = 0, sil, rim, glow: gl, wind = 1, breathe = 1, shadow = 1 } = o;
  const w = (h * i.naturalWidth) / i.naturalHeight,
    b = Math.sin(t * 2.1 + k.length) * 0.007 * breathe;
  g.save();
  g.translate(x, y);
  if (shadow) {
    g.globalAlpha = 0.35 * alpha * shadow;
    g.fillStyle = '#05030f';
    g.beginPath();
    g.ellipse(0, 0, Math.min(w, h * 0.55) * 0.36, h * 0.028, 0, 0, TAU);
    g.fill();
  }
  g.globalAlpha = alpha;
  if (gl) glow(g, 0, -h * 0.5, Math.max(w, h * 0.5) * 0.85, gl, 0.55 * alpha);
  g.scale(flip ? -1 - b * 0.4 : 1 - b * 0.4, 1 + b);
  if (lean) g.transform(1, 0, -lean, 1, 0, 0);
  if (sil) sway(g, tinted(k, sil), -w / 2, -h, w, h, t, wind);
  else {
    if (rim) {
      const s = tinted(k, rim),
        d = Math.max(1.5, h * 0.008);
      g.globalAlpha = alpha * 0.95;
      sway(g, s, -w / 2 - d, -h - d * 0.4, w, h, t, wind);
      sway(g, s, -w / 2 + d, -h - d * 0.4, w, h, t, wind);
      g.globalAlpha = alpha;
    }
    sway(g, i, -w / 2, -h, w, h, t, wind);
  }
  g.restore();
  return w;
}

// Portrait rond (sur la carte, dans les vignettes)
export function token(g, k, x, y, r, color, o: any = {}) {
  const i = images[k + '-tete'],
    { alpha = 1, pin = true, grey = false } = o;
  g.save();
  g.globalAlpha = alpha;
  if (pin) {
    g.fillStyle = '#0006';
    g.beginPath();
    g.ellipse(x, y, r * 0.7, r * 0.24, 0, 0, TAU);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - r * 0.45, y - r * 0.75);
    g.lineTo(x + r * 0.45, y - r * 0.75);
    g.fill();
    y -= r * 1.55;
  }
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = '#171a2e';
  g.fill();
  if (ready(i)) {
    g.save();
    g.clip();
    const s = i.naturalWidth * 0.82,
      sy = clamp(i.naturalHeight * EYES[k] - s * 0.5, 0, i.naturalHeight - s);
    g.drawImage(i, (i.naturalWidth - s) / 2, sy, s, s, x - r, y - r, r * 2, r * 2);
    g.restore();
  }
  if (grey) {
    g.fillStyle = '#10101acc';
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  g.lineWidth = Math.max(2, r * 0.16);
  g.strokeStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.stroke();
  g.restore();
}

// Bandeau oblique « gros plan sur le regard », typique des animes
export function cutin(g, k, color, x, y, w, h, p, label?) {
  const i = images[k + '-tete'];
  if (p <= 0 || p >= 1 || !ready(i)) return;
  const k_ = p < 0.22 ? out(p / 0.22) : p > 0.8 ? 1 - ramp(p, 0.8, 1) : 1,
    hh = h * k_,
    s = h * 0.24;
  g.save();
  g.beginPath();
  g.moveTo(x, y - hh / 2 + s);
  g.lineTo(x + w, y - hh / 2 - s);
  g.lineTo(x + w, y + hh / 2 - s);
  g.lineTo(x, y + hh / 2 + s);
  g.closePath();
  g.fillStyle = '#0b0a16';
  g.fill();
  g.save();
  g.clip();
  const gr = g.createLinearGradient(x, 0, x + w, 0);
  gr.addColorStop(0, color);
  gr.addColorStop(0.6, '#14112a');
  g.globalAlpha = 0.75;
  g.fillStyle = gr;
  g.fillRect(x, y - h, w, h * 2);
  g.globalAlpha = 1;
  speedH(g, x, y - hh, w, hh * 2, p * 9, '#ffffff', 0.35);
  const iw = Math.min(w * 0.7, h * 3.1),
    ih = (iw * i.naturalHeight) / i.naturalWidth;
  g.drawImage(i, x + w - iw * 0.98 - (p - 0.5) * w * 0.06, y - ih * EYES[k], iw, ih);
  g.restore();
  g.lineWidth = Math.max(2, h * 0.03);
  g.strokeStyle = '#fff';
  g.stroke();
  if (label)
    text(g, label, x + w * 0.04, y + h * 0.2, Math.min(h * 0.3, w * 0.085), { align: 'left', stroke: '#000', max: w * 0.55, italic: true });
  g.restore();
}

// ---------- Lumières, textes, traits ----------
export function glow(g, x, y, r, color, a = 1) {
  if (r <= 0 || a <= 0) return;
  if (color.length == 4) color = '#' + [...color.slice(1)].map((c) => c + c).join(''); // #fff → #ffffff
  const s = memo('g' + color, () => {
    const c = canvas(128, 128),
      q = c.getContext('2d'),
      gr = q.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, color);
    gr.addColorStop(0.35, color + '88');
    gr.addColorStop(1, color + '00');
    q.fillStyle = gr;
    q.fillRect(0, 0, 128, 128);
    return c;
  });
  const prev = g.globalAlpha,
    mode = g.globalCompositeOperation;
  g.globalAlpha = prev * a;
  g.globalCompositeOperation = 'lighter';
  g.drawImage(s, x - r, y - r, r * 2, r * 2);
  g.globalAlpha = prev;
  g.globalCompositeOperation = mode;
}

export function text(g, str, x, y, size, o: any = {}) {
  const { fill = '#fff', stroke = '#12091f', align = 'center', italic = false, max, weight = 900, alpha = 1 } = o;
  g.save();
  g.globalAlpha *= alpha;
  g.font = (italic ? 'italic ' : '') + weight + ' ' + Math.max(8, size) + 'px "Unbounded","Arial Black",system-ui,sans-serif';
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.direction = /[\u0590-\u05FF]/.test(str) ? 'rtl' : 'ltr';
  if (stroke) {
    g.lineWidth = Math.max(2, size * 0.18);
    g.strokeStyle = stroke;
    g.strokeText(str, x, y, max);
  }
  if (fill) {
    g.fillStyle = fill;
    g.fillText(str, x, y, max);
  }
  g.restore();
}

// Lignes de vitesse horizontales
export function speedH(g, x, y, w, h, t, color = '#fff', a = 0.4) {
  g.save();
  g.globalAlpha = a;
  g.fillStyle = color;
  for (let i = 0, n = Q.low ? 14 : 34; i < n; i++) {
    const len = w * (0.12 + rnd(i) * 0.3),
      px = x + w - ((t * w * (0.5 + rnd(i + 3) * 0.8) + rnd(i + 7) * w * 2) % (w + len)),
      py = y + rnd(i + 11) * h,
      th = 1 + rnd(i + 5) * 2.4;
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(px + len, py - th / 2);
    g.lineTo(px + len, py + th / 2);
    g.fill();
  }
  g.restore();
}
// Lignes de concentration (rayons vers le centre), rafraîchies « une image sur deux » comme en dessin animé
export function focus(g, cx, cy, W, H, t, a = 0.5, color = '#fff') {
  if (a <= 0) return;
  const f = Math.floor(t * 12),
    R = Math.hypot(W, H);
  g.save();
  g.globalAlpha = a;
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0, n = Q.low ? 34 : 80; i < n; i++) {
    const an = ((i + rnd(i + f) * 0.8) / n) * TAU,
      r0 = R * (0.22 + rnd(i * 3 + f) * 0.2),
      da = 0.004 + rnd(i * 7 + f) * 0.012;
    g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0);
    g.lineTo(cx + Math.cos(an - da) * R, cy + Math.sin(an - da) * R);
    g.lineTo(cx + Math.cos(an + da) * R, cy + Math.sin(an + da) * R);
  }
  g.fill();
  g.restore();
}
export function spark(g, x, y, r, color = '#fff', a = 1) {
  g.save();
  g.globalAlpha *= a;
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const an = (i * TAU) / 8,
      q = i % 2 ? r * 0.22 : r;
    g.lineTo(x + Math.cos(an) * q, y + Math.sin(an) * q);
  }
  g.fill();
  g.restore();
}
export function motes(g, W, H, t, color, n = 40, vy = -18, size = 2.4) {
  if (Q.low) n >>= 1;
  g.save();
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const x = (rnd(i) * W + Math.sin(t * 0.7 + i) * 18 + t * 6 * rnd(i + 2)) % W,
      y = (((rnd(i + 9) * H + t * vy * (0.4 + rnd(i + 4))) % H) + H) % H;
    g.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(t * 1.6 + i));
    g.beginPath();
    g.ellipse(x, y, size * (0.5 + rnd(i + 6)), size * 0.6, rnd(i) * TAU + t, 0, TAU);
    g.fill();
  }
  g.restore();
}
export function confetti(g, W, H, t, n = 90) {
  if (t < 0) return;
  if (Q.low) n >>= 1;
  const C = ['#ff3b30', '#2a8cff', '#ffd400', '#2eff6a', '#ff4fa3', '#fff'];
  for (let i = 0; i < n; i++) {
    const y = t * (70 + rnd(i) * 130) - rnd(i + 1) * H;
    if (y < -10 || y > H) continue;
    g.save();
    g.translate(rnd(i + 2) * W + Math.sin(t * 2 + i) * 14, y);
    g.rotate(t * 3 + i);
    g.fillStyle = C[i % 6];
    g.fillRect(-4, -2 * Math.abs(Math.sin(t * 5 + i)), 8, 4 * Math.abs(Math.sin(t * 5 + i)) + 1);
    g.restore();
  }
}
export function firework(g, x, y, r, color, p) {
  if (p <= 0 || p >= 1) return;
  const k = out(p);
  glow(g, x, y, r * (0.4 + k), color, 1 - p);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    spark(g, x + Math.cos(a) * r * k, y + Math.sin(a) * r * k + p * p * r * 0.5, r * 0.09 * (1 - p) + 1, i % 3 ? color : '#fff', 1 - p * p);
  }
}
// Trame de points façon manga
export function halftone(g, x, y, w, h, color, a = 0.18, step = 13) {
  if (Q.low) return;
  const s = memo('h' + color + step, () => {
    const c = canvas(step, step),
      q = c.getContext('2d');
    q.fillStyle = color;
    q.beginPath();
    q.arc(step / 2, step / 2, step * 0.2, 0, TAU);
    q.fill();
    return c;
  });
  g.save();
  g.globalAlpha = a;
  g.fillStyle = g.createPattern(s, 'repeat');
  g.fillRect(x, y, w, h);
  g.restore();
}

// ---------- Ciel et ville ----------
const SKIES = {
  dusk: ['#1b1650', '#5a2a86', '#e0567a', '#ffb56b'],
  day: ['#2a6fd6', '#59a9ef', '#a9dcf7', '#fdf3d8'],
  night: ['#070a22', '#111a46', '#23306b', '#4a3f7a'],
  red: ['#1c0713', '#5b0d22', '#b51f2c', '#ff7a4a'],
  dawn: ['#2b3a8f', '#7a6ad0', '#ff9ea0', '#ffe1a0'],
};
const cloud = (i, light, shade) =>
  memo('c' + i + light, () => {
    const c = canvas(420, 180),
      g = c.getContext('2d');
    const blobs = [];
    for (let k = 0; k < 14; k++)
      blobs.push([
        60 + rnd(i * 20 + k) * 300,
        116 - Math.pow(Math.sin(Math.PI * rnd(i * 20 + k)), 1.4) * 62 * rnd(k + i * 9),
        24 + rnd(i * 7 + k) * 34,
      ]);
    const shape = (dx, dy, s) => {
      g.beginPath();
      for (const [x, y, r] of blobs) {
        g.moveTo(x + dx + r * s, y + dy);
        g.arc(x + dx, y + dy, r * s, 0, TAU);
      }
      g.fill();
    };
    g.fillStyle = shade;
    shape(0, 0, 1);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = light;
    shape(-9, -15, 0.96);
    g.globalCompositeOperation = 'destination-out';
    const gr = g.createLinearGradient(0, 118, 0, 150);
    gr.addColorStop(0, '#0000');
    gr.addColorStop(1, '#000');
    g.fillStyle = gr;
    g.fillRect(0, 118, 420, 62);
    return c;
  });
export function sky(g, W, H, name, t, o: any = {}) {
  const c = SKIES[name],
    gr = g.createLinearGradient(0, 0, 0, H);
  c.forEach((col, i) => gr.addColorStop(i / 3, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  if (name == 'night' || name == 'dusk' || name == 'red')
    for (let i = 0, n = Q.low ? 30 : 90; i < n; i++) {
      g.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 0.9 + i * 7));
      g.fillStyle = '#fff';
      g.fillRect(rnd(i) * W, rnd(i + 50) * H * 0.5, 1.6, 1.6);
    }
  g.globalAlpha = 1;
  const sx = W * (o.sunX ?? 0.78),
    sy = H * (o.sunY ?? 0.3);
  if (name == 'night') {
    glow(g, sx, sy, 90, '#9fb4ff', 0.7);
    g.fillStyle = '#eef2ff';
    g.beginPath();
    g.arc(sx, sy, 20, 0, TAU);
    g.fill();
  } else {
    glow(g, sx, sy, Math.max(W, H) * 0.42, name == 'day' ? '#fff3c0' : '#ffb057', 0.75);
    g.fillStyle = '#fff6dc';
    g.beginPath();
    g.arc(sx, sy, Math.min(W, H) * 0.045, 0, TAU);
    g.fill();
    if (!Q.low) {
      g.save();
      g.translate(sx, sy);
      g.rotate(t * 0.03);
      g.globalAlpha = 0.07;
      g.fillStyle = '#fff';
      for (let i = 0; i < 12; i++) {
        g.rotate(TAU / 12);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(W, -W * 0.045);
        g.lineTo(W, W * 0.045);
        g.fill();
      }
      g.restore();
    }
  }
  const tones = {
    dusk: ['#ffb7c4', '#8c4a94'],
    day: ['#ffffff', '#b9d4f2'],
    night: ['#3d4a86', '#1f2756'],
    red: ['#ff9b7d', '#7c1d34'],
    dawn: ['#ffe0d0', '#a98bd0'],
  }[name];
  for (let i = 0; i < (Q.low ? 3 : 6); i++) {
    const w = (220 + rnd(i) * 260) * Math.max(0.6, W / 1200),
      x = ((rnd(i + 3) * (W + w) + t * (5 + i * 2.5)) % (W + w)) - w,
      y = H * (0.05 + rnd(i + 8) * 0.4) + (o.cloudY || 0) * (0.4 + i * 0.12);
    g.globalAlpha = 0.9;
    g.drawImage((cloud as any)(i % 3, ...tones), x, y, w, w * 0.43);
  }
  g.globalAlpha = 1;
}

// Silhouettes de ville : toits plats, chauffe-eau solaires, coupoles et palmiers
function palm(g, x, y, h, color) {
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = h * 0.07;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + h * 0.12, y - h * 0.5, x + h * 0.04, y - h);
  g.stroke();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * (0.05 + i * 0.18),
      ex = x + h * 0.04 + Math.cos(a) * h * 0.48,
      ey = y - h + Math.sin(a) * h * 0.25 + h * 0.14;
    g.beginPath();
    g.moveTo(x + h * 0.04, y - h);
    g.quadraticCurveTo(x + h * 0.04 + Math.cos(a) * h * 0.3, y - h + Math.sin(a) * h * 0.32 - h * 0.06, ex, ey);
    g.quadraticCurveTo(x + h * 0.04 + Math.cos(a) * h * 0.26, y - h + Math.sin(a) * h * 0.18, x + h * 0.04, y - h + h * 0.05);
    g.fill();
  }
}
const PAL = {
  dusk: ['#8f4f8e', '#53306f', '#241a45', '#ffd59a'],
  day: ['#a8c9e8', '#7ea3cf', '#4c6a9c', '#ffffff'],
  night: ['#2a3166', '#1a1f49', '#0b0d24', '#ffd873'],
  red: ['#7d2638', '#4a1228', '#1d0816', '#ffb37a'],
  dawn: ['#b08ac0', '#6f5c9d', '#35305f', '#ffe9b0'],
};
const layer = (name, d) =>
  memo('l' + name + d, () => {
    const c = canvas(1600, 420),
      g = c.getContext('2d'),
      col = PAL[name][d];
    for (let x = 0, i = 0; x < 1600; i++) {
      const w = 60 + rnd(i + d * 40) * 90,
        h = 70 + rnd(i * 3 + d * 17) * (d == 0 ? 250 : d == 1 ? 190 : 120),
        y = 420 - h;
      g.fillStyle = col;
      g.fillRect(x, y, w - 4, h);
      g.fillStyle = '#ffffff14';
      g.fillRect(x, y, (w - 4) * 0.22, h);
      g.fillRect(x, y, w - 4, 5);
      const r = rnd(i * 5 + d);
      g.fillStyle = col;
      if (r < 0.35) {
        g.fillStyle = '#e8ecf5';
        g.globalAlpha = 0.75;
        g.fillRect(x + w * 0.2, y - 16, 18, 16);
        g.fillStyle = '#2b3a66';
        g.beginPath();
        g.moveTo(x + w * 0.2 + 20, y);
        g.lineTo(x + w * 0.2 + 46, y - 14);
        g.lineTo(x + w * 0.2 + 50, y - 10);
        g.lineTo(x + w * 0.2 + 26, y);
        g.fill();
        g.globalAlpha = 1;
      } else if (r < 0.47) {
        g.beginPath();
        g.arc(x + w * 0.5, y, w * 0.24, Math.PI, 0);
        g.fill();
        g.fillRect(x + w * 0.5 - 1.5, y - w * 0.24 - 14, 3, 14);
      } else if (r < 0.62) {
        g.fillRect(x + w * 0.6, y - 34, 3, 34);
        g.fillRect(x + w * 0.6 - 9, y - 30, 21, 2);
      }
      for (let wy = y + 12; wy < 405; wy += 19)
        for (let wx = x + 9; wx < x + w - 16; wx += 16)
          if (rnd(wx * 13 + wy * 7 + d) < 0.3) {
            g.fillStyle = PAL[name][3];
            g.globalAlpha = name == 'day' ? 0.35 : 0.3 + d * 0.2;
            g.fillRect(wx, wy, 6, 9);
            g.globalAlpha = 1;
          }
      if (rnd(i * 11 + d) < (d == 2 ? 0.3 : 0.12)) palm(g, x + w - 8, 420 - h * 0.25 * d, 70 + d * 34, d == 2 ? '#0d0b20' : col);
      x += w;
    }
    return c;
  });
// base = ligne du sol de chaque plan ; scroll = défilement horizontal
export function skyline(g, W, name, base, scale, scroll, d) {
  const c = layer(name, d),
    w = c.width * scale,
    h = c.height * scale;
  for (let x = -((scroll % w) + w) % w; x < W; x += w) g.drawImage(c, x, base - h, w + 1, h);
  g.fillStyle = PAL[name][d];
  g.fillRect(0, base - 1, W, 2000);
}
export function city(g, W, H, name, t, o: any = {}) {
  const s = Math.max(0.55, Math.min(1.25, H / 700)),
    y = o.y ?? H * 0.82,
    p = o.scroll ?? t * 6,
    down = o.down || 0;
  sky(g, W, H, name, t, { cloudY: -down * H * 0.3 });
  skyline(g, W, name, y - 70 * s + down * H * 0.42, s * 0.8, p * 0.35, 0);
  skyline(g, W, name, y + down * H * 0.6, s, p * 0.7 + 300, 1);
  skyline(g, W, name, y + 90 * s + down * H * 0.85, s * 1.15, p * 1.3 + 900, 2);
}

// ---------- Carte de ville vue de dessus (dessinée une fois) ----------
export const MAP = 1400;
const townCanvas = () =>
  memo('town', () => {
    const c = canvas(MAP, MAP),
      g = c.getContext('2d');
    g.fillStyle = '#e8d9b4';
    g.fillRect(0, 0, MAP, MAP);
    const sea = g.createLinearGradient(0, 0, 190, 0);
    sea.addColorStop(0, '#1e6fb8');
    sea.addColorStop(1, '#55c2d8');
    g.fillStyle = sea;
    g.fillRect(0, 0, 150, MAP);
    g.strokeStyle = '#eafaff';
    g.lineWidth = 3;
    for (let y = 20; y < MAP; y += 38) {
      g.beginPath();
      g.moveTo(20 + rnd(y) * 70, y);
      g.quadraticCurveTo(50 + rnd(y) * 70, y - 9, 80 + rnd(y) * 70, y);
      g.stroke();
    }
    g.fillStyle = '#f7e6a8';
    g.fillRect(150, 0, 46, MAP);
    const xs = [200, 380, 560, 760, 940, 1150, 1400],
      ys = [0, 190, 390, 570, 780, 980, 1180, 1400];
    g.fillStyle = '#5b5f78';
    for (const x of xs) g.fillRect(x - 20, 0, 40, MAP);
    for (const y of ys) g.fillRect(196, y - 20, MAP, 40);
    g.strokeStyle = '#fff8';
    g.lineWidth = 3;
    g.setLineDash([16, 16]);
    for (const x of xs) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, MAP);
      g.stroke();
    }
    for (const y of ys) {
      g.beginPath();
      g.moveTo(196, y);
      g.lineTo(MAP, y);
      g.stroke();
    }
    g.setLineDash([]);
    for (let i = 0; i < xs.length - 1; i++)
      for (let j = 0; j < ys.length - 1; j++) {
        const x = xs[i] + 28,
          y = ys[j] + 28,
          w = xs[i + 1] - xs[i] - 56,
          h = ys[j + 1] - ys[j] - 56,
          park = (i == 2 && j == 3) || (i == 4 && j == 1) || (i == 1 && j == 5) || (i == 3 && j == 4);
        g.fillStyle = park ? '#7ec86a' : '#d9cfbd';
        g.beginPath();
        g.roundRect(x - 8, y - 8, w + 16, h + 16, 14);
        g.fill();
        if (park) {
          if (i == 3) {
            g.fillStyle = '#c9b48a';
            g.beginPath();
            g.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.34, 0, TAU);
            g.fill();
            g.fillStyle = '#6fd0ea';
            g.beginPath();
            g.arc(x + w / 2, y + h / 2, 22, 0, TAU);
            g.fill();
            g.fillStyle = '#eafaff';
            g.beginPath();
            g.arc(x + w / 2, y + h / 2, 8, 0, TAU);
            g.fill();
          }
          for (let k = 0; k < 13; k++) {
            const tx = x + 16 + rnd(i * 99 + j * 7 + k) * (w - 32),
              ty = y + 16 + rnd(i * 31 + j * 53 + k) * (h - 32),
              r = 13 + rnd(k + i) * 10;
            if (i == 3 && Math.hypot(tx - x - w / 2, ty - y - h / 2) < Math.min(w, h) * 0.38) continue;
            g.fillStyle = '#0003';
            g.beginPath();
            g.arc(tx + 7, ty + 9, r, 0, TAU);
            g.fill();
            g.fillStyle = '#3f9b52';
            g.beginPath();
            g.arc(tx, ty, r, 0, TAU);
            g.fill();
            g.fillStyle = '#63bd63';
            g.beginPath();
            g.arc(tx - r * 0.22, ty - r * 0.25, r * 0.62, 0, TAU);
            g.fill();
          }
          continue;
        }
        const cols = w > 130 ? 2 : 1,
          rows = h > 130 ? 2 : 1;
        for (let a = 0; a < cols; a++)
          for (let b = 0; b < rows; b++) {
            const bx = x + (a * w) / cols + 6,
              by = y + (b * h) / rows + 6,
              bw = w / cols - 12,
              bh = h / rows - 12,
              n = i * 41 + j * 13 + a * 5 + b;
            const col = ['#f4ede0', '#f0c9a8', '#cfe0ee', '#f6dfa6', '#e8b7a8', '#ffffff'][Math.floor(rnd(n) * 6)];
            g.fillStyle = '#0004';
            g.fillRect(bx + 10, by + 12, bw, bh);
            g.fillStyle = col;
            g.fillRect(bx, by, bw, bh);
            g.strokeStyle = '#3a2d4a';
            g.lineWidth = 3;
            g.strokeRect(bx, by, bw, bh);
            g.fillStyle = '#0001';
            g.fillRect(bx + 9, by + 9, bw - 18, bh - 18);
            g.fillStyle = '#8fa6c8';
            g.fillRect(bx + 14, by + 14, 22, 14);
            g.fillStyle = '#fff';
            g.fillRect(bx + bw - 32, by + 16, 15, 15);
            g.strokeRect(bx + bw - 32, by + 16, 15, 15);
          }
      }
    return c;
  });
// Vue inclinée : renvoie la fonction qui place un point de la carte à l'écran
export const TILT = 0.66;
export function town(g, W, H, cx, cy, z, px = 700, py = 700) {
  const X = (u) => cx + (u - px) * z,
    Y = (v) => cy + (v - py) * z * TILT;
  g.fillStyle = '#2b2a4a';
  g.fillRect(0, 0, W, H);
  // La carte se prolonge pour toujours remplir l'écran (la mer reste à l'ouest)
  const map = townCanvas(),
    mh = MAP * z * TILT,
    land = MAP - 196;
  for (let j = -2; j <= 2; j++) {
    const y = Y(j * MAP);
    if (y > H || y + mh < 0) continue;
    g.drawImage(map, X(0), y, MAP * z, mh + 1);
    for (let n = 0; X(MAP + n * land) < W && n < 4; n++) g.drawImage(map, 196, 0, land, MAP, X(MAP + n * land), y, land * z + 1, mh + 1);
    if (X(0) > 0) {
      g.fillStyle = '#1e6fb8';
      g.fillRect(0, y, X(0) + 1, mh + 1);
    }
  }
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#24135acc');
  gr.addColorStop(0.4, '#24135a22');
  gr.addColorStop(1, '#ff8a5a18');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  return { X, Y, z };
}
export function ring(g, x, y, r, color, o: any = {}) {
  const { w = 3, dash, fill, tilt = TILT, alpha = 1, a0 = 0, a1 = TAU } = o;
  if (r <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.beginPath();
  g.ellipse(x, y, r, r * tilt, 0, a0, a1);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (color) {
    g.strokeStyle = color;
    g.lineWidth = w;
    if (dash) g.setLineDash(dash);
    g.stroke();
  }
  g.restore();
}
// Mur d'énergie vertical (limite de zone, dôme)
export function wall(g, x, y, r, color, h, t, a = 1) {
  g.save();
  g.lineWidth = 2;
  for (let i = 1; i <= (Q.low ? 4 : 9); i++) {
    const k = i / (Q.low ? 4 : 9);
    ring(g, x, y - k * h - Math.sin(t * 3 + i) * 2, r, color, { w: 2, alpha: a * (1 - k) * 0.8 });
  }
  ring(g, x, y, r, color, { w: 5, alpha: a });
  ring(g, x, y, r, '#fff', { w: 1.5, alpha: a * 0.8, dash: [20, 26] });
  g.restore();
}
