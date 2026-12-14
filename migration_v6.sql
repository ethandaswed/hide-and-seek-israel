-- À exécuter APRÈS migration_v5.sql : personnages Lièvre et Artificier
-- (peut être relancé sans risque)
alter table players add column if not exists sprint_until timestamptz;
alter table players add column if not exists show_at timestamptz;
alter table traps add column if not exists owner uuid references players on delete cascade;
alter table events add column if not exists player_id uuid references players on delete cascade;

-- Une alerte peut viser un seul joueur (Battue) : lui seul la voit
drop policy if exists e_sel on events;
create policy e_sel on events for select to authenticated using (exists
  (select 1 from players me where me.game_id = events.game_id and me.user_id = auth.uid() and me.role = events.team
     and (events.player_id is null or events.player_id = me.id)));

-- Distance en mètres entre deux points proches
create or replace function hs_m(la1 double precision, lo1 double precision, la2 double precision, lo2 double precision)
returns double precision language sql immutable as $$
  select 111320 * sqrt(power(la1 - la2, 2) + power((lo1 - lo2) * cos(radians(la2)), 2)) $$;

create or replace function set_character(p_game uuid, p_char text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_char not in ('sentinelle','spectre','eclaireur','leurre','lievre','artificier') then raise exception 'Personnage inconnu'; end if;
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
    when c = 'leurre'     and s = 2 then 'hack'
    when c = 'lievre'     and r = 'hunter' and s = 1 then 'sprint'
    when c = 'lievre'     and r = 'hunter' and s = 2 then 'battue'
    when c = 'lievre'     and r = 'hider'  and s = 1 then 'decoy'
    when c = 'lievre'     and r = 'hider'  and s = 2 then 'show'
    when c = 'artificier' and r = 'hunter' and s = 1 then 'cordon'
    when c = 'artificier' and r = 'hider'  and s = 1 then 'tripwire'
    when c = 'artificier' and s = 2 then 'chain' end $$;

-- slot 1 = compétence (recharge) ; slot 2 = ultime (1 fois par partie)
create or replace function use_skill(p_game uuid, p_slot int) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; mine positions; a text; opp text; res json; pts json; cd int;
  z double precision; ang double precision; d double precision; fla double precision; flo double precision;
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

  if a in ('camera', 'alarm', 'lock', 'cordon', 'tripwire', 'sprint', 'battue', 'decoy', 'show') and mine.player_id is null
    then return null; end if;
  res := json_build_object('kind', a);
  if a in ('camera', 'alarm') then
    insert into traps(game_id, team, kind, lat, lng, r, expires_at, owner)
      values (p_game, pl.role, a, mine.lat, mine.lng, 50, now() + interval '5 minutes', pl.id);
  elsif a in ('cordon', 'tripwire') then
    insert into traps(game_id, team, kind, lat, lng, r, expires_at, owner)
      values (p_game, pl.role, a, mine.lat, mine.lng, 25, now() + interval '10 minutes', pl.id);
  elsif a = 'hijack' then
    update players set reveal_until = now() + interval '30 seconds' where id = pl.id;
  elsif a = 'lock' then
    update players set lock_until = now() + interval '10 seconds' where id = pl.id;
  elsif a = 'scanall' then
    select json_agg(json_build_object('lat', round(po.lat * 1000) / 1000, 'lng', round(po.lng * 1000) / 1000))
      into pts from hs_fresh(p_game, opp) po;
    if pts is null then return null; end if;
    res := json_build_object('kind', a, 'pts', pts);
  elsif a = 'disconnect' then
    update players set cloak_until = now() + interval '90 seconds' where id = pl.id;
  elsif a = 'sprint' then
    if not exists (select 1 from hs_fresh(p_game, opp)) then return null; end if;
    update players set sprint_until = now() + interval '30 seconds' where id = pl.id;
  elsif a = 'battue' then
    -- Consommé même si personne n'est proche : sinon ce serait un détecteur gratuit
    select coalesce(json_agg(json_build_object('lat', round(po.lat * 1000) / 1000, 'lng', round(po.lng * 1000) / 1000)), '[]'::json)
      into pts from hs_fresh(p_game, opp) po where hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 200;
    insert into events(game_id, team, msg, player_id)
      select p_game, opp, 'battue', po.player_id from hs_fresh(p_game, opp) po
      where hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 200;
    res := json_build_object('kind', a, 'pts', pts);
  elsif a = 'decoy' then
    -- Faux point dans la zone actuelle, à au moins 80 m du joueur si possible
    z := greatest(30, g.radius * power(0.7, floor(extract(epoch from now() - g.started_at) / g.shrink_sec)));
    for i in 1..10 loop
      ang := random() * 2 * pi(); d := sqrt(random()) * z * 0.9;
      fla := g.lat + d * cos(ang) / 111320;
      flo := g.lng + d * sin(ang) / (111320 * cos(radians(g.lat)));
      exit when hs_m(fla, flo, mine.lat, mine.lng) >= 80;
    end loop;
    -- Même message que le Grand Show : les chasseurs ne peuvent pas les distinguer
    insert into events(game_id, team, msg, lat, lng)
      values (p_game, opp, 'signal', round(fla * 2000) / 2000, round(flo * 2000) / 2000);
  elsif a = 'show' then
    insert into events(game_id, team, msg, lat, lng)
      values (p_game, opp, 'signal', round(mine.lat * 2000) / 2000, round(mine.lng * 2000) / 2000);
    update players set show_at = now() where id = pl.id;
  elsif a = 'chain' then
    if not exists (select 1 from traps where game_id = p_game and owner = pl.id)
      then raise exception 'Pose d''abord un piège'; end if;
    update traps set expires_at = now() + interval '5 minutes', last_trigger = null where game_id = p_game and owner = pl.id;
    select coalesce(json_agg(json_build_object('lat', round(po.lat * 2000) / 2000, 'lng', round(po.lng * 2000) / 2000)), '[]'::json)
      into pts from hs_fresh(p_game, opp) po
      where exists (select 1 from traps t where t.owner = pl.id and hs_m(po.lat, po.lng, t.lat, t.lng) <= t.r);
    res := json_build_object('kind', a, 'pts', pts);
  else -- hack
    update players set hack_until = now() + interval '45 seconds' where game_id = p_game and role = opp and alive;
  end if;
  if p_slot = 1 then update players set skill_at = now() where id = pl.id;
  else update players set ult_used = true where id = pl.id; end if;
  return res;
end $$;

-- Pointe : distance arrondie du caché le plus proche, tant que le pouvoir est actif
create or replace function sprint_dist(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare pl players; mine positions; dd double precision;
begin
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive and sprint_until > now();
  if pl.id is null then return null; end if;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';
  if mine.player_id is null then return null; end if;
  select min(hs_m(po.lat, po.lng, mine.lat, mine.lng)) into dd from hs_fresh(p_game, 'hider') po;
  if dd is null then return null; end if;
  return json_build_object('dist', (round(dd / 25) * 25)::int);
end $$;

-- Le Grand Show : +150 si encore en jeu à la fin, au moins 1 min après le spectacle
create or replace function hs_show_bonus() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update players set score = score + 150
    where game_id = new.id and role = 'hider' and alive and show_at <= new.ended_at - interval '60 seconds';
  return new;
end $$;
drop trigger if exists hs_show_t on games;
create trigger hs_show_t after update of status on games for each row
  when (new.status = 'ended' and old.status <> 'ended') execute function hs_show_bonus();

grant execute on function set_character(uuid, text), use_skill(uuid, int), sprint_dist(uuid) to anon, authenticated;
