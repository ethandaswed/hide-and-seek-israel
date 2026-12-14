-- À exécuter APRÈS migration_v10.sql (peut être relancé sans risque)
-- Configuration complète de la partie : réglages validés par le serveur, préréglages,
-- contrôle avant lancement, lieux autorisés et zones interdites.

alter table games add column if not exists cfg jsonb not null default '{}';
alter table players add column if not exists bonus int not null default 0;
alter table players add column if not exists ult_count int not null default 0;
alter table objectives add column if not exists r int;

-- ============ La liste unique des réglages : valeur par défaut et limites ============
create or replace function hs_spec() returns jsonb language sql immutable as $$ select '{
 "mode":{"d":"powers","o":["classic","powers","extract"]},
 "public":{"d":false},
 "hunters":{"d":2,"min":1,"max":10},
 "hiders":{"d":8,"min":1,"max":40},
 "duration_min":{"d":20,"min":8,"max":120},
 "auto_start":{"d":false},
 "auto_min":{"d":4,"min":2,"max":50},
 "role_mode":{"d":"wish","o":["wish","auto","host"]},
 "hero_mode":{"d":"choice","o":["choice","random","host"]},
 "hero_change":{"d":true},

 "detect":{"d":true},
 "det_r":{"d":100,"min":40,"max":200},
 "det_l2":{"d":50,"min":25,"max":100},
 "det_l3":{"d":20,"min":10,"max":50},
 "det_notif":{"d":true},
 "det_sound":{"d":true},
 "det_vib":{"d":true},
 "det_every":{"d":30,"min":10,"max":120},
 "det_count":{"d":true},
 "disc":{"d":true},
 "disc_every":{"d":1,"min":1,"max":3},
 "disc_step":{"d":20,"min":5,"max":30},
 "det_min":{"d":25,"min":15,"max":60},
 "coop_disc":{"d":1,"min":0,"max":3},

 "missions":{"d":true},
 "m_solo":{"d":30,"min":0,"max":30},
 "m_coop":{"d":30,"min":0,"max":30},
 "m_time":{"d":240,"min":60,"max":900},
 "coop_need":{"d":3,"min":2,"max":5},
 "m_random":{"d":true},
 "m_repeat":{"d":true},
 "reward":{"d":"mixed","o":["mixed","points","shield","hint"]},
 "clue_per":{"d":1,"min":1,"max":3},

 "x_points_at":{"d":12,"min":1,"max":60},
 "x_fakes":{"d":2,"min":1,"max":4},
 "x_drop_at":{"d":20,"min":2,"max":85},
 "x_reveal_at":{"d":25,"min":3,"max":89},
 "x_base":{"d":45,"min":15,"max":180},
 "x_speed":{"d":"normal","o":["off","low","normal","high"]},
 "x_dist":{"d":25,"min":10,"max":50},
 "x_leave":{"d":"reset","o":["reset","pause"]},
 "x_min":{"d":1,"min":1,"max":5},
 "x_notify":{"d":true},
 "clue_max":{"d":7,"min":0,"max":7},
 "clue_level":{"d":"normal","o":["easy","normal","hard"]},
 "x_win":{"d":"half","o":["any","half","all"]},

 "radius":{"d":800,"min":200,"max":3000},
 "gps_tol":{"d":25,"min":10,"max":50},
 "mission_dist":{"d":25,"min":15,"max":60},
 "only_safe":{"d":false},

 "diff":{"d":"normal","o":["easy","normal","hard"]},
 "head_start_sec":{"d":90,"min":10,"max":600},
 "shrink_sec":{"d":240,"min":60,"max":900},
 "f_shrink":{"d":true},
 "f_hint":{"d":true},
 "cd_mult":{"d":100,"min":50,"max":200},
 "ult_uses":{"d":1,"min":1,"max":3},
 "cam_points":{"d":3,"min":3,"max":4},
 "cam_range":{"d":50,"min":25,"max":70},
 "cam_duration":{"d":300,"min":60,"max":300},
 "cam_cooldown":{"d":60,"min":30,"max":600},
 "win":{"d":"any","o":["any","half"]},
 "last_one":{"d":true},
 "zone_penalty":{"d":"out","o":["out","points","none"]},
 "retry":{"d":15,"min":5,"max":60},
 "pts_found":{"d":100,"min":0,"max":300},
 "pts_escape":{"d":300,"min":0,"max":500},
 "pts_mult":{"d":100,"min":50,"max":200}
}'::jsonb $$;

-- Ces réglages ont leur propre colonne ; les autres sont rangés dans games.cfg
create or replace function hs_cols() returns text[] language sql immutable as $$
  select array['mode','hunters','hiders','duration_min','head_start_sec','shrink_sec','radius','detect','det_r','det_l2',
    'det_l3','x_base','mission_dist','cam_points','cam_range','cam_duration','cam_cooldown'] $$;
create or replace function hs_dflt() returns jsonb language sql immutable as $$
  select jsonb_object_agg(key, value->'d') || jsonb_build_object('heroes', to_jsonb(hs_heroes()))
    from jsonb_each(hs_spec()) where key <> all(hs_cols()) $$;
create or replace function hs_cfg(g games) returns jsonb language sql stable as $$ select hs_dflt() || g.cfg $$;
create or replace function hs_i(g games, k text) returns int language sql stable as $$ select (hs_cfg(g)->>k)::int $$;
create or replace function hs_b(g games, k text) returns boolean language sql stable as $$ select (hs_cfg(g)->>k)::boolean $$;
create or replace function hs_s(g games, k text) returns text language sql stable as $$ select hs_cfg(g)->>k $$;
create or replace function hs_allowed(g games) returns text[] language sql stable as $$
  select array(select jsonb_array_elements_text(hs_cfg(g)->'heroes')) $$;

