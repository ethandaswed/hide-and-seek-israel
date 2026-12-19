// Nouveautés v16 : mode Imposteur, réunions et votes, contamination, qui voit qui, objectifs, vocal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rows, as, LAT, LNG } from './banc.mjs';

let serial = 0;
const north = (m) => LAT + m / 111320;

/** Partie en cours (lancée depuis 2 min). opts : imposter, hunters, cfg, spectators */
async function make(n, { imposter = false, hunters = 1, cfg = {}, spectators = 0, mode = 'classic' } = {}) {
  const users = Array.from({ length: n + spectators }, randomUUID), code = 'V' + String(++serial).padStart(5, '0');
  const [{ id }] = await rows(`insert into games(code, name, lat, lng, radius, hunters, hiders, mode, host, imposter)
    values ($1, 'v16', ${LAT}, ${LNG}, 800, $2, $3, $4, $5, $6) returning id`, [code, imposter ? 0 : hunters, imposter ? n : n - hunters, mode, users[0], imposter]);
  if (Object.keys(cfg).length) await rows(`update games set cfg = cfg || $1::jsonb where id = $2`, [JSON.stringify(cfg), id]);
  const players = [];
  for (const [i, uid] of users.entries()) {
    const spec = i >= n;
    await as(uid, `select join_game($1, $2, $3)`, [code, 'J' + i, spec]);
    const [{ id: pid }] = await rows(`select id from players where game_id = $1 and user_id = $2`, [id, uid]);
    if (!imposter && !spec) await rows(`update players set want = $1 where id = $2`, [i < hunters ? 'hunter' : 'hider', pid]);
    players.push({ id: pid, uid, name: 'J' + i, spec });
  }
  await as(users[0], `select start_game($1)`, [id]);
  await rows(`update games set started_at = now() - interval '2 minutes' where id = $1`, [id]);
  for (const p of players) {
    const [r] = await rows(`select role from players where id = $1`, [p.id]);
    p.role = r.role;
    const [ir] = await rows(`select irole from roles where player_id = $1`, [p.id]);
    p.irole = ir?.irole;
  }
  return { id, code, players, by: (irole) => players.filter((p) => p.irole == irole) };
}
const at = (g, p, metresNord, metresEst = 0, heading = null) =>
  rows(`insert into positions(player_id, game_id, user_id, role, lat, lng, acc, age, heading)
    values ($1, $2, $3, (select role from players where id = $1), $4, $5, 5, 0, $6)
    on conflict (player_id) do update set lat = excluded.lat, lng = excluded.lng, heading = excluded.heading, updated_at = now(), acc = 5, age = 0`,
    [p.id, g.id, p.uid, north(metresNord), LNG + metresEst / (111320 * Math.cos(LAT * Math.PI / 180)), heading]);
const rpc = async (p, sql, params) => (await as(p.uid, `select ${sql} as r`, params))[0].r;
const game = async (g) => (await rows(`select status, winner, paused_at, extra_sec from games where id = $1`, [g.id]))[0];
const alive = async (p) => (await rows(`select alive from players where id = $1`, [p.id]))[0].alive;
const spread = async (g) => { for (const [i, p] of g.players.entries()) await at(g, p, 300 + i * 100); };   // tout le monde loin des autres
const endState = async (g) => { const { status, winner } = await game(g); return { status, winner }; };

// ---------------------------------------------------------------- Imposteur : les rôles
test('Imposteur : 1 imposteur de 4 à 6 joueurs, 2 à partir de 7, 3 à partir de 11', async () => {
  for (const [n, want] of [[4, 1], [6, 1], [7, 2], [10, 2], [11, 3], [14, 3]]) {
    const g = await make(n, { imposter: true });
    assert.equal(g.by('imposteur').length, want, `${n} joueurs`);
  }
});

test('Imposteur : espion et détective seulement si l’hôte les active', async () => {
  const a = await make(8, { imposter: true, cfg: { imp_spy: false, imp_det: false } });
  assert.equal(a.by('espion').length + a.by('detective').length, 0);
  const b = await make(8, { imposter: true, cfg: { imp_spy: true, imp_det: true } });
  assert.equal(b.by('espion').length, 1);
  assert.equal(b.by('detective').length, 1);
});

test('Imposteur : le nombre d’imposteurs est réglable et reste inférieur aux civils', async () => {
  const g = await make(5, { imposter: true, cfg: { imp_n: 3 } });
  assert.ok(g.by('imposteur').length <= 2);
});

test('Imposteur : refusé à moins de 4 joueurs', async () => {
  const users = [randomUUID(), randomUUID(), randomUUID()], code = 'V9' + String(++serial).padStart(4, '0');
  const [{ id }] = await rows(`insert into games(code, name, lat, lng, radius, hunters, hiders, mode, host, imposter)
    values ($1, 'x', ${LAT}, ${LNG}, 800, 0, 8, 'classic', $2, true) returning id`, [code, users[0]]);
  for (const u of users) await as(u, `select join_game($1, 'x')`, [code]);
  await assert.rejects(as(users[0], `select start_game($1)`, [id]), /CFG:v_imp4/);
});

