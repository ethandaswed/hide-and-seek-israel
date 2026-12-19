// Mode Imposteur : rôles secrets, élimination, espion, détective, réunions et votes (comme Among Us).
// Toutes les règles sont vérifiées par le serveur (imp_*, call_meeting, cast_vote) ; ici : l'affichage et les boutons.
import { $, esc, icon, mm, put, sb, t, toast } from './core';
import { rule } from './config';
import { banner, buzz, sound } from './fx';
import { state } from './state';
import { closeSheet, openSheet } from './ui';

export const COLORS: Record<string, string> = { civil: '#38d6ff', imposteur: '#ff4a55', espion: '#ffd23e', detective: '#b57bff' };
export const isImp = () => !!state.G?.imposter;
export const myIrole = (): string | null => state.imp?.irole || null;

// ---------- Mon rôle secret : annonce au départ ----------
export function impReveal() {
  const r = myIrole();
  if (!r) return;
  const e = $('reveal');
  e.style.setProperty('--c', COLORS[r]);
  const others =
    r == 'imposteur' && state.imp.imps.length
      ? '<div class="rgoal"><h4>' + icon('users') + ' ' + t('i_mates') + '</h4><p>' + state.imp.imps.map((p) => esc(p.name)).join(', ') + '</p></div>'
      : '';
  e.innerHTML =
    '<div class="rv"><div class="rslide on"><p class="rstep">' +
    t('i_secret') +
    '</p><div class="rhero irole" style="--c:' +
    COLORS[r] +
    '">' +
    icon(r == 'imposteur' ? 'skull' : r == 'espion' ? 'eye-off' : r == 'detective' ? 'search' : 'users') +
    '</div><p class="pill' +
    (r == 'imposteur' ? '' : ' x') +
    '">' +
    t('ir_' + r) +
    '</p><h2>' +
    t('ir_' + r) +
    '</h2><p class="tg">' +
    t('ird_' + r) +
    '</p><div class="rgoal"><h4>' +
    icon('target') +
    ' ' +
    t('rv_goal') +
    '</h4><p>' +
    t('irg_' + r).replace('{n}', String(rule('imp_tasks'))) +
    '</p></div>' +
    others +
    '</div><div class="rgo"><button class="red cta">' +
    t('letsgo') +
    '</button></div></div>';
  e.style.display = 'block';
  e.scrollTop = 0;
  e.querySelector<HTMLButtonElement>('.cta').onclick = () => (e.style.display = 'none');
  e.t = setTimeout(() => (e.style.display = 'none'), 30000);
}


// ---------- Ce que le serveur me dit de la partie (rôle, recharge, objectifs, qui est proche…) ----------
let infoAt = 0;
let infoBusy = false;
let traceLayer: any;

export async function impLoop() {
  if (!isImp() || state.G.status != 'running') return;
  const fast = state.imp?.trace || (state.imp?.near?.length && state.imp.cd <= 0);
  if (infoBusy || document.hidden || Date.now() - infoAt < (fast ? 1000 : 2000)) return;
  infoBusy = true;
  infoAt = Date.now();
  try {
    const { data } = await sb.rpc('imp_info', { p_game: state.gid });
    if (!data) return;
    const first = !state.imp;
    state.imp = data;
    if (first && state.me.alive) impReveal();
    drawTrace();
    impDockUI();
  } finally {
    infoBusy = false;
  }
}

/** Le détective voit un point pendant 10 s */
function drawTrace() {
  const tr = state.imp?.trace;
  if (!tr || tr.lat == null) {
    traceLayer?.remove();
    traceLayer = null;
    return;
  }
  if (!traceLayer) traceLayer = L.layerGroup().addTo(state.gm);
  traceLayer.clearLayers();
  L.circle([tr.lat, tr.lng], { radius: 25, color: COLORS.detective, fillOpacity: 0.3, interactive: false }).addTo(traceLayer);
  L.circleMarker([tr.lat, tr.lng], { radius: 8, color: '#fff', fillColor: COLORS.detective, fillOpacity: 1, interactive: false })
    .bindTooltip(esc(tr.name) + ' · ' + tr.left + ' s', { permanent: true, direction: 'top' })
    .addTo(traceLayer);
}

