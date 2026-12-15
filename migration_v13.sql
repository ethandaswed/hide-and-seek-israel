-- À exécuter APRÈS migration_v12.sql (peut être relancé sans risque)
-- Zone aléatoire « à la Fortnite » : à chaque étape, le prochain cercle est plus petit ET se décale
-- au hasard, toujours entièrement à l'intérieur du précédent. Le plan est tiré une seule fois par le
-- serveur au lancement de la partie : tous les joueurs voient les mêmes cercles, et c'est le serveur
-- qui élimine hors de la zone, avec le même cercle que celui affiché.

alter table games add column if not exists zone_plan jsonb;  -- [{lat, lng, r}, …] : un cercle par étape, étape 0 = zone de départ

-- Tire 15 cercles emboîtés : chaque rayon fait 58 à 82 % du précédent (70 % en moyenne, comme avant)
create or replace function hs_zone_plan(p_lat double precision, p_lng double precision, p_radius double precision)
returns jsonb language plpgsql volatile as $$
declare plan jsonb := jsonb_build_array(jsonb_build_object('lat', p_lat, 'lng', p_lng, 'r', p_radius));
  cl double precision := p_lat; cg double precision := p_lng; r double precision := p_radius;
  nr double precision; off double precision; a double precision; i int;
begin
  for i in 1 .. 14 loop
    nr := greatest(30, r * (0.58 + random() * 0.24));
    off := sqrt(random()) * greatest(0, r - nr) * 0.97;  -- le nouveau cercle reste dans l'ancien
    a := random() * 2 * pi();
    cl := cl + off * cos(a) / 111320;
    cg := cg + off * sin(a) / (111320 * cos(radians(cl)));
    r := nr;
    plan := plan || jsonb_build_array(jsonb_build_object('lat', cl, 'lng', cg, 'r', r));
  end loop;
  return plan;
end $$;

create or replace function hs_zone_plan_start() returns trigger language plpgsql as $$
begin
  new.zone_plan := hs_zone_plan(new.lat, new.lng, new.radius);
  return new;
end $$;

drop trigger if exists hs_zone_plan_start on games;
create trigger hs_zone_plan_start before update on games for each row
  when (old.status is distinct from 'running' and new.status = 'running') execute function hs_zone_plan_start();

-- Étape (0 à 14) de la zone : fixe en Extraction ou si le rétrécissement est coupé, +1 pendant un confinement
create or replace function hs_zone_idx(g games, ph int) returns int language sql stable as $$
  select least(14, greatest(0, case when g.extract or not hs_b(g, 'f_shrink') then 0 else ph end)) $$;

create or replace function hs_zone_ph(g games) returns int language sql stable as $$
  select least(14, hs_zone_idx(g, floor(extract(epoch from now() - g.started_at) / g.shrink_sec)::int)
    + case when g.confine_until > now() then 1 else 0 end) $$;

-- Le cercle d'une étape ; une vieille partie sans plan garde l'ancienne règle (centre fixe, 70 %)
create or replace function hs_zone_at(g games, ph int) returns jsonb language sql stable as $$
  select coalesce(g.zone_plan -> least(greatest(ph, 0), 14),
    jsonb_build_object('lat', g.lat, 'lng', g.lng, 'r', greatest(30, g.radius * power(0.7, ph)))) $$;

create or replace function hs_zone_radius(g games) returns double precision language sql stable as $$
  select (hs_zone_at(g, hs_zone_ph(g)) ->> 'r')::double precision $$;

-- Distance au bord de la zone actuelle : positive = dehors
create or replace function hs_zone_dist(g games, p_lat double precision, p_lng double precision)
returns double precision language sql stable as $$
  select hs_m(p_lat, p_lng, (z ->> 'lat')::double precision, (z ->> 'lng')::double precision) - (z ->> 'r')::double precision
    from (select hs_zone_at(g, hs_zone_ph(g)) z) s $$;