test('Imposteur : les rôles secrets ne sont lisibles que par leur propriétaire', async () => {
  const g = await make(5, { imposter: true });
  const civil = g.by('civil')[0];
  const seen = await as(civil.uid, `select player_id from roles`);
  assert.deepEqual(seen.map((r) => r.player_id), [civil.id]);
  assert.deepEqual(await as(civil.uid, `select * from deaths`), []);
  assert.deepEqual(await as(civil.uid, `select * from votes`), []);
  assert.deepEqual(await as(civil.uid, `select * from voice_keys`), []);
});

test('Imposteur : à la fin de la partie, tous les rôles sont révélés', async () => {
  const g = await make(5, { imposter: true });
  await rows(`update games set status = 'ended', ended_at = now() where id = $1`, [g.id]);
  assert.equal((await as(g.by('civil')[0].uid, `select player_id from roles`)).length, 5);
});

// ---------------------------------------------------------------- Imposteur : éliminer
test('Imposteur : élimine un joueur proche, pas un joueur loin, recharge de 45 s au moins', async () => {
  const g = await make(6, { imposter: true });
  await spread(g);
  const [imp] = g.by('imposteur'), [v1, v2] = g.by('civil');
  await at(g, imp, 0); await at(g, v1, 5); await at(g, v2, 400);
  assert.equal((await rpc(imp, `imp_kill($1, $2)`, [g.id, v2.id])).fail, 'far');
  assert.equal((await rpc(imp, `imp_kill($1, $2)`, [g.id, v1.id])).ok, true);
  assert.equal(await alive(v1), false);
  await at(g, v2, 6);
  assert.equal((await rpc(imp, `imp_kill($1, $2)`, [g.id, v2.id])).fail, 'cooldown');
  const [{ s }] = await rows(`select extract(epoch from kill_at - now())::int s from roles where player_id = $1`, [imp.id]);
  assert.ok(s >= 44 && s <= 45, 'recharge ' + s);
  await rows(`update roles set kill_at = now() - interval '1 second' where player_id = $1`, [imp.id]);
  assert.equal((await rpc(imp, `imp_kill($1, $2)`, [g.id, v2.id])).ok, true);
});

test('Imposteur : un civil ne peut pas éliminer, un imposteur ne peut pas viser un imposteur', async () => {
  const g = await make(8, { imposter: true });
  await spread(g);
  const [c1, c2] = g.by('civil'), [i1, i2] = g.by('imposteur');
  await at(g, c1, 0); await at(g, c2, 3); await at(g, i1, 4); await at(g, i2, 5);
  assert.equal((await rpc(c1, `imp_kill($1, $2)`, [g.id, c2.id])).fail, 'invalid');
  assert.equal((await rpc(i1, `imp_kill($1, $2)`, [g.id, i2.id])).fail, 'invalid');
});

test('Imposteur : pas d’élimination avant la fin du temps de départ', async () => {
  const g = await make(5, { imposter: true });
  await spread(g);
  const [imp] = g.by('imposteur'), [v] = g.by('civil');
  await at(g, imp, 0); await at(g, v, 2);
  await rows(`update games set started_at = now() - interval '5 seconds' where id = $1`, [g.id]);
  assert.equal((await rpc(imp, `imp_kill($1, $2)`, [g.id, v.id])).fail, 'early');
});

test('Imposteur : les imposteurs gagnent quand ils sont aussi nombreux que les civils', async () => {
  const g = await make(5, { imposter: true, cfg: { imp_spy: false } });            // 1 imposteur, 4 civils
  await spread(g);
  const [imp] = g.by('imposteur'), civils = g.by('civil');
  const kill = async (v) => {
    await at(g, imp, 0); await at(g, v, 2);
    await rows(`update roles set kill_at = null where player_id = $1`, [imp.id]);
    return rpc(imp, `imp_kill($1, $2)`, [g.id, v.id]);
  };
  await kill(civils[0]); assert.equal((await game(g)).status, 'running');
  await kill(civils[1]); assert.equal((await game(g)).status, 'running');     // 1 imposteur contre 2 civils
  await kill(civils[2]);                                                       // 1 contre 1
  assert.deepEqual(await endState(g), { status: 'ended', winner: 'imposteur' });
});

test('Imposteur : les civils gagnent s’ils finissent tous leurs objectifs', async () => {
  const g = await make(5, { imposter: true, cfg: { imp_tasks: 2 } });
  for (const p of g.players.filter((p) => p.irole != 'imposteur')) await rows(`update players set missions = 2 where id = $1`, [p.id]);
  await as(g.players[0].uid, `select check_end($1)`, [g.id]);
  assert.deepEqual(await endState(g), { status: 'ended', winner: 'civil' });
});

test('Imposteur : chrono écoulé, les imposteurs encore en vie gagnent', async () => {
  const g = await make(5, { imposter: true });
  await rows(`update games set started_at = now() - interval '2 hours' where id = $1`, [g.id]);
  await as(g.players[0].uid, `select check_end($1)`, [g.id]);
  assert.deepEqual(await endState(g), { status: 'ended', winner: 'imposteur' });
});

test('Imposteur : un imposteur ne reçoit aucun objectif', async () => {
  const g = await make(5, { imposter: true });
  await spread(g);
  const [imp] = g.by('imposteur'), [civ] = g.by('civil');
  assert.equal(await rpc(imp, `mission_get($1)`, [g.id]), null);
  const m = await rpc(civ, `mission_get($1)`, [g.id]);
  assert.ok(m.list.length >= 1);
  assert.ok(m.list.every((x) => x.rew == 'p50'));
});

