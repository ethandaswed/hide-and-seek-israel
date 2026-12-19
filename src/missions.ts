// Missions à activer sur place (mini-jeux de moins de 30 s) et missions d'équipe. Le serveur vérifie tout.
import { $, dist, esc, fmt, icon, mm, put, sb, t, toast } from './core';
import { rule } from './config';
import { banner, buzz, fx, sound } from './fx';
import { getHint, load } from './game';
import { state } from './state';
import { bearing } from './ui';
import { zone } from './zone';
import type { LatLng } from './types';

// Les nouvelles récompenses (temps, invisible, libération) ont leurs propres libellés
const rewT = (r: string) => t(['time', 'invis', 'free'].includes(r) ? 'rew_' + r : r);
export const MI = { terminal: 'hack', scan: 'scanall', chest: 'confine', wires: 'tripwire', hold: 'flag' };
export const CI = { together: 'users', split: 'target', hold: 'flag', code: 'key' };
export const near = (p: LatLng) =>
  state.pos && dist(state.pos.lat, state.pos.lng, p.lat, p.lng) <= (state.G.mission_dist || 25) + Math.min(state.pos.acc || 0, rule('gps_tol') || 25);
export const diff = () => (rule('diff') == 'easy' ? 1 : rule('diff') == 'hard' ? 3 : 2);
export const howFar = (p: LatLng) => (state.pos ? fmt(dist(state.pos.lat, state.pos.lng, p.lat, p.lng)) : t(state.sharing ? 'gpswait' : 'gpsneed'));

let arrivedAt = ''; // mission déjà annoncée comme « arrivée »
let teamWonAt = 0;

/** Une seule annonce, que la nouvelle vienne du serveur ou de notre propre action */
export function teamWin() {
  if (Date.now() - teamWonAt < 8000) return;
  teamWonAt = Date.now();
  banner(t('b_team'), 'users', 'team', t('coopreward'));
  fx('check');
  sound('win');
  buzz([80, 60, 160]);
}

export function missions(z) {
  const n = Date.now();
  if (rule('missions') === false) {
    state.MS = state.CO = null;
    state.msLayer?.remove();
    put($('mis'), '');
    put($('coop'), '');
    $('mis')._k = $('coop')._k = null;
    return;
  }
  if (n - state.lastMs > (state.MS?.phase == z.slot ? 8000 : 2000)) {
    state.lastMs = n;
    sb.rpc('mission_get', { p_game: state.gid }).then(({ data }) => {
      if (!data) return;
      if (state.MS?.phase != data.phase) {
        closeGame();
        state.sel = -1;
        if (!data.none) {
          toast(t('newmission'), 3000, 'solo');
          $('misb').classList.add('new');
        }
      }
      state.MS = data;
      drawMissions();
    });
  }
  // L'état de la mission d'équipe vient du serveur : tout le monde voit le même
  if (n - state.lastCo > (state.CO && !state.CO.done ? 3000 : 5000)) {
    state.lastCo = n;
    sb.rpc('coop_get', { p_game: state.gid }).then(({ data }) => {
      const fresh = data && state.CO?.phase != data.phase,
        justDone = data?.done && state.CO?.phase == data.phase && !state.CO.done;
      state.CO = data;
      drawMissions();
      if (fresh) {
        toast(t('newcoop'), 3500, 'users');
        $('misb').classList.add('new');
      }
      if (justDone) teamWin();
    });
  }
  missionUI(z);
  coopUI();
}

/** La mission solo que le joueur regarde : celle où il est arrivé, sinon celle qu'il a choisie, sinon la plus proche */
export function selMission() {
  const open = state.MS && !state.MS.none && state.MS.list ? state.MS.list.filter((x) => !x.done) : [];
  if (!open.length) return null;
  const spot = (x) => x.pts[x.step],
    far = (x) => (state.pos ? dist(state.pos.lat, state.pos.lng, spot(x).lat, spot(x).lng) : 0),
    here = open.find((x) => near(spot(x)));
  if (here) return here;
  let pick = open.find((x) => x.idx === state.sel);
  if (!pick) {
    pick = [...open].sort((p, q) => far(p) - far(q))[0];
    state.sel = pick.idx;
  }
  return pick;
}

