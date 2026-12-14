// Les 32 pouvoirs du jeu, mis en scène : chaque animation montre l'effet réel (cibles, portée, résultat).
import { TAU, clamp, ramp, lerp, ease, out, rnd, Q, art, token, glow, text, spark, ring, wall, focus, speedH, confetti, firework } from './anime-art.js?v=15';

export const TEAM = { h: '#ff4438', x: '#3a9bff' };
const FOE = ['commandant', 'leurre', 'lievre', 'artificier'], ALLY = ['gardien', 'spectre', 'ingenieur'];
const others = (list, k) => list.filter(c => c != k);

/* Chaque pouvoir reçoit « e » : e.p (0 → 1), e.t (secondes), e.R (rayon de l'arène), e.at(u,v) (position à l'écran),
   e.you / e.foe(i,u,v) / e.ally(i,u,v) (déclarent les personnages, dessinés du fond vers l'avant),
   e.under(f) / e.over(f) (effets au sol / par-dessus). */
const RANGE = .74;
const meters = (e, m, color, r = RANGE) => { e.under(() => { const [x, y] = e.at(0, 0); ring(e.g, x, y, e.R * r, color, { dash: [10, 8], w: 2.5, tilt: .46, fill: color + '14' }); }); e.over(() => { const [x, y] = e.at(0, r); text(e.g, m + ' m', x + e.R * .3, y + 2, e.R * .075, { fill: color }); }); };
const bang = (e, u, v, p, s = '!', color = '#ffd400') => { if (p > 0) e.over(() => { const [x, y] = e.at(u, v); text(e.g, s, x, y - e.R * (.72 + .06 * Math.abs(Math.sin(e.t * 9))), e.R * .2 * Math.min(1, p * 4), { fill: color, italic: true }); }); };
const note = (e, u, v, s, color = '#fff', size = .075, dy = .74) => e.over(() => { const [x, y] = e.at(u, v); text(e.g, s, x, y - e.R * dy, e.R * size, { fill: color }); });
const wave = (e, u, v, r, p, color) => { if (p > 0 && p < 1) e.under(() => { const [x, y] = e.at(u, v); for (let i = 0; i < 3; i++) { const q = p - i * .13; if (q > 0) ring(e.g, x, y, e.R * r * out(q), color, { w: 6 - i * 1.5, tilt: .46, alpha: 1 - q }); } }); };
const arrow = (e, a, b, p, color) => { if (p > 0) e.over(() => {
  const g = e.g, [x0, y0] = e.at(...a), [x1, y1] = e.at(...b), h = e.R * .28, k = out(clamp(p * 2.5)), an = Math.atan2(y1 - y0, x1 - x0), s = e.R * .1;
  const ex = lerp(x0, x1, .72 * k), ey = lerp(y0 - h, y1 - h, .72 * k);
  g.save(); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = e.R * .028; g.lineCap = 'round'; g.setLineDash([e.R * .05, e.R * .04]); g.lineDashOffset = -e.t * 40;
  g.beginPath(); g.moveTo(lerp(x0, x1, .15), lerp(y0 - h, y1 - h, .15)); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
  g.translate(ex, ey); g.rotate(an); g.beginPath(); g.moveTo(s, 0); g.lineTo(-s * .6, -s * .75); g.lineTo(-s * .2, 0); g.lineTo(-s * .6, s * .75); g.fill(); g.restore();
}); };
const area = (e, u, v, r, p, color = '#ff8a1f') => { if (p > 0) e.under(() => { const [x, y] = e.at(u, v), k = out(clamp(p * 3)); ring(e.g, x, y, e.R * r * (1.5 - .5 * k), color, { tilt: .46, fill: color + '44', w: 2.5, alpha: k }); ring(e.g, x, y, e.R * r * (.4 + (e.t * .9) % 1), color, { tilt: .46, alpha: (1 - (e.t * .9) % 1) * k, w: 2 }); }); };
const bolt = (g, x0, y0, x1, y1, t, color, w = 3) => {
  g.save(); g.strokeStyle = color; g.lineWidth = w; g.lineJoin = 'bevel'; const f = Math.floor(t * 18);
  g.beginPath(); g.moveTo(x0, y0); for (let i = 1; i < 7; i++) { const k = i / 7; g.lineTo(lerp(x0, x1, k) + (rnd(f + i) - .5) * 26, lerp(y0, y1, k) + (rnd(f + i * 3) - .5) * 26); } g.lineTo(x1, y1); g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = w * .35; g.stroke(); g.restore();
};
const glitch = (e, u, v, on) => { if (on) e.over(() => { const g = e.g, [x, y] = e.at(u, v), h = e.R * .5, f = Math.floor(e.t * 14); for (let i = 0; i < 11; i++) { g.fillStyle = ['#00ffcc', '#ff2d6f', '#ffffff'][i % 3]; g.globalAlpha = .7; g.fillRect(x - e.R * .17 + (rnd(f + i) - .5) * e.R * .2, y - h * rnd(f * 3 + i), e.R * (.06 + rnd(i + f) * .24), 2 + rnd(i) * 4); } g.globalAlpha = 1; }); };
// Fausse position sur la carte (faux signal)
const ping = (e, u, v, p, color = '#ff3b30') => { if (p <= 0) return; area(e, u, v, .16, p, color); e.over(() => { const [x, y] = e.at(u, v); token(e.g, 'spectre', x, y - (1 - out(clamp(p * 3))) * e.R * .4, e.R * .075, color, { alpha: .55 + .4 * Math.sin(e.t * 8), grey: true }); text(e.g, '?', x, y - e.R * .3, e.R * .09); }); };
// Petit piège posé au sol
const trap = (e, u, v, r, color, live = 1) => e.under(() => { const g = e.g, [x, y] = e.at(u, v); ring(g, x, y, e.R * r, color, { tilt: .46, w: 3, alpha: live }); ring(g, x, y, e.R * r * .82, '#fff', { tilt: .46, w: 1.5, dash: [4, 7], alpha: live * .8 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, px = x + Math.cos(a) * e.R * r, py = y + Math.sin(a) * e.R * r * .46; g.globalAlpha = live; g.fillStyle = '#1c1430'; g.fillRect(px - 2.5, py - e.R * .07, 5, e.R * .07); glow(g, px, py - e.R * .07, e.R * .04, color, live); g.globalAlpha = 1; } });
// Jauge de recharge au-dessus d'un personnage
const gauge = (e, u, v, k, color) => e.over(() => { const g = e.g, [x, y] = e.at(u, v), r = e.R * .065, cy = y - e.R * .8; g.save(); g.lineWidth = r * .34; g.strokeStyle = '#0009'; g.beginPath(); g.arc(x, cy, r, 0, TAU); g.stroke(); g.strokeStyle = color; g.beginPath(); g.arc(x, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(k)); g.stroke(); if (k >= 1) spark(g, x, cy, r * .8, color); g.restore(); });
const mast = (e, u, v, on) => e.over(() => { const g = e.g, [x, y] = e.at(u, v), h = e.R * .42, a = e.t * 1.7; g.save(); g.globalAlpha = on; if (on > 0) { g.fillStyle = '#22d8ff33'; g.beginPath(); g.moveTo(x, y - h); g.ellipse(x, y, e.R * .36, e.R * .36 * .46, 0, a, a + 1.25); g.fill(); } g.strokeStyle = '#cfefff'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h); g.stroke(); g.fillStyle = '#10243f'; g.strokeStyle = '#22d8ff'; g.lineWidth = 2; g.beginPath(); g.roundRect(x - e.R * .07, y - h - e.R * .06, e.R * .14, e.R * .08, 5); g.fill(); g.stroke(); glow(g, x + Math.cos(a) * e.R * .05, y - h - e.R * .02, e.R * .08, '#22d8ff', on); g.restore(); });

