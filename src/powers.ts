// Les deux gros boutons de pouvoirs : jauge, secondes restantes, utilisations, explication par appui long.
import { $, CH, ad, an, icon, mm, now, put, t, until } from './core';
import { rule } from './config';
import { buzz, sound } from './fx';
import { condition, cooldown, pic } from './heroes';
import { myCam } from './sentry';
import { state } from './state';

export const ab = (s: number): string => CH[state.me.hero][state.me.role == 'hunter' ? 'h' : 'x'][s - 1];
export const cdl = (a: string) => cooldown(a) - (now() - Date.parse(String(state.me.skill_at || 0))) / 1000;

const wasReady: Record<string, boolean> = {};

export function pwUI() {
  const b = $('pw');
  if (state.G.mode != 'powers' || !state.me.hero || !state.me.alive) {
    b.style.display = 'none';
    return;
  }
  b.style.display = 'block';
  [1, 2].forEach((s) => {
    const a = ab(s),
      e = $('b' + s),
      cd = cdl(a);
    let st: string,
      p = 100,
      uses: string,
      ready: boolean;
    if (a == 'camera' || a == 'alarm') {
      const wait = until(state.me.cam_ready_at);
      st = myCam() ? t('active') : wait > 0 ? mm(wait) : t('open');
      ready = !myCam() && wait <= 0;
      p = wait > 0 ? 100 * (1 - wait / (state.G.cam_cooldown || 60)) : 100;
      e.disabled = false;
      uses = state.POINTS.length + '/' + (state.G.cam_points || 3);
    } else if (s == 1) {
      ready = cd <= 0;
      st = ready ? t('avail') : mm(cd);
      p = ready ? 100 : 100 * (1 - cd / cooldown(a));
      e.disabled = !ready;
      uses = '';
    } else {
      const max = rule('ult_uses') || 1,
        left = state.me.ult_used ? 0 : Math.max(0, max - (state.me.ult_count || 0));
      ready = left > 0;
      st = left ? t('ult') + (max > 1 ? ' · ' + left + ' ' + t('uses_left') : '') : t('used');
      p = (100 * left) / max;
      e.disabled = !left;
      uses = '';
    }
    put(
      e,
      '<span class="ring">' +
        icon(a) +
        '</span><i>' +
        an(a) +
        '</i><small>' +
        t('p_' + a) +
        '</small><em>' +
        st +
        '</em><b class="uses">' +
        uses +
        '</b>',
    );
    e.style.setProperty('--p', String(Math.max(0, Math.min(100, p))));
    // Le pouvoir vient de se recharger : petit son, vibration et rebond
    if (ready && wasReady[a] === false) {
      sound('ready');
      buzz(60);
      e.classList.remove('ready');
      void e.offsetWidth;
      e.classList.add('ready');
    }
    wasReady[a] = ready;
  });
  put(
    $('who'),
    '<div class="whead"><img class="av wa" src="' +
      pic(state.me.hero) +
      '" alt=""><div><b>' +
      CH[state.me.hero].n +
      '</b><br>' +
      t('d_' + state.me.hero) +
      '</div></div>' +
      [1, 2]
        .map((s) => {
          const a = ab(s);
          return (
            '<div class="rpw" style="--c:' +
            CH[state.me.hero].c +
            '"><span class="ri">' +
            icon(a) +
            '</span><div><b>' +
            an(a) +
            '</b><em>' +
            condition(a, s - 1) +
            '</em><small>' +
            ad(a) +
            '</small></div></div>'
          );
        })
        .join('') +
      '<p class="note">' +
      t('hold_tip') +
      '</p>',
  );
}

// ---------- Mini-animation d'un pouvoir ----------
/** Rejoue en boucle le dessin du pouvoir (le même que dans la présentation) ; renvoie de quoi l'arrêter */
export function powerDemo(canvas: HTMLCanvasElement, a: string, hero: string, role: 'h' | 'x') {
  let raf = 0,
    stopped = false;
  Promise.all([import('./demo/anime-fx'), import('./demo/anime-art')])
    .then(([{ drawPower }, art]) => {
      art.load(); // les portraits des personnages de l'animation
      if (stopped || !canvas.isConnected) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1),
        W = canvas.clientWidth || 300,
        H = canvas.clientHeight || 140;
      canvas.width = W * ratio;
      canvas.height = H * ratio;
      const g = canvas.getContext('2d'),
        start = performance.now();
      const frame = (ms: number) => {
        if (stopped || !canvas.isConnected) return;
        const s = (ms - start) / 1000;
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        g.clearRect(0, 0, W, H);
        try {
          drawPower(g, a, { box: { x: 0, y: 4, w: W, h: H - 8 }, p: (s % 3.2) / 3.2, t: s, k: hero, role, W, H });
        } catch (e) {
          console.warn('animation indisponible', e);
          return;
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    })
    .catch(() => {});
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
  };
}

// ---------- Appui long : bulle d'explication ----------
let stopDemo: (() => void) | null = null;

export function showTip(s: number) {
  if (!state.me?.hero) return;
  const a = ab(s),
    tip = $('powtip');
  stopDemo?.();
  tip.innerHTML =
    '<canvas></canvas><h4>' + an(a) + '</h4><em>' + condition(a, s - 1) + '</em><p>' + ad(a) + '</p>';
  tip.classList.add('on');
  stopDemo = powerDemo(tip.querySelector('canvas'), a, state.me.hero, state.me.role == 'hunter' ? 'h' : 'x');
  buzz(30);
}

export function hideTip() {
  stopDemo?.();
  stopDemo = null;
  $('powtip').classList.remove('on');
}

export function powersInit() {
  for (const s of [1, 2]) {
    const slot = $('b' + s);
    let timer: any,
      held = false,
      start = [0, 0];
    // Un bouton désactivé n'envoie pas d'évènements : on écoute son parent en regardant ce qui est touché
    const over = (ev: PointerEvent) => {
      const r = slot.getBoundingClientRect();
      return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    };
    slot.parentElement.addEventListener('pointerdown', (ev) => {
      if (!over(ev)) return;
      held = false;
      start = [ev.clientX, ev.clientY];
      clearTimeout(timer);
      timer = setTimeout(() => {
        held = true;
        showTip(s);
      }, 450);
    });
    const end = () => {
      clearTimeout(timer);
      if (held) setTimeout(hideTip, 3500);
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    addEventListener('pointermove', (ev) => {
      if (Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) > 14) clearTimeout(timer);
    });
    // Après un appui long, le relâchement ne doit pas déclencher le pouvoir
    slot.addEventListener(
      'click',
      (ev) => {
        if (!held) return;
        held = false;
        ev.stopImmediatePropagation();
        ev.preventDefault();
      },
      true,
    );
    slot.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }
  addEventListener('pointerdown', (ev) => {
    if (!(ev.target as HTMLElement).closest('#powtip,.pwc,.abs')) hideTip();
  });
}
