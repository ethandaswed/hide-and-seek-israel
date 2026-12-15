-- HIDE & SEEK ISRAEL : à coller en entier dans Supabase > SQL Editor, puis « Run ».
-- Ferme d’abord le site sur tous les téléphones (évite une erreur « deadlock » ; sinon, relance).
-- Contient v12 (victoire côté serveur, missions), v13 (zone aléatoire), v14 (nouveau Lièvre) et v15 (plusieurs missions à la fois) : v9, v10 et v11 doivent déjà être en place.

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