create or replace function hs_cfg_new() returns trigger language plpgsql as $$
begin new.cfg := hs_dflt(); return new; end $$;
drop trigger if exists hs_cfg_t on games;
create trigger hs_cfg_t before insert on games for each row execute function hs_cfg_new();
update games set cfg = hs_dflt() || cfg where status = 'lobby';

-- Ne garde que des réglages connus, ramenés dans leurs limites
create or replace function hs_clean(p jsonb) returns jsonb language plpgsql stable as $$
declare k text; v jsonb; s jsonb; res jsonb := '{}'; n numeric; list text[];
begin
  for k, v in select key, value from jsonb_each(p) loop
    s := hs_spec()->k;
    if k = 'name' then
      if length(trim(v #>> '{}')) > 0 then res := res || jsonb_build_object(k, left(trim(v #>> '{}'), 40)); end if;
    elsif k = 'heroes' and jsonb_typeof(v) = 'array' then
      list := array(select h from unnest(hs_heroes()) h where v ? h);
      if array_length(list, 1) >= 2 then res := res || jsonb_build_object(k, to_jsonb(list)); end if;
    elsif s is null then continue;
    elsif jsonb_typeof(s->'d') = 'boolean' then
      if jsonb_typeof(v) = 'boolean' then res := res || jsonb_build_object(k, v); end if;
    elsif jsonb_typeof(s->'d') = 'string' then
      if (s->'o') ? (v #>> '{}') then res := res || jsonb_build_object(k, v #>> '{}'); end if;
    elsif jsonb_typeof(v) = 'number' then
      n := round((v #>> '{}')::numeric);
      res := res || jsonb_build_object(k, least((s->>'max')::numeric, greatest((s->>'min')::numeric, n))::int);
    end if;
  end loop;
  return res;
end $$;

-- L'organisateur, dans le salon, et lui seul. Les réglages sont figés dès le lancement.
create or replace function config_save(p_game uuid, p_cfg jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare g games; c jsonb; m text; ext boolean; nr int; l2 int;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid() for update;
  if g.id is null then raise exception 'Interdit'; end if;
  c := hs_clean(p_cfg);
  m := c->>'mode'; ext := case when m is null then g.extract else m = 'extract' end;
  -- Passer en Extraction (ou en sortir) remet la durée habituelle du mode, sauf si elle est donnée
  if ext <> g.extract and not c ? 'duration_min' then c := c || jsonb_build_object('duration_min', case when ext then 30 else 20 end); end if;
  nr := coalesce((c->>'det_r')::int, g.det_r);
  l2 := least(coalesce((c->>'det_l2')::int, g.det_l2), nr - 5);
  update games set
    name = coalesce(c->>'name', name),
    mode = case when m is null then mode when m = 'classic' then 'classic' else 'powers' end,
    extract = ext,
    hunters = coalesce((c->>'hunters')::int, hunters), hiders = coalesce((c->>'hiders')::int, hiders),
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
  if c ? 'radius' then update players set ready = false where game_id = p_game and user_id <> auth.uid(); end if;
  update players set hero = null where game_id = p_game and hero is not null
    and (hs_s(g, 'hero_mode') = 'random' or g.mode <> 'powers' or not hero = any(hs_allowed(g)));
  if hs_s(g, 'role_mode') = 'auto' then update players set want = null where game_id = p_game and want is not null; end if;
  return hs_check(g);
end $$;

-- ============ Lieux : autorisés (missions, extraction) et zones interdites ============
create or replace function hs_banned(p_game uuid, p_lat double precision, p_lng double precision) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from objectives where game_id = p_game and kind = 'ban' and hs_m(lat, lng, p_lat, p_lng) <= r) $$;

create or replace function exit_add(p_game uuid, p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid() and extract for update;
  if g.id is null then raise exception 'Interdit'; end if;
  if (select count(*) from objectives where game_id = p_game and kind = 'exit') >= 8 then raise exception 'Maximum 8 sorties'; end if;
  if hs_m(p_lat, p_lng, g.lat, g.lng) > g.radius * 0.7 then raise exception 'Sortie trop loin du centre'; end if;
  if hs_banned(p_game, p_lat, p_lng) then raise exception 'Zone interdite'; end if;
  if exists (select 1 from objectives where game_id = p_game and kind = 'exit' and hs_m(lat, lng, p_lat, p_lng) < 60)
    then raise exception 'Sorties trop proches'; end if;
  insert into objectives(game_id, lat, lng, kind) values (p_game, p_lat, p_lng, 'exit');
end $$;
create or replace function obj_add(p_game uuid, p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid() for update;
  if g.id is null then raise exception 'Interdit'; end if;
  if (select count(*) from objectives where game_id = p_game and kind = 'obj') >= 12 then raise exception 'Maximum 12 objectifs'; end if;
  if hs_m(p_lat, p_lng, g.lat, g.lng) > g.radius then raise exception 'Hors de la zone'; end if;
  if hs_banned(p_game, p_lat, p_lng) then raise exception 'Zone interdite'; end if;
  insert into objectives(game_id, lat, lng) values (p_game, p_lat, p_lng);
end $$;
create or replace function ban_add(p_game uuid, p_lat double precision, p_lng double precision, p_r int) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid() for update;
  if g.id is null then raise exception 'Interdit'; end if;
  if (select count(*) from objectives where game_id = p_game and kind = 'ban') >= 12 then raise exception 'Maximum 12 zones interdites'; end if;
  insert into objectives(game_id, lat, lng, kind, r) values (p_game, p_lat, p_lng, 'ban', least(200, greatest(15, p_r)));
end $$;
-- Les zones interdites sont montrées à tous les joueurs de la partie
drop policy if exists ban_sel on objectives;
create policy ban_sel on objectives for select to authenticated using (kind = 'ban' and exists (
  select 1 from players me where me.game_id = objectives.game_id and me.user_id = auth.uid()));

-- ============ Contrôle avant lancement ============
-- Renvoie la liste des problèmes ; vide = la partie peut commencer
create or replace function hs_check(g games) returns json language plpgsql security definer set search_path = public as $$
declare res jsonb := '[]'; n int; h int; wh int; wx int; need int; ex int; ob int; bad int; fakes int;
begin
  select count(*) into n from players where game_id = g.id;
  if n < 2 then res := res || '{"k":"need2"}'; end if;
  if n > g.hunters + g.hiders then res := res || jsonb_build_object('k', 'v_toomany', 'n', g.hunters + g.hiders); end if;
  if g.mode = 'powers' then
    if g.hunters + g.hiders > 10 then res := res || '{"k":"max10"}'; end if;
    if n > array_length(hs_allowed(g), 1) then res := res || jsonb_build_object('k', 'v_heroes', 'n', array_length(hs_allowed(g), 1)); end if;
  end if;
  if hs_s(g, 'role_mode') = 'host' and n >= 2 then
    h := least(g.hunters, n - 1);
    select count(*) filter (where want = 'hunter'), count(*) filter (where want = 'hider') into wh, wx from players where game_id = g.id;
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
create or replace function config_check(p_game uuid) returns json language sql security definer set search_path = public as $$
  select hs_check(g) from games g where g.id = p_game and g.host = auth.uid() and g.status = 'lobby' $$;

-- ============ Préréglages de l'organisateur ============
create table if not exists presets(id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid(),
  name text not null, data jsonb not null, updated_at timestamptz not null default now());
alter table presets enable row level security;
drop policy if exists pr_sel on presets;
create policy pr_sel on presets for select to authenticated using (user_id = auth.uid());
grant select on presets to authenticated;

-- p_data null = renommer sans toucher aux réglages
create or replace function preset_save(p_id uuid, p_name text, p_data jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; nm text := left(trim(coalesce(p_name, '')), 30);
begin
  if auth.uid() is null or nm = '' then raise exception 'Nom requis'; end if;
  if p_id is null then
    if (select count(*) from presets where user_id = auth.uid()) >= 20 then raise exception 'Maximum 20 préréglages'; end if;
    insert into presets(user_id, name, data) values (auth.uid(), nm, hs_clean(p_data) - 'name') returning id into rid;
  else
    update presets set name = nm, data = case when p_data is null then data else hs_clean(p_data) - 'name' end, updated_at = now()
      where id = p_id and user_id = auth.uid() returning id into rid;
  end if;
  return rid;
end $$;
create or replace function preset_del(p_id uuid) returns void language sql security definer set search_path = public as $$
  delete from presets where id = p_id and user_id = auth.uid() $$;

-- ============ Salon : arrivée, personnages, rôles, lancement ============
create or replace function join_game(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g games; cap int;
begin
  select * into g from games where code = upper(p_code) for update;
  if not found then raise exception 'Code invalide'; end if;
  cap := g.hunters + g.hiders;
  if g.mode = 'powers' then cap := least(cap, 10, array_length(hs_allowed(g), 1)); end if;
  if not exists (select 1 from players where game_id = g.id and user_id = auth.uid()) then
    if g.status <> 'lobby' then raise exception 'Partie déjà commencée'; end if;
    if (select count(*) from players where game_id = g.id) >= cap then raise exception 'Partie pleine'; end if;
  end if;
  insert into players(game_id, name) values (g.id, left(p_name, 20))
    on conflict (game_id, user_id) do update set name = excluded.name;
  return g.id;
end $$;

-- Parties publiques en attente : seulement le nom, la ville et les places
create or replace function public_games() returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select g.code, g.name, g.city, g.extract, g.mode, g.hunters + g.hiders as max,
           (select count(*) from players p where p.game_id = g.id) as n
      from games g where g.status = 'lobby' and hs_b(g, 'public') and g.created_at > now() - interval '3 hours'
      order by g.created_at desc limit 20) x $$;

-- Une partie n'est lisible que par son organisateur et ses joueurs : sans cela « privée » ne voudrait rien dire
drop policy if exists g_sel on games;
create policy g_sel on games for select to authenticated using (
  host = auth.uid() or exists (select 1 from players p where p.game_id = games.id and p.user_id = auth.uid()));

create or replace function pick_hero(p_game uuid, p_hero text) returns boolean
language plpgsql security definer set search_path = public as $$
declare g games; pl players;
begin
  select * into g from games where id = p_game and status = 'lobby';
  select * into pl from players where game_id = p_game and user_id = auth.uid();
  if g.id is null or pl.id is null then return false; end if;
  if p_hero is not null and not (p_hero = any(hs_heroes())) then raise exception 'Personnage inconnu'; end if;
  if hs_s(g, 'hero_mode') <> 'choice' then raise exception 'Choix fermé'; end if;
  if p_hero is not null and not (p_hero = any(hs_allowed(g))) then raise exception 'Personnage non autorisé'; end if;
  if not hs_b(g, 'hero_change') and pl.hero is not null and pl.hero is distinct from p_hero then raise exception 'Changement interdit'; end if;
  update players set hero = p_hero where id = pl.id;
  return true;
exception when unique_violation then return false;
end $$;
create or replace function host_hero(p_game uuid, p_player uuid, p_hero text) returns boolean
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid();
  if g.id is null or hs_s(g, 'hero_mode') <> 'host' then raise exception 'Interdit'; end if;
  if p_hero is not null and not (p_hero = any(hs_allowed(g))) then raise exception 'Personnage non autorisé'; end if;
  update players set hero = p_hero where id = p_player and game_id = p_game;
  return found;
exception when unique_violation then return false;
end $$;

create or replace function set_want(p_game uuid, p_player uuid, p_want text) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'lobby';
  if g.id is null or hs_s(g, 'role_mode') = 'auto' then return; end if;
  if p_want is not null and p_want not in ('hunter', 'hider') then raise exception 'Rôle inconnu'; end if;
  update players set want = p_want where id = p_player and game_id = p_game
    and (g.host = auth.uid() or (user_id = auth.uid() and hs_s(g, 'role_mode') = 'wish'));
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
  select count(*) into n from players where game_id = p_game;
  update players set role = case when x.rn <= least(g.hunters, n - 1) then 'hunter' else 'hider' end
    from (select id, row_number() over (order by
            case when hs_s(g, 'role_mode') = 'auto' then 1 else case want when 'hunter' then 0 when 'hider' then 2 else 1 end end,
            random()) rn
            from players where game_id = p_game) x
    where players.id = x.id;
  insert into secrets select id, lpad((floor(random() * 100000))::int::text, 5, '0')
    from players where game_id = p_game and role = 'hider'
    on conflict (player_id) do update set code = excluded.code;
  if g.mode = 'powers' then
    if hs_s(g, 'hero_mode') = 'random' then update players set hero = null where game_id = p_game; end if;
    with free as (select h, row_number() over (order by random()) rn from unnest(hs_allowed(g)) h
                   where h not in (select hero from players where game_id = p_game and hero is not null)),
         need as (select id, row_number() over (order by random()) rn from players where game_id = p_game and hero is null)
    update players set hero = free.h from free join need using (rn) where players.id = need.id;
  end if;
  update players set skill_at = null, ult_used = false, ult_count = 0, cam_ready_at = null, bonus = 0, jump_at = null
    where game_id = p_game;
  update games set status = 'running', started_at = now() where id = p_game;
end $$;

-- ============ Règles en jeu qui suivent les réglages ============
create or replace function check_end(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; a int; n int; h int;
begin
  select * into g from games where id = p_game;
  if g.status <> 'running' then return; end if;
  select count(*) filter (where role = 'hider' and alive), count(*) filter (where role = 'hider'),
         count(*) filter (where role = 'hunter' and alive)
    into a, n, h from players where game_id = p_game;
  if now() >= g.started_at + g.duration_min * interval '1 minute' or a = 0 or h = 0
     or (not g.extract and hs_b(g, 'last_one') and n > 1 and a <= 1) then
    update games set status = 'ended', ended_at = now() where id = p_game;
  end if;
end $$;

create or replace function eliminate(p_game uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare g games; h players; me players;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive;
  if g.id is null or me.id is null then return 'invalid'; end if;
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

create or replace function hs_zone_radius(g games) returns double precision language sql stable as $$
  select greatest(30, g.radius * power(0.7,
    case when g.extract or not hs_b(g, 'f_shrink') then 0 else floor(extract(epoch from now() - g.started_at) / g.shrink_sec) end
    + case when g.confine_until > now() then 1 else 0 end)) $$;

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
  dd := hs_m(new.lat, new.lng, g.lat, g.lng) - hs_zone_radius(g);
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

-- Indice de lancement des chasseurs : désactivable
create or replace function start_hint(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; la double precision; lo double precision;
begin
  select * into g from games where id = p_game and status = 'running';
  if g.id is null or not hs_b(g, 'f_hint')
     or not exists (select 1 from players where game_id = p_game and user_id = auth.uid() and role = 'hunter' and alive)
    then return null; end if;
  if now() < g.started_at + g.head_start_sec * interval '1 second'
     or now() > g.started_at + (g.head_start_sec + 20) * interval '1 second' then return null; end if;
  select avg(lat), avg(lng) into la, lo from positions
    where game_id = p_game and role = 'hider' and updated_at > now() - interval '60 seconds';
  if la is null then return null; end if;
  return json_build_object('lat', round(la * 250) / 250, 'lng', round(lo * 250) / 250, 'r', 400, 'sec', 5);
end $$;

-- Recharge et nombre d'ultimes : l'ancienne fonction fait le pouvoir, celle-ci applique les réglages
do $$ begin
  if to_regprocedure('use_skill_v9(uuid,int)') is null then alter function use_skill(uuid, int) rename to use_skill_v9; end if;
end $$;
create or replace function use_skill(p_game uuid, p_slot int) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; a text; cd double precision; res json;
begin
  select * into g from games where id = p_game and status = 'running' and mode = 'powers';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and alive and hero is not null for update;
  if g.id is null or pl.id is null then return null; end if;
  a := hs_abil(pl.hero, pl.role, p_slot);
  cd := case a when 'lock' then 600 else 180 end * hs_i(g, 'cd_mult') / 100.0;
  if p_slot = 1 and pl.skill_at is not null and now() < pl.skill_at + cd * interval '1 second' then raise exception 'Recharge en cours'; end if;
  if p_slot = 2 and pl.ult_count >= hs_i(g, 'ult_uses') then raise exception 'Déjà utilisé'; end if;
  if p_slot = 1 then update players set skill_at = null where id = pl.id;
  else update players set ult_used = false where id = pl.id; end if;
  res := use_skill_v9(p_game, p_slot);
  if res is null or res->>'fail' is not null then  -- pouvoir non consommé
    update players set skill_at = pl.skill_at, ult_used = pl.ult_used where id = pl.id;
  elsif p_slot = 2 then
    update players set ult_count = ult_count + 1, ult_used = ult_count + 1 >= hs_i(g, 'ult_uses') where id = pl.id;
  end if;
  return res;
end $$;

-- ============ Détection et discrétion ============
create or replace function hs_radius(g games, m int) returns int language sql stable as $$
  select case when not hs_b(g, 'disc') then g.det_r else
    least(g.det_r, greatest(hs_i(g, 'det_min'), round(g.det_r * (1 - hs_i(g, 'disc_step') / 100.0 * floor(greatest(m, 0) / hs_i(g, 'disc_every'))))::int))
  end $$;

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
  select count(*), coalesce(max(case when x.d <= g.det_l3 then 3 when x.d <= g.det_l2 then 2 else 1 end), 0) into n, lvl
    from (select hs_m(po.lat, po.lng, mine.lat, mine.lng) d, hs_radius(g, p.missions + p.bonus) r
            from hs_fresh(p_game, 'hider') po join players p on p.id = po.player_id
           where po.updated_at > now() - interval '20 seconds' and coalesce(po.acc, 999) <= 100) x
   where x.d <= x.r;
  return json_build_object('level', lvl, 'count', case when hs_b(g, 'det_count') then n end);
end $$;

-- ============ Missions individuelles ============
create or replace function hs_slot(g games) returns int language sql stable as $$
  select floor(extract(epoch from now() - g.started_at) / hs_i(g, 'm_time'))::int $$;

create or replace function hs_near(p_player uuid, p_pt json, p_dist int) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from positions po join games g on g.id = po.game_id
    where po.player_id = p_player and po.updated_at > now() - interval '30 seconds'
      and hs_m(po.lat, po.lng, (p_pt->>'lat')::float, (p_pt->>'lng')::float) <= p_dist + least(coalesce(po.acc, 0), hs_i(g, 'gps_tol'))) $$;

-- Un lieu autorisé s'il y en a, sinon (et si l'organisateur le permet) un point au hasard hors zones interdites
create or replace function hs_pick(g games, ph int, seed text) returns json
language plpgsql security definer set search_path = public as $$
declare zr double precision; res json; a double precision; d double precision; la double precision; lo double precision; i int;
begin
  zr := case when g.extract or not hs_b(g, 'f_shrink') then g.radius else greatest(30, g.radius * power(0.7, ph)) end;
  select json_build_object('lat', o.lat, 'lng', o.lng, 'safe', true) into res from objectives o
    where o.game_id = g.id and o.kind = 'obj' and hs_m(o.lat, o.lng, g.lat, g.lng) <= zr and not hs_banned(g.id, o.lat, o.lng)
    order by md5(seed || o.id::text) limit 1;
  if res is null and hs_b(g, 'only_safe') then  -- aucun dans la zone actuelle : le plus proche du centre
    select json_build_object('lat', o.lat, 'lng', o.lng, 'safe', true) into res from objectives o
      where o.game_id = g.id and o.kind = 'obj' and not hs_banned(g.id, o.lat, o.lng) order by hs_m(o.lat, o.lng, g.lat, g.lng) limit 1;
  end if;
  if res is not null then return res; end if;
  for i in 0 .. 20 loop
    a := hs_u(seed || 'a' || i) * 6.2831853; d := sqrt(hs_u(seed || 'd' || i)) * zr * 0.6;
    la := g.lat + d * cos(a) / 111320; lo := g.lng + d * sin(a) / (111320 * cos(radians(g.lat)));
    exit when not hs_banned(g.id, la, lo);
  end loop;
  return json_build_object('lat', la, 'lng', lo, 'safe', false);
end $$;
create or replace function hs_points(g games, ph int, seed text, t text) returns json
language plpgsql security definer set search_path = public as $$
declare want int := case t when 'sequence' then case hs_s(g, 'diff') when 'easy' then 2 when 'hard' then 4 else 3 end
                           when 'split' then 2 else 1 end;
  zr double precision; res jsonb; i int;
begin
  zr := case when g.extract or not hs_b(g, 'f_shrink') then g.radius else greatest(30, g.radius * power(0.7, ph)) end;
  select coalesce(jsonb_agg(jsonb_build_object('lat', x.lat, 'lng', x.lng, 'safe', true) order by x.k), '[]') into res
    from (select o.lat, o.lng, md5(seed || o.id::text) k from objectives o
           where o.game_id = g.id and o.kind = 'obj' and hs_m(o.lat, o.lng, g.lat, g.lng) <= zr and not hs_banned(g.id, o.lat, o.lng)
           order by k limit want) x;
  for i in jsonb_array_length(res) + 1 .. want loop
    res := res || jsonb_build_array(hs_pick(g, ph, seed || i)::jsonb);
  end loop;
  return res::json;
end $$;

create or replace function mission_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; s int; seed text; t text; types text[]; rew text;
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
    types := array['terminal','scan','loot','chest','riddle','hold','sequence'];
    if not hs_b(g, 'm_repeat') then
      types := array(select u from unnest(types) u where u not in (select type from hmissions where player_id = pl.id));
      if coalesce(array_length(types, 1), 0) = 0 then types := array['terminal','scan','loot','chest','riddle','hold','sequence']; end if;
    end if;
    t := types[1 + floor(hs_u(seed || 't') * array_length(types, 1))::int];
    rew := case hs_s(g, 'reward') when 'points' then 'p100' when 'shield' then 'shieldr' when 'hint' then 'hint'
             else (array['p50','hint','shieldr','p100'])[1 + floor(hs_u(seed || 'r') * 4)::int] end;
    insert into hmissions(player_id, phase, type, rew, pts)
      values (pl.id, s, t, rew, hs_points(g, hs_phase(g), seed, t)) returning * into m;
  end if;
  return hs_mview(m);
end $$;

create or replace function mission_start(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; code text; grid int[]; k int; d int;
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
  elsif m.type = 'loot' then
    select array_agg(i order by random()) into grid from generate_series(0, 8) i;
    k := floor(random() * 9)::int;
    update hmissions set started_at = now(), secret = k::text where player_id = pl.id and phase = m.phase;
    return json_build_object('type', m.type, 'grid', grid, 'target', grid[k + 1]);
  elsif m.type = 'riddle' then
    k := floor(random() * 8)::int;
    update hmissions set started_at = now(), secret = ((array[1,2,0,3,1,0,2,3])[k + 1])::text where player_id = pl.id and phase = m.phase;
    return json_build_object('type', m.type, 'q', k);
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
  need := case m.type when 'scan' then 3 * d when 'hold' then 15 * d when 'chest' then d else 0 end;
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
    shield_until = case when m.rew = 'shieldr' then now() + interval '20 seconds' else shield_until end
    where id = pl.id;
  return json_build_object('done', true, 'rew', m.rew);
end $$;

create or replace function mission_skip(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; p json; i int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_slot(g);
  if m.player_id is null or m.done_at is not null or m.rerolls >= 2 then return json_build_object('fail', 'noskip'); end if;
  for i in 1 .. 12 loop
    p := hs_points(g, hs_phase(g), g.code || pl.id::text || m.phase || 'x' || (m.rerolls + 1) || '.' || i, m.type);
    exit when p->0->>'lat' is distinct from m.pts->0->>'lat';
  end loop;
  update hmissions set rerolls = m.rerolls + 1, step = 0, started_at = null, pts = p
    where player_id = pl.id and phase = m.phase returning * into m;
  return hs_mview(m);
end $$;

-- ============ Missions d'équipe ============
create or replace function coop_get(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; c coop; s int; n int; t text; types text[]; h uuid[]; seed text; code text; nb int;
begin
  select * into g from games where id = p_game and status = 'running' for update;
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
      hs_points(g, hs_phase(g), seed, t), case when t in ('together', 'hold') then least(nb, n) else 2 end, h, code) returning * into c;
  end if;
  return hs_coop_view(c, pl.id);
end $$;

create or replace function coop_act(p_game uuid, p_step int, p_answer text default null) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; c coop; who uuid[]; ok boolean := false;
begin
  select * into g from games where id = p_game and status = 'running' for update;
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive;
  if g.id is null or pl.id is null or not hs_b(g, 'missions') then return null; end if;
  select * into c from coop where game_id = p_game and phase = hs_slot(g) for update;
  if c.game_id is null or c.done_at is not null or p_step < 0 or p_step >= json_array_length(c.pts) then return null; end if;
  if not hs_near(pl.id, c.pts->p_step, g.mission_dist) then
    delete from coop_acts where game_id = p_game and phase = c.phase and player_id = pl.id and c.type = 'hold';
    return json_build_object('fail', 'far');
  end if;
  if c.type = 'code' then
    if p_answer is distinct from c.code then return json_build_object('fail', 'wrong'); end if;
    insert into coop_acts values (p_game, c.phase, pl.id, 0) on conflict do nothing;
    who := c.holders || pl.id; ok := true;
  elsif c.type = 'hold' then
    insert into coop_acts values (p_game, c.phase, pl.id, 0) on conflict do nothing;
    delete from coop_acts a where a.game_id = p_game and a.phase = c.phase and not hs_near(a.player_id, c.pts->0, g.mission_dist);
    select array_agg(a.player_id) into who from coop_acts a join players p on p.id = a.player_id and p.alive
      where a.game_id = p_game and a.phase = c.phase and a.at <= now() - interval '30 seconds';
    ok := coalesce(array_length(who, 1), 0) >= c.need;
  else
    insert into coop_acts values (p_game, c.phase, pl.id, p_step)
      on conflict (game_id, phase, player_id, step) do update set at = now();
    if c.type = 'together' then
      select array_agg(a.player_id) into who from coop_acts a join players p on p.id = a.player_id and p.alive
        where a.game_id = p_game and a.phase = c.phase and a.at > now() - interval '45 seconds' and hs_near(a.player_id, c.pts->0, g.mission_dist);
      ok := coalesce(array_length(who, 1), 0) >= c.need;
    else
      select array[a.player_id, b.player_id] into who from coop_acts a join coop_acts b
        on b.game_id = a.game_id and b.phase = a.phase and b.step = 1 and b.player_id <> a.player_id
        where a.game_id = p_game and a.phase = c.phase and a.step = 0
          and a.at > now() - interval '90 seconds' and b.at > now() - interval '90 seconds' limit 1;
      ok := who is not null;
    end if;
  end if;
  if ok then
    update coop set done_at = now() where game_id = p_game and phase = c.phase returning * into c;
    -- « bonus » : crans de discrétion en plus (ou en moins) par rapport à une mission ordinaire
    update players set score = score + 60 * hs_i(g, 'pts_mult') / 100, missions = missions + 1,
      bonus = bonus + hs_i(g, 'coop_disc') - 1 where game_id = p_game and alive and id = any(who);
    insert into events(game_id, team, msg) values (p_game, 'hider', 'coop');
  end if;
  return hs_coop_view(c, pl.id);
end $$;

-- ============ Extraction ============
create or replace function hs_x_start() returns trigger language plpgsql security definer set search_path = public as $$
declare n int; fakes int; t1 int; t2 int;
begin
  fakes := hs_i(new, 'x_fakes'); t2 := hs_i(new, 'x_reveal_at') * 60;
  t1 := case when fakes = 1 then t2 else hs_i(new, 'x_drop_at') * 60 end;
  delete from xpoints where game_id = new.id;
  insert into xpoints(game_id, label, lat, lng, is_real, drop_at)
    select new.id, (array['A','B','C','D','E'])[x.l], x.lat, x.lng, x.r = 1,
           case when x.r = 1 then null when fakes = 1 then t2 else (t1 + (t2 - t1) * (x.r - 2)::numeric / (fakes - 1))::int end
    from (select s.lat, s.lng, row_number() over (order by random()) r, row_number() over (order by random()) l
            from (select lat, lng from objectives where game_id = new.id and kind = 'exit'
                     and hs_m(lat, lng, new.lat, new.lng) <= new.radius * 0.7 and not hs_banned(new.id, lat, lng)
                   order by random() limit fakes + 1) s) x;
  get diagnostics n = row_count;
  if n < fakes + 1 then raise exception 'CFG:v_exits'; end if;
  return new;
end $$;

create or replace function hs_clue(p_game uuid, p_k text) returns text
language plpgsql security definer set search_path = public as $$
declare g games; r xpoints; step int;
begin
  select * into g from games where id = p_game;
  select * into r from xpoints where game_id = p_game and is_real;
  step := case when hs_s(g, 'clue_level') = 'hard' then 100 else 50 end;
  return case p_k
    when 'ns' then case when r.lat > g.lat then 'n' else 's' end
    when 'ew' then case when r.lng > g.lng then 'e' else 'w' end
    when 'dist' then (round(hs_m(r.lat, r.lng, g.lat, g.lng) / step) * step)::int::text
    when 'north' then (r.lat >= (select max(lat) from xpoints where game_id = p_game))::text
    when 'east' then (r.lng >= (select max(lng) from xpoints where game_id = p_game))::text
    when 'near' then (not exists (select 1 from xpoints where game_id = p_game and label <> r.label
                        and hs_m(lat, lng, g.lat, g.lng) < hs_m(r.lat, r.lng, g.lat, g.lng)))::text
    when 'not' then (select label from xpoints where game_id = p_game and not is_real order by drop_at desc, label limit 1)
  end;
end $$;

create or replace function hs_clue_give() returns trigger language plpgsql security definer set search_path = public as $$
declare ids uuid[]; gid uuid; g games; pick text; pool text[]; i int;
begin
  select array_agg(n.id), (array_agg(n.game_id))[1] into ids, gid from newt n join oldt o on o.id = n.id
    where n.missions > o.missions and n.role = 'hider';
  if ids is null then return null; end if;
  select * into g from games where id = gid and extract and status = 'running';
  if g.id is null then return null; end if;
  pool := case hs_s(g, 'clue_level') when 'hard' then array['ns','ew','north','east','dist']
            else array['ns','ew','dist','north','east','near','not'] end;
  if hs_i(g, 'x_fakes') = 1 then pool := array_remove(pool, 'not'); end if;
  for i in 1 .. hs_i(g, 'clue_per') loop
    -- chacun plafonné au nombre d'indices choisi
    ids := array(select u from unnest(ids) u where (select count(*) from clues c where c.player_id = u) < hs_i(g, 'clue_max'));
    exit when coalesce(array_length(ids, 1), 0) = 0;
    pick := null;
    select u.k into pick from unnest(pool) u(k)
      where (select count(*) from clues c where c.player_id = any(ids) and c.k = u.k) < array_length(ids, 1)
      order by (select count(*) from clues c where c.player_id = any(ids) and c.k = u.k),
               case when hs_s(g, 'clue_level') = 'easy' and u.k in ('near', 'not', 'dist') then 0 else 1 end,
               md5(gid::text || case when array_length(ids, 1) = 1 then ids[1]::text else 'team' end || u.k)
      limit 1;
    exit when pick is null;
    insert into clues(player_id, game_id, k, shared) select x, gid, pick, array_length(ids, 1) > 1 from unnest(ids) x on conflict do nothing;
  end loop;
  return null;
end $$;

create or replace function hs_x_need(base int, n int, speed text) returns double precision language sql immutable as $$
  select round(base * (case speed when 'off' then array[1, 1, 1, 1, 1]::numeric[]
                                 when 'low' then array[1, 0.9, 0.82, 0.75, 0.7]
                                 when 'high' then array[1, 0.65, 0.45, 0.3, 0.2]
                                 else array[1, 35/45.0, 25/45.0, 20/45.0, 15/45.0] end)[least(greatest(n, 1), 5)])::double precision $$;

create or replace function hs_x_present(g games) returns int language sql security definer set search_path = public as $$
  select count(*)::int from positions po join players p on p.id = po.player_id join xpoints x on x.game_id = g.id and x.is_real
   where po.game_id = g.id and p.role = 'hider' and p.alive and po.updated_at > now() - interval '15 seconds'
     and coalesce(po.acc, 999) <= 100 and hs_m(po.lat, po.lng, x.lat, x.lng) <= hs_i(g, 'x_dist') + least(coalesce(po.acc, 0), hs_i(g, 'gps_tol')) $$;

create or replace function x_start(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; x xpoints; el double precision;
begin
  select * into g from games where id = p_game and status = 'running' and extract;
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or me.id is null then return json_build_object('fail', 'forbidden'); end if;
  el := extract(epoch from now() - g.started_at);
  if el < hs_i(g, 'x_points_at') * 60 then return json_build_object('fail', 'xearly'); end if;
  if el >= g.duration_min * 60 then return json_build_object('fail', 'xover'); end if;
  if coalesce(me.jump_at > now() - interval '30 seconds', false) then return json_build_object('fail', 'xjump'); end if;
  select * into x from xpoints where game_id = p_game and is_real;
  if not hs_near(me.id, json_build_object('lat', x.lat, 'lng', x.lng), hs_i(g, 'x_dist')) then return json_build_object('fail', 'far'); end if;
  insert into xtries(player_id, game_id) values (me.id, p_game) on conflict (player_id) do nothing;
  if hs_b(g, 'x_notify') and (me.x_alert is null or me.x_alert < now() - interval '20 seconds') then
    update players set x_alert = now() where id = me.id;
    insert into events(game_id, team, msg) values (p_game, 'hunter', 'extract');
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function x_sync(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; t xtries; x xpoints; el double precision; ph int; here boolean := false;
  present int; need double precision; prog double precision; attempt json; broke boolean := false; pause boolean; jumped boolean;
begin
  select * into g from games where id = p_game and extract and status in ('running', 'ended');
  select * into me from players where game_id = p_game and user_id = auth.uid();
  if g.id is null or me.id is null then return null; end if;
  el := extract(epoch from coalesce(g.ended_at, now()) - g.started_at);
  if g.status = 'running' and el >= g.duration_min * 60 then perform check_end(p_game); end if;
  ph := case when el >= hs_i(g, 'x_reveal_at') * 60 then 3
             when exists (select 1 from xpoints where game_id = p_game and drop_at <= el) then 2
             when el >= hs_i(g, 'x_points_at') * 60 then 1 else 0 end;
  pause := hs_s(g, 'x_leave') = 'pause';
  select * into x from xpoints where game_id = p_game and is_real;
  if me.role = 'hider' and me.alive and g.status = 'running' and ph > 0 then
    here := hs_near(me.id, json_build_object('lat', x.lat, 'lng', x.lng), hs_i(g, 'x_dist'));
    select * into t from xtries where player_id = me.id for update;
    if t.player_id is not null then
      jumped := coalesce(me.jump_at > now() - interval '30 seconds', false);
      if jumped or el >= g.duration_min * 60 or (not pause and (not here or t.at < now() - interval '10 seconds')) then
        delete from xtries where player_id = me.id; broke := true;
      else
        present := case when here then greatest(1, hs_x_present(g)) else 1 end;
        need := hs_x_need(g.x_base, present, hs_s(g, 'x_speed'));
        -- hors zone (mode pause), sans assez de monde, ou après une coupure : le temps ne compte pas
        prog := t.progress + case when here and present >= hs_i(g, 'x_min') and t.at >= now() - interval '10 seconds'
                                  then extract(epoch from now() - t.at) / need else 0 end;
        if prog >= 1 then
          delete from xtries where player_id = me.id;
          update players set alive = false, out_reason = 'extracted', found_at = now(), out_until = null,
            score = score + hs_i(g, 'pts_escape') where id = me.id returning * into me;
          insert into events(game_id, team, msg) values (p_game, 'hunter', 'escaped'), (p_game, 'hider', 'escaped');
          perform check_end(p_game);
        else
          update xtries set progress = prog, at = now() where player_id = me.id;
          attempt := json_build_object('progress', prog, 'need', need, 'paused', not here,
            'short', case when here and present < hs_i(g, 'x_min') then hs_i(g, 'x_min') - present else 0 end);
        end if;
      end if;
    end if;
  end if;
  return json_build_object(
    'phase', ph,
    'points', coalesce((select json_agg(json_build_object('id', label, 'lat', lat, 'lng', lng) order by label)
                          from xpoints where game_id = p_game and ph > 0 and (drop_at is null or el < drop_at)), '[]'::json),
    'trying', case when me.role = 'hunter' and hs_b(g, 'x_notify') then
        (select count(*) from xtries where game_id = p_game and at > now() - interval '10 seconds') end,
    'here', case when here and me.alive then x.label end,
    'present', case when here and me.alive then greatest(1, hs_x_present(g)) end,
    'try', attempt, 'broke', broke, 'done', me.out_reason is not distinct from 'extracted',
    'clues', case when me.role = 'hider' then coalesce((select json_agg(json_build_object('k', k, 'v', hs_clue(p_game, k), 'shared', shared) order by k)
                                                          from clues where player_id = me.id), '[]'::json) end);
end $$;

create or replace function hs_x_leave() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from xtries t using games g where t.player_id = old.player_id and g.id = t.game_id and hs_s(g, 'x_leave') = 'reset';
    return old;
  end if;
  if coalesce(new.acc, 999) <= 100 then
    delete from xtries t using games g, xpoints x where t.player_id = new.player_id and g.id = t.game_id and x.game_id = g.id and x.is_real
      and hs_s(g, 'x_leave') = 'reset'
      and hs_m(new.lat, new.lng, x.lat, x.lng) > hs_i(g, 'x_dist') + least(new.acc, hs_i(g, 'gps_tol'));
  end if;
  return new;
end $$;

-- Revanche : tous les réglages et les lieux suivent
create or replace function hs_copy_prep() returns trigger language plpgsql security definer set search_path = public as $$
declare n uuid;
begin
  select id into n from games where code = new.next_code;
  update games set cam_points = new.cam_points, cam_range = new.cam_range, cam_duration = new.cam_duration,
    cam_cooldown = new.cam_cooldown, mission_dist = new.mission_dist, extract = new.extract, detect = new.detect,
    det_r = new.det_r, det_l2 = new.det_l2, det_l3 = new.det_l3, x_base = new.x_base, cfg = new.cfg where id = n;
  insert into gear(game_id, kind, lat, lng, team, public, r, duration, cooldown, fly)
    select n, kind, lat, lng, team, public, r, duration, cooldown, fly from gear where game_id = new.id;
  insert into objectives(game_id, lat, lng, kind, r) select n, lat, lng, kind, r from objectives where game_id = new.id;
  return new;
end $$;

-- ============ Droits ============
-- Fonctions internes : jamais appelables depuis le site
revoke execute on function hs_check(games), hs_clue(uuid, text), hs_x_present(games), hs_pick(games, int, text),
  hs_points(games, int, text, text), hs_near(uuid, json, int), hs_banned(uuid, double precision, double precision),
  use_skill_v9(uuid, int) from public, anon, authenticated;
grant execute on function hs_spec(), config_save(uuid, jsonb), config_check(uuid), preset_save(uuid, text, jsonb), preset_del(uuid),
  obj_add(uuid, double precision, double precision), exit_add(uuid, double precision, double precision),
  ban_add(uuid, double precision, double precision, int), public_games(), join_game(text, text), pick_hero(uuid, text),
  host_hero(uuid, uuid, text), set_want(uuid, uuid, text), start_game(uuid), check_end(uuid), eliminate(uuid, text),
  start_hint(uuid), use_skill(uuid, int), detect(uuid), mission_get(uuid), mission_start(uuid), mission_finish(uuid, text),
  mission_skip(uuid), coop_get(uuid), coop_act(uuid, int, text), x_start(uuid), x_sync(uuid) to anon, authenticated;
