// La partie : temps réel, carte, zone, pouvoirs, résultats.
import { $, CH, ad, an, dist, esc, fmt, gameplayOpen, hideGameplay, icon, map, mm, now, put, sb, setL, show, syncClock, t, toast, until } from './core';
import { alliesLoop, resetAllies, specBarUI } from './allies';
import { armCompass, startConeLoop, stopConeLoop } from './compass';
import { barUI, hideChipUI, initChrome, mapTimeUI, roleClasses } from './chrome';
import { rule } from './config';
import { detectLoop, discretionUI, heartbeat, xLoop } from './extract';
import { banner, buzz, clearBanners, countdown, fx, prefUI, sound } from './fx';
import { findMe, gpsTick, playerIcon, refreshFix, resetGps, setFollow, speedNow, startGps, stopGps } from './gps';
import { pic, reveal } from './heroes';
import { endImposter, fakeMissionsUI, impLoop, meetLoop, meetPoke } from './imposter';
import { closeGame, drawMissions, missions } from './missions';
import { announce, hobjLoop, revealLoop } from './objectives';
import { ab, pwUI, powersInit } from './powers';
import { closeTool, drawSentry, loadSentry, openTool } from './sentry';
import { isHost, renderLobby } from './setup';
import { closeConfig, configUI } from './config';
import { state } from './state';
import { closeSheet, goalUI, watchDock } from './ui';
import { initRadio, radioTick, voiceStop, voiceSync } from './voice';
import { createZone, drawZone, zone } from './zone';

export { fx, zone };

// ---------- Temps réel ----------
export async function load() {
  if (!state.gid) return;
  const n = ++state.loadN;
  const [g, p] = await Promise.all([
    sb.from('games').select().eq('id', state.gid).single(),
    sb.from('players').select().eq('game_id', state.gid),
  ]);
  if (n != state.loadN || !g.data || !p.data) return;
  const before = new Map(state.P.map((x) => [x.id, x.alive])),
    roleBefore = new Map(state.P.map((x) => [x.id, x.role]));
  state.G = g.data;
  state.P = p.data.sort((a, b) => (a.id < b.id ? -1 : 1));
  state.me = state.P.find((x) => x.user_id == state.uid);
  if (state.G.status != 'lobby')
    state.P.forEach((x) => {
      // Contamination : mon camp change, mon canal vocal aussi
      if (x.user_id == state.uid && roleBefore.get(x.id) == 'hider' && x.role == 'hunter') {
        banner(t('b_contam'), 'skull', 'danger', t('b_contam_d'));
        sound('found');
        buzz([300, 100, 300]);
        voiceSync(true);
      }
      if (before.get(x.id) && !x.alive) announceOut(x);
      if (before.get(x.id) === false && x.alive && x.user_id == state.uid) {
        fetchCode();
        banner(t('revivedyou'), 'revive', 'win');
        toast(t('revivedyou'), 6000, 'shield');
      }
    });
  if (!state.me) {
    if (state.G.status == 'lobby') {
      delete localStorage.g;
      location.href = location.pathname;
    }
    return;
  }
  render();
  if (state.G.status == 'running' && state.gm && state.me.role) {
    sb.from('traps')
      .select()
      .eq('game_id', state.gid)
      .then((r) => drawTraps((state.TRAPS = r.data || [])));
    loadSentry();
  }
}
export const fetchCode = () =>
  sb
    .from('secrets')
    .select('code')
    .eq('player_id', state.me.id)
    .single()
    .then((r) => ($('ec').textContent = r.data?.code || ''));
export function announceOut(x) {
  const why = t('r_' + (x.out_reason || 'found')),
    mine = x.user_id == state.uid;
  // Mode Imposteur : une élimination reste secrète jusqu'au signalement ; le résultat d'un vote a son propre écran
  if (state.G.imposter && (!mine || x.out_reason == 'voted')) {
    if (mine) banner(t('b_youvoted'), 'skull', 'danger', t('b_youvoted_d'));
    return;
  }
  if (x.out_reason == 'extracted') {
    if (mine) banner(t('youescaped'), 'exit', 'win');
    else toast(x.name + ' : ' + why, 5000, 'exit');
    return;
  }
  const caught = (x.out_reason || 'found') == 'found';
  if (mine) {
    banner(t(caught ? 'b_youout' : 'b_youzone'), 'skull', 'danger', why);
    fx('skull');
    sound('found');
    toast(t('dead') + ' : ' + why, 7000, 'skull');
    buzz([500, 200, 500]);
  } else {
    banner(t(caught ? 'b_found' : 'b_out').replace('{n}', x.name), caught ? 'target' : 'shrink', 'danger');
    sound('found');
    buzz(150);
    toast(x.name + ' : ' + why, 5000, caught ? 'target' : 'shrink');
  }
}
export async function enter(id) {
  state.gid = id;
  state.G = null;
  state.me = null;
  state.P = [];
  await load();
  // Réseau coupé : on garde la partie, elle sera rechargée toutes les 6 s
  if (state.G && !state.me) {
    delete localStorage.g;
    state.gid = null;
    return show('home');
  }
  if (state.ch) sb.removeChannel(state.ch);
  state.ch = sb
    .channel('g' + id, { config: { presence: { key: state.uid } } })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: 'id=eq.' + id }, load)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: 'game_id=eq.' + id }, load)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'meetings', filter: 'game_id=eq.' + id }, () => meetPoke())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events', filter: 'game_id=eq.' + id }, (p) =>
      onEvent(p.new),
    )
    // Joueurs connectés
    .on('presence', { event: 'sync' }, () => {
      const k = Object.keys(state.ch.presenceState());
      state.online = k.includes(state.uid) ? k : null;
      if (state.G?.status == 'lobby') render();
    });
  state.ch.subscribe((s) => {
    if (s == 'SUBSCRIBED') state.ch.track?.({ on: true });
  });
  clearInterval(window.tk);
  window.tk = setInterval(loop, 250);
  clearInterval(window.pl);
  window.pl = setInterval(load, 6000);
}
export function render(force?) {
  if (!state.G || !state.me) return;
  if (state.G.status == 'lobby') {
    if (state.cur == 'config' && isHost()) configUI();
    else renderLobby();
  } else if (state.G.status == 'running') {
    if (!state.me.role) return;
    if (state.cur != 'game') beginGame();
    roleUI();
    roleClasses();
    specBarUI();
    if (force) {
      drawSentry();
      drawMissions();
      drawBans();
      $('xpanel')._k = null;
      prefUI();
    }
  } else if (state.G.status == 'ended') {
    closeTool();
    closeGame();
    $('reveal').style.display = 'none';
    endGame();
  }
}
export async function leave() {
  if (state.G?.status == 'running' && state.me?.alive && !confirm(t('quitsure'))) return;
  await sb.rpc('leave_game', { p_game: state.gid });
  delete localStorage.g;
  voiceStop();
  stopGps();
  clearInterval(window.tk);
  location.href = location.pathname;
}
export async function stopGame() {
  if (confirm(t('stopsure'))) {
    await sb.rpc('end_game', { p_game: state.gid });
    load();
  }
}

