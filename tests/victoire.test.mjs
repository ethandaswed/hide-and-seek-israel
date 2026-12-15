// Règles de victoire. Lancer : npm install puis npm test, dans le dossier « tests ».
import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, as, start, game, enJeu, found, check, timeUp, outOfZone, gps } from './banc.mjs';

test('1 fugitif trouvé sur 2 : il est éliminé et la partie continue', async () => {
  const g = await start(2);
  assert.equal(await found(g, g.hidden[0]), 'ok');
  await check(g);
  assert.equal(await enJeu(g.hidden[0]), false);
  assert.equal(await enJeu(g.hidden[1]), true);
  assert.deepEqual(await game(g), { status: 'running', winner: null, secondes: null });
});

test('tous trouvés : les chasseurs gagnent', async () => {
  const g = await start(2);
  await found(g, g.hidden[0]);
  await found(g, g.hidden[1]);
  const fin = await game(g);
  assert.equal(fin.status, 'ended');
  assert.equal(fin.winner, 'hunter');
});

test('chrono fini avec 1 survivant : les fugitifs gagnent', async () => {
  const g = await start(2);
  await found(g, g.hidden[0]);
  await timeUp(g);
  await check(g, g.hidden[0]);  // même un joueur éliminé peut déclencher la vérification
  assert.deepEqual(await game(g), { status: 'ended', winner: 'hider', secondes: 20 * 60 });
});

test('dernier fugitif sorti de la zone : les chasseurs gagnent', async () => {
  const g = await start(2);
  await outOfZone(g, g.hidden[0]);
  assert.equal(await enJeu(g.hidden[0]), false);
  assert.equal((await game(g)).status, 'running');
  await outOfZone(g, g.hidden[1]);
  const fin = await game(g);
  assert.equal(fin.status, 'ended');
  assert.equal(fin.winner, 'hunter');
});

test('code saisi après la fin du chrono : refusé, les fugitifs gagnent', async () => {
  const g = await start(1);
  await timeUp(g);
  assert.equal(await found(g, g.hidden[0]), 'xover');
  assert.equal(await enJeu(g.hidden[0]), true);
  assert.equal((await game(g)).winner, 'hider');
});

test('dernier fugitif qui quitte après la fin du chrono : les fugitifs gagnent', async () => {
  const g = await start(1);
  await timeUp(g);
  await as(g.hidden[0].uid, `select leave_game($1)`, [g.id]);
  assert.equal((await game(g)).winner, 'hider');
});

test('plus aucun chasseur : les fugitifs gagnent', async () => {
  const g = await start(2);
  await as(g.hunter.uid, `select leave_game($1)`, [g.id]);
  assert.equal((await game(g)).winner, 'hider');
});

test('partie arrêtée par l’organisateur : pas de vainqueur', async () => {
  const g = await start(2);
  await as(g.hunter.uid, `select end_game($1)`, [g.id]);
  assert.deepEqual([(await game(g)).status, (await game(g)).winner], ['ended', null]);
});

test('Extraction : la moitié échappée suffit, personne échappé fait gagner les chasseurs', async () => {
  for (const [echappes, attendu] of [[1, 'hider'], [0, 'hunter']]) {
    const g = await start(2);
    await rows(`update games set extract = true where id = $1`, [g.id]);
    if (echappes) await rows(`update players set alive = false, out_reason = 'extracted', found_at = now() where id = $1`, [g.hidden[0].id]);
    await timeUp(g);
    await check(g);
    assert.equal((await game(g)).winner, attendu);
  }
});

test('GPS : un téléphone qui se réveille n’est pas pris pour une téléportation, un vrai saut si', async () => {
  const g = await start(2), [a, b] = g.hidden;
  const saut = async p => (await rows(`select jump_at from players where id = $1`, [p.id]))[0].jump_at !== null;
  await gps(g, a, 0);
  await gps(g, b, 0);
  // a renvoie d’abord une position mesurée il y a 5 minutes, puis sa position réelle, 500 m plus loin
  await rows(`update positions set age = 300 where player_id = $1`, [a.id]);
  await gps(g, a, 500);
  await gps(g, b, 500);
  assert.deepEqual([await saut(a), await saut(b)], [false, true]);
});
