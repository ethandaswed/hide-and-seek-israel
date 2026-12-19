-- À exécuter APRÈS migration_v15.sql (peut être relancé sans risque).
-- Coller en entier dans Supabase > SQL Editor, puis « Run ». Fermer d'abord le site sur les téléphones.
--
-- Contenu :
--  1. Direction du regard      : positions.heading
--  2. Contamination            : un fugitif attrapé devient chasseur (réglage « contam »)
--  3. Voir ses alliés / spectateur : map_view() — chacun ne reçoit QUE ce que les règles permettent
--  4. Objectifs plus importants : temps au chrono, invisibilité, libération (fugitifs) ;
--                                 position révélée, zone réduite (chasseurs) ; annonces à tous
--  5. Temps pour se cacher     : les chasseurs ne voient aucune position pendant ce temps
--  6. Mode Imposteur           : rôles secrets, élimination, espion, détective
--  7. Réunions et votes        : réunion d'urgence, signalement, vote, pause de la partie
--  8. Talkie-walkie            : canaux vocaux d'équipe, clés secrètes (voice_channels)
--  9. Spectateurs              : on peut rejoindre une partie pour la regarder

-- ============================================================ 1. Colonnes et tables
alter table positions add column if not exists heading real;                 -- direction du regard (0 = nord)

alter table games add column if not exists imposter boolean not null default false;
alter table games add column if not exists extra_sec int not null default 0;      -- temps ajouté (ou retiré) au chrono par les objectifs
alter table games add column if not exists paused_at timestamptz;                 -- réunion en cours : la partie est en pause
alter table games add column if not exists reveal_pid uuid;                       -- fugitif révélé aux chasseurs
alter table games add column if not exists reveal_until timestamptz;

alter table players add column if not exists spec boolean not null default false;           -- spectateur pur
alter table players add column if not exists orig_role text;                                -- rôle au lancement (avant contamination)
alter table players add column if not exists contaminated boolean not null default false;
alter table players add column if not exists meeting_used boolean not null default false;   -- réunion d'urgence déjà utilisée

alter table events add column if not exists who text;     -- qui a réussi l'objectif
alter table events add column if not exists info text;    -- ce que cela a déclenché

-- Rôles secrets du mode Imposteur : jamais lisibles par les autres (la table players l'est)
create table if not exists roles(
  player_id uuid primary key references players on delete cascade,
  game_id uuid not null references games on delete cascade,
  irole text not null check (irole in ('civil', 'imposteur', 'espion', 'detective')),
  spy_used boolean not null default false,
  kill_at timestamptz,            -- prochain élimination possible
  det_at timestamptz,             -- dernière enquête du détective
  det_until timestamptz,          -- fin de la vision du détective
  det_target uuid);
alter table roles enable row level security;
drop policy if exists r_sel on roles;
create policy r_sel on roles for select to authenticated using (
  exists (select 1 from players p where p.id = roles.player_id and p.user_id = auth.uid())
  or (exists (select 1 from games g where g.id = roles.game_id and g.status = 'ended') and hs_in_game(roles.game_id)));
grant select on roles to authenticated;

-- Les corps : où, quand, et la dernière personne proche (pour le détective)
create table if not exists deaths(
  victim uuid primary key references players on delete cascade,
  game_id uuid not null references games on delete cascade,
  lat double precision, lng double precision,
  suspect uuid, at timestamptz not null default now(), reported boolean not null default false);
alter table deaths enable row level security;

create table if not exists meetings(
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games on delete cascade,
  kind text not null check (kind in ('emergency', 'report')),
  caller uuid not null references players on delete cascade,
  victim uuid references players on delete set null,
  phase text not null default 'open' check (phase in ('open', 'done')),
  created_at timestamptz not null default now(),
  talk_until timestamptz not null, vote_until timestamptz not null,
  result jsonb, done_at timestamptz);
alter table meetings enable row level security;
drop policy if exists m_sel on meetings;
create policy m_sel on meetings for select to authenticated using (hs_in_game(game_id));
grant select on meetings to authenticated;
do $$ begin alter publication supabase_realtime add table meetings; exception when duplicate_object then null; end $$;

create table if not exists votes(
  meeting_id uuid references meetings on delete cascade,
  voter uuid references players on delete cascade,
  target uuid references players on delete cascade,        -- null = « passer »
  primary key (meeting_id, voter));
alter table votes enable row level security;

-- Clés secrètes des canaux vocaux : seul voice_channels() les donne, selon les règles
create table if not exists voice_keys(
  game_id uuid references games on delete cascade,
  chan text, key text not null, primary key (game_id, chan));
alter table voice_keys enable row level security;

-- Objectif des chasseurs (un par étape)
create table if not exists hobj(
  game_id uuid references games on delete cascade, phase int,
  lat double precision, lng double precision, rew text not null,
  progress double precision not null default 0, ticked_at timestamptz, done_at timestamptz,
  primary key (game_id, phase));
alter table hobj enable row level security;

-- ============================================================ 2. Réglages
do $$ begin
  if to_regprocedure('hs_spec_v15()') is null then alter function hs_spec() rename to hs_spec_v15; end if;
end $$;
create or replace function hs_spec() returns jsonb language sql immutable as $$
  select jsonb_set(hs_spec_v15(), '{mode,o}', '["classic","powers","extract","imposter"]'::jsonb)
    || jsonb_build_object('reward', '{"d":"mixed","o":["mixed","points","shield","hint","time","invis","free"]}'::jsonb)
    || '{
 "contam":{"d":false},
 "obj_time":{"d":30,"min":-60,"max":120},
 "obj_invis":{"d":15,"min":5,"max":60},
 "h_obj":{"d":true},
 "h_hold":{"d":20,"min":5,"max":120},
 "h_reward":{"d":"mixed","o":["mixed","reveal","shrink"]},
 "h_reveal":{"d":10,"min":5,"max":30},
 "h_shrink":{"d":90,"min":30,"max":300},
 "imp_n":{"d":0,"min":0,"max":3},
 "imp_cd":{"d":45,"min":45,"max":300},
 "imp_range":{"d":15,"min":5,"max":50},
 "imp_spy":{"d":true},
 "imp_det":{"d":false},
 "imp_det_cd":{"d":120,"min":30,"max":600},
 "imp_radio":{"d":true},
 "imp_tasks":{"d":3,"min":1,"max":10},
 "imp_talk":{"d":60,"min":10,"max":300},
 "imp_vote":{"d":45,"min":10,"max":180},
 "imp_reveal":{"d":true},
 "imp_report":{"d":30,"min":10,"max":100}
}'::jsonb $$;

-- Contamination : seulement en Classique et Pouvoirs (jamais en Imposteur ni en Extraction)
create or replace function hs_contam(g games) returns boolean language sql stable as $$
  select hs_b(g, 'contam') and not g.imposter and not g.extract $$;

