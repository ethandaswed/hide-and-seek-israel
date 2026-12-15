import { $, CD, CH, ad, an, icon, show, t } from '../core';
import { pic } from '../heroes';
import { CITIES } from '../setup';
import { state } from '../state';
// « Découvrir le jeu » : lecteur de la présentation (scènes, voix, sous-titres, commandes) et informations affichées par-dessus l'animation.
// Chargé seulement quand on l'ouvre. Utilise les textes et les personnages du jeu (globales : t, LG, CH, an, ad, pic, icon…).
import { SCENES, PW } from './demo-script';
import { VOICE } from './demo-voice';
import { createAudio } from './demo-audio';
import { RULES, NEED, F, LABELS } from './demo-rules';

const U = {
  head: ['Découvrir le jeu', 'Discover the game', 'גלו את המשחק'],
  close: ['Fermer', 'Close', 'סגור'],
  start: ['Lancer avec le son', 'Start with sound', 'התחלה עם קול'],
  mute: ['Regarder sans le son', 'Watch without sound', 'צפייה ללא קול'],
  info: [
    'Environ 6 minutes · voix en français, sous-titres',
    'About 6 minutes · French voice-over, subtitles',
    'כ-6 דקות · קריינות בצרפתית, כתוביות',
  ],
  replay: ['Recommencer', 'Restart', 'מהתחלה'],
  prev: ['Scène précédente', 'Previous scene', 'הסצנה הקודמת'],
  next: ['Scène suivante', 'Next scene', 'הסצנה הבאה'],
  play: ['Lecture', 'Play', 'נגן'],
  pause: ['Pause', 'Pause', 'השהה'],
  sound: ['Son', 'Sound', 'קול'],
  set: ['Réglages', 'Settings', 'הגדרות'],
  voice: ['Voix', 'Voice', 'קריינות'],
  music: ['Musique', 'Music', 'מוזיקה'],
  sfx: ['Effets', 'Effects', 'אפקטים'],
  subs: ['Sous-titres', 'Subtitles', 'כתוביות'],
  quality: ['Graphismes', 'Graphics', 'גרפיקה'],
  qauto: ['Automatique', 'Automatic', 'אוטומטי'],
  qhigh: ['Détaillés', 'Detailed', 'מפורט'],
  qlow: ['Simplifiés (téléphone lent)', 'Simple (slow phone)', 'פשוט (טלפון איטי)'],
  scene: ['Scène', 'Scene', 'סצנה'],
  voiceby: ['Voix de synthèse Kokoro', 'Kokoro synthetic voice', 'קול סינתטי Kokoro'],
  confirm: ['Confirmer la zone', 'Confirm the area', 'אשר את האזור'],
  confirmed: ['Zone confirmée', 'Area confirmed', 'האזור אושר'],
  radius: ['Rayon', 'Radius', 'רדיוס'],
  code: ['Code de la partie', 'Game code', 'קוד המשחק'],
  joined: ['joueurs sur le terrain', 'players on the field', 'שחקנים בשטח'],
  hunter: ['Chasseurs', 'Hunters', 'ציידים'],
  hider: ['Joueurs cachés', 'Hiders', 'מסתתרים'],
  hunter1: ['Chasseur', 'Hunter', 'צייד'],
  hider1: ['Caché', 'Hider', 'מסתתר'],
  found: ['Joueur trouvé', 'Player found', 'שחקן נמצא'],
  nearby: ['Un fugitif est à proximité', 'A fugitive is nearby', 'נמלט בקרבת מקום'],
  head_: ['Avance pour se cacher', 'Head start to hide', 'זמן להסתתר'],
  exit: ['Mode Extraction : le vrai point de sortie', 'Extraction mode: the real exit point', 'מצב חילוץ: נקודת היציאה האמיתית'],
  reserved: ['Réservé', 'Taken', 'תפוס'],
  you: ['Toi', 'You', 'אתה'],
  free: ['Libre', 'Free', 'פנוי'],
  drawn: ['Tiré au sort', 'Random draw', 'הגרלה'],
  surv: ['Surveillance', 'Surveillance', 'מעקב'],
  points: ['Points', 'Points', 'נקודות'],
  point: ['Point', 'Point', 'נקודה'],
  save: ['Enregistrer un point ici', 'Save a point here', 'שמור נקודה כאן'],
  max: ['3 points (4 si l’organisateur le choisit)', '3 points (4 if the organiser chooses)', '3 נקודות (4 אם המארגן בוחר)'],
  on: ['Activer', 'Activate', 'הפעל'],
  off: ['Désactiver', 'Turn off', 'כבה'],
  one: ['Une seule caméra active à la fois', 'Only one active camera at a time', 'מצלמה פעילה אחת בכל פעם'],
  range: [
    'Portée 50 m · 5 min · 1 min avant une nouvelle activation',
    '50 m range · 5 min · 1 min before the next activation',
    'טווח 50 מ׳ · 5 דק׳ · דקה לפני הפעלה נוספת',
  ],
  intruder: ['Un Fugitif est entré dans ta Caméra !', 'A Fugitive entered your Camera!', 'נמלט נכנס למצלמה שלך!'],
  camoff: ['Caméra coupée', 'Camera off', 'המצלמה כבויה'],
  newm: ['Nouvelle mission', 'New mission', 'משימה חדשה'],
  there: ['Tu es sur place', 'You are there', 'הגעת'],
  act: ['Activer l’objectif', 'Activate the objective', 'הפעל את היעד'],
  done: ['Mission réussie !', 'Mission complete!', 'המשימה הושלמה!'],
  detect: ['Distance de détection', 'Detection distance', 'מרחק גילוי'],
  team: ['Mission d’équipe', 'Team mission', 'משימה קבוצתית'],
  ok: ['validé', 'done', 'אושר'],
  wait: ['en route', 'on the way', 'בדרך'],
  teamok: ['Mission d’équipe réussie !', 'Team mission complete!', 'המשימה הקבוצתית הושלמה!'],
  next_: ['Prochaine zone', 'Next area', 'האזור הבא'],
  shrunk: ['La zone rétrécit !', 'The area shrinks!', 'האזור מתכווץ!'],
  out: ['Hors de la zone', 'Outside the area', 'מחוץ לאזור'],
  back: ['De retour dans la zone', 'Back inside', 'חזרתם לאזור'],
  penalty: ['Élimination par défaut · pénalité réglable', 'Elimination by default · adjustable penalty', 'הדחה כברירת מחדל · ניתן לשינוי'],
  adj: [
    '4 min par défaut · réglable · zone fixe en Extraction',
    '4 min by default · adjustable · fixed area in Extraction',
    '4 דק׳ כברירת מחדל · ניתן לשינוי · אזור קבוע בחילוץ',
  ],
  two: ['Deux pouvoirs par rôle', 'Two powers per role', 'שני כוחות לכל תפקיד'],
  reload: ['Recharge', 'Cooldown', 'טעינה'],
  ult: ['Ultime · 1 fois par partie', 'Ultimate · once per game', 'אולטימטיבי · פעם אחת'],
  mode: ['Mode Personnages et pouvoirs', 'Characters and powers mode', 'מצב דמויות וכוחות'],
  sample: ['Exemple de fin de partie', 'Example of a game result', 'דוגמה לסיום משחק'],
  dur: ['Durée', 'Duration', 'משך'],
  mis: ['Missions accomplies', 'Missions done', 'משימות'],
  fnd: ['Cachés retrouvés', 'Hiders found', 'נמצאו'],
  zo: ['Sortis de zone', 'Left the area', 'יצאו מהאזור'],
  ready: ['Prêt à jouer à Hide & Seek Israel ?', 'Ready to play Hide & Seek Israel?', 'מוכנים לשחק ב-Hide & Seek Israel?'],
  playnow: ['Jouer maintenant', 'Play now', 'שחקו עכשיו'],
  join: ['Rejoindre une partie', 'Join a game', 'הצטרפות למשחק'],
};
const L = (k) => U[k][state.LG];
const KEYS = Object.keys(CH);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ramp = (x, a, b) => clamp((x - a) / (b - a));
const tm = (s) => Math.floor(Math.max(0, s) / 60) + ':' + String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0');
const chip = (txt, cls = '') => '<span class="dchip ' + cls + '">' + txt + '</span>';
const card = (html, cls = '') => '<div class="dcard ' + cls + '">' + html + '</div>';
const title = (ic, txt) => '<h3>' + icon(ic) + ' ' + txt + '</h3>';
const Fr = (k) => F[k][state.LG];
const secs = (d) => (d < 60 ? d + ' s' : Math.floor(d / 60) + ' min' + (d % 60 ? ' ' + (d % 60) : ''));
const SFXOF = {
  camera: 'camera',
  alarm: 'camera',
  confine: 'shrink',
  hijack: 'glitch',
  lock: 'lock',
  scanall: 'radar',
  jam: 'glitch',
  silence: 'shield',
  drone: 'radar',
  track: 'radar',
  spy: 'lock',
  disconnect: 'glitch',
  scare: 'power',
  hack: 'glitch',
  echo: 'radar',
  sprint: 'whoosh',
  battue: 'boom',
  decoy: 'power',
  show: 'success',
  cordon: 'laser',
  tripwire: 'laser',
  chain: 'boom',
  purge: 'heal',
  pierce: 'shing',
  dome: 'shield',
  revive: 'heal',
  emp: 'boom',
  recharge: 'heal',
  prints: 'radar',
  sabotage: 'glitch',
  flare: 'firework',
  blackout: 'boom',
};

