import type { Game } from './types';
import { $, CD, CH, ad, an, esc, icon, mm, put, sb, t, toast } from './core';
import { rule } from './config';
import { buzz, fx, sound } from './fx';
import { load } from './game';
import { powerDemo } from './powers';
import { state } from './state';
// Les 10 personnages : dessins, fiches, choix dans le salon, présentation au lancement.


// Chaque personnage a sa silhouette : coiffe, visage et accessoire propres
// Portraits : images/h/<clé>.webp (tête) et <clé>-full.webp (corps entier)
export const pic = (k, full?) => 'images/h/' + k + (full ? '-full' : '') + '.webp?v=1';
export function avatar(k) {
  return '<img class="av" src="' + pic(k) + '" alt="" width="360" height="450">';
}

// Fiche d'un pouvoir : textes et conditions réelles (celles que le serveur applique)
export function condition(a, slot?) {
  const g: Partial<Game> = state.cur == 'codex' ? {} : state.G || {};
  if (a == 'camera' || a == 'alarm')
    return t('sentrycond')
      .replace('{n}', g.cam_points || 3)
      .replace('{d}', mm(g.cam_duration || 300))
      .replace('{c}', mm(g.cam_cooldown || 60));
  const uses = g.cfg?.ult_uses || 1;
  return slot ? (uses > 1 ? t('ntimes').replace('{n}', uses) : t('once')) : t('reload') + ' ' + mm(cooldown(a, g as Game));
}
export const cooldown = (a, g = state.G) => ((CD[a] || 180) * (g?.cfg?.cd_mult || 100)) / 100;
export const power = (a, slot) =>
  '<p><b>' + icon(a) + ' ' + an(a) + '</b><em>' + condition(a, slot) + '</em><small>' + ad(a) + '</small></p>';
export function heroCard(k) {
  const v = CH[k],
    col = (h, l) => '<div class="side ' + h + '"><h4>' + l + '</h4>' + v[h].map(power).join('') + '</div>';
  return (
    '<div class="cc" style="--c:' +
    v.c +
    '">' +
    avatar(k) +
    '<h3>' +
    v.n +
    '</h3><p class="tg">' +
    t('d_' + k) +
    '</p><div class="two">' +
    col('h', t('hr')) +
    col('x', t('xr')) +
    '</div></div>'
  );
}
export function codex() {
  $('cgrid').innerHTML = Object.keys(CH).map(heroCard).join('');
}

// ---------- Choix dans le salon (la réservation est faite et vérifiée par le serveur) ----------
export function pickerUI() {
  const on = state.G.mode == 'powers';
  $('herobox').style.display = on ? 'block' : 'none';
  if (!on) return;
  const hm = rule('hero_mode'),
    allowed = rule('heroes'),
    row = $('heroes'),
    owner = (k) => state.P.find((p) => p.hero == k);
  // Attribution au hasard ou par l'organisateur : rien à choisir ici
  $('hnote').textContent = t(
    hm == 'random' ? 'hm_random' : hm == 'host' ? 'hm_host' : rule('hero_change') ? 'rnd' : 'hm_locked',
  );
  row.style.display = $('hprev').style.display = hm == 'choice' ? '' : 'none';
  if (hm != 'choice') return;
  if (!row.children.length)
    for (const [k, v] of Object.entries(CH)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.k = k;
      b.style.setProperty('--c', v.c);
      b.innerHTML =
        avatar(k) +
        '<b>' +
        v.n +
        '</b><span class="pis">' +
        v.h.map((a) => '<i>' + icon(a) + '</i>').join('') +
        v.x.map((a) => '<i class="x">' + icon(a) + '</i>').join('') +
        '</span><small></small>';
      b.onclick = () => {
        state.preview = k;
        pickerUI();
      };
      row.append(b);
    }
  state.preview = allowed.includes(state.preview) ? state.preview : allowed.includes(state.me.hero) ? state.me.hero : allowed[0];
  for (const b of row.children as HTMLCollectionOf<HTMLButtonElement>) {
    const k = b.dataset.k,
      o = owner(k),
      cls = 'hcard' + (k == state.preview ? ' look' : '') + (o ? (o.id == state.me.id ? ' mine' : ' taken') : '');
    if (b.className != cls) b.className = cls;
    b.hidden = !allowed.includes(k);
    const s = o ? (o.id == state.me.id ? t('yours') : o.name) : t('free');
    if (b.lastChild.textContent != s) b.lastChild.textContent = s;
  }
  const o = owner(state.preview),
    mine = o && o.id == state.me.id,
    locked = !rule('hero_change') && state.me.hero;
  put(
    $('hprev'),
    heroCard(state.preview) +
      '<button class="cta ' +
      (mine ? 'done' : 'red') +
      '" ' +
      ((o && !mine) || locked ? 'disabled' : '') +
      ' onclick="pickHero()">' +
      esc(
        locked ? t(mine ? 'yours' : 'hm_locked') : mine ? t('release') : o ? t('takenby') + ' ' + o.name : t('choose'),
      ) +
      '</button>',
  );
}
export async function pickHero() {
  const k = state.preview,
    mine = state.me.hero == k;
  const { data, error } = await sb.rpc('pick_hero', { p_game: state.gid, p_hero: mine ? null : k });
  if (error) return toast(t(error.message));
  if (data === false) toast(t('justtaken'), 3000, 'alert');
  else if (!mine) {
    fx(null, CH[k].e);
    sound('point');
    buzz(60);
  }
  load();
}

