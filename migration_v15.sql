-- À exécuter APRÈS migration_v14.sql (peut être relancé sans risque)
-- Plusieurs missions solo en même temps : à chaque étape, le fugitif reçoit 3 missions (réglable de 1 à 4)
-- sur la carte et choisit celle qu'il fait en premier. Il peut toutes les faire, dans l'ordre qu'il veut.

alter table hmissions add column if not exists idx int not null default 0;  -- numéro de la mission dans l'étape (0, 1, 2…)
alter table hmissions drop constraint if exists hmissions_pkey;
alter table hmissions add primary key (player_id, phase, idx);

-- Nouveau réglage : nombre de missions proposées à chaque étape
do $$ begin
  if to_regprocedure('hs_spec_v12()') is null then alter function hs_spec() rename to hs_spec_v12; end if;
end $$;
create or replace function hs_spec() returns jsonb language sql immutable as $$
  select hs_spec_v12() || '{"m_choices":{"d":3,"min":1,"max":4}}'::jsonb $$;

create or replace function hs_mview(m hmissions) returns json language sql stable as $$
  select json_build_object('idx', m.idx, 'phase', m.phase, 'type', m.type, 'rew', m.rew, 'pts', m.pts, 'step', m.step,
    'started', m.started_at is not null, 'done', m.done_at is not null, 'skips', 2 - m.rerolls) $$;

-- Les anciennes versions (sans numéro de mission) disparaissent
drop function if exists mission_start(uuid);
drop function if exists mission_finish(uuid, text);
drop function if exists mission_skip(uuid);

-- La liste des missions de l'étape en cours : {phase, list: [{idx, type, rew, pts, step, done, skips}, …]}
create or replace function mission_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; s int; k int; i int; seed text; t text; base text[] := array['terminal','chest','wires','scan','hold'];
  pool text[]; cand text[]; chosen text[] := '{}'; rew text; rews text[]; p json; tries int; done_n int; list json;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  if not hs_b(g, 'missions') then return json_build_object('none', true, 'off', true); end if;
  s := hs_slot(g);
  if not exists (select 1 from hmissions where player_id = pl.id and phase = s) then
    select count(*) into done_n from hmissions where player_id = pl.id and done_at is not null;
    if done_n >= hs_i(g, 'm_solo') then return json_build_object('none', true, 'phase', s); end if;
    k := greatest(1, least(hs_i(g, 'm_choices'), 4, hs_i(g, 'm_solo') - done_n));
    seed := g.code || case when hs_b(g, 'm_random') then pl.id::text else '' end || s;
    pool := base;
    if not hs_b(g, 'm_repeat') then  -- un type déjà reçu ne revient qu'après tous les autres
      pool := array(select u from unnest(base) u where u not in (select type from hmissions where player_id = pl.id));
      if coalesce(array_length(pool, 1), 0) < k then pool := base; end if;
    end if;
    rews := case when g.mode = 'powers' then array['recharge','hint','shieldr','p100'] else array['p50','hint','shieldr','p100'] end;
    for i in 0 .. k - 1 loop
      cand := array(select u from unnest(pool) u where u <> all(chosen));        -- des types différents dans l'étape
      if coalesce(array_length(cand, 1), 0) = 0 then cand := array(select u from unnest(base) u where u <> all(chosen)); end if;
      if coalesce(array_length(cand, 1), 0) = 0 then cand := base; end if;
      t := cand[1 + floor(hs_u(seed || 't' || i) * array_length(cand, 1))::int];
      chosen := chosen || t;
      rew := case hs_s(g, 'reward') when 'points' then 'p100' when 'shield' then 'shieldr' when 'hint' then 'hint'
               else rews[1 + floor(hs_u(seed || 'r' || i) * 4)::int] end;
      tries := 0;
      loop  -- des endroits différents
        p := hs_points(g, hs_phase(g), seed || 'p' || i || '.' || tries, t);
        exit when tries >= 6 or not exists (select 1 from hmissions h where h.player_id = pl.id and h.phase = s
          and h.pts->0->>'lat' = p->0->>'lat' and h.pts->0->>'lng' = p->0->>'lng');
        tries := tries + 1;
      end loop;
      insert into hmissions(player_id, phase, idx, type, rew, pts) values (pl.id, s, i, t, rew, p);
    end loop;
  end if;
  select json_agg(hs_mview(h) order by h.idx) into list from hmissions h where h.player_id = pl.id and h.phase = s;
  return json_build_object('phase', s, 'list', list);
end $$;

