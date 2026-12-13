-- À exécuter APRÈS schema.sql et migration_v2.sql
alter table games add column if not exists shrink_sec int not null default 240 check (shrink_sec between 60 and 900);
alter table games add column if not exists mode text not null default 'classic';
alter table players add column if not exists ability text;
alter table players add column if not exists power_at timestamptz;

-- Limite de joueurs = chasseurs + cachés choisis à la création
create or replace function join_game(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where code = upper(p_code);
  if not found then raise exception 'Code invalide'; end if;
  if not exists (select 1 from players where game_id = g.id and user_id = auth.uid()) then
    if g.status <> 'lobby' then raise exception 'Partie déjà commencée'; end if;
    if (select count(*) from players where game_id = g.id) >= g.hunters + g.hiders then raise exception 'Partie pleine'; end if;
  end if;
  insert into players(game_id, name) values (g.id, left(p_name, 20))
    on conflict (game_id, user_id) do update set name = excluded.name;
  return g.id;
end $$;

-- Lancement: rôles + codes + pouvoirs (mode "powers")
create or replace function start_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; n int;
begin
  select * into g from games where id = p_game;
  if g.host <> auth.uid() or g.status <> 'lobby' then raise exception 'Interdit'; end if;
  select count(*) into n from players where game_id = p_game;
  if n < 2 then raise exception 'Min. 2 joueurs'; end if;
  update players set role = case when x.rn <= least(g.hunters, n - 1) then 'hunter' else 'hider' end
    from (select id, row_number() over (order by random()) rn from players where game_id = p_game) x
    where players.id = x.id;
  insert into secrets select id, lpad((floor(random() * 100000))::int::text, 5, '0')
    from players where game_id = p_game and role = 'hider';
  if g.mode = 'powers' then
    update players set ability = case when role = 'hunter'
      then (array['radar','drone'])[1 + floor(random() * 2)::int]
      else (array['scan','shield'])[1 + floor(random() * 2)::int] end
    where game_id = p_game;
  end if;
  update games set status = 'running', started_at = now() where id = p_game;
end $$;

-- Missions: intervalle de zone réglable
create or replace function mission_info(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'running';
  if g.id is null or not exists (select 1 from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive)
    then return null; end if;
  return hs_mission(g, floor(extract(epoch from now() - g.started_at) / g.shrink_sec)::int);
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
    if 111320 * sqrt(power(ps.lat - (m->>'lat')::float, 2) + power((ps.lng - (m->>'lng')::float) * cos(radians(ps.lat)), 2)) > 45
      then return null; end if;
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

-- Indice de 5 s pour les chasseurs à l'ouverture de la chasse (zone floue ~400 m, jamais le GPS exact)
create or replace function start_hint(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; la double precision; lo double precision;
begin
  select * into g from games where id = p_game and status = 'running';
  if g.id is null or not exists (select 1 from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive)
    then return null; end if;
  if now() < g.started_at + g.head_start_sec * interval '1 second'
     or now() > g.started_at + (g.head_start_sec + 20) * interval '1 second' then return null; end if;
  select avg(lat), avg(lng) into la, lo from positions
    where game_id = p_game and role = 'hider' and updated_at > now() - interval '60 seconds';
  if la is null then return null; end if;
  return json_build_object('lat', round(la * 250) / 250, 'lng', round(lo * 250) / 250, 'r', 400, 'sec', 5);
end $$;

-- Pouvoirs: radar / drone (chasseurs), scan / bouclier (cachés). Recharge 90 s.
create or replace function use_power(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; mine positions; la double precision; lo double precision; n int;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and ability is not null;
  if g.id is null or pl.id is null then return null; end if;
  if pl.power_at is not null and now() < pl.power_at + interval '90 seconds' then raise exception 'Recharge en cours'; end if;
  if pl.role = 'hunter' and now() < g.started_at + g.head_start_sec * interval '1 second'
    then raise exception 'Chasse pas encore ouverte'; end if;
  if pl.ability in ('radar', 'scan') then
    select avg(lat), avg(lng) into la, lo from positions
      where game_id = p_game and role = case when pl.ability = 'radar' then 'hider' else 'hunter' end
        and updated_at > now() - interval '60 seconds';
    if la is null then return null; end if;
    update players set power_at = now() where id = pl.id;
    return json_build_object('kind', pl.ability, 'lat', round(la * 250) / 250, 'lng', round(lo * 250) / 250, 'r', 350, 'sec', 6);
  elsif pl.ability = 'drone' then
    select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';
    if mine.player_id is null then return null; end if;
    select count(*) into n from positions po join players p on p.id = po.player_id
      where po.game_id = p_game and po.role = 'hider' and p.alive and po.updated_at > now() - interval '60 seconds'
        and 111320 * sqrt(power(po.lat - mine.lat, 2) + power((po.lng - mine.lng) * cos(radians(mine.lat)), 2)) <= 120;
    update players set power_at = now() where id = pl.id;
    return json_build_object('kind', 'drone', 'count', n, 'sec', 6);
  else
    update players set power_at = now(), shield_until = now() + interval '15 seconds' where id = pl.id;
    return json_build_object('kind', 'shield', 'sec', 15);
  end if;
end $$;

grant execute on all functions in schema public to anon, authenticated;
