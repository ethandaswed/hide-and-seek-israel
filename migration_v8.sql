-- À exécuter APRÈS migration_v7.sql (peut être relancé sans risque)
-- Élimination hors zone, salon (prêt / rôle / réglages), revanche, départ de l'hôte
alter table games add column if not exists next_code text;
alter table players add column if not exists ready boolean not null default false;
alter table players add column if not exists want text;
alter table players add column if not exists out_until timestamptz;
alter table players add column if not exists out_reason text;
alter table players add column if not exists kills int not null default 0;
alter table positions add column if not exists acc double precision;

-- Heure du serveur : tous les téléphones affichent les mêmes chronos
create or replace function hs_now() returns timestamptz language sql volatile as $$ select clock_timestamp() $$;

-- Rayon de la zone à cet instant (même calcul que la carte du site)
create or replace function hs_zone_radius(g games) returns double precision language sql stable as $$
  select greatest(30, g.radius * power(0.7,
    floor(extract(epoch from now() - g.started_at) / g.shrink_sec)
    + case when g.confine_until > now() then 1 else 0 end)) $$;

-- Sortie de zone : le serveur décide, à partir de positions GPS récentes et assez précises.
-- Délai = le temps de revenir en marchant (1 m/s), entre 30 s et 4 min.
create or replace function hs_zone_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare g games; p players; dd double precision;
begin
  select * into g from games where id = new.game_id and status = 'running';
  if g.id is null or now() < g.started_at + g.head_start_sec * interval '1 second' then return new; end if;
  if new.acc is null or new.acc > 100 then return new; end if;  -- mesure trop floue : elle ne prouve rien
  select * into p from players where id = new.player_id and alive for update;
  if p.id is null then return new; end if;
  dd := hs_m(new.lat, new.lng, g.lat, g.lng) - hs_zone_radius(g);
  if dd <= 10 + least(new.acc, 50) then
    if p.out_until is not null then update players set out_until = null where id = p.id; end if;
  elsif p.out_until is null then
    update players set out_until = now() + greatest(30, least(240, dd)) * interval '1 second' where id = p.id;
  elsif now() >= p.out_until then
    update players set alive = false, found_at = now(), out_reason = 'zone', out_until = null where id = p.id;
    perform check_end(g.id);
  end if;
  return new;
end $$;
drop trigger if exists hs_zone_t on positions;
create trigger hs_zone_t after insert or update on positions for each row execute function hs_zone_check();

