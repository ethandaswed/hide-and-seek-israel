-- À exécuter APRÈS migration_v13.sql (peut être relancé sans risque)
-- Le Lièvre refait : des pouvoirs qui se jouent en COURANT.
--   Chasseur  · Pointe (recharge 8 min)  : cours 150 m en moins d'1 min, un scan part tout de suite.
--   Chasseur  · Battue (ultime)          : pendant 60 s les Fugitifs doivent courir ; qui s'arrête plus de 3 s est repéré.
--   Fugitif   · Regardez-moi ! (8 min)   : repéré tant que tu cours (1 min max) ; pendant ce temps le radar des Chasseurs ne détecte plus ton équipe.
--   Fugitif   · Le Grand Show (ultime)   : repéré tant que tu cours (2 min max). À 30 s : indice pour ton équipe.
--                                          À 1 min : ton radar rétrécit d'un tiers jusqu'à la fin. À 2 min : tous les Chasseurs repérés 10 s.
-- La vitesse est mesurée par le téléphone (position + vitesse), le serveur décide de ce qui est repéré.

alter table players add column if not exists run_kind text,          -- 'look' (Regardez-moi) ou 'show' (Grand Show)
  add column if not exists run_at timestamptz,
  add column if not exists run_until timestamptz,
  add column if not exists pointe_until timestamptz,
  add column if not exists pointe_dist real not null default 0,      -- mètres courus depuis la Pointe
  add column if not exists pointe_scan boolean not null default false;
alter table games add column if not exists battue_until timestamptz;
alter table positions add column if not exists spd real,             -- vitesse mesurée par le téléphone (m/s)
  add column if not exists still_since timestamptz;                  -- depuis quand le joueur est à l'arrêt

-- À chaque position : depuis quand le joueur est immobile, et la distance courue pour la Pointe
create or replace function hs_still() returns trigger language plpgsql security definer set search_path = public as $$
declare d double precision; dt double precision;
begin
  if new.spd is not null and new.spd < 0.8 then
    new.still_since := case when tg_op = 'UPDATE' then coalesce(old.still_since, now()) else now() end;
  else
    new.still_since := null;
  end if;
  if tg_op = 'UPDATE' and new.role = 'hunter' and coalesce(new.acc, 999) <= 50 and coalesce(old.acc, 999) <= 50 then
    d := hs_m(old.lat, old.lng, new.lat, new.lng);
    dt := greatest(1, extract(epoch from new.updated_at - old.updated_at));
    if d >= 4 and d / dt <= 10 then  -- jamais de bond de GPS compté comme une course
      update players set pointe_dist = pointe_dist + d,
             pointe_scan = pointe_dist + d >= 150,
             pointe_until = case when pointe_dist + d >= 150 then null else pointe_until end
       where id = new.player_id and alive and pointe_until > now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hs_still_t on positions;
create trigger hs_still_t before insert or update on positions for each row execute function hs_still();

-- Les 4 pouvoirs du Lièvre
create or replace function hs_lievre(g games, pl players, p_slot int, a text) returns json
language plpgsql security definer set search_path = public as $$
declare mine positions;
begin
  if pl.hack_until > now() then raise exception 'Téléphone piraté !'; end if;
  if pl.role = 'hunter' and now() < g.started_at + g.head_start_sec * interval '1 second'
    then raise exception 'Chasse pas encore ouverte'; end if;
  select * into mine from positions where player_id = pl.id and updated_at > now() - interval '30 seconds';
  if mine.player_id is null then return json_build_object('fail', 'nogps'); end if;
  if (a in ('decoy', 'show') and pl.run_until > now()) or (a = 'sprint' and pl.pointe_until > now())
     or (a = 'battue' and g.battue_until > now()) then return json_build_object('fail', 'busy'); end if;

  if a = 'sprint' then
    update players set pointe_until = now() + interval '60 seconds', pointe_dist = 0, pointe_scan = false where id = pl.id;
  elsif a = 'battue' then
    update games set battue_until = now() + interval '60 seconds' where id = g.id;
    insert into events(game_id, team, msg) values (g.id, 'hider', 'battue');
  elsif a = 'decoy' then
    update players set run_kind = 'look', run_at = now(), run_until = now() + interval '60 seconds' where id = pl.id;
  else
    update players set run_kind = 'show', run_at = now(), run_until = now() + interval '120 seconds' where id = pl.id;
  end if;
  if p_slot = 1 then update players set skill_at = now() where id = pl.id; end if;  -- l'ultime est compté par use_skill
  return json_build_object('kind', a);
