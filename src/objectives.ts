// Objectifs qui changent la partie : l'objectif des chasseurs (poste de contrôle), le fugitif révélé,
// et les annonces affichées à TOUT LE MONDE quand un objectif est réussi.
import { esc, icon, sb, t, toast, until } from './core';
import { banner, buzz, fx, sound } from './fx';
import { state } from './state';

export interface Hobj {
  phase: number;
  lat: number;
  lng: number;
  rew: 'reveal' | 'shrink';
  need: number;
  progress: number;
  done: boolean;
}

// ---------- L'objectif des chasseurs ----------
let hobjAt = 0;
let hobjBusy = false;
let layer: any;

/** Les chasseurs : un poste de contrôle par étape. Le tenir ensemble quelques secondes déclenche la récompense. */
export async function hobjLoop() {
  const { G, me } = state;
  if (G.imposter || me.role != 'hunter' || !me.alive || G.paused_at || G.cfg?.h_obj === false) {
    if (state.hobj) clearHobj();
    return;
  }
  if (hobjBusy || document.hidden || Date.now() - hobjAt < (state.hobj && !state.hobj.done && near() ? 2000 : 4000)) return;
  hobjBusy = true;
  hobjAt = Date.now();
  try {
    const { data } = await sb.rpc('hobj_get', { p_game: state.gid });
    state.hobj = data || null;
    drawHobj();
  } finally {
    hobjBusy = false;
  }
}

const near = () => {
  const o = state.hobj;
  return !!(o && state.pos && Math.hypot((state.pos.lat - o.lat) * 111320, (state.pos.lng - o.lng) * 111320 * Math.cos((o.lat * Math.PI) / 180)) < (state.G.mission_dist || 25) + 15);
};

function clearHobj() {
  state.hobj = null;
  layer?.remove();
  layer = null;
}

function drawHobj() {
  const o: Hobj = state.hobj;
  if (!o || o.done) return clearHobj();
  if (!layer || !state.gm.hasLayer(layer)) layer = L.layerGroup().addTo(state.gm);
  layer.clearLayers();
  const r = state.G.mission_dist || 25;
  L.circle([o.lat, o.lng], { radius: r, color: '#ff4a55', weight: 2, dashArray: '5 6', fillOpacity: 0.18, interactive: false }).addTo(layer);
  L.marker([o.lat, o.lng], {
    interactive: false,
    icon: L.divIcon({ className: 'hobj', html: '<i>' + icon('flag') + '</i>', iconSize: [34, 34], iconAnchor: [17, 17] }),
  }).addTo(layer);
}

/** Texte de l'objectif pour la barre du haut */
export const hobjText = () => {
  const o: Hobj = state.hobj;
  if (!o || o.done) return '';
  return t('ho_' + o.rew) + ' · ' + Math.floor(o.progress) + '/' + o.need + ' s';
};

// ---------- Fugitif révélé aux chasseurs ----------
let revAt = 0;
let revLayer: any;

export async function revealLoop() {
  const { G, me } = state;
  const on = until(G.reveal_until) > 0 && me.role == 'hunter' && me.alive;
  if (!on) {
    if (revLayer) {
      revLayer.remove();
      revLayer = null;
    }
    return;
  }
  if (Date.now() - revAt < 1500) return;
  revAt = Date.now();
  const { data } = await sb.rpc('revealed', { p_game: state.gid });
  if (!revLayer) {
    revLayer = L.layerGroup().addTo(state.gm);
    banner(t('ho_seen'), 'target', 'danger', t('ho_seen_d'));
    buzz([100, 60, 200]);
  }
  revLayer.clearLayers();
  if (!data) return;
  L.circle([data.lat, data.lng], { radius: 45, color: '#ff9d2e', fillColor: '#ff9d2e', fillOpacity: 0.3, interactive: false }).addTo(revLayer);
  L.circleMarker([data.lat, data.lng], { radius: 9, color: '#fff', fillColor: '#ff3b30', fillOpacity: 1, interactive: false })
    .bindTooltip(esc(data.name) + ' · ' + data.left + ' s', { permanent: true, direction: 'top' })
    .addTo(revLayer);
}

// ---------- Annonce visible par tous ----------
const ICON: Record<string, string> = {
  obj_time: 'recharge',
  obj_invis: 'silence',
  obj_free: 'revive',
  obj_shieldr: 'shield',
  obj_hint: 'scanall',
  obj_p100: 'bolt',
  obj_p50: 'bolt',
  obj_recharge: 'recharge',
  obj_coop: 'users',
  hobj_reveal: 'target',
  hobj_shrink: 'shrink',
  contam: 'skull',
};

/** « Marc a réussi un objectif : +30 s au chrono » : bannière au centre, puis message qui disparaît tout seul */
export function announce(e: { msg: string; who?: string; info?: string }) {
  const k = e.msg,
    who = e.who || t('someone'),
    info = e.info || '';
  let title = t('an_' + k).replace('{n}', esc(who)).replace('{i}', esc(info)),
    sub = t('anx_' + k).replace('{n}', esc(who)).replace('{i}', esc(info));
  if (k == 'obj_time') {
    const v = +info;
    sub = t(v >= 0 ? 'anx_obj_time' : 'anx_obj_time_neg').replace('{i}', String(Math.abs(v)));
  }
  const ic = ICON[k] || 'flag',
    kind = k.startsWith('hobj') || k == 'contam' ? 'danger' : 'win';
  banner(title, ic, kind, sub);
  toast(title + (sub ? ' — ' + sub : ''), 4500, ic);
  fx(ic);
  sound(kind == 'danger' ? 'zone' : 'win');
  buzz(k == 'contam' ? [250, 100, 250] : [100, 60, 100]);
}