// ---------- Les boutons d'action ----------
export function impDockUI() {
  const box = $('impdock');
  const i = state.imp;
  if (!isImp() || !i || !state.me.alive || state.G.paused_at) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'flex';
  const b: string[] = [];
  const btn = (id: string, ic: string, label: string, cls = '', sub = '') =>
    '<button class="ia ' + cls + '" onclick="' + id + '">' + icon(ic) + '<span>' + esc(label) + '</span>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</button>';
  if (i.irole == 'imposteur') {
    const wait = i.grace > 0 ? i.grace : i.cd;
    b.push(btn('impPick(\'kill\')', 'skull', t('i_kill'), wait > 0 ? 'wait' : i.near.length ? 'hot' : '', wait > 0 ? wait + ' s' : i.near.length ? i.near.length + ' ' + t('i_near') : ''));
  }
  if (i.irole == 'espion') b.push(btn('impPick(\'spy\')', 'eye-off', t('i_spy'), i.spy ? '' : 'wait', i.spy ? '' : t('used')));
  if (i.irole == 'detective')
    b.push(btn('impPick(\'det\')', 'search', t('i_det'), i.det_cd > 0 || !i.dead_list.length ? 'wait' : '', i.det_cd > 0 ? i.det_cd + ' s' : ''));
  if (i.bodies.length) b.push(btn('impPick(\'report\')', 'alert', t('i_report'), 'hot', String(i.bodies.length)));
  b.push(btn('impEmergency()', 'alarm', t('i_meet'), i.emergency ? '' : 'wait', i.emergency ? '' : t('used')));
  put(box, b.join(''));
}

type Pick = 'kill' | 'spy' | 'det' | 'report';
/** Ouvre la liste des joueurs concernés par l'action (qui éliminer, qui espionner, quel corps signaler…) */
export function impPick(kind: Pick) {
  const i = state.imp;
  if (!i) return;
  let list: { id: string; name: string }[] = [],
    title = '',
    act = '',
    note = '';
  if (kind == 'kill') {
    if (i.grace > 0) return toast(t('i_early').replace('{n}', i.grace), 2500, 'alert');
    if (i.cd > 0) return toast(t('i_cd').replace('{n}', i.cd), 2500, 'alert');
    list = i.near;
    title = t('i_kill');
    act = 'impKill';
    note = list.length ? t('i_kill_d') : t('i_nobody');
  } else if (kind == 'spy') {
    if (!i.spy) return toast(t('i_spy_used'), 2500, 'alert');
    list = i.alive_list;
    title = t('i_spy');
    act = 'impSpy';
    note = t('i_spy_d');
  } else if (kind == 'det') {
    if (i.det_cd > 0) return toast(t('i_cd').replace('{n}', i.det_cd), 2500, 'alert');
    list = i.dead_list;
    title = t('i_det');
    act = 'impDetect';
    note = list.length ? t('i_det_d') : t('i_nobody_dead');
  } else {
    list = i.bodies;
    title = t('i_report');
    act = 'impReport';
    note = t('i_report_d');
  }
  if (kind == 'kill' && !list.length) return toast(t('i_nobody'), 2500, 'alert');
  $('impsheet').innerHTML =
    '<div class="box"><button class="x" onclick="closeSheet()" aria-label="✕">✕</button><h2>' +
    icon(kind == 'kill' ? 'skull' : kind == 'report' ? 'alert' : 'search') +
    '<span>' +
    esc(title) +
    '</span></h2><p class="note">' +
    esc(note) +
    '</p><div class="plist">' +
    list.map((p) => '<button onclick="' + act + '(\'' + p.id + '\')">' + icon('solo') + esc(p.name) + '</button>').join('') +
    '</div></div>';
  openSheet('impsheet');
}

const FAIL: Record<string, string> = {
  far: 'i_far',
  cooldown: 'i_cd0',
  early: 'i_early0',
  paused: 'i_paused',
  invalid: 'i_invalid',
  used: 'i_used',
  busy: 'i_busy',
  late: 'i_invalid',
};
const failText = (f: string) => t(FAIL[f] || 'i_invalid');

