// La zone de jeu : son rayon dans le temps et son dessin (cercle lumineux, extérieur assombri).
import { now, until } from './core';
import { rule } from './config';
import { state } from './state';

export interface Zone {
  el: number; // secondes écoulées
  ph: number; // nombre de rétrécissements passés
  fixed: boolean;
  r: number; // rayon actuel
  nr: number; // prochain rayon
  next: number; // secondes avant le prochain rétrécissement
  slot: number; // numéro du créneau de mission
  mnext: number; // secondes avant la prochaine mission
}

export function zone(): Zone {
  const G = state.G,
    el = (now() - Date.parse(G.started_at)) / 1000,
    step = G.shrink_sec || 240,
    ph = Math.floor(el / step),
    r = (n: number) => Math.max(30, G.radius * Math.pow(0.7, n));
  // zone fixe : Extraction, ou rétrécissement désactivé
  const fixed = G.extract || rule('f_shrink') === false,
    k = fixed ? 0 : ph,
    mt = rule('m_time') || 240;
  return {
    el,
    ph,
    fixed,
    r: r(k + (until(G.confine_until) > 0 ? 1 : 0)),
    nr: fixed ? G.radius : r(ph + 1),
    next: step - (el % step),
    slot: Math.floor(el / mt),
    mnext: mt - (el % mt),
  };
}

const ring = (lat: number, lng: number, r: number, n = 72): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return [lat + (r * Math.cos(a)) / 111320, lng + (r * Math.sin(a)) / (111320 * Math.cos((lat * Math.PI) / 180))];
  });

let shade: any;

export function createZone() {
  const G = state.G,
    center: [number, number] = [G.lat, G.lng];
  const world: [number, number][] = [
    [G.lat - 1, G.lng - 1],
    [G.lat - 1, G.lng + 1],
    [G.lat + 1, G.lng + 1],
    [G.lat + 1, G.lng - 1],
  ];
  shade = L.polygon([world, ring(G.lat, G.lng, G.radius)], { className: 'zone-out', interactive: false, stroke: false }).addTo(state.gm);
  state.zc = L.circle(center, { radius: G.radius, className: 'zone-ring', fill: false, weight: 4, interactive: false }).addTo(state.gm);
  state.nc = L.circle(center, { radius: G.radius * 0.7, className: 'zone-next', fill: false, weight: 2, dashArray: '6 8', interactive: false }).addTo(state.gm);
  state.drad = G.radius;
}

/** Le cercle glisse vers son nouveau rayon au lieu de sauter */
export function drawZone(z: Zone) {
  if (!state.zc) return;
  if (Math.abs(z.r - state.drad) > 0.3) {
    state.drad += (z.r - state.drad) * 0.12;
    state.zc.setRadius(state.drad);
    const world = shade.getLatLngs()[0];
    shade.setLatLngs([world, ring(state.G.lat, state.G.lng, state.drad)]);
  }
  state.nc.setRadius(z.nr);
  state.nc.setStyle({ opacity: z.fixed ? 0 : 1 });
}