-- Hors zone : même règle qu'avant, mais avec le cercle décalé
create or replace function hs_zone_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare g games; p players; dd double precision; pen text;
begin
  select * into g from games where id = new.game_id and status = 'running';
  if g.id is null or now() < g.started_at + g.head_start_sec * interval '1 second' then return new; end if;
  if new.acc is null or new.acc > 100 or coalesce(new.age, 0) > 20 then return new; end if;  -- jamais de sanction sur une vieille mesure
  pen := hs_s(g, 'zone_penalty');
  select * into p from players where id = new.player_id and alive for update;
  if p.id is null then return new; end if;
  dd := hs_zone_dist(g, new.lat, new.lng);
  if pen = 'none' or dd <= 10 + least(new.acc, hs_i(g, 'gps_tol') * 2) then
    if p.out_until is not null then update players set out_until = null where id = p.id; end if;
  elsif p.out_until is null then
    update players set out_until = now() + greatest(30, least(240, dd)) * interval '1 second' where id = p.id;
  elsif now() >= p.out_until then
    if pen = 'points' then  -- pénalité de points, puis un nouveau délai
      update players set score = greatest(0, score - 50), out_until = null where id = p.id;
    else
      update players set alive = false, found_at = now(), out_reason = 'zone', out_until = null where id = p.id;
      perform check_end(g.id);
    end if;
  end if;
  return new;
end $$;

-- Le drone ne peut voler que dans la zone actuelle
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
  if e.kind = 'drone' and hs_zone_dist(g, e.lat, e.lng) + e.fly > 0 then return json_build_object('fail', 'nofly'); end if;
  update gear set activated_at = now(), active_until = now() + e.duration * interval '1 second', active_team = pl.role,
    ready_at = now() + (e.duration + e.cooldown) * interval '1 second' where id = e.id;
  return json_build_object('ok', true);
end $$;

-- Les missions se placent dans la zone de l'étape, là où elle se trouve vraiment
create or replace function hs_pick(g games, ph int, seed text) returns json
language plpgsql security definer set search_path = public as $$
declare z jsonb := hs_zone_at(g, hs_zone_idx(g, ph)); zr double precision := (z ->> 'r')::double precision;
  zla double precision := (z ->> 'lat')::double precision; zlo double precision := (z ->> 'lng')::double precision;
  res json; a double precision; d double precision; la double precision; lo double precision; i int;
begin
  select json_build_object('lat', o.lat, 'lng', o.lng, 'safe', true) into res from objectives o
    where o.game_id = g.id and o.kind = 'obj' and hs_m(o.lat, o.lng, zla, zlo) <= zr and not hs_banned(g.id, o.lat, o.lng)
    order by md5(seed || o.id::text) limit 1;
  if res is null and hs_b(g, 'only_safe') then  -- aucun dans la zone actuelle : le plus proche de son centre
    select json_build_object('lat', o.lat, 'lng', o.lng, 'safe', true) into res from objectives o
      where o.game_id = g.id and o.kind = 'obj' and not hs_banned(g.id, o.lat, o.lng) order by hs_m(o.lat, o.lng, zla, zlo) limit 1;
  end if;
  if res is not null then return res; end if;
  for i in 0 .. 20 loop
    a := hs_u(seed || 'a' || i) * 6.2831853; d := sqrt(hs_u(seed || 'd' || i)) * zr * 0.6;
    la := zla + d * cos(a) / 111320; lo := zlo + d * sin(a) / (111320 * cos(radians(zla)));
    exit when not hs_banned(g.id, la, lo);
  end loop;
  return json_build_object('lat', la, 'lng', lo, 'safe', false);
end $$;

create or replace function hs_points(g games, ph int, seed text, t text) returns json
language plpgsql security definer set search_path = public as $$
declare want int := case t when 'sequence' then case hs_s(g, 'diff') when 'easy' then 2 when 'hard' then 4 else 3 end
                           when 'split' then 2 else 1 end;
  z jsonb := hs_zone_at(g, hs_zone_idx(g, ph)); zr double precision := (z ->> 'r')::double precision;
  zla double precision := (z ->> 'lat')::double precision; zlo double precision := (z ->> 'lng')::double precision;
  res jsonb; i int;
begin
  select coalesce(jsonb_agg(jsonb_build_object('lat', x.lat, 'lng', x.lng, 'safe', true) order by x.k), '[]') into res
    from (select o.lat, o.lng, md5(seed || o.id::text) k from objectives o
           where o.game_id = g.id and o.kind = 'obj' and hs_m(o.lat, o.lng, zla, zlo) <= zr and not hs_banned(g.id, o.lat, o.lng)
           order by k limit want) x;
  for i in jsonb_array_length(res) + 1 .. want loop
    res := res || jsonb_build_array(hs_pick(g, ph, seed || i)::jsonb);
  end loop;
  return res::json;
end $$;