export async function impKill(id: string) {
  closeSheet();
  const { data, error } = await sb.rpc('imp_kill', { p_game: state.gid, p_target: id });
  if (error || !data) return toast(error?.message || '?', 3000, 'alert');
  if (data.fail) return toast(failText(data.fail), 3000, 'alert');
  buzz([120, 60, 200]);
  sound('found');
  toast(t('i_killed').replace('{n}', String(data.cd)), 3500, 'skull');
  infoAt = 0;
  impLoop();
}

export async function impSpy(id: string) {
  closeSheet();
  const { data } = await sb.rpc('imp_spy', { p_game: state.gid, p_target: id });
  if (!data || data.fail) return toast(failText(data?.fail), 3000, 'alert');
  sound('power');
  banner(data.name, data.irole == 'imposteur' ? 'skull' : 'users', data.irole == 'imposteur' ? 'danger' : 'win', t('i_spy_res') + ' ' + t('ir_' + data.irole));
  infoAt = 0;
  impLoop();
}

export async function impDetect(id: string) {
  closeSheet();
  const { data } = await sb.rpc('imp_detect', { p_game: state.gid, p_victim: id });
  if (!data || data.fail) return toast(failText(data?.fail), 3000, 'alert');
  sound('power');
  toast(t('i_det_go'), 3500, 'search');
  infoAt = 0;
  impLoop();
}

export async function impReport(id: string) {
  closeSheet();
  await callMeeting('report', id);
}
export const impEmergency = () => {
  if (!state.imp?.emergency) return toast(t('i_used'), 2500, 'alert');
  if (confirm(t('i_meet_ask'))) callMeeting('emergency');
};

export async function callMeeting(kind: 'emergency' | 'report', victim?: string) {
  const { data, error } = await sb.rpc('call_meeting', { p_game: state.gid, p_kind: kind, p_victim: victim || null });
  if (error || !data) return toast(error?.message || '?', 3000, 'alert');
  if (data.fail) return toast(failText(data.fail), 3000, 'alert');
  buzz([200, 80, 200]);
  sound('zone');
  meetPoke();
}

// ---------- Réunion et vote ----------
let meetAt = 0;
let meetBusy = false;
let shownResult = '';
let resultUntil = 0;

/** Un changement est arrivé (réunion lancée ou terminée) : on regarde tout de suite */
export function meetPoke() {
  meetAt = 0;
  meetLoop();
}

export async function meetLoop() {
  if (!isImp() || state.G.status != 'running') return;
  const open = !!state.G.paused_at || !!state.meet?.active;
  if (!open && Date.now() > resultUntil && !state.meet?.last) return meetHide();
  if (meetBusy || Date.now() - meetAt < (open ? 1000 : 2500)) return;
  meetBusy = true;
  meetAt = Date.now();
  try {
    const { data } = await sb.rpc('meeting_state', { p_game: state.gid });
    if (!data) return;
    state.meet = data;
    if (data.active) meetUI(data);
    else if (data.last && data.last.id != shownResult && data.last.left > 0) {
      shownResult = data.last.id;
      resultUntil = Date.now() + Math.min(14, data.last.left) * 1000;
      meetResult(data.last.result);
      sound('zone');
      buzz([150, 80, 150]);
      sb.from('players').select().eq('game_id', state.gid).then(() => 0);
    } else if (Date.now() > resultUntil) meetHide();
  } finally {
    meetBusy = false;
  }
}

function meetHide() {
  const e = $('meet');
  if (e.style.display != 'none') e.style.display = 'none';
  document.body.classList.remove('meeting');
}
const mmss = (s: number) => Math.floor(s / 60) + ':' + String(Math.max(0, Math.round(s) % 60)).padStart(2, '0');

