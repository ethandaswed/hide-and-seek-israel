// Talkie-walkie : « appuyer pour parler », voix d'équipe.
//
// Comment ça marche : le serveur (voice_channels) donne à chaque joueur la clé secrète du ou des canaux auxquels il a droit
// (son équipe ; tout le monde pendant une réunion en mode Imposteur ; le canal des imposteurs ; le canal des éliminés).
// La voix est coupée en morceaux de 250 ms, compressée (µ-law, 12 kHz), et envoyée par le canal temps réel de Supabase.
// Un adversaire n'a jamais la clé du canal : il ne peut pas l'écouter. Chaque récepteur vérifie en plus l'émetteur
// (même équipe, encore en jeu). Aucun serveur vocal ni compte supplémentaire : tout passe par Supabase.
import { $, esc, icon, sb, t, toast } from './core';
import { markTalking, talkingNow } from './allies';
import { state } from './state';

const RATE = 12000; // échantillons par seconde envoyés
const CHUNK = RATE / 4; // 250 ms
const LEAD = 0.18; // petite avance de lecture : absorbe les irrégularités du réseau (s)

interface Chan {
  chan: string;
  key: string;
  ch: any;
}
interface Plan {
  talk: string | null;
  listen: { chan: string; key: string }[];
  dead: boolean;
}

const chans = new Map<string, Chan>(); // clé secrète → canal ouvert
let plan: Plan = { talk: null, listen: [], dead: true };
let sig = '';
let lastAsk = 0;
let asking = false;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const next = new Map<string, number>(); // joueur → heure de fin du dernier morceau programmé
let seq = 0;

// Réglages gardés sur le téléphone
export const radio = {
  get muted() {
    return localStorage.wm == '1';
  },
  get vol() {
    return localStorage.wv == null ? 0.9 : +localStorage.wv;
  },
};

// ---------- µ-law : 1 octet par échantillon ----------
const BIAS = 0x84,
  CLIP = 32635;
function lin2ulaw(s: number) {
  const sign = (s >> 8) & 0x80;
  if (sign) s = -s;
  if (s > CLIP) s = CLIP;
  s += BIAS;
  let exp = 7;
  for (let m = 0x4000; (s & m) == 0 && exp > 0; exp--, m >>= 1);
  return ~(sign | (exp << 4) | ((s >> (exp + 3)) & 0x0f)) & 0xff;
}
const ULAW = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff,
    sign = u & 0x80,
    exp = (u >> 4) & 7,
    mant = u & 0x0f,
    v = (((mant << 3) + BIAS) << exp) - BIAS;
  ULAW[i] = (sign ? -v : v) / 32768;
}

