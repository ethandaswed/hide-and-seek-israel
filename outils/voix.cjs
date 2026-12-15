// ATTENTION : la voix actuelle de « Découvrir le jeu » est l’enregistrement de l’auteur (découpé en audio/demo/*.mp3). Relancer ce script la remplacerait par la voix de synthèse.
// Fabrique la voix off de « Découvrir le jeu » à partir de src/demo/demo-script.ts (puis « npm run build »).
// Utilisation : node outils/voix.cjs <dossier contenant node_modules et models>   (voix Kokoro « ff_siwis », licence Apache 2.0)
// Paquets : sherpa-onnx-node@1.12, @breezystack/lamejs · Modèle : kokoro-int8-multi-lang-v1_0
const fs = require('fs'), path = require('path'), { createRequire } = require('module');
const root = path.join(__dirname, '..'), tool = path.resolve(process.argv[2] || '.'), need = createRequire(path.join(tool, 'x.js'));
const sherpa = need('sherpa-onnx-node'), K = path.join(tool, 'models/kokoro-int8-multi-lang-v1_0').replace(/\\/g, '/');
const GAP = { chars: 1.15, powers: 2.9 }, LEAD = .7, TAIL = .9;
(async () => {
  const { SCENES } = await import('file:///' + path.join(root, 'src/demo/demo-script.ts').replace(/\\/g, '/'));
  const lame = await import('file:///' + path.join(tool, 'node_modules/@breezystack/lamejs/dist/lamejs.js').replace(/\\/g, '/'));
  const Mp3 = lame.Mp3Encoder || lame.default?.Mp3Encoder;
  const tts = new sherpa.OfflineTts({ model: { kokoro: { model: K + '/model.int8.onnx', voices: K + '/voices.bin', tokens: K + '/tokens.txt', dataDir: K + '/espeak-ng-data', lang: 'fr' }, numThreads: 6, provider: 'cpu' }, maxNumSentences: 1 });
  const meta = {}; let bytes = 0;
  for (const s of SCENES) {
    let rate = 24000; const parts = [], cues = []; let at = LEAD;
    for (const line of s.lines) {
      const text = (line[3] || line[0]).replace(/&/g, 'et').replace(/-/g, ' ');
      const a = tts.generate({ text, sid: 30, speed: 1.06 }); rate = a.sampleRate;
      let i = 0, j = a.samples.length - 1; while (i < j && Math.abs(a.samples[i]) < .008) i++; while (j > i && Math.abs(a.samples[j]) < .008) j--;
      const x = a.samples.slice(Math.max(0, i - 600), j + 1500);
      let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
      for (let k = 0; k < x.length; k++) x[k] *= .89 / peak;
      parts.push([at, x]); cues.push([+at.toFixed(2), +(at + x.length / rate).toFixed(2)]); at += x.length / rate + (GAP[s.id] || .5);
    }
    const total = cues.at(-1)[1] + TAIL, pcm = new Int16Array(Math.ceil(total * rate));
    for (const [t, x] of parts) { const o = Math.round(t * rate); for (let k = 0; k < x.length && o + k < pcm.length; k++) pcm[o + k] = Math.max(-1, Math.min(1, x[k])) * 32767; }
    const enc = new Mp3(1, rate, 64), chunks = [];
    for (let o = 0; o < pcm.length; o += 1152) { const c = enc.encodeBuffer(pcm.subarray(o, o + 1152)); if (c.length) chunks.push(Buffer.from(c)); }
    chunks.push(Buffer.from(enc.flush()));
    const out = Buffer.concat(chunks); fs.writeFileSync(path.join(root, 'audio/demo', s.id + '.mp3'), out); bytes += out.length;
    meta[s.id] = { dur: +total.toFixed(2), cues };
    console.log(s.id.padEnd(9), total.toFixed(1) + ' s', cues.length + ' répliques');
  }
  fs.writeFileSync(path.join(root, 'src/demo/demo-voice.ts'), '// Généré par outils/voix.cjs : durée de chaque piste et début/fin de chaque réplique (secondes)\nexport const VOICE = ' + JSON.stringify(meta) + ';\n');
  console.log('total', Object.values(meta).reduce((a, m) => a + m.dur, 0).toFixed(0) + ' s,', Math.round(bytes / 1024) + ' Ko');
})();