-- ============================================================ 3. Contrôle avant lancement
create or replace function hs_check(g games) returns json language plpgsql security definer set search_path = public as $$
declare res jsonb := '[]'; n int; h int; wh int; wx int; need int; ex int; ob int; bad int; fakes int;
begin
  select count(*) into n from players where game_id = g.id and not spec;
  if n < 2 then res := res || '{"k":"need2"}'; end if;
  if n > g.hunters + g.hiders then res := res || jsonb_build_object('k', 'v_toomany', 'n', g.hunters + g.hiders); end if;
  if g.mode = 'powers' then
    if g.hunters + g.hiders > 10 then res := res || '{"k":"max10"}'; end if;
    if n > array_length(hs_allowed(g), 1) then res := res || jsonb_build_object('k', 'v_heroes', 'n', array_length(hs_allowed(g), 1)); end if;
  end if;
  if g.imposter then
    if n < 4 then res := res || '{"k":"v_imp4"}'; end if;
    if not hs_b(g, 'missions') then res := res || '{"k":"v_impmis"}'; end if;
    if hs_i(g, 'imp_tasks') > hs_i(g, 'm_solo') then res := res || jsonb_build_object('k', 'v_imptasks', 'n', hs_i(g, 'm_solo')); end if;
  elsif hs_s(g, 'role_mode') = 'host' and n >= 2 then
    h := least(g.hunters, n - 1);
    select count(*) filter (where want = 'hunter'), count(*) filter (where want = 'hider') into wh, wx from players where game_id = g.id and not spec;
    if wh > h or wx > n - h then res := res || jsonb_build_object('k', 'v_roles', 'n', h); end if;
  end if;
  if g.head_start_sec >= g.duration_min * 60 then res := res || '{"k":"v_head"}'; end if;
  select count(*) into bad from objectives where game_id = g.id and (
    (kind = 'obj' and hs_m(lat, lng, g.lat, g.lng) > g.radius) or (kind = 'exit' and g.extract and hs_m(lat, lng, g.lat, g.lng) > g.radius * 0.7)
    or (kind <> 'ban' and hs_banned(g.id, lat, lng)));
  if bad > 0 then res := res || jsonb_build_object('k', 'v_outside', 'n', bad); end if;
  select count(*) filter (where kind = 'obj' and hs_m(lat, lng, g.lat, g.lng) <= g.radius and not hs_banned(g.id, lat, lng)),
         count(*) filter (where kind = 'exit' and hs_m(lat, lng, g.lat, g.lng) <= g.radius * 0.7 and not hs_banned(g.id, lat, lng))
    into ob, ex from objectives where game_id = g.id;
  need := case when hs_b(g, 'missions') and (g.extract or hs_b(g, 'only_safe')) then 3 else 0 end;
  if ob < need then res := res || jsonb_build_object('k', 'v_objs', 'n', need - ob); end if;
  if g.extract then
    fakes := hs_i(g, 'x_fakes');
    if not hs_b(g, 'missions') and hs_i(g, 'clue_max') > 0 then res := res || '{"k":"v_xmis"}'; end if;
    if not (hs_i(g, 'x_points_at') < hs_i(g, 'x_reveal_at') and hs_i(g, 'x_reveal_at') < g.duration_min
            and (fakes = 1 or (hs_i(g, 'x_points_at') < hs_i(g, 'x_drop_at') and hs_i(g, 'x_drop_at') < hs_i(g, 'x_reveal_at'))))
      then res := res || '{"k":"v_xorder"}'; end if;
    if hs_i(g, 'x_points_at') * 60 <= g.head_start_sec then res := res || '{"k":"v_xhead"}'; end if;
    if ex < fakes + 1 then res := res || jsonb_build_object('k', 'v_exits', 'n', fakes + 1 - ex); end if;
    if hs_i(g, 'x_min') > greatest(1, n - least(g.hunters, greatest(n - 1, 1))) then res := res || '{"k":"v_xmin"}'; end if;
  end if;
  return res::json;
end $$;

