// Missions solo et d'équipe, et confidentialité des joueurs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, as, start, found, LNG } from './banc.mjs';

const place = (g, p, pt, plusNord = 0) => as(p.uid, `insert into positions(player_id, game_id, role, lat, lng, acc, age)
  values ($1, $2, 'hider', $3, $4, 5, 0)
  on conflict (player_id) do update set lat = excluded.lat, lng = excluded.lng, acc = 5, age = 0`,
  [p.id, g.id, pt.lat + plusNord / 111320, pt.lng]);
const coop = async (g, p) => (await as(p.uid, `select coop_get($1) as v`, [g.id]))[0].v;
const joueur = async p => (await rows(`select missions, skill_at from players where id = $1`, [p.id]))[0];
const LOIN = 300;

// Force un type de mission d'équipe, sur un point connu
async function mission(g, type, need) {
  await coop(g, g.hidden[0]);
  const A = { lat: 32.08, lng: LNG }, B = { lat: 32.082, lng: LNG };
  await rows(`delete from coop_acts where game_id = $1`, [g.id]);
  await rows(`update coop set type = $2, need = $3, pts = $4, progress = 0, ticked_at = null, holders = null, code = null where game_id = $1`,
    [g.id, type, need, JSON.stringify(type === 'split' ? [A, B] : [A])]);
  return { A, B };
}

test('rassemblement : la progression reste après un départ, et le nombre demandé baisse', async () => {
  const g = await start(3), [a, b, c] = g.hidden;
  const { A } = await mission(g, 'together', 3);
  await rows(`update players set skill_at = now() where id = $1`, [a.id]);
  await place(g, a, A);
  let v = await coop(g, a);
  assert.deepEqual([v.arrived, v.need, v.done], [1, 3, false]);
  await place(g, a, A, LOIN);  // a repart (ou perd la connexion) : son passage reste compté
  v = await coop(g, b);
  assert.deepEqual([v.arrived, v.done], [1, false]);
  assert.equal(v.people.find(p => p.name === 'J1').did, true);
  await found(g, c);  // un fugitif éliminé : plus que 2 demandés
  v = await coop(g, b);
  assert.deepEqual([v.need, v.done], [2, false]);
  await place(g, b, A);
  v = await coop(g, b);
  assert.equal(v.done, true);
  const r = await joueur(a);
  assert.deepEqual([r.missions, r.skill_at], [1, null]);  // récompense : pouvoir rechargé
});

test('rassemblement : un téléphone sans nouvelles depuis 3 minutes n’est plus attendu, et revient sans rien perdre', async () => {
  const g = await start(3), [a, b, c] = g.hidden;
  const { A } = await mission(g, 'together', 3);
  await place(g, c, A, LOIN);
  // le serveur date lui-même les positions : on coupe ce déclencheur le temps de vieillir celle-ci
  await rows('set session_replication_role = replica');
  await rows(`update positions set updated_at = now() - interval '4 minutes' where player_id = $1`, [c.id]);
  await rows('set session_replication_role = default');
  await place(g, a, A);
  let v = await coop(g, a);
  assert.deepEqual([v.arrived, v.need, v.done], [1, 2, false]);
  await place(g, c, A, LOIN);  // c se reconnecte : de nouveau attendu, le passage de a est toujours compté
  v = await coop(g, c);
  assert.deepEqual([v.arrived, v.need, v.done], [1, 3, false]);
  await place(g, b, A);
  await place(g, c, A);
  assert.equal((await coop(g, b)).done, true);
});