function meetUI(m: any) {
  const e = $('meet'),
    talk = m.phase == 'talk',
    left = talk ? m.talk_left : m.vote_left;
  document.body.classList.add('meeting');
  closeSheet();
  $('reveal').style.display = 'none';
  const key = [m.id, m.phase, m.voted_me, m.my_vote, m.voted.length, m.players.length, state.LG].join();
  if (e._k !== key) {
    e._k = key;
    const mine = m.my_vote;
    const rows = m.players
      .map((p) => {
        const voted = m.voted.includes(p.id),
          me = p.id == state.me.id;
        return (
          '<div class="mp' +
          (mine == p.id ? ' mine' : '') +
          '"><i class="face">' +
          icon('solo') +
          '</i><span>' +
          esc(p.name) +
          (me ? ' <small>(' + t('you') + ')</small>' : '') +
          '</span>' +
          (voted ? '<em class="vd">' + icon('check') + t('i_voted') + '</em>' : '') +
          (!talk && m.can_vote && !m.voted_me
            ? '<button class="red sm" ' + (me ? 'disabled' : '') + ' onclick="castVote(\'' + p.id + '\')">' + t('i_vote') + '</button>'
            : '') +
          '</div>'
        );
      })
      .join('');
    e.innerHTML =
      '<div class="mbox"><h2>' +
      icon(m.kind == 'report' ? 'alert' : 'alarm') +
      '<span>' +
      esc(m.kind == 'report' ? t('i_reported').replace('{n}', m.victim || '?') : t('i_emergency').replace('{n}', m.caller || '?')) +
      '</span></h2><div class="mph ' +
      m.phase +
      '"><b>' +
      t(talk ? 'i_talk' : 'i_votenow') +
      '</b><span class="mt"></span><div class="bar"><i></i></div></div><p class="note">' +
      t(talk ? 'i_talk_d' : m.can_vote ? (m.voted_me ? 'i_voted_d' : 'i_vote_d') : 'i_watch_d') +
      '</p><div class="mplist">' +
      rows +
      '</div>' +
      (!talk && m.can_vote && !m.voted_me ? '<button class="ghost cta" onclick="castVote(null)">' + icon('stop') + t('i_skip') + '</button>' : '') +
      (!talk && m.voted_me ? '<p class="note ok">' + (mine ? t('i_yourvote').replace('{n}', m.players.find((p) => p.id == mine)?.name || '?') : t('i_yourskip')) + '</p>' : '') +
      '</div>';
  }
  e.style.display = 'flex';
  const total = talk ? rule('imp_talk') || 60 : rule('imp_vote') || 45;
  e.querySelector('.mt').textContent = mmss(left);
  e.querySelector<HTMLElement>('.bar i').style.width = Math.max(0, Math.min(100, (100 * left) / total)) + '%';
}

export async function castVote(id: string | null) {
  const { data } = await sb.rpc('cast_vote', { p_game: state.gid, p_target: id });
  if (!data || data.fail) return toast(failText(data?.fail), 2500, 'alert');
  buzz(60);
  meetPoke();
}

/** Résultat du vote : qui est éliminé, son rôle (si l'hôte l'autorise), les votes */
function meetResult(r: any) {
  const e = $('meet');
  e._k = null;
  document.body.classList.add('meeting');
  const who = r.eject
    ? '<h3>' + t('i_ejected').replace('{n}', esc(r.name)) + '</h3>' +
      (r.reveal && r.irole
        ? '<p class="rolebig" style="--c:' + COLORS[r.irole] + '">' + icon(r.irole == 'imposteur' ? 'skull' : 'users') + t('ir_' + r.irole) + '</p>'
        : '<p class="note">' + t('i_norole') + '</p>')
    : '<h3>' + t(r.tie ? 'i_tie' : 'i_novotes') + '</h3><p class="note">' + t('i_nobody_out') + '</p>';
  const tally =
    (r.tally || []).map((x) => '<div class="tl"><span>' + esc(x.name) + '</span><b>' + x.n + '</b></div>').join('') +
    (r.skips ? '<div class="tl"><span>' + t('i_skip') + '</span><b>' + r.skips + '</b></div>' : '');
  e.innerHTML =
    '<div class="mbox res"><h2>' + icon('flag') + '<span>' + t('i_result') + '</span></h2>' + who + '<div class="tally">' + tally + '</div>' +
    '<button class="cta red" onclick="meetClose()">' + t('i_continue') + '</button></div>';
  e.style.display = 'flex';
}
export function meetClose() {
  resultUntil = 0;
  meetHide();
}