// ---------- Démarrage de la partie ----------
export const lockScreen = () =>
  navigator.wakeLock
    ?.request('screen')
    .then((w) => (state.wake = w))
    .catch(() => {});
export function beginGame() {
  show('game');
  closeSheet();
  clearBanners();
  lockScreen();
  prefUI();
  initChrome();
  initRadio();
  armCompass();
  startConeLoop();
  resetAllies();
  state.imp = state.meet = state.hobj = null;
  barUI();
  voiceSync(true);
  if (!state.gm) {
    state.gm = map('map', { zoomControl: false }).setView([state.G.lat, state.G.lng], 16);
    createZone();
    state.mk = L.marker([state.G.lat, state.G.lng], { icon: playerIcon(), zIndexOffset: 1000, interactive: false }).addTo(state.gm);
    // Le joueur déplace la carte lui-même : on arrête de le suivre jusqu'au prochain « Me retrouver »
    state.gm.on('dragstart', () => setFollow(false));
  }
  state.gm.invalidateSize();
  // Vue d'ensemble de la zone, puis la carte suit le joueur dès que le GPS répond
  state.gm.fitBounds(state.zc.getBounds(), { paddingTopLeft: [16, 70], paddingBottomRight: [16, 90], animate: false });
  setTimeout(() => state.gm.invalidateSize(), 100);
  watchDock();
  loadBans();
  resetGps();
  state.pos = undefined;
  state.follow = false;
  // Le temps de voir toute la zone, puis le suivi automatique s'active (sauf si le joueur explore déjà la carte)
  let explored = false;
  state.gm.once('dragstart', () => (explored = true));
  setTimeout(() => {
    if (explored) return;
    setFollow(true);
    if (state.pos) findMe();
  }, 2500);
  startGps();
  if (now() - Date.parse(state.G.started_at) < 9000) countdown(state.G.imposter ? () => {} : reveal);
  if (state.me.role == 'hider') fetchCode();
}
// Zones interdites choisies par l'organisateur
export async function loadBans() {
  const { data } = await sb.from('objectives').select().eq('game_id', state.gid).eq('kind', 'ban');
  state.BANS = data || [];
  drawBans();
}
export function drawBans() {
  if (!state.gm) return;
  state.banLayer?.remove();
  state.banLayer = L.layerGroup().addTo(state.gm);
  state.BANS.forEach((b) =>
    L.circle([b.lat, b.lng], { radius: b.r, color: '#ff2a2a', weight: 2, dashArray: '4 4', fillOpacity: 0.3 })
      .bindTooltip(t('pk_ban'))
      .addTo(state.banLayer),
  );
}
export function banUI() {
  const inside = state.me.alive && !!state.pos && state.BANS.some((b) => dist(state.pos.lat, state.pos.lng, b.lat, b.lng) <= b.r),
    e = $('ban');
  e.style.display = inside ? 'block' : 'none';
  if (inside) put(e, '<strong>' + icon('stop') + ' ' + t('banned') + '</strong><small>' + t('banned_d') + '</small>');
  if (inside && !state.wasBan) buzz([300, 100, 300]);
  state.wasBan = inside;
  return inside;
}
export function roleUI() {
  const h = state.me.role == 'hider',
    imp = !!state.G.imposter,
    spec = state.me.role == 'spectator',
    // les fugitifs de départ : un fugitif contaminé a changé de camp mais reste dans la liste d'origine
    hiders0 = state.P.filter((p) => (p.orig_role || p.role) == 'hider'),
    hiders = hiders0.filter((p) => p.role == 'hider'),
    hero = state.G.mode == 'powers' && state.me.hero;
  document.body.classList.toggle('hunter', state.me.role == 'hunter');
  document.body.classList.toggle('hider', h);
  const escaped = state.me.out_reason == 'extracted',
    irole = state.imp?.irole || 'civil';
  $('role').textContent = spec ? t('spec_role') : !state.me.alive ? t(escaped ? 'r_extracted' : 'dead') : imp ? t('ir_' + irole) : t(h ? 'xr' : 'hr');
  $('rolename').textContent = hero ? CH[hero].n + ' · ' + state.me.name : state.me.name;
  put($('meface'), hero ? '<img src="' + pic(hero) + '" alt="">' : icon(imp ? (irole == 'imposteur' ? 'skull' : 'users') : spec ? 'users' : h ? 'eye-off' : 'target'));
  $('spec').textContent = t(escaped ? 'youescaped' : 'spectator');
  $('hider').style.display = h && !imp && state.me.alive ? 'block' : 'none';
  $('hunter').style.display = state.me.role == 'hunter' && state.me.alive ? 'block' : 'none';
  $('spec').style.display = state.me.alive ? 'none' : 'block';
  $('misrow').style.display = h && state.me.alive && (rule('missions') !== false || state.G.extract) ? 'flex' : 'none';
  $('stopb').style.display = state.G.host == state.uid ? '' : 'none';
  $('shb').classList.toggle('off', !state.sharing);
  $('shb').setAttribute('aria-pressed', String(state.sharing));
  // Imposteur : ni le nombre de joueurs en vie ni la liste des éliminés (ce serait révéler les éliminations)
  $('alx').textContent = t(imp ? 'i_role' : 'left');
  $('al').textContent = imp ? t('ir_' + irole) : hiders.filter((p) => p.alive).length + '/' + hiders0.length;
  const out = hiders0.filter((p) => !p.alive && p.role == 'hider');
  $('feed').style.display = !imp && out.length && (!h || !state.me.alive) ? 'block' : 'none';
  put(
    $('feed'),
    '<h4>' +
      icon('target') +
      ' ' +
      t(state.G.extract ? 'outlist' : 'foundlist') +
      ' (' +
      out.length +
      '/' +
      hiders.length +
      ')</h4>' +
      out
        .map((p) => '<p><span>' + esc(p.name) + '</span><small>' + t('r_' + (p.out_reason || 'found')) + '</small></p>')
        .join(''),
  );
}
export function toggleShare() {
  state.sharing = !state.sharing;
  if (!state.sharing) sb.from('positions').delete().eq('player_id', state.me.id).then();
  toast(t(state.sharing ? 'gpson' : 'gpsoff'), 4000);
  roleUI();
}