create or replace function mission_start(p_game uuid, p_idx int default 0) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; code text; wires int[]; d int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null or not hs_b(g, 'missions') then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_slot(g) and idx = p_idx;
  if m.player_id is null or m.done_at is not null then return null; end if;
  if coalesce(m.retry_at > now(), false) then return json_build_object('fail', 'retry'); end if;
  if not hs_near(pl.id, m.pts->m.step, g.mission_dist) then return json_build_object('fail', 'far'); end if;
  d := case hs_s(g, 'diff') when 'easy' then 0 when 'hard' then 2 else 1 end;
  if m.type = 'terminal' then
    code := lpad((floor(random() * power(10, 3 + d)))::int::text, 3 + d, '0');
    update hmissions set started_at = now(), secret = code where player_id = pl.id and phase = m.phase and idx = m.idx;
    return json_build_object('type', m.type, 'code', code);
  elsif m.type = 'wires' then
    -- wires[k] = couleur de la k-ième prise à droite ; la réponse donne, pour chaque couleur de gauche, sa prise
    select array_agg(i order by random()) into wires from generate_series(0, 2 + d) i;
    select string_agg((array_position(wires, i) - 1)::text, '' order by i) into code from generate_series(0, 2 + d) i;
    update hmissions set started_at = now(), secret = code where player_id = pl.id and phase = m.phase and idx = m.idx;
    return json_build_object('type', m.type, 'wires', wires);
  end if;
  update hmissions set started_at = now(), secret = null where player_id = pl.id and phase = m.phase and idx = m.idx;
  return json_build_object('type', m.type);
end $$;

create or replace function mission_finish(p_game uuid, p_answer text, p_idx int default 0) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; need int; d int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_slot(g) and idx = p_idx for update;
  if m.player_id is null or m.done_at is not null or m.started_at is null then return json_build_object('fail', 'restart'); end if;
  if not hs_near(pl.id, m.pts->m.step, g.mission_dist) then return json_build_object('fail', 'far'); end if;
  d := case hs_s(g, 'diff') when 'easy' then 1 when 'hard' then 3 else 2 end;
  need := case m.type when 'scan' then 2 + d when 'hold' then 5 + 5 * d when 'chest' then d else 0 end;
  if now() < m.started_at + need * interval '1 second' then return json_build_object('fail', 'tooquick'); end if;
  if m.secret is not null and p_answer is distinct from m.secret then
    update hmissions set started_at = null, retry_at = now() + hs_i(g, 'retry') * interval '1 second'
      where player_id = pl.id and phase = m.phase and idx = m.idx;
    return json_build_object('fail', 'wrong');
  end if;
  if m.step + 1 < json_array_length(m.pts) then
    update hmissions set step = m.step + 1, started_at = null where player_id = pl.id and phase = m.phase and idx = m.idx;
    return json_build_object('step', m.step + 1);
  end if;
  update hmissions set done_at = now() where player_id = pl.id and phase = m.phase and idx = m.idx;
  update players set missions = missions + 1,
    score = score + case m.rew when 'p50' then 50 when 'p100' then 100 else 25 end * hs_i(g, 'pts_mult') / 100,
    shield_until = case when m.rew = 'shieldr' then now() + interval '20 seconds' else shield_until end,
    skill_at = case when m.rew = 'recharge' then null else skill_at end,
    cam_ready_at = case when m.rew = 'recharge' then null else cam_ready_at end
    where id = pl.id;
  return json_build_object('done', true, 'rew', m.rew);
end $$;

-- « Inaccessible » : un nouveau point pour cette mission (2 fois au plus par mission)
create or replace function mission_skip(p_game uuid, p_idx int default 0) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; p json; i int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_slot(g) and idx = p_idx;
  if m.player_id is null or m.done_at is not null or m.rerolls >= 2 then return json_build_object('fail', 'noskip'); end if;
  for i in 1 .. 12 loop
    p := hs_points(g, hs_phase(g), g.code || pl.id::text || m.phase || '.' || m.idx || 'x' || (m.rerolls + 1) || '.' || i, m.type);
    exit when p->0->>'lat' is distinct from m.pts->0->>'lat'
      and not exists (select 1 from hmissions h where h.player_id = pl.id and h.phase = m.phase and h.idx <> m.idx
                        and h.pts->0->>'lat' = p->0->>'lat' and h.pts->0->>'lng' = p->0->>'lng');
  end loop;
  update hmissions set rerolls = m.rerolls + 1, step = 0, started_at = null, pts = p
    where player_id = pl.id and phase = m.phase and idx = m.idx returning * into m;
  return hs_mview(m);
end $$;

grant execute on function hs_spec(), mission_get(uuid), mission_start(uuid, int), mission_finish(uuid, text, int),
  mission_skip(uuid, int) to anon, authenticated;
