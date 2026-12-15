// Zone aléatoire : cercles emboîtés tirés par le serveur, et élimination avec le cercle décalé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, as, start, enJeu, LAT, LNG } from './banc.mjs';

const M = 111320;
const metres = (a, b) => Math.hypot((a.lat - b.lat) * M, (a.lng - b.lng) * M * Math.cos((a.lat * Math.PI) / 180));
const plan = async g => (await rows(`select zone_plan from games where id = $1`, [g.id]))[0].zone_plan;
const sit = (g, p, lat, lng) => as(p.uid, `insert into positions(player_id, game_id, role, lat, lng, acc, age)
  values ($1, $2, 'hider', $3, $4, 5, 0)
  on conflict (player_id) do update set lat = excluded.lat, lng = excluded.lng, acc = 5, age = 0`, [p.id, g.id, lat, lng]);
const sortie = async p => (await rows(`select out_until from players where id = $1`, [p.id]))[0].out_until;

test('le serveur tire 15 cercles emboîtés, de plus en plus petits', async () => {
  for (let essai = 0; essai < 20; essai++) {
    const g = await start(2), z = await plan(g);
    assert.equal(z.length, 15);
    assert.deepEqual([z[0].lat, z[0].lng, z[0].r], [LAT, LNG, 800]);
    for (let i = 1; i < z.length; i++) {
      assert.ok(z[i].r >= 30 && z[i].r <= z[i - 1].r, `rayon ${i}`);
      assert.ok(metres(z[i], z[i - 1]) + z[i].r <= z[i - 1].r + 0.5, `le cercle ${i} sort du précédent`);
    }
  }
});

test('les cercles ne sont pas toujours centrés au même endroit', async () => {
  const centres = new Set();
  for (let i = 0; i < 5; i++) { const z = await plan(await start(2)); centres.add(z[3].lat + ',' + z[3].lng); }
  assert.ok(centres.size > 1);
});

test('au-delà de l’étape 1, le joueur est jugé avec le nouveau cercle', async () => {
  const g = await start(2), [dehors, dedans] = g.hidden;
  const centre1 = { lat: LAT + 0.003, lng: LNG };  // ≈ 334 m au nord
  await rows(`update games set zone_plan = $2 where id = $1`, [g.id, JSON.stringify([
    { lat: LAT, lng: LNG, r: 800 }, { ...centre1, r: 400 }])]);
  const sud = { lat: LAT - 0.003, lng: LNG };  // 334 m au sud : dans l'ancienne zone, hors de la nouvelle
  // étape 0 (2 minutes) : tout le monde est dans la zone
  await sit(g, dehors, sud.lat, sud.lng); await sit(g, dedans, centre1.lat, centre1.lng);
  assert.equal(await sortie(dehors), null);
  // étape 1 (5 minutes) : le premier est dehors, le second dedans
  await rows(`update games set started_at = now() - interval '5 minutes' where id = $1`, [g.id]);
  await sit(g, dehors, sud.lat, sud.lng); await sit(g, dedans, centre1.lat, centre1.lng);
  assert.notEqual(await sortie(dehors), null);
  assert.equal(await sortie(dedans), null);
  const [{ d1, d2 }] = await rows(`select hs_zone_dist(g, $2, $3) d1, hs_zone_dist(g, $4, $5) d2 from games g where id = $1`,
    [g.id, sud.lat, sud.lng, centre1.lat, centre1.lng]);
  assert.ok(d1 > 200 && d2 < -300);
  assert.equal(await enJeu(dehors), true);  // il a un délai pour revenir
});

test('une vieille partie sans plan garde l’ancienne règle', async () => {
  const g = await start(2);
  await rows(`update games set zone_plan = null, started_at = now() - interval '5 minutes' where id = $1`, [g.id]);
  const [{ r }] = await rows(`select hs_zone_radius(g) r from games g where id = $1`, [g.id]);
  assert.ok(Math.abs(r - 560) < 0.01);
});