-- ============================================================ 4. Réglages de la partie
create or replace function config_save(p_game uuid, p_cfg jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare g games; c jsonb; m text; ext boolean; imp boolean; nr int; l2 int;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid() for update;
  if g.id is null then raise exception 'Interdit'; end if;
  c := hs_clean(p_cfg);
  m := c->>'mode';
  ext := case when m is null then g.extract else m = 'extract' end;
  imp := case when m is null then g.imposter else m = 'imposter' end;
  -- Changer de mode remet la durée habituelle du mode, sauf si elle est donnée
  if ext <> g.extract and not c ? 'duration_min' then c := c || jsonb_build_object('duration_min', case when ext then 30 else 20 end); end if;
  if imp <> g.imposter then
    if imp then  -- on entre en mode Imposteur : réglages adaptés (zone fixe, pas de missions d'équipe, 30 s avant la première élimination)
      if not c ? 'duration_min' then c := c || '{"duration_min":30}'; end if;
      if not c ? 'head_start_sec' then c := c || '{"head_start_sec":30}'; end if;
      if not c ? 'f_shrink' then c := c || '{"f_shrink":false}'; end if;
      if not c ? 'hiders' then c := c || jsonb_build_object('hiders', greatest(g.hunters + g.hiders, 4)); end if;
    else
      if not c ? 'duration_min' then c := c || '{"duration_min":20}'; end if;
      if not c ? 'head_start_sec' then c := c || '{"head_start_sec":90}'; end if;
      if not c ? 'f_shrink' then c := c || '{"f_shrink":true}'; end if;
    end if;
  end if;
  if imp then c := c || '{"contam":false,"m_coop":0}'; end if;           -- jamais de contamination ni de mission d'équipe
  nr := coalesce((c->>'det_r')::int, g.det_r);
  l2 := least(coalesce((c->>'det_l2')::int, g.det_l2), nr - 5);
  update games set
    name = coalesce(c->>'name', name),
    mode = case when m is null then mode when m in ('classic', 'imposter') then 'classic' else 'powers' end,
    extract = ext, imposter = imp,
    hunters = case when imp then 0 else greatest(1, coalesce((c->>'hunters')::int, hunters)) end,
    hiders = coalesce((c->>'hiders')::int, hiders),
    duration_min = coalesce((c->>'duration_min')::int, duration_min),
    head_start_sec = coalesce((c->>'head_start_sec')::int, head_start_sec),
    shrink_sec = coalesce((c->>'shrink_sec')::int, shrink_sec),
    radius = coalesce((c->>'radius')::int, radius),
    detect = coalesce((c->>'detect')::boolean, detect),
    det_r = nr, det_l2 = l2, det_l3 = least(coalesce((c->>'det_l3')::int, det_l3), l2 - 5),
    x_base = coalesce((c->>'x_base')::int, x_base),
    mission_dist = coalesce((c->>'mission_dist')::int, mission_dist),
    cam_points = coalesce((c->>'cam_points')::int, cam_points), cam_range = coalesce((c->>'cam_range')::int, cam_range),
    cam_duration = coalesce((c->>'cam_duration')::int, cam_duration), cam_cooldown = coalesce((c->>'cam_cooldown')::int, cam_cooldown),
    cfg = hs_dflt() || cfg || (c - hs_cols() - 'name' - 'mode')
  where id = p_game returning * into g;
  if c ? 'radius' then update players set ready = false where game_id = p_game and user_id <> auth.uid() and not spec; end if;
  update players set hero = null where game_id = p_game and hero is not null
    and (hs_s(g, 'hero_mode') = 'random' or g.mode <> 'powers' or not hero = any(hs_allowed(g)));
  if hs_s(g, 'role_mode') = 'auto' or g.imposter then update players set want = null where game_id = p_game and want is not null; end if;
  return hs_check(g);
end $$;

-- ============================================================ 5. Rejoindre (aussi comme spectateur)
drop function if exists join_game(text, text);
create or replace function join_game(p_code text, p_name text, p_spec boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare g games; cap int; late boolean;
begin
  select * into g from games where code = upper(p_code) for update;
  if not found then raise exception 'Code invalide'; end if;
  if g.status = 'ended' and not exists (select 1 from players where game_id = g.id and user_id = auth.uid()) then
    raise exception 'Partie déjà commencée'; end if;
  cap := g.hunters + g.hiders;
  if g.mode = 'powers' then cap := least(cap, 10, array_length(hs_allowed(g), 1)); end if;
  if not exists (select 1 from players where game_id = g.id and user_id = auth.uid()) then
    late := g.status <> 'lobby';
    if late and not p_spec then raise exception 'Partie déjà commencée'; end if;
    if not p_spec and (select count(*) from players where game_id = g.id and not spec) >= cap then raise exception 'Partie pleine'; end if;
    insert into players(game_id, name, spec, ready, role, alive, out_reason)
      values (g.id, left(p_name, 20), coalesce(p_spec, false), coalesce(p_spec, false),
              case when late then 'spectator' end, not late, case when late then 'spec' end);
  else
    update players set name = left(p_name, 20) where game_id = g.id and user_id = auth.uid();
  end if;
  return g.id;
end $$;

create or replace function public_games() returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select g.code, g.name, g.city, g.extract, g.imposter, g.mode, g.hunters + g.hiders as max,
           (select count(*) from players p where p.game_id = g.id and not p.spec) as n
      from games g where g.status = 'lobby' and hs_b(g, 'public') and g.created_at > now() - interval '3 hours'
      order by g.created_at desc limit 20) x $$;

-- Revanche : le mode Imposteur suit aussi
create or replace function hs_copy_prep() returns trigger language plpgsql security definer set search_path = public as $$
declare n uuid;
begin
  select id into n from games where code = new.next_code;
  update games set cam_points = new.cam_points, cam_range = new.cam_range, cam_duration = new.cam_duration,
    cam_cooldown = new.cam_cooldown, mission_dist = new.mission_dist, extract = new.extract, imposter = new.imposter, detect = new.detect,
    det_r = new.det_r, det_l2 = new.det_l2, det_l3 = new.det_l3, x_base = new.x_base, cfg = new.cfg where id = n;
  insert into gear(game_id, kind, lat, lng, team, public, r, duration, cooldown, fly)
    select n, kind, lat, lng, team, public, r, duration, cooldown, fly from gear where game_id = new.id;
  insert into objectives(game_id, lat, lng, kind, r) select n, lat, lng, kind, r from objectives where game_id = new.id;
  return new;
end $$;

-- ============================================================ 6. Lancement
-- Rôles secrets : 1 imposteur pour 4 à 6 joueurs, 2 à partir de 7, 3 à partir de 11 (réglable), 1 espion, 1 détective (options)
create or replace function hs_imp_assign(g games) returns void language plpgsql security definer set search_path = public as $$
declare n int; ni int; ids uuid[];
begin
  select count(*), array_agg(id order by random()) into n, ids from players where game_id = g.id and not spec;
  ni := case when hs_i(g, 'imp_n') > 0 then hs_i(g, 'imp_n') when n >= 11 then 3 when n >= 7 then 2 else 1 end;
  ni := least(ni, greatest(1, (n - 1) / 2));              -- toujours moins d'imposteurs que de civils au départ
  delete from roles where game_id = g.id;
  insert into roles(player_id, game_id, irole)
    select ids[i], g.id, case
      when i <= ni then 'imposteur'
      when i = ni + 1 and hs_b(g, 'imp_spy') and n >= 5 then 'espion'
      when i = ni + 2 and hs_b(g, 'imp_det') and n >= 6 then 'detective'
      else 'civil' end
    from generate_series(1, n) i;
end $$;

create or replace function start_game(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; n int; err json;
begin
  select * into g from games where id = p_game for update;
  if g.host <> auth.uid() or g.status <> 'lobby' then raise exception 'Interdit'; end if;
  err := hs_check(g);
  if json_array_length(err) > 0 then
    if err->0->>'k' = 'need2' then raise exception 'Min. 2 joueurs'; end if;
    raise exception 'CFG:%', err->0->>'k';
  end if;
  select count(*) into n from players where game_id = p_game and not spec;
  if g.imposter then
    update players set role = 'hider' where game_id = p_game and not spec;     -- les imposteurs se cachent parmi les « fugitifs »
  else
    update players set role = case when x.rn <= least(g.hunters, n - 1) then 'hunter' else 'hider' end
      from (select id, row_number() over (order by
              case when hs_s(g, 'role_mode') = 'auto' then 1 else case want when 'hunter' then 0 when 'hider' then 2 else 1 end end,
              random()) rn
              from players where game_id = p_game and not spec) x
      where players.id = x.id;
  end if;
  update players set role = 'spectator', alive = false, out_reason = 'spec', ready = true where game_id = p_game and spec;
  update players set orig_role = role, contaminated = false, meeting_used = false where game_id = p_game;
  insert into secrets select id, lpad((floor(random() * 100000))::int::text, 5, '0')
    from players where game_id = p_game and role = 'hider'
    on conflict (player_id) do update set code = excluded.code;
  if g.mode = 'powers' then
    if hs_s(g, 'hero_mode') = 'random' then update players set hero = null where game_id = p_game; end if;
    with free as (select h, row_number() over (order by random()) rn from unnest(hs_allowed(g)) h
                   where h not in (select hero from players where game_id = p_game and hero is not null)),
         need as (select id, row_number() over (order by random()) rn from players where game_id = p_game and hero is null and not spec)
    update players set hero = free.h from free join need using (rn) where players.id = need.id;
  end if;
  update players set skill_at = null, ult_used = false, ult_count = 0, cam_ready_at = null, bonus = 0, jump_at = null
    where game_id = p_game;
  if g.imposter then perform hs_imp_assign(g); end if;
  delete from voice_keys where game_id = p_game;
  insert into voice_keys(game_id, chan, key)
    select p_game, c, replace(gen_random_uuid()::text, '-', '') from unnest(array['hunter', 'hider', 'all', 'imp', 'spec']) c;
  delete from hobj where game_id = p_game;
  update games set status = 'running', started_at = now(), paused_at = null, extra_sec = 0, reveal_pid = null, reveal_until = null
    where id = p_game;
end $$;

-- ============================================================ 7. Fin de partie, contamination
create or replace function check_end(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; deadline timestamptz; over boolean; n int; a int; h int; gone int; w text; imp int; civ int; todo int;
begin
  select * into g from games where id = p_game;
  if g.id is null or g.status <> 'running' then return; end if;
  deadline := g.started_at + g.duration_min * interval '1 minute' + g.extra_sec * interval '1 second';
  over := now() >= deadline;

  if g.imposter then
    if g.paused_at is not null then return; end if;          -- réunion en cours : on attend la fin du vote
    select count(*) filter (where p.alive and r.irole = 'imposteur'),
           count(*) filter (where p.alive and r.irole <> 'imposteur'),
           count(*) filter (where p.alive and r.irole <> 'imposteur' and p.missions < hs_i(g, 'imp_tasks'))
      into imp, civ, todo from players p join roles r on r.player_id = p.id where p.game_id = p_game;
    -- Civils : tous les imposteurs éliminés, ou tous les objectifs finis. Imposteurs : aussi nombreux que les civils, ou chrono écoulé.
    w := case when imp = 0 then 'civil' when imp >= civ then 'imposteur' when todo = 0 then 'civil' when over then 'imposteur' end;
    if w is not null then
      update games set status = 'ended', ended_at = least(now(), deadline), winner = w where id = p_game and status = 'running';
    end if;
    return;
  end if;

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

  update games set status = 'ended', ended_at = least(now(), deadline), winner = w
    where id = p_game and status = 'running';
end $$;

create or replace function eliminate(p_game uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare g games; h players; me players;
begin
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive;
  if me.id is null then return 'invalid'; end if;
  perform check_end(p_game);
  select * into g from games where id = p_game;
  if g.status = 'ended' then return 'xover'; end if;
  if g.status is distinct from 'running' or g.imposter then return 'invalid'; end if;
  if now() < g.started_at + g.head_start_sec * interval '1 second' then return 'early'; end if;
  select p.* into h from players p join secrets s on s.player_id = p.id
    where p.game_id = p_game and p.alive and p.role = 'hider' and s.code = p_code limit 1;
  if h.id is null then return 'invalid'; end if;
  if h.shield_until > now() and not coalesce(me.pierce_until > now(), false) then return 'shield'; end if;
  if hs_contam(g) then
    -- Contamination : le fugitif attrapé rejoint les chasseurs (et leur canal vocal)
    update players set role = 'hunter', contaminated = true, found_at = now(), out_reason = null, out_until = null,
      shield_until = null, skill_at = null, ult_used = false, ult_count = 0, cam_ready_at = null where id = h.id;
    update positions set role = 'hunter' where player_id = h.id;
    insert into events(game_id, team, msg, who, info) values (p_game, 'all', 'contam', h.name, me.name);
  else
    update players set alive = false, found_at = now(), out_reason = 'found', out_until = null where id = h.id;
  end if;
  update players set score = score + hs_i(g, 'pts_found'), kills = kills + 1 where id = me.id;
  perform check_end(p_game);
  return 'ok';
end $$;

-- Sortie de zone : jamais de sanction pendant une réunion
create or replace function hs_zone_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare g games; p players; dd double precision; pen text;
begin
  select * into g from games where id = new.game_id and status = 'running';
  if g.id is null or g.paused_at is not null or now() < g.started_at + g.head_start_sec * interval '1 second' then return new; end if;
  if new.acc is null or new.acc > 100 or coalesce(new.age, 0) > 20 then return new; end if;
  pen := hs_s(g, 'zone_penalty');
  select * into p from players where id = new.player_id and alive for update;
  if p.id is null then return new; end if;
  dd := hs_zone_dist(g, new.lat, new.lng);
  if pen = 'none' or dd <= 10 + least(new.acc, hs_i(g, 'gps_tol') * 2) then
    if p.out_until is not null then update players set out_until = null where id = p.id; end if;
  elsif p.out_until is null then
    update players set out_until = now() + greatest(30, least(240, dd)) * interval '1 second' where id = p.id;
  elsif now() >= p.out_until then
    if pen = 'points' then
      update players set score = greatest(0, score - 50), out_until = null where id = p.id;
    else
      update players set alive = false, found_at = now(), out_reason = 'zone', out_until = null where id = p.id;
      perform check_end(g.id);
    end if;
  end if;
  return new;
end $$;

-- ============================================================ 8. Objectifs des fugitifs : nouvelles récompenses
-- L'objectif est bloqué pour un imposteur (il n'en voit aucun) et pendant une réunion
create or replace function hs_blocked(p_game uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from games where id = p_game and paused_at is not null)
      or exists (select 1 from roles r join players p on p.id = r.player_id
                  where p.game_id = p_game and p.user_id = auth.uid() and r.irole = 'imposteur') $$;

create or replace function mission_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; s int; k int; i int; seed text; t text; base text[] := array['terminal','chest','wires','scan','hold'];
  pool text[]; cand text[]; chosen text[] := '{}'; rew text; rews text[]; p json; tries int; done_n int; list json;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  if hs_blocked(p_game) then return null; end if;
  if not hs_b(g, 'missions') then return json_build_object('none', true, 'off', true); end if;
  s := hs_slot(g);
  if not exists (select 1 from hmissions where player_id = pl.id and phase = s) then
    select count(*) into done_n from hmissions where player_id = pl.id and done_at is not null;
    if done_n >= hs_i(g, 'm_solo') then return json_build_object('none', true, 'phase', s); end if;
    k := greatest(1, least(hs_i(g, 'm_choices'), 4, hs_i(g, 'm_solo') - done_n));
    seed := g.code || case when hs_b(g, 'm_random') then pl.id::text else '' end || s;
    pool := base;
    if not hs_b(g, 'm_repeat') then
      pool := array(select u from unnest(base) u where u not in (select type from hmissions where player_id = pl.id));
      if coalesce(array_length(pool, 1), 0) < k then pool := base; end if;
    end if;
    -- Récompenses : points, bouclier, indice, pouvoir rechargé, + temps au chrono, invisibilité, libération d'un coéquipier
    rews := case when g.mode = 'powers' then array['recharge','hint','shieldr','p100'] else array['p50','hint','shieldr','p100'] end;
    if not g.imposter then
      if hs_i(g, 'obj_time') <> 0 and not g.extract then rews := array_append(rews, 'time'); end if;
      rews := rews || array['invis', 'free'];
    end if;
    for i in 0 .. k - 1 loop
      cand := array(select u from unnest(pool) u where u <> all(chosen));
      if coalesce(array_length(cand, 1), 0) = 0 then cand := array(select u from unnest(base) u where u <> all(chosen)); end if;
      if coalesce(array_length(cand, 1), 0) = 0 then cand := base; end if;
      t := cand[1 + floor(hs_u(seed || 't' || i) * array_length(cand, 1))::int];
      chosen := chosen || t;
      rew := case when g.imposter then 'p50' else case hs_s(g, 'reward') when 'points' then 'p100' when 'shield' then 'shieldr' when 'hint' then 'hint'
               when 'time' then case when hs_i(g, 'obj_time') <> 0 and not g.extract then 'time' else 'p100' end
               when 'invis' then 'invis' when 'free' then 'free'
               else rews[1 + floor(hs_u(seed || 'r' || i) * array_length(rews, 1))::int] end end;
      tries := 0;
      loop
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

do $$ begin
  if to_regprocedure('mission_start_v15(uuid,int)') is null then alter function mission_start(uuid, int) rename to mission_start_v15; end if;
  if to_regprocedure('mission_finish_v15(uuid,text,int)') is null then alter function mission_finish(uuid, text, int) rename to mission_finish_v15; end if;
  if to_regprocedure('mission_skip_v15(uuid,int)') is null then alter function mission_skip(uuid, int) rename to mission_skip_v15; end if;
end $$;

create or replace function mission_start(p_game uuid, p_idx int default 0) returns json
language plpgsql security definer set search_path = public as $$
begin
  if hs_blocked(p_game) then return null; end if;
  return mission_start_v15(p_game, p_idx);
end $$;
create or replace function mission_skip(p_game uuid, p_idx int default 0) returns json
language plpgsql security definer set search_path = public as $$
begin
  if hs_blocked(p_game) then return null; end if;
  return mission_skip_v15(p_game, p_idx);
end $$;

-- Objectif réussi : la récompense agit sur la partie, et TOUT LE MONDE est prévenu (événement « all »)
create or replace function mission_finish(p_game uuid, p_answer text, p_idx int default 0) returns json
language plpgsql security definer set search_path = public as $$
declare res json; g games; pl players; rew text; t players; v int; txt text;
begin
  if hs_blocked(p_game) then return null; end if;
  res := mission_finish_v15(p_game, p_answer, p_idx);
  if res is null or coalesce(res->>'done', '') <> 'true' then return res; end if;
  select * into g from games where id = p_game;
  select * into pl from players where game_id = p_game and user_id = auth.uid();
  rew := res->>'rew';
  if g.imposter then return res; end if;                   -- Imposteur : pas d'annonce, seule la barre d'objectifs avance
  if rew = 'time' then
    v := hs_i(g, 'obj_time');
    update games set extra_sec = greatest(-(g.duration_min * 60) + 60, extra_sec + v) where id = p_game;
    txt := v::text;
  elsif rew = 'invis' then
    update players set cloak_until = greatest(coalesce(cloak_until, now()), now()) + hs_i(g, 'obj_invis') * interval '1 second' where id = pl.id;
    txt := hs_i(g, 'obj_invis')::text;
  elsif rew = 'free' then
    select * into t from players where game_id = p_game and role = 'hider' and not alive and not spec and out_reason in ('found', 'zone')
      and found_at > now() - interval '5 minutes' order by found_at desc limit 1 for update;
    if t.id is null then           -- personne à libérer : invisibilité à la place
      rew := 'invis';
      update players set cloak_until = greatest(coalesce(cloak_until, now()), now()) + hs_i(g, 'obj_invis') * interval '1 second' where id = pl.id;
      txt := hs_i(g, 'obj_invis')::text;
    else
      update players set alive = true, found_at = null, out_reason = null, out_until = null, shield_until = now() + interval '20 seconds' where id = t.id;
      update secrets set code = lpad((floor(random() * 100000))::int::text, 5, '0') where player_id = t.id;
      insert into events(game_id, team, msg) values (p_game, 'hider', 'revive');
      txt := t.name;
    end if;
  end if;
  insert into events(game_id, team, msg, who, info) values (p_game, 'all', 'obj_' || rew, pl.name, txt);
  return res;
end $$;

-- Mission d'équipe : annonce à tout le monde, en plus de l'alerte des fugitifs
create or replace function hs_coop_reward(c coop, who uuid[]) returns void language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = c.game_id;
  update coop set done_at = now() where game_id = c.game_id and phase = c.phase;
  update players set score = score + 60 * hs_i(g, 'pts_mult') / 100, missions = missions + 1,
    bonus = bonus + hs_i(g, 'coop_disc') - 1, skill_at = null, cam_ready_at = null
    where game_id = c.game_id and role = 'hider' and alive and id = any(who);
  insert into events(game_id, team, msg) values (c.game_id, 'hider', 'coop');
  insert into events(game_id, team, msg, who, info) values (c.game_id, 'all', 'obj_coop', null, array_length(who, 1)::text);
end $$;

-- ============================================================ 9. Objectif des chasseurs
-- Un poste de contrôle par étape : le tenir quelques secondes révèle un fugitif ou réduit la zone
create or replace function hobj_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; o hobj; ph int; p json; present int; dt double precision; need int; t uuid; rw text; wn text;
begin
  select * into g from games where id = p_game and status = 'running' and not imposter;
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive;
  if g.id is null or me.id is null or not hs_b(g, 'h_obj') or g.paused_at is not null then return null; end if;
  if now() < g.started_at + g.head_start_sec * interval '1 second' then return null; end if;
  ph := hs_slot(g);
  if not exists (select 1 from hobj where game_id = p_game and phase = ph) then
    p := hs_pick(g, hs_phase(g), g.code || 'H' || ph);
    rw := case hs_s(g, 'h_reward') when 'reveal' then 'reveal' when 'shrink' then 'shrink'
             else case when hs_u(g.code || 'hr' || ph) < 0.5 then 'reveal' else 'shrink' end end;
    insert into hobj(game_id, phase, lat, lng, rew) values (p_game, ph, (p->>'lat')::float, (p->>'lng')::float, rw)
      on conflict do nothing;
  end if;
  select * into o from hobj where game_id = p_game and phase = ph for update;
  need := hs_i(g, 'h_hold');
  if o.done_at is null then
    select count(*) into present from players p2 join positions po on po.player_id = p2.id
      where p2.game_id = p_game and p2.role = 'hunter' and p2.alive and po.updated_at > now() - interval '20 seconds'
        and hs_m(po.lat, po.lng, o.lat, o.lng) <= g.mission_dist + least(coalesce(po.acc, 0), hs_i(g, 'gps_tol'));
    dt := least(5, greatest(0, extract(epoch from now() - coalesce(o.ticked_at, now()))));
    update hobj set progress = progress + case when present > 0 then dt else 0 end, ticked_at = now()
      where game_id = p_game and phase = ph returning * into o;
    if o.progress >= need then
      rw := o.rew;
      if rw = 'reveal' then
        select p2.id, p2.name into t, wn from players p2 join positions po on po.player_id = p2.id
          where p2.game_id = p_game and p2.role = 'hider' and p2.alive and po.updated_at > now() - interval '90 seconds'
          order by random() limit 1;
        if t is null then rw := 'shrink'; end if;
      end if;
      if rw = 'reveal' then
        update games set reveal_pid = t, reveal_until = now() + hs_i(g, 'h_reveal') * interval '1 second' where id = p_game;
      else
        update games set confine_until = greatest(coalesce(confine_until, now()), now()) + hs_i(g, 'h_shrink') * interval '1 second' where id = p_game;
      end if;
      update hobj set done_at = now(), rew = rw where game_id = p_game and phase = ph returning * into o;
      insert into events(game_id, team, msg, who, info) values (p_game, 'all', 'hobj_' || rw, me.name,
        case when rw = 'reveal' then hs_i(g, 'h_reveal')::text else hs_i(g, 'h_shrink')::text end);
    end if;
  end if;
  return json_build_object('phase', ph, 'lat', o.lat, 'lng', o.lng, 'rew', o.rew, 'need', need,
    'progress', round(least(o.progress, need)::numeric, 1), 'done', o.done_at is not null);
end $$;

-- Le fugitif révélé aux chasseurs pendant quelques secondes
create or replace function revealed(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; r record;
begin
  select * into g from games where id = p_game and status = 'running';
  if g.id is null or g.reveal_until is null or g.reveal_until <= now() then return null; end if;
  if not exists (select 1 from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive) then return null; end if;
  select p.name, po.lat, po.lng into r from players p join positions po on po.player_id = p.id where p.id = g.reveal_pid and p.alive;
  if r.lat is null then return null; end if;
  return json_build_object('name', r.name, 'lat', r.lat, 'lng', r.lng, 'left', ceil(extract(epoch from g.reveal_until - now())));
end $$;

-- ============================================================ 10. Qui voit qui
-- Un joueur en jeu voit SES coéquipiers (jamais les adversaires). Les chasseurs ne voient aucune position pendant le temps pour se cacher.
-- Un joueur éliminé ou spectateur voit les deux équipes. Mode Imposteur : les civils ne voient personne, les imposteurs se voient entre eux.
create or replace function map_view(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; r roles; res json; spectating boolean;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into me from players where game_id = p_game and user_id = auth.uid();
  if g.id is null or me.id is null then return null; end if;
  spectating := not me.alive or me.spec or me.role = 'spectator';
  if not spectating then
    if g.imposter then
      select * into r from roles where player_id = me.id;
      if r.irole is distinct from 'imposteur' or not hs_b(g, 'imp_radio') then return json_build_object('k', 'none'); end if;
      select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name, 'team', 'imposteur', 'lat', po.lat, 'lng', po.lng,
               'hd', po.heading, 'age', round(extract(epoch from now() - po.updated_at)))), '[]') into res
        from players p join roles r2 on r2.player_id = p.id join positions po on po.player_id = p.id
        where p.game_id = p_game and p.alive and p.id <> me.id and r2.irole = 'imposteur' and po.updated_at > now() - interval '90 seconds';
      return json_build_object('k', 'team', 'pts', res);
    end if;
    if me.role = 'hunter' and now() < g.started_at + g.head_start_sec * interval '1 second' then
      return json_build_object('k', 'none');                -- temps pour se cacher : aucune position
    end if;
    select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name, 'team', p.role, 'lat', po.lat, 'lng', po.lng,
             'hd', po.heading, 'age', round(extract(epoch from now() - po.updated_at)))), '[]') into res
      from players p join positions po on po.player_id = p.id
      where p.game_id = p_game and p.alive and p.id <> me.id and p.role = me.role and po.updated_at > now() - interval '90 seconds';
    return json_build_object('k', 'team', 'pts', res);
  end if;
  select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name,
           'team', case when g.imposter then case when coalesce((select irole from roles where player_id = p.id), 'civil') = 'imposteur' then 'imposteur' else 'civil' end else p.role end,
           'lat', po.lat, 'lng', po.lng, 'hd', po.heading, 'age', round(extract(epoch from now() - po.updated_at)))), '[]') into res
    from players p join positions po on po.player_id = p.id
    where p.game_id = p_game and p.alive and p.id <> me.id and po.updated_at > now() - interval '90 seconds'
      and (p.cloak_until is null or p.cloak_until < now());
  return json_build_object('k', 'spec', 'pts', res);