// ---------- Zone ----------
export function shrinkFx() {
  const e = $('shrinkfx');
  e.className = '';
  void e.offsetWidth;
  e.className = 'on';
  banner(t('b_shrink'), 'shrink', 'danger');
  toast(t('shrunk'), 5000, 'shrink');
  sound('zone');
  buzz([400, 100, 400]);
}
export function outUI(z) {
  const b = $('out'),
    d = state.pos ? dist(state.pos.lat, state.pos.lng, z.lat, z.lng) - z.r : 0,
    left = until(state.me.out_until),
    out = state.me.alive && z.el >= state.G.head_start_sec && (d > 0 || !!state.me.out_until);
  $('edge').textContent = state.pos ? t(d > 0 ? 'edge_out' : 'edge_in').replace('{n}', fmt(Math.abs(d))) : t('gpswait');
  b.style.display = out ? 'block' : 'none';
  const pen = rule('zone_penalty') || 'out';
  if (out)
    put(
      b,
      '<strong>' +
        icon('alert') +
        ' ' +
        t('out') +
        '</strong>' +
        (state.me.out_until ? '<b>' + mm(left) + '</b>' : '') +
        '<small>' +
        t(
          pen == 'none'
            ? 'outwarn'
            : !state.me.out_until
              ? state.sharing
                ? 'outwait'
                : 'outnogps'
              : pen == 'points'
                ? 'outpts'
                : 'outsafe',
        ) +
        '</small>',
    );
  if (out && !state.wasOut) {
    sound('zone');
    buzz([300, 100, 300, 100, 300]);
  }
  state.wasOut = out;
  // Hors zone : on force une mesure GPS fraîche, pour ne jamais éliminer sur une vieille position
  if (out) refreshFix();
  return out;
}

