import { $, CH, esc, fmt, icon, map, put, sb, show, t, toast } from './core';
import { enter, load } from './game';
import { COLS, errText, errorsUI, refreshErrors, rule, summary } from './config';
import { pic, pickerUI } from './heroes';
import { state } from './state';
// Avant la partie : choix de la zone, création, rejoindre, salon.

export function ask(cb) {
  if (localStorage.ok) cb();
  else {
    state.pend = cb;
    $('consent').style.display = 'flex';
  }
}

// ---------- Zone sur la carte : centre et bord déplaçables ----------
export function zoneEditor(el, onChange) {
  const m = map(el).setView([31.8, 35.0], 8);
  let c = null,
    r = 800,
    edit = true,
    circle,
    center,
    edge;
  const dot = (cls) => L.divIcon({ className: 'zh ' + cls, iconSize: [34, 34], iconAnchor: [17, 17] });
  const east = () => L.latLng(c.lat, c.lng + r / (111320 * Math.cos((c.lat * Math.PI) / 180)));
  function draw() {
    if (!c) return;
    if (!circle) {
      circle = L.circle(c, { radius: r, color: '#2ee6ff', weight: 3, fillOpacity: 0.14 }).addTo(m);
      center = L.marker(c, { draggable: true, icon: dot('c'), title: t('move') }).addTo(m);
      edge = L.marker(east(), { draggable: true, icon: dot('e'), title: t('resize') }).addTo(m);
      center
        .on('drag', () => {
          c = center.getLatLng();
          circle.setLatLng(c);
          edge.setLatLng(east());
        })
        .on('dragend', () => onChange());
      edge
        .on('drag', () => {
          r = Math.round(Math.min(3000, Math.max(200, m.distance(c, edge.getLatLng()))) / 50) * 50;
          circle.setRadius(r);
          onChange(true);
        })
        .on('dragend', () => {
          edge.setLatLng(east());
          onChange();
        });
    }
    circle.setLatLng(c).setRadius(r);
    center.setLatLng(c);
    edge.setLatLng(east());
    [center, edge].forEach((h) => (edit ? h.addTo(m) : h.remove()));
  }
  m.on('click', (e) => {
    if (!edit) return;
    c = e.latlng;
    draw();
    onChange();
  });
  return {
    m,
    get: () => c && { lat: c.lat, lng: c.lng, radius: r },
    set(lat, lng, radius, fit) {
      c = L.latLng(lat, lng);
      r = radius || r;
      draw();
      if (fit) m.fitBounds(circle.getBounds(), { padding: [20, 20] });
    },
    radius(v) {
      r = v;
      draw();
    },
    editable(v) {
      edit = v;
      draw();
    },
    refresh(fit) {
      setTimeout(() => {
        m.invalidateSize();
        if (fit && circle) m.fitBounds(circle.getBounds(), { padding: [20, 20] });
      }, 80);
    },
  };
}

// ---------- Création ----------
export const CITIES = [
  ['Tel Aviv', 'תל אביב', 32.0809, 34.7806],
  ['Jérusalem', 'ירושלים', 31.7767, 35.2226],
  ['Haïfa', 'חיפה', 32.8053, 34.9896],
  ['Beer-Sheva', 'באר שבע', 31.252, 34.7915],
  ['Netanya', 'נתניה', 32.3286, 34.8567],
  ['Ashdod', 'אשדוד', 31.8014, 34.6435],
  ['Rishon LeZion', 'ראשון לציון', 31.973, 34.7925],
  ['Eilat', 'אילת', 29.5577, 34.9519],
];
export function initCreate() {
  if (!state.createZone) {
    state.createZone = zoneEditor('cmap', (live) => {
      if (!live) state.zoneOk = false;
      $('rad').value = state.createZone.get().radius;
      zoneLabels();
    });
    $('cities').innerHTML = CITIES.map(
      (c, i) => '<button type="button" class="chip" onclick="pickCity(' + i + ')"></button>',
    ).join('');
  }
  zoneLabels();
  state.createZone.refresh();
}
export function zoneLabels() {
  const z = state.createZone?.get();
  $('radv').textContent = fmt(+$('rad').value);
  ([...$('cities').children] as HTMLElement[]).forEach((b, i) => (b.textContent = String(CITIES[i][state.LG == 2 ? 1 : 0])));
  const b = $('zok');
  b.disabled = !z;
  b.classList.toggle('done', state.zoneOk);
  put(b, icon(state.zoneOk ? 'check' : 'pin') + '<span>' + esc(t(state.zoneOk ? 'zoneok' : 'zoneconfirm')) + '</span>');
}
export function pickCity(i) {
  const [fr, he, lat, lng] = CITIES[i];
  $('city').value = String(state.LG == 2 ? he : fr);
  state.zoneOk = false;
  state.createZone.set(lat, lng, +$('rad').value, true);
  zoneLabels();
}
export async function searchCity() {
  const q = $('city').value.trim();
  if (!q) return;
  try {
    const r = await (
      await fetch(
        'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=il&accept-language=' +
          ['fr', 'en', 'he'][state.LG] +
          '&q=' +
          encodeURIComponent(q),
      )
    ).json();
    if (!r[0]) return toast(t('nocity'));
    state.zoneOk = false;
    state.createZone.set(+r[0].lat, +r[0].lon, +$('rad').value, true);
    zoneLabels();
  } catch (e) {
    toast(e.message);
  }
}
export function setRad() {
  state.zoneOk = false;
  state.createZone.radius(+$('rad').value);
  zoneLabels();
}
export function confirmZone() {
  if (!state.createZone.get()) return toast(t('need'));
  state.zoneOk = true;
  zoneLabels();
  state.createZone.refresh(true);
  navigator.vibrate?.(60);
}
export function bump(id, d) {
  const e = $(id);
  e.value = String(Math.min(+e.max, Math.max(+e.min, (+e.value || 0) + d)));
}
export const gen = () =>
  Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[(Math.random() * 32) | 0]).join('');
