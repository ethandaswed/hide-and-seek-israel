-- À exécuter APRÈS schema.sql : missions décidées et validées par le serveur
drop function if exists complete_mission(uuid, int, int, int);

create function hs_u(s text) returns double precision
language sql immutable as $$ select (('x' || substr(md5(s), 1, 7))::bit(28)::int) / 268435456.0 $$;

create function hs_mission(g games, ph int) returns json
language plpgsql immutable as $$
declare zr double precision; a double precision; d double precision;
begin
  zr := greatest(30, g.radius * power(0.7, ph));
  a := hs_u(g.code || ph || 'a') * 6.2831853;
  d := sqrt(hs_u(g.code || ph || 'd')) * zr * 0.6;
  return json_build_object('phase', ph,
    'type', (array['reach','stay','tap'])[1 + floor(hs_u(g.code || ph || 't') * 3)::int],
    'rew',  (array['p50','hint','shieldr','p100'])[1 + floor(hs_u(g.code || ph || 'r') * 4)::int],
    'lat', g.lat + d * cos(a) / 111320,
    'lng', g.lng + d * sin(a) / (111320 * cos(radians(g.lat))));
end $$;

create function mission_info(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'running';
  if g.id is null or not exists (select 1 from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive)
    then return null; end if;
  return hs_mission(g, floor(extract(epoch from now() - g.started_at) / 240)::int);
end $$;

-- Valide la mission: le serveur vérifie la phase, la position GPS récente (reach/stay) et décide la récompense
create function complete_mission(p_game uuid, p_phase int) returns text
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m json; ps positions; c int; rew text; ph int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if g.id is null or pl.id is null then return null; end if;
  ph := floor(extract(epoch from now() - g.started_at) / 240)::int;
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