test('Imposteur : un joueur éliminé ne peut plus éliminer par code (aucun chasseur)', async () => {
  const g = await make(5, { imposter: true });
  const [imp] = g.by('imposteur'), [civ] = g.by('civil');
  const code = (await rows(`select code from secrets where player_id = $1`, [civ.id]))[0].code;
  assert.equal(await rpc(imp, `eliminate($1, $2)`, [g.id, code]), 'invalid');
});

// ---------------------------------------------------------------- Espion et détective
test('Espion : découvre un rôle, une seule fois', async () => {
  const g = await make(8, { imposter: true, cfg: { imp_spy: true } });
  const [spy] = g.by('espion'), [imp] = g.by('imposteur');
  const r = await rpc(spy, `imp_spy($1, $2)`, [g.id, imp.id]);
  assert.deepEqual([r.ok, r.irole], [true, 'imposteur']);
  assert.equal((await rpc(spy, `imp_spy($1, $2)`, [g.id, imp.id])).fail, 'used');
  assert.equal((await rpc(g.by('civil')[0], `imp_spy($1, $2)`, [g.id, imp.id])).fail, 'invalid');
});

test('Détective : voit 10 s la dernière personne proche d’un joueur éliminé', async () => {
  const g = await make(8, { imposter: true, cfg: { imp_det: true, imp_spy: false } });
  await spread(g);
  const [imp] = g.by('imposteur'), [det] = g.by('detective'), victim = g.by('civil')[0];
  await at(g, imp, 0); await at(g, victim, 4);
  await rpc(imp, `imp_kill($1, $2)`, [g.id, victim.id]);
  const r = await rpc(det, `imp_detect($1, $2)`, [g.id, victim.id]);
  assert.equal(r.ok, true);
  const info = await rpc(det, `imp_info($1)`, [g.id]);
  assert.equal(info.trace.name, imp.name);
  assert.ok(info.trace.left <= 10);
  assert.equal((await rpc(det, `imp_detect($1, $2)`, [g.id, victim.id])).fail, 'cooldown');
});

test('Imposteur : imp_info donne à chacun seulement ce qu’il peut savoir', async () => {
  const g = await make(8, { imposter: true });
  await spread(g);
  const [i1, i2] = g.by('imposteur'), civ = g.by('civil')[0];
  await at(g, i1, 0); await at(g, civ, 5);
  const a = await rpc(i1, `imp_info($1)`, [g.id]);
  assert.equal(a.irole, 'imposteur');
  assert.deepEqual(a.imps.map((x) => x.id), [i2.id]);
  assert.deepEqual(a.near.map((x) => x.id), [civ.id]);
  const b = await rpc(civ, `imp_info($1)`, [g.id]);
  assert.equal(b.irole, 'civil');
  assert.deepEqual(b.imps, []);
  assert.deepEqual(b.near, []);
  assert.ok(b.total > 0);
});

// ---------------------------------------------------------------- Réunions et votes
test('Réunion d’urgence : une fois par joueur, la partie se met en pause', async () => {
  const g = await make(5, { imposter: true });
  const [a, b] = g.players;
  assert.equal((await rpc(a, `call_meeting($1, 'emergency')`, [g.id])).ok, true);
  assert.notEqual((await game(g)).paused_at, null);
  assert.equal((await rpc(b, `call_meeting($1, 'emergency')`, [g.id])).fail, 'busy');
  await rows(`update meetings set vote_until = now() - interval '1 second', talk_until = now() - interval '2 seconds' where game_id = $1`, [g.id]);
  await rpc(a, `meeting_state($1)`, [g.id]);
  assert.equal((await game(g)).paused_at, null);
  assert.equal((await rpc(a, `call_meeting($1, 'emergency')`, [g.id])).fail, 'used');
  assert.equal((await rpc(b, `call_meeting($1, 'emergency')`, [g.id])).ok, true);
});

test('Réunion : le chrono et les temps de recharge ne comptent pas la pause', async () => {
  const g = await make(5, { imposter: true });
  const [imp] = g.by('imposteur');
  await rows(`update roles set kill_at = now() + interval '30 seconds' where player_id = $1`, [imp.id]);
  const s0 = 20;                 // la réunion commence 20 s après le début de la partie (120 s - 100 s)
  await rpc(g.players[0], `call_meeting($1, 'emergency')`, [g.id]);
  await rows(`update meetings set created_at = now() - interval '100 seconds', talk_until = now() - interval '60 seconds', vote_until = now() - interval '1 second' where game_id = $1`, [g.id]);
  await rows(`update games set paused_at = now() - interval '100 seconds' where id = $1`, [g.id]);
  await rpc(g.players[0], `meeting_state($1)`, [g.id]);
  const [{ s1, k }] = await rows(`select extract(epoch from now() - started_at)::int s1, extract(epoch from kill_at - now())::int k from games, roles where games.id = $1 and roles.player_id = $2`, [g.id, imp.id]);
  assert.ok(Math.abs(s1 - s0) <= 3, `chrono ${s0} -> ${s1}`);
  assert.ok(k >= 125, 'recharge décalée ' + k);
});