end $$;

-- ============================================================ 11. Mode Imposteur


-- Tout ce que le joueur a le droit de savoir sur la partie, en un appel
create or replace function imp_info(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; r roles; pos positions; done_n int; total int; near json; bodies json; imps json; alive_l json; dead_l json; tr json;
  cd int; grace int;
begin
  select * into g from games where id = p_game and status = 'running' and imposter;
  select * into me from players where game_id = p_game and user_id = auth.uid();
  select * into r from roles where player_id = me.id;
  if g.id is null or me.id is null or r.player_id is null then return null; end if;
  select * into pos from positions where player_id = me.id and updated_at > now() - interval '40 seconds';
  select coalesce(sum(least(p.missions, hs_i(g, 'imp_tasks'))), 0), count(*) * hs_i(g, 'imp_tasks') into done_n, total
    from players p join roles r2 on r2.player_id = p.id where p.game_id = p_game and p.alive and r2.irole <> 'imposteur';
  grace := greatest(0, ceil(extract(epoch from g.started_at + g.head_start_sec * interval '1 second' - now())))::int;
  cd := case when r.kill_at is null then 0 else greatest(0, ceil(extract(epoch from r.kill_at - now())))::int end;
  select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name) order by p.name), '[]') into alive_l
    from players p where p.game_id = p_game and p.alive and p.id <> me.id and not p.spec;
  if me.alive and pos.player_id is not null then
    select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name)), '[]') into bodies
      from deaths d join players p on p.id = d.victim
      where d.game_id = p_game and not d.reported and hs_m(d.lat, d.lng, pos.lat, pos.lng) <= hs_i(g, 'imp_report') + least(coalesce(pos.acc, 0), hs_i(g, 'gps_tol'));
    if r.irole = 'imposteur' then
      select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name)), '[]') into near
        from players p join roles r2 on r2.player_id = p.id join positions po on po.player_id = p.id
        where p.game_id = p_game and p.alive and p.id <> me.id and r2.irole <> 'imposteur' and po.updated_at > now() - interval '40 seconds'
          and hs_m(po.lat, po.lng, pos.lat, pos.lng) <= hs_i(g, 'imp_range') + least(coalesce(pos.acc, 0) + coalesce(po.acc, 0), hs_i(g, 'gps_tol'));
    end if;
  end if;
  if r.irole = 'imposteur' then
    select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name)), '[]') into imps
      from players p join roles r2 on r2.player_id = p.id where p.game_id = p_game and r2.irole = 'imposteur' and p.id <> me.id;
  end if;
  if r.irole = 'detective' and me.alive then
    select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name) order by d.at desc), '[]') into dead_l
      from deaths d join players p on p.id = d.victim where d.game_id = p_game and d.suspect is not null;
    if r.det_until is not null and r.det_until > now() then
      select json_build_object('name', p.name, 'lat', po.lat, 'lng', po.lng, 'left', ceil(extract(epoch from r.det_until - now())))
        into tr from players p left join positions po on po.player_id = p.id where p.id = r.det_target;
    end if;
  end if;
  return json_build_object(
    'irole', r.irole, 'alive', me.alive, 'cd', cd, 'grace', grace, 'done', done_n, 'total', total,
    'near', coalesce(near, '[]'::json), 'bodies', coalesce(bodies, '[]'::json), 'imps', coalesce(imps, '[]'::json),
    'alive_list', alive_l, 'emergency', not me.meeting_used and me.alive,
    'spy', r.irole = 'espion' and not r.spy_used and me.alive,
    'det_cd', case when r.det_at is null then 0 else greatest(0, ceil(extract(epoch from r.det_at + hs_i(g, 'imp_det_cd') * interval '1 second' - now()))) end,
    'dead_list', coalesce(dead_l, '[]'::json), 'trace', tr);