const h0 = () => state.me.role == 'hider';
export function loop() {
  if (!state.G || !state.me || state.G.status != 'running' || state.cur != 'game') return;
  const z = zone(),
    real = Date.now();
  drawZone(z);
  const imp = !!state.G.imposter,
    left = state.G.duration_min * 60 + (state.G.extra_sec || 0) - z.el;
  $('tl').textContent = mm(left);
  mapTimeUI(mm(left));
  if (imp) {
    // Imposteur : la barre montre l'avancée des objectifs des civils
    $('nxl').textContent = t('i_tasks');
    $('nx2').textContent = state.imp ? state.imp.done + '/' + state.imp.total : '—';
    $('nx2').parentElement.classList.remove('soon');
  } else if (!state.G.extract) {
    const n = z.fixed ? z.mnext : z.next;
    $('nxl').textContent = t(z.fixed ? 'nextm' : 'next');
    $('nx2').textContent = rule('missions') === false && z.fixed ? '—' : mm(n);
    $('nx2').parentElement.classList.toggle('soon', !z.fixed && n <= 30);
  }
  if (!z.fixed && state.lastPh != null && z.ph > state.lastPh) shrinkFx();
  state.lastPh = z.ph;
  if (!z.fixed && z.next <= 30 && state.warned != z.ph) {
    state.warned = z.ph;
    banner(t('b_shrink30'), 'shrink', 'info');
    toast(t('warn'), 5000, 'alert');
    sound('zone');
    buzz([300, 100, 300]);
  }
  const out = outUI(z),
    inBan = banUI();
  if (!imp) {
    detectLoop(z);
    discretionUI();
    xLoop(z);
  }
  const lk = state.me.role == 'hunter' && state.me.alive && z.el < state.G.head_start_sec;
  // Temps pour se cacher : le compte à rebours est visible par les fugitifs ET les chasseurs
  hideChipUI(state.me.alive ? state.G.head_start_sec - z.el : 0, imp ? t('i_grace') : t(h0() ? 'hidechip_h' : 'hidechip_x'));
  $('lock').style.display = lk ? 'flex' : 'none';
  $('lockt').textContent = mm(state.G.head_start_sec - z.el);
  pwUI();
  effectsUI();
  for (const [c, k] of [
    ['shielded', 'shield_until'],
    ['cloaked', 'cloak_until'],
    ['hacked', 'hack_until'],
    ['blackout', 'blackout_until'],
  ])
    $('game').classList.toggle(c, until(state.me[k]) > 0);
  if (
    rule('f_hint') !== false &&
    state.me.role == 'hunter' &&
    state.me.alive &&
    !lk &&
    !window.sh1 &&
    z.el < state.G.head_start_sec + 20
  ) {
    window.sh1 = 1;
    startHint();
  }
  gpsTick();
  alliesLoop();
  hobjLoop();
  revealLoop();
  impLoop();
  meetLoop();
  radioTick();
  if (state.G.mode == 'powers' && state.me.alive) {
    const lievre = state.P.some((p) => p.role == 'hider' && p.hero == 'lievre' && p.alive);
    if (state.me.role == 'hunter') {
      if ((lievre || until(state.G.battue_until) > 0) && real - state.lastSp > 3000) {
        state.lastSp = real;
        spottedPoll();
      }
      if (until(state.me.pointe_until) > 0 && !state.pq) pointeLoop();
    } else if (lievre && real - state.lastSi > 4000) {
      state.lastSi = real;
      showPoll();
    }
  }
  battueGuard();
  if (real - state.lastChk > 5000) {
    state.lastChk = real;
    sb.rpc('check_end', { p_game: state.gid }).then();
  }
  if (imp && state.imp?.irole == 'imposteur' && state.me.alive) fakeMissionsUI();
  else if (state.me.role == 'hider' && state.me.alive) missions(z);
  else {
    put($('mis'), '');
    put($('coop'), '');
    $('mis')._k = $('coop')._k = null;
  }
  goalUI(z, out, inBan);
}

// Effets en cours : temps restant, puis notification quand ils se terminent
export const EFFECTS = [
  ['cloak_until', 'silence', 'fx_cloak'],
  ['shield_until', 'shield', 'fx_shield'],
  ['hack_until', 'hack', 'fx_hack'],
  ['reveal_until', 'hijack', 'fx_reveal'],
  ['lock_until', 'lock', 'fx_arrow'],
  ['pierce_until', 'pierce', 'fx_pierce'],
  ['blackout_until', 'blackout', 'fx_blackout'],
  ['pointe_until', 'sprint', 'fx_pointe'],
  ['run_until', 'sprint', 'fx_run'],
  ['battue_until', 'battue', 'fx_battue'],
  ['track_until', 'track', 'fx_track'],
  ['confine_until', 'confine', 'fx_confine'],
];
export function effectsUI() {
  const on = EFFECTS.map(([k, i, l]) => ({ k, i, l, s: until(k == 'confine_until' || k == 'battue_until' ? state.G[k] : state.me[k]) })).filter(
    (e) => e.s > 0,
  );
  put(
    $('effects'),
    on.map((e) => '<span class="' + e.k + '">' + icon(e.i) + esc(t(e.l)) + ' <b>' + mm(e.s) + '</b></span>').join(''),
  );
  for (const [k, i, l] of EFFECTS) {
    const active = on.some((e) => e.k == k);
    if (state.prevFx[k] && !active) toast(t(l) + ' : ' + t('over'), 2500, i);
    state.prevFx[k] = active;
  }
}

export async function getHint() {
  const { data } = await sb.rpc('hunter_hint', { p_game: state.gid });
  if (!data) return toast(t('nohint'));
  if (state.hc) state.gm.removeLayer(state.hc);
  state.hc = L.circle([data.lat, data.lng], { radius: 300, color: '#ff7a00', dashArray: '4 6' }).addTo(state.gm);
  setFollow(false);
  state.gm.setView([data.lat, data.lng], 15);
  setTimeout(() => state.hc && state.gm.removeLayer(state.hc), 30000);
}