const watch = (e, color) => {
  const u = .42, v = -.2, k = ease(ramp(e.p, .15, .7)), fu = lerp(1.2, .5, k), fv = lerp(.45, -.08, k), inside = k > .72;
  e.you(-.45, .18); e.foe(0, fu, fv, { run: k > 0 && k < 1 });
  e.under(() => { const [x, y] = e.at(u, v); ring(e.g, x, y, e.R * .36, color, { tilt: .46, fill: color + (inside ? '55' : '22'), w: 3 }); });
  mast(e, u, v, ramp(e.p, 0, .15));
  note(e, u, v, '50 m', color, .07, -.16);
  if (inside) { bang(e, fu, fv, ramp(e.p, .55, .65), '!', '#ff3b30'); bang(e, -.45, .18, ramp(e.p, .58, .68), '🔔'); }
};
const hackAll = (e, label) => {
  e.you(-.55, .12);
  const spots = [[.35, -.3], [.75, .18], [.3, .4]];
  spots.forEach(([u, v], i) => { const hit = e.p > .3 + i * .08; e.foe(i, u, v); glitch(e, u, v, hit); if (hit) note(e, u, v, '🔒', '#00ffcc', .11, 0.74); });
  wave(e, -.55, .12, 1.6, ramp(e.p, .12, .6), '#00ffcc');
  e.over(() => { const g = e.g, a = ramp(e.p, .25, .4) * (1 - ramp(e.p, .85, 1)); g.save(); g.globalAlpha = a * .8; g.fillStyle = '#19ff9c'; g.font = Math.max(9, e.R * .055) + 'px monospace'; for (let i = 0; i < (Q.low ? 20 : 46); i++) { const [x0, y0] = e.at(.12 + rnd(i) * .85, -.2 + rnd(i + 5) * .2); g.fillText(rnd(i + Math.floor(e.t * 9)) < .5 ? '1' : '0', x0, y0 - e.R * .7 + ((e.t * 110 + rnd(i + 9) * e.R) % (e.R * .85))); } g.restore(); });
  note(e, -.55, .12, label, '#19ff9c', .07, 1.1);
};
const trapWire = (e, color) => {
  const k = ease(ramp(e.p, .18, .75)), fu = lerp(1.25, .12, k), fv = lerp(.35, .02, k), hit = k > .55;
  e.you(-.55, .15); e.foe(0, fu, fv, { run: k > 0 && k < 1 });
  trap(e, .4, .08, .34, color, ramp(e.p, 0, .15));
  note(e, .4, .08, '25 m', color, .07, -.2);
  if (hit) { e.over(() => { const [x0, y0] = e.at(.4 - .34, .08), [x1, y1] = e.at(.4 + .34, .08); bolt(e.g, x0, y0 - e.R * .07, x1, y1 - e.R * .07, e.t, color); }); bang(e, -.55, .15, ramp(e.p, .55, .66), '🔔'); bang(e, fu, fv, ramp(e.p, .55, .65), '!', '#ff3b30'); }
};