end $$;

-- L'imposteur élimine un joueur proche (recharge d'au moins 45 s)
create or replace function imp_kill(p_game uuid, p_target uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; r roles; t players; tr roles; a positions; b positions; sus uuid; tol int;
begin
  select * into g from games where id = p_game and status = 'running' and imposter;
  select * into me from players where game_id = p_game and user_id = auth.uid();
  select * into r from roles where player_id = me.id;
  if g.id is null or me.id is null or not me.alive or r.irole is distinct from 'imposteur' then return json_build_object('fail', 'invalid'); end if;
  if g.paused_at is not null then return json_build_object('fail', 'paused'); end if;
  if now() < g.started_at + g.head_start_sec * interval '1 second' then return json_build_object('fail', 'early'); end if;
  if r.kill_at is not null and r.kill_at > now() then return json_build_object('fail', 'cooldown'); end if;
  select * into t from players where id = p_target and game_id = p_game and alive and not spec for update;
  select * into tr from roles where player_id = p_target;
  if t.id is null or t.id = me.id or tr.irole = 'imposteur' then return json_build_object('fail', 'invalid'); end if;
  select * into a from positions where player_id = me.id and updated_at > now() - interval '40 seconds';
  select * into b from positions where player_id = t.id and updated_at > now() - interval '40 seconds';
  tol := hs_i(g, 'gps_tol');
  if a.player_id is null or b.player_id is null
     or hs_m(a.lat, a.lng, b.lat, b.lng) > hs_i(g, 'imp_range') + least(coalesce(a.acc, 0) + coalesce(b.acc, 0), tol)
    then return json_build_object('fail', 'far'); end if;
  -- la dernière personne proche de la victime (pour le détective) : la plus proche, tueur compris
  select p.id into sus from players p join positions po on po.player_id = p.id
    where p.game_id = p_game and p.alive and p.id <> t.id and po.updated_at > now() - interval '40 seconds'
    order by hs_m(po.lat, po.lng, b.lat, b.lng) limit 1;
  update players set alive = false, found_at = now(), out_reason = 'found', out_until = null where id = t.id;
  insert into deaths(victim, game_id, lat, lng, suspect) values (t.id, p_game, b.lat, b.lng, sus)
    on conflict (victim) do update set lat = excluded.lat, lng = excluded.lng, suspect = excluded.suspect, at = now(), reported = false;
  update roles set kill_at = now() + hs_i(g, 'imp_cd') * interval '1 second' where player_id = me.id;
  update players set kills = kills + 1, score = score + 100 where id = me.id;
  perform check_end(p_game);
  return json_build_object('ok', true, 'cd', hs_i(g, 'imp_cd'));
end $$;

-- L'espion découvre le rôle d'un joueur, une fois par partie
create or replace function imp_spy(p_game uuid, p_target uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; r roles; t players; tr roles;
begin
  select * into g from games where id = p_game and status = 'running' and imposter;
  select * into me from players where game_id = p_game and user_id = auth.uid();
  select * into r from roles where player_id = me.id;
  if g.id is null or me.id is null or not me.alive or r.irole is distinct from 'espion' then return json_build_object('fail', 'invalid'); end if;
  if g.paused_at is not null then return json_build_object('fail', 'paused'); end if;
  if r.spy_used then return json_build_object('fail', 'used'); end if;
  select * into t from players where id = p_target and game_id = p_game and alive and not spec and id <> me.id;
  if t.id is null then return json_build_object('fail', 'invalid'); end if;
  select * into tr from roles where player_id = t.id;
  update roles set spy_used = true where player_id = me.id;
  return json_build_object('ok', true, 'name', t.name, 'irole', tr.irole);
end $$;

-- Le détective voit 10 s la dernière personne proche d'un joueur éliminé
create or replace function imp_detect(p_game uuid, p_victim uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; r roles; d deaths;
begin
  select * into g from games where id = p_game and status = 'running' and imposter;
  select * into me from players where game_id = p_game and user_id = auth.uid();
  select * into r from roles where player_id = me.id;
  if g.id is null or me.id is null or not me.alive or r.irole is distinct from 'detective' then return json_build_object('fail', 'invalid'); end if;
  if g.paused_at is not null then return json_build_object('fail', 'paused'); end if;
  if r.det_at is not null and r.det_at + hs_i(g, 'imp_det_cd') * interval '1 second' > now() then return json_build_object('fail', 'cooldown'); end if;
  select * into d from deaths where victim = p_victim and game_id = p_game and suspect is not null;
  if d.victim is null then return json_build_object('fail', 'invalid'); end if;
  update roles set det_at = now(), det_until = now() + interval '10 seconds', det_target = d.suspect where player_id = me.id;
  return json_build_object('ok', true);
end $$;

-- ============================================================ 12. Réunions et votes
create or replace function hs_meeting_resolve(m meetings) returns void
language plpgsql security definer set search_path = public as $$
declare g games; tally jsonb; top_n int; second_n int; top_t uuid; has_top boolean := false; eject uuid; ej players; er text; skips int; res jsonb; shift interval;
begin
  select * into g from games where id = m.game_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.target, 'name', p.name, 'n', x.c) order by x.c desc), '[]') into tally
    from (select target, count(*) c from votes where meeting_id = m.id and target is not null group by target) x join players p on p.id = x.target;
  select count(*) into skips from votes where meeting_id = m.id and target is null;
  top_n := coalesce((tally->0->>'n')::int, 0);
  second_n := coalesce((tally->1->>'n')::int, 0);
  -- Le plus de votes est éliminé ; égalité (y compris avec « passer ») : personne
  if top_n > 0 and top_n > second_n and top_n > skips then eject := (tally->0->>'id')::uuid; end if;
  if eject is not null then
    select * into ej from players where id = eject;
    update players set alive = false, found_at = now(), out_reason = 'voted', out_until = null where id = eject;
    if hs_b(g, 'imp_reveal') then select irole into er from roles where player_id = eject; end if;
  end if;
  res := jsonb_build_object('eject', eject, 'name', ej.name, 'irole', er, 'reveal', hs_b(g, 'imp_reveal'),
    'tie', eject is null and (top_n > 0 or skips > 0), 'tally', tally, 'skips', skips,
    'novote', (select count(*) from players p where p.game_id = m.game_id and p.alive and not exists (select 1 from votes v where v.meeting_id = m.id and v.voter = p.id)));
  update meetings set phase = 'done', result = res, done_at = now() where id = m.id;
  -- La partie reprend : le chrono et les temps de recharge ne comptent pas la réunion
  shift := now() - coalesce(g.paused_at, m.created_at);
  update games set paused_at = null, started_at = started_at + shift where id = m.game_id;
  update roles set kill_at = kill_at + shift where game_id = m.game_id and kill_at is not null;
  update hobj set ticked_at = now() where game_id = m.game_id;
  perform check_end(m.game_id);