async function meetingWithVotes(g, votes) {      // votes : [[votant, cible|null], …]
  await rpc(g.players[0], `call_meeting($1, 'emergency')`, [g.id]);
  await rows(`update meetings set talk_until = now() - interval '1 second', vote_until = now() + interval '30 seconds' where game_id = $1`, [g.id]);
  for (const [v, t] of votes) assert.equal((await rpc(v, `cast_vote($1, $2)`, [g.id, t ? t.id : null])).ok, true);
  await rows(`update meetings set vote_until = now() - interval '1 second' where game_id = $1`, [g.id]);
  const s = await rpc(g.players[1], `meeting_state($1)`, [g.id]);
  return s.last.result;
}

test('Vote : le joueur le plus voté est éliminé et son rôle est révélé', async () => {
  const g = await make(6, { imposter: true });
  const [imp] = g.by('imposteur'), others = g.players.filter((p) => p != imp);
  const res = await meetingWithVotes(g, [[others[0], imp], [others[1], imp], [others[2], imp], [others[3], null], [imp, others[0]]]);
  assert.equal(res.eject, imp.id);
  assert.equal(res.irole, 'imposteur');
  assert.equal(await alive(imp), false);
  assert.equal((await game(g)).winner, 'civil');                // tous les imposteurs sont éliminés
});

test('Vote : égalité, personne n’est éliminé', async () => {
  const g = await make(6, { imposter: true });
  const [a, b, c, d] = g.players;
  const res = await meetingWithVotes(g, [[a, c], [b, c], [c, d], [d, d]]);
  assert.equal(res.eject, null);
  assert.equal(res.tie, true);
  for (const p of g.players) assert.equal(await alive(p), true);
});

test('Vote : « passer » majoritaire, personne n’est éliminé', async () => {
  const g = await make(6, { imposter: true });
  const [a, b, c, d] = g.players;
  const res = await meetingWithVotes(g, [[a, null], [b, null], [c, d]]);
  assert.equal(res.eject, null);
  assert.equal(await alive(d), true);
});

test('Vote : option « ne pas révéler le rôle »', async () => {
  const g = await make(6, { imposter: true, cfg: { imp_reveal: false } });
  const [a, b, c, d] = g.players;
  const res = await meetingWithVotes(g, [[a, d], [b, d], [c, d]]);
  assert.equal(res.eject, d.id);
  assert.equal(res.irole, null);
});

test('Vote : pas de vote pendant la discussion, un seul vote par joueur, pas de vote d’un éliminé', async () => {
  const g = await make(6, { imposter: true });
  await rpc(g.players[0], `call_meeting($1, 'emergency')`, [g.id]);
  assert.equal((await rpc(g.players[1], `cast_vote($1, $2)`, [g.id, g.players[2].id])).fail, 'early');
  await rows(`update meetings set talk_until = now() - interval '1 second' where game_id = $1`, [g.id]);
  assert.equal((await rpc(g.players[1], `cast_vote($1, $2)`, [g.id, g.players[2].id])).ok, true);
  assert.equal((await rpc(g.players[1], `cast_vote($1, $2)`, [g.id, g.players[3].id])).fail, 'used');
  await rows(`update players set alive = false where id = $1`, [g.players[4].id]);
  assert.equal((await rpc(g.players[4], `cast_vote($1, null)`, [g.id])).fail, 'invalid');
});

test('Réunion : tout le monde a voté, le vote se conclut sans attendre la fin du temps', async () => {
  const g = await make(4, { imposter: true });
  await rpc(g.players[0], `call_meeting($1, 'emergency')`, [g.id]);
  await rows(`update meetings set talk_until = now() - interval '1 second' where game_id = $1`, [g.id]);
  for (const p of g.players) await rpc(p, `cast_vote($1, null)`, [g.id]);
  const s = await rpc(g.players[0], `meeting_state($1)`, [g.id]);
  assert.equal(s.active, false);
  assert.equal(s.last.result.eject, null);
});

test('Signalement : il faut être près du corps, et un corps ne se signale qu’une fois', async () => {
  const g = await make(6, { imposter: true });
  await spread(g);
  const [imp] = g.by('imposteur'), [victim, witness, far] = g.by('civil');
  await at(g, imp, 0); await at(g, victim, 3);
  await rpc(imp, `imp_kill($1, $2)`, [g.id, victim.id]);
  await at(g, far, 500);
  assert.equal((await rpc(far, `call_meeting($1, 'report', $2)`, [g.id, victim.id])).fail, 'far');
  await at(g, witness, 10);
  const r = await rpc(witness, `call_meeting($1, 'report', $2)`, [g.id, victim.id]);
  assert.equal(r.ok, true);
  const s = await rpc(far, `meeting_state($1)`, [g.id]);
  assert.equal(s.kind, 'report');
  assert.equal(s.victim, victim.name);
  await rows(`update meetings set talk_until = now() - interval '2 seconds', vote_until = now() - interval '1 second' where game_id = $1`, [g.id]);
  await rpc(far, `meeting_state($1)`, [g.id]);
  assert.equal((await rpc(witness, `call_meeting($1, 'report', $2)`, [g.id, victim.id])).fail, 'invalid');
});

