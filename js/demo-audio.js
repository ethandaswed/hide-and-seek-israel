// Son de la présentation : voix off (fichiers audio/demo/*.mp3), musique et bruitages composés ici même (aucun contenu protégé).
const note = n => 440 * Math.pow(2, (n - 69) / 12);

function tone(ctx, out, { f, at = 0, dur = .2, type = 'sine', vol = .3, to, attack = .008, cut }) {
  const t = at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  let head = o;
  if (cut) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(cut, t); o.connect(fl); head = fl; }
  head.connect(g).connect(out); o.start(t); o.stop(t + dur + .02);
}
const noises = new WeakMap();
function noise(ctx, out, { at, dur = .2, vol = .3, type = 'highpass', f = 4000, to, q = .7, attack = .004 }) {
  let buf = noises.get(ctx);
  if (!buf) { buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = buf.getChannelData(0); let s = 1; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; } noises.set(ctx, buf); }
  const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = buf; src.loop = true;
  fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, at); if (to) fl.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
  src.connect(fl).connect(g).connect(out); src.start(at); src.stop(at + dur + .02);
}

// Musique façon générique d'anime, composée ici (libre de droits) : ré mineur, 152 battements par minute, 16 mesures.
// Couplet sur la montée « si bémol, do, la mineur, ré mineur », puis refrain avec la mélodie principale.
async function composeMusic() {
  const rate = 32000, beat = 60 / 152, bar = beat * 4, len = bar * 16, ctx = new OfflineAudioContext(2, Math.ceil(rate * len), rate);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -17; comp.ratio.value = 5; comp.connect(ctx.destination);
  const pan = v => { const p = ctx.createStereoPanner(); p.pan.value = v; p.connect(comp); return p; }, left = pan(-.55), right = pan(.55), mid = pan(0);
  const roots = [46, 48, 45, 50, 46, 48, 50, 50], minor = [false, false, true, true, false, false, true, true];
  // Mélodie du refrain : [note, durée en croches] par mesure (0 = silence)
  const tune = [[[74, 1.5], [77, 1.5], [81, 1], [82, 2], [81, 2]], [[79, 1.5], [76, 1.5], [79, 1], [84, 3], [82, 1]], [[81, 1.5], [76, 1.5], [72, 1], [76, 2], [81, 2]], [[77, 3], [74, 1], [0, 1], [69, 1], [74, 1], [76, 1]],
    [[77, 1.5], [74, 1.5], [70, 1], [77, 2], [82, 2]], [[84, 1.5], [82, 1.5], [79, 1], [76, 2], [79, 2]], [[81, 2], [86, 2], [84, 1], [81, 1], [77, 1], [79, 1]], [[81, 4], [74, 2], [0, 2]]];
  for (let b = 0; b < 16; b++) {
    const t = b * bar, n = b % 8, root = roots[n], chorus = b >= 8, chord = [0, minor[n] ? 3 : 4, 7];
    // Guitares saturées : accords de puissance en croches
    for (let e = 0; e < 8; e++) {
      const at = t + e * beat / 2, accent = e % 3 == 0;
      for (const [out, d] of [[left, -.11], [right, .11]]) for (const i of [0, 7, 12]) tone(ctx, out, { f: note(root + i + d), at, dur: chorus ? beat * .46 : accent ? beat * .4 : beat * .2, type: 'sawtooth', vol: chorus ? .03 : accent ? .032 : .02, cut: chorus ? 2600 : 1300, attack: .004 });
      tone(ctx, mid, { f: note(root - 12 + (e == 7 ? 7 : 0)), at, dur: beat * .44, type: 'sawtooth', vol: .13, cut: 520 });
    }
    // Nappes
    for (const i of chord) tone(ctx, mid, { f: note(root + 12 + i), at: t, dur: bar * .97, type: 'triangle', vol: .05, attack: .25 });
    // Batterie
    for (let k = 0; k < 4; k++) {
      const at = t + k * beat;
      if (chorus || k % 2 == 0) tone(ctx, mid, { f: 150, to: 42, at, dur: .22, vol: .55 });
      if (k % 2) { noise(ctx, mid, { at, dur: .17, vol: .25, type: 'bandpass', f: 2100 }); tone(ctx, mid, { f: 210, to: 110, at, dur: .12, vol: .2 }); }
      if (!chorus && k == 2) tone(ctx, mid, { f: 150, to: 42, at: at + beat / 2, dur: .2, vol: .4 });
      for (let h = 0; h < 2; h++) noise(ctx, right, { at: at + h * beat / 2, dur: .04, vol: h ? .08 : .05, f: 8500 });
    }
    if (b % 8 == 0) noise(ctx, mid, { at: t, dur: 1.4, vol: .14, f: 5000 });
    if (b % 8 == 7) for (let e = 0; e < 16; e++) noise(ctx, mid, { at: t + bar - beat * 2 + e * beat / 8, dur: .08, vol: .05 + e * .014, type: 'bandpass', f: 1500 + e * 60 });
    if (chorus) {   // Refrain : la mélodie, doublée à l'octave
      let at = t;
      for (const [m, d] of tune[n]) { const dur = d * beat / 2; if (m) { tone(ctx, mid, { f: note(m), at, dur: dur * .95, type: 'square', vol: .055, cut: 3200, attack: .012 }); tone(ctx, left, { f: note(m - 12 + .08), at, dur: dur * .95, type: 'sawtooth', vol: .045, cut: 2000 }); tone(ctx, right, { f: note(m + .05), at: at + beat / 2, dur: dur * .6, type: 'triangle', vol: .022 }); } at += dur; }
    } else for (let e = 0; e < 16; e++) tone(ctx, right, { f: note(root + 24 + chord[e % 3] + (e % 8 > 4 ? 12 : 0)), at: t + e * beat / 4, dur: beat * .2, type: 'triangle', vol: .05 });
  }
  return ctx.startRendering();
}

