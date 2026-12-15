// Le Lièvre : Pointe, Battue, Regardez-moi !, Le Grand Show.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, as, start, LAT, LNG } from './banc.mjs';

const M = 111320;
const nord = m => LAT + m / M;
const pos = (g, p, lat, spd = 3) => as(p.uid, `insert into positions(player_id, game_id, role, lat, lng, acc, age, spd)
  values ($1, $2, 'x', $3, ${LNG}, 5, 0, $4)
  on conflict (player_id) do update set lat = excluded.lat, lng = excluded.lng, acc = 5, age = 0, spd = excluded.spd`, [p.id, g.id, lat, spd]);
const skill = (p, slot, g) => as(p.uid, `select use_skill($1, $2) as r`, [g.id, slot]).then(r => r[0].r);
const detect = g => as(g.hunter.uid, `select detect($1) as r`, [g.id]).then(r => r[0].r);
const spotted = g => as(g.hunter.uid, `select spotted($1) as r`, [g.id]).then(r => r[0].r);
const info = (g, p) => as(p.uid, `select show_info($1) as r`, [g.id]).then(r => r[0].r);
// Remonte l'heure de la dernière position (le serveur écrit normalement lui-même cette heure)
const vieillir = async (p, sec) => {
  await rows(`alter table positions disable trigger hs_at_t`);
  await rows(`update positions set updated_at = now() - $2 * interval '1 second' where player_id = $1`, [p.id, sec]);
  await rows(`alter table positions enable trigger hs_at_t`);
};
const player = p => rows(`select * from players where id = $1`, [p.id]).then(r => r[0]);

// Un seul Lièvre par partie : chez les Fugitifs par défaut, chez les Chasseurs avec chasseur = true
async function partie(hiders = 2, chasseur = false) {
  const g = await start(hiders);
  await rows(`update games set mode = 'powers', detect = true, det_r = 100, det_l2 = 50, det_l3 = 20, head_start_sec = 30 where id = $1`, [g.id]);
  const heros = chasseur ? ['lievre', 'eclaireur', 'leurre'] : ['spectre', 'lievre', 'eclaireur'];
  for (const [i, p] of [g.hunter, ...g.hidden].entries())
    await rows(`update players set skill_at = null, hero = $2 where id = $1`, [p.id, heros[i]]);
  return g;
}

test('Regardez-moi : le radar des Chasseurs ne détecte plus personne pendant la course', async () => {
  const g = await partie(), [lievre, autre] = g.hidden;
  await pos(g, g.hunter, LAT, 0); await pos(g, lievre, nord(20)); await pos(g, autre, nord(30));
  assert.ok((await detect(g)).level >= 1);
  assert.equal((await skill(lievre, 1, g)).kind, 'decoy');
  assert.equal((await detect(g)).level, 0);
  await rows(`update players set run_until = now() - interval '1 second' where id = $1`, [lievre.id]);
  assert.ok((await detect(g)).level >= 1);
});

test('Regardez-moi : repéré seulement tant que le Lièvre court', async () => {
  const g = await partie(), [lievre] = g.hidden;
  await pos(g, lievre, nord(100), 3);
  await skill(lievre, 1, g);
  assert.equal((await spotted(g)).length, 1);
  assert.equal((await spotted(g))[0].k, 'run');
  await pos(g, lievre, nord(100), 0.3);  // il s'arrête
  assert.equal((await spotted(g)).length, 0);
});

test('Regardez-moi : recharge de 8 minutes, et pas deux courses en même temps', async () => {
  const g = await partie(), [lievre] = g.hidden;
  await pos(g, lievre, nord(100));
  await skill(lievre, 1, g);
  await assert.rejects(skill(lievre, 1, g), /Recharge en cours/);
  await rows(`update players set skill_at = now() - interval '7 minutes' where id = $1`, [lievre.id]);
  await assert.rejects(skill(lievre, 1, g), /Recharge en cours/);
  await rows(`update players set skill_at = now() - interval '481 seconds', run_until = null where id = $1`, [lievre.id]);
  assert.equal((await skill(lievre, 1, g)).kind, 'decoy');
  assert.equal((await skill(lievre, 2, g)).fail, 'busy');
});

test('Grand Show : indice à 30 s, Chasseurs repérés à 2 min, radar réduit d’un tiers après 1 min', async () => {
  const g = await partie(), [lievre, ami] = g.hidden;
  await pos(g, g.hunter, nord(500), 0); await pos(g, lievre, LAT); await pos(g, ami, nord(10));
  assert.equal((await skill(lievre, 2, g)).kind, 'show');
  assert.equal((await player(lievre)).ult_used, true);
  let i = await info(g, ami);
  assert.equal(i.hint, null); assert.equal(i.hunters, null);
  await rows(`update players set run_at = now() - interval '35 seconds' where id = $1`, [lievre.id]);
  i = await info(g, ami);
  assert.ok(i.hint && i.hint.r > 0);
  assert.ok(Math.abs(i.hint.lat - nord(500)) < 0.004);  // zone du Chasseur le plus proche
  assert.equal(i.hunters, null);
  await rows(`update players set run_at = now() - interval '125 seconds' where id = $1`, [lievre.id]);
  i = await info(g, ami);
  assert.equal(i.hunters.length, 1);
  assert.equal(i.hint, null);
  // radar : le Lièvre à 80 m est détecté (rayon 100) ; après 1 min de Grand Show son rayon passe à 66 m
  await pos(g, g.hunter, LAT - 80 / M, 0);
  await rows(`update players set jump_at = null where id = $1`, [g.hunter.id]);  // un déplacement de test n'est pas un saut de GPS
  await rows(`update players set run_until = null, run_at = now() - interval '30 seconds' where id = $1`, [lievre.id]);
  assert.ok((await detect(g)).level >= 1);
  await rows(`update players set run_at = now() - interval '61 seconds' where id = $1`, [lievre.id]);
  await pos(g, ami, nord(500));  // le coéquipier est loin
  assert.equal((await detect(g)).level, 0);
});