end $$;
revoke execute on function hs_meeting_resolve(meetings) from public, anon, authenticated;

create or replace function call_meeting(p_game uuid, p_kind text, p_victim uuid default null) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; r roles; d deaths; pos positions; mid uuid; t0 timestamptz := now();
begin
  select * into g from games where id = p_game and status = 'running' and imposter;
  select * into me from players where game_id = p_game and user_id = auth.uid();
  select * into r from roles where player_id = me.id;
  if g.id is null or me.id is null or not me.alive or me.spec or r.player_id is null then return json_build_object('fail', 'invalid'); end if;
  if g.paused_at is not null or exists (select 1 from meetings where game_id = p_game and phase = 'open') then return json_build_object('fail', 'busy'); end if;
  if p_kind = 'emergency' then
    if me.meeting_used then return json_build_object('fail', 'used'); end if;
    update players set meeting_used = true where id = me.id;
  elsif p_kind = 'report' then
    select * into d from deaths where victim = p_victim and game_id = p_game and not reported for update;
    select * into pos from positions where player_id = me.id and updated_at > now() - interval '40 seconds';
    if d.victim is null then return json_build_object('fail', 'invalid'); end if;
    if pos.player_id is null or hs_m(d.lat, d.lng, pos.lat, pos.lng) > hs_i(g, 'imp_report') + least(coalesce(pos.acc, 0), hs_i(g, 'gps_tol'))
      then return json_build_object('fail', 'far'); end if;
    update deaths set reported = true where victim = p_victim;
  else
    return json_build_object('fail', 'invalid');
  end if;
  insert into meetings(game_id, kind, caller, victim, created_at, talk_until, vote_until)
    values (p_game, p_kind, me.id, case when p_kind = 'report' then p_victim end, t0,
            t0 + hs_i(g, 'imp_talk') * interval '1 second', t0 + (hs_i(g, 'imp_talk') + hs_i(g, 'imp_vote')) * interval '1 second')
    returning id into mid;
  update games set paused_at = t0 where id = p_game;
  return json_build_object('ok', true, 'id', mid);