// ---------- Indice de lancement ----------
export function drawArea(d, col) {
  if (state.hc) state.gm.removeLayer(state.hc);
  const c = (state.hc = L.layerGroup().addTo(state.gm));
  L.circle([d.lat, d.lng], { radius: d.r, color: col, fillOpacity: 0.2, dashArray: '4 6' }).addTo(c);
  const px = Math.max(40, (2 * d.r) / ((156543.03 * Math.cos((d.lat * Math.PI) / 180)) / Math.pow(2, state.gm.getZoom())));
  L.marker([d.lat, d.lng], {
    interactive: false,
    icon: L.divIcon({
      className: '',
      iconSize: [px, px],
      iconAnchor: [px / 2, px / 2],
      html: '<div class="sweep" style="width:' + px + 'px;height:' + px + 'px;border-color:' + col + '"></div>',
    }),
  }).addTo(c);
  setTimeout(() => state.gm.hasLayer(c) && state.gm.removeLayer(c), d.sec * 1000);
}
export async function startHint() {
  const { data } = await sb.rpc('start_hint', { p_game: state.gid });
  if (!data) return toast(t('nosig'));
  fx('scanall');
  drawArea(data, '#ff0000');
  setFollow(false);
  state.gm.setView([data.lat, data.lng], 16);
  toast(t('hint5'), 5000, 'scanall');
}

// ---------- Pouvoirs (les règles sont vérifiées par le serveur) ----------
export const ERR = {
  'Téléphone piraté !': 'e_hack',
  'Chasse pas encore ouverte': 'early',
  'Recharge en cours': 'e_cd',
  'Déjà utilisé': 'e_used',
  "Pose d'abord un piège": 'e_trap',
};
export async function useSk(s) {
  if (['camera', 'alarm'].includes(ab(s))) return openTool();
  const { data, error } = await sb.rpc('use_skill', { p_game: state.gid, p_slot: s });
  if (error) return toast(t(ERR[error.message] || error.message), 4000, 'alert');
  if (!data) return toast(t('nosig'));
  if (data.fail) return toast(t(data.fail), 6000, 'alert');
  const k = data.kind;
  if (s == 1) state.me.skill_at = new Date(now()).toISOString();
  else {
    state.me.ult_count = (state.me.ult_count || 0) + 1;
    state.me.ult_used = state.me.ult_count >= (rule('ult_uses') || 1);
  }
  closeSheet();
  fx(k);
  sound('power');
  buzz(100);
  if (k == 'purge') {
    // effacé tout de suite ici aussi, pour ne pas annoncer « terminé » par-dessus le message du pouvoir
    state.me.hack_until = state.me.blackout_until = null;
    state.prevFx.hack_until = state.prevFx.blackout_until = false;
  }
  let msg = ad(k);
  const count = () => (data.count ? data.count + ' ' + t('near') : t('nobody'));
  if (k == 'sprint') pointeLoop();
  else if (k == 'lock' || k == 'spy') lockArrow(10);
  else if (k == 'track') trackHider(60);
  else if (k == 'hijack') liveHunters(30);
  else if (k == 'scanall') drawPts(data.pts, 10);
  else if (k == 'chain') {
    drawPts(data.pts, 15);
    if (!data.pts.length) msg = t('nobody');
  } else if (k == 'drone') {
    drawRange(150, 15);
    msg = count();
  } else if (k == 'jam') {
    drawRange(100, 8);
    msg = count();
  } else if (k == 'dome') {
    drawRange(30, 10);
    msg = data.count + ' ' + t('protected');
  } else if (k == 'emp') {
    drawRange(80, 8);
    msg = data.count + ' ' + t('disabled');
  } else if (k == 'recharge' || k == 'sabotage') msg = data.count + ' ' + t('affected');
  else if (k == 'prints') {
    drawPts(data.pts, 20);
    if (!data.pts.length) msg = t('nobody');
  } else if (k == 'flare') drawAllies(data.pts, 20);
  toast(an(k) + ' : ' + msg, 6000, k);
  load();
}
export function drawPts(a, sec) {
  if (state.hc) state.gm.removeLayer(state.hc);
  const c = (state.hc = L.layerGroup().addTo(state.gm));
  a.forEach((p) => L.circle([p.lat, p.lng], { radius: 90, color: '#ff7a00', fillOpacity: 0.25 }).addTo(c));
  setTimeout(() => state.gm.hasLayer(c) && state.gm.removeLayer(c), sec * 1000);
}
export function drawAllies(a, sec) {
  const c = L.layerGroup().addTo(state.gm);
  a.forEach((p) =>
    L.circleMarker([p.lat, p.lng], { radius: 8, color: '#fff', fillColor: '#2eff6a', fillOpacity: 1 })
      .bindTooltip(esc(p.name), { permanent: true })
      .addTo(c),
  );
  setTimeout(() => state.gm.removeLayer(c), sec * 1000);
}
// Portée d'un pouvoir autour de moi
export function drawRange(r, sec) {
  if (!state.pos) return;
  const c = L.circle(state.pos, { radius: r, color: '#00d4ff', dashArray: '5 6', fillOpacity: 0.1 }).addTo(state.gm);
  setTimeout(() => state.gm.removeLayer(c), sec * 1000);
}
export function trackHider(sec) {
  clearInterval(state.tt);
  const end = Date.now() + sec * 1000,
    g = L.layerGroup().addTo(state.gm);
  const f = async () => {
    if (Date.now() > end) {
      clearInterval(state.tt);
      state.gm.removeLayer(g);
      return;
    }
    const { data } = await sb.rpc('track_pos', { p_game: state.gid });
    if (!data) return;
    if (!g.getLayers().length) {
      setFollow(false);
      state.gm.setView([data.lat, data.lng], 17);
    }
    g.eachLayer((l: any) => l.setStyle({ opacity: 0.35, fillOpacity: 0.04 }));
    L.circle([data.lat, data.lng], { radius: 75, color: '#ff7a00', fillOpacity: 0.3 }).addTo(g);
    while (g.getLayers().length > 5) g.removeLayer(g.getLayers()[0]);
  };
  f();
  state.tt = setInterval(f, 4000);
}
export function liveHunters(sec) {
  clearInterval(state.lt);
  const end = Date.now() + sec * 1000,
    g = L.layerGroup().addTo(state.gm);
  const f = async () => {
    if (Date.now() > end) {
      clearInterval(state.lt);
      state.gm.removeLayer(g);
      return;
    }
    const { data } = await sb.rpc('live_hunters', { p_game: state.gid });
    g.clearLayers();
    (data || []).forEach((p) =>
      L.circleMarker([p.lat, p.lng], { radius: 9, color: '#fff', fillColor: '#e10600', fillOpacity: 1 }).addTo(g),
    );
  };
  f();
  state.lt = setInterval(f, 2500);
}
/** Pointe : suit les 150 m à courir en 1 min, puis dessine le scan dès qu'il part */
export function pointeLoop() {
  clearInterval(state.pq);
  const a = $('arrow');
  a.className = 'nodir';
  a.lastChild.textContent = '0 / 150 m';
  a.style.display = 'block';
  const stop = () => {
    clearInterval(state.pq);
    state.pq = undefined;
    a.style.display = 'none';
  };
  const f = async () => {
    const { data } = await sb.rpc('pointe_state', { p_game: state.gid });
    if (!data) return stop();
    if (data.done) {
      stop();
      drawPts(data.pts, 15);
      toast(an('sprint') + ' : ' + (data.pts.length ? data.pts.length + ' ' + t('near') : t('nobody')), 6000, 'sprint');
      sound('power');
      buzz(200);
      return;
    }
    a.lastChild.textContent = data.dist + ' / 150 m · ' + data.left + ' s';
  };
  f();
  state.pq = setInterval(f, 2000);
}