// Rangée des dix portraits : pour aller directement à un personnage
const heads = (on, at) =>
  '<nav class="dheads">' +
  KEYS.map(
    (k) =>
      '<button type="button" data-at="' +
      at(k).toFixed(2) +
      '" class="' +
      (k == on ? 'on' : '') +
      '" style="--c:' +
      CH[k].c +
      '" aria-label="' +
      CH[k].n +
      '" title="' +
      CH[k].n +
      '"><img src="' +
      pic(k) +
      '" alt=""></button>',
  ).join('') +
  '</nav>';
const charAt = (c) => (k) => c[1 + KEYS.indexOf(k)] - 0.2;
const powerAt = (c) => (k) => c[2 + PW.findIndex((p) => p[0] == k)] - 0.15;

// Scène des pouvoirs : quel personnage, quel pouvoir, à quel moment
function powerState(x, c, dur) {
  if (x < c[2] - 0.2) return null;
  let n = 0;
  for (let i = 0; i < PW.length; i++) if (x >= c[2 + i] - 0.2) n = i;
  const [k, r] = PW[n],
    start = c[2 + n] - 0.2,
    len = ((n + 1 < PW.length ? c[3 + n] - 0.2 : dur) - start) / 2;
  const slot = x - start >= len ? 1 : 0,
    t_ = Math.max(0, x - start - slot * len),
    role = r == 'x' ? 'x' : 'h',
    a = CH[k][role][slot];
  return { n, k, r, role, slot, a, t: t_, p: clamp((t_ - 0.6) / (len - 1)), len, label: an(a).toUpperCase() };
}

