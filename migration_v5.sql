-- À exécuter APRÈS migration_v4.sql : personnages (Sentinelle, Spectre, Éclaireur, Leurre)
alter table players add column if not exists hero text;
alter table players add column if not exists skill_at timestamptz;
alter table players add column if not exists ult_used boolean not null default false;
alter table players add column if not exists hack_until timestamptz;
alter table players add column if not exists reveal_until timestamptz;
alter table players add column if not exists lock_until timestamptz;

create table if not exists traps(
  id uuid primary key default gen_random_uuid(), game_id uuid references games on delete cascade,
  team text not null, kind text not null, lat double precision, lng double precision, r int not null,
  expires_at timestamptz not null, last_trigger timestamptz);
create table if not exists events(
  id bigserial primary key, game_id uuid references games on delete cascade,
  team text not null, msg text not null, lat double precision, lng double precision, created_at timestamptz default now());
alter table traps enable row level security;
alter table events enable row level security;
-- Chaque équipe ne voit que SES zones et SES alertes
drop policy if exists t_sel on traps;
create policy t_sel on traps for select to authenticated using (exists
  (select 1 from players me where me.game_id = traps.game_id and me.user_id = auth.uid() and me.role = traps.team));
drop policy if exists e_sel on events;
create policy e_sel on events for select to authenticated using (exists
  (select 1 from players me where me.game_id = events.game_id and me.user_id = auth.uid() and me.role = events.team));
grant select on traps, events to authenticated;
do $$ begin alter publication supabase_realtime add table events; exception when duplicate_object then null; end $$;

-- Quand une position est enregistrée: les zones adverses touchées alertent leur équipe
create or replace function hs_pos_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  with hit as (
    update traps t set last_trigger = now()
    where t.game_id = new.game_id and t.team <> new.role and t.expires_at > now()
      and coalesce(t.last_trigger, 'epoch') < now() - interval '30 seconds'
      and 111320 * sqrt(power(t.lat - new.lat, 2) + power((t.lng - new.lng) * cos(radians(new.lat)), 2)) <= t.r
    returning t.game_id, t.team, t.kind, t.lat, t.lng)
  insert into events(game_id, team, msg, lat, lng) select game_id, team, kind, lat, lng from hit;
  return new;
end $$;
drop trigger if exists hs_pos_t on positions;
create trigger hs_pos_t after insert or update on positions for each row execute function hs_pos_trigger();

create or replace function set_character(p_game uuid, p_char text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_char not in ('sentinelle','spectre','eclaireur','leurre') then raise exception 'Personnage inconnu'; end if;
  update players set hero = p_char where game_id = p_game and user_id = auth.uid()
    and (select status from games where id = p_game) = 'lobby';
end $$;

create or replace function hs_abil(c text, r text, s int) returns text language sql immutable as $$
  select case
    when c = 'sentinelle' and r = 'hunter' and s = 1 then 'camera'
    when c = 'sentinelle' and r = 'hider'  and s = 1 then 'alarm'
    when c = 'sentinelle' and r = 'hider'  and s = 2 then 'hijack'
    when c = 'spectre'    and r = 'hunter' and s = 1 then 'lock'
    when c = 'spectre'    and r = 'hunter' and s = 2 then 'scanall'
    when c = 'eclaireur'  and r = 'hider'  and s = 2 then 'disconnect'
    when c = 'leurre'     and s = 2 then 'hack' end $$;

-- slot 1 = compétence (recharge) ; slot 2 = ultime (1 fois par partie)
create or replace function use_skill(p_game uuid, p_slot int) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; mine positions; a text; opp text; res json; pts json; cd int;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and hero is not null;
  if g.id is null or pl.id is null then return null; end if;
  if pl.hack_until > now() then raise exception 'Téléphone piraté !'; end if;
  if pl.role = 'hunter' and now() < g.started_at + g.head_start_sec * interval '1 second'
    then raise exception 'Chasse pas encore ouverte'; end if;
  a := hs_abil(pl.hero, pl.role, p_slot);
  if a is null then raise exception 'Pouvoir à venir'; end if;
  cd := case a when 'lock' then 600 else 180 end;
  if p_slot = 1 and pl.skill_at is not null and now() < pl.skill_at + cd * interval '1 second'
    then raise exception 'Recharge en cours'; end if;
  if p_slot = 2 and pl.ult_used then raise exception 'Déjà utilisé'; end if;
  opp := case when pl.role = 'hunter' then 'hider' else 'hunter' end;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';

  if a in ('camera', 'alarm', 'lock') and mine.player_id is null then return null; end if;
  if a in ('camera', 'alarm') then
    insert into traps(game_id, team, kind, lat, lng, r, expires_at)
      values (p_game, pl.role, a, mine.lat, mine.lng, 50, now() + interval '5 minutes');
    res := json_build_object('kind', a);
  elsif a = 'hijack' then
    update players set reveal_until = now() + interval '30 seconds' where id = pl.id; res := json_build_object('kind', a);
  elsif a = 'lock' then
    update players set lock_until = now() + interval '10 seconds' where id = pl.id; res := json_build_object('kind', a);
  elsif a = 'scanall' then
    select json_agg(json_build_object('lat', round(po.lat * 1000) / 1000, 'lng', round(po.lng * 1000) / 1000))
      into pts from hs_fresh(p_game, opp) po;
    if pts is null then return null; end if;
    res := json_build_object('kind', a, 'pts', pts);
  elsif a = 'disconnect' then
    update players set cloak_until = now() + interval '90 seconds' where id = pl.id; res := json_build_object('kind', a);
  else -- hack
    update players set hack_until = now() + interval '45 seconds' where game_id = p_game and role = opp and alive;
    res := json_build_object('kind', a);
  end if;
  if p_slot = 1 then update players set skill_at = now() where id = pl.id;
  else update players set ult_used = true where id = pl.id; end if;
  return res;
end $$;

-- Flèche du Verrouillage: direction + distance arrondie du Fugitif le plus proche (10 s)
create or replace function lock_dir(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare pl players; mine positions; nm positions; dd double precision;
begin
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive and lock_until > now();
  if pl.id is null then return null; end if;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';
  if mine.player_id is null then return null; end if;
  select po.* into nm from hs_fresh(p_game, 'hider') po
    order by power(po.lat - mine.lat, 2) + power((po.lng - mine.lng) * cos(radians(mine.lat)), 2) limit 1;
  if nm.player_id is null then return null; end if;
  dd := 111320 * sqrt(power(nm.lat - mine.lat, 2) + power((nm.lng - mine.lng) * cos(radians(mine.lat)), 2));
  return json_build_object('ang', round(degrees(atan2((nm.lng - mine.lng) * cos(radians(mine.lat)), nm.lat - mine.lat))),
                           'dist', (round(dd / 25) * 25)::int);
end $$;

-- Caméras piratées: positions des Chasseurs (équipe non cachée) pendant 30 s
create or replace function live_hunters(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare r json;
begin
  if not exists (select 1 from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive and reveal_until > now())
    then return null; end if;
  select json_agg(json_build_object('lat', po.lat, 'lng', po.lng)) into r from hs_fresh(p_game, 'hunter') po;
  return r;
end $$;

grant execute on all functions in schema public to anon, authenticated;
revoke execute on function hs_fresh(uuid, text) from public, anon, authenticated;