end $$;

-- L'état de la réunion ; le premier appel qui arrive après la fin du vote (ou quand tout le monde a voté) la conclut
create or replace function meeting_state(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; m meetings; alive_n int; voted_n int; ph text; mine uuid; has_vote boolean; plist json; vlist json; last_m meetings;
begin
  select * into g from games where id = p_game and imposter;
  select * into me from players where game_id = p_game and user_id = auth.uid();
  if g.id is null or me.id is null then return null; end if;
  select * into m from meetings where game_id = p_game and phase = 'open' order by created_at desc limit 1 for update;
  if m.id is not null then
    select count(*) into alive_n from players where game_id = p_game and alive and not spec;
    select count(*) into voted_n from votes v join players p on p.id = v.voter where v.meeting_id = m.id and p.alive;
    if now() >= m.vote_until or (now() >= m.talk_until and voted_n >= alive_n) then
      perform hs_meeting_resolve(m);
      m := null;
    end if;
  end if;
  if m.id is not null then
    ph := case when now() < m.talk_until then 'talk' else 'vote' end;
    select v.target, true into mine, has_vote from votes v where v.meeting_id = m.id and v.voter = me.id;
    select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name) order by p.name), '[]') into plist
      from players p where p.game_id = p_game and p.alive and not p.spec;
    select coalesce(json_agg(v.voter), '[]') into vlist from votes v where v.meeting_id = m.id;
    return json_build_object('active', true, 'id', m.id, 'kind', m.kind, 'phase', ph,
      'caller', (select name from players where id = m.caller), 'victim', (select name from players where id = m.victim),
      'talk_left', greatest(0, ceil(extract(epoch from m.talk_until - now()))), 'vote_left', greatest(0, ceil(extract(epoch from m.vote_until - now()))),
      'players', plist, 'voted', vlist, 'voted_me', coalesce(has_vote, false), 'my_vote', mine,
      'can_vote', me.alive and not me.spec);
  end if;
  select * into last_m from meetings where game_id = p_game and phase = 'done' and done_at > now() - interval '20 seconds' order by done_at desc limit 1;
  return json_build_object('active', false, 'last', case when last_m.id is not null then json_build_object('id', last_m.id, 'result', last_m.result,
    'left', ceil(extract(epoch from last_m.done_at + interval '20 seconds' - now()))) end);