// ---------- Ce qui s'affiche par-dessus chaque scène : (temps, débuts des répliques) => HTML ----------
// Le HTML n'est remplacé que s'il change : les animations CSS ne repartent pas à chaque image.
const OV = {
  intro: (x, c) =>
    x < c[0]
      ? ''
      : '<div class="dhero"><b>' + SCENES[0].title[state.LG] + '</b>' + (x > c[1] ? '<span>' + SCENES[0].text[state.LG] + '</span>' : '') + '</div>',
  zone(x, c) {
    if (x < c[1])
      return card(
        title('pin', SCENES[1].title[state.LG]) +
          '<div class="dchips">' +
          CITIES.slice(0, 5)
            .map((v, i) => chip(v[state.LG == 2 ? 1 : 0], i == 0 && x > c[0] + 1.6 ? 'on tap' : ''))
            .join('') +
          '</div>',
      );
    if (x < c[3]) {
      const r = Math.round((800 - 300 * ramp(x, c[1] + 2.2, c[1] + 3.6)) / 50) * 50,
        ok = x > c[2] - 0.5;
      return card(
        '<div class="drow"><span>' +
          L('radius') +
          '</span><b>' +
          r +
          ' m</b></div><div class="dbar red"><i style="width:' +
          (r - 200) / 28 +
          '%"></i></div><div class="dbtn ' +
          (ok ? 'ok' : '') +
          '">' +
          (ok ? icon('check') + ' ' + L('confirmed') : L('confirm')) +
          '</div>' +
          (x > c[2] ? '<small>' + t('zonesafe') + '</small>' : ''),
      );
    }
    return card(
      '<small>' +
        L('code') +
        '</small><div class="dcode">K7M2QX</div><div class="drow"><span>' +
        L('joined') +
        '</span><b>' +
        Math.round(clamp((x - c[3] - 0.3) / 0.35 + 1, 0, 6)) +
        '</b></div>',
    );
  },
  chars(x, c) {
    if (x < c[1] - 0.25)
      return card(
        '<h3 class="center">' + SCENES[2].text[state.LG] + '</h3><small class="center">' + L('mode') + '</small>' + heads('', charAt(c)),
      );
    if (x < c[11] - 0.1) {
      let i = 0;
      for (let k = 0; k < 10; k++) if (x >= c[1 + k] - 0.25) i = k;
      const k = KEYS[i],
        v = CH[k],
        list = (a) => '⟳ ' + an(a[0]) + ' · ★ ' + an(a[1]);
      return card(
        '<div class="dwho"><img src="' +
          pic(k) +
          '" alt=""><div><h3>' +
          v.n +
          '</h3><p>' +
          t('d_' + k) +
          '</p></div><em>' +
          (i + 1) +
          '/10</em></div><div class="dabil"><span class="h">' +
          L('hunter1') +
          '</span><b>' +
          list(v.h) +
          '</b><span class="x">' +
          L('hider1') +
          '</span><b>' +
          list(v.x) +
          '</b></div><div class="drow"><small>⟳ ' +
          Fr('type1') +
          ' · ★ ' +
          Fr('type2') +
          '</small><button type="button" class="dsee" data-see="' +
          k +
          '">' +
          Fr('see') +
          ' ›</button></div>' +
          heads(k, charAt(c)),
        'perso" style="--c:' + v.c,
      );
    }
    const draw = x - c[12],
      free = [0, 3, 5, 6, 8, 9],
      d = Math.min(draw, 3),
      at = draw > 0.2 ? free[Math.floor(d * (6 - d)) % free.length] : -1;
    return card(
      '<div class="dgrid">' +
        KEYS.map((k, i) => {
          const taken = [1, 2, 4, 7].includes(i),
            mine = i == 1;
          return (
            '<figure class="' +
            (taken ? 'taken' : '') +
            (mine ? ' mine' : '') +
            (at == i ? ' draw' : '') +
            '" style="--c:' +
            CH[k].c +
            '"><img src="' +
            pic(k) +
            '" alt=""><figcaption>' +
            (mine ? L('you') : at == i && draw >= 3 ? L('drawn') : taken ? L('reserved') : L('free')) +
            '</figcaption></figure>'
          );
        }).join('') +
        '</div>',
    );
  },
  roles(x, c) {
    if (x < c[1]) return '<div class="dhero"><b>' + SCENES[3].title[state.LG] + '</b></div>';
    if (x < c[3]) {
      const n = x < c[2] ? 0 : Math.floor(clamp((x - c[2] - 0.3) * 2.6, 0, 5));
      return card(
        title('target', L('hunter')) +
          '<p>' +
          SCENES[3].lines[1][state.LG] +
          '</p>' +
          (x > c[2]
            ? '<div class="ddigits">' +
              [...'48213'].map((d, i) => '<i>' + (i < n ? d : '') + '</i>').join('') +
              '</div><div class="dbtn ' +
              (n == 5 ? 'ok' : '') +
              '">' +
              L('found') +
              '</div>'
            : '') +
          (x > c[2] + 3.4 ? '<div class="dalert">' + icon('alert') + ' ' + L('nearby') + '</div>' : ''),
        'red',
      );
    }
    if (x < c[6])
      return card(
        title('eye-off', L('hider')) +
          '<p>' +
          SCENES[3].lines[4][state.LG] +
          '</p><div class="drow"><span>' +
          L('head_') +
          '</span><b>' +
          tm(90 - (x - c[3]) * 22) +
          '</b></div>' +
          (x > c[5] ? '<div class="dalert green">' + icon('flag') + ' ' + L('exit') + '</div>' : ''),
        'blue',
      );
    return card(
      '<div class="dwho"><img src="' +
        pic('sentinelle') +
        '" alt=""><div><h3>' +
        CH.sentinelle.n +
        '</h3><p>' +
        t('d_sentinelle') +
        '</p></div></div>',
      'perso" style="--c:' + CH.sentinelle.c,
    );
  },
  sentry(x, c) {
    const walk = [c[1] - 1.3, c[1] + 1, c[1] + 3.7],
      n = walk.filter((a) => x > a).length;
    if (x < c[2])
      return card(
        title('camera', L('surv')) +
          '<div class="drow"><span>' +
          L('points') +
          '</span><b>' +
          n +
          ' / 3</b></div><div class="dslots">' +
          [0, 1, 2].map((i) => '<i class="' + (i < n ? 'on' : '') + '">' + (i + 1) + '</i>').join('') +
          '<i class="extra">4</i></div><div class="dbtn ' +
          (walk.some((a) => x > a && x < a + 0.6) ? 'ok' : '') +
          '">' +
          icon('pin') +
          ' ' +
          L('save') +
          '</div><small>' +
          L('max') +
          '</small>',
      );
    const second = x > c[4] + 2.6,
      on = x > c[2] + 1 && !(x > c[4] + 1.4 && !second),
      live = on ? (second ? 2 : 0) : -1,
      hit = !second && on && x > c[3] + 1.8 && x < c[4] + 1.2;
    const dot = x > c[3] + 0.6 && x < c[4] + 1.4 && !second ? ramp(x, c[3] + 0.6, c[3] + 4) : -1;
    return card(
      '<div class="dsplit"><div class="dradar ' +
        (on ? '' : 'dead') +
        '"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="14"/><path d="M50 4v92M4 50h92"/>' +
        (on ? '<path class="beam" d="M50 50 50 4A46 46 0 0 1 82 17z"/>' : '') +
        (dot >= 0 && on
          ? '<circle class="blip" cx="' +
            (6 + Math.round(dot * 14) * 2.3).toFixed(0) +
            '" cy="' +
            (26 + Math.round(dot * 14) * 1.2).toFixed(0) +
            '" r="4.5"/>'
          : '') +
        '</svg></div><div class="dpoints">' +
        [0, 1, 2]
          .map(
            (i) =>
              '<div class="' +
              (live == i ? 'on' : '') +
              '"><span>' +
              L('point') +
              ' ' +
              (i + 1) +
              '</span><em>' +
              L(live == i ? 'off' : 'on') +
              '</em></div>',
          )
          .join('') +
        '</div></div>' +
        (hit
          ? '<div class="dalert">' + icon('alert') + ' ' + L('intruder') + '</div>'
          : !on && x > c[4]
            ? '<div class="dalert grey">' + L('camoff') + '</div>'
            : '') +
        (x > c[4] ? '<b class="dbig">' + L('one') + '</b>' : '<small>' + L('range') + '</small>'),
      'cyan',
    );
  },
  missions(x, c) {
    if (x < c[1]) return card(title('solo', L('newm')) + '<p>' + SCENES[5].lines[0][state.LG] + '</p>', 'gold');
    if (x < c[3] - 0.3) {
      const dist = Math.round((1 - ramp(x, c[1] + 0.4, c[2] - 0.2)) * 36) * 5,
        there = dist == 0,
        mg = x > c[2] + 1.2;
      const typed = Math.floor(clamp((x - c[2] - 2) * 3, 0, 4));
      return card(
        title('hack', t('solo') + ' — ' + t('g_terminal')) +
          (mg
            ? '<p>' +
              t('h_terminal') +
              '</p><div class="dcode">' +
              (x < c[2] + 2 ? '4815' : ('4815'.slice(0, typed) + '····').slice(0, 4)) +
              '</div>'
            : '<p>' +
              t('x_terminal') +
              '</p><div class="drow"><span>' +
              (there ? L('there') : t('goclose')) +
              '</span><b>' +
              dist +
              ' m</b></div>' +
              (there ? '<div class="dbtn ' + (x > c[2] + 0.7 ? 'ok' : '') + '">' + icon('bolt') + ' ' + L('act') + '</div>' : '')),
        'gold',
      );
    }
    if (x < c[4]) {
      const i = Math.floor(clamp((x - c[3]) / 0.85, 0, 4));
      return card(
        '<ul class="dlist">' +
          [
            ['hack', 'terminal'],
            ['search', 'loot'],
            ['spy', 'riddle'],
            ['confine', 'chest'],
            ['scanall', 'scan'],
          ]
            .map(([ic, k], j) => '<li class="' + (j == i ? 'on' : j < i ? 'seen' : '') + '">' + icon(ic) + ' ' + t('g_' + k) + '</li>')
            .join('') +
          '</ul>',
        'gold',
      );
    }
    const d = Math.round(100 - 20 * ramp(x, c[4] + 0.6, c[4] + 2.8));
    return card(
      '<div class="dalert green">' +
        icon('check') +
        ' ' +
        L('done') +
        ' +50 pts</div><div class="drow"><span>' +
        L('detect') +
        '</span><b>' +
        d +
        ' m</b></div><div class="dbar gold"><i style="width:' +
        d +
        '%"></i></div>',
      'gold',
    );
  },
  coop(x, c) {
    if (x >= c[3] - 0.1) return '<div class="dhero"><b>' + SCENES[6].text[state.LG] + '</b></div>';
    const got = [0, 1, 2].map((i) => x > c[1] + 1 + i * 0.9),
      n = got.filter(Boolean).length,
      hold = Math.round(30 * ramp(x, c[1] + 3, c[2] + 1.5)),
      done = x > c[2] + 1.5;
    const types = ['together', 'hold', 'split', 'code'],
      cur = 1;
    return card(
      title('users', L('team') + ' — ' + t('gc_hold')) +
        '<div class="dchips">' +
        types.map((k, i) => chip(t('gc_' + k), i == cur ? 'on' : '')).join('') +
        '</div><ul class="dteam">' +
        ['Noa', 'Yoni', 'Maya']
          .map(
            (p, i) =>
              '<li class="' +
              (got[i] ? 'on' : '') +
              '">' +
              (got[i] ? icon('check') : '○') +
              ' ' +
              p +
              ' — ' +
              L(got[i] ? 'ok' : 'wait') +
              '</li>',
          )
          .join('') +
        '</ul><div class="drow"><span>' +
        (n < 3 ? n + ' / 3' : hold + ' s / 30 s') +
        '</span></div><div class="dbar violet"><i style="width:' +
        Math.round((n / 3) * 40 + hold * 2) +
        '%"></i></div>' +
        (done ? '<div class="dalert green">' + L('teamok') + ' +60 pts</div>' : ''),
      'violet',
    );
  },
  shrink(x, c) {
    const left = 240 * (1 - ramp(x, c[0], c[1] + 1.8)),
      outside = x > c[1] + 2.8 && x < c[2] + 3.4;
    return card(
      '<div class="drow"><span>' +
        L('next_') +
        '</span><b class="dclock">' +
        tm(Math.ceil(left)) +
        '</b></div>' +
        (left <= 0 ? '<b class="dbig red">' + L('shrunk') + '</b>' : '<small>' + L('adj') + '</small>') +
        (outside
          ? '<div class="dalert">' + icon('alert') + ' ' + L('out') + ' · ' + tm(30 - (x - c[1] - 2.8) * 3) + '</div>'
          : x >= c[2] + 3.4
            ? '<div class="dalert green">' + icon('check') + ' ' + L('back') + '</div>'
            : '') +
        (x > c[3] ? '<small>' + L('penalty') + '</small>' : ''),
      'red',
    );
  },
  powers(x, c, pw) {
    if (!pw) return card(title('bolt', L('two')) + '<p>' + SCENES[8].lines[x < c[1] ? 0 : 1][state.LG] + '</p>' + heads('', powerAt(c)));
    const { k, a, slot, r } = pw,
      R = RULES[a],
      used = pw.t > 1.5;
    const need = [
      ...(R.n || []).map((n) => NEED[n][state.LG]),
      ...(pw.role == 'h' && r != 'hx' ? [Fr('hunt')] : []),
      a == 'purge' ? Fr('anyway') : Fr('hack'),
    ];
    const chips = [
      chip(slot ? '★ ' + Fr('type2') : '⟳ ' + (R.re ? Fr('reactivate') + ' ' + tm(R.re) : Fr('recharge') + ' ' + tm(CD[a] || 180)), 'on'),
      chip(R.d ? Fr('dur') + ' ' + secs(R.d) : Fr('now')),
    ];
    if (R.r) chips.push(chip(Fr('range') + ' ' + R.r + ' m'));
    return card(
      '<div class="dwho"><img src="' +
        pic(k) +
        '" alt=""><div><h3>' +
        an(a) +
        '</h3><p>' +
        CH[k].n +
        ' · ' +
        (r == 'hx' ? Fr('both') : L(pw.role == 'h' ? 'hunter1' : 'hider1')) +
        '</p></div><span class="dring' +
        (slot ? ' ult' : '') +
        '">' +
        icon($('i-' + a) ? a : 'bolt') +
        '</span></div>' +
        '<p class="ddesc">' +
        ad(a) +
        '</p><div class="dchips">' +
        chips.join('') +
        '</div><p class="dneed"><b>' +
        Fr('cond') +
        ' :</b> ' +
        need.join(', ') +
        '</p>' +
        '<div class="duse"><span><b>' +
        Fr('uses') +
        ' :</b> ' +
        (slot ? (used ? '<s>1</s> → 0 · ' : '1 · ') + Fr('once') : Fr('unlimited')) +
        '</span><div class="dbar ' +
        (used ? (slot ? 'spent' : 'refill') : '') +
        '"><i></i></div></div>' +
        heads(k, powerAt(c)),
      'perso power" style="--c:' + CH[k].c,
    );
  },
  end(x, c) {
    const stats = [
      ['20:00', 'dur'],
      ['7', 'mis'],
      ['1/4', 'fnd'],
      ['0', 'zo'],
    ];
    if (x < c[2])
      return card(
        '<small>' +
          L('sample') +
          '</small><h3 class="center gold">' +
          t('wx') +
          '</h3><div class="dstats">' +
          stats
            .map(
              ([v, k], i) =>
                '<div style="animation-delay:' +
                (i * 0.18 + 0.3) +
                's"><b>' +
                (x > c[1] ? v : '—') +
                '</b><small>' +
                L(k) +
                '</small></div>',
            )
            .join('') +
          '</div>',
        'gold',
      );
    return card(
      '<h3 class="center">' +
        L('ready') +
        '</h3><button type="button" class="red cta" data-go="create">' +
        icon('play') +
        ' ' +
        L('playnow') +
        '</button><button type="button" class="cta" data-go="join">' +
        icon('key') +
        ' ' +
        L('join') +
        '</button>',
      'final',
    );
  },
};