export const FX = {
  camera: e => watch(e, '#22d8ff'),
  alarm: e => watch(e, '#ffb400'),
  confine(e) {
    const k = ease(ramp(e.p, .2, .6)), r = lerp(1.18, .82, k);
    e.you(0, .12); e.foe(0, -.5, -.3); e.foe(1, .55, .2);
    e.under(() => { const [x, y] = e.at(0, .05); ring(e.g, x, y, e.R * 1.18, '#ffffff', { tilt: .46, dash: [6, 10], alpha: .5 }); });
    e.over(() => { const [x, y] = e.at(0, .05); wall(e.g, x, y, e.R * r, '#ff3b30', e.R * .3, e.t, ramp(e.p, 0, .15)); if (k > 0 && k < 1) focus(e.g, x, y - e.R * .3, e.W, e.H, e.t, .18, '#ff5040'); });
    note(e, 0, -.42, '− 1 cran · 90 s', '#ff8a80', .08, .5);
  },
  hijack(e) {
    e.you(-.55, .18);
    [[.2, -.35], [.7, .05], [.35, .4]].forEach(([u, v], i) => { const hit = e.p > .32 + i * .1; e.foe(i, u, v, hit ? { rim: '#ff3b30' } : {}); if (hit) { area(e, u, v, .17, ramp(e.p, .32 + i * .1, .7), '#ff3b30'); note(e, u, v, '📍', '#fff', .1, 0.74); } });
    e.over(() => { const g = e.g; for (let i = 0; i < 3; i++) { const [x, y] = e.at(-.75 + i * .42, -.55), a = ramp(e.p, i * .06, .18 + i * .06), w = e.R * .3, h = e.R * .19; g.save(); g.globalAlpha = a; g.fillStyle = '#06131f'; g.strokeStyle = '#2eff6a'; g.lineWidth = 2; g.fillRect(x - w / 2, y - e.R * .55, w, h); g.strokeRect(x - w / 2, y - e.R * .55, w, h); g.fillStyle = '#2eff6a55'; g.fillRect(x - w / 2, y - e.R * .55 + ((e.t * 40 + i * 13) % h), w, 3); text(g, '📹', x, y - e.R * .43, e.R * .085); g.restore(); } });
    note(e, .3, -.5, '30 s', '#2eff6a', .08, .3);
  },
  lock(e) {
    const k = ease(ramp(e.p, .12, .5));
    e.you(-.55, .2); e.foe(0, .5, -.05, { rim: k >= 1 ? '#ff3b30' : '' }); e.foe(1, .9, -.45);
    arrow(e, [-.55, .2], [.5, -.05], ramp(e.p, .45, 1), '#ff3b30');
    e.over(() => { const g = e.g, [x, y] = e.at(lerp(-.1, .5, k), -.05), cy = y - e.R * .26, r = e.R * lerp(.55, .24, k); g.save(); g.translate(x, cy); g.rotate((1 - k) * 4); g.strokeStyle = '#ff3b30'; g.lineWidth = 3.5; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); for (let i = 0; i < 4; i++) { g.rotate(TAU / 4); g.beginPath(); g.moveTo(r * .7, 0); g.lineTo(r * 1.35, 0); g.stroke(); } g.restore(); });
    note(e, .5, -.05, '10 s', '#ff8a80', .08, 0.80);
  },
  scanall(e) {
    e.you(0, .12);
    const spots = [[-.7, -.22], [.55, -.35], [.62, .32]], a = ramp(e.p, .08, .7) * TAU * 1.1 - Math.PI;
    spots.forEach(([u, v], i) => { const an = Math.atan2((v - .12), u), seen = a >= an; e.foe(i, u, v, seen ? { rim: '#ff8a1f' } : {}); if (seen) area(e, u, v, .2, clamp((a - an) * .6)); });
    e.under(() => { const g = e.g, [x, y] = e.at(0, .12); g.save(); g.translate(x, y); g.scale(1, .46); g.fillStyle = '#ff8a1f2e'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, e.R * 1.2, a - .7, a); g.fill(); g.strokeStyle = '#ffb060'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * e.R * 1.2, Math.sin(a) * e.R * 1.2); g.stroke(); g.restore(); });
  },
  jam(e) {
    e.you(0, .12); meters(e, 100, '#b388ff');
    [[-.45, -.2, 1], [.5, .1, 1], [1.05, -.4, 0]].forEach(([u, v, hit], i) => { e.foe(i, u, v); const on = hit && e.p > .4; glitch(e, u, v, on); if (on) note(e, u, v, '📵', '#d7c2ff', .11, 0.74); });
    wave(e, 0, .12, RANGE, ramp(e.p, .15, .55), '#b388ff');
    note(e, 0, .12, '20 s', '#d7c2ff', .08, 1.1);
  },
  silence(e) {
    const hide = ramp(e.p, .35, .6), al = 1 - hide * .72;
    e.you(0, .2, { alpha: al }); e.ally(0, -.5, .02, { alpha: al }); e.ally(1, .5, -.05, { alpha: al });
    e.foe(0, 1.05, -.45); e.foe(1, -1.05, -.4);
    e.over(() => { const g = e.g, [x, y] = e.at(0, .08), r = e.R * .86, a = ramp(e.p, .12, .4); g.save(); g.globalAlpha = a * .9; const gr = g.createRadialGradient(x, y - r * .4, r * .1, x, y - r * .25, r); gr.addColorStop(0, '#c9d6ff00'); gr.addColorStop(1, '#8fa6ff66'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * .78, 0, Math.PI, 0); g.ellipse(x, y, r, r * .46, 0, 0, Math.PI); g.fill(); g.restore(); });
    if (hide >= 1) { bang(e, 1.05, -.45, 1, '?', '#fff'); bang(e, -1.05, -.4, 1, '?', '#fff'); }
    note(e, 0, -.35, 'Équipe invisible · 60 s', '#cdd8ff', .07, .55);
  },
  drone(e) {
    e.you(0, .14); meters(e, 150, '#c08bff');
    const a = e.t * 2.2;
    [[-.5, -.18], [.42, .26], [1.08, -.35]].forEach(([u, v], i) => e.foe(i, u, v));
    const n = (e.p > .45) + (e.p > .62);
    [[-.5, -.18], [.42, .26]].forEach(([u, v], i) => { if (n > i) area(e, u, v, .13, 1, '#c08bff'); });
    e.over(() => { const g = e.g, [x, y] = e.at(Math.cos(a) * .6, Math.sin(a) * .5), h = y - e.R * .78, s = e.R * .09; g.save(); g.fillStyle = '#c08bff33'; g.beginPath(); g.moveTo(x, h); g.lineTo(x - s * 2.4, y); g.lineTo(x + s * 2.4, y); g.fill(); g.fillStyle = '#1d1535'; g.strokeStyle = '#d9bcff'; g.lineWidth = 2; g.beginPath(); g.ellipse(x, h, s, s * .45, 0, 0, TAU); g.fill(); g.stroke(); for (const d of [-1.5, 1.5]) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + d * s, h - s * .4); g.stroke(); g.beginPath(); g.ellipse(x + d * s, h - s * .5, s * .75 * Math.abs(Math.sin(e.t * 40 + d)), s * .12, 0, 0, TAU); g.stroke(); } glow(g, x, h + s * .2, s, '#c08bff'); g.restore(); });
    if (n) note(e, 0, .14, String(n), '#fff', .24, 1.0);
  },
  track(e) {
    const q = ramp(e.p, .15, 1), u = .25 + Math.sin(q * 3.4) * .55, v = -.2 + q * .45;
    e.you(-.65, .25); e.foe(0, u, v, { run: true });
    for (let i = 1; i < 6; i++) { const q2 = Math.max(0, q - i * .06), u2 = .25 + Math.sin(q2 * 3.4) * .55; e.under(() => { const [x, y] = e.at(u2, -.2 + q2 * .45); ring(e.g, x, y, e.R * .04, null, { fill: '#ff8a1f', tilt: .46, alpha: (1 - i / 6) * ramp(e.p, .2, .3) }); }); }
    area(e, u + .05, v - .03, .24, ramp(e.p, .15, .5));
    arrow(e, [-.65, .25], [u, v], ramp(e.p, .3, 1), '#ffb060');
    note(e, u, v, '60 s', '#ffcf8a', .08, 0.80);
  },
  spy(e) {
    e.you(-.55, .2); e.foe(0, .55, -.1); e.foe(1, 1.0, -.45);
    arrow(e, [-.55, .2], [.55, -.1], ramp(e.p, .4, 1), '#7ad7ff');
    e.over(() => { const g = e.g, k = ramp(e.p, .08, .4), [x, y] = e.at(lerp(-.2, .55, ease(k)), -.1), cy = y - e.R * .28, r = e.R * .3; g.save(); g.globalAlpha = k; g.fillStyle = '#05040c77'; g.beginPath(); g.rect(0, 0, e.W, e.H); g.arc(x, cy, r, 0, TAU, true); g.fill(); g.strokeStyle = '#e8d9a8'; g.lineWidth = r * .14; g.beginPath(); g.arc(x, cy, r, 0, TAU); g.stroke(); g.strokeStyle = '#fff8'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - r, cy); g.lineTo(x + r, cy); g.moveTo(x, cy - r); g.lineTo(x, cy + r); g.stroke(); g.restore(); });
    note(e, .55, -.1, '10 s', '#bfe9ff', .08, .72);
  },
  disconnect(e) {
    const hide = ramp(e.p, .25, .5);
    e.you(0, .18, { alpha: 1 - hide * .75 }); e.foe(0, -.85, -.3); e.foe(1, .9, -.2);
    glitch(e, 0, .18, e.p > .22 && e.p < .52);
    wave(e, -.85, -.3, 1.6, ramp(e.p, .55, .9), '#ff5a4a');
    if (e.p > .82) { bang(e, -.85, -.3, 1, '?', '#fff'); bang(e, .9, -.2, 1, '?', '#fff'); }
    note(e, 0, .18, 'Invisible aux scans · 90 s', '#bfe9ff', .068, 1.1);
  },
  scare(e) {
    const k = ease(ramp(e.p, .25, .6));
    e.you(lerp(-.15, -.8, k), lerp(.1, .3, k), { run: k > 0 && k < 1 });
    e.foe(0, .85, -.15, {});
    if (e.p > .2) { e.who('leurre', -.15, .1, { sil: '#ff4438', alpha: .55 + .25 * Math.sin(e.t * 7), ring: '#ff4438', flip: true }); area(e, -.15, .1, .2, ramp(e.p, .2, .5), '#ff4438'); note(e, -.15, .1, 'FAUX CHASSEUR · 30 s', '#ff8a80', .065, 0.80); }
    bang(e, .85, -.15, ramp(e.p, .65, .75), '!', '#ff3b30');
  },
  hack: e => hackAll(e, 'Téléphones adverses piratés · 45 s'),
  echo(e) {
    e.you(-.8, .28);
    const q = ramp(e.p, .5, 1);
    e.foe(0, lerp(.1, .42, q), lerp(.05, -.2, q), { run: q > 0 && q < 1 }); e.foe(1, lerp(-.05, -.3, q), lerp(.2, -.28, q), { run: q > 0 && q < 1 });
    [[.75, -.35], [-.5, -.42], [.8, .35]].forEach(([u, v], i) => { wave(e, -.8, .28, 1.2, ramp(e.p, .08 + i * .1, .4 + i * .1), '#ff4fa3'); ping(e, u, v, ramp(e.p, .2 + i * .1, .5 + i * .1)); });
  },
  sprint(e) {
    const q = ramp(e.p, .1, 1), u = lerp(.95, .15, ease(q)), v = lerp(-.3, .05, q), d = Math.round(Math.hypot(u + .5, (v - .2) * 1.6) * 110);
    e.you(-.5, .2, { run: true }); e.foe(0, u, v, { run: true });
    e.under(() => { const [x0, y0] = e.at(-.5, .2), [x1, y1] = e.at(u, v), g = e.g; g.save(); g.strokeStyle = '#ffb14d'; g.lineWidth = 4; g.setLineDash([9, 8]); g.lineDashOffset = -e.t * 60; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.restore(); });
    e.over(() => { const [x, y] = e.at(-.5, .2); speedH(e.g, x - e.R * .8, y - e.R * .6, e.R * .65, e.R * .55, e.t * 2.4, '#ffd9a0', .7); });
    e.over(() => { const [x, y] = e.at((u - .5) / 2, (v + .2) / 2); text(e.g, d + ' m', x, y - e.R * .16, e.R * .17, { fill: '#ffd28a', italic: true }); });
    note(e, -.5, .2, 'En direct · 30 s', '#ffe0b0', .068, 1.1);
  },
  battue(e) {
    e.you(0, .14); meters(e, 200, '#ffb14d', .86);
    [[-.55, -.2, 1], [.5, .2, 1], [1.2, -.4, 0]].forEach(([u, v, hit], i) => { e.foe(i, u, v); if (hit && e.p > .45) { bang(e, u, v, ramp(e.p, .45, .55)); area(e, u, v, .17, ramp(e.p, .5, .8)); } });
    wave(e, 0, .14, .86, ramp(e.p, .12, .55), '#ffb14d');
    if (e.p > .12 && e.p < .4) e.over(() => { const [x, y] = e.at(0, .14); focus(e.g, x, y - e.R * .3, e.W, e.H, e.t, .22, '#ffd9a0'); });
  },
  decoy(e) {
    const q = ramp(e.p, .45, 1);
    e.you(-.7, .25); e.foe(0, lerp(.05, .55, q), lerp(.15, -.18, q), { run: q > 0 && q < 1 });
    wave(e, -.7, .25, 1.2, ramp(e.p, .08, .45), '#ffb14d'); ping(e, .75, -.3, ramp(e.p, .25, .55));
    note(e, -.7, .25, '👋', '#fff', .13, 0.80);
  },
  show(e) {
    e.you(0, .2, { rim: '#ffd400' }); [[-.9, -.25], [.85, -.35], [.95, .3]].forEach(([u, v], i) => { e.foe(i, u, v); arrow(e, [u, v], [0, .2], ramp(e.p, .3 + i * .08, 1), '#ffd400'); });
    e.under(() => { const g = e.g, [x, y] = e.at(0, .2), a = ramp(e.p, .05, .25); g.save(); g.globalAlpha = a; for (const d of [-1, 1]) { g.fillStyle = '#fff2a022'; g.beginPath(); g.moveTo(x + d * e.R * .9, y - e.R * 1.35); g.lineTo(x - e.R * .3, y); g.lineTo(x + e.R * .3, y); g.fill(); } ring(g, x, y, e.R * .32, '#ffd400', { tilt: .46, fill: '#ffd40044' }); g.restore(); });
    e.over(() => { if (e.p > .2) confetti(e.g, e.W, e.H, e.t * 1.6, 50); });
    note(e, 0, .2, 'Position visible 15 s · +150 pts', '#ffe680', .068, 1.1);
  },
  cordon: e => trapWire(e, '#ff5a2a'),
  tripwire: e => trapWire(e, '#ffd400'),
  chain(e) {
    const T = [[-.2, -.3], [.35, .02], [.75, .38]];
    e.you(-.75, .25);
    T.forEach(([u, v], i) => { const on = e.p > .25 + i * .14; trap(e, u, v, .22, '#ff5a2a', on ? 1 : .35); if (on) { wave(e, u, v, .5, ramp(e.p, .25 + i * .14, .6 + i * .14), '#ffb14d'); } });
    e.foe(0, .37, .05, e.p > .55 ? { rim: '#ff3b30' } : {}); e.foe(1, -.18, -.27, e.p > .4 ? { rim: '#ff3b30' } : {}); e.foe(2, 1.1, -.3);
    e.over(() => { for (let i = 0; i < 3; i++) if (e.p > .25 + i * .14 && e.p < .8) { const a = i ? T[i - 1] : [-.75, .25], [x0, y0] = e.at(...a), [x1, y1] = e.at(...T[i]); bolt(e.g, x0, y0 - e.R * .1, x1, y1 - e.R * .1, e.t + i, '#ff7a2a', 4); } });
    if (e.p > .6) { note(e, .37, .05, '📍', '#fff', .1, 0.76); note(e, -.18, -.27, '📍', '#fff', .1, 0.76); }
  },
  purge(e) {
    const clean = e.p > .5;
    e.you(0, .15); e.ally(0, -.6, -.1); e.ally(1, .6, -.15);
    for (const [u, v] of [[-.6, -.1], [.6, -.15], [0, .15]]) glitch(e, u, v, !clean);
    wave(e, 0, .15, 1.3, ramp(e.p, .35, .8), '#2eff9a');
    if (clean) e.over(() => { for (let i = 0; i < 26; i++) { const [x, y] = e.at((rnd(i) - .5) * 1.8, (rnd(i + 4) - .5) * .5), q = (e.t * .7 + rnd(i + 8)) % 1; spark(e.g, x, y - q * e.R * .7, e.R * .03, '#8fffc0', 1 - q); } });
    note(e, 0, -.4, clean ? '✓ Équipe nettoyée' : 'Piratage · panne', clean ? '#2eff9a' : '#ff8a80', .075, .55);
  },
  pierce(e) {
    const k = ramp(e.p, .35, .55), broken = e.p > .55;
    e.you(-.55, .18); e.foe(0, .55, 0, { rim: broken ? '#ff3b30' : '' });
    e.over(() => { const g = e.g, [x, y] = e.at(.55, 0), cy = y - e.R * .25, r = e.R * .36; if (!broken) { g.save(); g.fillStyle = '#6fd0ff33'; g.strokeStyle = '#bfeaff'; g.lineWidth = 3; g.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .5; g.lineTo(x + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke(); g.restore(); } else { const q = ramp(e.p, .55, .85); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; spark(g, x + Math.cos(a) * r * (1 + q * 1.6), cy + Math.sin(a) * r * (1 + q * 1.6) + q * q * 40, e.R * .05, '#bfeaff', 1 - q); } } });
    if (k > 0 && !broken) e.over(() => { const [x0, y0] = e.at(-.4, .16), [x1, y1] = e.at(.55, 0), g = e.g, x = lerp(x0, x1, k), y = lerp(y0, y1, k) - e.R * .25; bolt(g, x0, y0 - e.R * .25, x, y, e.t, '#ff3b30', 5); glow(g, x, y, e.R * .2, '#ff5040'); });
    if (broken) { bang(e, .55, 0, 1, '✕', '#ff3b30'); e.over(() => { const [x, y] = e.at(.55, 0); focus(e.g, x, y - e.R * .25, e.W, e.H, e.t, .2 * (1 - ramp(e.p, .7, .9)), '#fff'); }); }
    note(e, -.55, .18, 'Percée · 60 s', '#ff8a80', .07, .9);
  },
  dome(e) {
    e.you(0, .16); e.ally(0, -.32, -.02); e.ally(1, .34, .05); e.ally(2, 1.08, -.35);
    const q = ramp(e.p, .5, .8); e.foe(0, lerp(1.25, .72, ease(ramp(e.p, .3, .55))), .3, { run: e.p > .3 && e.p < .55 });
    e.over(() => { const g = e.g, [x, y] = e.at(0, .1), r = e.R * .62 * out(ramp(e.p, .08, .35)); if (r <= 0) return; g.save(); const gr = g.createRadialGradient(x, y - r * .5, r * .2, x, y - r * .3, r); gr.addColorStop(0, '#2eff9a08'); gr.addColorStop(1, '#2eff9a5c'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * .95, 0, Math.PI, 0); g.ellipse(x, y, r, r * .46, 0, 0, Math.PI); g.fill(); g.strokeStyle = '#b8ffd8'; g.lineWidth = 2.5; g.stroke(); g.globalAlpha = .45; for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(x, y, Math.abs(i) * r / 2.6 + 1, r * .95, 0, Math.PI, 0); g.stroke(); } g.restore(); if (q > 0 && q < 1) firework(g, x + r * .92, y - r * .25, e.R * .22, '#8fffc0', q); });
    meters(e, 30, '#2eff9a', .62);
    note(e, 0, -.45, 'Protégés · 10 s', '#b8ffd8', .075, .55);
  },
  revive(e) {
    const up = ease(ramp(e.p, .4, .7));
    e.you(-.55, .2); e.who('spectre', .35, .08, { alpha: .25 + up * .75, lean: (1 - up) * .9, sil: up < .35 ? '#8a8aa6' : '', ring: up > .9 ? '#2eff9a' : '#777' });
    e.under(() => { const g = e.g, [x, y] = e.at(.35, .08), a = ramp(e.p, .15, .35) * (1 - ramp(e.p, .85, 1)); g.save(); g.globalAlpha = a; const gr = g.createLinearGradient(0, y - e.R * 1.3, 0, y); gr.addColorStop(0, '#fff0'); gr.addColorStop(1, '#b8ffd8'); g.fillStyle = gr; g.fillRect(x - e.R * .2, y - e.R * 1.3, e.R * .4, e.R * 1.3); ring(g, x, y, e.R * .26, '#fff', { tilt: .46, fill: '#2eff9a55' }); g.restore(); });
    if (up > .1) e.over(() => { const [x, y] = e.at(.35, .08); for (let i = 0; i < 16; i++) { const q = (e.t * .8 + rnd(i)) % 1; spark(e.g, x + (rnd(i + 3) - .5) * e.R * .45, y - q * e.R * .9, e.R * .035, '#eafff2', 1 - q); } });
    note(e, .35, .08, up > .9 ? '✓ De retour · nouveau code' : 'Éliminé il y a moins de 2 min', up > .9 ? '#2eff9a' : '#cfd0e0', .066, .72);
  },
  emp(e) {
    e.you(0, .14); meters(e, 80, '#22d8ff');
    const boom = e.p > .45;
    [[-.48, -.2], [.46, .2], [1.1, -.3]].forEach(([u, v], i) => { const hit = i < 2 && boom; if (!hit) trap(e, u, v, .16, '#ff4438'); else e.over(() => { const [x, y] = e.at(u, v); firework(e.g, x, y - e.R * .08, e.R * .22, '#8fe9ff', ramp(e.p, .45, .8)); }); });
    e.foe(0, 1.05, .25);
    wave(e, 0, .14, RANGE, ramp(e.p, .2, .55), '#22d8ff');
    if (e.p > .2 && e.p < .65) e.over(() => { const [x, y] = e.at(0, .14); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + e.t * 2; bolt(e.g, x, y - e.R * .25, x + Math.cos(a) * e.R * .7, y + Math.sin(a) * e.R * .32, e.t + i, '#22d8ff', 2.5); } });
    note(e, 0, -.45, boom ? '✓ Pièges détruits' : 'Impulsion…', '#8fe9ff', .072, .55);
  },
  recharge(e) {
    e.you(0, .22); const A = [[-.6, -.08], [.6, -.14]];
    A.forEach(([u, v], i) => { const k = ramp(e.p, .35 + i * .08, .7 + i * .08); e.ally(i, u, v, k >= 1 ? { rim: '#22d8ff' } : {}); gauge(e, u, v, .15 + k * .85, '#22d8ff'); });
    if (e.p > .25 && e.p < .8) e.over(() => { const [x0, y0] = e.at(0, .22); A.forEach(([u, v], i) => { const [x1, y1] = e.at(u, v); bolt(e.g, x0, y0 - e.R * .3, x1, y1 - e.R * .3, e.t + i * 3, '#22d8ff', 3.5); }); });
    note(e, 0, -.42, 'Compétences de l’équipe rechargées', '#8fe9ff', .066, 0.74);
  },
  prints(e) {
    e.you(-.75, .25);
    const T = [[[.85, -.35], [.15, -.1]], [[.8, .38], [.05, .28]]];
    T.forEach(([now, old], i) => {
      e.foe(i, ...now);
      for (let n = 0; n < 8; n++) { const k = n / 8; if (e.p > .2 + k * .3) e.under(() => { const [x, y] = e.at(lerp(old[0], now[0], k), lerp(old[1], now[1], k) + (n % 2 ? .035 : -.035)); ring(e.g, x, y, e.R * .024, null, { fill: '#e8b06a', tilt: .6, alpha: .35 + k * .5 }); }); }
      area(e, ...old, .17, ramp(e.p, .45, .75), '#e8b06a');
      if (e.p > .55) note(e, ...old, '−1 min', '#ffd9a0', .07, .2);
    });
    wave(e, -.75, .25, 1.4, ramp(e.p, .08, .45), '#e8b06a');
  },
  sabotage(e) {
    e.you(-.65, .22);
    [[.1, -.3], [.65, .02], [.25, .42]].forEach(([u, v], i) => { const hit = e.p > .4 + i * .08; e.foe(i, u, v); gauge(e, u, v, hit ? ramp(e.p, .4 + i * .08, 1.6) * .5 : 1, hit ? '#ff4438' : '#ffd400'); glitch(e, u, v, hit && e.p < .62 + i * .08); });
    wave(e, -.65, .22, 1.5, ramp(e.p, .15, .65), '#c98a4b');
    e.over(() => { const g = e.g, [x, y] = e.at(-.65, .22), a = ramp(e.p, .05, .2) * (1 - ramp(e.p, .8, 1)); g.save(); g.globalAlpha = a; g.translate(x + e.R * .26, y - e.R * .75); g.rotate(e.t * 3); g.fillStyle = '#e0b070'; g.beginPath(); for (let i = 0; i < 16; i++) { const an = i / 16 * TAU, r = e.R * (i % 2 ? .075 : .1); g.lineTo(Math.cos(an) * r, Math.sin(an) * r); } g.fill(); g.restore(); });
    note(e, .4, -.45, 'Recharges adverses remises à zéro', '#ffb0a0', .062, .55);
  },
  flare(e) {
    const rise = ramp(e.p, .08, .4), boom = ramp(e.p, .4, .75);
    e.you(-.15, .25, { rim: '#ffd400' });
    [[-.85, -.2, 'Noa'], [.55, -.35, 'Yoni'], [.85, .28, 'Maya']].forEach(([u, v, name], i) => { e.ally(i, u, v, boom > .2 ? { rim: '#2eff6a' } : { alpha: .35 }); if (boom > .2) { area(e, u, v, .12, ramp(e.p, .48, .8), '#2eff6a'); note(e, u, v, name, '#b9ffc9', .072, 0.74); } });
    e.over(() => { const g = e.g, [x, y] = e.at(-.15, .25), top = y - e.R * 1.15; if (rise > 0 && rise < 1) { const py = lerp(y - e.R * .5, top, out(rise)); g.strokeStyle = '#ffd40088'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y - e.R * .5); g.lineTo(x, py); g.stroke(); glow(g, x, py, e.R * .12, '#ffd400'); spark(g, x, py, e.R * .06); } firework(g, x, top, e.R * .55, '#ffd400', boom); if (e.p > .75) glow(g, x, top, e.R * .2, '#ffd400', .8 + .2 * Math.sin(e.t * 9)); });
  },
  blackout(e) {
    e.you(-.62, .2, { rim: '#ffd400' });
    const dark = ramp(e.p, .3, .42);
    [[.15, -.28], [.7, .05], [.3, .4]].forEach(([u, v], i) => e.foe(i, u, v, dark > .5 ? { alpha: .5 } : {}));
    e.over(() => { const g = e.g, [x] = e.at(-.22, 0); g.save(); const gr = g.createLinearGradient(x - e.R * .2, 0, x + e.R * .25, 0); gr.addColorStop(0, '#02010a00'); gr.addColorStop(1, '#02010af0'); g.globalAlpha = dark * .93; g.fillStyle = gr; g.fillRect(x - e.R * .2, 0, e.W, e.H); g.restore();
      [[.15, -.28], [.7, .05], [.3, .4]].forEach(([u, v], i) => { if (dark < 1) return; const [px, py] = e.at(u, v), s = e.R * .07; g.fillStyle = '#05030c'; g.strokeStyle = '#666a88'; g.lineWidth = 2; g.fillRect(px - s / 2, py - e.R * .66, s, s * 1.6); g.strokeRect(px - s / 2, py - e.R * .66, s, s * 1.6); text(g, '?', px, py - e.R * .66 + s * 1.15, s * .9, { fill: '#8890b0' }); if (Math.sin(e.t * 5 + i) > .2) { g.fillStyle = '#ffd400'; g.fillRect(px - s, py - e.R * .42, 3, 3); g.fillRect(px + s, py - e.R * .42, 3, 3); } }); });
    note(e, .4, -.42, 'Carte adverse éteinte · 15 s', '#ffe680', .068, .58);
  }
};

