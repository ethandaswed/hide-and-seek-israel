// Ce qu'on voit, entend et sent : grandes bannières, sons, vibrations, explosion d'icône, compte à rebours.
import { $, esc, icon, t } from './core';
import { state } from './state';

// ---------- Sons et vibrations (désactivables) ----------
export const prefs = { snd: localStorage.snd != '0', vib: localStorage.vib != '0' };
let rawVibrate: ((p: VibratePattern) => boolean) | undefined;

type Note = [freq: number, seconds: number];
export const SOUNDS: Record<string, Note[]> = {
  beat: [[110, 0.07], [88, 0.1]],
  near1: [[440, 0.12]],
  near2: [[660, 0.1], [660, 0.1]],
  near3: [[880, 0.09], [1180, 0.09], [880, 0.09], [1180, 0.09]],
  alert: [[520, 0.22], [390, 0.22], [520, 0.22]],
  point: [[520, 0.1], [780, 0.18]],
  gone: [[500, 0.14], [300, 0.26]],
  win: [[523, 0.11], [659, 0.11], [784, 0.11], [1047, 0.3]],
  lose: [[392, 0.18], [330, 0.18], [262, 0.4]],
  ready: [[784, 0.07], [1175, 0.14]],
  power: [[330, 0.06], [494, 0.06], [740, 0.12]],
  found: [[988, 0.08], [740, 0.08], [494, 0.22]],
  zone: [[300, 0.2], [240, 0.2], [300, 0.2]],
  tick: [[600, 0.06]],
  go: [[900, 0.3]],
};

export function sound(name: string) {
  (sound as any).last = name;
  const ctx = state.actx;
  if (!prefs.snd || !ctx) return;
  let at = ctx.currentTime;
  for (const [freq, len] of SOUNDS[name]) {
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = name == 'near1' ? 'sine' : 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(name == 'near1' ? 0.07 : 0.2, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + len);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + len);
    at += len + 0.04;
  }
}

/** Vibration (absente sur iPhone : le navigateur ne la propose pas) */
export const buzz = (pattern: VibratePattern) => navigator.vibrate?.(pattern);

export function prefUI() {
  for (const k of ['snd', 'vib'] as const)
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-pref="' + k + '"]')) {
      b.classList.toggle('off', !prefs[k]);
      b.setAttribute('aria-pressed', String(prefs[k]));
    }
}

export function togglePref(k: 'snd' | 'vib') {
  prefs[k] = !prefs[k];
  localStorage[k] = prefs[k] ? '1' : '0';
  prefUI();
  if (prefs[k]) k == 'snd' ? sound('point') : buzz(80);
}

// ---------- Grandes bannières : une à la fois, 2 secondes maximum ----------
export type BannerKind = 'info' | 'danger' | 'win' | 'team';
const queue: { msg: string; ic: string; kind: BannerKind; sub?: string }[] = [];
let showing = false;

export function banner(msg: string, ic = 'alert', kind: BannerKind = 'info', sub?: string) {
  if (queue.some((b) => b.msg == msg)) return;
  queue.push({ msg, ic, kind, sub });
  if (queue.length > 3) queue.shift();
  if (!showing) nextBanner();
}

function nextBanner() {
  const b = queue.shift(),
    e = $('banner');
  if (!b) {
    showing = false;
    e.className = '';
    return;
  }
  showing = true;
  e.innerHTML = icon(b.ic) + '<b>' + esc(b.msg) + '</b>' + (b.sub ? '<small>' + esc(b.sub) + '</small>' : '');
  e.className = '';
  void e.offsetWidth; // relance l'animation
  e.className = 'on ' + b.kind;
  clearTimeout(e.t);
  e.t = setTimeout(nextBanner, 2000);
}

export function clearBanners() {
  queue.length = 0;
  clearTimeout($('banner').t);
  showing = false;
  $('banner').className = '';
}

// ---------- Explosion autour d'une icône (pouvoir utilisé, mission réussie…) ----------
export function fx(ic: string, emoji?: string) {
  const f = $('fx');
  f.innerHTML =
    '<div class="fxi">' +
    (emoji ? '<span>' + emoji + '</span>' : icon(ic)) +
    '</div>' +
    Array.from({ length: 14 }, (_, i) => '<i style="--a:' + (i * 360) / 14 + 'deg"></i>').join('');
  f.className = '';
  void f.offsetWidth;
  f.className = 'on';
}

// ---------- 3, 2, 1, GO ! ----------
export function countdown(done: () => void) {
  const e = $('count');
  let n = 3;
  e.style.display = 'flex';
  const step = () => {
    if (n < 0) {
      e.style.display = 'none';
      return done();
    }
    const sub = n ? t('getready') : t(state.me.role == 'hider' ? 'gohide' : 'gohunt');
    e.innerHTML = '<b>' + (n || 'GO !') + '</b><span>' + esc(sub) + '</span>';
    buzz(n ? 60 : 250);
    sound(n ? 'tick' : 'go');
    n--;
    setTimeout(step, n < 0 ? 900 : 800);
  };
  step();
}

export function init_fx() {
  rawVibrate = navigator.vibrate?.bind(navigator);
  if (rawVibrate) navigator.vibrate = ((p: VibratePattern) => prefs.vib && rawVibrate(p)) as typeof navigator.vibrate;
  // Les sons ne peuvent démarrer qu'après un premier appui (règle des navigateurs, iPhone compris)
  addEventListener('pointerdown', () => {
    try {
      state.actx ||= new (window.AudioContext || window.webkitAudioContext)();
      state.actx.resume();
    } catch {
      /* pas de son sur cet appareil */
    }
  });
  prefUI();
}
