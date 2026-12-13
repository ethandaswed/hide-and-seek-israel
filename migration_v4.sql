-- À exécuter APRÈS migration_v3.sql : 10 pouvoirs par camp
alter table players add column if not exists cloak_until timestamptz;

-- Tirage aléatoire d'un pouvoir selon le rôle
create or replace function hs_roll(p_role text) returns text language sql volatile as $$
  select case when p_role = 'hunter'
    then (array['radar','mega','precision','long','drone','bigdrone','sonar','sector','peek','boost'])[1 + floor(random() * 10)::int]
    else (array['radar','mega','precision','drone','shield','ironwall','cloak','sonar','sector','peek'])[1 + floor(random() * 10)::int] end $$;

-- Positions fraîches d'un camp (les joueurs "invisibles" sont exclus). PRIVÉE: jamais appelable depuis le site.
create or replace function hs_fresh(p_game uuid, p_role text) returns setof positions
language sql security definer set search_path = public as $$
  select po.* from positions po join players p on p.id = po.player_id
  where po.game_id = p_game and po.role = p_role and p.alive
    and po.updated_at > now() - interval '60 seconds'
    and (p.cloak_until is null or p.cloak_until < now()) $$;

-- Lancement: chaque joueur reçoit un pouvoir (mode "powers")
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
  if g.mode = 'powers' then update players set ability = hs_roll(role) where game_id = p_game; end if;
  update games set status = 'running', started_at = now() where id = p_game;
end $$;

create or replace function use_power(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; mine positions; nm positions; a text; opp text; res json;
  la double precision; lo double precision; n int; r int; sec int; snap int; d int; ang double precision; dd double precision;
  cn int; ce int; cs int; cw int;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and ability is not null;
  if g.id is null or pl.id is null then return null; end if;
  if pl.power_at is not null and now() < pl.power_at + interval '90 seconds' then raise exception 'Recharge en cours'; end if;
  if pl.role = 'hunter' and now() < g.started_at + g.head_start_sec * interval '1 second'
    then raise exception 'Chasse pas encore ouverte'; end if;
  a := pl.ability; opp := case when pl.role = 'hunter' then 'hider' else 'hunter' end;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';

  if a in ('radar', 'mega', 'precision', 'long') then
    r := case a when 'radar' then 350 when 'mega' then 700 when 'precision' then 150 else 450 end;
    sec := case a when 'radar' then 6 when 'mega' then 8 when 'precision' then 4 else 10 end;
    snap := case a when 'precision' then 1000 else 250 end;
    select avg(lat), avg(lng) into la, lo from hs_fresh(p_game, opp);
    if la is null then return null; end if;
    res := json_build_object('kind', a, 'lat', round(la * snap) / snap, 'lng', round(lo * snap) / snap, 'r', r, 'sec', sec);
  elsif a in ('drone', 'bigdrone') then
    if mine.player_id is null then return null; end if;
    d := case a when 'drone' then 120 else 250 end;
    select count(*) into n from hs_fresh(p_game, opp) po
      where 111320 * sqrt(power(po.lat - mine.lat, 2) + power((po.lng - mine.lng) * cos(radians(mine.lat)), 2)) <= d;
    res := json_build_object('kind', a, 'count', n, 'd', d);
  elsif a = 'sonar' then
    if mine.player_id is null then return null; end if;
    select po.* into nm from hs_fresh(p_game, opp) po
      order by power(po.lat - mine.lat, 2) + power((po.lng - mine.lng) * cos(radians(mine.lat)), 2) limit 1;
    if nm.player_id is null then return null; end if;
    dd := 111320 * sqrt(power(nm.lat - mine.lat, 2) + power((nm.lng - mine.lng) * cos(radians(mine.lat)), 2));
    ang := degrees(atan2((nm.lng - mine.lng) * cos(radians(mine.lat)), nm.lat - mine.lat));
    res := json_build_object('kind', 'sonar', 'dist', (round(dd / 25) * 25)::int,
      'dir', (array['N','NE','E','SE','S','SW','W','NW'])[1 + floor(mod((ang + 382.5)::numeric, 360::numeric) / 45)::int]);
  elsif a = 'sector' then
    select count(*) filter (where abs(po.lat - g.lat) >= abs((po.lng - g.lng) * cos(radians(g.lat))) and po.lat >= g.lat),
           count(*) filter (where abs(po.lat - g.lat) <  abs((po.lng - g.lng) * cos(radians(g.lat))) and po.lng >= g.lng),
           count(*) filter (where abs(po.lat - g.lat) >= abs((po.lng - g.lng) * cos(radians(g.lat))) and po.lat <  g.lat),
           count(*) filter (where abs(po.lat - g.lat) <  abs((po.lng - g.lng) * cos(radians(g.lat))) and po.lng <  g.lng)
      into cn, ce, cs, cw from hs_fresh(p_game, opp) po;
    res := json_build_object('kind', 'sector', 'n', cn, 'e', ce, 's', cs, 'w', cw);
  elsif a = 'peek' then res := json_build_object('kind', 'peek');
  elsif a = 'boost' then
    update players set score = score + 30 where id = pl.id; res := json_build_object('kind', 'boost');
  elsif a = 'cloak' then
    update players set cloak_until = now() + interval '20 seconds' where id = pl.id; res := json_build_object('kind', 'cloak');
  elsif a = 'ironwall' then
    update players set shield_until = now() + interval '25 seconds' where id = pl.id; res := json_build_object('kind', 'ironwall');
  else
    update players set shield_until = now() + interval '15 seconds' where id = pl.id; res := json_build_object('kind', 'shield');
  end if;
  update players set power_at = now(), ability = hs_roll(pl.role) where id = pl.id;
  return res;
end $$;

grant execute on all functions in schema public to anon, authenticated;
-- SÉCURITÉ: cette fonction donne les positions exactes, elle ne doit JAMAIS être appelable depuis le site
revoke execute on function hs_fresh(uuid, text) from public, anon, authenticated;
