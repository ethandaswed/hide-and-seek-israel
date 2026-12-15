import { CH, t } from '../core';
import { CITIES } from '../setup';
import { state } from '../state';
// Moteur d'animation « anime » de la présentation : dix scènes dessinées sur un canevas à partir des illustrations des personnages.
// Tout dépend du temps de la scène (x) : on peut avancer, reculer et mettre en pause sans rien perdre.
import {
  TAU,
  clamp,
  ramp,
  lerp,
  ease,
  out,
  back,
  rnd,
  Q,
  KEYS,
  load,
  art,
  token,
  cutin,
  glow,
  text,
  speedH,
  focus,
  spark,
  motes,
  confetti,
  firework,
  halftone,
  sky,
  skyline,
  city,
  town,
  ring,
  wall,
  TILT,
  backdrop,
  film,
  roll,
  hush,
  unload,
} from './anime-art';
import { drawPower, TEAM } from './anime-fx';

const T3 = (fr, en, he) => [fr, en, he][state.LG];

export function create(canvas, labels, low) {
  const g = canvas.getContext('2d', { alpha: false });
  let W = 0,
    H = 0,
    dpr = 1,
    id = '',
    cues = [],
    dur = 1,
    T = 0,
    i_ = {} as any,
    live = false,
    shown = null;
  Q.low = low;
  load();

  function fit() {
    dpr = Math.min(window.devicePixelRatio || 1, Q.low ? 1 : 2);
    if (W * H * dpr * dpr > 2.6e6) dpr = Math.max(1, Math.sqrt(2.6e6 / (W * H)));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }

  // Rangée(s) de personnages en pied dans un cadre
  function lineup(b, keys, o: any = {}) {
    const wide = b.w / b.h > 1.7 && b.w > 600,
      rows = wide || keys.length < 6 ? [keys] : [keys.slice(Math.ceil(keys.length / 2)), keys.slice(0, Math.ceil(keys.length / 2))];
    rows.forEach((row, r) => {
      const front = r == rows.length - 1,
        step = b.w / row.length,
        h = Math.min(b.h * (rows.length > 1 ? 0.72 : 0.94), step * (wide ? 2.9 : 2.7)) * (front ? 1 : 0.86);
      row.forEach((k, i) => {
        const n = keys.indexOf(k),
          p = o.from == null ? 1 : ramp(o.t, o.from + n * 0.14, o.from + n * 0.14 + 0.45),
          y = b.y + b.h - (front ? 0 : b.h * 0.27);
        if (p <= 0) return;
        art(g, k, b.x + step * (i + 0.5), y - (1 - back(p)) * h * 0.4, h, {
          t: T + n * 1.3,
          alpha: Math.min(1, p * 2) * (o.alpha ?? 1),
          rim: o.rim ? CH[k].c : undefined,
          sil: o.sil,
        });
        if (p < 1 && o.from != null) dust(b.x + step * (i + 0.5), y, h * 0.2, p);
      });
    });
  }
  const dust = (x, y, r, p) => {
    g.save();
    g.globalAlpha = (1 - p) * 0.8;
    g.fillStyle = '#fff';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      g.beginPath();
      g.arc(x + Math.cos(a) * r * (0.5 + p * 1.8), y + Math.sin(a) * r * 0.25 * (0.5 + p), r * 0.22 * (1 - p) + 1, 0, TAU);
      g.fill();
    }
    g.restore();
  };
  // Toit d'immeuble au premier plan
  const roof = (y, color = '#141030') => {
    g.fillStyle = color;
    g.fillRect(0, y, W, H - y);
    g.fillStyle = '#ffffff1f';
    g.fillRect(0, y, W, 3);
    for (let x = 20; x < W; x += 74) {
      g.fillStyle = '#0006';
      g.fillRect(x, y - 22, 4, 22);
    }
    g.fillStyle = '#0006';
    g.fillRect(0, y - 22, W, 3);
  };
  const split = (color, a = 1) => {
    g.save();
    g.globalAlpha = a;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W * 0.62, 0);
    g.lineTo(W * 0.38, H);
    g.lineTo(0, H);
    g.fill();
    g.restore();
  };

  // Clip d’un personnage dans un cadre anime, entier dans la zone libre
  const screen = (v, b, col, p, q) => {
    const r = v.videoWidth / v.videoHeight,
      h = Math.min(b.h - 6, (b.w - 20) / r),
      w = h * r,
      x = b.x + (b.w - w) / 2 + (1 - p) * b.w,
      y = b.y + (b.h - h) / 2;
    const cut = Math.min(w, h) * 0.07,
      path = (dx, dy) => {
        g.beginPath();
        g.moveTo(x + cut + dx, y + dy);
        g.lineTo(x + w + dx, y + dy);
        g.lineTo(x + w + dx, y + h - cut + dy);
        g.lineTo(x + w - cut + dx, y + h + dy);
        g.lineTo(x + dx, y + h + dy);
        g.lineTo(x + dx, y + cut + dy);
        g.closePath();
      };
    path(10, 10);
    g.fillStyle = col;
    g.fill();
    g.save();
    path(0, 0);
    g.clip();
    g.drawImage(v, x, y, w, h);
    const sh = g.createLinearGradient(0, y + h * 0.7, 0, y + h);
    sh.addColorStop(0, '#0000');
    sh.addColorStop(1, '#000b');
    g.fillStyle = sh;
    g.fillRect(x, y + h * 0.7, w, h * 0.3);
    g.restore();
    path(0, 0);
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.stroke();
    return { x, y, w, h };
  };

  const SC = {
    intro(x, c, b) {
      const fly = ease(ramp(x, 0, c[1] + 0.6));
      if (!backdrop(g, W, H, 'soir', T, { zoom: 1.45 - 0.36 * fly, ay: fly, ax: 0.5 }))
        city(g, W, H, 'dusk', T, { down: 1 - fly, y: H * 0.86, scroll: T * 14 + fly * 260 });
      // Oiseaux
      g.strokeStyle = '#2a1844';
      g.lineWidth = 2;
      g.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const bx = ((T * (26 + i * 3) + i * 97) % (W + 80)) - 40,
          by = H * (0.14 + rnd(i) * 0.18) + Math.sin(T * 2 + i) * 6 + (1 - fly) * H * 0.3,
          s = 5 + rnd(i + 2) * 5,
          f = Math.sin(T * 9 + i) * s * 0.6;
        g.beginPath();
        g.moveTo(bx - s, by - f);
        g.quadraticCurveTo(bx - s * 0.3, by - 2, bx, by);
        g.quadraticCurveTo(bx + s * 0.3, by - 2, bx + s, by - f);
        g.stroke();
      }
      if (x < c[1]) focus(g, W / 2, H * 0.55, W, H, T, 0.2 * (1 - ramp(x, c[1] - 0.6, c[1])), '#fff');
      motes(g, W, H, T, '#ffc4d8', 36, 26, 3);
      if (x >= c[1] - 0.1 && x < c[2] - 0.1) {
        // Montage d'ouverture : trois volets obliques qui défilent
        const q = x - c[1] + 0.1,
          step = 0.42,
          n = Math.floor(q / step),
          p = out(clamp((q % step) / 0.2)),
          h = Math.min(b.h, b.w * 1.25);
        const y0 = b.y + (b.h - h) / 2;
        for (let j = 0; j < 3; j++) {
          const k = KEYS[(n + j * 3) % 10],
            w = b.w / 3,
            sk = w * 0.18,
            left = b.x + j * w;
          g.save();
          g.beginPath();
          g.moveTo(left + sk, y0);
          g.lineTo(left + w + sk - 5, y0);
          g.lineTo(left + w - sk - 5, y0 + h);
          g.lineTo(left - sk, y0 + h);
          g.closePath();
          g.save();
          g.clip();
          g.fillStyle = CH[k].c;
          g.fillRect(left - w, y0, w * 3, h);
          g.fillStyle = '#12091fcc';
          g.fillRect(left - w, y0 + h * 0.06, w * 3, h * 0.88);
          speedH(g, left - w, y0, w * 3, h, T * 3 + j, CH[k].c, 0.8);
          art(g, k, left + w / 2 + (1 - p) * w * (j % 2 ? -0.8 : 0.8), y0 + h * 1.5, h * 1.55, { t: T, shadow: 0 });
          g.restore();
          g.strokeStyle = '#fff';
          g.lineWidth = 4;
          g.stroke();
          g.restore();
          text(g, CH[k].n.toUpperCase(), left + w / 2, y0 + h - 8, Math.min(w * 0.095, 22), { max: w * 0.95, italic: true });
        }
      }
      if (x >= c[2] - 0.1) {
        const q = x - c[2] + 0.1;
        roof(b.y + b.h - 6);
        glow(g, b.x + b.w / 2, b.y + b.h * 0.5, b.w * 0.6, '#ff7a59', 0.5);
        lineup({ x: b.x, y: b.y, w: b.w, h: b.h - 6 }, KEYS, { t: q, from: 0.05, rim: true });
        if (q < 0.35) {
          g.fillStyle = 'rgba(255,255,255,' + (1 - q / 0.35) + ')';
          g.fillRect(0, 0, W, H);
        }
      }
    },

    zone(x, c, b) {
      if (x < c[1] - 0.1) return israel(x, c, b);
      const R = 360,
        z = Math.min(b.w / (R * 2.5), b.h / (R * 2.4 * TILT)),
        cx = b.x + b.w / 2,
        cy = b.y + b.h / 2;
      const zoom = 1 + (1 - out(ramp(x, c[1] - 0.1, c[1] + 0.8))) * 1.6;
      const M = town(g, W, H, cx, cy, z * zoom);
      const move = ease(ramp(x, c[1] + 0.4, c[1] + 1.9)),
        size = ease(ramp(x, c[1] + 2.2, c[1] + 3.6)),
        ok = x > c[2] - 0.5;
      const u = lerp(930, 700, move),
        v = lerp(520, 700, move),
        r = lerp(R, R * 0.66, size) * z * zoom,
        px = M.X(u),
        py = M.Y(v);
      ring(g, px, py, r, '#ff3b30', { fill: '#ff3b3026', w: 4, dash: ok ? null : [14, 9] });
      if (ok) {
        wall(g, px, py, r, '#ff3b30', 34 * z, T, ramp(x, c[2] - 0.5, c[2]));
        const s = x - c[2] + 0.5;
        if (s < 0.9) ring(g, px, py, r * (1 + s * 0.6), '#fff', { w: 8 * (1 - s / 0.9), alpha: 1 - s / 0.9 });
      }
      if (!ok) {
        const handle = (hx, hy, col, on) => {
          if (on) glow(g, hx, hy, 34, col, 0.9);
          g.fillStyle = col;
          g.strokeStyle = '#1a0f2e';
          g.lineWidth = 3;
          g.beginPath();
          g.arc(hx, hy, on ? 13 : 10, 0, TAU);
          g.fill();
          g.stroke();
        };
        const moving = x < c[1] + 2;
        handle(px, py, '#fff', moving);
        handle(px + r, py, '#ff3b30', !moving);
        const tx = moving ? px : px + r,
          ty = py;
        text(g, '👆', tx + 12, ty + 36 + Math.sin(T * 6) * 3, 30, { stroke: null });
      }
      // Les joueurs arrivent sur le terrain
      if (x > c[3])
        for (let i = 0; i < 6; i++) {
          const p = ramp(x, c[3] + 0.3 + i * 0.35, c[3] + 0.8 + i * 0.35);
          if (p <= 0) continue;
          const a = (i / 6) * TAU + 0.5,
            tx = px + Math.cos(a) * r * 0.55,
            ty = py + Math.sin(a) * r * 0.55 * TILT;
          token(g, KEYS[[0, 1, 4, 6, 3, 9][i]], tx, ty - (1 - back(p)) * 90, Math.max(14, 30 * z), i < 2 ? TEAM.h : TEAM.x, {
            alpha: Math.min(1, p * 2),
          });
          if (p < 1) dust(tx, ty, 26, p);
        }
      motes(g, W, H, T, '#ffe9b0', 20, -10);
    },

    chars(x, c, b) {
      if (x >= c[11] - 0.1) {
        // Sélection : la grille s'affiche par-dessus
        if (!backdrop(g, W, H, 'nuit', T, { tint: '#0b0a22', a: 0.5 })) {
          sky(g, W, H, 'night', T);
          skyline(g, W, 'night', H * 0.98, 0.9, T * 5, 1);
        }
        lineup({ x: b.x, y: b.y, w: b.w, h: b.h }, KEYS, { alpha: 0.5 });
        motes(g, W, H, T, '#9fb4ff', 40, -22);
        return;
      }
      if (x < c[1] - 0.25) {
        if (!Q.low) film(KEYS[0]);
        if (!backdrop(g, W, H, 'nuit', T, { tint: '#070618', a: 0.35 })) {
          sky(g, W, H, 'night', T);
          skyline(g, W, 'night', H * 0.9, 1, T * 8, 0);
          roof(b.y + b.h - 4, '#0a0920');
        }
        for (let i = 0; i < 10; i++) {
          const on = ramp(x, c[0] + i * 0.22, c[0] + i * 0.22 + 0.3);
          if (on > 0) glow(g, b.x + (b.w * ((i % 5) + 0.5)) / 5, b.y + b.h * 0.55, b.w * 0.13, CH[KEYS[i]].c, on * 0.8);
        }
        lineup({ x: b.x, y: b.y, w: b.w, h: b.h - 4 }, KEYS, { sil: '#0b0a18', alpha: 0.95 });
        return motes(g, W, H, T, '#fff', 30, -30);
      }
      let n = 0;
      for (let k = 0; k < 10; k++) if (x >= c[1 + k] - 0.25) n = k;
      const k = KEYS[n],
        col = CH[k].c,
        q = x - (c[1 + n] - 0.25),
        cx = b.x + b.w / 2;
      const bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, col);
      bg.addColorStop(0.42, '#241a46');
      bg.addColorStop(1, '#07060f');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.save();
      g.globalAlpha = 0.2;
      g.fillStyle = col;
      for (let i = -2; i < 7; i++) {
        const sx = i * W * 0.22 + ((T * 40) % (W * 0.22));
        g.beginPath();
        g.moveTo(sx, 0);
        g.lineTo(sx + W * 0.07, 0);
        g.lineTo(sx - H * 0.35 + W * 0.07, H);
        g.lineTo(sx - H * 0.35, H);
        g.fill();
      }
      g.restore();
      halftone(g, 0, H * 0.5, W, H * 0.5, '#fff', 0.12, 15);
      const size = Math.min(W * 0.19, 150),
        name = CH[k].n.toUpperCase(),
        step = size * (name.length * 0.8 + 1);
      for (let tx = -((T * 60) % step); tx < W + step; tx += step)
        text(g, name, tx, b.y + b.h * 0.34, size, { align: 'left', fill: null, stroke: '#ffffff30', italic: true });
      focus(g, cx, b.y + b.h * 0.5, W, H, T, 0.5 * (1 - ramp(q, 0.1, 0.6)), col);
      if (!Q.low && n < 9) film(KEYS[n + 1]); // la suivante se prépare
      const v = Q.low ? null : roll(k, q, live);
      if (v) {
        shown = k;
        const r = screen(v, b, col, back(clamp(q / 0.5)), q);
        motes(g, W, H, T, col, 26, -55, 3);
        text(g, name, Math.max(b.x + 6, r.x - 14), r.y + r.h - 12, Math.min(b.w * 0.085, 34), {
          align: 'left',
          italic: true,
          max: Math.max(r.w, b.w * 0.6),
          alpha: ramp(q, 0.2, 0.45),
        });
        if (b.h > 170)
          cutin(
            g,
            k,
            col,
            b.w > W * 0.8 ? 0 : b.x,
            b.y + Math.max(46, b.h * 0.17),
            b.w > W * 0.8 ? W : b.w,
            Math.min(b.h * 0.26, 140),
            ramp(q, 0.05, 1.2),
          );
        return;
      }
      const p = back(clamp(q / 0.5)),
        h = Math.min(b.h * 1.06, b.w * 2.1),
        ax = cx + (1 - p) * b.w * 0.8 + Math.sin(T * 0.5) * 4,
        ay = b.y + b.h - 4;
      glow(g, cx, ay - h * 0.5, h * 0.55, col, 0.65);
      ring(g, cx, ay - 6, Math.min(b.w, h) * 0.3, col, { tilt: 0.28, fill: col + '44', w: 3 });
      if (q > 0.15) art(g, k, ax + 16 + q * 2, ay, h * 1.04, { t: T, sil: col, alpha: 0.28, shadow: 0 });
      art(g, k, ax, ay, h * (1 + q * 0.006), { t: T, rim: col });
      motes(g, W, H, T, col, 40, -55, 3);
      text(g, name, b.x + 12, ay - 12, Math.min(b.w * 0.085, 34), {
        align: 'left',
        italic: true,
        max: b.w * 0.8,
        alpha: ramp(q, 0.2, 0.45),
      });
      if (b.h > 170)
        cutin(
          g,
          k,
          col,
          b.w > W * 0.8 ? 0 : b.x,
          b.y + Math.max(46, b.h * 0.17),
          b.w > W * 0.8 ? W : b.w,
          Math.min(b.h * 0.26, 140),
          ramp(q, 0.05, 1.5),
        );
    },

    roles(x, c, b) {
      const cx = b.x + b.w / 2,
        floor = b.y + b.h - 10;
      if (x < c[1] - 0.1) {
        g.fillStyle = '#0d2a63';
        g.fillRect(0, 0, W, H);
        split('#7c0f17');
        focus(g, W / 2, H / 2, W, H, T, 0.22);
        const p = back(ramp(x, 0.1, 0.9)),
          h = Math.min(b.h, b.w * 1.3);
        art(g, 'commandant', b.x + b.w * 0.25 - (1 - p) * b.w, floor, h, { t: T, rim: TEAM.h });
        art(g, 'spectre', b.x + b.w * 0.76 + (1 - p) * b.w, floor, h, { t: T + 2, rim: TEAM.x, flip: true });
        text(g, 'VS', cx, b.y + b.h * 0.5, Math.min(b.w * 0.2, 90) * (1 + (1 - ramp(x, 0.6, 1)) * 1.4), {
          fill: '#ffd400',
          italic: true,
          alpha: ramp(x, 0.6, 0.8),
        });
        text(g, T3('CHASSEURS', 'HUNTERS', 'ציידים'), b.x + b.w * 0.25, floor, Math.min(b.w * 0.055, 26), { fill: '#ffb3ad' });
        text(g, T3('CACHÉS', 'HIDERS', 'מסתתרים'), b.x + b.w * 0.76, floor, Math.min(b.w * 0.055, 26), { fill: '#b8d8ff' });
        return;
      }
      if (x < c[3] - 0.1) {
        // Les chasseurs : course dans la ville
        const shake = Math.sin(T * 17) * 2;
        g.save();
        g.translate(shake, Math.abs(shake));
        if (!backdrop(g, W + 8, H, 'soir', T, { tint: '#7a0d1c', a: 0.42, zoom: 1.35, ax: (x * 0.16) % 1 }))
          city(g, W + 8, H, 'red', T, { y: floor - 34, scroll: T * 260 });
        g.fillStyle = '#1a0a16';
        g.fillRect(-8, floor - 36, W + 16, H);
        g.fillStyle = '#ffb0a0';
        for (let i = -1; i < 12; i++) g.fillRect(i * 110 - ((T * 520) % 110), floor - 8, 55, 4);
        speedH(g, 0, 0, W, floor, T * 1.6, '#ffd9d0', 0.35);
        const found = x > c[2],
          h = Math.min(b.h * 0.86, b.w * 0.9);
        [
          ['sentinelle', 0.13],
          ['commandant', 0.4],
          ['lievre', 0.66],
        ].forEach(([k, u], i) => {
          const hop = Math.abs(Math.sin(T * 9 + i * 2)) * h * 0.045,
            ax = b.x + b.w * (u as number) * (found ? 0.86 : 1) + Math.sin(T * 0.8 + i) * 8;
          for (let j = 3; j > 0; j--)
            art(g, k, ax - j * h * 0.09, floor - hop, h, { t: T, lean: 0.14, sil: TEAM.h, alpha: 0.13 * (4 - j), shadow: 0, wind: 0 });
          art(g, k, ax, floor - hop, h, { t: T, lean: 0.14, wind: 3, rim: TEAM.h });
          dust(ax - h * 0.18, floor, h * 0.09, (T * 2.6 + i * 0.33) % 1);
        });
        if (found) {
          const s = x - c[2],
            tx = b.x + b.w * 0.87,
            p = out(clamp(s / 0.35));
          art(g, 'eclaireur', tx + (1 - p) * b.w * 0.4, floor, h * 0.8, { t: T, flip: true, rim: '#7ab8ff' });
          text(g, '!', tx, floor - h * 0.86, h * 0.24 * p, { fill: '#ffd400', italic: true });
          if (s < 0.5) focus(g, tx, floor - h * 0.45, W, H, T, 0.5 * (1 - s / 0.5));
        }
        g.restore();
        return;
      }
      if (x < c[6] - 0.1) {
        // Les joueurs cachés : la nuit
        const q = x - c[3],
          exit = x > c[5],
          h = Math.min(b.h * 0.8, b.w * 0.9);
        if (!backdrop(g, W, H, 'nuit', T, { tint: '#0a0b2a', a: 0.22 })) city(g, W, H, 'night', T, { y: floor - 30, scroll: 120 });
        g.fillStyle = '#0a0b1f';
        g.fillRect(0, floor - 32, W, H);
        const hx = lerp(b.x + b.w * 0.02, b.x + b.w * 0.3, ease(ramp(q, 0.1, 1.6))),
          run = exit ? ease(ramp(x, c[5] + 0.5, c[5] + 2.2)) : 0;
        if (exit) {
          // Point de sortie (Extraction)
          const ex = b.x + b.w * 0.8,
            p = out(ramp(x, c[5], c[5] + 0.6));
          glow(g, ex, floor - h * 0.4, h * 0.55 * p, '#2eff9a', 0.9);
          for (let i = 0; i < 4; i++)
            ring(g, ex, floor - h * 0.42, h * (0.26 - i * 0.05) * p, '#b8ffd8', {
              tilt: 1.5,
              w: 4 - i,
              alpha: 0.8 - i * 0.12,
              a0: T * (2 + i),
              a1: T * (2 + i) + 4.6,
            });
          text(g, T3('SORTIE', 'EXIT', 'יציאה'), ex, floor - h * 0.88, h * 0.09, { fill: '#b8ffd8', alpha: p });
        }
        const x2 = lerp(hx, b.x + b.w * 0.8, run),
          hidden = !exit && q > 1.6;
        art(g, 'spectre', x2, floor, h * 0.86 * (1 - run * 0.25), {
          t: T,
          lean: hidden ? 0.22 : run ? 0.16 : 0,
          alpha: (hidden ? 0.72 : 1) * (1 - ramp(run, 0.82, 1)),
          rim: '#5aa8ff',
        });
        if (!exit) {
          // Caisses et buisson devant le joueur, chasseur qui passe avec sa lampe
          const bx = b.x + b.w * 0.34;
          for (const [dx, s] of [
            [-0.11, 0.24],
            [0.1, 0.3],
            [-0.01, 0.2],
          ]) {
            const w = h * s,
              px = bx + dx * h;
            g.fillStyle = '#2b1d3d';
            g.strokeStyle = '#6b4f8f';
            g.lineWidth = 3;
            g.fillRect(px - w / 2, floor - w, w, w);
            g.strokeRect(px - w / 2, floor - w, w, w);
            g.beginPath();
            g.moveTo(px - w / 2, floor - w);
            g.lineTo(px + w / 2, floor);
            g.stroke();
          }
          const walk = ramp(q, 0.8, c[5] - c[3]),
            ex = lerp(b.x + b.w * 1.12, b.x + b.w * 0.66, walk),
            eh = h * 0.94;
          g.save();
          g.globalCompositeOperation = 'lighter';
          const gr = g.createLinearGradient(ex, 0, ex - b.w * 0.5, 0);
          gr.addColorStop(0, '#fff3b055');
          gr.addColorStop(1, '#fff3b000');
          g.fillStyle = gr;
          const a = Math.sin(T * 1.7) * h * 0.14;
          g.beginPath();
          g.moveTo(ex - eh * 0.12, floor - eh * 0.55);
          g.lineTo(ex - b.w * 0.5, floor - h * 0.7 + a);
          g.lineTo(ex - b.w * 0.5, floor + a * 0.3);
          g.fill();
          g.restore();
          art(g, 'commandant', ex, floor - Math.abs(Math.sin(T * 5)) * 4, eh, { t: T, rim: TEAM.h });
          if (q > 1.8) text(g, '🤫', hx + h * 0.16, floor - h * 0.8, h * 0.12, { stroke: null });
        }
        motes(g, W, H, T, '#8fc1ff', 24, -12);
        return;
      }
      // Un rôle à part : la Sentinelle
      const q = x - c[6] + 0.1,
        bg = g.createRadialGradient(cx, b.y + b.h / 2, 10, cx, b.y + b.h / 2, Math.max(W, H) * 0.7);
      bg.addColorStop(0, '#2a8cff');
      bg.addColorStop(0.5, '#14204f');
      bg.addColorStop(1, '#06070f');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      focus(g, cx, b.y + b.h / 2, W, H, T, 0.18, '#8fd0ff');
      const h = Math.min(b.h * 1.02, b.w * 2);
      for (let i = 0; i < 3; i++)
        ring(g, cx, floor - h * 0.5, h * (0.3 + i * 0.09) * out(ramp(q, 0.1 + i * 0.1, 0.7 + i * 0.1)), '#22d8ff', {
          tilt: 0.36,
          w: 2,
          alpha: 0.7,
          a0: T * (1 + i * 0.4),
          a1: T * (1 + i * 0.4) + 5,
        });
      art(g, 'sentinelle', cx, floor, h, { t: T, rim: '#22d8ff' });
      for (let i = 0; i < 3; i++) {
        const a = T * 0.9 + (i * TAU) / 3;
        text(g, '📹', cx + Math.cos(a) * h * 0.34, floor - h * 0.55 + Math.sin(a) * h * 0.12, h * 0.075, {
          stroke: null,
          alpha: ramp(q, 0.4, 0.8),
        });
      }
      motes(g, W, H, T, '#8fe9ff', 30, -40);
    },

    sentry(x, c, b) {
      const P = [
          [470, 860],
          [760, 620],
          [960, 840],
        ],
        z = Math.min(b.w / 760, b.h / (560 * TILT));
      const M = town(g, W, H, b.x + b.w / 2, b.y + b.h / 2 + 24 * z, z, 710, 750);
      const walk = [c[1] - 1.3, c[1] + 1, c[1] + 3.7];
      // Parcours de la Sentinelle
      const keys = [
        [0, 340, 960],
        [walk[0], ...P[0]],
        [walk[1], ...P[1]],
        [walk[2], ...P[2]],
        [walk[2] + 1.6, 870, 980],
      ];
      let su = keys.at(-1)[1],
        sv = keys.at(-1)[2],
        moving = false;
      for (let i = 0; i < keys.length - 1; i++)
        if (x >= keys[i][0] && x < keys[i + 1][0]) {
          const k = ramp(x, keys[i][0], keys[i + 1][0]);
          su = lerp(keys[i][1], keys[i + 1][1], k);
          sv = lerp(keys[i][2], keys[i + 1][2], k);
          moving = true;
        }
      g.strokeStyle = '#2a8cff';
      g.lineWidth = 4;
      g.setLineDash([9, 9]);
      g.lineDashOffset = -T * 20;
      g.beginPath();
      g.moveTo(M.X(340), M.Y(960));
      for (let i = 1; i < 4; i++) if (x >= walk[i - 1]) g.lineTo(M.X(P[i - 1][0]), M.Y(P[i - 1][1]));
      g.lineTo(M.X(su), M.Y(sv));
      g.stroke();
      g.setLineDash([]);
      // Caméra virtuelle
      const second = x > c[4] + 2.6,
        on = x > c[2] + 1 && !(x > c[4] + 1.4 && !second),
        live = on ? (second ? 2 : 0) : -1;
      const seen = !second && on && x > c[3] + 1.8 && x < c[4] + 1.2,
        R = 175 * z;
      if (live >= 0) {
        const s = x - (second ? c[4] + 2.6 : c[2] + 1),
          [u, v] = P[live],
          cx = M.X(u),
          cy = M.Y(v),
          r = R * out(ramp(s, 0, 0.5)),
          h = 110 * z;
        ring(g, cx, cy, r, seen ? '#ff3b30' : '#22d8ff', { fill: seen ? '#ff3b3033' : '#22d8ff22', w: 3 });
        for (let i = 1; i < 3; i++) ring(g, cx, cy, (r * i) / 3, '#aef0ff', { w: 1, alpha: 0.6 });
        g.save();
        g.fillStyle = seen ? '#ff5a4a3a' : '#22d8ff3a';
        g.beginPath();
        g.moveTo(cx, cy - h);
        g.ellipse(cx, cy, r, r * TILT, 0, T * 1.6, T * 1.6 + 1.1);
        g.fill();
        g.restore();
        g.strokeStyle = '#dff6ff';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx, cy - h);
        g.stroke();
        glow(g, cx, cy - h, 40 * z + 10, '#22d8ff', 1);
        text(g, '📹', cx, cy - h + 14 * z, Math.max(20, 46 * z), { stroke: null });
        if (s < 0.6) ring(g, cx, cy, R * (1 + s), '#fff', { alpha: 1 - s / 0.6, w: 6 });
      }
      // Points enregistrés
      P.forEach(([u, v], i) => {
        const s = x - walk[i];
        if (s < 0) return;
        const px = M.X(u),
          py = M.Y(v),
          drop = (1 - back(clamp(s / 0.4))) * 60,
          r = Math.max(11, 22 * z);
        ring(g, px, py, r * 1.1, '#fff', { fill: live == i ? '#22d8ff' : '#2a8cff', w: 2 });
        if (s < 0.6) ring(g, px, py, r * (1 + s * 5), '#8fd0ff', { alpha: 1 - s / 0.6 });
        text(g, String(i + 1), px - r * 1.7, py - drop + r * 0.4, r * 1.25);
      });
      // Intrus : un Fugitif traverse le champ
      if (x > c[3] && x < c[4] + 1.4) {
        const k = ramp(x, c[3] + 0.5, c[3] + 4),
          u = lerp(230, 640, k),
          v = lerp(700, 910, k);
        const alpha = ramp(x, c[3], c[3] + 0.4);
        token(g, 'leurre', M.X(u), M.Y(v), Math.max(15, 34 * z), seen ? '#ff3b30' : TEAM.x, { alpha });
        if (seen) text(g, '!', M.X(u), M.Y(v) - Math.max(15, 34 * z) * 3, 60 * z + 14, { fill: '#ff3b30', italic: true });
      }
      const h = Math.max(70, 190 * z);
      ring(g, M.X(su), M.Y(sv), h * 0.2, '#2a8cff', { fill: '#2a8cff55' });
      art(g, 'sentinelle', M.X(su), M.Y(sv) - (moving ? Math.abs(Math.sin(T * 9)) * h * 0.04 : 0), h, {
        t: T,
        rim: '#22d8ff',
        lean: moving ? 0.07 : 0,
        shadow: 0,
      });
      // Cadre d'interface
      g.strokeStyle = '#22d8ffaa';
      g.lineWidth = 3;
      for (const [px, py, dx, dy] of [
        [b.x + 8, b.y + 8, 1, 1],
        [b.x + b.w - 8, b.y + 8, -1, 1],
        [b.x + 8, b.y + b.h - 8, 1, -1],
        [b.x + b.w - 8, b.y + b.h - 8, -1, -1],
      ]) {
        g.beginPath();
        g.moveTo(px + dx * 26, py);
        g.lineTo(px, py);
        g.lineTo(px, py + dy * 26);
        g.stroke();
      }
      if (seen) {
        g.fillStyle = 'rgba(255,40,30,' + (0.08 + 0.08 * Math.sin(T * 9)) + ')';
        g.fillRect(0, 0, W, H);
      }
    },

    missions(x, c, b) {
      const cx = b.x + b.w / 2,
        floor = b.y + b.h - 8;
      if (x >= c[3] - 0.3 && x < c[4] - 0.1) {
        // Les cinq sortes d'objectifs
        if (!backdrop(g, W, H, 'jour', T, { tint: '#1b1450', a: 0.28 })) {
          sky(g, W, H, 'dawn', T);
          skyline(g, W, 'dawn', floor, 0.9, T * 6, 1);
        }
        halftone(g, 0, 0, W, H, '#fff', 0.1);
        const now = Math.floor(clamp((x - c[3]) / 0.85, 0, 4)),
          s = Math.min(b.w / 5.2, b.h * 0.24);
        const names = [t('g_terminal'), t('g_loot'), t('g_riddle'), t('g_chest'), t('g_scan')];
        for (let i = 0; i < 5; i++) {
          const a = Math.PI * (1.08 - i * 0.29),
            px = cx + Math.cos(a) * b.w * 0.39,
            py = b.y + b.h * 0.6 - Math.sin(a) * b.h * 0.36,
            big = i == now ? 1.45 : 1,
            p = back(ramp(x, c[3] - 0.3 + i * 0.12, c[3] + 0.1 + i * 0.12));
          if (p <= 0) continue;
          if (i == now) {
            glow(g, px, py, s * 1.3, '#ffd400', 0.9);
            ring(g, px, py, s * 0.9, '#ffd400', { tilt: 1, w: 3, dash: [10, 8] });
          }
          prop(i, px, py + Math.sin(T * 2.5 + i) * 4, s * 0.62 * big * p);
          if (i == now) text(g, names[i], cx, b.y + b.h * 0.6, Math.min(b.w * 0.06, 28), { fill: '#ffe680', max: b.w * 0.8 });
        }
        art(g, 'eclaireur', cx, floor, Math.min(b.h * 0.36, b.w * 0.7), { t: T, rim: '#ffd400' });
        return motes(g, W, H, T, '#fff2a8', 30, -35);
      }
      // Carte : la caméra suit le joueur jusqu'à l'objectif
      const z = Math.min(b.w / 520, b.h / (480 * TILT)),
        go = ease(ramp(x, c[1] + 0.4, c[2] - 0.2));
      const su = lerp(420, 860, go),
        sv = lerp(1010, 640, go),
        OU = 930,
        OV_ = 600,
        moving = go > 0 && go < 1;
      const M = town(g, W, H, cx, b.y + b.h * 0.62, z * (1 + ramp(x, c[2], c[2] + 0.8) * 0.18), lerp(su, OU, 0.35), lerp(sv, OV_, 0.35));
      const ox = M.X(OU),
        oy = M.Y(OV_),
        done = (x > c[3] - 0.45 && x < c[4] - 0.1) || x >= c[4] - 0.1;
      ring(g, ox, oy, 52 * z + 8, done ? '#2eff6a' : '#ffd400', { fill: done ? '#2eff6a44' : '#ffd40044', w: 3 });
      for (let i = 0; i < 2; i++) {
        const q = (T * 0.8 + i / 2) % 1;
        ring(g, ox, oy, (52 + q * 80) * z, '#ffd400', { alpha: (1 - q) * 0.8 });
      }
      prop(0, ox, oy - 46 * z - 14 + Math.sin(T * 3) * 4, Math.max(18, 44 * z));
      if (x >= c[4] - 0.1) {
        // Récompense : distance de détection réduite
        const d = lerp(150, 120, ease(ramp(x, c[4] + 0.6, c[4] + 2.8)));
        ring(g, M.X(su), M.Y(sv), d * z * 1.3, '#2eff6a', { fill: '#2eff6a22', dash: [12, 8] });
        ring(g, M.X(su), M.Y(sv), 150 * z * 1.3, '#fff', { alpha: 0.45, dash: [4, 8], w: 2 });
      }
      const h = Math.max(80, 210 * z),
        sx = M.X(su),
        sy = M.Y(sv);
      ring(g, sx, sy, h * 0.2, TEAM.x, { fill: TEAM.x + '55' });
      art(g, 'eclaireur', sx, sy - (moving ? Math.abs(Math.sin(T * 9)) * h * 0.045 : 0), h, {
        t: T,
        rim: '#5aa8ff',
        lean: moving ? 0.09 : 0,
        wind: moving ? 2.5 : 1,
        shadow: 0,
      });
      if (x >= c[1] && go < 1) {
        // Indicateur vers l'objectif
        const a = Math.atan2(oy - sy, ox - sx),
          ax = sx + Math.cos(a) * h * 0.62,
          ay = sy - h * 0.5 + Math.sin(a) * h * 0.62;
        g.save();
        g.translate(ax, ay);
        g.rotate(a);
        g.fillStyle = '#ffd400';
        g.strokeStyle = '#2a1600';
        g.lineWidth = 3;
        g.beginPath();
        const s = h * 0.16 * (1 + Math.sin(T * 7) * 0.12);
        g.moveTo(s, 0);
        g.lineTo(-s * 0.7, -s * 0.75);
        g.lineTo(-s * 0.3, 0);
        g.lineTo(-s * 0.7, s * 0.75);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      }
      if (x > c[2] + 1.2 && x < c[3] - 0.3) {
        // Mini-jeu : hologramme
        const p = out(ramp(x, c[2] + 1.2, c[2] + 1.6));
        g.save();
        g.globalAlpha = p * 0.9;
        g.fillStyle = '#22d8ff22';
        g.beginPath();
        g.moveTo(ox, oy - 40 * z);
        g.lineTo(ox - 90 * z, oy - 210 * z);
        g.lineTo(ox + 90 * z, oy - 210 * z);
        g.fill();
        g.restore();
      }
      const s = x - (c[3] - 0.45);
      if (s > 0 && x < c[4]) {
        firework(g, ox, oy - 80 * z, 130 * z + 30, '#2eff6a', ramp(s, 0, 0.9));
      }
      if (x >= c[4] - 0.1) confetti(g, W, H, x - c[4], 60);
      motes(g, W, H, T, '#ffe9b0', 20, -12);
    },

    coop(x, c, b) {
      const cx = b.x + b.w / 2,
        floor = b.y + b.h - 8,
        K = ['sentinelle', 'eclaireur', 'leurre'],
        N = ['Noa', 'Yoni', 'Maya'];
      const got = K.map((_, i) => x > c[1] + 1 + i * 0.9),
        n = got.filter(Boolean).length,
        hold = ramp(x, c[1] + 3, c[2] + 1.5),
        done = x > c[2] + 1.5;
      const prog = (n / 3) * 0.4 + hold * 0.6;
      const bar = (y, w) => {
        const h = 16;
        g.fillStyle = '#0009';
        g.beginPath();
        g.roundRect(cx - w / 2, y, w, h, 9);
        g.fill();
        const gr = g.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
        gr.addColorStop(0, '#7a4dff');
        gr.addColorStop(1, '#ff6ad5');
        g.fillStyle = gr;
        g.beginPath();
        g.roundRect(cx - w / 2 + 3, y + 3, Math.max(10, (w - 6) * prog), h - 6, 6);
        g.fill();
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.roundRect(cx - w / 2, y, w, h, 9);
        g.stroke();
        glow(g, cx - w / 2 + w * prog, y + 8, 26, '#ff6ad5', 0.9);
      };
      if (x >= c[3] - 0.1) {
        const q = x - c[3] + 0.1;
        const bd = backdrop(g, W, H, 'jour', T, { tint: '#2a1860', a: 0.2 });
        if (!bd) sky(g, W, H, 'dawn', T, { sunX: 0.5, sunY: 0.5 });
        focus(g, cx, b.y + b.h * 0.55, W, H, T, 0.25, '#fff');
        if (!bd) skyline(g, W, 'dawn', floor, 0.9, T * 6, 2);
        const h = Math.min(b.h * 0.82, b.w * 0.95);
        K.forEach((k, i) =>
          art(g, k, b.x + b.w * (0.2 + i * 0.3), floor - 26 - Math.abs(Math.sin(T * 6 + i * 1.4)) * h * 0.06, h * (i == 1 ? 1 : 0.9), {
            t: T + i,
            rim: '#ffd400',
          }),
        );
        bar(floor - 12, b.w * 0.84);
        confetti(g, W, H, q, 90);
        for (let i = 0; i < 3; i++)
          firework(
            g,
            b.x + b.w * (0.2 + i * 0.3),
            b.y + b.h * 0.14,
            b.w * 0.12,
            ['#ff6ad5', '#ffd400', '#2eff9a'][i],
            (q * 0.7 + i * 0.33) % 1,
          );
        return;
      }
      const z = Math.min(b.w / 700, b.h / (600 * TILT)),
        M = town(g, W, H, cx, b.y + b.h / 2 + 20 * z, z, 750, 700);
      const ZX = M.X(750),
        ZY = M.Y(700),
        r = 130 * z;
      ring(g, ZX, ZY, r, done ? '#2eff6a' : '#b36bff', { fill: done ? '#2eff6a33' : '#b36bff33', w: 4 });
      ring(g, ZX, ZY, r * 1.18, '#fff', { w: 7, a0: -Math.PI / 2, a1: -Math.PI / 2 + TAU * clamp(hold), alpha: hold > 0 ? 1 : 0 });
      const from = [
          [430, 560],
          [1080, 620],
          [720, 1040],
        ],
        to = [
          [680, 680],
          [830, 690],
          [750, 760],
        ];
      const pos = K.map((_, i) => {
        const k = ease(ramp(x, c[1] - 1.2 + i * 0.5, c[1] + 1 + i * 0.9));
        return [M.X(lerp(from[i][0], to[i][0], k)), M.Y(lerp(from[i][1], to[i][1], k)), k > 0 && k < 1];
      });
      if (n > 1) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i++) {
          const a = pos[i],
            d = pos[(i + 1) % 3];
          if (!got[i] || !got[(i + 1) % 3]) continue;
          g.strokeStyle = '#b36bff';
          g.lineWidth = 5 + Math.sin(T * 8 + i) * 2;
          g.beginPath();
          g.moveTo(a[0], a[1] - 70 * z);
          g.lineTo(d[0], d[1] - 70 * z);
          g.stroke();
        }
        g.restore();
      }
      const h = Math.max(70, 185 * z);
      [0, 1, 2]
        .sort((a, d) => pos[a][1] - pos[d][1])
        .forEach((i) => {
          const [px, py, run] = pos[i];
          ring(g, px, py, h * 0.2, got[i] ? '#2eff6a' : TEAM.x, { fill: (got[i] ? '#2eff6a' : TEAM.x) + '55' });
          art(g, K[i], px, py - (run ? Math.abs(Math.sin(T * 9 + i)) * h * 0.05 : 0), h, {
            t: T + i,
            rim: got[i] ? '#2eff6a' : '#5aa8ff',
            flip: i == 1,
            shadow: 0,
            lean: run ? 0.08 : 0,
          });
          text(g, N[i] + (got[i] ? ' ✓' : ''), px, py + 18, Math.max(12, 24 * z), { fill: got[i] ? '#b9ffc9' : '#fff' });
        });
      if (x > c[1]) bar(b.y + 10, b.w * 0.7);
      if (done) {
        confetti(g, W, H, x - c[2] - 1.5, 70);
        firework(g, ZX, ZY - 120 * z, 150 * z, '#2eff9a', ramp(x, c[2] + 1.5, c[2] + 2.5));
      }
    },

    shrink(x, c, b) {
      const cx = b.x + b.w / 2,
        z = Math.min(b.w / 880, b.h / (820 * TILT)),
        k = ease(ramp(x, c[1] + 1.8, c[1] + 3)),
        R = lerp(380, 266, k) * z;
      const shake = k > 0 && k < 1 ? Math.sin(T * 40) * 4 : 0;
      const M = town(g, W, H, cx + shake, b.y + b.h / 2 + 16 * z, z, 720, 720),
        px = M.X(720),
        py = M.Y(720);
      // Hors zone : teinte rouge
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.ellipse(px, py, R, R * TILT, 0, 0, TAU, true);
      g.fillStyle = '#7a001055';
      g.fill('evenodd');
      g.restore();
      if (k < 1) ring(g, px, py, 266 * z, '#fff', { dash: [14, 12], w: 2.5, alpha: 0.8 });
      wall(g, px, py, R, '#ff3b30', 80 * z, T);
      const inside = [
        ['sentinelle', -90, -40],
        ['gardien', 70, -90],
        ['lievre', 110, 70],
        ['artificier', -60, 110],
      ];
      inside.forEach(([n, du, dv]: any, i) => token(g, n, M.X(720 + du), M.Y(720 + dv), Math.max(13, 30 * z), i % 2 ? TEAM.x : TEAM.h));
      // Un joueur se retrouve dehors, puis revient
      const back_ = ease(ramp(x, c[2] + 1, c[2] + 3.4)),
        u = lerp(1040, 850, back_),
        v = lerp(690, 700, back_),
        out_ = k > 0.5 && back_ < 0.7;
      const ox = M.X(u),
        oy = M.Y(v),
        h = Math.max(70, 210 * z);
      ring(g, ox, oy, h * 0.2, out_ ? '#ff3b30' : TEAM.x, { fill: (out_ ? '#ff3b30' : TEAM.x) + '66' });
      art(g, 'spectre', ox, oy - (back_ > 0 && back_ < 1 ? Math.abs(Math.sin(T * 11)) * h * 0.05 : 0), h, {
        t: T,
        rim: out_ ? '#ff3b30' : '#5aa8ff',
        flip: true,
        lean: back_ > 0 && back_ < 1 ? -0.1 : 0,
        shadow: 0,
      });
      if (out_) {
        text(g, '!', ox + h * 0.2, oy - h * 1.02, h * 0.3, { fill: '#ffd400', italic: true });
        text(g, '💦', ox - h * 0.24, oy - h * 0.82 + Math.sin(T * 7) * 3, h * 0.16, { stroke: null });
      } else if (back_ >= 0.7) text(g, '✓', ox, oy - h * 1.05, h * 0.24, { fill: '#2eff6a' });
      if (x > c[1] + 1.8 && x < c[1] + 3.8) {
        const s = ramp(x, c[1] + 1.8, c[1] + 3.8);
        focus(g, px, py, W, H, T, 0.3 * (1 - s), '#ff6a5a');
        text(
          g,
          T3('LA ZONE RÉTRÉCIT !', 'THE AREA SHRINKS!', 'האזור מתכווץ!'),
          cx,
          b.y + Math.min(46, b.h * 0.16),
          Math.min(b.w * 0.062, 34) * (1 + (1 - clamp(s * 5)) * 0.6),
          { fill: '#fff', stroke: '#9c0f0a', italic: true, max: b.w * 0.95, alpha: 1 - ramp(s, 0.8, 1) },
        );
      }
      motes(g, W, H, T, '#ff8a70', 24, -28);
    },

    powers(x, c, b) {
      const pw = i_.pw;
      if (!pw) {
        // Introduction : les dix, prêts à agir
        if (!backdrop(g, W, H, 'soir', T, { tint: '#5c0d18', a: 0.45 })) sky(g, W, H, 'red', T);
        focus(g, b.x + b.w / 2, b.y + b.h * 0.6, W, H, T, 0.2, '#ffd9a0');
        roof(b.y + b.h - 4, '#12060f');
        lineup({ x: b.x, y: b.y, w: b.w, h: b.h - 4 }, KEYS, { t: x, from: c[0], rim: true });
        return motes(g, W, H, T, '#ffd28a', 50, -45, 3);
      }
      const { k, role, a, t: s, p, label } = pw,
        col = CH[k].c;
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0b0a1c');
      bg.addColorStop(0.55, '#1a1538');
      bg.addColorStop(1, '#0a0814');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      glow(g, b.x + b.w / 2, b.y + b.h * 0.55, Math.max(b.w, b.h) * 0.75, col, 0.32);
      halftone(g, 0, 0, W, H * 0.4, col, 0.25, 14);
      if (!backdrop(g, W, H, 'nuit', T, { tint: '#0d0a24', a: 0.62 }))
        skyline(g, W, 'night', b.y + b.h * 0.62, Math.max(0.45, b.h / 900), 200, 0);
      g.fillStyle = '#100c24e6';
      g.fillRect(0, b.y + b.h * 0.62, W, H);
      // Grande illustration en fond : le personnage qui agit
      const wide = b.w > b.h * 1.2,
        bh = Math.min(b.h * (wide ? 0.98 : 0.8), b.w * 1.5);
      art(g, k, b.x + (wide ? b.w * 0.11 : b.w * 0.14), b.y + b.h - 4, bh, {
        t: T,
        alpha: wide ? 0.95 : 0.48,
        rim: wide ? col : undefined,
        shadow: 0,
      });
      drawPower(g, a, { box: wide ? { x: b.x + b.w * 0.2, y: b.y, w: b.w * 0.8, h: b.h } : b, p, t: s, k, role, W, H, labels: i_.labels });
      motes(g, W, H, T, col, 24, -40);
      // Activation : gros plan sur le regard et nom du pouvoir
      if (s < 0.95) {
        if (s < 0.18) {
          g.fillStyle = 'rgba(255,255,255,' + 0.7 * (1 - s / 0.18) + ')';
          g.fillRect(0, 0, W, H);
        }
        cutin(
          g,
          k,
          col,
          b.w > W * 0.8 ? 0 : b.x,
          b.y + b.h * 0.34,
          b.w > W * 0.8 ? W : b.w,
          Math.min(b.h * 0.3, 150),
          ramp(s, 0, 0.95),
          label,
        );
      }
    },

    end(x, c, b) {
      const cx = b.x + b.w / 2,
        floor = b.y + b.h - 8;
      if (x < c[2] - 0.1) {
        const fete = backdrop(g, W, H, 'victoire', T, { tint: '#1a1040', a: 0.15 });
        if (!fete) sky(g, W, H, 'dawn', T, { sunX: 0.5, sunY: 0.42 });
        focus(g, cx, H * 0.42, W, H, T, 0.12);
        if (!fete) {
          skyline(g, W, 'dawn', floor - 16, 0.85, 300, 1);
          roof(floor, '#251c45');
        }
        const h = Math.min(b.h * 0.8, b.w * 0.78);
        // Les chasseurs, dépités
        [
          ['commandant', 0.06],
          ['artificier', 0.94],
        ].forEach(([k, u], i) => {
          const ax = b.x + b.w * (u as number);
          art(g, k, ax, floor, h * 0.7, { t: T, breathe: 2.5, flip: i == 1, alpha: 0.95 });
          art(g, k, ax, floor, h * 0.7, { t: T, breathe: 2.5, flip: i == 1, sil: '#1a1a3a', alpha: 0.55, shadow: 0 });
          text(g, '💧', ax + h * 0.1, floor - h * 0.66 + ((T * 30) % 14), h * 0.08, { stroke: null });
        });
        // Les cachés, vainqueurs
        ['gardien', 'leurre', 'spectre', 'lievre', 'eclaireur'].forEach((k, i) => {
          const u = [0.26, 0.38, 0.5, 0.63, 0.76][i],
            jump = Math.abs(Math.sin(T * 5.5 + i * 1.3)) * h * 0.09;
          art(g, k, b.x + b.w * u, floor - jump, h * (i == 2 ? 1 : 0.86), { t: T + i, rim: '#ffd400', wind: 2 });
        });
        const p = back(ramp(x, 0.15, 0.8));
        text(g, T3('VICTOIRE !', 'VICTORY!', 'ניצחון!'), cx, b.y + Math.min(52, b.h * 0.2), Math.min(b.w * 0.13, 62) * p, {
          fill: '#ffd400',
          italic: true,
          max: b.w * 0.95,
        });
        confetti(g, W, H, x, 120);
        for (let i = 0; i < 3; i++)
          firework(
            g,
            b.x + b.w * (0.18 + i * 0.32),
            b.y + b.h * 0.28,
            b.w * 0.12,
            ['#ff6ad5', '#2a8cff', '#2eff9a'][i],
            (x * 0.55 + i * 0.33) % 1,
          );
        return;
      }
      if (!backdrop(g, W, H, 'victoire', T, { tint: '#120a30', a: 0.3 })) {
        sky(g, W, H, 'dusk', T);
        skyline(g, W, 'dusk', floor - 30, 0.9, T * 7, 0);
        skyline(g, W, 'dusk', floor + 30, 1, T * 14, 1);
        roof(floor);
      }
      for (let i = 0; i < 4; i++)
        firework(
          g,
          W * (0.15 + i * 0.24),
          H * (0.14 + (i % 2) * 0.1),
          Math.min(W, H) * 0.1,
          ['#ff6ad5', '#2a8cff', '#ffd400', '#2eff9a'][i],
          ((x - c[2]) * 0.5 + i * 0.27) % 1,
        );
      lineup({ x: b.x, y: b.y, w: b.w, h: b.h - 8 }, KEYS, { rim: true });
      motes(g, W, H, T, '#ffc4d8', 40, -20, 3);
    },
  };

  // Carte d'Israël stylisée et ses villes
  function israel(x, c, b) {
    const SHAPE = [
      [35.1, 33.09],
      [35.6, 33.27],
      [35.65, 32.72],
      [35.55, 32.4],
      [35.55, 31.76],
      [35.4, 31.3],
      [35.45, 31.0],
      [35.2, 30.4],
      [34.97, 29.55],
      [34.88, 29.55],
      [34.27, 31.22],
      [34.5, 31.6],
      [34.75, 32.05],
      [34.96, 32.83],
    ];
    const pick = ease(ramp(x, c[0] + 2.2, c[1] - 0.1)),
      s = Math.min((b.h * 0.94) / 4.0, (b.w * 0.9) / 1.7) * (1 + pick * 3.2);
    const fx = lerp(34.95, 34.78, pick),
      fy = lerp(31.4, 32.08, pick),
      cx = b.x + b.w / 2,
      cy = b.y + b.h / 2;
    const X = (lo) => cx + (lo - fx) * s * 0.86,
      Y = (la) => cy - (la - fy) * s;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b1a44');
    bg.addColorStop(1, '#10306a');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#ffffff14';
    g.lineWidth = 1;
    for (let i = (T * 12) % 40; i < W; i += 40) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, H);
      g.stroke();
    }
    for (let i = 0; i < H; i += 40) {
      g.beginPath();
      g.moveTo(0, i);
      g.lineTo(W, i);
      g.stroke();
    }
    g.beginPath();
    SHAPE.forEach(([lo, la], i) => (i ? g.lineTo(X(lo), Y(la)) : g.moveTo(X(lo), Y(la))));
    g.closePath();
    g.save();
    g.translate(10, 14);
    g.fillStyle = '#0006';
    g.fill();
    g.restore();
    g.fillStyle = '#f2dfae';
    g.fill();
    g.save();
    g.clip();
    const green = g.createLinearGradient(0, Y(33.2), 0, Y(31));
    green.addColorStop(0, '#8fcf78');
    green.addColorStop(1, '#8fcf7800');
    g.fillStyle = green;
    g.fillRect(X(34), Y(33.4), X(36) - X(34), Y(31) - Y(33.4));
    halftone(g, 0, 0, W, H, '#a5763c', 0.28, 11);
    g.restore();
    g.lineJoin = 'round';
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.stroke();
    g.strokeStyle = '#2a1844';
    g.lineWidth = 1.5;
    g.stroke();
    CITIES.slice(0, 6).forEach(([fr, he, lat, lng], i) => {
      const p = back(ramp(x, c[0] + 0.2 + i * 0.18, c[0] + 0.6 + i * 0.18));
      if (p <= 0) return;
      const sel = i == 0 && x > c[0] + 1.6,
        px = X(lng),
        py = Y(lat),
        r = (sel ? 9 : 6) * p;
      if (sel) {
        for (let j = 0; j < 3; j++) {
          const q = (T * 0.9 + j / 3) % 1;
          ring(g, px, py, 12 + q * 46, '#ff3b30', { alpha: 1 - q, tilt: 1 });
        }
        glow(g, px, py, 40, '#ff3b30', 0.8);
      }
      g.fillStyle = sel ? '#ff3b30' : '#2a1844';
      g.strokeStyle = '#fff';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(px, py, r, 0, TAU);
      g.fill();
      g.stroke();
      const left = (lng as number) < 34.9 || px > W - 96;
      text(g, state.LG == 2 ? he : fr, px + (left ? -r - 6 : r + 6), py + 5, sel ? 19 : 13, { align: left ? 'right' : 'left' });
    });
    motes(g, W, H, T, '#9fd0ff', 24, -16);
  }

  // Objets de mission dessinés : terminal, objet, énigme, coffre, point de contrôle
  function prop(n, x, y, s) {
    if (s <= 0) return;
    g.save();
    g.translate(x, y);
    g.lineWidth = Math.max(2, s * 0.09);
    g.strokeStyle = '#1a0f2e';
    g.lineJoin = 'round';
    const box = (bx, by, w, h, fill, r = 4) => {
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(bx * s, by * s, w * s, h * s, r);
      g.fill();
      g.stroke();
    };
    if (n == 0) {
      box(-0.75, -0.7, 1.5, 1.0, '#3b4a7a');
      box(-0.62, -0.58, 1.24, 0.76, '#0d2b33');
      g.fillStyle = '#2eff9a';
      for (let i = 0; i < 4; i++) g.fillRect(-0.52 * s, (-0.48 + i * 0.17) * s, s * (0.3 + rnd(i + Math.floor(T * 5)) * 0.7), s * 0.07);
      box(-0.15, 0.3, 0.3, 0.25, '#2a3560');
      box(-0.55, 0.5, 1.1, 0.2, '#2a3560');
    } else if (n == 1) {
      g.fillStyle = '#ffd24a';
      g.beginPath();
      g.moveTo(0, -s * 0.75);
      g.lineTo(s * 0.65, -s * 0.15);
      g.lineTo(0, s * 0.7);
      g.lineTo(-s * 0.65, -s * 0.15);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = '#fff6';
      g.beginPath();
      g.moveTo(0, -s * 0.75);
      g.lineTo(-s * 0.65, -s * 0.15);
      g.lineTo(0, -s * 0.12);
      g.fill();
      spark(g, s * 0.5, -s * 0.55, s * 0.22 * (1 + Math.sin(T * 6) * 0.3));
    } else if (n == 2) {
      box(-0.55, -0.75, 1.1, 1.45, '#f6e3b4', 8);
      box(-0.68, -0.86, 1.36, 0.22, '#c99b5a', 8);
      box(-0.68, 0.62, 1.36, 0.22, '#c99b5a', 8);
      text(g, '?', 0, s * 0.3, s * 0.85, { fill: '#8a3ffc', stroke: null });
    } else if (n == 3) {
      box(-0.75, -0.2, 1.5, 0.85, '#8a4f2b', 6);
      g.fillStyle = '#a5632f';
      g.beginPath();
      g.moveTo(-0.75 * s, -0.2 * s);
      g.quadraticCurveTo(0, -0.95 * s, 0.75 * s, -0.2 * s);
      g.closePath();
      g.fill();
      g.stroke();
      box(-0.75, -0.26, 1.5, 0.14, '#ffd24a', 2);
      box(-0.16, -0.14, 0.32, 0.36, '#ffd24a', 5);
      g.fillStyle = '#1a0f2e';
      g.beginPath();
      g.arc(0, 0, s * 0.06, 0, TAU);
      g.fill();
    } else {
      box(-0.6, -0.85, 0.1, 1.6, '#e8ecf5', 2);
      g.fillStyle = '#ff3b30';
      g.beginPath();
      g.moveTo(-0.5 * s, -0.82 * s);
      g.quadraticCurveTo(0.1 * s, (-0.95 + Math.sin(T * 5) * 0.1) * s, 0.75 * s, -0.6 * s);
      g.quadraticCurveTo(0.1 * s, (-0.3 + Math.sin(T * 5) * 0.1) * s, -0.5 * s, -0.32 * s);
      g.closePath();
      g.fill();
      g.stroke();
      ring(g, -0.55 * s, 0.75 * s, s * 0.5, '#1a0f2e', { tilt: 0.3, fill: '#8fa6c8' });
    }
    g.restore();
  }

  return {
    get low() {
      return Q.low;
    },
    show(scene, c, d) {
      id = scene;
      cues = c;
      dur = d;
    },
    resize(w, h) {
      W = w;
      H = h;
      fit();
    },
    quality(l) {
      if (l != Q.low) {
        Q.low = l;
        if (W) fit();
      }
    },
    frame(x, dt, info) {
      if (!W || !SC[id]) return;
      T += dt;
      i_ = info;
      live = dt > 0;
      shown = null;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      SC[id](x, cues, info.box);
      hush(shown);
    },
    dispose() {
      unload();
      canvas.width = canvas.height = 0;
      W = H = 0;
    },
  };
}
