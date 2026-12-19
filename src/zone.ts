// La zone de jeu : son rayon dans le temps et son dessin (cercle lumineux, extérieur assombri).
import { now, until } from './core';
import { rule } from './config';
import { state } from './state';

export interface Zone {
  el: number; // secondes écoulées
  ph: number; // nombre de rétrécissements passés
  fixed: boolean;
  r: number; // rayon actuel
  lat: number; // centre actuel
  lng: number;
  nr: number; // prochain rayon
  nlat: number; // centre du prochain cercle
  nlng: number;
  next: number; // secondes avant le prochain rétrécissement
  slot: number; // numéro du créneau de mission
  mnext: number; // secondes avant la prochaine mission
}

export function zone(): Zone {
  const G = state.G,
    // pendant une réunion, la partie est en pause : le temps est figé
    el = ((G.paused_at ? Date.parse(G.paused_at) : now()) - Date.parse(G.started_at)) / 1000,
    step = G.shrink_sec || 240,
    ph = Math.floor(el / step),
    // Le cercle de l'étape n : tiré par le serveur (même plan pour tous). Sans plan (vieille partie) : centre fixe, 70 %.
    c = (n: number) => {
      const p = G.zone_plan?.[Math.min(n, G.zone_plan.length - 1)];
      return p || { lat: G.lat, lng: G.lng, r: Math.max(30, G.radius * Math.pow(0.7, n)) };
    };
  // zone fixe : Extraction, ou rétrécissement désactivé
  const fixed = G.extract || rule('f_shrink') === false,
    k = fixed ? 0 : ph,
    mt = rule('m_time') || 240,
    now_ = c(k + (until(G.confine_until) > 0 ? 1 : 0)),
    next_ = fixed ? c(0) : c(ph + 1);
  return {
    el,
    ph,
    fixed,
    r: now_.r,
    lat: now_.lat,
    lng: now_.lng,
    nr: fixed ? G.radius : next_.r,
    nlat: next_.lat,
    nlng: next_.lng,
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
  state.dlat = G.lat;
  state.dlng = G.lng;
}

/** Le cercle glisse vers son nouveau rayon et son nouveau centre au lieu de sauter */
export function drawZone(z: Zone) {
  if (!state.zc) return;
  const moved = Math.hypot((z.lat - state.dlat) * 111320, (z.lng - state.dlng) * 111320 * Math.cos((z.lat * Math.PI) / 180));
  if (Math.abs(z.r - state.drad) > 0.3 || moved > 0.3) {
    state.drad += (z.r - state.drad) * 0.12;
    state.dlat += (z.lat - state.dlat) * 0.12;
    state.dlng += (z.lng - state.dlng) * 0.12;
    state.zc.setLatLng([state.dlat, state.dlng]);
    state.zc.setRadius(state.drad);
    const world = shade.getLatLngs()[0];
    shade.setLatLngs([world, ring(state.dlat, state.dlng, state.drad)]);
  }
  state.nc.setLatLng([z.nlat, z.nlng]);
  state.nc.setRadius(z.nr);
  state.nc.setStyle({ opacity: z.fixed ? 0 : 1 });
}
