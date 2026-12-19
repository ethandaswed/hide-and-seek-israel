// La position du joueur : suivie en continu, affichée en douceur, envoyée au serveur sans vider la batterie.
import { $, dist, now, sb, t, toast, until } from './core';
import { angleDiff, heading } from './compass';
import { pic } from './heroes';
import { state } from './state';
import type { LatLng } from './types';

const SEND_MIN = 2500; // jamais plus d'un envoi toutes les 2,5 s
const SEND_STILL = 8000; // immobile : un signe de vie toutes les 8 s (le serveur veut une position récente)

let anim = 0;
let lastFixAt = 0;
let lastAsk = 0;
let lastRestart = 0;
let sent: (LatLng & { at: number; hd: number | null }) | null = null;
const track: { lat: number; lng: number; at: number }[] = []; // les dernières mesures, pour la vitesse

/** Le point du joueur, avec le portrait de son personnage et une couleur selon son équipe */
export function playerIcon() {
  const hero = state.G?.mode == 'powers' && state.me?.hero;
  return L.divIcon({
    className: 'meicon',
    // le cône bleu montre la direction où le joueur regarde (boussole du téléphone)
    html: '<s class="cone"></s><i></i>' + (hero ? '<img src="' + pic(hero) + '" alt="">' : '<b></b>'),
    iconSize: [58, 58],
    iconAnchor: [29, 29],
  });
}

export function startGps() {
  stopGps();
  lastRestart = Date.now();
  if (!navigator.geolocation) return onGpsError({ code: 1 } as GeolocationPositionError);
  state.watch = navigator.geolocation.watchPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}

export function stopGps() {
  if (state.watch != null) navigator.geolocation?.clearWatch(state.watch);
  state.watch = undefined;
}

const askOnce = () =>
  navigator.geolocation?.getCurrentPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 });

function gpsMessage(key: string | null) {
  const b = $('gpserr');
  state.gpsError = key;
  b.textContent = key ? t(key) : '';
  b.style.display = key ? 'block' : 'none';
}

export function onFix(p: GeolocationPosition) {
  const next = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now(), v: p.coords.speed };
  track.push(next);
  while (track.length > 1 && next.at - track[0].at > 4500) track.shift();
  const first = !state.pos;
  state.pos = next;
  lastFixAt = next.at;
  gpsMessage(null);
  moveMarker(next);
  if (state.follow && state.gm) state.gm[first ? 'setView' : 'panTo'](next, first ? Math.max(17, state.gm.getZoom()) : { duration: 0.6 });
  sendPosition();
}

export function onGpsError(e: GeolocationPositionError) {
  if (e.code == 1) return gpsMessage('gpsdenied');
  // Un téléphone immobile n'envoie parfois rien pendant un moment : ce n'est pas une panne.
  // On ne prévient que sans aucune mesure, ou si le signal est déclaré indisponible depuis 30 s.
  if (!lastFixAt ? Date.now() - lastRestart > 8000 : e.code == 2 && Date.now() - lastFixAt > 30000) gpsMessage('gpslost');
}

