import { $, dist, icon, mm, put, sb, t, toast } from './core';
import { rule } from './config';
import { banner, buzz, fx, sound } from './fx';
import { load } from './game';
import { T } from './i18n';
import { state } from './state';
// Détection des chasseurs, discrétion des fugitifs, mode Extraction.
// Le serveur décide de tout : ici on affiche seulement ce qu'il autorise ce joueur à savoir.

// ---------- Détection : réservée aux chasseurs, sans position ni direction ----------

let hbTimer: any,
  hbLvl = 0;
/** Le cœur bat de plus en plus vite quand un fugitif est proche : son, vibration et bords de l'écran qui pulsent */
export function heartbeat(lvl: number) {
  if (lvl == hbLvl) return;
  hbLvl = lvl;
  clearInterval(hbTimer);
  const g = $('game');
  g.dataset.hb = String(lvl);
  if (!lvl) return void g.classList.remove('beat');
  const beat = () => {
    if (state.cur != 'game' || !state.me?.alive || state.G?.status != 'running') return heartbeat(0);
    g.classList.remove('beat');
    void g.offsetWidth;
    g.classList.add('beat');
    if (rule('det_sound') !== false) sound('beat');
    if (rule('det_vib') !== false) buzz(lvl == 3 ? 70 : 40);
  };
  beat();
  hbTimer = setInterval(beat, [0, 1300, 900, 560][lvl]);
}

export function detectLoop(z) {
  const on = state.G.detect && state.me.role == 'hunter' && state.me.alive && z.el >= state.G.head_start_sec;
  if (!on) {
    heartbeat(0);
    state.detPeak = 0;
    put($('detect'), '');
    $('detect').className = '';
    $('game').classList.remove('threat');
    return;
  }
  if (Date.now() - state.lastDet > 2500) {
    state.lastDet = Date.now();
    sb.rpc('detect', { p_game: state.gid }).then(({ data, error }) => {
      if (!error && data && state.me.role == 'hunter') onDetect(data);
    });
  }
}
export function onDetect(d) {
  const lvl = d.level || 0,
    e = $('detect');
  // Anti-spam : on ne prévient que si la menace monte, ou si elle dure depuis 30 s
  if (lvl && (lvl > state.detPeak || Date.now() - state.detAt > (rule('det_every') || 30) * 1000)) {
    state.detPeak = lvl;
    state.detAt = Date.now();
    if (rule('det_notif') !== false && (lvl == 3 || $('toast').style.display != 'flex'))
      toast(t('det' + lvl), 3500, 'target');
    if (rule('det_sound') !== false) sound('near' + lvl);
    if (rule('det_vib') !== false) buzz([[80], [160, 80, 160], [400, 100, 400, 100, 600]][lvl - 1]);
  } else if (lvl < state.detPeak && Date.now() - state.detAt > 15000) state.detPeak = lvl;
  e.className = 'l' + lvl;
  $('game').classList.toggle('threat', lvl == 3);
  heartbeat(lvl);
  put(
    e,
    lvl
      ? '<i class="ping"></i><div><b>' +
          t('det' + lvl) +
          '</b><small>' +
          (d.count != null ? d.count + ' ' + t(d.count > 1 ? 'fugm' : 'fug1') + ' · ' : '') +
          t('threat') +
          ' : ' +
          t('lvl' + lvl) +
          '</small></div>'
      : '<i class="ping"></i><div><small>' + t(d.off ? 'detoff' : 'detnone') + '</small></div>',
  );
}

// ---------- Discrétion : chaque mission réduit la distance à laquelle on est détecté ----------
export const detR = (m) =>
  rule('disc') === false
    ? state.G.det_r
    : Math.min(
        state.G.det_r,
        Math.max(
          rule('det_min') || 25,
          Math.round(
            state.G.det_r * (1 - ((rule('disc_step') || 20) / 100) * Math.floor(Math.max(0, m) / (rule('disc_every') || 1))),
          ),
        ),
      );

export function discretionUI() {
  const e = $('disc');
  if (!state.G.detect || rule('disc') === false || state.me.role != 'hider' || !state.me.alive) {
    put(e, '');
    return;
  }
  const every = rule('disc_every') || 1,
    max = Math.max(0, Math.ceil((state.G.det_r - (rule('det_min') || 25)) / ((state.G.det_r * (rule('disc_step') || 20)) / 100))),
    m = state.me.missions + (state.me.bonus || 0),
    l = Math.min(max, Math.floor(Math.max(0, m) / every));
  if (state.prevM != null && m > state.prevM && detR(m) < detR(state.prevM))
    setTimeout(() => {
      toast(t('discup').replace('{m}', detR(m)), 5000, 'eye-off');
      fx('eye-off');
    }, 2500);
  state.prevM = m;
  put(
    e,
    '<div class="disc"><div class="mh">' +
      icon('eye-off') +
      '<b>' +
      t('discretion') +
      ' ' +
      l +
      '/' +
      max +
      '</b><span class="rew">' +
      detR(m) +
      ' m</span></div><div class="bar"><i style="width:' +
      (max ? (100 * l) / max : 0) +
      '%"></i></div><small>' +
      state.me.missions +
      ' ' +
      t('mdone') +
      ' · ' +
      (l < max ? t('nextup') + ' ' + detR((l + 1) * every) + ' m' : t('maxdisc')) +
      '</small></div>',
  );
}