test('Pas d’élimination, ni d’objectif pendant une réunion', async () => {
  const g = await make(5, { imposter: true });
  await spread(g);
  const [imp] = g.by('imposteur'), [v] = g.by('civil');
  await at(g, imp, 0); await at(g, v, 2);
  await rpc(v, `call_meeting($1, 'emergency')`, [g.id]);
  assert.equal((await rpc(imp, `imp_kill($1, $2)`, [g.id, v.id])).fail, 'paused');
  assert.equal(await rpc(v, `mission_get($1)`, [g.id]), null);
});

// ---------------------------------------------------------------- Contamination
test('Contamination : un fugitif attrapé devient chasseur et reste en jeu', async () => {
  const g = await make(3, { hunters: 1, cfg: { contam: true } });
  const hunter = g.players.find((p) => p.role == 'hunter'), [h1, h2] = g.players.filter((p) => p.role == 'hider');
  const code = (await rows(`select code from secrets where player_id = $1`, [h1.id]))[0].code;
  assert.equal(await rpc(hunter, `eliminate($1, $2)`, [g.id, code]), 'ok');
  const [p] = await rows(`select role, alive, contaminated, orig_role from players where id = $1`, [h1.id]);
  assert.deepEqual(p, { role: 'hunter', alive: true, contaminated: true, orig_role: 'hider' });
  assert.equal((await game(g)).status, 'running');
  const code2 = (await rows(`select code from secrets where player_id = $1`, [h2.id]))[0].code;
  assert.equal(await rpc(h1, `eliminate($1, $2)`, [g.id, code2]), 'ok');         // le nouveau chasseur attrape à son tour
  assert.deepEqual(await endState(g), { status: 'ended', winner: 'hunter' });
  const ev = await rows(`select msg, who, info from events where game_id = $1 and msg = 'contam' order by id`, [g.id]);
  assert.equal(ev.length, 2);
});

test('Sans contamination : le fugitif attrapé est éliminé', async () => {
  const g = await make(3, { hunters: 1 });
  const hunter = g.players.find((p) => p.role == 'hunter'), [h1] = g.players.filter((p) => p.role == 'hider');
  const code = (await rows(`select code from secrets where player_id = $1`, [h1.id]))[0].code;
  await rpc(hunter, `eliminate($1, $2)`, [g.id, code]);
  assert.equal(await alive(h1), false);
});

test('Contamination : désactivée en mode Imposteur', async () => {
  const host = randomUUID();
  const [{ id }] = await rows(`insert into games(code, name, lat, lng, radius, hunters, hiders, mode, host, imposter)
    values ('V8' || lpad(${++serial}::text, 4, '0'), 'x', ${LAT}, ${LNG}, 800, 2, 8, 'classic', $1, false) returning id`, [host]);
  await as(host, `select config_save($1, '{"mode":"imposter","contam":true}'::jsonb) as r`, [id]);
  const [r] = await rows(`select imposter, hunters, mode, cfg->'contam' as contam, cfg->'m_coop' as coop from games where id = $1`, [id]);
  assert.deepEqual(r, { imposter: true, hunters: 0, mode: 'classic', contam: false, coop: 0 });
  await as(host, `select config_save($1, '{"contam":true}'::jsonb)`, [id]);
  assert.equal((await rows(`select cfg->'contam' as c from games where id = $1`, [id]))[0].c, false);
  // en revenant à un mode normal, la contamination redevient possible
  await as(host, `select config_save($1, '{"mode":"classic"}'::jsonb)`, [id]);
  await as(host, `select config_save($1, '{"contam":true}'::jsonb)`, [id]);
  const [b] = await rows(`select imposter, hunters, cfg->'contam' as contam from games where id = $1`, [id]);
  assert.deepEqual(b, { imposter: false, hunters: 1, contam: true });
});

// ---------------------------------------------------------------- Qui voit qui
test('Alliés : on voit ses coéquipiers (avec leur direction), jamais les adversaires', async () => {
  const g = await make(5, { hunters: 2 });
  const hunters = g.players.filter((p) => p.role == 'hunter'), hiders = g.players.filter((p) => p.role == 'hider');
  await at(g, hunters[0], 0, 0, 90); await at(g, hunters[1], 20, 0, 180);
  for (const [i, h] of hiders.entries()) await at(g, h, 100 + i * 10, 0, 45);
  const v = await rpc(hiders[0], `map_view($1)`, [g.id]);
  assert.equal(v.k, 'team');
  assert.deepEqual(v.pts.map((p) => p.team).sort(), ['hider', 'hider']);
  assert.ok(v.pts.every((p) => p.hd == 45));
  assert.ok(!v.pts.some((p) => p.id == hiders[0].id));
  const vh = await rpc(hunters[0], `map_view($1)`, [g.id]);
  assert.deepEqual(vh.pts.map((p) => p.id), [hunters[1].id]);
  assert.equal(vh.pts[0].hd, 180);
  assert.ok(!vh.pts.some((p) => hiders.some((h) => h.id == p.id)));
});

test('Alliés : un joueur qui a coupé son GPS n’apparaît pas', async () => {
  const g = await make(4, { hunters: 1 });
  const [a, b] = g.players.filter((p) => p.role == 'hider');
  await at(g, a, 0); await at(g, b, 10);
  assert.equal((await rpc(a, `map_view($1)`, [g.id])).pts.length, 1);
  await rows(`delete from positions where player_id = $1`, [b.id]);
  assert.equal((await rpc(a, `map_view($1)`, [g.id])).pts.length, 0);
});