/** Le joueur choisit une mission, sur la carte ou dans la liste */
export function pick(idx: number) {
  state.sel = idx;
  drawMissions();
  missionUI(zone());
}

export function drawMissions() {
  if (!state.gm) return;
  if (state.msLayer) state.msLayer.remove();
  state.msLayer = L.layerGroup().addTo(state.gm);
  const spot = (p, color, label, who, extra = '', onPick?: () => void, ic?: string) => {
    L.circle([p.lat, p.lng], { radius: state.G.mission_dist || 25, color, weight: extra ? 4 : 3, fillOpacity: extra ? 0.28 : 0.12 }).addTo(state.msLayer);
    const mk = L.marker([p.lat, p.lng], {
      interactive: !!onPick,
      icon: L.divIcon({
        className: 'spot ' + who + ' ' + extra,
        html: '<b style="background:' + color + '">' + icon(ic || (who == 'solo' ? 'solo' : 'users')) + label + '</b>',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      }),
    }).addTo(state.msLayer);
    if (onPick) mk.on('click', onPick);
  };
  if (state.MS && !state.MS.none && state.MS.phase == zone().slot) {
    const cur = selMission(),
      many = state.MS.list.length > 1;
    state.MS.list
      .filter((x) => !x.done)
      .forEach((x) => {
        const on = cur?.idx === x.idx;
        spot(x.pts[x.step], on ? '#ffd23e' : '#b79a2e', many ? x.idx + 1 : x.pts.length > 1 ? x.step + 1 : '', 'solo', on ? 'sel' : 'dim', () => pick(x.idx), MI[x.type]);
      });
  }
  if (state.CO && !state.CO.done && state.CO.phase == zone().slot)
    state.CO.pts.forEach((p, i) => spot(p, '#a56bff', state.CO.pts.length > 1 ? 'AB'[i] : '', 'team'));
}

/** Flèche, distance et barre qui se remplit en approchant */
function approach(el: HTMLElement, p: LatLng) {
  const d = state.pos ? dist(state.pos.lat, state.pos.lng, p.lat, p.lng) : null,
    from = Math.max(el.from || 0, d || 0, 60);
  if (d != null) el.from = from;
  el.querySelector('.mdist b').textContent = howFar(p);
  el.querySelector<HTMLElement>('.mdist i').style.transform = d == null ? '' : 'rotate(' + bearing(state.pos, p) + 'deg)';
  el.querySelector<HTMLElement>('.bar i').style.width = d == null ? '0%' : near(p) ? '100%' : Math.max(4, 100 * (1 - d / from)) + '%';
}