const SFX = {
  intro: (c, o, t) => { noise(c, o, { at: t, dur: 1.6, vol: .25, type: 'bandpass', f: 200, to: 5000, attack: 1.4 }); tone(c, o, { f: 90, to: 30, at: t + 1.5, dur: 1.1, vol: .7 }); noise(c, o, { at: t + 1.5, dur: .7, vol: .2, type: 'lowpass', f: 900 }); },
  whoosh: (c, o, t) => noise(c, o, { at: t, dur: .55, vol: .16, type: 'bandpass', f: 300, to: 3600, q: 1.4, attack: .3 }),
  select: (c, o, t) => { tone(c, o, { f: note(81), at: t, dur: .09, type: 'square', vol: .1, cut: 3000 }); tone(c, o, { f: note(88), at: t + .06, dur: .14, type: 'square', vol: .1, cut: 3000 }); },
  confirm: (c, o, t) => [76, 83].forEach((n, i) => tone(c, o, { f: note(n), at: t + i * .1, dur: .35, type: 'triangle', vol: .3 })),
  mission: (c, o, t) => [62, 69, 74].forEach((n, i) => tone(c, o, { f: note(n), at: t + i * .09, dur: .4, type: 'sawtooth', vol: .14, cut: 2200 })),
  success: (c, o, t) => [72, 76, 79, 84].forEach((n, i) => tone(c, o, { f: note(n), at: t + i * .08, dur: .5, type: 'triangle', vol: .24 })),
  camera: (c, o, t) => { noise(c, o, { at: t, dur: .05, vol: .35, f: 3000 }); noise(c, o, { at: t + .09, dur: .07, vol: .25, f: 2000 }); tone(c, o, { f: 1800, at: t + .2, dur: .12, vol: .18 }); },
  alert: (c, o, t) => [0, .22, .44].forEach(d => tone(c, o, { f: 940, at: t + d, dur: .14, type: 'square', vol: .13, cut: 2600 })),
  shrink: (c, o, t) => { tone(c, o, { f: 220, to: 38, at: t, dur: 2, type: 'sawtooth', vol: .25, cut: 700 }); noise(c, o, { at: t, dur: 2, vol: .12, type: 'lowpass', f: 2000, to: 120, attack: .4 }); },
  cutin: (c, o, t) => { noise(c, o, { at: t, dur: .22, vol: .22, type: 'bandpass', f: 900, to: 7000, q: 1.6, attack: .12 }); tone(c, o, { f: note(93), at: t + .16, dur: .45, type: 'sine', vol: .14 }); tone(c, o, { f: note(100), at: t + .2, dur: .3, type: 'sine', vol: .08 }); },
  shing: (c, o, t) => { noise(c, o, { at: t, dur: .7, vol: .16, f: 6500, attack: .02 }); [96, 103].forEach(n => tone(c, o, { f: note(n), at: t, dur: .7, type: 'sine', vol: .09 })); },
  boom: (c, o, t) => { tone(c, o, { f: 140, to: 28, at: t, dur: .9, vol: .7 }); noise(c, o, { at: t, dur: .6, vol: .3, type: 'lowpass', f: 1400, to: 100 }); },
  glitch: (c, o, t) => { for (let i = 0; i < 9; i++) tone(c, o, { f: 120 + (i * 397) % 1700, at: t + i * .045, dur: .035, type: 'square', vol: .12, cut: 3500 }); noise(c, o, { at: t, dur: .4, vol: .1, type: 'bandpass', f: 3000, q: 4 }); },
  heal: (c, o, t) => [72, 79, 84, 88, 91].forEach((n, i) => tone(c, o, { f: note(n), at: t + i * .07, dur: .6, type: 'sine', vol: .16 })),
  shield: (c, o, t) => { tone(c, o, { f: 180, to: 720, at: t, dur: .5, type: 'triangle', vol: .25, attack: .1 }); [79, 86].forEach(n => tone(c, o, { f: note(n), at: t + .25, dur: .8, vol: .1, attack: .2 })); },
  radar: (c, o, t) => [0, .28].forEach((d, i) => tone(c, o, { f: 1320, at: t + d, dur: .5, type: 'sine', vol: i ? .07 : .18 })),
  laser: (c, o, t) => { tone(c, o, { f: 2400, to: 300, at: t, dur: .28, type: 'sawtooth', vol: .13, cut: 4000 }); tone(c, o, { f: 90, at: t + .2, dur: .4, type: 'square', vol: .08, cut: 500 }); },
  lock: (c, o, t) => { [0, .12, .22, .3].forEach(d => tone(c, o, { f: 1500, at: t + d, dur: .05, type: 'square', vol: .09, cut: 4000 })); tone(c, o, { f: 2000, at: t + .38, dur: .3, type: 'square', vol: .1, cut: 4000 }); },
  firework: (c, o, t) => { tone(c, o, { f: 500, to: 1900, at: t, dur: .4, vol: .08 }); noise(c, o, { at: t + .4, dur: .5, vol: .25, type: 'lowpass', f: 3000, to: 200 }); for (let i = 0; i < 8; i++) noise(c, o, { at: t + .55 + i * .05, dur: .03, vol: .09, f: 5000 }); },
  power: (c, o, t) => { tone(c, o, { f: 260, to: 1400, at: t, dur: .5, type: 'sawtooth', vol: .15, cut: 2600 }); noise(c, o, { at: t + .1, dur: .6, vol: .14, type: 'bandpass', f: 800, to: 6000 }); },
  victory: (c, o, t) => { [[62, 0], [66, .18], [69, .36], [74, .54]].forEach(([n, d]) => tone(c, o, { f: note(n), at: t + d, dur: .5, type: 'sawtooth', vol: .16, cut: 2400 })); [62, 66, 69, 74].forEach(n => tone(c, o, { f: note(n), at: t + .8, dur: 1.8, type: 'sawtooth', vol: .09, cut: 2000 })); tone(c, o, { f: 110, to: 40, at: t + .8, dur: .8, vol: .55 }); },
  defeat: (c, o, t) => [57, 53, 50].forEach((n, i) => tone(c, o, { f: note(n), at: t + i * .3, dur: .6, type: 'sawtooth', vol: .12, cut: 900 }))
};