test('Temps pour se cacher : les chasseurs ne voient aucune position', async () => {
  const g = await make(4, { hunters: 2 });
  const hunters = g.players.filter((p) => p.role == 'hunter');
  await at(g, hunters[0], 0); await at(g, hunters[1], 10);
  assert.equal((await rpc(hunters[0], `map_view($1)`, [g.id])).pts.length, 1);
  await rows(`update games set started_at = now() - interval '10 seconds', head_start_sec = 120 where id = $1`, [g.id]);
  assert.equal((await rpc(hunters[0], `map_view($1)`, [g.id])).k, 'none');
  const hider = g.players.find((p) => p.role == 'hider');
  assert.equal((await rpc(hider, `map_view($1)`, [g.id])).k, 'team');
});

test('Spectateur : un joueur éliminé voit les deux équipes', async () => {
  const g = await make(5, { hunters: 2 });
  const hunters = g.players.filter((p) => p.role == 'hunter'), hiders = g.players.filter((p) => p.role == 'hider');
  for (const [i, p] of g.players.entries()) await at(g, p, i * 30);
  await rows(`update players set alive = false, out_reason = 'found' where id = $1`, [hiders[0].id]);
  const v = await rpc(hiders[0], `map_view($1)`, [g.id]);
  assert.equal(v.k, 'spec');
  assert.equal(v.pts.length, 4);
  assert.deepEqual([...new Set(v.pts.map((p) => p.team))].sort(), ['hider', 'hunter']);
  assert.equal(v.pts.filter((p) => p.team == 'hunter').length, hunters.length);
});

test('Spectateur pur : rejoint une partie en cours, voit tout, n’est pas compté comme joueur', async () => {
  const g = await make(4, { hunters: 1, spectators: 1 });
  const spec = g.players.find((p) => p.spec);
  const [p] = await rows(`select role, alive, spec from players where id = $1`, [spec.id]);
  assert.deepEqual(p, { role: 'spectator', alive: false, spec: true });
  for (const [i, q] of g.players.filter((q) => !q.spec).entries()) await at(g, q, i * 30);
  const v = await rpc(spec, `map_view($1)`, [g.id]);
  assert.equal(v.k, 'spec');
  assert.equal(v.pts.length, 4);
  // il peut aussi arriver après le lancement
  const late = randomUUID();
  await as(late, `select join_game($1, 'Tard', true)`, [g.code]);
  const [l] = await rows(`select role, alive from players where user_id = $1 and game_id = $2`, [late, g.id]);
  assert.deepEqual(l, { role: 'spectator', alive: false });
  await assert.rejects(as(randomUUID(), `select join_game($1, 'Tard', false)`, [g.code]), /déjà commencée/);
});

test('Spectateur : sa présence ne gêne ni le lancement ni les vérifications du salon', async () => {
  const host = randomUUID(), code = 'V7' + String(++serial).padStart(4, '0');
  const [{ id }] = await rows(`insert into games(code, name, lat, lng, radius, hunters, hiders, mode, host) values ($1, 'x', ${LAT}, ${LNG}, 800, 1, 1, 'classic', $2) returning id`, [code, host]);
  await as(host, `select join_game($1, 'A')`, [code]);
  await as(randomUUID(), `select join_game($1, 'B')`, [code]);
  await as(randomUUID(), `select join_game($1, 'Spec', true)`, [code]);       // 3 personnes pour 2 places : le spectateur ne compte pas
  await as(host, `select start_game($1)`, [id]);
  assert.equal((await rows(`select count(*)::int c from players where game_id = $1 and role in ('hunter', 'hider')`, [id]))[0].c, 2);
});

test('Imposteur : civils sans carte, imposteurs entre eux, éliminés voient les camps', async () => {
  const g = await make(7, { imposter: true });
  for (const [i, p] of g.players.entries()) await at(g, p, i * 40);
  const [i1, i2] = g.by('imposteur'), civ = g.by('civil')[0];
  assert.equal((await rpc(civ, `map_view($1)`, [g.id])).k, 'none');
  const v = await rpc(i1, `map_view($1)`, [g.id]);
  assert.deepEqual(v.pts.map((p) => p.id), [i2.id]);
  await rows(`update players set alive = false where id = $1`, [civ.id]);
  const s = await rpc(civ, `map_view($1)`, [g.id]);
  assert.equal(s.k, 'spec');
  assert.equal(s.pts.filter((p) => p.team == 'imposteur').length, 2);
});

// ---------------------------------------------------------------- Objectifs
async function finishMission(g, p, rew) {
  await rows(`delete from hmissions where player_id = $1`, [p.id]);
  const m = await rpc(p, `mission_get($1)`, [g.id]);
  const idx = m.list[0].idx, phase = m.phase;
  await rows(`update hmissions set rew = $2, type = 'hold' where player_id = $1 and idx = $3`, [p.id, rew, idx]);
  const pt = (await rows(`select pts from hmissions where player_id = $1 and idx = $2`, [p.id, idx]))[0].pts[0];
  await rows(`insert into positions(player_id, game_id, user_id, role, lat, lng, acc, age) values ($1, $2, $3, 'hider', $4, $5, 5, 0)
    on conflict (player_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now(), acc = 5, age = 0`, [p.id, g.id, p.uid, pt.lat, pt.lng]);
  await rpc(p, `mission_start($1, $2)`, [g.id, idx]);
  await rows(`update hmissions set started_at = now() - interval '60 seconds' where player_id = $1 and idx = $2 and phase = $3`, [p.id, idx, phase]);
  return rpc(p, `mission_finish($1, null, $2)`, [g.id, idx]);
}