// La carte est créée une fois par étape ; seules la distance et la disponibilité changent ensuite
export function missionUI(z) {
  const el = $('mis'),
    MS = state.MS;
  if (!MS || MS.phase != z.slot) {
    put(el, '<div class="mc done">' + icon('flag') + '<span>' + t('nomission') + '</span></div>');
    el._k = null;
    return;
  }
  if (MS.none) {
    put(el, '<div class="mc done">' + icon('check') + '<span>' + t('nomore') + '</span></div>');
    el._k = null;
    return;
  }
  const list: any[] = MS.list || [],
    m = selMission();
  if (!m) {
    if (el._k !== 'alldone') {
      el._k = 'alldone';
      el.innerHTML = '<div class="mc done">' + icon('check') + '<span>' + t('done') + ' · ' + t('nextm') + ' <b class="mt"></b></span></div>';
    }
    el.querySelector('.mt').textContent = mm(z.mnext);
    return;
  }
  const key = [MS.phase, m.idx, m.step, m.skips, state.LG, list.map((x) => x.idx + ':' + (x.done ? 1 : 0) + ':' + x.step).join('|'), m.pts[m.step].lat].join();
  if (el._k !== key) {
    el._k = key;
    el._h = null;
    el.from = 0;
    const p = m.pts[m.step],
      chips =
        list.length > 1
          ? '<div class="mlist">' +
            list
              .map(
                (x) =>
                  '<button class="mchip' + (x.idx == m.idx ? ' on' : '') + (x.done ? ' done' : '') + '" data-i="' + x.idx + '">' +
                  icon(x.done ? 'check' : MI[x.type] || 'solo') + '<span>' + (x.idx + 1) + '</span><em></em></button>',
              )
              .join('') +
            '</div><p class="pickm">' + t('pickm') + '</p>'
          : '';
    el.innerHTML =
      chips +
      '<div class="mc"><div class="mh"><span class="badge solo">' +
      icon(MI[m.type] || 'solo') +
      '</span><b>' +
      t('g_' + m.type) +
      '</b><span class="rew">' +
      icon('show') +
      rewT(m.rew) +
      '</span><span class="mt"></span></div><p>' +
      t('x_' + m.type) +
      '</p><div class="mdist"><i aria-hidden="true">⬆</i><b></b></div><div class="bar"><i></i></div>' +
      '<button class="red act">' +
      icon('bolt') +
      t('activateobj') +
      '</button><div class="mf"><small class="md"></small>' +
      (m.skips ? '<button class="link mskip">' + t('unreachable') + ' (' + m.skips + ')</button>' : '') +
      '</div><small class="safe">' +
      esc(state.me.name) +
      ' · ' +
      t(p.safe ? 'safeorg' : 'msafe') +
      '</small></div>';
    el.querySelector<HTMLButtonElement>('.act')?.addEventListener('click', activate);
    el.querySelector<HTMLButtonElement>('.mskip')?.addEventListener('click', skipMission);
    el.querySelectorAll<HTMLButtonElement>('.mchip').forEach((b) => b.addEventListener('click', () => pick(+b.dataset.i)));
  }
  el.querySelector('.mt').textContent = mm(z.mnext);
  // distance à chaque mission, dans la liste
  el.querySelectorAll<HTMLElement>('.mchip').forEach((b) => {
    const x = list.find((q) => q.idx == +b.dataset.i);
    b.querySelector('em').textContent = x && !x.done && state.pos ? fmt(dist(state.pos.lat, state.pos.lng, x.pts[x.step].lat, x.pts[x.step].lng)) : '';
  });
  const spot = m.pts[m.step],
    ok = near(spot),
    card = el.querySelector<HTMLElement>('.mc');
  approach(card, spot);
  card.querySelector<HTMLElement>('.act').style.display = ok ? '' : 'none';
  card.querySelector<HTMLElement>('.mdist').style.display = ok ? 'none' : '';
  card.querySelector('.md').textContent = ok ? t('onspot') : t('goclose');
  // Arrivée sur le point : notification claire, une fois
  const id = state.gid + ':' + MS.phase + ':' + m.idx + ':' + m.step;
  if (ok && arrivedAt != id) {
    arrivedAt = id;
    banner(t('b_arrived'), 'check', 'win', t('b_tap'));
    sound('point');
    buzz([80, 50, 80]);
  }
}

export async function skipMission() {
  const cur = selMission();
  if (!cur) return;
  const { data, error } = await sb.rpc('mission_skip', { p_game: state.gid, p_idx: cur.idx });
  if (error || !data || data.fail) return toast(t(data?.fail || 'noskip'), 3000, 'alert');
  state.MS.list = state.MS.list.map((x) => (x.idx == data.idx ? data : x));
  drawMissions();
  toast(t('newpoint'), 3000, 'pin');
}

// ---------- Mini-jeux ----------
export function closeGame() {
  state.mgStop?.();
  state.mgStop = null;
  $('mg').style.display = 'none';
}

export async function activate() {
  const cur = selMission();
  if (!cur) return;
  state.mgIdx = cur.idx;
  const { data, error } = await sb.rpc('mission_start', { p_game: state.gid, p_idx: cur.idx });
  if (error || !data) return;
  if (data.fail) return toast(t(data.fail), 3000, 'alert');
  buzz(60);
  openGame(data);
}