export function createAudio() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const bus = () => { const g = ctx.createGain(); g.connect(ctx.destination); return g; };
  const voice = bus(), music = bus(), sfx = bus(), duck = ctx.createGain(); duck.connect(music);
  const tracks = {}; let src = null, song = null, speaking = false;
  const load = id => tracks[id] ||= fetch('audio/demo/' + id + '.mp3?v=2').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(b => new Promise((ok, ko) => ctx.decodeAudioData(b, ok, ko))).catch(() => null);
  composeMusic().then(buf => { if (ctx.state == 'closed') return; song = ctx.createBufferSource(); song.buffer = buf; song.loop = true; song.connect(duck); song.start(); }).catch(() => {});
  return {
    ctx, load,
    volumes(v) { voice.gain.value = v.voice.on ? v.voice.v : 0; music.gain.value = v.music.on ? v.music.v * .7 : 0; sfx.gain.value = v.sfx.on ? v.sfx.v : 0; },
    stopVoice() { try { src?.stop(); } catch {} src = null; },
    play(buffer, at = 0) { this.stopVoice(); if (!buffer || at >= buffer.duration) return; src = ctx.createBufferSource(); src.buffer = buffer; src.connect(voice); src.start(0, Math.max(0, at)); },
    // La musique s'efface pendant que le narrateur parle
    talking(on) { if (on != speaking) { speaking = on; duck.gain.setTargetAtTime(on ? .38 : 1, ctx.currentTime, .15); } },
    sfx(name) { if (ctx.state == 'running') SFX[name]?.(ctx, sfx, ctx.currentTime + .02); },
    pause() { return ctx.suspend(); },
    resume() { return ctx.resume(); },
    close() { this.stopVoice(); try { song?.stop(); } catch {} ctx.close(); }
  };
}