export const num = (id) => {
  const e = $(id);
  return Math.min(+e.max, Math.max(+e.min, Math.round(+e.value || +e.min)));
};
export async function createGame() {
  const z = state.createZone?.get();
  if (!z) return toast(t('need'));
  if (!state.zoneOk) {
    $('zok').scrollIntoView({ block: 'center' });
    return toast(t('confirmfirst'));
  }
  const md = $('md').value,
    ex = md == 'extract',
    imp = md == 'imposter';
  if (md != 'classic' && !imp && num('nh') + num('nx') > 10) return toast(t('max10'), 5000, 'alert');
  const code = gen();
  fx3d.burst();
  const { error } = await sb
    .from('games')
    .insert({
      code,
      name: $('gname').value || 'Hide & Seek',
      city: $('city').value,
      lat: z.lat,
      lng: z.lng,
      radius: z.radius,
      hunters: num('nh'),
      hiders: num('nx'),
      duration_min: ex ? 30 : num('dur'),
      head_start_sec: num('hs'),
      shrink_sec: ex ? 240 : num('sh'),
      mode: ex ? 'powers' : imp ? 'classic' : md,
      ...(ex ? { extract: true } : {}),
      ...(imp ? { imposter: true } : {}),
    });
  if (error) return toast(error.message);
  // Imposteur : le serveur applique les réglages du mode (pas de chasseurs, zone fixe, pas de mission d'équipe…)
  joinCode(code, $('pname').value, false, imp ? (id) => sb.rpc('config_save', { p_game: id, p_cfg: { mode: 'imposter' } }) : undefined);
}
export async function joinCode(code, name, spec = false, after?: (id: string) => any) {
  name = (name || '').trim() || localStorage.n || 'Player' + ((Math.random() * 99) | 0);
  const { data, error } = await sb.rpc('join_game', { p_code: code, p_name: name, p_spec: !!spec });
  if (error) return toast(t(error.message));
  localStorage.n = name;
  localStorage.g = data;
  await after?.(data);
  enter(data);
}

// ---------- Salon ----------
export function copyCode() {
  navigator.clipboard?.writeText(state.G.code).then(
    () => toast(t('code_copied'), 2500, 'check'),
    () => toast(state.G.code, 6000, 'copy'),
  );
}
export function copyLink() {
  const u = location.origin + location.pathname + '?c=' + state.G.code;
  if (navigator.share)
    navigator.share({ title: 'Hide & Seek Israel', text: t('invite') + ' ' + state.G.code, url: u }).catch(() => {});
  else {
    navigator.clipboard?.writeText(u);
    toast(t('inv'));
  }
}
export const WANT = [null, 'hunter', 'hider'],
  wantLabel = (w) => t(w == 'hunter' ? 'hr' : w == 'hider' ? 'xr' : 'any');