create or replace function check_end(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; a int; n int; h int;
begin
  select * into g from games where id = p_game;
  if g.status <> 'running' then return; end if;
  select count(*) filter (where role = 'hider' and alive), count(*) filter (where role = 'hider'),
         count(*) filter (where role = 'hunter' and alive)
    into a, n, h from players where game_id = p_game;
  if now() >= g.started_at + g.duration_min * interval '1 minute' or a = 0 or (n > 1 and a <= 1) or h = 0 then
    update games set status = 'ended', ended_at = now() where id = p_game;
  end if;
end $$;

create or replace function eliminate(p_game uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare g games; h players; me players;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive;
  if g.id is null or me.id is null then return 'invalid'; end if;
  if now() < g.started_at + g.head_start_sec * interval '1 second' then return 'early'; end if;
  select p.* into h from players p join secrets s on s.player_id = p.id
    where p.game_id = p_game and p.alive and p.role = 'hider' and s.code = p_code limit 1;
  if h.id is null then return 'invalid'; end if;
  if h.shield_until > now() then return 'shield'; end if;
  update players set alive = false, found_at = now(), out_reason = 'found', out_until = null where id = h.id;
  update players set score = score + 100, kills = kills + 1 where id = me.id;
  perform check_end(p_game);
  return 'ok';
end $$;

-- Quitter : l'organisateur est remplacé pour que la partie ne reste pas bloquée
create or replace function leave_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  select status into st from games where id = p_game;
  if st = 'lobby' then
    delete from players where game_id = p_game and user_id = auth.uid();
  else
    update players set out_reason = case when alive and st = 'running' then 'left' else out_reason end,
      alive = case when st = 'running' then false else alive end,
      found_at = case when st = 'running' then coalesce(found_at, now()) else found_at end
      where game_id = p_game and user_id = auth.uid();
    delete from positions where game_id = p_game and user_id = auth.uid();
  end if;
  update games set host = coalesce(
      (select user_id from players where game_id = p_game and user_id <> auth.uid()
         order by alive desc, ready desc, id limit 1), host)
    where id = p_game and host = auth.uid();
  if st = 'running' then perform check_end(p_game); end if;
end $$;

create or replace function set_ready(p_game uuid, p_ready boolean) returns void
language sql security definer set search_path = public as $$
  update players set ready = p_ready where game_id = p_game and user_id = auth.uid()
    and (select status from games where id = p_game) = 'lobby' $$;

-- Rôle souhaité : le joueur pour lui-même, l'organisateur pour tous
create or replace function set_want(p_game uuid, p_player uuid, p_want text) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'lobby';
  if g.id is null then return; end if;
  if p_want is not null and p_want not in ('hunter', 'hider') then raise exception 'Rôle inconnu'; end if;
  update players set want = p_want where id = p_player and game_id = p_game
    and (user_id = auth.uid() or g.host = auth.uid());
end $$;

-- Zone et équipes, modifiables par l'organisateur tant que la partie n'est pas lancée
create or replace function update_game(p_game uuid, p_lat double precision, p_lng double precision, p_radius int, p_hunters int, p_hiders int) returns void
language plpgsql security definer set search_path = public as $$
declare g games; n int;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid();
  if g.id is null then raise exception 'Interdit'; end if;
  select count(*) into n from players where game_id = p_game;
  if p_hunters not between 1 and 10 or p_hiders not between 1 and 40 or p_hunters + p_hiders < n
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'Réglage refusé'; end if;
  if (g.lat, g.lng, g.radius) is distinct from (p_lat, p_lng, p_radius) then
    update players set ready = false where game_id = p_game and user_id <> auth.uid();
  end if;
  update games set lat = p_lat, lng = p_lng, radius = p_radius, hunters = p_hunters, hiders = p_hiders where id = p_game;
end $$;

-- Revanche : mêmes réglages, nouveau code, proposé à tous les joueurs de la partie terminée
create or replace function rematch(p_game uuid) returns text
language plpgsql security definer set search_path = public as $$
declare g games; c text; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select * into g from games where id = p_game and status = 'ended' for update;
  if g.id is null or not exists (select 1 from players where game_id = p_game and user_id = auth.uid()) then return null; end if;
  if g.next_code is not null then return g.next_code; end if;
  if g.host <> auth.uid() then return null; end if;
  select string_agg(substr(abc, 1 + floor(random() * 32)::int, 1), '') into c from generate_series(1, 6);
  insert into games(code, name, city, lat, lng, radius, hunters, hiders, duration_min, head_start_sec, shrink_sec, mode, host)
    values (c, g.name, g.city, g.lat, g.lng, g.radius, g.hunters, g.hiders, g.duration_min, g.head_start_sec, g.shrink_sec, g.mode, g.host);
  update games set next_code = c where id = p_game;
  return c;
end $$;

-- Lancement : les souhaits de rôle passent d'abord, puis le hasard ; personnages tirés au sort
create or replace function start_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; n int;
begin
  select * into g from games where id = p_game;
  if g.host <> auth.uid() or g.status <> 'lobby' then raise exception 'Interdit'; end if;
  select count(*) into n from players where game_id = p_game;
  if n < 2 then raise exception 'Min. 2 joueurs'; end if;
  update players set role = case when x.rn <= least(g.hunters, n - 1) then 'hunter' else 'hider' end
    from (select id, row_number() over (order by case want when 'hunter' then 0 when 'hider' then 2 else 1 end, random()) rn
            from players where game_id = p_game) x
    where players.id = x.id;
  insert into secrets select id, lpad((floor(random() * 100000))::int::text, 5, '0')
    from players where game_id = p_game and role = 'hider';
  if g.mode = 'powers' then
    update players set hero = k.arr[1 + (x.rn % 6)::int], skill_at = null, ult_used = false
      from (select id, row_number() over (partition by role order by random()) rn from players where game_id = p_game) x,
           (select array_agg(c order by random()) arr
              from unnest(array['sentinelle','spectre','eclaireur','leurre','lievre','artificier']) c) k
      where players.id = x.id;
  end if;
  update games set status = 'running', started_at = now() where id = p_game;
end $$;

-- Missions : ajout de la « Statue » (ne plus bouger)
create or replace function hs_mission(g games, ph int) returns json
language plpgsql immutable as $$
declare zr double precision; a double precision; d double precision;
begin
  zr := greatest(30, g.radius * power(0.7, ph));
  a := hs_u(g.code || ph || 'a') * 6.2831853;
  d := sqrt(hs_u(g.code || ph || 'd')) * zr * 0.6;
  return json_build_object('phase', ph,
    'type', (array['reach','stay','tap','still'])[1 + floor(hs_u(g.code || ph || 't') * 4)::int],
    'rew',  (array['p50','hint','shieldr','p100'])[1 + floor(hs_u(g.code || ph || 'r') * 4)::int],
    'lat', g.lat + d * cos(a) / 111320,
    'lng', g.lng + d * sin(a) / (111320 * cos(radians(g.lat))));
end $$;

create or replace function complete_mission(p_game uuid, p_phase int) returns text
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m json; ps positions; c int; rew text; ph int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if g.id is null or pl.id is null then return null; end if;
  ph := floor(extract(epoch from now() - g.started_at) / g.shrink_sec)::int;
  if p_phase <> ph then return null; end if;
  m := hs_mission(g, ph); rew := m->>'rew';
  if m->>'type' <> 'tap' then
    select * into ps from positions where player_id = pl.id and updated_at > now() - interval '20 seconds';
    if ps.player_id is null then return null; end if;
    if m->>'type' <> 'still' and hs_m(ps.lat, ps.lng, (m->>'lat')::float, (m->>'lng')::float) > 45 then return null; end if;
  end if;
  insert into missions_done values (pl.id, ph) on conflict do nothing;
  get diagnostics c = row_count;
  if c = 0 then return null; end if;
  update players set missions = missions + 1,
    score = score + case rew when 'p50' then 50 when 'p100' then 100 else 25 end,
    shield_until = case when rew = 'shieldr' then now() + interval '20 seconds' else shield_until end
  where id = pl.id;
  return rew;
end $$;

grant execute on function hs_now(), check_end(uuid), eliminate(uuid, text), leave_game(uuid), set_ready(uuid, boolean),
  set_want(uuid, uuid, text), update_game(uuid, double precision, double precision, int, int, int), rematch(uuid),
  start_game(uuid), complete_mission(uuid, int) to anon, authenticated;
