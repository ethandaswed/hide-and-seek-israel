import { $, dist, fmt, icon, map, mm, now, put, sb, t, toast, until } from './core';
import { condition } from './heroes';
import { ERR, fx, load } from './game';
import { state } from './state';
// Surveillance de la Sentinelle : points enregistrés, une seule caméra active à la fois.

export const rows = async (table) => (await sb.from(table).select().eq('game_id', state.gid)).data || [];

// ---------- En partie ----------
export const isSentry = () => state.G.mode == 'powers' && state.me.hero == 'sentinelle';
export async function loadSentry() {
  state.POINTS = isSentry() ? await rows('sentry_points') : [];
  state.POINTS.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  drawSentry();
}
export function drawSentry() {
  if (!state.gm) return;
  state.sentryLayer?.remove();
  state.sentryLayer = L.layerGroup().addTo(state.gm);
  state.POINTS.forEach((p, i) =>
    L.marker([p.lat, p.lng], {
      icon: L.divIcon({ className: 'gm pt', html: '<b>' + (i + 1) + '</b>', iconSize: [30, 30], iconAnchor: [15, 15] }),
    })
      .bindTooltip(t('point') + ' ' + (i + 1))
      .addTo(state.sentryLayer),
  );
}
export const myCam = () =>
  state.TRAPS.find((x) => x.owner == state.me.id && (x.kind == 'camera' || x.kind == 'alarm') && until(x.expires_at) > 0);

// Fenêtre de caméra : radar des détections autour de l'objectif
export function radar(v) {
  const dots = (v.blips || [])
    .map(
      (b) =>
        '<circle class="blip" cx="' +
        (50 + (b.x / v.r) * 44).toFixed(1) +
        '" cy="' +
        (50 - (b.y / v.r) * 44).toFixed(1) +
        '" r="3.5"/>',
    )
    .join('');
  return (
    '<div class="feed"><svg viewBox="0 0 100 100" role="img" aria-label="' +
    t('camview') +
    '"><g class="rings"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="31"/><circle cx="50" cy="50" r="15"/><path d="M50 4v92M4 50h92"/></g><path class="beam" d="M50 50 50 4A46 46 0 0 1 82 17z"/>' +
    dots +
    '</svg><span class="rec">● ' +
    mm(until(v.until)) +
    '</span><b>' +
    (v.count ? v.count + ' ' + t('near') : t('nobody')) +
    '</b></div>'
  );
}