end $$;
revoke execute on function hs_lievre(games, players, int, text) from public, anon, authenticated;

-- Recharge et nombre d'ultimes : Pointe et Regardez-moi rechargent en 8 min
create or replace function use_skill(p_game uuid, p_slot int) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; a text; cd double precision; res json;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and hero is not null for update;
  if g.id is null or pl.id is null then return null; end if;
  a := hs_abil(pl.hero, pl.role, p_slot);
  cd := case a when 'lock' then 600 when 'sprint' then 480 when 'decoy' then 480 else 180 end * hs_i(g, 'cd_mult') / 100.0;
  if p_slot = 1 and pl.skill_at is not null and now() < pl.skill_at + cd * interval '1 second' then raise exception 'Recharge en cours'; end if;
  if p_slot = 2 and pl.ult_count >= hs_i(g, 'ult_uses') then raise exception 'Déjà utilisé'; end if;
  if a in ('sprint', 'battue', 'decoy', 'show') then
    res := hs_lievre(g, pl, p_slot, a);
  else
    if p_slot = 1 then update players set skill_at = null where id = pl.id;
    else update players set ult_used = false where id = pl.id; end if;
    res := use_skill_v9(p_game, p_slot);
  end if;
  if res is null or res->>'fail' is not null then  -- pouvoir non consommé
    update players set skill_at = pl.skill_at, ult_used = pl.ult_used where id = pl.id;
  elsif p_slot = 2 then
    update players set ult_count = ult_count + 1, ult_used = ult_count + 1 >= hs_i(g, 'ult_uses') where id = pl.id;
  end if;
  return res;
end $$;

