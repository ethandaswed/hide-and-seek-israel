-- À exécuter APRÈS migration_v6.sql : personnages aléatoires et tous les pouvoirs
-- (peut être relancé sans risque)
alter table games add column if not exists confine_until timestamptz;
alter table players add column if not exists track_until timestamptz;
grant select, insert, update, delete on positions to authenticated;

-- Lancement : rôles, codes, puis un personnage tiré au sort pour chaque joueur
-- (dans une même équipe, pas de doublon tant qu'il reste des personnages)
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
    update players set hero = k.arr[1 + (x.rn % 6)::int], skill_at = null, ult_used = false
      from (select id, row_number() over (partition by role order by random()) rn from players where game_id = p_game) x,
           (select array_agg(c order by random()) arr
              from unnest(array['sentinelle','spectre','eclaireur','leurre','lievre','artificier']) c) k
      where players.id = x.id;
  end if;
  update games set status = 'running', started_at = now() where id = p_game;
end $$;

create or replace function hs_abil(c text, r text, s int) returns text language sql immutable as $$
  select case
    when c = 'sentinelle' and r = 'hunter' and s = 1 then 'camera'
    when c = 'sentinelle' and r = 'hunter' and s = 2 then 'confine'
    when c = 'sentinelle' and r = 'hider'  and s = 1 then 'alarm'
    when c = 'sentinelle' and r = 'hider'  and s = 2 then 'hijack'
    when c = 'spectre'    and r = 'hunter' and s = 1 then 'lock'
    when c = 'spectre'    and r = 'hunter' and s = 2 then 'scanall'
    when c = 'spectre'    and r = 'hider'  and s = 1 then 'jam'
    when c = 'spectre'    and r = 'hider'  and s = 2 then 'silence'
    when c = 'eclaireur'  and r = 'hunter' and s = 1 then 'drone'
    when c = 'eclaireur'  and r = 'hunter' and s = 2 then 'track'
    when c = 'eclaireur'  and r = 'hider'  and s = 1 then 'spy'
    when c = 'eclaireur'  and r = 'hider'  and s = 2 then 'disconnect'
    when c = 'leurre'     and r = 'hunter' and s = 1 then 'scare'
    when c = 'leurre'     and r = 'hider'  and s = 1 then 'echo'
    when c = 'leurre'     and s = 2 then 'hack'
    when c = 'lievre'     and r = 'hunter' and s = 1 then 'sprint'
    when c = 'lievre'     and r = 'hunter' and s = 2 then 'battue'
    when c = 'lievre'     and r = 'hider'  and s = 1 then 'decoy'
    when c = 'lievre'     and r = 'hider'  and s = 2 then 'show'
    when c = 'artificier' and r = 'hunter' and s = 1 then 'cordon'
    when c = 'artificier' and r = 'hider'  and s = 1 then 'tripwire'
    when c = 'artificier' and s = 2 then 'chain' end $$;

-- slot 1 = compétence (recharge) ; slot 2 = ultime (1 fois par partie)
-- {"fail": ...} = le pouvoir n'a pas pu agir et n'est PAS consommé
create or replace function use_skill(p_game uuid, p_slot int) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; mine positions; a text; opp text; res json; pts json; cd int; n int;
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

  -- Pouvoirs qui partent de ta position
  if a in ('camera', 'alarm', 'lock', 'cordon', 'tripwire', 'sprint', 'battue', 'decoy', 'show',
           'jam', 'drone', 'spy', 'scare', 'echo') and mine.player_id is null
    then return json_build_object('fail', 'nogps'); end if;
  -- Pouvoirs qui ont besoin d'une cible
  if a in ('lock', 'sprint', 'scanall', 'track', 'spy') and not exists (select 1 from hs_fresh(p_game, opp))
    then return json_build_object('fail', 'notarget'); end if;

  res := json_build_object('kind', a);
  if a in ('camera', 'alarm') then
    insert into traps(game_id, team, kind, lat, lng, r, expires_at, owner)
      values (p_game, pl.role, a, mine.lat, mine.lng, 50, now() + interval '5 minutes', pl.id);
  elsif a in ('cordon', 'tripwire') then
    insert into traps(game_id, team, kind, lat, lng, r, expires_at, owner)
      values (p_game, pl.role, a, mine.lat, mine.lng, 25, now() + interval '10 minutes', pl.id);
  elsif a = 'hijack' then
    update players set reveal_until = now() + interval '30 seconds' where id = pl.id;
  elsif a in ('lock', 'spy') then
    update players set lock_until = now() + interval '10 seconds' where id = pl.id;
  elsif a = 'track' then
    update players set track_until = now() + interval '60 seconds' where id = pl.id;
  elsif a = 'scanall' then
    select json_agg(json_build_object('lat', round(po.lat * 1000) / 1000, 'lng', round(po.lng * 1000) / 1000))
      into pts from hs_fresh(p_game, opp) po;
    res := json_build_object('kind', a, 'pts', pts);
  elsif a = 'disconnect' then
    update players set cloak_until = now() + interval '90 seconds' where id = pl.id;
  elsif a = 'silence' then
    update players set cloak_until = greatest(cloak_until, now() + interval '60 seconds')
      where game_id = p_game and role = pl.role and alive;
    insert into events(game_id, team, msg) values (p_game, pl.role, 'silence');
  elsif a = 'sprint' then
    update players set sprint_until = now() + interval '30 seconds' where id = pl.id;
  elsif a = 'battue' then
    -- Consommé même si personne n'est proche : sinon ce serait un détecteur gratuit
    select coalesce(json_agg(json_build_object('lat', round(po.lat * 1000) / 1000, 'lng', round(po.lng * 1000) / 1000)), '[]'::json)
      into pts from hs_fresh(p_game, opp) po where hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 200;
    insert into events(game_id, team, msg, player_id)
      select p_game, opp, 'battue', po.player_id from hs_fresh(p_game, opp) po
      where hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 200;
    res := json_build_object('kind', a, 'pts', pts);
  elsif a = 'drone' then
    select count(*) into n from hs_fresh(p_game, opp) po where hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 150;
    res := json_build_object('kind', a, 'count', n);
  elsif a = 'jam' then
    insert into events(game_id, team, msg, player_id)
      select p_game, opp, 'jam', po.player_id from hs_fresh(p_game, opp) po
      where hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 100;
    get diagnostics n = row_count;
    update players set hack_until = greatest(hack_until, now() + interval '20 seconds')
      where id in (select po.player_id from hs_fresh(p_game, opp) po where hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 100);
    res := json_build_object('kind', a, 'count', n);
  elsif a in ('decoy', 'echo') then
    -- Faux points dans la zone actuelle, à au moins 80 m du joueur si possible.
    -- Même message que le Grand Show : les chasseurs ne peuvent pas les distinguer
    z := greatest(30, g.radius * power(0.7, floor(extract(epoch from now() - g.started_at) / g.shrink_sec)));
    for k in 1..(case a when 'echo' then 3 else 1 end) loop
      for i in 1..10 loop
        ang := random() * 2 * pi(); d := sqrt(random()) * z * 0.9;
        fla := g.lat + d * cos(ang) / 111320;
        flo := g.lng + d * sin(ang) / (111320 * cos(radians(g.lat)));
        exit when hs_m(fla, flo, mine.lat, mine.lng) >= 80;
      end loop;
      insert into events(game_id, team, msg, lat, lng)
        values (p_game, opp, 'signal', round(fla * 2000) / 2000, round(flo * 2000) / 2000);
    end loop;
  elsif a = 'scare' then
    -- Faux Chasseur laissé à l'endroit du joueur
    insert into events(game_id, team, msg, lat, lng)
      values (p_game, opp, 'scare', round(mine.lat * 2000) / 2000, round(mine.lng * 2000) / 2000);
  elsif a = 'confine' then
    update games set confine_until = now() + interval '90 seconds' where id = p_game;
    insert into events(game_id, team, msg) values (p_game, opp, 'confine');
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

-- Flèche (Verrouillage du Chasseur ou Longue-vue du caché) vers l'adversaire le plus proche
create or replace function lock_dir(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare pl players; mine positions; nm positions; dd double precision;
begin
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and lock_until > now();
  if pl.id is null then return null; end if;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';
  if mine.player_id is null then return null; end if;
  select po.* into nm from hs_fresh(p_game, case when pl.role = 'hunter' then 'hider' else 'hunter' end) po
    order by hs_m(po.lat, po.lng, mine.lat, mine.lng) limit 1;
  if nm.player_id is null then return null; end if;
  dd := hs_m(nm.lat, nm.lng, mine.lat, mine.lng);
  return json_build_object('ang', round(degrees(atan2((nm.lng - mine.lng) * cos(radians(mine.lat)), nm.lat - mine.lat))),
                           'dist', (round(dd / 25) * 25)::int);
end $$;

-- Pistage : zone approximative (~100 m) du caché le plus proche, pendant 60 s
create or replace function track_pos(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare pl players; mine positions; nm positions;
begin
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive and track_until > now();
  if pl.id is null then return null; end if;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';
  if mine.player_id is null then return null; end if;
  select po.* into nm from hs_fresh(p_game, 'hider') po order by hs_m(po.lat, po.lng, mine.lat, mine.lng) limit 1;
  if nm.player_id is null then return null; end if;
  return json_build_object('lat', round(nm.lat * 1000) / 1000, 'lng', round(nm.lng * 1000) / 1000);
end $$;

grant execute on function start_game(uuid), use_skill(uuid, int), lock_dir(uuid), track_pos(uuid) to anon, authenticated;