export const isHost = () => state.G.host == state.uid;
export function renderLobby() {
  if (state.cur != 'lobby') {
    show('lobby');
    state.joined = null;
    state.preview = null;
  }
  const cap = state.G.hunters + state.G.hiders,
    host = isHost(),
    imp = !!state.G.imposter,
    mode = state.G.extract ? 'extract' : imp ? 'imposter' : state.G.mode,
    powers = state.G.mode == 'powers',
    players = state.P.filter((p) => !p.spec);
  $('lname').textContent = state.G.name + (state.G.city ? ' · ' + state.G.city : '');
  $('lmode').textContent = t('opt_mode_' + mode);
  $('lcode').textContent = state.G.code;
  // les spectateurs ne comptent pas dans les places
  $('lcount').textContent = players.length + '/' + (imp ? state.G.hiders : cap) + (players.length < state.P.length ? ' · ' + (state.P.length - players.length) + ' 👁' : '');
  const ids = state.P.map((p) => p.id);
  if (state.joined)
    state.P.filter((p) => !state.joined.includes(p.id) && p.user_id != state.uid).forEach((p) =>
      toast(p.name + ' ' + t('joinedg'), 2500, 'users'),
    );
  const rm = rule('role_mode'),
    hm = rule('hero_mode');
  put(
    $('lpl'),
    [...state.P]
      .sort((a, b) => +(b.user_id == state.G.host) - +(a.user_id == state.G.host) || a.name.localeCompare(b.name))
      .map((p) => {
        const off = state.online && !state.online.includes(p.user_id);
        const can = rm == 'wish' ? host || p.user_id == state.uid : rm == 'host' && host,
          v = powers && p.hero && CH[p.hero];
        return (
          '<div class="pl' +
          (state.joined && !state.joined.includes(p.id) ? ' new' : '') +
          (off ? ' off' : '') +
          (p.ready ? ' rdy' : '') +
          '"><i class="face"' +
          (v ? ' style="--c:' + v.c + '"' : '') +
          '>' +
          (v ? '<img src="' + pic(p.hero) + '" alt="">' : icon('solo')) +
          '<i class="dot" title="' +
          t(off ? 'offline' : 'online') +
          '"></i></i><span>' +
          esc(p.name) +
          (p.user_id == state.G.host ? ' <b>👑</b>' : '') +
          '<small>' +
          t(off ? 'offline' : p.ready ? 'ready' : 'notready') +
          (p.spec ? ' · ' + t('spec_role') : '') +
          (v ? ' · ' + v.n : '') +
          '</small></span>' +
          (powers && hm == 'host' && host
            ? '<select class="hsel" aria-label="' +
              esc(t('pickhero')) +
              '" onchange="hostHero(\'' +
              p.id +
              '\',this.value)"><option value="">' +
              esc(t('atrandom')) +
              '</option>' +
              rule('heroes')
                .map(
                  (k) => '<option value="' + k + '"' + (p.hero == k ? ' selected' : '') + '>' + CH[k].n + '</option>',
                )
                .join('') +
              '</select>'
            : '') +
          (p.spec
            ? '<span class="chip">' + t('spec_role') + '</span>'
            : rm == 'auto' || imp
            ? '<span class="chip">' + t('atrandom') + '</span>'
            : '<button class="chip ' +
              (p.want || '') +
              '" ' +
              (can ? 'onclick="cycleWant(\'' + p.id + '\')"' : 'disabled') +
              '>' +
              wantLabel(p.want) +
              '</button>') +
          '</div>'
        );
      })
      .join(''),
  );
  state.joined = ids;
  $('rolehint').textContent = t(imp ? 'rh_imp' : 'rh_' + rm);
  document.querySelectorAll<HTMLInputElement>('#lobby .hostonly').forEach((e) => (e.style.display = host ? '' : 'none'));
  $('lsum').innerHTML = summary();
  // Les joueurs sont prévenus quand l'organisateur change les règles
  const sig = JSON.stringify([state.G.cfg, COLS.map((k) => state.G[k]), state.G.extract, state.G.lat, state.G.lng]);
  if (state.rulesSeen && state.rulesSeen[0] == state.G.id && state.rulesSeen[1] != sig && !host) toast(t('rules_changed'), 3500, 'shield');
  state.rulesSeen = [state.G.id, sig];
  pickerUI();
  const n = state.P.filter((p) => p.ready).length;
  $('readyb').className = 'cta' + (state.me.ready ? ' done' : ' red');
  put($('readyb'), icon(state.me.ready ? 'check' : 'flag') + '<span>' + t(state.me.ready ? 'iamready' : 'setready') + '</span>');
  put($('startb'), icon('play') + '<span>' + t('start') + ' (' + n + '/' + state.P.length + ' ' + t('readys') + ')</span>');
  $('startb').disabled = players.length < 2;
  $('waiting').style.display = host ? 'none' : '';
  showLobbyZone();
  if (host) {
    if (Date.now() - state.errAt > 4000 || sig !== (renderLobby as any).sig) {
      (renderLobby as any).sig = sig;
      refreshErrors();
    } else errorsUI();
  } else errorsUI();
  autoStart(n);
}
export function showLobbyZone() {
  const first = !state.lobbyZone;
  if (first) state.lobbyZone = zoneEditor('lmap', () => {});
  const k = [state.G.lat, state.G.lng, state.G.radius].join();
  state.lobbyZone.editable(false);
  if (first || state.lobbyZone.k != k) {
    state.lobbyZone.k = k;
    state.lobbyZone.set(state.G.lat, state.G.lng, state.G.radius);
  }
  state.lobbyZone.refresh(true);
  $('lradv').textContent = fmt(state.G.radius);
}
// Démarrage automatique : l'organisateur a le salon ouvert, tout le monde est prêt
export function autoStart(ready) {
  const go = isHost() && rule('auto_start') && ready == state.P.length && state.P.length >= Math.max(2, rule('auto_min'));
  if (!go) {
    if (state.autoT) {
      clearTimeout(state.autoT);
      state.autoT = null;
    }
    return;
  }
  if (state.autoT) return;
  toast(t('autoin'), 4500, 'play');
  state.autoT = setTimeout(async () => {
    state.autoT = null;
    if (state.G.status != 'lobby') return;
    await load();
    if (state.P.every((p) => p.ready)) startGame(true);
  }, 5000);
}
export async function cycleWant(id) {
  const p = state.P.find((p) => p.id == id);
  await sb.rpc('set_want', { p_game: state.gid, p_player: id, p_want: WANT[(WANT.indexOf(p.want || null) + 1) % 3] });
  load();
}
export async function hostHero(id, k) {
  const { data, error } = await sb.rpc('host_hero', { p_game: state.gid, p_player: id, p_hero: k || null });
  if (error) toast(t(error.message), 4000, 'alert');
  else if (data === false) toast(t('justtaken'), 3000, 'alert');
  await load();
}
export async function toggleReady() {
  await sb.rpc('set_ready', { p_game: state.gid, p_ready: !state.me.ready });
  navigator.vibrate?.(40);
  load();
}
// Parties publiques en attente, sur l'écran « Rejoindre »
export async function publicList() {
  const { data } = await sb.rpc('public_games');
  const list = data || [];
  $('pubbox').style.display = list.length ? '' : 'none';
  put(
    $('publist'),
    list
      .map(
        (g) =>
          '<div class="gi"><span>' +
          esc(g.name) +
          '<small>' +
          (g.city ? esc(g.city) + ' · ' : '') +
          t('opt_mode_' + (g.extract ? 'extract' : g.imposter ? 'imposter' : g.mode)) +
          ' · ' +
          g.n +
          '/' +
          g.max +
          '</small></span><button class="chip" onclick="pickPublic(\'' +
          esc(g.code) +
          '\')">' +
          t('join') +
          '</button></div>',
      )
      .join(''),
  );
}
export function pickPublic(code) {
  $('jcode').value = code;
  ask(() => joinCode(code, $('pname2').value, ($('jspec') as HTMLInputElement).checked));
}