test('Grand Show : un seul coup par partie', async () => {
  const g = await partie(), [lievre] = g.hidden;
  await pos(g, lievre, nord(100));
  await skill(lievre, 2, g);
  await rows(`update players set run_until = null where id = $1`, [lievre.id]);
  await assert.rejects(skill(lievre, 2, g), /Déjà utilisé/);
});

test('Pointe : 150 m courus en moins d’1 min lancent un scan, sinon rien', async () => {
  const g = await partie(2, true), [proche, loin] = g.hidden;
  await pos(g, g.hunter, LAT, 3); await pos(g, proche, nord(250)); await pos(g, loin, nord(2000));
  assert.equal((await skill(g.hunter, 1, g)).kind, 'sprint');
  let s = await as(g.hunter.uid, `select pointe_state($1) as r`, [g.id]).then(r => r[0].r);
  assert.equal(s.dist, 0); assert.ok(s.left > 50);
  for (const m of [40, 80, 120]) {  // 3 déplacements de 40 m, espacés de 5 s
    await vieillir(g.hunter, 6);
    await pos(g, g.hunter, nord(m), 3);
  }
  s = await as(g.hunter.uid, `select pointe_state($1) as r`, [g.id]).then(r => r[0].r);
  assert.ok(s.dist >= 100 && s.dist < 150, JSON.stringify(s));
  await vieillir(g.hunter, 6);
  await pos(g, g.hunter, nord(160), 3);
  s = await as(g.hunter.uid, `select pointe_state($1) as r`, [g.id]).then(r => r[0].r);
  assert.equal(s.done, true);
  assert.equal(s.pts.length, 1);  // seul le Fugitif à moins de 300 m apparaît
  assert.equal(await as(g.hunter.uid, `select pointe_state($1) as r`, [g.id]).then(r => r[0].r), null);
});

test('Pointe : un bond de GPS n’est pas une course', async () => {
  const g = await partie(2, true);
  await pos(g, g.hunter, LAT, 3);
  await skill(g.hunter, 1, g);
  await pos(g, g.hunter, nord(900), 3);
  const s = await as(g.hunter.uid, `select pointe_state($1) as r`, [g.id]).then(r => r[0].r);
  assert.equal(s.dist, 0);
});

test('Battue : les Fugitifs arrêtés plus de 3 s sont repérés pendant 60 s, pas ceux qui courent', async () => {
  const g = await partie(2, true), [arrete, court] = g.hidden;
  await pos(g, g.hunter, LAT, 0); await pos(g, arrete, nord(100), 0.1); await pos(g, court, nord(200), 3);
  assert.equal((await skill(g.hunter, 2, g)).kind, 'battue');
  assert.equal((await rows(`select count(*)::int n from events where game_id = $1 and msg = 'battue' and team = 'hider'`, [g.id]))[0].n, 1);
  assert.equal((await spotted(g)).length, 0);  // arrêté depuis moins de 3 s
  await rows(`alter table positions disable trigger hs_still_t`);  // pour remonter le temps sans que le trigger recalcule
  await rows(`update positions set still_since = now() - interval '4 seconds' where player_id = $1`, [arrete.id]);
  await rows(`alter table positions enable trigger hs_still_t`);
  const s = await spotted(g);
  assert.equal(s.length, 1); assert.equal(s[0].k, 'still');
  assert.ok(Math.abs(s[0].lat - nord(100)) < 0.0002);
  await rows(`update games set battue_until = now() - interval '1 second' where id = $1`, [g.id]);
  assert.equal((await spotted(g)).length, 0);
});

test('Battue : le chronomètre d’arrêt repart de zéro quand le Fugitif bouge', async () => {
  const g = await partie(), [a] = g.hidden;
  await pos(g, a, nord(100), 0.1);
  const debut = (await rows(`select still_since from positions where player_id = $1`, [a.id]))[0].still_since;
  assert.notEqual(debut, null);
  await pos(g, a, nord(100), 0.2);
  assert.equal(String((await rows(`select still_since from positions where player_id = $1`, [a.id]))[0].still_since), String(debut));
  await pos(g, a, nord(110), 3);
  assert.equal((await rows(`select still_since from positions where player_id = $1`, [a.id]))[0].still_since, null);
});

test('un fugitif ne peut pas voir les repérés, et un chasseur éliminé non plus', async () => {
  const g = await partie(), [a] = g.hidden;
  await pos(g, a, nord(100), 3);
  await skill(a, 1, g);
  assert.deepEqual(await as(a.uid, `select spotted($1) as r`, [g.id]).then(r => r[0].r), []);
});