test('Objectif fugitif : du temps est ajouté au chrono et tout le monde est prévenu', async () => {
  const g = await make(4, { hunters: 1, cfg: { obj_time: 45 } });
  const hider = g.players.find((p) => p.role == 'hider');
  const r = await finishMission(g, hider, 'time');
  assert.equal(r.done, true);
  assert.equal((await game(g)).extra_sec, 45);
  const [e] = await rows(`select team, msg, who, info from events where game_id = $1 and msg = 'obj_time'`, [g.id]);
  assert.deepEqual(e, { team: 'all', msg: 'obj_time', who: hider.name, info: '45' });
  // une alerte « all » est lue par un chasseur ET par un fugitif
  const hunter = g.players.find((p) => p.role == 'hunter');
  assert.equal((await as(hunter.uid, `select msg from events where msg = 'obj_time'`)).length, 1);
  assert.equal((await as(hider.uid, `select msg from events where msg = 'obj_time'`)).length, 1);
});

test('Objectif fugitif : le temps ajouté repousse la fin de partie', async () => {
  const g = await make(3, { hunters: 1 });
  await rows(`update games set started_at = now() - (duration_min * 60 + 10) * interval '1 second', extra_sec = 60 where id = $1`, [g.id]);
  await as(g.players[0].uid, `select check_end($1)`, [g.id]);
  assert.equal((await game(g)).status, 'running');
  await rows(`update games set extra_sec = 0 where id = $1`, [g.id]);
  await as(g.players[0].uid, `select check_end($1)`, [g.id]);
  assert.equal((await game(g)).status, 'ended');
});

test('Objectif fugitif : invisible quelques secondes', async () => {
  const g = await make(4, { hunters: 1, cfg: { obj_invis: 20 } });
  const hider = g.players.find((p) => p.role == 'hider');
  await finishMission(g, hider, 'invis');
  const [{ s }] = await rows(`select extract(epoch from cloak_until - now())::int s from players where id = $1`, [hider.id]);
  assert.ok(s >= 18 && s <= 20);
});

test('Objectif fugitif : libère un coéquipier attrapé', async () => {
  const g = await make(4, { hunters: 1 });
  const [a, b] = g.players.filter((p) => p.role == 'hider');
  await rows(`update players set alive = false, found_at = now(), out_reason = 'found' where id = $1`, [b.id]);
  await finishMission(g, a, 'free');
  assert.equal(await alive(b), true);
  const [e] = await rows(`select who, info from events where game_id = $1 and msg = 'obj_free'`, [g.id]);
  assert.deepEqual(e, { who: a.name, info: b.name });
});

test('Objectif fugitif : personne à libérer, il devient invisible', async () => {
  const g = await make(4, { hunters: 1 });
  const a = g.players.find((p) => p.role == 'hider');
  await finishMission(g, a, 'free');
  assert.equal((await rows(`select msg from events where game_id = $1 and msg = 'obj_invis'`, [g.id])).length, 1);
});

test('Objectif fugitif : les nouvelles récompenses sont proposées', async () => {
  const seen = new Set();
  for (let i = 0; i < 6; i++) {
    const g = await make(4, { hunters: 1, cfg: { m_choices: 4 } });
    for (const p of g.players.filter((p) => p.role == 'hider')) {
      const m = await rpc(p, `mission_get($1)`, [g.id]);
      m.list.forEach((x) => seen.add(x.rew));
    }
  }
  for (const r of ['time', 'invis', 'free']) assert.ok(seen.has(r), `récompense ${r} jamais proposée : ${[...seen]}`);
});

test('Objectif chasseur : tenir le poste révèle un fugitif, visible seulement par les chasseurs', async () => {
  const g = await make(4, { hunters: 1, cfg: { h_reward: 'reveal', h_hold: 10, h_reveal: 12 } });
  const hunter = g.players.find((p) => p.role == 'hunter'), [h1] = g.players.filter((p) => p.role == 'hider');
  const o = await rpc(hunter, `hobj_get($1)`, [g.id]);
  assert.equal(o.rew, 'reveal');
  await rows(`insert into positions(player_id, game_id, user_id, role, lat, lng, acc, age) values ($1, $2, $3, 'hunter', $4, $5, 5, 0)
    on conflict (player_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now()`, [hunter.id, g.id, hunter.uid, o.lat, o.lng]);
  await at(g, h1, 120);
  await rows(`update hobj set progress = 8, ticked_at = now() - interval '4 seconds' where game_id = $1`, [g.id]);
  const done = await rpc(hunter, `hobj_get($1)`, [g.id]);
  assert.equal(done.done, true);
  const rev = await rpc(hunter, `revealed($1)`, [g.id]);
  assert.equal(rev.name, h1.name);
  assert.ok(rev.left <= 12 && rev.left > 0);
  assert.equal(await rpc(h1, `revealed($1)`, [g.id]), null);
  assert.equal((await rows(`select msg from events where game_id = $1 and msg = 'hobj_reveal'`, [g.id])).length, 1);
});