// Bruitages : moment (selon les répliques) et nom
const CUES = {
  intro: (c) => [
    [0.1, 'intro'],
    [c[1] - 0.1, 'shing'],
    ...Array.from({ length: Math.max(0, Math.floor((c[2] - c[1]) / 0.42)) }, (_, i) => [c[1] + i * 0.42, 'select']),
    [c[2] - 0.1, 'boom'],
  ],
  zone: (c) => [
    [c[0] + 1.6, 'select'],
    [c[1] - 0.1, 'whoosh'],
    [c[1] + 2.2, 'whoosh'],
    [c[2] - 0.5, 'confirm'],
    [c[3] + 0.3, 'select'],
    [c[3] + 1, 'select'],
    [c[3] + 1.7, 'select'],
  ],
  chars: (c) => [
    ...Array.from({ length: 10 }, (_, i) => [c[1 + i] - 0.25, 'cutin']),
    [c[11], 'whoosh'],
    [c[11] + 1.6, 'confirm'],
    [c[12] + 0.4, 'select'],
    [c[12] + 1.1, 'select'],
    [c[12] + 2, 'select'],
    [c[12] + 3, 'success'],
  ],
  roles: (c) => [
    [0.6, 'boom'],
    [c[1], 'whoosh'],
    [c[2], 'shing'],
    [c[2] + 2.3, 'confirm'],
    [c[2] + 3.4, 'alert'],
    [c[3], 'whoosh'],
    [c[5], 'confirm'],
    [c[6], 'camera'],
  ],
  sentry: (c) => [
    [c[1] - 1.3, 'confirm'],
    [c[1] + 1, 'confirm'],
    [c[1] + 3.7, 'confirm'],
    [c[2] + 1, 'camera'],
    [c[3] + 1.8, 'alert'],
    [c[4] + 1.4, 'select'],
    [c[4] + 2.6, 'camera'],
  ],
  missions: (c) => [
    [0.2, 'mission'],
    [c[2] - 0.2, 'select'],
    [c[2] + 0.7, 'mission'],
    [c[3] - 0.45, 'success'],
    [c[3] + 0.55, 'select'],
    [c[3] + 1.4, 'select'],
    [c[3] + 2.25, 'select'],
    [c[3] + 3.1, 'select'],
    [c[4], 'success'],
  ],
  coop: (c) => [
    [0.2, 'mission'],
    [c[1] + 1, 'select'],
    [c[1] + 1.9, 'select'],
    [c[1] + 2.8, 'select'],
    [c[2] + 1.5, 'success'],
    [c[3], 'firework'],
  ],
  shrink: (c) => [
    [c[1] + 1.8, 'shrink'],
    [c[1] + 2.9, 'alert'],
    [c[2] + 1.6, 'alert'],
    [c[2] + 3.4, 'confirm'],
  ],
  powers: (c, dur) => [
    [c[0], 'boom'],
    ...PW.flatMap(([k, r], n) => {
      const start = c[2 + n] - 0.2,
        len = ((n + 1 < PW.length ? c[3 + n] - 0.2 : dur) - start) / 2;
      return CH[k][r == 'x' ? 'x' : 'h'].flatMap((a, slot) => [
        [start + slot * len + 0.02, 'cutin'],
        [start + slot * len + 1.2, SFXOF[a]],
      ]);
    }),
  ],
  end: (c) => [
    [0.2, 'victory'],
    [1, 'firework'],
    [c[1] + 2.4, 'defeat'],
    [c[2], 'success'],
    [c[2] + 1, 'firework'],
  ],
};

