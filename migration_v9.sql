-- À exécuter APRÈS migration_v8.sql (peut être relancé sans risque)
-- 10 personnages sans doublon, surveillance (Sentinelle), équipements virtuels,
-- missions à activer sur place et missions coopératives.

alter table games add column if not exists cam_points int not null default 3;
alter table games add column if not exists cam_range int not null default 50;
alter table games add column if not exists cam_duration int not null default 300;
alter table games add column if not exists cam_cooldown int not null default 60;
alter table games add column if not exists mission_dist int not null default 25;
alter table players add column if not exists pierce_until timestamptz;
alter table players add column if not exists blackout_until timestamptz;
alter table players add column if not exists cam_ready_at timestamptz;
alter table traps add column if not exists point_id uuid;

-- ============ Personnages : un seul par joueur dans une partie ============
create or replace function hs_heroes() returns text[] language sql immutable as $$
  select array['sentinelle','spectre','eclaireur','leurre','lievre','artificier','gardien','ingenieur','pisteur','commandant'] $$;

update players p set hero = null where hero is not null
  and exists (select 1 from players o where o.game_id = p.game_id and o.hero = p.hero and o.id < p.id);
create unique index if not exists players_hero_once on players(game_id, hero) where hero is not null;

-- true = réservé ; false = déjà pris par quelqu'un d'autre. p_hero null = libérer
create or replace function pick_hero(p_game uuid, p_hero text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_hero is not null and not (p_hero = any(hs_heroes())) then raise exception 'Personnage inconnu'; end if;
  update players set hero = p_hero where game_id = p_game and user_id = auth.uid()
    and (select status from games where id = p_game) = 'lobby';
  return found;
exception when unique_violation then return false;
end $$;
create or replace function set_character(p_game uuid, p_char text) returns void
language plpgsql security definer set search_path = public as $$
begin perform pick_hero(p_game, p_char); end $$;

create or replace function join_game(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g games; cap int;
begin
  select * into g from games where code = upper(p_code) for update;
  if not found then raise exception 'Code invalide'; end if;
  cap := g.hunters + g.hiders;
  if g.mode = 'powers' then cap := least(cap, 10); end if;
  if not exists (select 1 from players where game_id = g.id and user_id = auth.uid()) then
    if g.status <> 'lobby' then raise exception 'Partie déjà commencée'; end if;
    if (select count(*) from players where game_id = g.id) >= cap then raise exception 'Partie pleine'; end if;
  end if;
  insert into players(game_id, name) values (g.id, left(p_name, 20))
    on conflict (game_id, user_id) do update set name = excluded.name;
  return g.id;
end $$;

create or replace function start_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; n int;
begin
  select * into g from games where id = p_game for update;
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
    -- Ceux qui n'ont pas choisi reçoivent un personnage encore libre
    with free as (select h, row_number() over (order by random()) rn from unnest(hs_heroes()) h
                   where h not in (select hero from players where game_id = p_game and hero is not null)),
         need as (select id, row_number() over (order by random()) rn from players where game_id = p_game and hero is null)
    update players set hero = free.h from free join need using (rn) where players.id = need.id;
    update players set skill_at = null, ult_used = false, cam_ready_at = null where game_id = p_game;
  end if;
  update games set status = 'running', started_at = now() where id = p_game;
end $$;

-- ============ Historique court des positions (pouvoir « Empreintes »), jamais lisible depuis le site ============
create table if not exists pos_log(id bigserial primary key, game_id uuid references games on delete cascade,
  player_id uuid references players on delete cascade, lat double precision, lng double precision, at timestamptz not null default now());
alter table pos_log enable row level security;
create or replace function hs_log_pos() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pos_log where player_id = new.player_id and at > now() - interval '15 seconds') then
    insert into pos_log(game_id, player_id, lat, lng) values (new.game_id, new.player_id, new.lat, new.lng);
  end if;
  return new;
end $$;
drop trigger if exists hs_log_t on positions;
create trigger hs_log_t after insert or update on positions for each row execute function hs_log_pos();

-- ============ Équipements virtuels de l'organisateur ============
create table if not exists gear(
  id uuid primary key default gen_random_uuid(), game_id uuid references games on delete cascade,
  kind text not null check (kind in ('cam','cctv','drone')), lat double precision not null, lng double precision not null,
  team text not null check (team in ('hunter','hider','both')), public boolean not null default false,
  r int not null, duration int not null, cooldown int not null, fly int not null default 0,
  activated_at timestamptz, active_until timestamptz, active_team text, ready_at timestamptz);
alter table gear enable row level security;
drop policy if exists gear_sel on gear;
create policy gear_sel on gear for select to authenticated using (
  exists (select 1 from games g where g.id = gear.game_id and g.host = auth.uid() and g.status = 'lobby')
  or (public and exists (select 1 from players me where me.game_id = gear.game_id and me.user_id = auth.uid()))
  or exists (select 1 from players me join games g on g.id = me.game_id where me.game_id = gear.game_id and me.user_id = auth.uid()
             and g.status <> 'lobby' and (gear.team = 'both' or gear.team = me.role)));
grant select on gear to authenticated;

create or replace function gear_save(p_game uuid, p_id uuid, p_kind text, p_lat double precision, p_lng double precision,
  p_team text, p_public boolean, p_r int, p_duration int, p_cooldown int, p_fly int) returns uuid
language plpgsql security definer set search_path = public as $$
declare g games; rr int; f int; gid uuid;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid() for update;
  if g.id is null then raise exception 'Interdit'; end if;
  if p_id is null and (select count(*) from gear where game_id = p_game) >= 6 then raise exception 'Maximum 6 équipements'; end if;
  rr := case p_kind when 'cctv' then least(120, greatest(40, p_r)) else least(60, greatest(20, p_r)) end;
  f := case p_kind when 'drone' then least(150, greatest(40, p_fly)) else 0 end;
  if hs_m(p_lat, p_lng, g.lat, g.lng) + f > g.radius then raise exception 'Hors de la zone'; end if;
  if p_id is null then
    insert into gear(game_id, kind, lat, lng, team, public, r, duration, cooldown, fly)
      values (p_game, p_kind, p_lat, p_lng, p_team, p_public, rr, least(120, greatest(15, p_duration)), least(600, greatest(60, p_cooldown)), f)
      returning id into gid;
  else
    update gear set kind = p_kind, lat = p_lat, lng = p_lng, team = p_team, public = p_public, r = rr,
      duration = least(120, greatest(15, p_duration)), cooldown = least(600, greatest(60, p_cooldown)), fly = f
      where id = p_id and game_id = p_game returning id into gid;
  end if;
  return gid;
end $$;
create or replace function gear_del(p_game uuid, p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from gear where id = p_id and game_id = p_game
    and exists (select 1 from games where id = p_game and status = 'lobby' and host = auth.uid()) $$;

create or replace function gear_use(p_game uuid, p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; e gear;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive;
  select * into e from gear where id = p_id and game_id = p_game for update;
  if g.id is null or pl.id is null or e.id is null or e.team not in ('both', pl.role) then return json_build_object('fail', 'forbidden'); end if;
  if pl.hack_until > now() then raise exception 'Téléphone piraté !'; end if;
  if pl.role = 'hunter' and now() < g.started_at + g.head_start_sec * interval '1 second' then raise exception 'Chasse pas encore ouverte'; end if;
  if e.ready_at > now() then return json_build_object('fail', 'camwait'); end if;
  if e.kind = 'drone' and hs_m(e.lat, e.lng, g.lat, g.lng) + e.fly > hs_zone_radius(g) then return json_build_object('fail', 'nofly'); end if;
  update gear set activated_at = now(), active_until = now() + e.duration * interval '1 second', active_team = pl.role,
    ready_at = now() + (e.duration + e.cooldown) * interval '1 second' where id = e.id;
  return json_build_object('ok', true);
end $$;

-- Détections autour d'un point : positions relatives arrondies, jamais le GPS exact
create or replace function hs_blips(p_game uuid, p_role text, p_lat double precision, p_lng double precision, p_r int, p_step int)
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
      'x', round((po.lng - p_lng) * 111320 * cos(radians(p_lat)) / p_step) * p_step,
      'y', round((po.lat - p_lat) * 111320 / p_step) * p_step)), '[]'::json)
  from hs_fresh(p_game, p_role) po where hs_m(po.lat, po.lng, p_lat, p_lng) <= p_r $$;