test('zone à tenir : le temps se cumule, se met en pause, et ne repart pas de zéro', async () => {
  const g = await start(2), [a, b] = g.hidden;
  const { A } = await mission(g, 'hold', 2);
  const passe = s => rows(`update coop set ticked_at = ticked_at - $2 * interval '1 second' where game_id = $1`, [g.id, s]);
  await place(g, a, A); await place(g, b, A);
  await coop(g, a); await passe(5);
  let v = await coop(g, a);
  assert.ok(v.progress > 0.2 && v.progress < 0.35, String(v.progress));
  await place(g, b, A, LOIN);
  const avant = (await coop(g, a)).progress;
  await passe(60);
  assert.equal((await coop(g, a)).progress, avant);
  await place(g, b, A);
  await rows(`update coop set progress = 17 where game_id = $1`, [g.id]);
  await coop(g, a); await passe(4);
  assert.equal((await coop(g, a)).done, true);
});

test('deux points : un seul fugitif restant peut valider les deux', async () => {
  const g = await start(2), [a, b] = g.hidden;
  const { A, B } = await mission(g, 'split', 2);
  await place(g, a, A);
  assert.equal((await coop(g, a)).done, false);
  await place(g, a, B);
  assert.equal((await coop(g, a)).done, false);  // à deux en jeu, il faut deux joueurs différents
  await found(g, b);
  assert.equal((await coop(g, a)).done, true);
});

test('code collectif : le chiffre d’un porteur éliminé est donné à l’équipe', async () => {
  const g = await start(2), [a, b] = g.hidden;
  const { A } = await mission(g, 'code', 2);
  await rows(`update coop set holders = array[$2::uuid, $3::uuid], code = '47' where game_id = $1`, [g.id, a.id, b.id]);
  await found(g, b);
  const v = await coop(g, a);
  assert.equal(v.digit, '4');
  assert.deepEqual(v.lost, [{ pos: 2, digit: '7' }]);
  await place(g, a, A);
  const [{ v: fin }] = await as(a.uid, `select coop_act($1, 0, '47') as v`, [g.id]);
  assert.equal(fin.done, true);
});

test('la vue d’une mission d’équipe ne contient la position d’aucun joueur', async () => {
  const g = await start(2);
  const { A } = await mission(g, 'together', 2);
  await place(g, g.hidden[1], A, 12);
  const v = await coop(g, g.hidden[0]);
  assert.deepEqual(Object.keys(v.people[0]).sort(), ['did', 'here', 'me', 'name']);
});

test('missions solo : seulement les cinq types courts', async () => {
  const vus = new Set();
  for (let i = 0; i < 12; i++) {
    const g = await start(2);
    for (const p of g.hidden) for (const m of (await as(p.uid, `select mission_get($1) as v`, [g.id]))[0].v.list) vus.add(m.type);
  }
  for (const t of vus) assert.ok(['terminal', 'chest', 'wires', 'scan', 'hold'].includes(t), t);
});

test('relier les fils : la bonne réponse valide la mission', async () => {
  const g = await start(2), [a] = g.hidden;
  const [{ v: m }] = await as(a.uid, `select mission_get($1) as v`, [g.id]);
  await rows(`update hmissions set type = 'wires', rew = 'recharge' where player_id = $1 and idx = 0`, [a.id]);
  await rows(`update players set skill_at = now() where id = $1`, [a.id]);
  await place(g, a, m.list[0].pts[0]);
  const [{ v: jeu }] = await as(a.uid, `select mission_start($1) as v`, [g.id]);
  assert.equal(jeu.wires.length, 4);
  const reponse = [0, 1, 2, 3].map(couleur => jeu.wires.indexOf(couleur)).join('');
  const [{ v: fin }] = await as(a.uid, `select mission_finish($1, $2) as v`, [g.id, reponse]);
  assert.equal(fin.done, true);
  assert.equal((await joueur(a)).skill_at, null);
});

test('on ne voit pas les joueurs des parties des autres', async () => {
  const g1 = await start(1), g2 = await start(1);
  const vus = await as(g1.hunter.uid, `select distinct game_id from players`);
  assert.deepEqual(vus.map(x => x.game_id), [g1.id]);
  assert.equal((await as(g2.hunter.uid, `select count(*)::int as n from players`))[0].n, 2);
});

const liste = async (p, g) => (await as(p.uid, `select mission_get($1) as v`, [g.id]))[0].v;