export async function openTool() {
  if (state.G.status != 'running') return;
  state.tool = { view: null };
  $('tool').style.display = 'flex';
  $('toolbody')._h = null;
  clearInterval(state.toolTimer);
  await loadSentry();
  await refreshTool();
  state.toolTimer = setInterval(refreshTool, 2500);
  $('toolmap').style.display = 'block';
  if (!state.toolMap) state.toolMap = map('toolmap', { zoomControl: false, attributionControl: false });
  setTimeout(() => {
    state.toolMap.invalidateSize();
    drawToolMap(true);
  }, 80);
}
export function closeTool() {
  state.tool = null;
  clearInterval(state.toolTimer);
  $('tool').style.display = 'none';
}
export async function refreshTool() {
  if (!state.tool) return;
  if (state.G.status != 'running' || !state.me.alive) return closeTool();
  const { data } = await sb.rpc('sentry_view', { p_game: state.gid });
  if (!state.tool) return;
  state.tool.view = data;
  toolUI();
}
export function drawToolMap(fit?) {
  if (!state.toolMap || !state.tool) return;
  if (state.toolLayer) state.toolLayer.remove();
  state.toolLayer = L.layerGroup().addTo(state.toolMap);
  const all = [];
  state.POINTS.forEach((p, i) => {
    all.push([p.lat, p.lng]);
    L.marker([p.lat, p.lng], {
      icon: L.divIcon({
        className: 'gm pt' + (state.tool.view?.point == p.id ? ' live' : ''),
        html: '<b>' + (i + 1) + '</b>',
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      }),
    })
      .on('click', () => camOn(p.id))
      .addTo(state.toolLayer);
    if (state.tool.view?.point == p.id)
      L.circle([p.lat, p.lng], { radius: state.tool.view.r, color: '#00d4ff', fillOpacity: 0.15 }).addTo(state.toolLayer);
  });
  if (state.pos) {
    all.push([state.pos.lat, state.pos.lng]);
    L.circleMarker([state.pos.lat, state.pos.lng], { radius: 7, color: '#fff', fillColor: '#2a8cff', fillOpacity: 1 }).addTo(
      state.toolLayer,
    );
  }
  if (fit)
    all.length > 1
      ? state.toolMap.fitBounds(all, { padding: [30, 30], maxZoom: 17 })
      : state.toolMap.setView(all[0] || [state.G.lat, state.G.lng], 16);
}
export function toolUI() {
  if (!state.tool) return;
  const max = state.G.cam_points || 3,
    wait = until(state.me.cam_ready_at),
    v = state.tool.view;
  const h =
    '<h2>' +
    icon('camera') +
    ' ' +
    t('sentry') +
    '</h2><p class="hint">' +
    t('points') +
    ' : <b>' +
    state.POINTS.length +
    '/' +
    max +
    '</b> · ' +
    t('left2') +
    ' ' +
    (max - state.POINTS.length) +
    '</p>' +
    '<button class="red" onclick="addPoint()"' +
    (state.POINTS.length >= max ? ' disabled' : '') +
    '>' +
    icon('pin') +
    t('addpoint') +
    '</button>' +
    (v ? radar(v) : '<p class="off">' + t(until(state.me.hack_until) > 0 ? 'e_hack' : 'camoff') + '</p>') +
    state.POINTS.map((p, i) => {
      const on = v?.point == p.id;
      return (
        '<div class="gi' +
        (on ? ' on' : '') +
        '"><b class="n">' +
        (i + 1) +
        '</b><span>' +
        t('point') +
        ' ' +
        (i + 1) +
        '<small>' +
        (state.pos ? fmt(dist(state.pos.lat, state.pos.lng, p.lat, p.lng)) : '') +
        (on ? ' · ' + t('watching') : '') +
        '</small></span>' +
        (on
          ? '<button class="chip hunter" onclick="camOff()">' + t('camstop') + '</button>'
          : '<button class="chip" onclick="camOn(\'' +
            p.id +
            '\')"' +
            (wait > 0 ? ' disabled' : '') +
            '>' +
            (wait > 0 ? mm(wait) : t('camstart')) +
            '</button>') +
        '</div>'
      );
    }).join('') +
    '<p class="hint">' +
    condition('camera') +
    '</p>';
  put($('toolbody'), h);
  drawToolMap();
}
export const toolFail = (data, error) => {
  if (error) {
    toast(t(ERR[error.message] || error.message), 4000, 'alert');
    return true;
  }
  if (data?.fail) {
    toast(t(data.fail), 4000, 'alert');
    return true;
  }
  return false;
};
export async function addPoint() {
  const { data, error } = await sb.rpc('sentry_add', { p_game: state.gid });
  if (toolFail(data, error)) return;
  toast(t('pointsaved'), 3000, 'pin');
  navigator.vibrate?.(60);
  await loadSentry();
  refreshTool();
  drawToolMap(true);
}
export async function camOn(id) {
  const { data, error } = await sb.rpc('sentry_on', { p_game: state.gid, p_point: id });
  if (toolFail(data, error)) return;
  state.me.cam_ready_at = new Date(now() + (state.G.cam_cooldown || 60) * 1000).toISOString();
  fx('camera');
  toast(t('camon'), 3000, 'camera');
  await load();
  refreshTool();
}
export async function camOff() {
  await sb.rpc('sentry_off', { p_game: state.gid });
  toast(t('camoffmsg'), 3000, 'camera');
  await load();
  refreshTool();
}
