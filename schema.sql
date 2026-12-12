-- HIDE & SEEK ISRAEL — à exécuter dans Supabase > SQL Editor
-- Puis: Authentication > Providers > activer "Anonymous sign-ins"
create extension if not exists pgcrypto;

create table games(
  id uuid primary key default gen_random_uuid(),
  code text unique not null, name text not null, city text,
  lat double precision not null, lng double precision not null,
  radius int not null check (radius between 100 and 5000),
  hunters int not null default 1, hiders int not null default 3,
  duration_min int not null default 20, head_start_sec int not null default 90,
  status text not null default 'lobby',
  host uuid not null default auth.uid(),
  started_at timestamptz, ended_at timestamptz, created_at timestamptz default now());

create table players(
  id uuid primary key default gen_random_uuid(),
  game_id uuid references games on delete cascade,
  user_id uuid not null default auth.uid(),
  name text not null, role text, alive boolean default true,
  score int default 0, missions int default 0,
  found_at timestamptz, shield_until timestamptz,
  unique(game_id, user_id));

create table secrets(player_id uuid primary key references players on delete cascade, code text not null);
create table positions(
  player_id uuid primary key references players on delete cascade,
  game_id uuid, user_id uuid not null default auth.uid(), role text,
  lat double precision, lng double precision, updated_at timestamptz default now());
create table missions_done(player_id uuid references players on delete cascade, phase int, primary key(player_id, phase));

alter table games enable row level security;
alter table players enable row level security;
alter table secrets enable row level security;
alter table positions enable row level security;
alter table missions_done enable row level security;

create policy g_sel on games for select to authenticated using (true);
create policy g_ins on games for insert to authenticated with check (host = auth.uid());
create policy p_sel on players for select to authenticated using (true);
-- Code d'élimination: visible uniquement par son propriétaire
create policy s_sel on secrets for select to authenticated
  using (exists (select 1 from players p where p.id = player_id and p.user_id = auth.uid()));
-- Positions GPS: lisibles UNIQUEMENT par leur propriétaire (les chasseurs ne voient jamais les cachés)
create policy pos_own on positions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

alter publication supabase_realtime add table games, players;

create function join_game(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where code = upper(p_code);
  if not found then raise exception 'Code invalide'; end if;
  if g.status <> 'lobby' and not exists (select 1 from players where game_id = g.id and user_id = auth.uid())
    then raise exception 'Partie déjà commencée'; end if;
  insert into players(game_id, name) values (g.id, left(p_name, 20))
    on conflict (game_id, user_id) do update set name = excluded.name;
  return g.id;
end $$;

create function start_game(p_game uuid) returns void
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
  update games set status = 'running', started_at = now() where id = p_game;
end $$;

create function check_end(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; a int; n int;
begin
  select * into g from games where id = p_game;
  if g.status <> 'running' then return; end if;
  select count(*) filter (where alive), count(*) into a, n from players where game_id = p_game and role = 'hider';
  if now() >= g.started_at + g.duration_min * interval '1 minute' or a = 0 or (n > 1 and a <= 1) then
    update games set status = 'ended', ended_at = now() where id = p_game;
  end if;
end $$;

create function end_game(p_game uuid) returns void
language sql security definer set search_path = public as $$
  update games set status = 'ended', ended_at = now() where id = p_game and host = auth.uid() and status = 'running';
$$;

create function eliminate(p_game uuid, p_code text) returns text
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
  update players set alive = false, found_at = now() where id = h.id;
  update players set score = score + 100 where id = me.id;
  perform check_end(p_game);
  return 'ok';
end $$;

create function leave_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select status from games where id = p_game) = 'lobby' then
    delete from players where game_id = p_game and user_id = auth.uid();
  else
    update players set alive = false, found_at = coalesce(found_at, now()) where game_id = p_game and user_id = auth.uid();
    delete from positions where game_id = p_game and user_id = auth.uid();
    perform check_end(p_game);
  end if;
end $$;

create function complete_mission(p_game uuid, p_phase int, p_pts int, p_shield int) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid; c int;
begin
  select id into pid from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if pid is null then return; end if;
  insert into missions_done values (pid, p_phase) on conflict do nothing;
  get diagnostics c = row_count;
  if c = 1 then
    update players set score = score + least(p_pts, 100), missions = missions + 1,
      shield_until = case when p_shield > 0 then now() + least(p_shield, 20) * interval '1 second' else shield_until end
    where id = pid;
  end if;
end $$;

-- Indice flou (~500 m) sur le centre des chasseurs, réservé aux cachés
create function hunter_hint(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare la double precision; lo double precision;
begin
  if not exists (select 1 from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive)
    then return null; end if;
  select avg(lat), avg(lng) into la, lo from positions
    where game_id = p_game and role = 'hunter' and updated_at > now() - interval '60 seconds';
  if la is null then return null; end if;
  return json_build_object('lat', round(la * 200) / 200, 'lng', round(lo * 200) / 200);
end $$;