// Dessine un pouvoir dans le cadre donné
export function drawPower(g, id, o) {
  const { box, p, t, k, role, W, H, labels } = o;
  const R = Math.max(40, Math.min(box.w * .45, box.h * .62)), cx = box.x + box.w / 2, cy = box.y + Math.min(box.h - R * .34, box.h / 2 + R * .46);
  const cast = [], under = [], over = [], mine = TEAM[role], theirs = TEAM[role == 'h' ? 'x' : 'h'];
  const foes = others(FOE, k), allies = others(ALLY, k);
  const who = (c, u, v, opts = {}) => cast.push({ c, u, v, ...opts });
  const e = {
    g, p, t, R, W, H, at: (u, v) => [cx + u * R, cy + v * R], under: f => under.push(f), over: f => over.push(f), who,
    you: (u, v, opts) => who(k, u, v, { ring: mine, rim: mine, scale: 1.12, ...opts }),
    foe: (i, u, v, opts) => who(foes[i % foes.length], u, v, { ring: theirs, flip: true, ...opts }),
    ally: (i, u, v, opts) => who(allies[i % allies.length], u, v, { ring: mine, ...opts })
  };
  // Sol de l'arène
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * 1.3); gr.addColorStop(0, '#ffffff24'); gr.addColorStop(1, '#ffffff00');
  g.save(); g.translate(cx, cy); g.scale(1, .46); g.translate(-cx, -cy); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R * 1.3, 0, TAU); g.fill(); g.restore();
  for (const r of [.35, .7, 1.05]) ring(g, cx, cy, R * r, '#ffffff', { tilt: .46, w: 1, alpha: .2 });
  (FX[id] || (() => e.you(0, .15)))(labels ? withLabels(e, labels) : e);
  under.forEach(f => f());
  cast.sort((a, b) => a.v - b.v).forEach(a => {
    const [x, y] = e.at(a.u, a.v), bob = a.run ? Math.abs(Math.sin(t * 11)) * R * .035 : 0;
    ring(g, x, y, R * .12, a.ring, { tilt: .46, fill: a.ring + '55', w: 2.5, alpha: a.alpha ?? 1 });
    art(g, a.c, x, y - bob, R * .68 * (a.scale || 1), { t: t + a.u * 3, alpha: a.alpha ?? 1, flip: a.flip, sil: a.sil || undefined, rim: a.rim || undefined, lean: a.lean || (a.run ? (a.flip ? -.1 : .1) : 0), shadow: 0 });
  });
  over.forEach(f => f());
}

// Les petites phrases dessinées dans l'arène sont traduites
function withLabels(e, labels) {
  const g = e.g, proxy = new Proxy(g, { get(o, p) { if (p == 'fillText' || p == 'strokeText') return (s, ...a) => o[p](labels[s] || s, ...a); const v = o[p]; return typeof v == 'function' ? v.bind(o) : v; }, set(o, p, v) { o[p] = v; return true; } });
  return { ...e, g: proxy };
}
