-- HIDE & SEEK ISRAEL : à coller en entier dans Supabase > SQL Editor, puis « Run ».
-- Ferme d’abord le site sur tous les téléphones (évite une erreur « deadlock » ; sinon, relance).
-- C’est la mise à jour v12 seule : v9, v10 et v11 doivent déjà être en place.

-- À exécuter APRÈS migration_v11.sql (peut être relancé sans risque)
-- Peut être collé en entier dans Supabase > SQL Editor, puis « Run ».
-- Victoire : décidée par le serveur seul, puis envoyée à tous avec la fin de partie.
--   Chasseurs : le DERNIER fugitif est trouvé ou éliminé avant la fin du chrono.
--   Fugitifs  : au moins un est encore en jeu à la fin du chrono.
--   Extraction : selon le réglage « Victoire des fugitifs » (un, la moitié ou tous doivent s'échapper).

alter table games add column if not exists winner text;  -- 'hunter', 'hider', ou vide (partie arrêtée)

create or replace function check_end(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; deadline timestamptz; over boolean; n int; a int; h int; gone int; w text;
begin
  select * into g from games where id = p_game;
  if g.id is null or g.status <> 'running' then return; end if;
  deadline := g.started_at + g.duration_min * interval '1 minute';
  over := now() >= deadline;
  -- Un fugitif éliminé ou parti APRÈS la fin du chrono compte encore comme en jeu
  select count(*) filter (where role = 'hider'),
         count(*) filter (where role = 'hider' and (alive or (over and found_at >= deadline and out_reason is distinct from 'extracted'))),
         count(*) filter (where role = 'hunter' and alive),
         count(*) filter (where role = 'hider' and out_reason = 'extracted')
    into n, a, h, gone from players where game_id = p_game;
  if not (over or a = 0 or h = 0) then return; end if;  -- il reste des fugitifs : la partie continue

  w := case
    when h = 0 and a > 0 then 'hider'          -- plus aucun chasseur
    when not g.extract then case when a > 0 then 'hider' else 'hunter' end
    when case hs_s(g, 'x_win') when 'any' then gone > 0 when 'all' then gone = n and n > 0 else gone * 2 >= n and n > 0 end then 'hider'
    else 'hunter' end;

  -- Une seule écriture : si deux téléphones arrivent en même temps, la première gagne
  update games set status = 'ended', ended_at = least(now(), deadline), winner = w
    where id = p_game and status = 'running';
end $$;

-- Code saisi après la fin du chrono : il ne compte plus
create or replace function eliminate(p_game uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare g games; h players; me players;
begin
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive;
  if me.id is null then return 'invalid'; end if;
  perform check_end(p_game);
  select * into g from games where id = p_game;
  if g.status = 'ended' then return 'xover'; end if;
  if g.status is distinct from 'running' then return 'invalid'; end if;
  if now() < g.started_at + g.head_start_sec * interval '1 second' then return 'early'; end if;
  select p.* into h from players p join secrets s on s.player_id = p.id
    where p.game_id = p_game and p.alive and p.role = 'hider' and s.code = p_code limit 1;
  if h.id is null then return 'invalid'; end if;
  if h.shield_until > now() and not coalesce(me.pierce_until > now(), false) then return 'shield'; end if;
  update players set alive = false, found_at = now(), out_reason = 'found', out_until = null where id = h.id;
  update players set score = score + hs_i(g, 'pts_found'), kills = kills + 1 where id = me.id;
  perform check_end(p_game);
  return 'ok';
end $$;

grant execute on function check_end(uuid), eliminate(uuid, text) to anon, authenticated;

-- ============ Réglages retirés : la règle de victoire n'est plus réglable ============
do $$ begin
  if to_regprocedure('hs_spec_v11()') is null then alter function hs_spec() rename to hs_spec_v11; end if;
end $$;
create or replace function hs_spec() returns jsonb language sql immutable as $$ select hs_spec_v11() - 'win' - 'last_one' $$;

-- ============ Confidentialité : on ne voit que les joueurs de ses propres parties ============
create or replace function hs_in_game(p_game uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from players where game_id = p_game and user_id = auth.uid()) $$;
drop policy if exists p_sel on players;
create policy p_sel on players for select to authenticated using (hs_in_game(game_id));

-- ============ Missions solo : courtes (moins de 30 s) et expliquées en une ligne ============
-- terminal = retenir un code · chest = appuyer au bon moment · wires = relier les fils
-- scan = garder le doigt appuyé · hold = rester sur place quelques secondes
create or replace function mission_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; s int; seed text; t text; types text[]; rew text; rews text[];
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  if not hs_b(g, 'missions') then return json_build_object('none', true, 'off', true); end if;
  s := hs_slot(g);
  select * into m from hmissions where player_id = pl.id and phase = s;
  if m.player_id is null then
    if (select count(*) from hmissions where player_id = pl.id) >= hs_i(g, 'm_solo') then return json_build_object('none', true, 'phase', s); end if;
    seed := g.code || case when hs_b(g, 'm_random') then pl.id::text else '' end || s;
    types := array['terminal','chest','wires','scan','hold'];
    if not hs_b(g, 'm_repeat') then
      types := array(select u from unnest(types) u where u not in (select type from hmissions where player_id = pl.id));
      if coalesce(array_length(types, 1), 0) = 0 then types := array['terminal','chest','wires','scan','hold']; end if;
    end if;
    t := types[1 + floor(hs_u(seed || 't') * array_length(types, 1))::int];
    rews := case when g.mode = 'powers' then array['recharge','hint','shieldr','p100'] else array['p50','hint','shieldr','p100'] end;
    rew := case hs_s(g, 'reward') when 'points' then 'p100' when 'shield' then 'shieldr' when 'hint' then 'hint'
             else rews[1 + floor(hs_u(seed || 'r') * 4)::int] end;
    insert into hmissions(player_id, phase, type, rew, pts)
      values (pl.id, s, t, rew, hs_points(g, hs_phase(g), seed, t)) returning * into m;
  end if;
  return hs_mview(m);
end $$;

create or replace function mission_start(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; code text; wires int[]; d int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null or not hs_b(g, 'missions') then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_slot(g);
  if m.player_id is null or m.done_at is not null then return null; end if;
  if coalesce(m.retry_at > now(), false) then return json_build_object('fail', 'retry'); end if;
  if not hs_near(pl.id, m.pts->m.step, g.mission_dist) then return json_build_object('fail', 'far'); end if;
  d := case hs_s(g, 'diff') when 'easy' then 0 when 'hard' then 2 else 1 end;
  if m.type = 'terminal' then
    code := lpad((floor(random() * power(10, 3 + d)))::int::text, 3 + d, '0');
    update hmissions set started_at = now(), secret = code where player_id = pl.id and phase = m.phase;
    return json_build_object('type', m.type, 'code', code);
  elsif m.type = 'wires' then
    -- wires[k] = couleur de la k-ième prise à droite ; la réponse donne, pour chaque couleur de gauche, sa prise
    select array_agg(i order by random()) into wires from generate_series(0, 2 + d) i;
    select string_agg((array_position(wires, i) - 1)::text, '' order by i) into code from generate_series(0, 2 + d) i;
    update hmissions set started_at = now(), secret = code where player_id = pl.id and phase = m.phase;
    return json_build_object('type', m.type, 'wires', wires);
  end if;
  update hmissions set started_at = now(), secret = null where player_id = pl.id and phase = m.phase;
  return json_build_object('type', m.type);
end $$;

create or replace function mission_finish(p_game uuid, p_answer text) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; need int; d int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_slot(g) for update;
  if m.player_id is null or m.done_at is not null or m.started_at is null then return json_build_object('fail', 'restart'); end if;
  if not hs_near(pl.id, m.pts->m.step, g.mission_dist) then return json_build_object('fail', 'far'); end if;
  d := case hs_s(g, 'diff') when 'easy' then 1 when 'hard' then 3 else 2 end;
  need := case m.type when 'scan' then 2 + d when 'hold' then 5 + 5 * d when 'chest' then d else 0 end;
  if now() < m.started_at + need * interval '1 second' then return json_build_object('fail', 'tooquick'); end if;
  if m.secret is not null and p_answer is distinct from m.secret then
    update hmissions set started_at = null, retry_at = now() + hs_i(g, 'retry') * interval '1 second'
      where player_id = pl.id and phase = m.phase;
    return json_build_object('fail', 'wrong');
  end if;
  if m.step + 1 < json_array_length(m.pts) then
    update hmissions set step = m.step + 1, started_at = null where player_id = pl.id and phase = m.phase;
    return json_build_object('step', m.step + 1);
  end if;
  update hmissions set done_at = now() where player_id = pl.id and phase = m.phase;
  update players set missions = missions + 1,
    score = score + case m.rew when 'p50' then 50 when 'p100' then 100 else 25 end * hs_i(g, 'pts_mult') / 100,
    shield_until = case when m.rew = 'shieldr' then now() + interval '20 seconds' else shield_until end,
    skill_at = case when m.rew = 'recharge' then null else skill_at end,
    cam_ready_at = case when m.rew = 'recharge' then null else cam_ready_at end
    where id = pl.id;
  return json_build_object('done', true, 'rew', m.rew);
end $$;

-- ============ Missions d'équipe ============
-- Le serveur tient l'état : qui est arrivé, ce qui reste à faire. La progression n'est jamais perdue
-- (déconnexion, écran verrouillé) et le nombre de joueurs demandé baisse si des fugitifs sont éliminés.
alter table coop add column if not exists progress double precision not null default 0;  -- « zone à tenir » : secondes tenues
alter table coop add column if not exists ticked_at timestamptz;

-- Un fugitif éliminé, ou dont le téléphone ne donne plus signe de vie depuis 3 minutes, n'est plus attendu
create or replace function hs_coop_need(c coop) returns int language sql stable security definer set search_path = public as $$
  select greatest(1, least(c.need, (select count(*)::int from players p where p.game_id = c.game_id and p.role = 'hider' and p.alive
    and not exists (select 1 from positions po where po.player_id = p.id and po.updated_at < now() - interval '3 minutes')))) $$;

-- Les fugitifs en jeu actuellement sur un point de la mission
create or replace function hs_coop_on(c coop, i int) returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from players p join positions po on po.player_id = p.id join games g on g.id = p.game_id
   where p.game_id = c.game_id and p.role = 'hider' and p.alive and po.updated_at > now() - interval '20 seconds'
     and hs_m(po.lat, po.lng, (c.pts->i->>'lat')::float, (c.pts->i->>'lng')::float) <= g.mission_dist + least(coalesce(po.acc, 0), hs_i(g, 'gps_tol')) $$;

create or replace function hs_coop_reward(c coop, who uuid[]) returns void language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = c.game_id;
  update coop set done_at = now() where game_id = c.game_id and phase = c.phase;
  -- Récompense visible : des points et le pouvoir rechargé
  update players set score = score + 60 * hs_i(g, 'pts_mult') / 100, missions = missions + 1,
    bonus = bonus + hs_i(g, 'coop_disc') - 1, skill_at = null, cam_ready_at = null
    where game_id = c.game_id and role = 'hider' and alive and id = any(who);
  insert into events(game_id, team, msg) values (c.game_id, 'hider', 'coop');
end $$;

-- Fait avancer la mission avec les positions connues ; réussie dès que la condition est remplie
create or replace function hs_coop_step(p_game uuid, p_phase int) returns coop
language plpgsql security definer set search_path = public as $$
declare c coop; need int; present int; dt double precision := 0; who uuid[]; i int;
begin
  select * into c from coop where game_id = p_game and phase = p_phase for update;
  if c.game_id is null or c.done_at is not null or c.type = 'code' then return c; end if;
  need := hs_coop_need(c);
  for i in 0 .. json_array_length(c.pts) - 1 loop
    insert into coop_acts select c.game_id, c.phase, x, i from hs_coop_on(c, i) x on conflict do nothing;
  end loop;
  if c.type = 'together' then
    select array_agg(distinct a.player_id) into who from coop_acts a join players p on p.id = a.player_id and p.alive
      where a.game_id = p_game and a.phase = p_phase;
    if coalesce(array_length(who, 1), 0) >= need then perform hs_coop_reward(c, who); end if;
  elsif c.type = 'hold' then
    select count(*) into present from hs_coop_on(c, 0);
    if present >= need then
      -- le temps compte entre deux mesures rapprochées ; sinon il est seulement mis en pause
      if c.ticked_at > now() - interval '12 seconds' then dt := least(6, extract(epoch from now() - c.ticked_at)); end if;
      update coop set progress = progress + dt, ticked_at = now() where game_id = p_game and phase = p_phase returning * into c;
      if c.progress >= 20 then
        select array_agg(x) into who from hs_coop_on(c, 0) x;
        perform hs_coop_reward(c, who);
      end if;
    else
      update coop set ticked_at = null where game_id = p_game and phase = p_phase;
    end if;
  else  -- split : les deux points, par deux joueurs différents (un seul s'il ne reste qu'un fugitif)
    if exists (select 1 from coop_acts a join coop_acts b on b.game_id = a.game_id and b.phase = a.phase and b.step = 1
                 and (b.player_id <> a.player_id or need < 2)
               where a.game_id = p_game and a.phase = p_phase and a.step = 0) then
      select array_agg(distinct player_id) into who from coop_acts where game_id = p_game and phase = p_phase;
      perform hs_coop_reward(c, who);
    end if;
  end if;
  select * into c from coop where game_id = p_game and phase = p_phase;
  return c;
end $$;

-- Vue d'un joueur : noms, qui est sur place, ce qui reste. Jamais la position des autres
create or replace function hs_coop_view(c coop, p_player uuid) returns json
language sql security definer set search_path = public as $$
  with here as (select x from generate_series(0, json_array_length(c.pts) - 1) i, hs_coop_on(c, i) x),
       people as (select p.id, p.name, p.id = p_player as me,
                    p.id in (select x from here) as here,
                    exists (select 1 from coop_acts a where a.game_id = c.game_id and a.phase = c.phase and a.player_id = p.id) as did
                  from players p where p.game_id = c.game_id and p.role = 'hider' and p.alive)
  select json_build_object('phase', c.phase, 'type', c.type, 'pts', c.pts, 'done', c.done_at is not null,
    'need', hs_coop_need(c),
    'arrived', case c.type when 'together' then (select count(*) from people where did)
                         when 'split' then (select count(distinct step) from coop_acts where game_id = c.game_id and phase = c.phase)
                         else (select count(*) from people where here) end,
    'progress', least(1, c.progress / 20),
    'steps', (select coalesce(json_agg(distinct step), '[]'::json) from coop_acts where game_id = c.game_id and phase = c.phase),
    'digit', case when p_player = any(c.holders) then substr(c.code, array_position(c.holders, p_player), 1) end,
    'pos', array_position(c.holders, p_player), 'len', length(c.code),
    -- chiffres des porteurs éliminés : donnés à l'équipe pour que le code reste trouvable
    'lost', (select coalesce(json_agg(json_build_object('pos', k.i, 'digit', substr(c.code, k.i::int, 1)) order by k.i), '[]'::json)
               from unnest(c.holders) with ordinality k(id, i) where k.id not in (select id from people)),
    'people', (select coalesce(json_agg(json_build_object('name', name, 'me', me, 'here', here, 'did', did) order by name), '[]'::json) from people)) $$;

create or replace function coop_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; c coop; s int; n int; t text; types text[]; h uuid[]; seed text; code text; nb int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if g.id is null or pl.id is null or not hs_b(g, 'missions') then return null; end if;
  s := hs_slot(g);
  select * into c from coop where game_id = p_game and phase = s;
  if c.game_id is null then
    select count(*) into n from players where game_id = p_game and role = 'hider' and alive;
    if n < 2 or (select count(*) from coop where game_id = p_game) >= hs_i(g, 'm_coop') then return null; end if;
    nb := hs_i(g, 'coop_need');
    seed := g.code || 'coop' || s;
    types := case when nb > 3 then array['together','hold','code'] else array['together','split','hold','code'] end;
    if not hs_b(g, 'm_repeat') then
      types := array(select u from unnest(types) u where u not in (select type from coop where game_id = p_game));
      if coalesce(array_length(types, 1), 0) = 0 then types := array['together','hold','code']; end if;
    end if;
    t := types[1 + floor(hs_u(seed || 't') * array_length(types, 1))::int];
    if t = 'code' then
      select array_agg(id order by md5(seed || id::text)) into h from
        (select id from players where game_id = p_game and role = 'hider' and alive order by md5(seed || id::text) limit least(nb + 1, 5)) x;
      select string_agg(floor(random() * 10)::int::text, '') into code from generate_series(1, array_length(h, 1));
    end if;
    insert into coop(game_id, phase, type, pts, need, holders, code) values (p_game, s, t,
      hs_points(g, hs_phase(g), seed, t), case when t in ('together', 'hold') then least(nb, n) else 2 end, h, code)
      on conflict (game_id, phase) do nothing;
  end if;
  c := hs_coop_step(p_game, s);
  return hs_coop_view(c, pl.id);
end $$;

-- Seul le code collectif demande une saisie ; les autres missions avancent toutes seules
create or replace function coop_act(p_game uuid, p_step int, p_answer text default null) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; c coop;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if g.id is null or pl.id is null or not hs_b(g, 'missions') then return null; end if;
  select * into c from coop where game_id = p_game and phase = hs_slot(g) for update;
  if c.game_id is null or c.done_at is not null or p_step < 0 or p_step >= json_array_length(c.pts) then return null; end if;
  if not hs_near(pl.id, c.pts->p_step, g.mission_dist) then return json_build_object('fail', 'far'); end if;
  if c.type = 'code' then
    if p_answer is distinct from c.code then return json_build_object('fail', 'wrong'); end if;
    insert into coop_acts values (p_game, c.phase, pl.id, 0) on conflict do nothing;
    perform hs_coop_reward(c, c.holders || pl.id);
    select * into c from coop where game_id = p_game and phase = c.phase;
  else
    c := hs_coop_step(p_game, c.phase);
  end if;
  return hs_coop_view(c, pl.id);
end $$;

-- Quelqu'un arrive ou valide : les autres téléphones de l'équipe se mettent à jour tout de suite
create or replace function hs_coop_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into events(game_id, team, msg) values (new.game_id, 'hider', 'coop_sync');
  return new;
end $$;
drop trigger if exists hs_coop_sync_t on coop_acts;
create trigger hs_coop_sync_t after insert on coop_acts for each row execute function hs_coop_sync();

revoke execute on function hs_coop_need(coop), hs_coop_on(coop, int), hs_coop_reward(coop, uuid[]), hs_coop_step(uuid, int),
  hs_coop_view(coop, uuid) from public, anon, authenticated;
grant execute on function hs_spec(), mission_get(uuid), mission_start(uuid), mission_finish(uuid, text),
  coop_get(uuid), coop_act(uuid, int, text) to anon, authenticated;

-- ============ Saut GPS impossible : ne pas accuser un téléphone qui se réveille ============
-- Au réveil, le téléphone renvoie d'abord sa dernière position connue (datée de maintenant), puis la
-- nouvelle : la durée du trajet se compte depuis la MESURE de l'ancienne (âge), pas depuis son envoi.
create or replace function hs_jump() returns trigger language plpgsql security definer set search_path = public as $$
declare la double precision; lo double precision; since timestamptz;
begin
  if coalesce(new.acc, 999) > 50 or coalesce(new.age, 0) > 20 then return new; end if;
  if tg_op = 'UPDATE' then
    if coalesce(old.acc, 999) > 50 then return new; end if;
    la := old.lat; lo := old.lng; since := old.updated_at - coalesce(old.age, 0) * interval '1 second';
  else  -- position effacée puis renvoyée : on compare avec l'historique
    select l.lat, l.lng, l.at into la, lo, since from pos_log l where l.player_id = new.player_id order by l.at desc, l.id desc limit 1;
  end if;
  if la is not null and hs_m(la, lo, new.lat, new.lng) > 150 and hs_m(la, lo, new.lat, new.lng) / greatest(1, extract(epoch from now() - since)) > 12 then
    update players set jump_at = now() where id = new.player_id;
  end if;
  return new;
end $$;
revoke execute on function hs_jump() from public, anon, authenticated;
