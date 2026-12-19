import { T } from './i18n';
import { codex } from './heroes';
import { initCreate, publicList, zoneLabels } from './setup';
import { render } from './game';
import { state } from './state';
// Base commune : connexion, utilitaires, langue, navigation, personnages et pouvoirs.
// ====== CONFIG: colle ici l'URL et la clé anon de ton projet Supabase ======
export const SB_URL = 'https://qnkfaageigatrqvyipqc.supabase.co',
  SB_KEY = 'sb_publishable_srT-45y3dJ3jqYDDTRzwhg_NLrQAwUh';
export const sb = supabase.createClient(SB_URL, SB_KEY);
// Par défaut typé comme un champ de formulaire : .value, .disabled, .checked sont disponibles
export const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);


// Heure du serveur (le téléphone peut être en avance ou en retard)
export const now = () => Date.now() + state.clockOff;
export async function syncClock() {
  const a = Date.now();
  const { data } = await sb.rpc('hs_now');
  if (data) state.clockOff = Date.parse(data) - (a + Date.now()) / 2;
}
export const until = (ts) => (ts ? (Date.parse(ts) - now()) / 1000 : 0);

export const t = (k) => (T[k] ? T[k][state.LG] : k);
export const fmt = (m) => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km');
export const mm = (s) => {
  s = Math.max(0, Math.ceil(s));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
export function dist(a, b, c, d) {
  const R = 6371000,
    r = Math.PI / 180,
    x = (c - a) * r,
    y = (d - b) * r * Math.cos(((a + c) * r) / 2);
  return R * Math.hypot(x, y);
}
export const icon = (n, cls = '') => '<svg class="ic ' + cls + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>';
// N'écrit dans la page que si le contenu change
export const put = (e, h) => {
  if (e._h !== h) {
    e._h = h;
    e.innerHTML = h;
  }
};
export const map = (id, opt?) => {
  const m = L.map(id, opt);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(
    m,
  );
  return m;
};

// Les notifications disparaissent toutes seules, vite : 4,5 s au plus
export function toast(m, ms = 3000, ic?) {
  ms = Math.min(ms, 4500);
  const e = $('toast');
  e.innerHTML = (ic ? icon(ic) : '') + '<span></span>';
  e.lastChild.textContent = m;
  e.style.display = 'flex';
  clearTimeout(e.t);
  e.t = setTimeout(() => (e.style.display = 'none'), ms);
}

// ---------- Personnages ----------
export const CH = {
  sentinelle: { n: 'Sentinelle', e: '🎥', c: '#2a8cff', h: ['camera', 'confine'], x: ['alarm', 'hijack'] },
  spectre: { n: 'Spectre', e: '👤', c: '#b0b0c0', h: ['lock', 'scanall'], x: ['jam', 'silence'] },
  eclaireur: { n: 'Éclaireur', e: '🔭', c: '#9b5cff', h: ['drone', 'track'], x: ['spy', 'disconnect'] },
  leurre: { n: 'Leurre', e: '🎭', c: '#ff4fa3', h: ['scare', 'hack'], x: ['echo', 'hack'] },
  lievre: { n: 'Lièvre', e: '🐇', c: '#ff9d2e', h: ['sprint', 'battue'], x: ['decoy', 'show'] },
  artificier: { n: 'Artificier', e: '💣', c: '#ff3b30', h: ['cordon', 'chain'], x: ['tripwire', 'chain'] },
  gardien: { n: 'Gardien', e: '🛡', c: '#2ecc71', h: ['purge', 'pierce'], x: ['dome', 'revive'] },
  ingenieur: { n: 'Ingénieur', e: '🔧', c: '#00d4ff', h: ['emp', 'recharge'], x: ['emp', 'recharge'] },
  pisteur: { n: 'Pisteur', e: '🐾', c: '#c98a4b', h: ['prints', 'sabotage'], x: ['prints', 'sabotage'] },
  commandant: { n: 'Commandant', e: '🎖', c: '#ffd400', h: ['flare', 'blackout'], x: ['flare', 'blackout'] },
};
export const CD = { camera: 180, alarm: 180, lock: 600, sprint: 480, decoy: 480 }; // recharge en secondes (180 par défaut)
export const an = (a) => t('a_' + a).split(' — ')[0],
  ad = (a) => t('a_' + a).split(' — ')[1] || '';
// ---------- Langue et navigation ----------
export function setL(i) {
  state.LG = i;
  localStorage.l = i;
  document.documentElement.lang = ['fr', 'en', 'he'][i];
  document.documentElement.dir = i == 2 ? 'rtl' : 'ltr';
  document.querySelectorAll<HTMLInputElement>('[data-i]').forEach((e) => (e.textContent = t(e.dataset.i)));
  document.querySelectorAll<HTMLInputElement>('[data-aria]').forEach((e) => e.setAttribute('aria-label', t(e.dataset.aria)));
  $('fc').placeholder = t('code_ph');
  $('fc').setAttribute('aria-label', t('found'));
  $('city').placeholder = t('city');
  document.querySelectorAll<HTMLButtonElement>('.lang button').forEach((b) => {
    b.classList.toggle('on', +b.dataset.l == i);
    b.setAttribute('aria-pressed', String(+b.dataset.l == i));
  });
  if (state.cur == 'codex') codex();
  if (state.cur == 'create') zoneLabels();
  window.demoLang?.();
  if (state.G) render(true);
}
export function show(id, np?) {
  const was = state.cur;
  state.cur = id;
  if (!np && history.state?.s != id) history.pushState({ s: id }, '');
  document.querySelectorAll<HTMLInputElement>('section').forEach((s) => s.classList.toggle('on', s.id == id));
  if (was != id) scrollTo(0, 0);
  if (id == 'create') initCreate();
  if (id == 'codex') codex();
  if (id == 'join') publicList();
  document.body.classList.toggle('notabs', !['home', 'codex', 'create', 'join'].includes(id));
  document.querySelectorAll<HTMLInputElement>('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.s == id));
  window.scene3d?.(id);
  if (was == 'demo' && id != 'demo') window.demoStop?.();
}
// Vidéo « une partie complète » : le fichier (≈ 45 Mo) n’est téléchargé qu’au premier clic sur lecture
let gpOpen = false;
export function openGameplay() {
  const v = $('gpvid') as HTMLVideoElement;
  if (!v.getAttribute('src')) v.src = 'video/gameplay.mp4?v=2';
  $('gpv').style.display = 'flex';
  // Une entrée d'historique : le bouton retour du téléphone ferme la vidéo au lieu de quitter la page
  if (!gpOpen) history.pushState({ s: state.cur, gp: 1 }, '');
  gpOpen = true;
}
export function gameplayOpen() {
  return gpOpen;
}
/** Cache la vidéo (sans toucher à l'historique) */
export function hideGameplay() {
  ($('gpvid') as HTMLVideoElement).pause();
  $('gpv').style.display = 'none';
  gpOpen = false;
}
export function closeGameplay() {
  if (gpOpen && history.state?.gp) history.back(); // le popstate se charge de cacher la vidéo
  else hideGameplay();
}
// Présentation « Découvrir le jeu » : chargée seulement à la demande, pour ne pas ralentir le site
export async function openDemo() {
  show('demo');
  try {
    await (await import('./demo/demo')).openDemo();
  } catch (e) {
    console.error(e);
    show('home');
    toast(t('demo_fail'), 4000, 'alert');
  }
}