-- Chasseur : où en est ma Pointe ? Le scan arrive dès que les 150 m sont courus
create or replace function pointe_state(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare me players; mine positions; pts json;
begin
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive;
  if me.id is null then return null; end if;
  if me.pointe_scan then
    select * into mine from positions where player_id = me.id and updated_at > now() - interval '30 seconds';
    update players set pointe_scan = false where id = me.id;
    select coalesce(json_agg(json_build_object('lat', round(po.lat * 1000) / 1000, 'lng', round(po.lng * 1000) / 1000)), '[]'::json)
      into pts from hs_fresh(p_game, 'hider') po
     where mine.player_id is not null and hs_m(po.lat, po.lng, mine.lat, mine.lng) <= 300;
    return json_build_object('done', true, 'pts', pts);
  end if;
  if me.pointe_until is null or me.pointe_until <= now() then return null; end if;
  return json_build_object('left', ceil(extract(epoch from me.pointe_until - now()))::int, 'dist', round(me.pointe_dist)::int);
end $$;

-- Chasseur : les Fugitifs repérés en ce moment (qui courent avec un pouvoir du Lièvre, ou arrêtés pendant la Battue)
create or replace function spotted(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; res json;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  if g.id is null or not exists (select 1 from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive)
    then return '[]'::json; end if;
  select coalesce(json_agg(json_build_object('lat', round(po.lat * 10000) / 10000, 'lng', round(po.lng * 10000) / 10000, 'k', x.k)), '[]'::json)
    into res
    from hs_fresh(p_game, 'hider') po
    join players p on p.id = po.player_id
    cross join lateral (select case
        when p.run_until > now() and coalesce(po.spd, 0) >= 2.0 then 'run'
        when g.battue_until > now() and po.still_since <= now() - interval '3 seconds' then 'still' end as k) x
   where x.k is not null and po.updated_at > now() - interval '10 seconds' and coalesce(po.acc, 999) <= 100;
  return res;
end $$;

-- Fugitif : ce que le Grand Show d'un coéquipier te donne, à 30 s (indice) et à 2 min (Chasseurs repérés 10 s)
create or replace function show_info(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; s players; sp positions; hint json; hunters json; la double precision; lo double precision;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if g.id is null or me.id is null then return null; end if;
  select * into s from players where game_id = p_game and role = 'hider' and run_kind = 'show'
    and run_at > now() - interval '135 seconds' order by run_at desc limit 1;
  if s.id is null then return null; end if;
  select * into sp from positions where player_id = s.id;
  if now() >= s.run_at + interval '30 seconds' and now() < s.run_at + interval '90 seconds' then
    if g.extract then  -- Extraction : la zone de la sortie la plus proche
      select o.lat, o.lng into la, lo from objectives o where o.game_id = p_game and o.kind = 'exit'
        order by hs_m(o.lat, o.lng, sp.lat, sp.lng) limit 1;
    else  -- classique : la zone du Chasseur le plus proche
      select po.lat, po.lng into la, lo from hs_fresh(p_game, 'hunter') po order by hs_m(po.lat, po.lng, sp.lat, sp.lng) limit 1;
    end if;
    if la is not null then hint := json_build_object('lat', round(la * 250) / 250, 'lng', round(lo * 250) / 250, 'r', 400, 'sec', 20, 'exit', g.extract); end if;
  end if;
  if now() >= s.run_at + interval '120 seconds' and now() < s.run_at + interval '130 seconds' then
    select coalesce(json_agg(json_build_object('lat', round(po.lat * 10000) / 10000, 'lng', round(po.lng * 10000) / 10000)), '[]'::json)
      into hunters from hs_fresh(p_game, 'hunter') po;
  end if;
  return json_build_object('key', s.run_at, 'hint', hint, 'hunters', hunters);
end $$;

grant execute on function pointe_state(uuid), spotted(uuid), show_info(uuid) to authenticated;

-- Radar des Chasseurs : coupé pendant Regardez-moi ; rayon du Lièvre réduit d'un tiers après 1 min de Grand Show
create or replace function detect(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; mine positions; n int; lvl int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive;
  if g.id is null or me.id is null or not g.detect or now() < g.started_at + g.head_start_sec * interval '1 second' then return null; end if;
  select * into mine from positions where player_id = me.id and updated_at > now() - interval '20 seconds';
  if mine.player_id is null or coalesce(mine.acc, 999) > 100 or coalesce(me.jump_at > now() - interval '30 seconds', false) then
    return json_build_object('off', true);
  end if;
  if exists (select 1 from players where game_id = p_game and role = 'hider' and alive and run_kind = 'look' and run_until > now()) then
    return json_build_object('level', 0, 'count', case when hs_b(g, 'det_count') then 0 end);
  end if;
  select count(*), coalesce(max(case when x.d <= g.det_l3 then 3 when x.d <= g.det_l2 then 2 else 1 end), 0) into n, lvl
    from (select hs_m(po.lat, po.lng, mine.lat, mine.lng) d,
                 hs_radius(g, p.missions + p.bonus) * case when p.run_kind = 'show' and p.run_at <= now() - interval '60 seconds' then 2.0 / 3 else 1 end r
            from hs_fresh(p_game, 'hider') po join players p on p.id = po.player_id
           where po.updated_at > now() - interval '20 seconds' and coalesce(po.acc, 999) <= 100) x
   where x.d <= x.r;
  return json_build_object('level', lvl, 'count', case when hs_b(g, 'det_count') then n end);
end $$;