test('Objectif chasseur : la zone se réduit', async () => {
  const g = await make(4, { hunters: 1, cfg: { h_reward: 'shrink', h_hold: 5, h_shrink: 60 } });
  const hunter = g.players.find((p) => p.role == 'hunter');
  const o = await rpc(hunter, `hobj_get($1)`, [g.id]);
  await rows(`insert into positions(player_id, game_id, user_id, role, lat, lng, acc, age) values ($1, $2, $3, 'hunter', $4, $5, 5, 0)
    on conflict (player_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now()`, [hunter.id, g.id, hunter.uid, o.lat, o.lng]);
  await rows(`update hobj set progress = 4, ticked_at = now() - interval '4 seconds' where game_id = $1`, [g.id]);
  await rpc(hunter, `hobj_get($1)`, [g.id]);
  const [{ s }] = await rows(`select extract(epoch from confine_until - now())::int s from games where id = $1`, [g.id]);
  assert.ok(s > 50 && s <= 60);
});

test('Objectif chasseur : rien à faire pendant le temps pour se cacher, ni pour un fugitif', async () => {
  const g = await make(3, { hunters: 1 });
  const hunter = g.players.find((p) => p.role == 'hunter'), hider = g.players.find((p) => p.role == 'hider');
  assert.equal(await rpc(hider, `hobj_get($1)`, [g.id]), null);
  await rows(`update games set started_at = now() - interval '5 seconds', head_start_sec = 120 where id = $1`, [g.id]);
  assert.equal(await rpc(hunter, `hobj_get($1)`, [g.id]), null);
});

// ---------------------------------------------------------------- Vocal
const chans = async (p, g) => {
  const r = await rpc(p, `voice_channels($1)`, [g.id]);
  return { talk: r.talk, listen: r.listen.map((x) => x.chan).sort() };
};

test('Talkie-walkie : chaque équipe n’a accès qu’à son canal', async () => {
  const g = await make(4, { hunters: 1 });
  const hunter = g.players.find((p) => p.role == 'hunter'), hider = g.players.find((p) => p.role == 'hider');
  assert.deepEqual(await chans(hunter, g), { talk: 'hunter', listen: ['hunter'] });
  assert.deepEqual(await chans(hider, g), { talk: 'hider', listen: ['hider'] });
  const kh = (await rpc(hunter, `voice_channels($1)`, [g.id])).listen[0].key, kx = (await rpc(hider, `voice_channels($1)`, [g.id])).listen[0].key;
  assert.notEqual(kh, kx);
});

test('Talkie-walkie : un éliminé écoute mais ne parle plus à son équipe, il parle aux autres éliminés', async () => {
  const g = await make(4, { hunters: 1 });
  const hider = g.players.find((p) => p.role == 'hider');
  await rows(`update players set alive = false, out_reason = 'found' where id = $1`, [hider.id]);
  assert.deepEqual(await chans(hider, g), { talk: 'spec', listen: ['hider', 'spec'] });
});

test('Talkie-walkie : un spectateur ne parle qu’aux spectateurs', async () => {
  const g = await make(4, { hunters: 1, spectators: 1 });
  assert.deepEqual(await chans(g.players.find((p) => p.spec), g), { talk: 'spec', listen: ['spec'] });
});

test('Talkie-walkie : contamination, le fugitif passe sur le canal des chasseurs', async () => {
  const g = await make(3, { hunters: 1, cfg: { contam: true } });
  const hunter = g.players.find((p) => p.role == 'hunter'), h = g.players.find((p) => p.role == 'hider');
  assert.equal((await chans(h, g)).talk, 'hider');
  const code = (await rows(`select code from secrets where player_id = $1`, [h.id]))[0].code;
  await rpc(hunter, `eliminate($1, $2)`, [g.id, code]);
  assert.deepEqual(await chans(h, g), { talk: 'hunter', listen: ['hunter'] });
});

test('Talkie-walkie : mode Imposteur, pas de canal d’équipe, vocal ouvert pendant la réunion, canal privé des imposteurs', async () => {
  const g = await make(6, { imposter: true });
  const civ = g.by('civil')[0], imp = g.by('imposteur')[0];
  assert.deepEqual(await chans(civ, g), { talk: null, listen: [] });
  assert.deepEqual(await chans(imp, g), { talk: 'imp', listen: ['imp'] });
  await rpc(civ, `call_meeting($1, 'emergency')`, [g.id]);
  assert.deepEqual(await chans(civ, g), { talk: 'all', listen: ['all'] });
  assert.deepEqual(await chans(imp, g), { talk: 'all', listen: ['all', 'imp'] });
  // un éliminé écoute la réunion mais ne parle pas aux joueurs en jeu
  await rows(`update players set alive = false where id = $1`, [civ.id]);
  assert.deepEqual(await chans(civ, g), { talk: 'spec', listen: ['all', 'spec'] });
});

test('Talkie-walkie : l’hôte peut couper le canal privé des imposteurs', async () => {
  const g = await make(6, { imposter: true, cfg: { imp_radio: false } });
  assert.deepEqual(await chans(g.by('imposteur')[0], g), { talk: null, listen: [] });
});
