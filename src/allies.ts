// Les autres joueurs sur la carte : ses coéquipiers (nom, couleur d'équipe, direction du regard),
// ou les deux équipes pour un spectateur. Le serveur ne renvoie QUE ce que les règles permettent.
import { $, esc, sb, t } from './core';
import { angleDiff } from './compass';
import { state } from './state';

export interface Seen {
  id: string;
  name: string;
  team: string; // hunter, hider, imposteur, civil
  lat: number;
  lng: number;
  hd: number | null;
  age: number;
}

interface Dot {
  marker: any;
  from: [number, number];
  to: [number, number];
  t0: number;
  hd: number | null; // direction affichée (glisse vers la cible)
  hdTo: number | null;
  team: string;
  name: string;
}

const POLL = 3000; // les positions sont demandées toutes les 3 s, les points glissent entre deux
const dots = new Map<string, Dot>();
let layer: any;
let lastPoll = 0;
let polling = false;
let raf = 0;
const talking = new Map<string, number>(); // joueur → fin de l'indicateur « parle »

export const TEAMS: Record<string, string> = { hunter: '#ff4a55', hider: '#38d6ff', imposteur: '#ff4a55', civil: '#38d6ff' };

const icon = (d: { team: string; name: string }) =>
  L.divIcon({
    className: 'ally t-' + d.team,
    html: '<s class="cone"></s><i class="dot"></i><b class="nm">' + esc(d.name) + '</b><em class="mic">🎙</em>',
    iconSize: [0, 0],
  });

/** Vide la carte des autres joueurs (changement de partie, fin de partie) */
export function resetAllies() {
  cancelAnimationFrame(raf);
  raf = 0;
  dots.clear();
  layer?.remove();
  layer = null;
  state.allies = [];
  state.mapK = 'none';
  lastPoll = 0;
}

function ensureLayer() {
  if (!layer || !state.gm.hasLayer(layer)) layer = L.layerGroup().addTo(state.gm);
  return layer;
}

/** Les équipes visibles pour le filtre du spectateur */
export function filterKeys() {
  const imp = !!state.G?.imposter;
  return imp ? ['imposteur', 'civil'] : ['hunter', 'hider'];
}

function visible(p: Seen) {
  return state.mapK != 'spec' || state.specFilter == 'all' || state.specFilter == p.team;
}

/** Applique la réponse du serveur : crée, déplace ou retire les points */
function apply(list: Seen[]) {
  const keep = new Set<string>();
  const now = performance.now();
  for (const p of list.filter(visible)) {
    keep.add(p.id);
    let d = dots.get(p.id);
    if (!d) {
      const m = L.marker([p.lat, p.lng], { icon: icon(p), interactive: false, zIndexOffset: 400 }).addTo(ensureLayer());
      d = { marker: m, from: [p.lat, p.lng], to: [p.lat, p.lng], t0: now, hd: p.hd, hdTo: p.hd, team: p.team, name: p.name };
      dots.set(p.id, d);
    } else {
      const cur = d.marker.getLatLng();
      d.from = [cur.lat, cur.lng];
      d.to = [p.lat, p.lng];
      d.t0 = now;
      d.hdTo = p.hd;
      if (d.hd == null) d.hd = p.hd;
      if (d.team != p.team || d.name != p.name) {
        d.team = p.team;
        d.name = p.name;
        d.marker.setIcon(icon(p));
      }
    }
  }
  for (const [id, d] of dots)
    if (!keep.has(id)) {
      d.marker.remove();
      dots.delete(id);
    }
  if (dots.size && !raf) raf = requestAnimationFrame(frame);
}

/** Une image sur deux : les points glissent vers leur nouvelle position, les cônes tournent doucement */
function frame() {
  raf = 0;
  if (state.cur != 'game' || !dots.size) return;
  const now = performance.now(),
    real = Date.now();
  for (const [id, d] of dots) {
    const k = Math.min(1, (now - d.t0) / POLL);
    d.marker.setLatLng([d.from[0] + (d.to[0] - d.from[0]) * k, d.from[1] + (d.to[1] - d.from[1]) * k]);
    const el = d.marker.getElement() as HTMLElement | null;
    if (!el) continue;
    const cone = el.querySelector<HTMLElement>('.cone');
    if (cone) {
      if (d.hdTo == null) cone.style.opacity = '0';
      else {
        d.hd = d.hd == null ? d.hdTo : (d.hd + angleDiff(d.hd, d.hdTo) * 0.12 + 360) % 360;
        cone.style.opacity = '1';
        cone.style.transform = 'rotate(' + d.hd + 'deg)';
      }
    }
    el.classList.toggle('talk', (talking.get(id) || 0) > real);
  }
  raf = requestAnimationFrame(frame);
}

/** Qui parle en ce moment (le talkie-walkie appelle cette fonction à chaque morceau de voix reçu) */
export function markTalking(id: string, ms = 700) {
  talking.set(id, Date.now() + ms);
}
export const talkingNow = () => [...talking.entries()].filter(([, until]) => until > Date.now()).map(([id]) => id);

/** Appelé 4 fois par seconde : redemande les positions toutes les 3 s */
export async function alliesLoop() {
  if (!state.gm || document.hidden || polling || Date.now() - lastPoll < POLL) return;
  polling = true;
  lastPoll = Date.now();
  try {
    const { data } = await sb.rpc('map_view', { p_game: state.gid });
    if (!data) return;
    state.mapK = data.k;
    state.allies = data.pts || [];
    apply(state.allies);
  } finally {
    polling = false;
  }
}

/** Le spectateur change de filtre : tout de suite, sans attendre la prochaine mesure */
export function setSpecFilter(k: string) {
  state.specFilter = k;
  localStorage.sf = k;
  apply(state.allies);
  specBarUI();
}

/** Les trois boutons du filtre (tous / équipe 1 / équipe 2), visibles seulement pour un spectateur */
export function specBarUI() {
  const bar = $('specbar'),
    on = state.mapK == 'spec' && state.me && (!state.me.alive || state.me.role == 'spectator');
  bar.style.display = on ? 'flex' : 'none';
  if (!on) return;
  const keys = ['all', ...filterKeys()],
    labels: Record<string, string> = {
      all: t('sf_all'),
      hunter: t('hr'),
      hider: t('xr'),
      imposteur: t('ir_imposteur'),
      civil: t('ir_civil'),
    };
  const h = keys
    .map(
      (k) =>
        '<button class="sf' +
        (state.specFilter == k ? ' on' : '') +
        '" style="--c:' +
        (TEAMS[k] || '#fff') +
        '" onclick="setSpecFilter(\'' +
        k +
        '\')">' +
        (k == 'all' ? '' : '<i></i>') +
        esc(labels[k]) +
        '</button>',
    )
    .join('');
  if (bar._h !== h) {
    bar._h = h;
    bar.innerHTML = h;
  }
}