// ---------- Mode Extraction ----------
// Les rendez-vous de la partie : apparition, suppressions des faux points, révélation
export function xEvents() {
  const c = state.G.cfg || {},
    a = (c.x_points_at || 12) * 60,
    d = (c.x_drop_at || 20) * 60,
    r = (c.x_reveal_at || 25) * 60,
    n = c.x_fakes || 2;
  const drops = [];
  for (let i = 0; i < n - 1; i++) drops.push([Math.round(d + ((r - d) * i) / (n - 1)), 'xn_drop']);
  return [[a, 'xn_points'], ...drops, [r, 'xn_reveal'], [state.G.duration_min * 60, 'xn_end']];
}

export function xLoop(z) {
  if (!state.G.extract) {
    put($('xpanel'), '');
    put($('xalert'), '');
    return;
  }
  if (Date.now() - state.lastX > (state.X?.try ? 1000 : 2500)) {
    state.lastX = Date.now();
    sb.rpc('x_sync', { p_game: state.gid }).then(({ data, error }) => {
      if (!error && data) onX(data);
    });
  }
  const ev = xEvents(),
    [at, label] = ev.find(([s]) => z.el < s) || ev[ev.length - 1];
  $('nxl').textContent = t(label);
  $('nx2').textContent = mm(at - z.el);
  $('nx2').parentElement.classList.toggle('soon', at - z.el <= 30);
  xPanel();
}
export function onX(d) {
  const was = state.X;
  state.X = d;
  if (state.xPhase != null && d.phase == state.xPhase && d.phase < 3 && was && d.points.length < was.points.length) {
    banner(t('xe_drop'), 'alert', 'danger');
    sound('gone');
    buzz([300, 100, 300]);
  }
  if (state.xPhase != null && d.phase > state.xPhase) {
    banner(t(['', 'xe_points', 'xe_drop', 'xe_reveal'][d.phase]), d.phase == 2 ? 'alert' : 'exit');
    sound(d.phase == 2 ? 'gone' : 'point');
    buzz([300, 100, 300]);
  }
  state.xPhase = d.phase;
  d.points.forEach((p) => (state.xAll[p.id] = p));
  drawExits();
  if (state.me.role == 'hunter') {
    const n = d.trying || 0;
    if (n > state.xTrying && Date.now() - state.xAlertAt > 8000) {
      state.xAlertAt = Date.now();
      banner(t(n > 1 ? 'xa_many' : 'xa_one'), 'alert', 'danger');
      sound('alert');
      buzz([500, 150, 500, 150, 500]);
    }
    state.xTrying = n;
    put(
      $('xalert'),
      n
        ? '<div class="xa">' +
            icon('alert') +
            '<div><b>' +
            t(n > 1 ? 'xa_many' : 'xa_one') +
            '</b><small>' +
            n +
            ' ' +
            t(n > 1 ? 'fugm' : 'fug1') +
            '</small></div></div>'
        : '',
    );
  }
  if (d.broke) toast(t('xbroke'), 4000, 'alert');
  if (d.done && was && !was.done) {
    fx('exit');
    sound('win');
    fx3d.celebrate(true);
    load();
  }
  xPanel();
}

// Les points ont tous la même apparence ; le vrai n'est mis en avant que quand il reste seul
export function drawExits() {
  if (!state.gm) return;
  state.xLayer ||= L.layerGroup().addTo(state.gm);
  const ids = state.X.points.map((p) => p.id);
  for (const id in state.xMarks)
    if (!ids.includes(id)) {
      const m = state.xMarks[id];
      delete state.xMarks[id];
      m.c.remove();
      m.m.getElement()?.classList.add('gone');
      setTimeout(() => m.m.remove(), 900);
    }
  for (const p of state.X.points) {
    if (!state.xMarks[p.id])
      state.xMarks[p.id] = {
        c: L.circle([p.lat, p.lng], {
          radius: rule('x_dist') || 25,
          color: '#ff9d00',
          weight: 3,
          fillOpacity: 0.2,
          interactive: false,
        }).addTo(state.xLayer),
        m: L.marker([p.lat, p.lng], {
          interactive: false,
          zIndexOffset: 500,
          icon: L.divIcon({
            className: 'xm',
            html: '<b>' + icon('exit') + p.id + '</b>',
            iconSize: [44, 44],
            iconAnchor: [22, 22],
          }),
        }).addTo(state.xLayer),
      };
    state.xMarks[p.id].m.getElement()?.classList.toggle('real', state.X.phase == 3);
  }
}