// ---------- Le Lièvre : les coureurs repérés ----------
const SPOT = { run: '#ff9d2e', still: '#ff3b30' };
/** Chasseur : les Fugitifs repérés en ce moment (ils courent avec un pouvoir du Lièvre, ou ils s'arrêtent pendant la Battue) */
async function spottedPoll() {
  const { data } = await sb.rpc('spotted', { p_game: state.gid });
  if (!state.sg || !state.gm.hasLayer(state.sg)) state.sg = L.layerGroup().addTo(state.gm);
  state.sg.clearLayers();
  (data || []).forEach((p) => {
    const c = SPOT[p.k];
    L.circle([p.lat, p.lng], { radius: 45, color: c, fillColor: c, fillOpacity: 0.3, interactive: false }).addTo(state.sg);
    L.circleMarker([p.lat, p.lng], { radius: 7, color: '#fff', fillColor: c, fillOpacity: 1, interactive: false }).addTo(state.sg);
  });
  const any = !!data?.length;
  if (any && !state.spSeen) {
    toast(t(data.some((p) => p.k == 'still') ? 'spot_still' : 'spot_run'), 3000, 'target');
    buzz(150);
  }
  state.spSeen = any;
}

/** Fugitif : ce que le Grand Show d'un coéquipier te donne (indice à 30 s, Chasseurs repérés à 2 min) */
async function showPoll() {
  const { data } = await sb.rpc('show_info', { p_game: state.gid });
  if (!data) return;
  if (data.hint && state.showKey != data.key) {
    state.showKey = data.key;
    drawArea(data.hint, '#ff9d2e');
    toast(t(data.hint.exit ? 'show_exit' : 'show_hint'), 6000, 'sprint');
    buzz(150);
  }
  if (data.hunters && state.showKey2 != data.key) {
    state.showKey2 = data.key;
    const g = L.layerGroup().addTo(state.gm);
    data.hunters.forEach((p) =>
      L.circleMarker([p.lat, p.lng], { radius: 9, color: '#fff', fillColor: '#e10600', fillOpacity: 1, interactive: false }).addTo(g),
    );
    setTimeout(() => state.gm.removeLayer(g), 10000);
    toast(t('show_hunters'), 6000, 'sprint');
    buzz(150);
  }
}