test('3 missions sont proposées en même temps, de types et d’endroits différents', async () => {
  const g = await start(2), [a] = g.hidden;
  const v = await liste(a, g);
  assert.equal(v.list.length, 3);
  assert.deepEqual(v.list.map(m => m.idx), [0, 1, 2]);
  assert.equal(new Set(v.list.map(m => m.type)).size, 3);
  assert.equal(new Set(v.list.map(m => m.pts[0].lat + ',' + m.pts[0].lng)).size, 3);
  assert.deepEqual((await liste(a, g)).list.map(m => m.type), v.list.map(m => m.type));  // la liste ne change pas
});

test('on choisit sa mission : la troisième d’abord, puis les autres', async () => {
  const g = await start(2), [a] = g.hidden;
  const { list } = await liste(a, g);
  await rows(`update hmissions set type = 'scan', rew = 'p50' where player_id = $1`, [a.id]);
  await rows(`update games set mission_dist = 25 where id = $1`, [g.id]);
  // loin du point de la mission 2 : refusé
  await place(g, a, list[0].pts[0]);
  const [{ v: loin }] = await as(a.uid, `select mission_start($1, 2) as v`, [g.id]);
  assert.equal(loin.fail, 'far');
  // sur le point de la mission 2 : elle démarre, et seule elle se termine
  await place(g, a, list[2].pts[0]);
  await as(a.uid, `select mission_start($1, 2) as v`, [g.id]);
  await rows(`update hmissions set started_at = now() - interval '60 seconds' where player_id = $1 and idx = 2`, [a.id]);
  const [{ v: autre }] = await as(a.uid, `select mission_finish($1, null, 0) as v`, [g.id]);
  assert.equal(autre.fail, 'restart');  // la mission 0 n'a pas été démarrée
  const [{ v: fin }] = await as(a.uid, `select mission_finish($1, null, 2) as v`, [g.id]);
  assert.equal(fin.done, true);
  const apres = await liste(a, g);
  assert.deepEqual(apres.list.map(m => m.done), [false, false, true]);
  assert.equal((await joueur(a)).missions, 1);
  // une mission faite ne se refait pas
  const [{ v: encore }] = await as(a.uid, `select mission_start($1, 2) as v`, [g.id]);
  assert.equal(encore, null);
});

test('changer de point une mission ne touche pas les autres, et ne tombe pas sur leur endroit', async () => {
  const g = await start(2), [a] = g.hidden;
  const { list } = await liste(a, g);
  const [{ v: neuf }] = await as(a.uid, `select mission_skip($1, 1) as v`, [g.id]);
  assert.equal(neuf.idx, 1);
  const apres = (await liste(a, g)).list;
  assert.deepEqual(apres[0].pts, list[0].pts);
  assert.deepEqual(apres[2].pts, list[2].pts);
  assert.notDeepEqual(apres[1].pts, list[1].pts);
  assert.equal(apres[1].skips, 1);
});

test('le réglage « missions proposées » : 1 redonne l’ancien fonctionnement', async () => {
  const g = await start(2), [a] = g.hidden;
  await rows(`update games set cfg = cfg || '{"m_choices": 1}' where id = $1`, [g.id]);
  assert.equal((await liste(a, g)).list.length, 1);
});

test('au changement d’étape, de nouvelles missions arrivent', async () => {
  const g = await start(2), [a] = g.hidden;
  const avant = await liste(a, g);
  await rows(`update games set started_at = now() - interval '9 minutes' where id = $1`, [g.id]);
  const apres = await liste(a, g);
  assert.notEqual(apres.phase, avant.phase);
  assert.equal(apres.list.length, 3);
});

test('le maximum de missions par fugitif est respecté', async () => {
  const g = await start(2), [a] = g.hidden;
  await rows(`update games set cfg = cfg || '{"m_solo": 2}' where id = $1`, [g.id]);
  assert.equal((await liste(a, g)).list.length, 2);
});
