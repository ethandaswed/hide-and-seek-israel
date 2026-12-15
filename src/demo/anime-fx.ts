// Les 32 pouvoirs du jeu, mis en scène : chaque animation montre l'effet réel (cibles, portée, résultat).
import {
  TAU,
  clamp,
  ramp,
  lerp,
  ease,
  out,
  rnd,
  Q,
  art,
  token,
  glow,
  text,
  spark,
  ring,
  wall,
  focus,
  speedH,
  confetti,
  firework,
} from './anime-art';

export const TEAM = { h: '#ff4438', x: '#3a9bff' };
const FOE = ['commandant', 'leurre', 'lievre', 'artificier'],
  ALLY = ['gardien', 'spectre', 'ingenieur'];
const others = (list, k) => list.filter((c) => c != k);

/* Chaque pouvoir reçoit « e » : e.p (0 → 1), e.t (secondes), e.R (rayon de l'arène), e.at(u,v) (position à l'écran),
   e.you / e.foe(i,u,v) / e.ally(i,u,v) (déclarent les personnages, dessinés du fond vers l'avant),
   e.under(f) / e.over(f) (effets au sol / par-dessus). */
const RANGE = 0.74;
const meters = (e, m, color, r = RANGE) => {
  e.under(() => {
    const [x, y] = e.at(0, 0);
    ring(e.g, x, y, e.R * r, color, { dash: [10, 8], w: 2.5, tilt: 0.46, fill: color + '14' });
  });
  e.over(() => {
    const [x, y] = e.at(0, r);
    text(e.g, m + ' m', x + e.R * 0.3, y + 2, e.R * 0.075, { fill: color });
  });
};
const bang = (e, u, v, p, s = '!', color = '#ffd400') => {
  if (p > 0)
    e.over(() => {
      const [x, y] = e.at(u, v);
      text(e.g, s, x, y - e.R * (0.72 + 0.06 * Math.abs(Math.sin(e.t * 9))), e.R * 0.2 * Math.min(1, p * 4), { fill: color, italic: true });
    });
};
const note = (e, u, v, s, color = '#fff', size = 0.075, dy = 0.74) =>
  e.over(() => {
    const [x, y] = e.at(u, v);
    text(e.g, s, x, y - e.R * dy, e.R * size, { fill: color });
  });