// ---------- Présentation au lancement : trois écrans au maximum ----------
let stopDemo: (() => void) | null = null;

export function reveal() {
  if (state.G.mode != 'powers' || !state.me.hero) return;
  const v = CH[state.me.hero],
    h = state.me.role == 'hunter',
    e = $('reveal'),
    src = pic(state.me.hero, 1),
    step = (n: number, k: string) => '<p class="rstep">' + n + '/3 · ' + t(k) + '</p>';
  e.style.setProperty('--c', v.c);
  e.innerHTML =
    '<div class="rv">' +
    // 1. le personnage
    '<div class="rslide on">' +
    step(1, 'tut_hero') +
    '<div class="rhero"><img class="rbg" src="' +
    src +
    '" alt=""><img class="rfull" src="' +
    src +
    '" alt=""></div><p class="pill' +
    (h ? '' : ' x') +
    '">' +
    t(h ? 'hr' : 'xr') +
    '</p><h2>' +
    v.n +
    '</h2><p class="tg">' +
    t('d_' + state.me.hero) +
    '</p></div>' +
    // 2. le but
    '<div class="rslide">' +
    step(2, 'tut_goal') +
    '<div class="rgoal"><h4>' +
    icon('target') +
    ' ' +
    t('rv_goal') +
    '</h4><p>' +
    t(h ? 'rv_hunter' : state.G.extract ? 'rv_escape' : 'rv_hider') +
    '</p></div>' +
    (h ? '<small class="hint">' + t('hunterwait') + '</small>' : '') +
    '</div>' +
    // 3. les pouvoirs, avec leur petite animation
    '<div class="rslide">' +
    step(3, 'tut_powers') +
    v[h ? 'h' : 'x']
      .map(
        (a, i) =>
          '<div class="rpw' +
          (i ? ' ult' : '') +
          '"><span class="ri">' +
          icon(a) +
          '</span><div><b>' +
          an(a) +
          '</b><em>' +
          (i ? t('rv_ult') + ' · ' : '') +
          condition(a, i) +
          '</em><small>' +
          t('p_' + a) +
          '</small></div></div><canvas class="powdemo" data-a="' +
          a +
          '"></canvas>',
      )
      .join('') +
    '<small class="hint">' +
    t('hold_tip') +
    '</small></div>' +
    '<div class="rgo"><div class="rdots"><i class="on"></i><i></i><i></i></div><button class="ghost skip">' +
    t('tut_skip') +
    '</button><button class="red cta">' +
    t('tut_next') +
    '</button><i></i></div></div>';
  e.style.display = 'block';
  e.scrollTop = 0;
  const slides = e.querySelectorAll<HTMLElement>('.rslide'),
    next = e.querySelector<HTMLButtonElement>('.cta');
  let at = 0;
  const stopDemos = () => {
    stopDemo?.();
    stopDemo = null;
  };
  const close = () => {
    stopDemos();
    e.style.display = 'none';
    clearTimeout(e.t);
  };
  const go = (n: number) => {
    at = n;
    slides.forEach((s, i) => s.classList.toggle('on', i == n));
    e.querySelectorAll('.rdots i').forEach((d, i) => d.classList.toggle('on', i == n));
    next.textContent = t(n == 2 ? 'letsgo' : 'tut_next');
    e.scrollTop = 0;
    stopDemos();
    if (n == 2) {
      const stops = [...slides[2].querySelectorAll<HTMLCanvasElement>('canvas')].map((c) =>
        powerDemo(c, c.dataset.a, state.me.hero, h ? 'h' : 'x'),
      );
      stopDemo = () => stops.forEach((s) => s());
    }
  };
  e.querySelector<HTMLButtonElement>('.skip').onclick = close;
  next.onclick = () => (at < 2 ? go(at + 1) : close());
  e.t = setTimeout(close, 45000);
}