export async function finish(answer: string) {
  const { data, error } = await sb.rpc('mission_finish', { p_game: state.gid, p_answer: answer, p_idx: state.mgIdx });
  closeGame();
  if (error || !data) return;
  if (data.fail) return toast(t(data.fail), 3500, 'alert');
  const mine = state.MS.list.find((x) => x.idx == state.mgIdx);
  if (data.step != null) {
    mine.step = data.step;
    drawMissions();
    return toast(t('nextstep') + ' ' + (data.step + 1) + '/' + mine.pts.length, 3000, 'pin');
  }
  mine.done = true;
  state.sel = -1; // la mission suivante : la plus proche
  drawMissions();
  fx('check');
  banner(t('b_mission'), 'check', 'win', t('reward') + ' : ' + rewT(data.rew));
  sound('win');
  toast(t('done') + ' ' + rewT(data.rew) + (state.G.extract ? ' · ' + t('newclue') : ''), 4000, 'solo');
  state.lastX = 0;
  buzz([80, 60, 160]);
  if (data.rew == 'hint') getHint();
  load();
}

const WIRE_COLORS = ['#ff3b55', '#2f9bff', '#3dff9a', '#ffd23e', '#ff7bd5'];

export function openGame(d) {
  closeGame();
  const body = $('mgbody');
  $('mg').style.display = 'flex';
  $('mgtitle').textContent = t('g_' + d.type);
  const games = {
    // Retenir un code, puis le retaper
    terminal() {
      body.innerHTML = '<p>' + t('h_terminal') + '</p><div class="big code">' + d.code + '</div>';
      const timer = setTimeout(
        () => {
          let typed = '';
          body.innerHTML =
            '<div class="big code">' +
            '·'.repeat(d.code.length) +
            '</div><div class="pad">' +
            [1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0].map((k) => '<button>' + k + '</button>').join('') +
            '</div>';
          body.querySelector<HTMLElement>('.pad').onclick = (e) => {
            const k = (e.target as HTMLElement).closest('button')?.textContent;
            if (!k) return;
            typed = k == '⌫' ? typed.slice(0, -1) : typed + k;
            body.querySelector('.code').textContent = (typed + '·····').slice(0, d.code.length);
            if (typed.length == d.code.length) finish(typed);
          };
        },
        [4000, 3000, 2500][diff() - 1],
      );
      state.mgStop = () => clearTimeout(timer);
    },
    // Garder le doigt appuyé
    scan() {
      body.innerHTML = '<p>' + t('h_scan') + '</p><button class="hold" style="--p:0">' + icon('scanall') + '</button>';
      const b = body.querySelector<HTMLButtonElement>('.hold');
      let from = 0,
        id: number;
      const step = () => {
        const s = (Date.now() - from) / (1000 * diff() + 2200);
        b.style.setProperty('--p', String(Math.min(100, s * 100)));
        if (s >= 1) {
          from = 0;
          return finish(null);
        }
        id = requestAnimationFrame(step);
      };
      const stop = () => {
        cancelAnimationFrame(id);
        from = 0;
        b.style.setProperty('--p', '0');
      };
      b.onpointerdown = (e) => {
        e.preventDefault();
        b.setPointerCapture?.(e.pointerId);
        from = Date.now();
        step();
      };
      b.onpointerup = b.onpointercancel = stop;
      b.oncontextmenu = (e) => e.preventDefault();
      state.mgStop = stop;
    },
    // Appuyer au bon moment
    chest() {
      let wins = 0,
        x = 0,
        id: number,
        zonex = 0.6;
      const t0 = performance.now(),
        goalWins = diff() + 1;
      body.innerHTML =
        '<p>' +
        t('h_chest') +
        '</p><div class="lockbar"><i class="ok"></i><i class="cur"></i></div><p class="locks">' +
        '○'.repeat(goalWins) +
        '</p><button class="red cta">' +
        t('pick') +
        '</button>';
      const okz = body.querySelector<HTMLElement>('.ok'),
        c = body.querySelector<HTMLElement>('.cur'),
        place = () => {
          zonex = 0.1 + Math.random() * 0.65;
          okz.style.left = zonex * 100 + '%';
        };
      place();
      const step = (ms: number) => {
        const s = (ms - t0) / ([1100, 950, 800][diff() - 1] - wins * 80);
        x = Math.abs((s % 2) - 1);
        c.style.left = x * 97 + '%';
        id = requestAnimationFrame(step);
      };
      id = requestAnimationFrame(step);
      body.querySelector<HTMLButtonElement>('.cta').onclick = () => {
        if (x >= zonex - 0.02 && x <= zonex + 0.24) {
          wins++;
          sound('point');
          buzz(60);
          place();
        } else {
          wins = 0;
          buzz([40, 40, 40]);
        }
        body.querySelector('.locks').textContent = '●'.repeat(wins) + '○'.repeat(Math.max(0, goalWins - wins));
        if (wins == goalWins) {
          cancelAnimationFrame(id);
          setTimeout(() => finish(null), 400);
        }
      };
      state.mgStop = () => cancelAnimationFrame(id);
    },
    // Relier chaque fil à la prise de la même couleur
    wires() {
      const right: number[] = d.wires,
        n = right.length,
        link: number[] = []; // link[couleur] = prise de droite
      let sel = -1;
      body.innerHTML =
        '<p>' +
        t('h_wires') +
        '</p><div class="wires">' +
        right
          .map(
            (c, k) =>
              '<button data-l="' +
              k +
              '" style="--w:' +
              WIRE_COLORS[k] +
              '" aria-label="' +
              (k + 1) +
              '"></button><button data-r="' +
              k +
              '" style="--w:' +
              WIRE_COLORS[c] +
              '" aria-label="' +
              (c + 1) +
              '"></button>',
          )
          .join('') +
        '<svg></svg></div>';
      const box = body.querySelector<HTMLElement>('.wires'),
        mid = (b: HTMLElement, side: number) => [b.offsetLeft + (side ? 0 : b.offsetWidth), b.offsetTop + b.offsetHeight / 2];
      box.onclick = (e) => {
        const b = (e.target as HTMLElement).closest('button');
        if (!b) return;
        if (b.dataset.l != null) {
          if (b.classList.contains('linked')) return;
          box.querySelector('.sel')?.classList.remove('sel');
          b.classList.add('sel');
          sel = +b.dataset.l;
          return buzz(30);
        }
        const k = +b.dataset.r;
        if (sel < 0 || right[k] != sel) return buzz([40, 40, 40]);
        const from = box.querySelector<HTMLElement>('[data-l="' + sel + '"]');
        link[sel] = k;
        from.classList.remove('sel');
        from.classList.add('linked');
        b.classList.add('linked');
        const [x1, y1] = mid(from, 0),
          [x2, y2] = mid(b, 1),
          line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        for (const [a, v] of Object.entries({ x1, y1, x2, y2, stroke: WIRE_COLORS[sel] })) line.setAttribute(a, String(v));
        box.querySelector('svg').append(line);
        sel = -1;
        sound('point');
        buzz(60);
        if (Object.keys(link).length == n) setTimeout(() => finish(link.join('')), 350);
      };
      state.mgStop = () => (box.onclick = null);
    },
    // Rester sur place quelques secondes
    hold() {
      const need = 5 + 5 * diff();
      let s = need + 1;
      body.innerHTML = '<p>' + t('h_hold').replace('{n}', String(need)) + '</p><div class="big code">' + need + '</div>';
      const id = setInterval(() => {
        const cur = state.MS.list.find((x) => x.idx == state.mgIdx);
        if (!near(cur.pts[cur.step])) {
          closeGame();
          return toast(t('far'), 3000, 'alert');
        }
        s--;
        body.querySelector('.code').textContent = String(Math.max(0, s));
        if (s <= 0) {
          clearInterval(id);
          finish(null);
        }
      }, 1000);
      state.mgStop = () => clearInterval(id);
    },
  };
  games[d.type]?.();
}