const wave = (e, u, v, r, p, color) => {
  if (p > 0 && p < 1)
    e.under(() => {
      const [x, y] = e.at(u, v);
      for (let i = 0; i < 3; i++) {
        const q = p - i * 0.13;
        if (q > 0) ring(e.g, x, y, e.R * r * out(q), color, { w: 6 - i * 1.5, tilt: 0.46, alpha: 1 - q });
      }
    });
};
const arrow = (e, a, b, p, color) => {
  if (p > 0)
    e.over(() => {
      const g = e.g,
        [x0, y0] = e.at(...a),
        [x1, y1] = e.at(...b),
        h = e.R * 0.28,
        k = out(clamp(p * 2.5)),
        an = Math.atan2(y1 - y0, x1 - x0),
        s = e.R * 0.1;
      const ex = lerp(x0, x1, 0.72 * k),
        ey = lerp(y0 - h, y1 - h, 0.72 * k);
      g.save();
      g.strokeStyle = color;
      g.fillStyle = color;
      g.lineWidth = e.R * 0.028;
      g.lineCap = 'round';
      g.setLineDash([e.R * 0.05, e.R * 0.04]);
      g.lineDashOffset = -e.t * 40;
      g.beginPath();
      g.moveTo(lerp(x0, x1, 0.15), lerp(y0 - h, y1 - h, 0.15));
      g.lineTo(ex, ey);
      g.stroke();
      g.setLineDash([]);
      g.translate(ex, ey);
      g.rotate(an);
      g.beginPath();
      g.moveTo(s, 0);
      g.lineTo(-s * 0.6, -s * 0.75);
      g.lineTo(-s * 0.2, 0);
      g.lineTo(-s * 0.6, s * 0.75);
      g.fill();
      g.restore();
    });
};
const area = (e, u, v, r, p, color = '#ff8a1f') => {
  if (p > 0)
    e.under(() => {
      const [x, y] = e.at(u, v),
        k = out(clamp(p * 3));
      ring(e.g, x, y, e.R * r * (1.5 - 0.5 * k), color, { tilt: 0.46, fill: color + '44', w: 2.5, alpha: k });
      ring(e.g, x, y, e.R * r * (0.4 + ((e.t * 0.9) % 1)), color, { tilt: 0.46, alpha: (1 - ((e.t * 0.9) % 1)) * k, w: 2 });
    });
};
const bolt = (g, x0, y0, x1, y1, t, color, w = 3) => {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineJoin = 'bevel';
  const f = Math.floor(t * 18);
  g.beginPath();
  g.moveTo(x0, y0);
  for (let i = 1; i < 7; i++) {
    const k = i / 7;
    g.lineTo(lerp(x0, x1, k) + (rnd(f + i) - 0.5) * 26, lerp(y0, y1, k) + (rnd(f + i * 3) - 0.5) * 26);
  }
  g.lineTo(x1, y1);
  g.stroke();
  g.strokeStyle = '#fff';
  g.lineWidth = w * 0.35;
  g.stroke();
  g.restore();
};
const glitch = (e, u, v, on) => {
  if (on)
    e.over(() => {
      const g = e.g,
        [x, y] = e.at(u, v),
        h = e.R * 0.5,
        f = Math.floor(e.t * 14);
      for (let i = 0; i < 11; i++) {
        g.fillStyle = ['#00ffcc', '#ff2d6f', '#ffffff'][i % 3];
        g.globalAlpha = 0.7;
        g.fillRect(
          x - e.R * 0.17 + (rnd(f + i) - 0.5) * e.R * 0.2,
          y - h * rnd(f * 3 + i),
          e.R * (0.06 + rnd(i + f) * 0.24),
          2 + rnd(i) * 4,
        );
      }
      g.globalAlpha = 1;
    });
};
// Fausse position sur la carte (faux signal)
const ping = (e, u, v, p, color = '#ff3b30') => {
  if (p <= 0) return;
  area(e, u, v, 0.16, p, color);
  e.over(() => {
    const [x, y] = e.at(u, v);
    token(e.g, 'spectre', x, y - (1 - out(clamp(p * 3))) * e.R * 0.4, e.R * 0.075, color, {
      alpha: 0.55 + 0.4 * Math.sin(e.t * 8),
      grey: true,
    });
    text(e.g, '?', x, y - e.R * 0.3, e.R * 0.09);
  });
};
// Petit piège posé au sol
const trap = (e, u, v, r, color, live = 1) =>
  e.under(() => {
    const g = e.g,
      [x, y] = e.at(u, v);
    ring(g, x, y, e.R * r, color, { tilt: 0.46, w: 3, alpha: live });
    ring(g, x, y, e.R * r * 0.82, '#fff', { tilt: 0.46, w: 1.5, dash: [4, 7], alpha: live * 0.8 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU,
        px = x + Math.cos(a) * e.R * r,
        py = y + Math.sin(a) * e.R * r * 0.46;
      g.globalAlpha = live;
      g.fillStyle = '#1c1430';
      g.fillRect(px - 2.5, py - e.R * 0.07, 5, e.R * 0.07);
      glow(g, px, py - e.R * 0.07, e.R * 0.04, color, live);
      g.globalAlpha = 1;
    }
  });
// Jauge de recharge au-dessus d'un personnage
const gauge = (e, u, v, k, color) =>
  e.over(() => {
    const g = e.g,
      [x, y] = e.at(u, v),
      r = e.R * 0.065,
      cy = y - e.R * 0.8;
    g.save();
    g.lineWidth = r * 0.34;
    g.strokeStyle = '#0009';
    g.beginPath();
    g.arc(x, cy, r, 0, TAU);
    g.stroke();
    g.strokeStyle = color;
    g.beginPath();
    g.arc(x, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(k));
    g.stroke();
    if (k >= 1) spark(g, x, cy, r * 0.8, color);
    g.restore();
  });
const mast = (e, u, v, on) =>
  e.over(() => {
    const g = e.g,
      [x, y] = e.at(u, v),
      h = e.R * 0.42,
      a = e.t * 1.7;
    g.save();
    g.globalAlpha = on;
    if (on > 0) {
      g.fillStyle = '#22d8ff33';
      g.beginPath();
      g.moveTo(x, y - h);
      g.ellipse(x, y, e.R * 0.36, e.R * 0.36 * 0.46, 0, a, a + 1.25);
      g.fill();
    }
    g.strokeStyle = '#cfefff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - h);
    g.stroke();
    g.fillStyle = '#10243f';
    g.strokeStyle = '#22d8ff';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(x - e.R * 0.07, y - h - e.R * 0.06, e.R * 0.14, e.R * 0.08, 5);
    g.fill();
    g.stroke();
    glow(g, x + Math.cos(a) * e.R * 0.05, y - h - e.R * 0.02, e.R * 0.08, '#22d8ff', on);
    g.restore();
  });

const watch = (e, color) => {
  const u = 0.42,
    v = -0.2,
    k = ease(ramp(e.p, 0.15, 0.7)),
    fu = lerp(1.2, 0.5, k),
    fv = lerp(0.45, -0.08, k),
    inside = k > 0.72;
  e.you(-0.45, 0.18);
  e.foe(0, fu, fv, { run: k > 0 && k < 1 });
  e.under(() => {
    const [x, y] = e.at(u, v);
    ring(e.g, x, y, e.R * 0.36, color, { tilt: 0.46, fill: color + (inside ? '55' : '22'), w: 3 });
  });
  mast(e, u, v, ramp(e.p, 0, 0.15));
  note(e, u, v, '50 m', color, 0.07, -0.16);
  if (inside) {
    bang(e, fu, fv, ramp(e.p, 0.55, 0.65), '!', '#ff3b30');
    bang(e, -0.45, 0.18, ramp(e.p, 0.58, 0.68), '🔔');
  }
};
const hackAll = (e, label) => {
  e.you(-0.55, 0.12);
  const spots = [
    [0.35, -0.3],
    [0.75, 0.18],
    [0.3, 0.4],
  ];
  spots.forEach(([u, v], i) => {
    const hit = e.p > 0.3 + i * 0.08;
    e.foe(i, u, v);
    glitch(e, u, v, hit);
    if (hit) note(e, u, v, '🔒', '#00ffcc', 0.11, 0.74);
  });
  wave(e, -0.55, 0.12, 1.6, ramp(e.p, 0.12, 0.6), '#00ffcc');
  e.over(() => {
    const g = e.g,
      a = ramp(e.p, 0.25, 0.4) * (1 - ramp(e.p, 0.85, 1));
    g.save();
    g.globalAlpha = a * 0.8;
    g.fillStyle = '#19ff9c';
    g.font = Math.max(9, e.R * 0.055) + 'px monospace';
    for (let i = 0; i < (Q.low ? 20 : 46); i++) {
      const [x0, y0] = e.at(0.12 + rnd(i) * 0.85, -0.2 + rnd(i + 5) * 0.2);
      g.fillText(rnd(i + Math.floor(e.t * 9)) < 0.5 ? '1' : '0', x0, y0 - e.R * 0.7 + ((e.t * 110 + rnd(i + 9) * e.R) % (e.R * 0.85)));
    }
    g.restore();
  });
  note(e, -0.55, 0.12, label, '#19ff9c', 0.07, 1.1);
};
const trapWire = (e, color) => {
  const k = ease(ramp(e.p, 0.18, 0.75)),
    fu = lerp(1.25, 0.12, k),
    fv = lerp(0.35, 0.02, k),
    hit = k > 0.55;
  e.you(-0.55, 0.15);
  e.foe(0, fu, fv, { run: k > 0 && k < 1 });
  trap(e, 0.4, 0.08, 0.34, color, ramp(e.p, 0, 0.15));
  note(e, 0.4, 0.08, '25 m', color, 0.07, -0.2);
  if (hit) {
    e.over(() => {
      const [x0, y0] = e.at(0.4 - 0.34, 0.08),
        [x1, y1] = e.at(0.4 + 0.34, 0.08);
      bolt(e.g, x0, y0 - e.R * 0.07, x1, y1 - e.R * 0.07, e.t, color);
    });
    bang(e, -0.55, 0.15, ramp(e.p, 0.55, 0.66), '🔔');
    bang(e, fu, fv, ramp(e.p, 0.55, 0.65), '!', '#ff3b30');
  }
};

export const FX = {
  camera: (e) => watch(e, '#22d8ff'),
  alarm: (e) => watch(e, '#ffb400'),
  confine(e) {
    const k = ease(ramp(e.p, 0.2, 0.6)),
      r = lerp(1.18, 0.82, k);
    e.you(0, 0.12);
    e.foe(0, -0.5, -0.3);
    e.foe(1, 0.55, 0.2);
    e.under(() => {
      const [x, y] = e.at(0, 0.05);
      ring(e.g, x, y, e.R * 1.18, '#ffffff', { tilt: 0.46, dash: [6, 10], alpha: 0.5 });
    });
    e.over(() => {
      const [x, y] = e.at(0, 0.05);
      wall(e.g, x, y, e.R * r, '#ff3b30', e.R * 0.3, e.t, ramp(e.p, 0, 0.15));
      if (k > 0 && k < 1) focus(e.g, x, y - e.R * 0.3, e.W, e.H, e.t, 0.18, '#ff5040');
    });
    note(e, 0, -0.42, '− 1 cran · 90 s', '#ff8a80', 0.08, 0.5);
  },
  hijack(e) {
    e.you(-0.55, 0.18);
    [
      [0.2, -0.35],
      [0.7, 0.05],
      [0.35, 0.4],
    ].forEach(([u, v], i) => {
      const hit = e.p > 0.32 + i * 0.1;
      e.foe(i, u, v, hit ? { rim: '#ff3b30' } : {});
      if (hit) {
        area(e, u, v, 0.17, ramp(e.p, 0.32 + i * 0.1, 0.7), '#ff3b30');
        note(e, u, v, '📍', '#fff', 0.1, 0.74);
      }
    });
    e.over(() => {
      const g = e.g;
      for (let i = 0; i < 3; i++) {
        const [x, y] = e.at(-0.75 + i * 0.42, -0.55),
          a = ramp(e.p, i * 0.06, 0.18 + i * 0.06),
          w = e.R * 0.3,
          h = e.R * 0.19;
        g.save();
        g.globalAlpha = a;
        g.fillStyle = '#06131f';
        g.strokeStyle = '#2eff6a';
        g.lineWidth = 2;
        g.fillRect(x - w / 2, y - e.R * 0.55, w, h);
        g.strokeRect(x - w / 2, y - e.R * 0.55, w, h);
        g.fillStyle = '#2eff6a55';
        g.fillRect(x - w / 2, y - e.R * 0.55 + ((e.t * 40 + i * 13) % h), w, 3);
        text(g, '📹', x, y - e.R * 0.43, e.R * 0.085);
        g.restore();
      }
    });
    note(e, 0.3, -0.5, '30 s', '#2eff6a', 0.08, 0.3);
  },
  lock(e) {
    const k = ease(ramp(e.p, 0.12, 0.5));
    e.you(-0.55, 0.2);
    e.foe(0, 0.5, -0.05, { rim: k >= 1 ? '#ff3b30' : '' });
    e.foe(1, 0.9, -0.45);
    arrow(e, [-0.55, 0.2], [0.5, -0.05], ramp(e.p, 0.45, 1), '#ff3b30');
    e.over(() => {
      const g = e.g,
        [x, y] = e.at(lerp(-0.1, 0.5, k), -0.05),
        cy = y - e.R * 0.26,
        r = e.R * lerp(0.55, 0.24, k);
      g.save();
      g.translate(x, cy);
      g.rotate((1 - k) * 4);
      g.strokeStyle = '#ff3b30';
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
      for (let i = 0; i < 4; i++) {
        g.rotate(TAU / 4);
        g.beginPath();
        g.moveTo(r * 0.7, 0);
        g.lineTo(r * 1.35, 0);
        g.stroke();
      }
      g.restore();
    });
    note(e, 0.5, -0.05, '10 s', '#ff8a80', 0.08, 0.8);
  },
  scanall(e) {
    e.you(0, 0.12);
    const spots = [
        [-0.7, -0.22],
        [0.55, -0.35],
        [0.62, 0.32],
      ],
      a = ramp(e.p, 0.08, 0.7) * TAU * 1.1 - Math.PI;
    spots.forEach(([u, v], i) => {
      const an = Math.atan2(v - 0.12, u),
        seen = a >= an;
      e.foe(i, u, v, seen ? { rim: '#ff8a1f' } : {});
      if (seen) area(e, u, v, 0.2, clamp((a - an) * 0.6));
    });
    e.under(() => {
      const g = e.g,
        [x, y] = e.at(0, 0.12);
      g.save();
      g.translate(x, y);
      g.scale(1, 0.46);
      g.fillStyle = '#ff8a1f2e';
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, e.R * 1.2, a - 0.7, a);
      g.fill();
      g.strokeStyle = '#ffb060';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * e.R * 1.2, Math.sin(a) * e.R * 1.2);
      g.stroke();
      g.restore();
    });
  },
  jam(e) {
    e.you(0, 0.12);
    meters(e, 100, '#b388ff');
    [
      [-0.45, -0.2, 1],
      [0.5, 0.1, 1],
      [1.05, -0.4, 0],
    ].forEach(([u, v, hit], i) => {
      e.foe(i, u, v);
      const on = hit && e.p > 0.4;
      glitch(e, u, v, on);
      if (on) note(e, u, v, '📵', '#d7c2ff', 0.11, 0.74);
    });
    wave(e, 0, 0.12, RANGE, ramp(e.p, 0.15, 0.55), '#b388ff');
    note(e, 0, 0.12, '20 s', '#d7c2ff', 0.08, 1.1);
  },
  silence(e) {
    const hide = ramp(e.p, 0.35, 0.6),
      al = 1 - hide * 0.72;
    e.you(0, 0.2, { alpha: al });
    e.ally(0, -0.5, 0.02, { alpha: al });
    e.ally(1, 0.5, -0.05, { alpha: al });
    e.foe(0, 1.05, -0.45);
    e.foe(1, -1.05, -0.4);
    e.over(() => {
      const g = e.g,
        [x, y] = e.at(0, 0.08),
        r = e.R * 0.86,
        a = ramp(e.p, 0.12, 0.4);
      g.save();
      g.globalAlpha = a * 0.9;
      const gr = g.createRadialGradient(x, y - r * 0.4, r * 0.1, x, y - r * 0.25, r);
      gr.addColorStop(0, '#c9d6ff00');
      gr.addColorStop(1, '#8fa6ff66');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.78, 0, Math.PI, 0);
      g.ellipse(x, y, r, r * 0.46, 0, 0, Math.PI);
      g.fill();
      g.restore();
    });
    if (hide >= 1) {
      bang(e, 1.05, -0.45, 1, '?', '#fff');
      bang(e, -1.05, -0.4, 1, '?', '#fff');
    }
    note(e, 0, -0.35, 'Équipe invisible · 60 s', '#cdd8ff', 0.07, 0.55);
  },
  drone(e) {
    e.you(0, 0.14);
    meters(e, 150, '#c08bff');
    const a = e.t * 2.2;
    [
      [-0.5, -0.18],
      [0.42, 0.26],
      [1.08, -0.35],
    ].forEach(([u, v], i) => e.foe(i, u, v));
    const n = +(e.p > 0.45) + +(e.p > 0.62);
    [
      [-0.5, -0.18],
      [0.42, 0.26],
    ].forEach(([u, v], i) => {
      if (n > i) area(e, u, v, 0.13, 1, '#c08bff');
    });
    e.over(() => {
      const g = e.g,
        [x, y] = e.at(Math.cos(a) * 0.6, Math.sin(a) * 0.5),
        h = y - e.R * 0.78,
        s = e.R * 0.09;
      g.save();
      g.fillStyle = '#c08bff33';
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x - s * 2.4, y);
      g.lineTo(x + s * 2.4, y);
      g.fill();
      g.fillStyle = '#1d1535';
      g.strokeStyle = '#d9bcff';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(x, h, s, s * 0.45, 0, 0, TAU);
      g.fill();
      g.stroke();
      for (const d of [-1.5, 1.5]) {
        g.beginPath();
        g.moveTo(x, h);
        g.lineTo(x + d * s, h - s * 0.4);
        g.stroke();
        g.beginPath();
        g.ellipse(x + d * s, h - s * 0.5, s * 0.75 * Math.abs(Math.sin(e.t * 40 + d)), s * 0.12, 0, 0, TAU);
        g.stroke();
      }
      glow(g, x, h + s * 0.2, s, '#c08bff');
      g.restore();
    });
    if (n) note(e, 0, 0.14, String(n), '#fff', 0.24, 1.0);
  },
  track(e) {
    const q = ramp(e.p, 0.15, 1),
      u = 0.25 + Math.sin(q * 3.4) * 0.55,
      v = -0.2 + q * 0.45;
    e.you(-0.65, 0.25);
    e.foe(0, u, v, { run: true });
    for (let i = 1; i < 6; i++) {
      const q2 = Math.max(0, q - i * 0.06),
        u2 = 0.25 + Math.sin(q2 * 3.4) * 0.55;
      e.under(() => {
        const [x, y] = e.at(u2, -0.2 + q2 * 0.45);
        ring(e.g, x, y, e.R * 0.04, null, { fill: '#ff8a1f', tilt: 0.46, alpha: (1 - i / 6) * ramp(e.p, 0.2, 0.3) });
      });
    }
    area(e, u + 0.05, v - 0.03, 0.24, ramp(e.p, 0.15, 0.5));
    arrow(e, [-0.65, 0.25], [u, v], ramp(e.p, 0.3, 1), '#ffb060');
    note(e, u, v, '60 s', '#ffcf8a', 0.08, 0.8);
  },
  spy(e) {
    e.you(-0.55, 0.2);
    e.foe(0, 0.55, -0.1);
    e.foe(1, 1.0, -0.45);
    arrow(e, [-0.55, 0.2], [0.55, -0.1], ramp(e.p, 0.4, 1), '#7ad7ff');
    e.over(() => {
      const g = e.g,
        k = ramp(e.p, 0.08, 0.4),
        [x, y] = e.at(lerp(-0.2, 0.55, ease(k)), -0.1),
        cy = y - e.R * 0.28,
        r = e.R * 0.3;
      g.save();
      g.globalAlpha = k;
      g.fillStyle = '#05040c77';
      g.beginPath();
      g.rect(0, 0, e.W, e.H);
      g.arc(x, cy, r, 0, TAU, true);
      g.fill();
      g.strokeStyle = '#e8d9a8';
      g.lineWidth = r * 0.14;
      g.beginPath();
      g.arc(x, cy, r, 0, TAU);
      g.stroke();
      g.strokeStyle = '#fff8';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x - r, cy);
      g.lineTo(x + r, cy);
      g.moveTo(x, cy - r);
      g.lineTo(x, cy + r);
      g.stroke();
      g.restore();
    });
    note(e, 0.55, -0.1, '10 s', '#bfe9ff', 0.08, 0.72);
  },
  disconnect(e) {
    const hide = ramp(e.p, 0.25, 0.5);
    e.you(0, 0.18, { alpha: 1 - hide * 0.75 });
    e.foe(0, -0.85, -0.3);
    e.foe(1, 0.9, -0.2);
    glitch(e, 0, 0.18, e.p > 0.22 && e.p < 0.52);
    wave(e, -0.85, -0.3, 1.6, ramp(e.p, 0.55, 0.9), '#ff5a4a');
    if (e.p > 0.82) {
      bang(e, -0.85, -0.3, 1, '?', '#fff');
      bang(e, 0.9, -0.2, 1, '?', '#fff');
    }
    note(e, 0, 0.18, 'Invisible aux scans · 90 s', '#bfe9ff', 0.068, 1.1);
  },
  scare(e) {
    const k = ease(ramp(e.p, 0.25, 0.6));
    e.you(lerp(-0.15, -0.8, k), lerp(0.1, 0.3, k), { run: k > 0 && k < 1 });
    e.foe(0, 0.85, -0.15, {});
    if (e.p > 0.2) {
      e.who('leurre', -0.15, 0.1, { sil: '#ff4438', alpha: 0.55 + 0.25 * Math.sin(e.t * 7), ring: '#ff4438', flip: true });
      area(e, -0.15, 0.1, 0.2, ramp(e.p, 0.2, 0.5), '#ff4438');
      note(e, -0.15, 0.1, 'FAUX CHASSEUR · 30 s', '#ff8a80', 0.065, 0.8);
    }
    bang(e, 0.85, -0.15, ramp(e.p, 0.65, 0.75), '!', '#ff3b30');
  },
  hack: (e) => hackAll(e, 'Téléphones adverses piratés · 45 s'),
  echo(e) {
    e.you(-0.8, 0.28);
    const q = ramp(e.p, 0.5, 1);
    e.foe(0, lerp(0.1, 0.42, q), lerp(0.05, -0.2, q), { run: q > 0 && q < 1 });
    e.foe(1, lerp(-0.05, -0.3, q), lerp(0.2, -0.28, q), { run: q > 0 && q < 1 });
    [
      [0.75, -0.35],
      [-0.5, -0.42],
      [0.8, 0.35],
    ].forEach(([u, v], i) => {
      wave(e, -0.8, 0.28, 1.2, ramp(e.p, 0.08 + i * 0.1, 0.4 + i * 0.1), '#ff4fa3');
      ping(e, u, v, ramp(e.p, 0.2 + i * 0.1, 0.5 + i * 0.1));
    });
  },
  sprint(e) {
    const q = ramp(e.p, 0.1, 1),
      u = lerp(0.95, 0.15, ease(q)),
      v = lerp(-0.3, 0.05, q),
      d = Math.round(Math.hypot(u + 0.5, (v - 0.2) * 1.6) * 110);
    e.you(-0.5, 0.2, { run: true });
    e.foe(0, u, v, { run: true });
    e.under(() => {
      const [x0, y0] = e.at(-0.5, 0.2),
        [x1, y1] = e.at(u, v),
        g = e.g;
      g.save();
      g.strokeStyle = '#ffb14d';
      g.lineWidth = 4;
      g.setLineDash([9, 8]);
      g.lineDashOffset = -e.t * 60;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      g.restore();
    });
    e.over(() => {
      const [x, y] = e.at(-0.5, 0.2);
      speedH(e.g, x - e.R * 0.8, y - e.R * 0.6, e.R * 0.65, e.R * 0.55, e.t * 2.4, '#ffd9a0', 0.7);
    });
    e.over(() => {
      const [x, y] = e.at((u - 0.5) / 2, (v + 0.2) / 2);
      text(e.g, d + ' m', x, y - e.R * 0.16, e.R * 0.17, { fill: '#ffd28a', italic: true });
    });
    note(e, -0.5, 0.2, 'En direct · 30 s', '#ffe0b0', 0.068, 1.1);
  },
  battue(e) {
    e.you(0, 0.14);
    meters(e, 200, '#ffb14d', 0.86);
    [
      [-0.55, -0.2, 1],
      [0.5, 0.2, 1],
      [1.2, -0.4, 0],
    ].forEach(([u, v, hit], i) => {
      e.foe(i, u, v);
      if (hit && e.p > 0.45) {
        bang(e, u, v, ramp(e.p, 0.45, 0.55));
        area(e, u, v, 0.17, ramp(e.p, 0.5, 0.8));
      }
    });
    wave(e, 0, 0.14, 0.86, ramp(e.p, 0.12, 0.55), '#ffb14d');
    if (e.p > 0.12 && e.p < 0.4)
      e.over(() => {
        const [x, y] = e.at(0, 0.14);
        focus(e.g, x, y - e.R * 0.3, e.W, e.H, e.t, 0.22, '#ffd9a0');
      });
  },
  decoy(e) {
    const q = ramp(e.p, 0.45, 1);
    e.you(-0.7, 0.25);
    e.foe(0, lerp(0.05, 0.55, q), lerp(0.15, -0.18, q), { run: q > 0 && q < 1 });
    wave(e, -0.7, 0.25, 1.2, ramp(e.p, 0.08, 0.45), '#ffb14d');
    ping(e, 0.75, -0.3, ramp(e.p, 0.25, 0.55));
    note(e, -0.7, 0.25, '👋', '#fff', 0.13, 0.8);
  },
  show(e) {
    e.you(0, 0.2, { rim: '#ffd400' });
    [
      [-0.9, -0.25],
      [0.85, -0.35],
      [0.95, 0.3],
    ].forEach(([u, v], i) => {
      e.foe(i, u, v);
      arrow(e, [u, v], [0, 0.2], ramp(e.p, 0.3 + i * 0.08, 1), '#ffd400');
    });
    e.under(() => {
      const g = e.g,
        [x, y] = e.at(0, 0.2),
        a = ramp(e.p, 0.05, 0.25);
      g.save();
      g.globalAlpha = a;
      for (const d of [-1, 1]) {
        g.fillStyle = '#fff2a022';
        g.beginPath();
        g.moveTo(x + d * e.R * 0.9, y - e.R * 1.35);
        g.lineTo(x - e.R * 0.3, y);
        g.lineTo(x + e.R * 0.3, y);
        g.fill();
      }
      ring(g, x, y, e.R * 0.32, '#ffd400', { tilt: 0.46, fill: '#ffd40044' });
      g.restore();
    });
    e.over(() => {
      if (e.p > 0.2) confetti(e.g, e.W, e.H, e.t * 1.6, 50);
    });
    note(e, 0, 0.2, 'Position visible 15 s · +150 pts', '#ffe680', 0.068, 1.1);
  },
  cordon: (e) => trapWire(e, '#ff5a2a'),
  tripwire: (e) => trapWire(e, '#ffd400'),
  chain(e) {
    const T = [
      [-0.2, -0.3],
      [0.35, 0.02],
      [0.75, 0.38],
    ];
    e.you(-0.75, 0.25);
    T.forEach(([u, v], i) => {
      const on = e.p > 0.25 + i * 0.14;
      trap(e, u, v, 0.22, '#ff5a2a', on ? 1 : 0.35);
      if (on) {
        wave(e, u, v, 0.5, ramp(e.p, 0.25 + i * 0.14, 0.6 + i * 0.14), '#ffb14d');
      }
    });
    e.foe(0, 0.37, 0.05, e.p > 0.55 ? { rim: '#ff3b30' } : {});
    e.foe(1, -0.18, -0.27, e.p > 0.4 ? { rim: '#ff3b30' } : {});
    e.foe(2, 1.1, -0.3);
    e.over(() => {
      for (let i = 0; i < 3; i++)
        if (e.p > 0.25 + i * 0.14 && e.p < 0.8) {
          const a = i ? T[i - 1] : [-0.75, 0.25],
            [x0, y0] = e.at(...a),
            [x1, y1] = e.at(...T[i]);
          bolt(e.g, x0, y0 - e.R * 0.1, x1, y1 - e.R * 0.1, e.t + i, '#ff7a2a', 4);
        }
    });
    if (e.p > 0.6) {
      note(e, 0.37, 0.05, '📍', '#fff', 0.1, 0.76);
      note(e, -0.18, -0.27, '📍', '#fff', 0.1, 0.76);
    }
  },
  purge(e) {
    const clean = e.p > 0.5;
    e.you(0, 0.15);
    e.ally(0, -0.6, -0.1);
    e.ally(1, 0.6, -0.15);
    for (const [u, v] of [
      [-0.6, -0.1],
      [0.6, -0.15],
      [0, 0.15],
    ])
      glitch(e, u, v, !clean);
    wave(e, 0, 0.15, 1.3, ramp(e.p, 0.35, 0.8), '#2eff9a');
    if (clean)
      e.over(() => {
        for (let i = 0; i < 26; i++) {
          const [x, y] = e.at((rnd(i) - 0.5) * 1.8, (rnd(i + 4) - 0.5) * 0.5),
            q = (e.t * 0.7 + rnd(i + 8)) % 1;
          spark(e.g, x, y - q * e.R * 0.7, e.R * 0.03, '#8fffc0', 1 - q);
        }
      });
    note(e, 0, -0.4, clean ? '✓ Équipe nettoyée' : 'Piratage · panne', clean ? '#2eff9a' : '#ff8a80', 0.075, 0.55);
  },
  pierce(e) {
    const k = ramp(e.p, 0.35, 0.55),
      broken = e.p > 0.55;
    e.you(-0.55, 0.18);
    e.foe(0, 0.55, 0, { rim: broken ? '#ff3b30' : '' });
    e.over(() => {
      const g = e.g,
        [x, y] = e.at(0.55, 0),
        cy = y - e.R * 0.25,
        r = e.R * 0.36;
      if (!broken) {
        g.save();
        g.fillStyle = '#6fd0ff33';
        g.strokeStyle = '#bfeaff';
        g.lineWidth = 3;
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.5;
          g.lineTo(x + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      } else {
        const q = ramp(e.p, 0.55, 0.85);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU;
          spark(g, x + Math.cos(a) * r * (1 + q * 1.6), cy + Math.sin(a) * r * (1 + q * 1.6) + q * q * 40, e.R * 0.05, '#bfeaff', 1 - q);
        }
      }
    });
    if (k > 0 && !broken)
      e.over(() => {
        const [x0, y0] = e.at(-0.4, 0.16),
          [x1, y1] = e.at(0.55, 0),
          g = e.g,
          x = lerp(x0, x1, k),
          y = lerp(y0, y1, k) - e.R * 0.25;
        bolt(g, x0, y0 - e.R * 0.25, x, y, e.t, '#ff3b30', 5);
        glow(g, x, y, e.R * 0.2, '#ff5040');
      });
    if (broken) {
      bang(e, 0.55, 0, 1, '✕', '#ff3b30');
      e.over(() => {
        const [x, y] = e.at(0.55, 0);
        focus(e.g, x, y - e.R * 0.25, e.W, e.H, e.t, 0.2 * (1 - ramp(e.p, 0.7, 0.9)), '#fff');
      });
    }
    note(e, -0.55, 0.18, 'Percée · 60 s', '#ff8a80', 0.07, 0.9);
  },
  dome(e) {
    e.you(0, 0.16);
    e.ally(0, -0.32, -0.02);
    e.ally(1, 0.34, 0.05);
    e.ally(2, 1.08, -0.35);
    const q = ramp(e.p, 0.5, 0.8);
    e.foe(0, lerp(1.25, 0.72, ease(ramp(e.p, 0.3, 0.55))), 0.3, { run: e.p > 0.3 && e.p < 0.55 });
    e.over(() => {
      const g = e.g,
        [x, y] = e.at(0, 0.1),
        r = e.R * 0.62 * out(ramp(e.p, 0.08, 0.35));
      if (r <= 0) return;
      g.save();
      const gr = g.createRadialGradient(x, y - r * 0.5, r * 0.2, x, y - r * 0.3, r);
      gr.addColorStop(0, '#2eff9a08');
      gr.addColorStop(1, '#2eff9a5c');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.95, 0, Math.PI, 0);
      g.ellipse(x, y, r, r * 0.46, 0, 0, Math.PI);
      g.fill();
      g.strokeStyle = '#b8ffd8';
      g.lineWidth = 2.5;
      g.stroke();
      g.globalAlpha = 0.45;
      for (let i = -2; i <= 2; i++) {
        g.beginPath();
        g.ellipse(x, y, (Math.abs(i) * r) / 2.6 + 1, r * 0.95, 0, Math.PI, 0);
        g.stroke();
      }
      g.restore();
      if (q > 0 && q < 1) firework(g, x + r * 0.92, y - r * 0.25, e.R * 0.22, '#8fffc0', q);
    });
    meters(e, 30, '#2eff9a', 0.62);
    note(e, 0, -0.45, 'Protégés · 10 s', '#b8ffd8', 0.075, 0.55);
  },
  revive(e) {
    const up = ease(ramp(e.p, 0.4, 0.7));
    e.you(-0.55, 0.2);
    e.who('spectre', 0.35, 0.08, {
      alpha: 0.25 + up * 0.75,
      lean: (1 - up) * 0.9,
      sil: up < 0.35 ? '#8a8aa6' : '',
      ring: up > 0.9 ? '#2eff9a' : '#777',
    });
    e.under(() => {
      const g = e.g,
        [x, y] = e.at(0.35, 0.08),
        a = ramp(e.p, 0.15, 0.35) * (1 - ramp(e.p, 0.85, 1));
      g.save();
      g.globalAlpha = a;
      const gr = g.createLinearGradient(0, y - e.R * 1.3, 0, y);
      gr.addColorStop(0, '#fff0');
      gr.addColorStop(1, '#b8ffd8');
      g.fillStyle = gr;
      g.fillRect(x - e.R * 0.2, y - e.R * 1.3, e.R * 0.4, e.R * 1.3);
      ring(g, x, y, e.R * 0.26, '#fff', { tilt: 0.46, fill: '#2eff9a55' });
      g.restore();
    });
    if (up > 0.1)
      e.over(() => {
        const [x, y] = e.at(0.35, 0.08);
        for (let i = 0; i < 16; i++) {
          const q = (e.t * 0.8 + rnd(i)) % 1;
          spark(e.g, x + (rnd(i + 3) - 0.5) * e.R * 0.45, y - q * e.R * 0.9, e.R * 0.035, '#eafff2', 1 - q);
        }
      });
    note(
      e,
      0.35,
      0.08,
      up > 0.9 ? '✓ De retour · nouveau code' : 'Éliminé il y a moins de 2 min',
      up > 0.9 ? '#2eff9a' : '#cfd0e0',
      0.066,
      0.72,
    );
  },
  emp(e) {
    e.you(0, 0.14);
    meters(e, 80, '#22d8ff');
    const boom = e.p > 0.45;
    [
      [-0.48, -0.2],
      [0.46, 0.2],
      [1.1, -0.3],
    ].forEach(([u, v], i) => {
      const hit = i < 2 && boom;
      if (!hit) trap(e, u, v, 0.16, '#ff4438');
      else
        e.over(() => {
          const [x, y] = e.at(u, v);
          firework(e.g, x, y - e.R * 0.08, e.R * 0.22, '#8fe9ff', ramp(e.p, 0.45, 0.8));
        });
    });
    e.foe(0, 1.05, 0.25);
    wave(e, 0, 0.14, RANGE, ramp(e.p, 0.2, 0.55), '#22d8ff');
    if (e.p > 0.2 && e.p < 0.65)
      e.over(() => {
        const [x, y] = e.at(0, 0.14);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + e.t * 2;
          bolt(e.g, x, y - e.R * 0.25, x + Math.cos(a) * e.R * 0.7, y + Math.sin(a) * e.R * 0.32, e.t + i, '#22d8ff', 2.5);
        }
      });
    note(e, 0, -0.45, boom ? '✓ Pièges détruits' : 'Impulsion…', '#8fe9ff', 0.072, 0.55);
  },
  recharge(e) {
    e.you(0, 0.22);
    const A = [
      [-0.6, -0.08],
      [0.6, -0.14],
    ];
    A.forEach(([u, v], i) => {
      const k = ramp(e.p, 0.35 + i * 0.08, 0.7 + i * 0.08);
      e.ally(i, u, v, k >= 1 ? { rim: '#22d8ff' } : {});
      gauge(e, u, v, 0.15 + k * 0.85, '#22d8ff');
    });
    if (e.p > 0.25 && e.p < 0.8)
      e.over(() => {
        const [x0, y0] = e.at(0, 0.22);
        A.forEach(([u, v], i) => {
          const [x1, y1] = e.at(u, v);
          bolt(e.g, x0, y0 - e.R * 0.3, x1, y1 - e.R * 0.3, e.t + i * 3, '#22d8ff', 3.5);
        });
      });
    note(e, 0, -0.42, 'Compétences de l’équipe rechargées', '#8fe9ff', 0.066, 0.74);
  },
  prints(e) {
    e.you(-0.75, 0.25);
    const T = [
      [
        [0.85, -0.35],
        [0.15, -0.1],
      ],
      [
        [0.8, 0.38],
        [0.05, 0.28],
      ],
    ];
    T.forEach(([now, old], i) => {
      e.foe(i, ...now);
      for (let n = 0; n < 8; n++) {
        const k = n / 8;
        if (e.p > 0.2 + k * 0.3)
          e.under(() => {
            const [x, y] = e.at(lerp(old[0], now[0], k), lerp(old[1], now[1], k) + (n % 2 ? 0.035 : -0.035));
            ring(e.g, x, y, e.R * 0.024, null, { fill: '#e8b06a', tilt: 0.6, alpha: 0.35 + k * 0.5 });
          });
      }
      (area as any)(e, ...old, 0.17, ramp(e.p, 0.45, 0.75), '#e8b06a');
      if (e.p > 0.55) (note as any)(e, ...old, '−1 min', '#ffd9a0', 0.07, 0.2);
    });
    wave(e, -0.75, 0.25, 1.4, ramp(e.p, 0.08, 0.45), '#e8b06a');
  },
  sabotage(e) {
    e.you(-0.65, 0.22);
    [
      [0.1, -0.3],
      [0.65, 0.02],
      [0.25, 0.42],
    ].forEach(([u, v], i) => {
      const hit = e.p > 0.4 + i * 0.08;
      e.foe(i, u, v);
      gauge(e, u, v, hit ? ramp(e.p, 0.4 + i * 0.08, 1.6) * 0.5 : 1, hit ? '#ff4438' : '#ffd400');
      glitch(e, u, v, hit && e.p < 0.62 + i * 0.08);
    });
    wave(e, -0.65, 0.22, 1.5, ramp(e.p, 0.15, 0.65), '#c98a4b');
    e.over(() => {
      const g = e.g,
        [x, y] = e.at(-0.65, 0.22),
        a = ramp(e.p, 0.05, 0.2) * (1 - ramp(e.p, 0.8, 1));
      g.save();
      g.globalAlpha = a;
      g.translate(x + e.R * 0.26, y - e.R * 0.75);
      g.rotate(e.t * 3);
      g.fillStyle = '#e0b070';
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const an = (i / 16) * TAU,
          r = e.R * (i % 2 ? 0.075 : 0.1);
        g.lineTo(Math.cos(an) * r, Math.sin(an) * r);
      }
      g.fill();
      g.restore();
    });
    note(e, 0.4, -0.45, 'Recharges adverses remises à zéro', '#ffb0a0', 0.062, 0.55);
  },
  flare(e) {
    const rise = ramp(e.p, 0.08, 0.4),
      boom = ramp(e.p, 0.4, 0.75);
    e.you(-0.15, 0.25, { rim: '#ffd400' });
    [
      [-0.85, -0.2, 'Noa'],
      [0.55, -0.35, 'Yoni'],
      [0.85, 0.28, 'Maya'],
    ].forEach(([u, v, name], i) => {
      e.ally(i, u, v, boom > 0.2 ? { rim: '#2eff6a' } : { alpha: 0.35 });
      if (boom > 0.2) {
        area(e, u, v, 0.12, ramp(e.p, 0.48, 0.8), '#2eff6a');
        note(e, u, v, name, '#b9ffc9', 0.072, 0.74);
      }
    });
    e.over(() => {
      const g = e.g,
        [x, y] = e.at(-0.15, 0.25),
        top = y - e.R * 1.15;
      if (rise > 0 && rise < 1) {
        const py = lerp(y - e.R * 0.5, top, out(rise));
        g.strokeStyle = '#ffd40088';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x, y - e.R * 0.5);
        g.lineTo(x, py);
        g.stroke();
        glow(g, x, py, e.R * 0.12, '#ffd400');
        spark(g, x, py, e.R * 0.06);
      }
      firework(g, x, top, e.R * 0.55, '#ffd400', boom);
      if (e.p > 0.75) glow(g, x, top, e.R * 0.2, '#ffd400', 0.8 + 0.2 * Math.sin(e.t * 9));
    });
  },
  blackout(e) {
    e.you(-0.62, 0.2, { rim: '#ffd400' });
    const dark = ramp(e.p, 0.3, 0.42);
    [
      [0.15, -0.28],
      [0.7, 0.05],
      [0.3, 0.4],
    ].forEach(([u, v], i) => e.foe(i, u, v, dark > 0.5 ? { alpha: 0.5 } : {}));
    e.over(() => {
      const g = e.g,
        [x] = e.at(-0.22, 0);
      g.save();
      const gr = g.createLinearGradient(x - e.R * 0.2, 0, x + e.R * 0.25, 0);
      gr.addColorStop(0, '#02010a00');
      gr.addColorStop(1, '#02010af0');
      g.globalAlpha = dark * 0.93;
      g.fillStyle = gr;
      g.fillRect(x - e.R * 0.2, 0, e.W, e.H);
      g.restore();
      [
        [0.15, -0.28],
        [0.7, 0.05],
        [0.3, 0.4],
      ].forEach(([u, v], i) => {
        if (dark < 1) return;
        const [px, py] = e.at(u, v),
          s = e.R * 0.07;
        g.fillStyle = '#05030c';
        g.strokeStyle = '#666a88';
        g.lineWidth = 2;
        g.fillRect(px - s / 2, py - e.R * 0.66, s, s * 1.6);
        g.strokeRect(px - s / 2, py - e.R * 0.66, s, s * 1.6);
        text(g, '?', px, py - e.R * 0.66 + s * 1.15, s * 0.9, { fill: '#8890b0' });
        if (Math.sin(e.t * 5 + i) > 0.2) {
          g.fillStyle = '#ffd400';
          g.fillRect(px - s, py - e.R * 0.42, 3, 3);
          g.fillRect(px + s, py - e.R * 0.42, 3, 3);
        }
      });
    });
    note(e, 0.4, -0.42, 'Carte adverse éteinte · 15 s', '#ffe680', 0.068, 0.58);
  },
};