export async function startGame(auto) {
  if (state.P.length < 2) return toast(t('need2'));
  // Tout le monde n'est pas prêt : un second appui confirme
  if (!auto && state.P.some((p) => !p.ready && p.user_id != state.uid) && Date.now() - state.armed > 5000) {
    state.armed = Date.now();
    return toast(t('notall'), 5000, 'alert');
  }
  await refreshErrors();
  if (state.CFG_ERR.length) {
    $('lerr').scrollIntoView({ block: 'center' });
    return toast(errText(state.CFG_ERR[0]), 5000, 'alert');
  }
  if (state.G.extract && !auto && !confirm(t('xsafe'))) return;
  const { error } = await sb.rpc('start_game', { p_game: state.gid });
  if (error)
    toast(
      error.message.startsWith('CFG:') ? t('err_' + error.message.slice(4)).replace('{n}', '') : t(error.message),
      5000,
      'alert',
    );
  else load();
}
// Extraction : durée et rétrécissement sont fixés
export function modeUI() {
  const im = $('md').value == 'imposter',
    ex = $('md').value == 'extract';
  // Imposteur : pas de chasseurs, et « fugitifs » devient « joueurs au maximum »
  ($('nh').closest('.step').parentElement as HTMLElement).style.display = im ? 'none' : '';
  $('nxlab').textContent = t(im ? 'maxplayers' : 'hiders');
  $('imnote').style.display = im ? '' : 'none';
  $('dur').closest<HTMLInputElement>('div').parentElement.style.display = ex ? 'none' : '';
  $('shbox').style.display = ex ? 'none' : '';
  $('xnote').style.display = ex ? '' : 'none';
}