// ---------- Missions d'équipe ----------
export async function coopAct(step: number, answer: string) {
  const { data, error } = await sb.rpc('coop_act', { p_game: state.gid, p_step: step, p_answer: answer });
  if (error || !data) return;
  if (data.fail) return toast(t(data.fail), 3000, 'alert');
  const was = state.CO?.done;
  state.CO = data;
  drawMissions();
  if (data.done && !was) {
    teamWin();
    load();
  }
}

export function coopUI() {
  const el = $('coop'),
    c = state.CO;
  if (!c || !state.me.alive || c.phase != zone().slot) {
    put(el, '');
    el._k = null;
    return;
  }
  const hold = c.type == 'hold',
    code = c.type == 'code';
  // La progression et la distance changent souvent : elles ne reconstruisent pas la carte
  const key = JSON.stringify([c.phase, c.done, c.people, c.need, c.arrived, c.lost, state.sharing, state.LG]);
  if (el._k !== key) {
    const typed = el.querySelector<HTMLInputElement>('.cin')?.value || '';
    el._k = key;
    el._h = null;
    const people = c.people
      .map((p) => {
        const did = p.did && c.type != 'hold',
          st = did ? 'co_done' : p.here ? 'co_here' : 'co_way';
        return (
          '<span class="' +
          (did ? 'did' : p.here ? 'here' : '') +
          '">' +
          (did ? icon('check') : p.here ? '●' : '○') +
          esc(p.name) +
          (p.me ? ' (' + t('youare') + ')' : '') +
          ' <small>' +
          t(st) +
          '</small></span>'
        );
      })
      .join('');
    const split = c.type == 'split',
      total = split ? 2 : c.need,
      count = code ? t('co_digits') : t(split ? 'co_points' : 'co_arrived').replace('{a}', String(Math.min(c.arrived, total))).replace('{n}', String(total));
    el.innerHTML =
      '<div class="co"><div class="mh"><span class="badge team">' +
      icon(CI[c.type]) +
      '</span><b>' +
      t('gc_' + c.type) +
      '</b><span class="rew">' +
      icon('show') +
      t('coopreward') +
      '</span></div>' +
      (c.done
        ? '<p class="ok">' + icon('check') + t('coopdone') + '</p>'
        : '<p>' +
          t(split && c.need < 2 ? 'c_split_solo' : 'c_' + c.type).replace('{n}', String(c.need)) +
          '</p><p class="cnt">' +
          count +
          '</p>' +
          (code ? '' : '<div class="bar"><i style="width:' + (hold ? 100 * c.progress : (100 * Math.min(c.arrived, total)) / total) + '%"></i></div>') +
          (c.digit != null ? '<p class="digit">' + t('yourdigit') + ' <b>' + c.digit + '</b> (' + c.pos + '/' + c.len + ')</p>' : '') +
          (c.lost || []).map((l) => '<p class="digit">' + t('co_lost').replace('{p}', l.pos).replace('{d}', l.digit) + '</p>').join('') +
          '<div class="who2">' +
          people +
          '</div>' +
          (code
            ? '<div class="join"><input class="cin" inputmode="numeric" maxlength="' +
              c.len +
              '" placeholder="' +
              '0'.repeat(c.len) +
              '"><button class="red sm cgo" data-s="0">' +
              t('coopsend') +
              '</button></div>'
            : '') +
          '<small class="cd"></small>' +
          (state.sharing ? '' : '<p class="note">' + t('co_share') + '</p>') +
          '<small class="safe">' +
          t(c.pts.every((p) => p.safe) ? 'safeorg' : 'msafe') +
          '</small>') +
      '</div>';
    const input = el.querySelector<HTMLInputElement>('.cin');
    if (input) input.value = typed;
    el.querySelector('.cgo')?.addEventListener('click', () => coopAct(0, input.value || null));
  }
  if (c.done) return;
  if (hold) el.querySelector<HTMLElement>('.bar i').style.width = 100 * c.progress + '%';
  const go = el.querySelector<HTMLButtonElement>('.cgo');
  if (go) go.disabled = !near(c.pts[0]);
  el.querySelector('.cd').textContent = c.pts.map((p, i) => (c.pts.length > 1 ? 'AB'[i] + ' : ' : '') + howFar(p)).join(' · ');
}