// ---------- Lecteur ----------
const DEF = { voice: { on: true, v: 1 }, music: { on: true, v: 0.45 }, sfx: { on: true, v: 0.6 }, subs: true, quality: 'auto' };
let S = null;
const prefs = () => {
  let o = {};
  try {
    o = JSON.parse(localStorage.hsdemo || '{}');
  } catch {}
  return Object.fromEntries(Object.entries(DEF).map(([k, v]) => [k, typeof v == 'object' ? { ...v, ...o[k] } : (o[k] ?? v)]));
};
const savePrefs = () => (localStorage.hsdemo = JSON.stringify(S.opts));
const weak = () => ((navigator as any).deviceMemory || 8) <= 3 || (navigator.hardwareConcurrency || 8) <= 4;
const q = (s: string) => S.root.querySelector(s);
const cuesOf = (i) => VOICE[SCENES[i].id].cues.map((c) => c[0]);
const durOf = (i) => Math.max(SCENES[i].min, VOICE[SCENES[i].id].dur + 1.2);

function styles() {
  if ($('demo-css')) return Promise.resolve();
  return new Promise((ok) => {
    const l = document.createElement('link');
    l.id = 'demo-css';
    l.rel = 'stylesheet';
    l.href = 'demo.css?v=16';
    l.onload = l.onerror = ok;
    document.head.append(l);
  });
}