/** Déplace le point en glissant, au lieu de le faire sauter */
function moveMarker(to: LatLng) {
  if (!state.mk) return;
  const from = state.mk.getLatLng(),
    start = performance.now(),
    far = dist(from.lat, from.lng, to.lat, to.lng) > 250;
  cancelAnimationFrame(anim);
  if (far || document.hidden) return void state.mk.setLatLng(to);
  const step = (ms: number) => {
    const k = Math.min(1, (ms - start) / 900);
    state.mk.setLatLng([from.lat + (to.lat - from.lat) * k, from.lng + (to.lng - from.lng) * k]);
    if (k < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}

/** Vitesse en m/s : celle du GPS du téléphone, sinon calculée sur les ~4 dernières secondes. 0 si le GPS ne répond plus. */
export function speedNow(): number | null {
  const n = state.pos;
  if (!n) return null;
  if (Date.now() - n.at > 4000) return 0;
  if (n.v != null && n.acc <= 50) return n.v;
  const o = track[0];
  if (!o || n.at - o.at < 3000) return null;
  const d = dist(o.lat, o.lng, n.lat, n.lng);
  return d < Math.max(4, n.acc * 0.6) ? 0 : d / ((n.at - o.at) / 1000);
}

/** Pendant une course ou une Battue, le serveur veut une position fraîche même quand le joueur ne bouge pas */
function fastSend() {
  const { me, G } = state;
  return me.role == 'hider' ? until(me.run_until) > 0 || until(G.battue_until) > 0 : until(me.pointe_until) > 0;
}

/** Envoie la position si le joueur la partage : vite quand il marche, rarement quand il ne bouge pas */
export function sendPosition() {
  const { pos, me, sharing, gid, G } = state,
    real = Date.now();
  if (!pos || !sharing || !me?.alive || G?.status != 'running') return;
  const since = sent ? real - sent.at : Infinity,
    moved = sent ? dist(sent.lat, sent.lng, pos.lat, pos.lng) : Infinity,
    hd = heading(),
    // un joueur qui tourne sur place est aussi envoyé : ses coéquipiers voient son regard bouger
    turned = hd != null && (sent?.hd == null || Math.abs(angleDiff(sent.hd, hd)) > 15);
  if (since < SEND_MIN || (moved < 3 && !turned && since < (fastSend() ? SEND_MIN : SEND_STILL))) return;
  sent = { lat: pos.lat, lng: pos.lng, at: real, hd };
  const v = speedNow();
  sb.from('positions')
    .upsert({
      player_id: me.id,
      game_id: gid,
      role: me.role,
      lat: pos.lat,
      lng: pos.lng,
      // une mesure trop ancienne est signalée comme imprécise : elle ne sert à aucune sanction
      acc: real - pos.at < 180000 ? pos.acc : 999,
      age: Math.round((real - pos.at) / 1000),
      spd: v != null && Number.isFinite(v) ? Math.round(v * 100) / 100 : null,
      heading: hd != null ? Math.round(hd) : null,
      updated_at: new Date(now()).toISOString(),
    })
    .then(({ error }: { error: any }) => {
      if (error) {
        sent = null;
        if (!window.pe) toast('GPS : ' + error.message, 6000, 'alert');
        window.pe = 1;
      }
    });
}

/** Appelé 4 fois par seconde pendant la partie : relance le GPS s'il se tait, envoie la position */
export function gpsTick() {
  const real = Date.now();
  if (state.me.alive && real - lastFixAt > 8000 && real - lastAsk > 8000) {
    lastAsk = real;
    askOnce();
  }
  // Toujours rien : on recrée l'écoute (le joueur vient peut-être d'autoriser la localisation)
  if (real - lastFixAt > 20000 && real - lastRestart > (state.gpsError ? 5000 : 20000)) {
    if (!state.gpsError && (!lastFixAt || real - lastFixAt > 90000)) gpsMessage('gpslost');
    startGps();
  }
  sendPosition();
  $('findme').classList.toggle('on', state.follow && !!state.pos);
}

/** Hors zone : mesure fraîche immédiate, pour ne jamais éliminer sur une vieille position */
export function refreshFix() {
  if (Date.now() - lastAsk < 4000) return;
  lastAsk = Date.now();
  askOnce();
}

export function setFollow(on: boolean) {
  state.follow = on;
  $('findme').classList.toggle('on', on && !!state.pos);
}

/** Le seul bouton de recentrage */
export function findMe() {
  setFollow(true);
  if (state.pos) state.gm.setView(state.pos, 17, { animate: true });
  else {
    toast(t(state.gpsError || 'gpswait'), 3000, 'locate');
    startGps();
  }
}

export function resetGps() {
  sent = null;
  lastFixAt = 0;
  lastAsk = 0;
}
