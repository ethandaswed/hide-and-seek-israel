// Assemble src/*.ts en app/*.js (ce que le site charge). Les types sont vérifiés avant par « tsc ».
import fs from 'node:fs';
import * as esbuild from 'esbuild';

fs.rmSync('app', { recursive: true, force: true });
await esbuild.build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  splitting: true,
  format: 'esm',
  outdir: 'app',
  chunkNames: '[name]-[hash]',
  target: ['es2020', 'safari15'],
  minify: true,
  legalComments: 'none',
  charset: 'utf8',
  external: ['https://*'],
  logLevel: 'info',
});