export async function openDemo() {
  stopDemo();
  await styles();
  if (state.cur != 'demo') return;
  const root = $('demo');
  const ctl = (id, ic, label) => '<button type="button" data-do="' + id + '" aria-label="' + label + '">' + ic + '</button>';
  S = {
    root,
    i: 0,
    x: 0,
    prev: -1,
    playing: false,
    started: false,
    audio: null,
    anime: null,
    box: null,
    rect: null,
    measure: true,
    key: '',
    last: performance.now(),
    anchor: 0,
    loading: false,
    opts: prefs(),
    frames: 0,
    slow: 0,
    token: {},
  };
  root.innerHTML =
    '<div class="dm"><div class="dm-stage"><canvas aria-hidden="true"></canvas><div class="dm-ov"></div><p class="dm-sub" aria-live="polite"></p><div class="dm-flash"></div></div>' +
    '<div class="dm-top">' +
    ctl('close', '✕', '') +
    '<span></span></div>' +
    '<div class="dm-bar"><div class="dm-segs">' +
    SCENES.map((s, i) => '<button type="button" data-seg="' + i + '"><i></i></button>').join('') +
    '</div><div class="dm-txt"><h2></h2><p></p></div>' +
    '<div class="dm-ctl">' +
    ctl('replay', '↺', '') +
    ctl('prev', '⏮', '') +
    ctl('play', '▶', '') +
    ctl('next', '⏭', '') +
    ctl('sound', '🔊', '') +
    ctl('set', '⚙', '') +
    '</div>' +
    '<div class="dm-set" hidden>' +
    ['voice', 'music', 'sfx']
      .map(
        (k) =>
          '<label><input type="checkbox" data-on="' +
          k +
          '"><span data-u="' +
          k +
          '"></span><input type="range" min="0" max="1" step=".05" data-vol="' +
          k +
          '"></label>',
      )
      .join('') +
    '<label><input type="checkbox" data-subs><span data-u="subs"></span></label><label class="sel"><span data-u="quality"></span><select data-quality><option value="auto" data-u="qauto"></option><option value="high" data-u="qhigh"></option><option value="low" data-u="qlow"></option></select></label><small data-u="voiceby"></small></div></div>' +
    '<div class="dm-start"><div><b dir="ltr">HIDE &amp; SEEK ISRAEL</b><h2 data-u="head"></h2><button type="button" class="red cta" data-do="start"></button><button type="button" class="cta" data-do="silent"></button><small data-u="info"></small></div></div></div>';
  for (const k of ['voice', 'music', 'sfx']) {
    q('[data-on="' + k + '"]').checked = S.opts[k].on;
    q('[data-vol="' + k + '"]').value = S.opts[k].v;
  }
  q('[data-subs]').checked = S.opts.subs;
  q('[data-quality]').value = S.opts.quality;
  root.onclick = click;
  root.oninput = input;
  root.onchange = input;
  S.ro = new ResizeObserver(() => size());
  S.ro.observe(q('.dm-stage'));
  words();
  show_(0);
  const token = S.token;
  try {
    const mod = await import('./anime');
    if (S?.token !== token) return;
    S.anime = mod.create(q('canvas'), null, S.opts.quality == 'low' || (S.opts.quality == 'auto' && weak()));
    size();
    S.anime.show(SCENES[S.i].id, cuesOf(S.i), durOf(S.i));
  } catch (e) {
    console.warn('animation indisponible', e);
    if (S?.token === token) q('.dm').classList.add('noanim');
  }
  if (S?.token !== token) return;
  S.raf = requestAnimationFrame(tick);
}