end $$;

create or replace function cast_vote(p_game uuid, p_target uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; m meetings; t players;
begin
  select * into g from games where id = p_game and imposter and status = 'running';
  select * into me from players where game_id = p_game and user_id = auth.uid() and alive and not spec;
  select * into m from meetings where game_id = p_game and phase = 'open' order by created_at desc limit 1;
  if g.id is null or me.id is null or m.id is null then return json_build_object('fail', 'invalid'); end if;
  if now() < m.talk_until then return json_build_object('fail', 'early'); end if;
  if now() >= m.vote_until then return json_build_object('fail', 'late'); end if;
  if p_target is not null then
    select * into t from players where id = p_target and game_id = p_game and alive and not spec;
    if t.id is null then return json_build_object('fail', 'invalid'); end if;
  end if;
  insert into votes(meeting_id, voter, target) values (m.id, me.id, p_target) on conflict do nothing;
  if not found then return json_build_object('fail', 'used'); end if;
  return json_build_object('ok', true);
end $$;

-- ============================================================ 13. Talkie-walkie
-- Qui peut parler et écouter sur quel canal. La clé du canal ne se donne qu'à ceux qui y ont droit.
--   Partie normale : on parle et on écoute son équipe (un fugitif contaminé change de canal tout seul).
--   Mode Imposteur : aucun canal d'équipe ; canal « all » seulement pendant une réunion ; canal « imp » privé (option).
--   Éliminés et spectateurs : écoutent, mais ne parlent qu'entre eux (canal « spec »).
create or replace function voice_channels(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; r roles; meet boolean; listen text[] := '{}'; talk text; dead boolean; res json;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into me from players where game_id = p_game and user_id = auth.uid();
  if g.id is null or me.id is null then return null; end if;
  dead := not me.alive or me.spec or me.role = 'spectator';
  if g.imposter then
    select * into r from roles where player_id = me.id;
    meet := exists (select 1 from meetings where game_id = p_game and phase = 'open');
    if meet then listen := array_append(listen, 'all'); end if;
    if not dead then
      if meet then talk := 'all'; end if;
      if r.irole = 'imposteur' and hs_b(g, 'imp_radio') then listen := array_append(listen, 'imp'); talk := coalesce(talk, 'imp'); end if;
    end if;
  elsif not dead then
    listen := array[me.role]; talk := me.role;
  else
    if me.role in ('hunter', 'hider') then listen := array[me.role]; end if;       -- un éliminé écoute encore son équipe
  end if;
  if dead then listen := array_append(listen, 'spec'); talk := 'spec'; end if;
  select json_build_object('talk', talk, 'listen', coalesce(json_agg(json_build_object('chan', k.chan, 'key', k.key)), '[]'),
    'team', case when g.imposter then 'imp' else me.role end, 'dead', dead) into res
    from voice_keys k where k.game_id = p_game and k.chan = any(listen);
  return res;
end $$;

-- ============================================================ 14. Alertes visibles par tous
drop policy if exists e_sel on events;
create policy e_sel on events for select to authenticated using (exists
  (select 1 from players me where me.game_id = events.game_id and me.user_id = auth.uid()
     and (events.team = 'all' or me.role = events.team)
     and (events.player_id is null or events.player_id = me.id)));

-- ============================================================ Droits
revoke execute on function hs_contam(games), hs_imp_assign(games), hs_blocked(uuid),
  mission_start_v15(uuid, int), mission_finish_v15(uuid, text, int), mission_skip_v15(uuid, int) from public, anon, authenticated;
grant execute on function hs_spec(), config_save(uuid, jsonb), join_game(text, text, boolean), public_games(), start_game(uuid),
  check_end(uuid), eliminate(uuid, text), mission_get(uuid), mission_start(uuid, int), mission_finish(uuid, text, int), mission_skip(uuid, int),
  hobj_get(uuid), revealed(uuid), map_view(uuid), imp_info(uuid), imp_kill(uuid, uuid), imp_spy(uuid, uuid), imp_detect(uuid, uuid),
  call_meeting(uuid, text, uuid), meeting_state(uuid), cast_vote(uuid, uuid), voice_channels(uuid) to anon, authenticated;
