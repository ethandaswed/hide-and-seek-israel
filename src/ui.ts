// L'écran de jeu : un seul objectif à la fois, les volets (missions, menu, pouvoirs) et le bouton « Tu es arrivé ».
import { $, dist, esc, fmt, icon, put, t } from './core';
import { findMe, setFollow } from './gps';
import { activate, near, selMission } from './missions';
import { xStart } from './extract';
import { hobjText } from './objectives';
import { state } from './state';
import type { LatLng } from './types';
import type { Zone } from './zone';

// ---------- Volets ----------
export function openSheet(id: string) {
  closeSheet();
  if (id == 'misheet') $('misb').classList.remove('new');
  $(id).classList.add('on');
}

/** Ferme le volet ouvert ; renvoie vrai s'il y en avait un */
export function closeSheet() {
  let was = false;
  for (const e of document.querySelectorAll('.drawer.on')) {
    e.classList.remove('on');
    was = true;
  }
  return was;
}

// La hauteur du bas de l'écran sert à placer « Me retrouver » et les messages juste au-dessus
let dockWatched = false;
export function watchDock() {
  const set = () => document.documentElement.style.setProperty('--dockh', $('dock').offsetHeight + 'px');
  set();
  if (!dockWatched && window.ResizeObserver) new ResizeObserver(set).observe($('dock'));
  dockWatched = true;
}

// ---------- Objectif ----------
/** Cap vers un point, en degrés (0 = nord) */
export const bearing = (a: LatLng, b: LatLng) =>
  (Math.atan2((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;

interface Goal {
  text: string;
  icon: string;
  to?: LatLng; // cible : flèche et distance
  cls?: string;
  tap?: () => void;
}

const showZone = () => {
  setFollow(false);
  state.gm.fitBounds(state.zc.getBounds(), { paddingTopLeft: [16, 80], paddingBottomRight: [16, 100] });
};
const missionsSheet = () => openSheet('misheet');
const nearest = (pts: LatLng[]) =>
  state.pos ? [...pts].sort((a, b) => dist(state.pos.lat, state.pos.lng, a.lat, a.lng) - dist(state.pos.lat, state.pos.lng, b.lat, b.lng))[0] : pts[0];

/** Ce que le joueur doit faire maintenant : une seule chose, la plus urgente */
export function goal(z: Zone, out: boolean, inBan: boolean): Goal {
  const { G, me, MS, CO, X } = state;
  if (!me.alive) return { text: t('goal_spec'), icon: 'users' };
  if (inBan) return { text: t('goal_ban'), icon: 'stop', cls: 'warn' };
  if (out) return { text: t('goal_zone'), icon: 'alert', cls: 'warn', to: { lat: z.lat, lng: z.lng }, tap: showZone };
  // La zone va se déplacer : où aller (tout le monde, chasseurs compris, doit y être à temps)
  if (!z.fixed && !G.extract && z.next <= 45 && state.pos && dist(state.pos.lat, state.pos.lng, z.nlat, z.nlng) > z.nr - 10)
    return { text: t('goal_nextzone'), icon: 'alert', cls: 'warn', to: { lat: z.nlat, lng: z.nlng }, tap: showZone };
  // Imposteur : l'imposteur n'a pas d'objectif, il observe et élimine ; les civils font leurs objectifs
  if (G.imposter && state.imp?.irole == 'imposteur')
    return { text: t(state.imp.grace > 0 ? 'goal_imp_wait' : 'goal_imp'), icon: 'skull', tap: () => openSheet('misheet') };
  if (me.role == 'hunter') {
    // Objectif des chasseurs : un poste de contrôle à tenir ensemble
    const o = state.hobj;
    if (o && !o.done)
      return {
        text: hobjText(),
        icon: 'flag',
        tap: () => {
          state.gm.setView([o.lat, o.lng], 17);
        },
      };
    return { text: t('goal_hunt'), icon: 'target', tap: showZone };
  }
  if (z.el < G.head_start_sec && !G.imposter) return { text: t('goal_gohide'), icon: 'eye-off', tap: showZone };
  if (G.extract && X?.points.length) return { text: t('goal_exit'), icon: 'exit', to: nearest(X.points), tap: findMe };
  const cur = MS && MS.phase == z.slot ? selMission() : null,
    solo = cur ? cur.pts[cur.step] : null;
  if (solo && near(solo)) return { text: t('goal_arrived'), icon: 'check', cls: 'go', tap: missionsSheet };
  if (solo) return { text: t('goal_mission').replace('{n}', t('g_' + cur.type)), icon: 'flag', to: solo, tap: missionsSheet };
  if (CO && !CO.done && CO.phase == z.slot)
    return { text: t('goal_coop').replace('{n}', t('gc_' + CO.type)), icon: 'users', to: nearest(CO.pts), tap: missionsSheet };
  if (G.extract) return { text: t('goal_clues'), icon: 'search', tap: missionsSheet };
  return { text: t(G.imposter ? 'goal_civ' : 'goal_hide'), icon: G.imposter ? 'users' : 'eye-off', tap: G.imposter ? () => openSheet('misheet') : showZone };
}

let current: Goal | null = null;
export function goalUI(z: Zone, out: boolean, inBan: boolean) {
  const g = (current = goal(z, out, inBan)),
    e = $('goal'),
    pos = state.pos;
  const key = g.icon + g.text + (g.to ? 1 : 0);
  if (e._k !== key) {
    e._k = key;
    e.innerHTML = icon(g.icon) + '<span>' + esc(g.text) + '</span>' + (g.to ? '<i aria-hidden="true">⬆</i><b></b>' : '');
  }
  e.className = g.cls || '';
  // Le grand bouton « Tu es arrivé » dit déjà quoi faire : pas deux objectifs à l'écran
  const arrived = arriveUI(z);
  e.style.display = arrived ? 'none' : '';
  if (g.to) {
    const d = pos ? dist(pos.lat, pos.lng, g.to.lat, g.to.lng) : null;
    e.querySelector('b').textContent = d == null ? '…' : fmt(d);
    e.querySelector<HTMLElement>('i').style.transform = pos ? 'rotate(' + bearing(pos, g.to) + 'deg)' : '';
  }
}
export const goalTap = () => current?.tap?.();

// ---------- « Tu es arrivé ! Appuie pour activer » ----------
function arriveUI(z: Zone) {
  const b = $('arrive'),
    { MS, X, me } = state,
    mine = me.alive && me.role == 'hider';
  let kind = '',
    title = '',
    sub = '';
  if (mine && X?.here && !X.try && X.phase) {
    kind = 'exit';
    title = t('x_start');
    sub = t('goal_arrived');
  } else if (mine && MS && MS.phase == z.slot && selMission() && near(selMission().pts[selMission().step])) {
    kind = 'mission';
    title = t('goal_arrived');
    sub = t('start_game_btn');
  }
  b.dataset.kind = kind;
  b.style.display = kind ? 'block' : 'none';
  if (kind) put(b, esc(title) + '<small>' + esc(sub) + '</small>');
  return !!kind;
}
export function arriveTap() {
  closeSheet();
  if ($('arrive').dataset.kind == 'exit') xStart();
  else activate();
}