const b64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x2000) s += String.fromCharCode(...b.subarray(i, i + 0x2000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function audio() {
  if (!ctx) {
    ctx = (state.actx as AudioContext) || new (window.AudioContext || window.webkitAudioContext)();
    state.actx = ctx;
    master = ctx.createGain();
    master.connect(ctx.destination);
    applyVolume();
  }
  if (ctx.state == 'suspended') ctx.resume();
  return ctx;
}

export function applyVolume() {
  if (master) master.gain.value = radio.muted ? 0 : radio.vol;
}

// ---------- Les canaux auxquels j'ai droit ----------
/** Redemande au serveur les canaux autorisés quand mon rôle ou l'état de la partie change (ou toutes les 15 s) */
export async function voiceSync(force = false) {
  const { G, me } = state;
  if (!G || !me || G.status != 'running') return voiceStop();
  const s = [G.id, me.role, me.alive, me.spec, G.paused_at ? 1 : 0].join();
  if (!force && s == sig && Date.now() - lastAsk < 15000) return;
  if (asking) return;
  asking = true;
  lastAsk = Date.now();
  try {
    const { data } = await sb.rpc('voice_channels', { p_game: state.gid });
    if (!data) return;
    sig = s;
    plan = data;
    const want = new Map<string, string>(plan.listen.map((l) => [l.key, l.chan]));
    for (const [key, c] of chans)
      if (!want.has(key)) {
        sb.removeChannel(c.ch);
        chans.delete(key);
      }
    for (const [key, chan] of want)
      if (!chans.has(key)) {
        const ch = sb
          .channel('v:' + key, { config: { broadcast: { self: false, ack: false } } })
          .on('broadcast', { event: 'v' }, (m: any) => onChunk(chan, m.payload))
          .subscribe();
        chans.set(key, { chan, key, ch });
      }
    // le canal d'émission a changé (contamination, réunion…) : on arrête de parler sur l'ancien
    if (txChan && txChan != plan.talk) stopTalk();
    radioUI();
  } finally {
    asking = false;
  }
}

export function voiceStop() {
  stopTalk();
  for (const c of chans.values()) sb.removeChannel(c.ch);
  chans.clear();
  plan = { talk: null, listen: [], dead: true };
  sig = '';
  radioUI();
}

// ---------- Écouter ----------
/** Un émetteur est accepté s'il a le droit de parler sur ce canal, d'après ce que MON téléphone sait de la partie */
function allowed(chan: string, from: string) {
  const p = state.P.find((x) => x.id == from);
  if (!p || p.id == state.me?.id) return false;
  const dead = !p.alive || p.spec || p.role == 'spectator';
  if (chan == 'spec') return dead;
  if (dead) return false; // un éliminé ne parle jamais aux joueurs encore en jeu
  if (chan == 'hunter' || chan == 'hider') return p.role == chan;
  return true; // « all » (réunion) et « imp » : la clé du canal suffit
}

function onChunk(chan: string, m: { i: string; d: string }) {
  if (!m || !m.d || radio.muted || !allowed(chan, m.i)) return;
  const c = audio(),
    bytes = unb64(m.d),
    buf = c.createBuffer(1, bytes.length, RATE),
    out = buf.getChannelData(0);
  for (let i = 0; i < bytes.length; i++) out[i] = ULAW[bytes[i]];
  const node = c.createBufferSource();
  node.buffer = buf;
  node.connect(master);
  const at = Math.max(c.currentTime + LEAD, next.get(m.i) || 0);
  node.start(at);
  next.set(m.i, at + buf.duration);
  markTalking(m.i, 800);
  radioUI();
}

// ---------- Parler ----------
let txChan: string | null = null;
let stream: MediaStream | null = null;
let src: MediaStreamAudioSourceNode | null = null;
let proc: ScriptProcessorNode | null = null;
let pending: number[] = [];
let carry = 0; // reste de la conversion de fréquence
let idleT: any;

function beep(freq: number, ms = 55) {
  if (!ctx || radio.muted) return;
  const o = ctx.createOscillator(),
    g = ctx.createGain();
  o.frequency.value = freq;
  g.gain.value = 0.08 * radio.vol;
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + ms / 1000);
}

function flush(all = false) {
  if (!txChan) return;
  const c = [...chans.values()].find((x) => x.chan == txChan);
  while (pending.length >= CHUNK || (all && pending.length > 600)) {
    const part = pending.splice(0, CHUNK),
      bytes = new Uint8Array(part.length);
    for (let i = 0; i < part.length; i++) bytes[i] = lin2ulaw(part[i]);
    c?.ch.send({ type: 'broadcast', event: 'v', payload: { i: state.me.id, d: b64(bytes), q: seq++ } });
  }
  if (all) pending = [];
}

/** Début de l'appui : ouvre le micro et envoie la voix en continu */
export async function startTalk() {
  clearTimeout(idleT);
  if (txChan) return;
  if (!plan.talk) return toast(t(state.G?.imposter ? 'ptt_none_imp' : plan.dead ? 'ptt_dead' : 'ptt_none'), 3000, 'sound');
  const c = audio();
  txChan = plan.talk;
  radioUI();
  try {
    stream ||= await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch {
    txChan = null;
    radioUI();
    return toast(t('ptt_mic'), 4000, 'alert');
  }
  if (!txChan) return; // relâché pendant que le téléphone demandait le micro
  src = c.createMediaStreamSource(stream);
  proc = c.createScriptProcessor(2048, 1, 1);
  const ratio = c.sampleRate / RATE;
  proc.onaudioprocess = (e) => {
    if (!txChan) return;
    const inp = e.inputBuffer.getChannelData(0);
    // conversion de fréquence : moyenne de chaque groupe d'échantillons
    let acc = 0,
      n = 0,
      pos = carry;
    for (let i = 0; i < inp.length; i++) {
      acc += inp[i];
      n++;
      pos += 1;
      if (pos >= ratio) {
        pos -= ratio;
        pending.push(Math.max(-32768, Math.min(32767, Math.round((acc / n) * 32767))));
        acc = 0;
        n = 0;
      }
    }
    carry = pos;
    flush();
  };
  src.connect(proc);
  proc.connect(c.destination); // sans cette connexion, certains navigateurs ne lancent jamais le traitement (sortie silencieuse)
  beep(880);
  navigator.vibrate?.(25);
  pending = [];
  carry = 0;
  radioUI();
}

/** Fin de l'appui : on envoie le reste et on libère le micro peu après */
export function stopTalk() {
  if (!txChan) return;
  flush(true);
  txChan = null;
  proc?.disconnect();
  src?.disconnect();
  proc = src = null;
  beep(620, 70);
  radioUI();
  clearTimeout(idleT);
  idleT = setTimeout(() => {
    stream?.getTracks().forEach((tr) => tr.stop());
    stream = null;
  }, 6000);
}

// ---------- Réglages : son coupé, volume ----------
export function toggleMute() {
  localStorage.wm = radio.muted ? '0' : '1';
  applyVolume();
  radioUI();
  toast(t(radio.muted ? 'ptt_muted' : 'ptt_unmuted'), 1800, radio.muted ? 'vib' : 'sound');
}
export function setVolume(v: number) {
  localStorage.wv = String(Math.max(0, Math.min(1, v)));
  applyVolume();
}
let volT: any;
export function toggleVol() {
  const p = $('wvol');
  p.classList.toggle('on');
  clearTimeout(volT);
  if (p.classList.contains('on')) volT = setTimeout(() => p.classList.remove('on'), 4000);
}
export function volTouch() {
  clearTimeout(volT);
  volT = setTimeout(() => $('wvol').classList.remove('on'), 3000);
}

// ---------- Le bouton et les petites icônes ----------
export function radioUI() {
  const root = $('walkie');
  if (!root || !state.me) return;
  const can = !!plan.talk,
    on = !!txChan;
  root.classList.toggle('off', !can);
  root.classList.toggle('muted', radio.muted);
  $('ptt').classList.toggle('tx', on);
  $('ptt').setAttribute('aria-disabled', String(!can));
  const who = talkingNow()
    .map((id) => state.P.find((p) => p.id == id)?.name)
    .filter(Boolean);
  const h =
    (on ? '<span class="me">' + icon('sound') + esc(t('ptt_you')) + '</span>' : '') +
    who.map((n) => '<span>' + icon('sound') + esc(n) + '</span>').join('');
  const sp = $('speakers');
  if (sp._h !== h) {
    sp._h = h;
    sp.innerHTML = h;
  }
  const vol = $('wvolr') as HTMLInputElement;
  if (document.activeElement !== vol) vol.value = String(Math.round(radio.vol * 100));
  $('wmute').classList.toggle('on', radio.muted);
}

/** Appelé 4 fois par seconde : éteint les icônes « parle » qui se sont tues, et resynchronise les canaux */
export function radioTick() {
  if (talkingNow().length || $('speakers').innerHTML) radioUI();
  voiceSync();
}

/** Branche le bouton « appuyer pour parler » : on maintient pour parler, on relâche pour arrêter */
export function initRadio() {
  const b = $('ptt');
  if (b.dataset.on) return;
  b.dataset.on = '1';
  const down = (e: PointerEvent) => {
    e.preventDefault();
    b.setPointerCapture?.(e.pointerId);
    startTalk();
  };
  const up = (e: Event) => {
    e.preventDefault();
    stopTalk();
  };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('lostpointercapture', up);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  // Clavier (ordinateur) : espace maintenu = parler
  addEventListener('keydown', (e) => {
    if (e.code == 'Space' && !e.repeat && state.cur == 'game' && !/INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target as HTMLElement).tagName)) {
      e.preventDefault();
      startTalk();
    }
  });
  addEventListener('keyup', (e) => e.code == 'Space' && stopTalk());
  // Écran verrouillé ou onglet masqué : on lâche le micro
  document.addEventListener('visibilitychange', () => document.hidden && stopTalk());
}