/** Fugitif pendant une Battue : prévient quand tu t'arrêtes (au bout de 3 s à l'arrêt, les Chasseurs te voient) */
function battueGuard() {
  const on = until(state.G.battue_until) > 0 && state.me.role == 'hider' && state.me.alive,
    v = on ? speedNow() : null;
  if (v == null || v >= 0.8) return void (state.stillAt = 0);
  if (!state.stillAt) state.stillAt = Date.now();
  if (Date.now() - state.stillAt > 1200 && Date.now() - state.stillWarn > 1500) {
    state.stillWarn = Date.now();
    toast(t('b_run'), 1400, 'alert');
    buzz(120);
  }
}
export function lockArrow(sec) {
  clearInterval(state.kt);
  const end = Date.now() + sec * 1000,
    a = $('arrow');
  a.className = '';
  a.style.display = 'block';
  const f = async () => {
    if (Date.now() > end) {
      clearInterval(state.kt);
      a.style.display = 'none';
      return;
    }
    const { data } = await sb.rpc('lock_dir', { p_game: state.gid });
    if (!data) {
      clearInterval(state.kt);
      a.style.display = 'none';
      return;
    }
    (a.firstChild as HTMLElement).style.transform = 'rotate(' + data.ang + 'deg)';
    a.lastChild.textContent = '~' + data.dist + ' m';
  };
  f();
  state.kt = setInterval(f, 2000);
}
export function drawTraps(a) {
  if (!state.gm) return;
  if (state.tg) state.gm.removeLayer(state.tg);
  state.tg = L.layerGroup().addTo(state.gm);
  a.filter((x) => until(x.expires_at) > 0).forEach((x) =>
    L.circle([x.lat, x.lng], { radius: x.r, color: '#00d4ff', dashArray: '5 6', fillOpacity: 0.12 })
      .bindTooltip(an(x.kind))
      .addTo(state.tg),
  );
}
export function drawSignal(e) {
  if (!state.gm || e.lat == null) return;
  const c = L.layerGroup().addTo(state.gm);
  L.circle([e.lat, e.lng], { radius: 45, color: '#ffd400', fillOpacity: 0.3 }).addTo(c);
  L.marker([e.lat, e.lng], {
    interactive: false,
    icon: L.divIcon({
      className: '',
      iconSize: [90, 90],
      iconAnchor: [45, 45],
      html: '<div class="sweep" style="width:90px;height:90px;border-color:#ffd400"></div>',
    }),
  }).addTo(c);
  setTimeout(() => state.gm.removeLayer(c), 15000);
}
// Faux Chasseur laissé par l'Épouvantail
export function drawScare(e) {
  if (!state.gm || e.lat == null) return;
  const c = L.circleMarker([e.lat, e.lng], { radius: 9, color: '#fff', fillColor: '#e10600', fillOpacity: 1 }).addTo(
    state.gm,
  );
  setTimeout(() => state.gm.removeLayer(c), 30000);
}
export function onEvent(e) {
  if (!state.me) return;
  // Alerte pour tout le monde : objectif réussi, contamination…
  if (e.team == 'all') {
    if (e.msg == 'obj_coop' && state.me.role == 'hider') return; // les fugitifs ont déjà leur propre annonce
    announce(e);
    load();
    return;
  }
  if (e.team != state.me.role || (e.player_id && e.player_id != state.me.id)) return;
  if (e.msg == 'coop_sync') {
    state.lastCo = 0;
    return;
  }
  if (e.msg == 'signal') drawSignal(e);
  if (e.msg == 'scare') drawScare(e);
  if (['confine', 'blackout', 'revive', 'recharge', 'sabotage', 'battue'].includes(e.msg)) load();
  if (e.msg == 'coop') {
    state.lastCo = 0;
    banner(t('b_team'), 'users', 'team', t('coopreward'));
    sound('win');
    load();
  }
  if (e.msg == 'extract') {
    state.lastX = 0;
    return;
  }
  if (e.msg == 'escaped') state.lastX = 0;
  fx(
    {
      signal: 'scanall',
      battue: 'battue',
      confine: 'confine',
      jam: 'jam',
      silence: 'silence',
      cordon: 'cordon',
      tripwire: 'tripwire',
      camera: 'camera',
      revive: 'revive',
      recharge: 'recharge',
      sabotage: 'sabotage',
      blackout: 'blackout',
      coop: 'users',
      escaped: 'exit',
    }[e.msg] || 'alarm',
  );
  toast(t('ev_' + e.msg), 6000);
  buzz([200, 100, 200, 100, 200]);
}
// ---------- Chasse ----------
export async function found() {
  const c = $('fc').value.trim();
  if (!c) return;
  const { data } = await sb.rpc('eliminate', { p_game: state.gid, p_code: c });
  $('fc').value = '';
  if (data == 'ok') {
    fx('target');
    sound('found');
    buzz(200);
    load();
  }
  toast(t(data || 'invalid'), 3000, data == 'ok' ? 'check' : 'alert');
}