// Ce que les indices du joueur permettent d'écarter
export function ruledOut(p) {
  const all = Object.values(state.xAll),
    three = all.length == (rule('x_fakes') || 2) + 1,
    far = (q) => dist(q.lat, q.lng, state.G.lat, state.G.lng);
  return state.X.clues.some((c) => {
    const yes = c.v == 'true';
    if (c.k == 'ns') return (p.lat > state.G.lat ? 'n' : 's') != c.v;
    if (c.k == 'ew') return (p.lng > state.G.lng ? 'e' : 'w') != c.v;
    if (c.k == 'dist') return Math.abs(far(p) - c.v) > (rule('clue_level') == 'hard' ? 55 : 30);
    if (c.k == 'not') return p.id == c.v;
    if (!three) return false;
    if (c.k == 'north') return p.lat >= Math.max(...all.map((q) => q.lat)) != yes;
    if (c.k == 'east') return p.lng >= Math.max(...all.map((q) => q.lng)) != yes;
    return all.every((q) => far(p) <= far(q)) != yes;
  });
}
export const clueText = (c) => (T['cl_' + c.k + '_' + c.v] ? t('cl_' + c.k + '_' + c.v) : t('cl_' + c.k).replace('{v}', c.v));

// Le panneau n'est reconstruit que si son contenu change : le bouton reste sous le doigt
export function xPanel() {
  const e = $('xpanel');
  if (!state.G.extract || !state.X || state.me.role != 'hider') {
    put(e, '');
    e._k = null;
    return;
  }
  if (!state.me.alive) {
    put(e, state.X.done ? '<div class="xp ok">' + icon('exit') + '<b>' + t('youescaped') + '</b></div>' : '');
    e._k = null;
    return;
  }
  const key = JSON.stringify([state.X.phase, state.X.clues, state.X.here, !!state.X.try, state.X.points.map((p) => p.id), state.LG, state.G.cfg]);
  if (e._k !== key) {
    e._k = key;
    e._h = null;
    const pts = state.X.phase
      ? ['A', 'B', 'C', 'D', 'E']
          .slice(0, (rule('x_fakes') || 2) + 1)
          .map((id) => {
            const p = state.X.points.find((q) => q.id == id),
              out = p && ruledOut(p);
            return (
              '<span class="' +
              (!p ? 'del' : state.X.phase == 3 ? 'real' : out ? 'out' : '') +
              '">' +
              id +
              '<small>' +
              t(!p ? 'x_del' : state.X.phase == 3 ? 'x_real' : out ? 'x_out' : 'x_maybe') +
              '</small></span>'
            );
          })
          .join('')
      : '';
    e.innerHTML =
      '<div class="xp"><div class="mh">' +
      icon('exit') +
      '<b>' +
      t('m_x') +
      '</b><span class="rew">' +
      state.X.clues.length +
      '/' +
      (rule('clue_max') ?? 7) +
      ' ' +
      t('clues') +
      '</span></div>' +
      (state.X.phase ? '<div class="xpts">' + pts + '</div>' : '<p>' + t('x_nopoint') + '</p>') +
      '<ul>' +
      state.X.clues.map((c) => '<li>' + icon(c.shared ? 'users' : 'solo') + clueText(c) + '</li>').join('') +
      '</ul>' +
      '<small class="md">' +
      Math.max(0, (rule('clue_max') ?? 7) - state.X.clues.length) +
      ' ' +
      t('x_unknown') +
      ' · ' +
      t('x_how') +
      '</small>' +
      (state.X.try
        ? '<div class="bar big2"><i></i></div><p class="xl"></p>'
        : state.X.here
          ? '<button class="red act xgo">' + icon('exit') + t('x_start') + '</button><p class="xl"></p>'
          : '') +
      '</div>';
    e.querySelector<HTMLInputElement>('.xgo')?.addEventListener('click', xStart);
  }
  if (state.X.try) {
    e.querySelector<HTMLInputElement>('.bar i').style.width = Math.min(100, state.X.try.progress * 100) + '%';
    e.querySelector<HTMLInputElement>('.xl').textContent = state.X.try.paused
      ? t('xpaused')
      : state.X.try.short
        ? t('xshort').replace('{n}', state.X.try.short)
        : Math.ceil((1 - state.X.try.progress) * state.X.try.need) + ' s · ' + state.X.present + ' ' + t('inzone');
  } else if (state.X.here) e.querySelector<HTMLInputElement>('.xl').textContent = state.X.present + ' ' + t('inzone');
}
export async function xStart() {
  const { data, error } = await sb.rpc('x_start', { p_game: state.gid });
  if (error) return toast(t(error.message), 4000, 'alert');
  if (data.fail) return toast(t(data.fail), 4000, 'alert');
  toast(t('x_going'), 3000, 'exit');
  sound('point');
  buzz(100);
  state.lastX = 0;
}