export function stopDemo() {
  if (!S) return;
  cancelAnimationFrame(S.raf);
  S.ro.disconnect();
  S.audio?.close();
  S.anime?.dispose();
  S.root.innerHTML = '';
  S.root.onclick = S.root.oninput = S.root.onchange = null;
  S = null;
}
window.demoStop = stopDemo;
window.demoLang = () => {
  if (S) {
    words();
    S.key = '';
    S.sub = null;
    S.measure = true;
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && S?.playing) setPlaying(false);
});
addEventListener('keydown', (e) => {
  if (!S || /INPUT|SELECT|BUTTON/.test((e.target as HTMLInputElement).tagName)) return;
  if (e.key == ' ' && S.started) {
    e.preventDefault();
    setPlaying(!S.playing);
  } else if (e.key == 'ArrowRight') go(S.i + 1);
  else if (e.key == 'ArrowLeft') go(S.i - 1);
  else if (e.key == 'Escape') close_();
});

const close_ = () => {
  if (history.state?.s == 'demo') history.back();
  else show('home');
};
function words() {
  for (const e of S.root.querySelectorAll('[data-u]')) e.textContent = L(e.dataset.u);
  q('.dm-top span').textContent = L('head');
  q('[data-do=start]').innerHTML = '▶ ' + L('start');
  q('[data-do=silent]').textContent = L('mute');
  for (const [k, u] of [
    ['close', 'close'],
    ['replay', 'replay'],
    ['prev', 'prev'],
    ['next', 'next'],
    ['sound', 'sound'],
    ['set', 'set'],
  ])
    q('[data-do=' + k + ']').setAttribute('aria-label', L(u));
  S.root
    .querySelectorAll('[data-seg]')
    .forEach((b, i) => b.setAttribute('aria-label', L('scene') + ' ' + (i + 1) + ' : ' + SCENES[i].title[state.LG]));
  texts();
  buttons();
}
function texts() {
  q('.dm-txt h2').textContent = SCENES[S.i].title[state.LG];
  q('.dm-txt p').textContent = SCENES[S.i].text[state.LG];
}
function buttons() {
  const p = q('[data-do=play]');
  p.textContent = S.playing ? '❚❚' : '▶';
  p.setAttribute('aria-label', L(S.playing ? 'pause' : 'play'));
  const on = !!S.audio && !S.opts.muted;
  q('[data-do=sound]').textContent = on ? '🔊' : '🔇';
  q('[data-do=sound]').setAttribute('aria-pressed', on);
}
function show_(i) {
  texts();
  S.root.querySelectorAll('[data-seg]').forEach((b, j) => {
    b.classList.toggle('done', j < i);
    b.classList.toggle('on', j == i);
    if (j != i) b.firstChild.style.width = '';
  });
}