// Dessine un pouvoir dans le cadre donné
export function drawPower(g, id, o) {
  const { box, p, t, k, role, W, H, labels } = o;
  const R = Math.max(40, Math.min(box.w * 0.45, box.h * 0.62)),
    cx = box.x + box.w / 2,
    cy = box.y + Math.min(box.h - R * 0.34, box.h / 2 + R * 0.46);
  const cast = [],
    under = [],
    over = [],
    mine = TEAM[role],
    theirs = TEAM[role == 'h' ? 'x' : 'h'];
  const foes = others(FOE, k),
    allies = others(ALLY, k);
  const who = (c, u, v, opts = {}) => cast.push({ c, u, v, ...opts });
  const e = {
    g,
    p,
    t,
    R,
    W,
    H,
    at: (u, v) => [cx + u * R, cy + v * R],
    under: (f) => under.push(f),
    over: (f) => over.push(f),
    who,
    you: (u, v, opts?) => who(k, u, v, { ring: mine, rim: mine, scale: 1.12, ...opts }),
    foe: (i, u, v, opts) => who(foes[i % foes.length], u, v, { ring: theirs, flip: true, ...opts }),
    ally: (i, u, v, opts) => who(allies[i % allies.length], u, v, { ring: mine, ...opts }),
  };
  // Sol de l'arène
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * 1.3);
  gr.addColorStop(0, '#ffffff24');
  gr.addColorStop(1, '#ffffff00');
  g.save();
  g.translate(cx, cy);
  g.scale(1, 0.46);
  g.translate(-cx, -cy);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(cx, cy, R * 1.3, 0, TAU);
  g.fill();
  g.restore();
  for (const r of [0.35, 0.7, 1.05]) ring(g, cx, cy, R * r, '#ffffff', { tilt: 0.46, w: 1, alpha: 0.2 });
  (FX[id] || (() => e.you(0, 0.15)))(labels ? withLabels(e, labels) : e);
  under.forEach((f) => f());
  cast
    .sort((a, b) => a.v - b.v)
    .forEach((a) => {
      const [x, y] = e.at(a.u, a.v),
        bob = a.run ? Math.abs(Math.sin(t * 11)) * R * 0.035 : 0;
      ring(g, x, y, R * 0.12, a.ring, { tilt: 0.46, fill: a.ring + '55', w: 2.5, alpha: a.alpha ?? 1 });
      art(g, a.c, x, y - bob, R * 0.68 * (a.scale || 1), {
        t: t + a.u * 3,
        alpha: a.alpha ?? 1,
        flip: a.flip,
        sil: a.sil || undefined,
        rim: a.rim || undefined,
        lean: a.lean || (a.run ? (a.flip ? -0.1 : 0.1) : 0),
        shadow: 0,
      });
    });
  over.forEach((f) => f());
}

// Les petites phrases dessinées dans l'arène sont traduites
function withLabels(e, labels) {
  const g = e.g,
    proxy = new Proxy(g, {
      get(o, p) {
        if (p == 'fillText' || p == 'strokeText') return (s, ...a) => o[p](labels[s] || s, ...a);
        const v = o[p];
        return typeof v == 'function' ? v.bind(o) : v;
      },
      set(o, p, v) {
        o[p] = v;
        return true;
      },
    });
  return { ...e, g: proxy };
}
