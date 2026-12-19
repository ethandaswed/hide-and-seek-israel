// Banc commun : le vrai SQL du serveur dans un Postgres en mémoire (aucun compte Supabase touché).
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
create publication supabase_realtime;`);
const FILES = ['schema', ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 16, 16].map(v => 'migration_v' + v)];
for (const f of FILES) await db.exec(fs.readFileSync(new URL(`../${f}.sql`, import.meta.url), 'utf8'));

export const rows = async (sql, p) => (await db.query(sql, p)).rows;
// Appel fait par un téléphone : mêmes droits qu'un joueur sur Supabase
export async function as(uid, sql, p) {
  await db.exec(`set test.uid = '${uid}'; set role authenticated;`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role; reset test.uid;'); }
}

export const LAT = 32.08, LNG = 34.78;
let serial = 0;
// Partie lancée depuis 2 minutes : 1 chasseur et `hiders` fugitifs
export async function start(hiders = 2) {
  const users = Array.from({ length: hiders + 1 }, randomUUID), code = 'T' + String(++serial).padStart(5, '0');
  const [{ id }] = await rows(`insert into games(code, name, lat, lng, radius, hunters, hiders, mode, host)
    values ($1, 'test', ${LAT}, ${LNG}, 800, 1, ${hiders}, 'classic', $2) returning id`, [code, users[0]]);
  const players = [];
  for (const [i, uid] of users.entries()) {
    await as(uid, `select join_game($1, $2)`, [code, 'J' + i]);
    const [{ id: pid }] = await rows(`select id from players where game_id = $1 and user_id = $2`, [id, uid]);
    await rows(`update players set want = $1 where id = $2`, [i ? 'hider' : 'hunter', pid]);
    players.push({ id: pid, uid });
  }
  await as(users[0], `select start_game($1)`, [id]);
  await rows(`update games set started_at = now() - interval '2 minutes' where id = $1`, [id]);
  for (const p of players.slice(1)) p.code = (await rows(`select code from secrets where player_id = $1`, [p.id]))[0].code;
  const [hunter, ...hidden] = players;
  return { id, hunter, hidden };
}
export const game = async g => (await rows(`select status, winner,
  extract(epoch from ended_at - started_at)::int as secondes from games where id = $1`, [g.id]))[0];
export const enJeu = async p => (await rows(`select alive from players where id = $1`, [p.id]))[0].alive;
export const found = async (g, p) => (await as(g.hunter.uid, `select eliminate($1, $2) as r`, [g.id, p.code]))[0].r;
export const check = (g, p = g.hunter) => as(p.uid, `select check_end($1)`, [g.id]);
export const timeUp = g => rows(`update games set started_at = now() - (duration_min + 1) * interval '1 minute' where id = $1`, [g.id]);
export const gps = (g, p, metresNord) => as(p.uid, `insert into positions(player_id, game_id, role, lat, lng, acc, age)
  values ($1, $2, 'hider', $3, ${LNG}, 5, 0)
  on conflict (player_id) do update set lat = excluded.lat, lng = excluded.lng, acc = 5, age = 0`, [p.id, g.id, LAT + metresNord / 111320]);
// Sort de la zone et laisse passer le délai de retour
export async function outOfZone(g, p) {
  await gps(g, p, 1500);
  await rows(`update players set out_until = now() - interval '1 second' where id = $1`, [p.id]);
  await gps(g, p, 1501);
}