// ---------- Résultats ----------
export function endGame() {
  const first = state.cur != 'end';
  if (first) {
    show('end');
    closeSheet();
    clearBanners();
    clearTimeout($('toast').t);
    $('toast').style.display = 'none';
    stopGps();
    heartbeat(0);
    voiceStop();
    resetAllies();
    stopConeLoop();
    clearInterval(window.tk);
    state.wake?.release().catch(() => {});
    $('lock').style.display = 'none';
  }
  if (state.G.imposter) return void endImposter(first);
  const t0 = Date.parse(state.G.started_at),
    t1 = Date.parse(state.G.ended_at),
    hiders = state.P.filter((p) => (p.orig_role || p.role) == 'hider');
  const rows = state.P.filter((p) => p.role)
    .map((p) => {
      const s = ((p.found_at ? Date.parse(p.found_at) : t1) - t0) / 1000;
      return { ...p, s, tot: p.score + (p.role == 'hider' ? Math.floor(s / 10) : 0) };
    })
    .sort((a, b) => b.tot - a.tot);
  const gone = hiders.filter((p) => p.out_reason == 'extracted').length;
  // Le vainqueur vient du serveur (vide : l'organisateur a arrêté la partie).
  // En Extraction, chaque fugitif gagne pour lui-même : il faut s'être échappé.
  const winner = state.G.winner,
    won = !!winner && (state.G.extract && state.me.role == 'hider' ? state.me.out_reason == 'extracted' : state.me.role == winner);
  $('verdict').textContent = t(!winner ? 'stopped' : won ? 'victory' : 'defeat');
  $('end').classList.toggle('lost', !won);
  $('end').classList.toggle('team-hunter', winner == 'hunter');
  $('end').classList.toggle('team-hider', winner == 'hider');
  put(
    $('win'),
    esc(
      !winner
        ? t('nowinner')
        : t(winner == 'hider' ? 'wx' : 'wh') + (state.G.extract ? ' · ' + gone + '/' + hiders.length + ' ' + t('escapedn') : ''),
    ) + (winner ? '<small>' + esc(t('team_win_' + winner)) + '</small>' : ''),
  );
  put(
    $('stats'),
    [
      [mm((t1 - t0) / 1000), 'duration'],
      [hiders.filter((p) => p.out_reason == 'found' || p.contaminated).length + '/' + hiders.length, 'foundn'],
      [state.P.reduce((a, p) => a + p.missions, 0), 'mis'],
      state.G.extract
        ? [gone + '/' + hiders.length, 'escapedn']
        : [hiders.filter((p) => p.out_reason == 'zone').length, 'zoneouts'],
    ]
      .map(([v, k]) => '<div><b>' + v + '</b><small>' + t(k) + '</small></div>')
      .join(''),
  );
  const bh = rows.find((r) => r.role == 'hunter'),
    bx = rows.find((r) => r.role == 'hider');
  put(
    $('best'),
    icon('target') +
      ' ' +
      t('bh') +
      ' : <b>' +
      esc(bh?.name || '-') +
      '</b><br>' +
      icon('eye-off') +
      ' ' +
      t('bx') +
      ' : <b>' +
      esc(bx?.name || '-') +
      '</b>',
  );
  put(
    $('rank'),
    '<tr><th>#</th><th></th><th>' +
      t('surv') +
      '</th><th>' +
      t('kills') +
      '</th><th>' +
      t('mis') +
      '</th><th>' +
      t('pts') +
      '</th></tr>' +
      rows
        .map(
          (r, i) =>
            '<tr><td>' +
            (i + 1) +
            '</td><td>' +
            esc(r.name) +
            '<small>' +
            t(r.role == 'hunter' ? 'hr' : 'xr') +
            ' · ' +
            t(r.alive ? (state.G.extract && r.role == 'hider' ? 'notout' : 'survived') : 'r_' + (r.out_reason || 'found')) +
            '</small></td><td>' +
            mm(r.s) +
            '</td><td>' +
            (r.role == 'hunter' ? r.kills : '–') +
            '</td><td>' +
            r.missions +
            '</td><td>' +
            r.tot +
            '</td></tr>',
        )
        .join(''),
  );
  const host = state.G.host == state.uid,
    b = $('again');
  b.disabled = !host && !state.G.next_code;
  put(b, icon('play') + '<span>' + t(state.G.next_code ? 'joinagain' : host ? 'again' : 'waithost') + '</span>');
  if (first) {
    fx3d.celebrate(won);
    sound(won ? 'win' : 'lose');
    buzz(won ? [100, 60, 100, 60, 300] : 400);
  }
}
// Revanche : même zone, mêmes réglages
export async function playAgain() {
  let code = state.G.next_code;
  if (!code) {
    const { data, error } = await sb.rpc('rematch', { p_game: state.gid });
    if (error) return toast(t(error.message));
    code = data;
  }
  if (!code) return;
  const { data, error } = await sb.rpc('join_game', { p_code: code, p_name: state.me.name });
  if (error) return toast(t(error.message));
  localStorage.g = data;
  location.href = location.pathname;
}
export function toMenu() {
  delete localStorage.g;
  location.href = location.pathname;
}
// Animation d'ouverture, une fois par visite (un appui la passe)
export function intro() {
  const e = $('intro');
  if (sessionStorage.seen || localStorage.g || location.search) return e.remove();
  sessionStorage.seen = 1;
  e.onclick = () => e.remove();
  setTimeout(() => e.remove(), 2300);
}

// Exécuté au démarrage, dans l'ordre d'origine des scripts
export function init_game() {
powersInit();

// ---------- Connexion, navigation, démarrage ----------
addEventListener('popstate', (e) => {
  if (gameplayOpen()) return hideGameplay();
  if (closeSheet()) return void history.pushState({ s: state.cur }, '');
  if (state.cur == 'config') {
    history.pushState({ s: state.cur }, '');
    return closeConfig();
  }
  if (state.cur == 'lobby' || state.cur == 'game') {
    history.pushState({ s: state.cur }, '');
    return toast(t('usebtn'));
  }
  if (state.cur == 'end') return toMenu();
  show(e.state?.s || 'home', true);
});
addEventListener('offline', () => ($('net').style.display = 'block'));
addEventListener('online', () => {
  $('net').style.display = 'none';
  load();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !state.gid) return;
  syncClock();
  load();
  if (state.cur == 'game') lockScreen();
});
(async () => {
  setL(state.LG);
  intro();
  show('home', true);
  let {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) {
    const r = await sb.auth.signInAnonymously();
    session = r.data.session;
    if (r.error) toast(r.error.message, 6000, 'alert');
  }
  state.uid = session?.user.id;
  syncClock();
  if (localStorage.n) $('pname').value = $('pname2').value = localStorage.n;
  const c = new URLSearchParams(location.search).get('c');
  if (c) {
    history.replaceState(null, '', location.pathname);
    show('join');
    $('jcode').value = c.toUpperCase();
  } else if (localStorage.g) enter(localStorage.g);
})();
}