function size() {
  if (!S?.anime) return;
  const s = q('.dm-stage'),
    w = s.clientWidth,
    h = s.clientHeight;
  if (w && h) {
    S.anime.resize(w, h);
    S.measure = true;
  }
}
// Une réplique longue s'affiche phrase par phrase, au rythme de la voix
function sentence(line, k) {
  if (line.length < 80) return line;
  const parts = line.split(/(?<=[.!?])\s+/);
  let at = clamp(k) * parts.join('').length;
  return parts.find((p) => (at -= p.length) <= 0) || parts.at(-1);
}
// Cadre laissé libre par les fiches et les sous-titres : l'animation s'y place
function freeBox() {
  const s = q('.dm-stage').getBoundingClientRect(),
    W = s.width,
    H = s.height,
    el = q('.dm-ov').firstElementChild,
    sub = W >= 900 ? 76 : 64;
  if (!el) return { x: 8, y: 66, w: W - 16, h: H - 66 - sub };
  const r = el.getBoundingClientRect();
  if (!el.classList.contains('dhero') && r.width < W * 0.6) {
    const left = r.left - s.left,
      right = s.right - r.right;
    return left < right
      ? { x: left + r.width + 12, y: 60, w: right - 20, h: H - 60 - sub }
      : { x: 8, y: 60, w: left - 20, h: H - 60 - sub };
  }
  const y = Math.max(60, r.bottom - s.top + 8);
  return { x: 8, y: Math.min(y, H - 150), w: W - 16, h: Math.max(100, H - Math.min(y, H - 150) - sub) };
}
function voice(at) {
  const a = S.audio;
  if (!a) return;
  a.stopVoice();
  S.loading = true;
  const token = S.token,
    i = S.i;
  const id = SCENES[i].id;
  a.load(id).then((buf) => {
    if (S?.token !== token || S.i != i) return;
    S.loading = false;
    S.anchor = a.ctx.currentTime - at;
    a.play(buf, at);
    if (SCENES[i + 1]) a.load(SCENES[i + 1].id);
  });
}
function go(i, at = 0) {
  i = clamp(i, 0, SCENES.length - 1) | 0;
  S.i = i;
  S.x = at;
  S.prev = at - 0.01;
  S.key = '';
  S.sub = null;
  S.token = {};
  show_(i);
  S.anime?.show(SCENES[i].id, cuesOf(i), durOf(i));
  S.box = null;
  S.measure = true;
  const f = q('.dm-flash');
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
  if (S.started) {
    S.audio?.sfx('whoosh');
    voice(at);
  }
}
function setPlaying(v) {
  if (!S.started) return;
  S.playing = v;
  if (S.audio) {
    if (v) {
      S.audio.resume();
    } else S.audio.pause();
  }
  S.root.classList.toggle('paused', !v);
  buttons();
}
function sound() {
  S.audio = createAudio();
  S.opts.muted = false;
  volumes();
}
const volumes = () => S.audio?.volumes(S.opts.muted ? { voice: { on: false }, music: { on: false }, sfx: { on: false } } : S.opts);
function start(withSound) {
  S.started = true;
  q('.dm-start').hidden = true;
  if (withSound) {
    try {
      sound();
      S.audio.resume();
    } catch (e) {
      console.warn(e);
      S.audio = null;
    }
  }
  S.playing = true;
  buttons();
  go(0);
}
function click(e) {
  const jump = (e.target as HTMLInputElement).closest<HTMLInputElement>('[data-at]');
  if (jump) {
    if (S.started) go(S.i, +jump.dataset.at);
    return;
  }
  const see = (e.target as HTMLInputElement).closest<HTMLInputElement>('[data-see]');
  if (see) {
    if (S.started) {
      const i = SCENES.findIndex((v) => v.id == 'powers');
      go(i, powerAt(cuesOf(i))(see.dataset.see));
    }
    return;
  }
  const go_ = (e.target as HTMLInputElement).closest<HTMLInputElement>('[data-go]');
  if (go_) {
    const to = go_.dataset.go;
    stopDemo();
    show(to);
    return;
  }
  const seg = (e.target as HTMLInputElement).closest<HTMLInputElement>('[data-seg]');
  if (seg) {
    if (!S.started) return;
    return go(+seg.dataset.seg);
  }
  const b = (e.target as HTMLInputElement).closest<HTMLInputElement>('[data-do]');
  if (!b) return;
  const d = b.dataset.do;
  if (d == 'close') return close_();
  if (d == 'start' || d == 'silent') return start(d == 'start');
  if (d == 'set') {
    const p = q('.dm-set');
    p.hidden = !p.hidden;
    b.setAttribute('aria-expanded', String(!p.hidden));
    return;
  }
  if (!S.started) return start(true);
  if (d == 'play') setPlaying(!S.playing);
  if (d == 'prev') go(S.x > 3 ? S.i : S.i - 1);
  if (d == 'next') go(S.i + 1);
  if (d == 'replay') {
    go(0);
    setPlaying(true);
  }
  if (d == 'sound') {
    if (!S.audio) {
      sound();
      voice(S.x);
      S.playing ? S.audio.resume() : S.audio.pause();
    } else {
      S.opts.muted = !S.opts.muted;
      volumes();
    }
    buttons();
  }
}
function input(e) {
  const x = (e.target as HTMLInputElement);
  if (x.dataset.on) S.opts[x.dataset.on].on = x.checked;
  if (x.dataset.vol) S.opts[x.dataset.vol].v = +x.value;
  if ('subs' in x.dataset) {
    S.opts.subs = x.checked;
    S.sub = null;
  }
  if ('quality' in x.dataset) {
    S.opts.quality = x.value;
    S.anime?.quality(x.value == 'low' || (x.value == 'auto' && weak()));
  }
  savePrefs();
  volumes();
}

function tick(now) {
  if (!S) return;
  S.raf = requestAnimationFrame(tick);
  const real = (now - S.last) / 1000,
    dt = Math.min(0.1, Math.max(0, real));
  S.last = now;
  const i = S.i,
    id = SCENES[i].id,
    c = cuesOf(i),
    dur = durOf(i),
    meta = VOICE[id];
  if (S.playing && !S.loading) S.x = S.audio && S.audio.ctx.state == 'running' ? Math.max(0, S.audio.ctx.currentTime - S.anchor) : S.x + dt;
  if (S.playing && S.x >= dur && i < SCENES.length - 1) return go(i + 1);
  const x = S.started ? S.x : c[1] + 2; // avant le départ : une belle image de la ville en fond
  // Sous-titres et musique qui s'efface pendant la voix
  const n = meta.cues.findIndex(([a, b]) => x >= a - 0.1 && x < b + 0.25),
    line =
      S.started && n >= 0 && S.opts.subs
        ? sentence(SCENES[i].lines[n][state.LG], (x - meta.cues[n][0]) / (meta.cues[n][1] - meta.cues[n][0]))
        : '';
  if (line !== S.sub) {
    S.sub = line;
    const p = q('.dm-sub');
    p.textContent = line;
    p.hidden = !line;
  }
  S.audio?.talking(n >= 0 && S.playing);
  if (S.playing) for (const [at, name] of CUES[id](c, dur)) if (at > S.prev && at <= S.x) S.audio?.sfx(name);
  S.prev = S.x;
  const pw = id == 'powers' ? powerState(x, c, dur) : null,
    html = S.started ? OV[id](x, c, pw) : '';
  if (html !== S.key) {
    const ov = q('.dm-ov'),
      same = S.kind == id + (html.match(/class="d(card|hero)[^"]*"/) || [''])[0];
    S.kind = id + (html.match(/class="d(card|hero)[^"]*"/) || [''])[0];
    ov.classList.toggle('still', same && S.key != '');
    ov.innerHTML = html;
    S.key = html;
    S.measure = true;
  }
  q('[data-seg="' + i + '"]').firstChild.style.width = clamp(S.x / dur) * 100 + '%';
  if (S.anime) {
    if (S.measure) {
      S.rect = freeBox();
      S.measure = false;
    }
    // Le cadre glisse en douceur quand une fiche change de taille
    if (!S.box) S.box = { ...S.rect };
    else for (const k in S.rect) S.box[k] += (S.rect[k] - S.box[k]) * Math.min(1, dt * 9);
    S.anime.frame(x, S.playing || !S.started ? dt : 0, { box: S.box, pw, labels: LABELS[state.LG] });
    // Trop lent : on passe aux graphismes simplifiés
    if (S.playing && S.opts.quality == 'auto' && !S.anime.low && !document.hidden) {
      S.frames++;
      S.slow += real;
      if (S.frames == 90) {
        if (S.slow > 3.2) S.anime.quality(true);
        S.frames = 0;
        S.slow = 0;
      }
    }
  }
}