// ---------- Faux objectifs de l'imposteur : il fait semblant ----------
export function fakeMissionsUI() {
  const e = $('mis');
  if (e._h && e._k == 'fake') return;
  e._k = 'fake';
  e._h = null;
  const names = ['terminal', 'wires', 'scan', 'hold'];
  e.innerHTML =
    '<p class="note">' +
    t('i_fake_d') +
    '</p>' +
    names
      .map(
        (n) =>
          '<div class="mc fake"><div class="mh"><span class="badge solo">' +
          icon('solo') +
          '</span><b>' +
          t('g_' + n) +
          '</b></div><div class="bar"><i></i></div><button class="act" onclick="fakeTask(this)">' +
          icon('bolt') +
          t('i_fake') +
          '</button></div>',
      )
      .join('');
}
export function fakeTask(b: HTMLButtonElement) {
  const bar = b.parentElement.querySelector<HTMLElement>('.bar i');
  b.disabled = true;
  bar.style.transition = 'width 7s linear';
  bar.style.width = '100%';
  setTimeout(() => {
    bar.style.transition = 'none';
    bar.style.width = '0';
    b.disabled = false;
  }, 7500);
}

// ---------- Fin de partie : tous les rôles sont révélés ----------
let endRoles: Record<string, string> | null = null;

export async function endImposter(first: boolean) {
  const G = state.G;
  if (!endRoles) {
    const { data } = await sb.from('roles').select().eq('game_id', state.gid);
    endRoles = Object.fromEntries((data || []).map((r) => [r.player_id, r.irole]));
  }
  const role = (id: string) => endRoles[id] || 'civil',
    mine = role(state.me.id),
    winner = G.winner as string | null,
    watching = state.me.role == 'spectator',
    won = !!winner && !watching && (winner == 'imposteur') == (mine == 'imposteur'),
    t0 = Date.parse(G.started_at),
    t1 = Date.parse(G.ended_at),
    players = state.P.filter((p) => p.role != 'spectator' && !p.spec),
    imps = players.filter((p) => role(p.id) == 'imposteur');
  $('verdict').textContent = t(!winner ? 'stopped' : watching ? (winner == 'civil' ? 'i_win_civil' : 'i_win_imp') : won ? 'victory' : 'defeat');
  $('end').classList.toggle('lost', !won && !watching);
  $('end').classList.toggle('team-hunter', winner == 'imposteur');
  $('end').classList.toggle('team-hider', winner == 'civil');
  put($('win'), esc(!winner ? t('nowinner') : t(winner == 'civil' ? 'i_win_civil' : 'i_win_imp')) + (winner ? '<small>' + esc(t('i_win_' + winner + '_d')) + '</small>' : ''));
  put(
    $('stats'),
    [
      [mm((t1 - t0) / 1000), 'duration'],
      [players.reduce((a, p) => a + (role(p.id) == 'imposteur' ? 0 : Math.min(p.missions, rule('imp_tasks') || 3)), 0), 'mis'],
      [players.reduce((a, p) => a + (p.kills || 0), 0), 'kills'],
      [imps.length, 'i_imps'],
    ]
      .map(([v, k]) => '<div><b>' + v + '</b><small>' + t(k as string) + '</small></div>')
      .join(''),
  );
  put($('best'), icon('skull') + ' ' + t('i_imps') + ' : <b>' + (imps.map((p) => esc(p.name)).join(', ') || '-') + '</b>');
  put(
    $('rank'),
    '<tr><th>#</th><th></th><th>' + t('surv') + '</th><th>' + t('kills') + '</th><th>' + t('mis') + '</th><th>' + t('pts') + '</th></tr>' +
      [...players]
        .sort((a, b) => +(role(b.id) == 'imposteur') - +(role(a.id) == 'imposteur') || b.score - a.score)
        .map(
          (p, i) =>
            '<tr><td>' + (i + 1) + '</td><td>' + esc(p.name) + '<small>' + t('ir_' + role(p.id)) + ' · ' +
            t(p.alive ? 'survived' : 'r_' + (p.out_reason || 'found')) + '</small></td><td>' + (p.alive ? '✔' : '✖') +
            '</td><td>' + (p.kills || '–') + '</td><td>' + p.missions + '</td><td>' + p.score + '</td></tr>',
        )
        .join(''),
  );
  const host = G.host == state.uid,
    b = $('again');
  b.disabled = !host && !G.next_code;
  put(b, icon('play') + '<span>' + t(G.next_code ? 'joinagain' : host ? 'again' : 'waithost') + '</span>');
  if (first) {
    fx3d.celebrate(won);
    sound(won ? 'win' : 'lose');
    buzz(won ? [100, 60, 100, 60, 300] : 400);
  }
}