create or replace function gear_view(p_game uuid, p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare pl players; e gear; la double precision; lo double precision; ang double precision; b json;
begin
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive;
  select * into e from gear where id = p_id and game_id = p_game;
  if pl.id is null or e.id is null or e.active_team is distinct from pl.role or coalesce(e.active_until <= now(), true)
     or coalesce(pl.hack_until > now(), false) then return null; end if;
  la := e.lat; lo := e.lng;
  if e.kind = 'drone' then  -- vol en cercle : un tour toutes les 30 s, dans sa zone de vol
    ang := 2 * pi() * extract(epoch from now() - e.activated_at) / 30;
    la := e.lat + e.fly * cos(ang) / 111320;
    lo := e.lng + e.fly * sin(ang) / (111320 * cos(radians(e.lat)));
  end if;
  b := hs_blips(p_game, case pl.role when 'hunter' then 'hider' else 'hunter' end, la, lo, e.r, case e.kind when 'drone' then 25 else 15 end);
  return json_build_object('lat', la, 'lng', lo, 'r', e.r, 'count', json_array_length(b),
    'blips', case when e.kind = 'cctv' then null else b end, 'until', e.active_until);
end $$;

-- ============ Surveillance de la Sentinelle ============
create table if not exists sentry_points(
  id uuid primary key default gen_random_uuid(), game_id uuid references games on delete cascade,
  player_id uuid references players on delete cascade, lat double precision not null, lng double precision not null,
  created_at timestamptz not null default now());
alter table sentry_points enable row level security;
drop policy if exists sp_sel on sentry_points;
create policy sp_sel on sentry_points for select to authenticated using (
  exists (select 1 from players me where me.id = sentry_points.player_id and me.user_id = auth.uid()));
grant select on sentry_points to authenticated;

create or replace function cam_config(p_game uuid, p_points int, p_range int, p_duration int, p_cooldown int, p_mission int) returns void
language sql security definer set search_path = public as $$
  update games set cam_points = least(4, greatest(3, p_points)), cam_range = least(70, greatest(25, p_range)),
    cam_duration = least(300, greatest(60, p_duration)), cam_cooldown = least(600, greatest(30, p_cooldown)),
    mission_dist = least(60, greatest(15, p_mission))
  where id = p_game and status = 'lobby' and host = auth.uid() $$;

-- Enregistre un point là où se trouve la Sentinelle (position récente vérifiée par le serveur)
create or replace function sentry_add(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; mine positions;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and hero = 'sentinelle' for update;
  if g.id is null or pl.id is null then return json_build_object('fail', 'forbidden'); end if;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';
  if mine.player_id is null or mine.acc > 60 then return json_build_object('fail', 'nogps'); end if;
  if (select count(*) from sentry_points where player_id = pl.id) >= g.cam_points then return json_build_object('fail', 'maxpoints'); end if;
  if exists (select 1 from sentry_points where player_id = pl.id and hs_m(lat, lng, mine.lat, mine.lng) < 30)
    then return json_build_object('fail', 'tooclose'); end if;
  insert into sentry_points(game_id, player_id, lat, lng) values (p_game, pl.id, mine.lat, mine.lng);
  return json_build_object('ok', true);
end $$;

-- Une seule caméra active : l'ancienne est supprimée avant d'en poser une autre (ligne du joueur verrouillée)
create or replace function sentry_on(p_game uuid, p_point uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; pt sentry_points;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and hero = 'sentinelle' for update;
  if g.id is null or pl.id is null then return json_build_object('fail', 'forbidden'); end if;
  select * into pt from sentry_points where id = p_point and player_id = pl.id;
  if pt.id is null then return json_build_object('fail', 'forbidden'); end if;
  if pl.hack_until > now() then raise exception 'Téléphone piraté !'; end if;
  if pl.role = 'hunter' and now() < g.started_at + g.head_start_sec * interval '1 second' then raise exception 'Chasse pas encore ouverte'; end if;
  if pl.cam_ready_at > now() then return json_build_object('fail', 'camwait'); end if;
  delete from traps where owner = pl.id and kind in ('camera', 'alarm');
  insert into traps(game_id, team, kind, lat, lng, r, expires_at, owner, point_id)
    values (p_game, pl.role, case pl.role when 'hunter' then 'camera' else 'alarm' end, pt.lat, pt.lng, g.cam_range,
            now() + g.cam_duration * interval '1 second', pl.id, pt.id);
  update players set cam_ready_at = now() + g.cam_cooldown * interval '1 second' where id = pl.id;
  return json_build_object('ok', true);
end $$;
create or replace function sentry_off(p_game uuid) returns void
language sql security definer set search_path = public as $$
  delete from traps where kind in ('camera', 'alarm')
    and owner = (select id from players where game_id = p_game and user_id = auth.uid()) $$;
create or replace function sentry_view(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare pl players; t traps; b json;
begin
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive;
  if pl.id is null or coalesce(pl.hack_until > now(), false) then return null; end if;
  select * into t from traps where owner = pl.id and kind in ('camera', 'alarm') and expires_at > now() limit 1;
  if t.id is null then return null; end if;
  b := hs_blips(p_game, case pl.role when 'hunter' then 'hider' else 'hunter' end, t.lat, t.lng, t.r, 15);
  return json_build_object('point', t.point_id, 'r', t.r, 'count', json_array_length(b), 'blips', b, 'until', t.expires_at);
end $$;

-- Sentinelle éliminée ou partie : sa caméra s'éteint
create or replace function hs_cam_off() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from traps where owner = new.id and point_id is not null;
  return new;
end $$;
drop trigger if exists hs_cam_t on players;
create trigger hs_cam_t after update of alive on players for each row when (old.alive and not new.alive) execute function hs_cam_off();

-- ============ Nouveaux pouvoirs (Gardien, Ingénieur, Pisteur, Commandant) ============
-- L'ancienne fonction reste inchangée : la nouvelle lui délègue les pouvoirs existants
do $$ begin
  if to_regprocedure('use_skill_v7(uuid,int)') is null then alter function use_skill(uuid, int) rename to use_skill_v7; end if;
end $$;

create or replace function hs_abil(c text, r text, s int) returns text language sql immutable as $$
  select case
    when c = 'sentinelle' and r = 'hunter' then (array['camera','confine'])[s]
    when c = 'sentinelle' and r = 'hider'  then (array['alarm','hijack'])[s]
    when c = 'spectre'    and r = 'hunter' then (array['lock','scanall'])[s]
    when c = 'spectre'    and r = 'hider'  then (array['jam','silence'])[s]
    when c = 'eclaireur'  and r = 'hunter' then (array['drone','track'])[s]
    when c = 'eclaireur'  and r = 'hider'  then (array['spy','disconnect'])[s]
    when c = 'leurre'     and r = 'hunter' then (array['scare','hack'])[s]
    when c = 'leurre'     and r = 'hider'  then (array['echo','hack'])[s]
    when c = 'lievre'     and r = 'hunter' then (array['sprint','battue'])[s]
    when c = 'lievre'     and r = 'hider'  then (array['decoy','show'])[s]
    when c = 'artificier' and r = 'hunter' then (array['cordon','chain'])[s]
    when c = 'artificier' and r = 'hider'  then (array['tripwire','chain'])[s]
    when c = 'gardien'    and r = 'hunter' then (array['purge','pierce'])[s]
    when c = 'gardien'    and r = 'hider'  then (array['dome','revive'])[s]
    when c = 'ingenieur'  then (array['emp','recharge'])[s]
    when c = 'pisteur'    then (array['prints','sabotage'])[s]
    when c = 'commandant' then (array['flare','blackout'])[s] end $$;

create or replace function use_skill(p_game uuid, p_slot int) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; mine positions; t players; a text; opp text; res json; pts json; n int := 0; m int := 0;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and hero is not null for update;
  if g.id is null or pl.id is null then return null; end if;
  a := hs_abil(pl.hero, pl.role, p_slot);
  if a in ('camera', 'alarm') then return json_build_object('fail', 'usesentry'); end if;
  if a is null or a not in ('dome','revive','purge','pierce','emp','recharge','prints','sabotage','flare','blackout')
    then return use_skill_v7(p_game, p_slot); end if;
  if pl.hack_until > now() and a <> 'purge' then raise exception 'Téléphone piraté !'; end if;
  if pl.role = 'hunter' and now() < g.started_at + g.head_start_sec * interval '1 second' then raise exception 'Chasse pas encore ouverte'; end if;
  if p_slot = 1 and pl.skill_at is not null and now() < pl.skill_at + interval '180 seconds' then raise exception 'Recharge en cours'; end if;
  if p_slot = 2 and pl.ult_used then raise exception 'Déjà utilisé'; end if;
  opp := case when pl.role = 'hunter' then 'hider' else 'hunter' end;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';
  if a in ('dome', 'emp') and mine.player_id is null then return json_build_object('fail', 'nogps'); end if;

  if a = 'dome' then
    update players set shield_until = greatest(shield_until, now() + interval '10 seconds')
      where game_id = p_game and role = pl.role and alive and (id = pl.id or id in
        (select po.player_id from hs_fresh(p_game, pl.role) po where hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 30));
    get diagnostics n = row_count;
  elsif a = 'revive' then
    select * into t from players where game_id = p_game and role = pl.role and not alive and out_reason in ('found', 'zone')
      and found_at > now() - interval '2 minutes' order by found_at desc limit 1 for update;
    if t.id is null then return json_build_object('fail', 'norevive'); end if;
    update players set alive = true, found_at = null, out_reason = null, out_until = null, shield_until = now() + interval '20 seconds' where id = t.id;
    update secrets set code = lpad((floor(random() * 100000))::int::text, 5, '0') where player_id = t.id;
    insert into events(game_id, team, msg) values (p_game, pl.role, 'revive');
  elsif a = 'purge' then
    update players set hack_until = null, blackout_until = null where game_id = p_game and role = pl.role;
  elsif a = 'pierce' then
    update players set pierce_until = now() + interval '60 seconds' where id = pl.id;
  elsif a = 'emp' then
    delete from traps where game_id = p_game and team = opp and hs_m(lat, lng, mine.lat, mine.lng) <= 80;
    get diagnostics n = row_count;
    update gear set active_until = now() where game_id = p_game and active_team = opp and active_until > now()
      and hs_m(lat, lng, mine.lat, mine.lng) <= 150 + fly;
    get diagnostics m = row_count;
    n := n + m;
  elsif a = 'recharge' then
    update players set skill_at = null, cam_ready_at = null where game_id = p_game and role = pl.role and alive and id <> pl.id;
    get diagnostics n = row_count;
    insert into events(game_id, team, msg) values (p_game, pl.role, 'recharge');
  elsif a = 'prints' then
    select coalesce(json_agg(json_build_object('lat', round(x.lat * 2000) / 2000, 'lng', round(x.lng * 2000) / 2000)), '[]'::json) into pts
      from (select distinct on (l.player_id) l.lat, l.lng from pos_log l join players p on p.id = l.player_id
             where l.game_id = p_game and p.role = opp and p.alive and (p.cloak_until is null or p.cloak_until < now())
               and l.at between now() - interval '150 seconds' and now() - interval '45 seconds'
             order by l.player_id, l.at desc) x;
    n := json_array_length(pts);
  elsif a = 'sabotage' then
    update players set skill_at = now() where game_id = p_game and role = opp and alive;
    get diagnostics n = row_count;
    insert into events(game_id, team, msg) values (p_game, opp, 'sabotage');
  elsif a = 'flare' then
    select json_agg(json_build_object('lat', round(po.lat * 10000) / 10000, 'lng', round(po.lng * 10000) / 10000, 'name', p.name))
      into pts from hs_fresh(p_game, pl.role) po join players p on p.id = po.player_id where po.player_id <> pl.id;
    if pts is null then return json_build_object('fail', 'noally'); end if;
    n := json_array_length(pts);
  else -- blackout
    update players set blackout_until = now() + interval '15 seconds' where game_id = p_game and role = opp and alive;
    insert into events(game_id, team, msg) values (p_game, opp, 'blackout');
  end if;
  if p_slot = 1 then update players set skill_at = now() where id = pl.id;
  else update players set ult_used = true where id = pl.id; end if;
  return json_build_object('kind', a, 'count', n, 'pts', pts);
end $$;

-- « Percée » : ignore la protection du caché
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
  if h.shield_until > now() and not coalesce(me.pierce_until > now(), false) then return 'shield'; end if;
  update players set alive = false, found_at = now(), out_reason = 'found', out_until = null where id = h.id;
  update players set score = score + 100, kills = kills + 1 where id = me.id;
  perform check_end(p_game);
  return 'ok';
end $$;

-- ============ Missions à activer sur place ============
create table if not exists objectives(id uuid primary key default gen_random_uuid(), game_id uuid references games on delete cascade,
  lat double precision not null, lng double precision not null);
alter table objectives enable row level security;
drop policy if exists ob_sel on objectives;
create policy ob_sel on objectives for select to authenticated using (
  exists (select 1 from games g where g.id = objectives.game_id and g.host = auth.uid() and g.status = 'lobby'));
grant select on objectives to authenticated;
-- Missions et solutions : aucune lecture directe
create table if not exists hmissions(
  player_id uuid references players on delete cascade, phase int, type text not null, rew text not null,
  pts json not null, secret text, step int not null default 0, started_at timestamptz, retry_at timestamptz,
  done_at timestamptz, rerolls int not null default 0, primary key (player_id, phase));
alter table hmissions enable row level security;

create or replace function obj_add(p_game uuid, p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid() for update;
  if g.id is null then raise exception 'Interdit'; end if;
  if (select count(*) from objectives where game_id = p_game) >= 12 then raise exception 'Maximum 12 objectifs'; end if;
  if hs_m(p_lat, p_lng, g.lat, g.lng) > g.radius then raise exception 'Hors de la zone'; end if;
  insert into objectives(game_id, lat, lng) values (p_game, p_lat, p_lng);
end $$;
create or replace function obj_del(p_game uuid, p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from objectives where id = p_id and game_id = p_game
    and exists (select 1 from games where id = p_game and status = 'lobby' and host = auth.uid()) $$;

create or replace function hs_phase(g games) returns int language sql stable as $$
  select floor(extract(epoch from now() - g.started_at) / g.shrink_sec)::int $$;
-- Un point sûr choisi par l'organisateur s'il y en a dans la zone actuelle, sinon un point au hasard
create or replace function hs_pick(g games, ph int, seed text) returns json
language plpgsql security definer set search_path = public as $$
declare zr double precision; res json; a double precision; d double precision;
begin
  zr := greatest(30, g.radius * power(0.7, ph));
  select json_build_object('lat', o.lat, 'lng', o.lng, 'safe', true) into res from objectives o
    where o.game_id = g.id and hs_m(o.lat, o.lng, g.lat, g.lng) <= zr order by md5(seed || o.id::text) limit 1;
  if res is not null then return res; end if;
  a := hs_u(seed || 'a') * 6.2831853; d := sqrt(hs_u(seed || 'd')) * zr * 0.6;
  return json_build_object('lat', g.lat + d * cos(a) / 111320, 'lng', g.lng + d * sin(a) / (111320 * cos(radians(g.lat))), 'safe', false);
end $$;
create or replace function hs_near(p_player uuid, p_pt json, p_dist int) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from positions po where po.player_id = p_player and po.updated_at > now() - interval '30 seconds'
    and hs_m(po.lat, po.lng, (p_pt->>'lat')::float, (p_pt->>'lng')::float) <= p_dist + least(coalesce(po.acc, 0), 25)) $$;
create or replace function hs_points(g games, ph int, seed text, t text) returns json
language sql security definer set search_path = public as $$
  select case when t = 'sequence'
    then json_build_array(hs_pick(g, ph, seed || '1'), hs_pick(g, ph, seed || '2'), hs_pick(g, ph, seed || '3'))
    else json_build_array(hs_pick(g, ph, seed || '1')) end $$;
create or replace function hs_mview(m hmissions) returns json language sql stable as $$
  select json_build_object('phase', m.phase, 'type', m.type, 'rew', m.rew, 'pts', m.pts, 'step', m.step,
    'started', m.started_at is not null, 'done', m.done_at is not null, 'skips', 2 - m.rerolls) $$;

create or replace function mission_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; ph int; seed text; t text;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  ph := hs_phase(g);
  select * into m from hmissions where player_id = pl.id and phase = ph;
  if m.player_id is null then
    seed := g.code || pl.id::text || ph;
    t := (array['terminal','scan','loot','chest','riddle','hold','sequence'])[1 + floor(hs_u(seed || 't') * 7)::int];
    insert into hmissions(player_id, phase, type, rew, pts)
      values (pl.id, ph, t, (array['p50','hint','shieldr','p100'])[1 + floor(hs_u(seed || 'r') * 4)::int], hs_points(g, ph, seed, t))
      returning * into m;
  end if;
  return hs_mview(m);
end $$;

-- Activation : seulement sur place. Renvoie les données du mini-jeu
create or replace function mission_start(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; code text; grid int[]; k int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_phase(g);
  if m.player_id is null or m.done_at is not null then return null; end if;
  if coalesce(m.retry_at > now(), false) then return json_build_object('fail', 'retry'); end if;
  if not hs_near(pl.id, m.pts->m.step, g.mission_dist) then return json_build_object('fail', 'far'); end if;
  if m.type = 'terminal' then
    code := lpad((floor(random() * 10000))::int::text, 4, '0');
    update hmissions set started_at = now(), secret = code where player_id = pl.id and phase = m.phase;
    return json_build_object('type', m.type, 'code', code);
  elsif m.type = 'loot' then
    select array_agg(i order by random()) into grid from generate_series(0, 8) i;
    k := floor(random() * 9)::int;
    update hmissions set started_at = now(), secret = k::text where player_id = pl.id and phase = m.phase;
    return json_build_object('type', m.type, 'grid', grid, 'target', grid[k + 1]);
  elsif m.type = 'riddle' then
    k := floor(random() * 8)::int;
    update hmissions set started_at = now(), secret = ((array[1,2,0,3,1,0,2,3])[k + 1])::text where player_id = pl.id and phase = m.phase;
    return json_build_object('type', m.type, 'q', k);
  end if;
  update hmissions set started_at = now(), secret = null where player_id = pl.id and phase = m.phase;
  return json_build_object('type', m.type);
end $$;

create or replace function mission_finish(p_game uuid, p_answer text) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; need int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_phase(g) for update;
  if m.player_id is null or m.done_at is not null or m.started_at is null then return json_build_object('fail', 'restart'); end if;
  if not hs_near(pl.id, m.pts->m.step, g.mission_dist) then return json_build_object('fail', 'far'); end if;
  need := case m.type when 'scan' then 6 when 'hold' then 30 when 'chest' then 2 else 0 end;
  if now() < m.started_at + need * interval '1 second' then return json_build_object('fail', 'tooquick'); end if;
  if m.secret is not null and p_answer is distinct from m.secret then
    update hmissions set started_at = null, retry_at = now() + interval '15 seconds' where player_id = pl.id and phase = m.phase;
    return json_build_object('fail', 'wrong');
  end if;
  if m.step + 1 < json_array_length(m.pts) then
    update hmissions set step = m.step + 1, started_at = null where player_id = pl.id and phase = m.phase;
    return json_build_object('step', m.step + 1);
  end if;
  update hmissions set done_at = now() where player_id = pl.id and phase = m.phase;
  update players set missions = missions + 1,
    score = score + case m.rew when 'p50' then 50 when 'p100' then 100 else 25 end,
    shield_until = case when m.rew = 'shieldr' then now() + interval '20 seconds' else shield_until end
    where id = pl.id;
  return json_build_object('done', true, 'rew', m.rew);
end $$;

-- Objectif inaccessible : un autre point, 2 fois par mission
create or replace function mission_skip(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_phase(g);
  if m.player_id is null or m.done_at is not null or m.rerolls >= 2 then return json_build_object('fail', 'noskip'); end if;
  update hmissions set rerolls = m.rerolls + 1, step = 0, started_at = null,
    pts = hs_points(g, m.phase, g.code || pl.id::text || m.phase || 'x' || (m.rerolls + 1), m.type)
    where player_id = pl.id and phase = m.phase returning * into m;
  return hs_mview(m);
end $$;

-- ============ Missions coopératives ============
create table if not exists coop(game_id uuid references games on delete cascade, phase int, type text not null,
  pts json not null, need int not null, holders uuid[], code text, done_at timestamptz, primary key (game_id, phase));
create table if not exists coop_acts(game_id uuid references games on delete cascade, phase int,
  player_id uuid references players on delete cascade, step int, at timestamptz not null default now(),
  primary key (game_id, phase, player_id, step));
alter table coop enable row level security;
alter table coop_acts enable row level security;

-- Vue d'un joueur : noms et étapes validées, jamais la position des autres
create or replace function hs_coop_view(c coop, p_player uuid) returns json
language sql security definer set search_path = public as $$
  select json_build_object('phase', c.phase, 'type', c.type, 'pts', c.pts, 'need', c.need, 'done', c.done_at is not null,
    'digit', case when p_player = any(c.holders) then substr(c.code, array_position(c.holders, p_player), 1) end,
    'pos', array_position(c.holders, p_player), 'len', length(c.code),
    'mine', (select coalesce(json_agg(step), '[]'::json) from coop_acts where game_id = c.game_id and phase = c.phase and player_id = p_player),
    'people', (select coalesce(json_agg(json_build_object('name', p.name, 'me', p.id = p_player,
         'did', exists (select 1 from coop_acts a where a.game_id = c.game_id and a.phase = c.phase and a.player_id = p.id),
         'digit', p.id = any(coalesce(c.holders, '{}'))) order by p.name), '[]'::json)
       from players p where p.game_id = c.game_id and p.role = 'hider' and p.alive)) $$;

create or replace function coop_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; c coop; ph int; n int; t text; h uuid[]; seed text; code text;
begin
  select * into g from games where id = p_game and status = 'running' for update;
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if g.id is null or pl.id is null then return null; end if;
  ph := hs_phase(g);
  select * into c from coop where game_id = p_game and phase = ph;
  if c.game_id is null then
    select count(*) into n from players where game_id = p_game and role = 'hider' and alive;
    if n < 2 then return null; end if;
    seed := g.code || 'coop' || ph;
    t := (array['together','split','hold','code'])[1 + floor(hs_u(seed || 't') * 4)::int];
    if t = 'code' then
      select array_agg(id order by md5(seed || id::text)) into h from
        (select id from players where game_id = p_game and role = 'hider' and alive order by md5(seed || id::text) limit 4) x;
      select string_agg(floor(random() * 10)::int::text, '') into code from generate_series(1, array_length(h, 1));
    end if;
    insert into coop(game_id, phase, type, pts, need, holders, code) values (p_game, ph, t,
      case when t = 'split' then json_build_array(hs_pick(g, ph, seed || '1'), hs_pick(g, ph, seed || '2'))
           else json_build_array(hs_pick(g, ph, seed || '1')) end,
      case when t in ('together', 'hold') then least(3, n) else 2 end, h, code) returning * into c;
  end if;
  return hs_coop_view(c, pl.id);
end $$;

create or replace function coop_act(p_game uuid, p_step int, p_answer text default null) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; c coop; who uuid[]; ok boolean := false;
begin
  select * into g from games where id = p_game and status = 'running' for update;
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if g.id is null or pl.id is null then return null; end if;
  select * into c from coop where game_id = p_game and phase = hs_phase(g) for update;
  if c.game_id is null or c.done_at is not null or p_step < 0 or p_step >= json_array_length(c.pts) then return null; end if;
  if not hs_near(pl.id, c.pts->p_step, g.mission_dist) then
    delete from coop_acts where game_id = p_game and phase = c.phase and player_id = pl.id and c.type = 'hold';
    return json_build_object('fail', 'far');
  end if;
  if c.type = 'code' then
    if p_answer is distinct from c.code then return json_build_object('fail', 'wrong'); end if;
    insert into coop_acts values (p_game, c.phase, pl.id, 0) on conflict do nothing;
    who := c.holders || pl.id; ok := true;
  elsif c.type = 'hold' then
    insert into coop_acts values (p_game, c.phase, pl.id, 0) on conflict do nothing;
    delete from coop_acts a where a.game_id = p_game and a.phase = c.phase and not hs_near(a.player_id, c.pts->0, g.mission_dist);
    select array_agg(a.player_id) into who from coop_acts a join players p on p.id = a.player_id and p.alive
      where a.game_id = p_game and a.phase = c.phase and a.at <= now() - interval '30 seconds';
    ok := coalesce(array_length(who, 1), 0) >= c.need;
  else
    insert into coop_acts values (p_game, c.phase, pl.id, p_step)
      on conflict (game_id, phase, player_id, step) do update set at = now();
    if c.type = 'together' then
      select array_agg(a.player_id) into who from coop_acts a join players p on p.id = a.player_id and p.alive
        where a.game_id = p_game and a.phase = c.phase and a.at > now() - interval '45 seconds' and hs_near(a.player_id, c.pts->0, g.mission_dist);
      ok := coalesce(array_length(who, 1), 0) >= c.need;
    else  -- split : deux points, deux joueurs différents, à moins de 90 s d'écart
      select array[a.player_id, b.player_id] into who from coop_acts a join coop_acts b
        on b.game_id = a.game_id and b.phase = a.phase and b.step = 1 and b.player_id <> a.player_id
        where a.game_id = p_game and a.phase = c.phase and a.step = 0
          and a.at > now() - interval '90 seconds' and b.at > now() - interval '90 seconds' limit 1;
      ok := who is not null;
    end if;
  end if;
  if ok then
    update coop set done_at = now() where game_id = p_game and phase = c.phase returning * into c;
    update players set score = score + 60, missions = missions + 1 where game_id = p_game and alive and id = any(who);
    insert into events(game_id, team, msg) values (p_game, 'hider', 'coop');
  end if;
  return hs_coop_view(c, pl.id);
end $$;

-- Revanche : les réglages, le matériel et les objectifs suivent dans le nouveau salon
create or replace function hs_copy_prep() returns trigger language plpgsql security definer set search_path = public as $$
declare n uuid;
begin
  select id into n from games where code = new.next_code;
  update games set cam_points = new.cam_points, cam_range = new.cam_range, cam_duration = new.cam_duration,
    cam_cooldown = new.cam_cooldown, mission_dist = new.mission_dist where id = n;
  insert into gear(game_id, kind, lat, lng, team, public, r, duration, cooldown, fly)
    select n, kind, lat, lng, team, public, r, duration, cooldown, fly from gear where game_id = new.id;
  insert into objectives(game_id, lat, lng) select n, lat, lng from objectives where game_id = new.id;
  return new;
end $$;
drop trigger if exists hs_copy_t on games;
create trigger hs_copy_t after update of next_code on games for each row
  when (old.next_code is null and new.next_code is not null) execute function hs_copy_prep();

-- ============ Droits ============
-- Fonctions internes (elles donnent des informations privées) : jamais appelables depuis le site
revoke execute on function hs_blips(uuid, text, double precision, double precision, int, int), hs_pick(games, int, text),
  hs_near(uuid, json, int), hs_points(games, int, text, text), hs_coop_view(coop, uuid), use_skill_v7(uuid, int),
  hs_fresh(uuid, text) from public, anon, authenticated;
-- Anciennes missions remplacées : désactivées pour éviter de cumuler deux récompenses
revoke execute on function mission_info(uuid), complete_mission(uuid, int) from public, anon, authenticated;
grant execute on function pick_hero(uuid, text), set_character(uuid, text), join_game(text, text), start_game(uuid), use_skill(uuid, int),
  eliminate(uuid, text), gear_save(uuid, uuid, text, double precision, double precision, text, boolean, int, int, int, int),
  gear_del(uuid, uuid), gear_use(uuid, uuid), gear_view(uuid, uuid), cam_config(uuid, int, int, int, int, int),
  sentry_add(uuid), sentry_on(uuid, uuid), sentry_off(uuid), sentry_view(uuid), obj_add(uuid, double precision, double precision),
  obj_del(uuid, uuid), mission_get(uuid), mission_start(uuid), mission_finish(uuid, text), mission_skip(uuid),
  coop_get(uuid), coop_act(uuid, int, text) to anon, authenticated;
