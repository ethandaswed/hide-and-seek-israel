-- À exécuter APRÈS migration_v9.sql (peut être relancé sans risque)
-- Détection de proximité (chasseurs seulement), discrétion, indices et mode Extraction.

alter table games add column if not exists extract boolean not null default false;
alter table games add column if not exists detect boolean not null default true;
alter table games add column if not exists det_r int not null default 100;
alter table games add column if not exists det_l2 int not null default 50;
alter table games add column if not exists det_l3 int not null default 20;
alter table games add column if not exists x_base int not null default 45;
alter table players add column if not exists jump_at timestamptz;
alter table players add column if not exists x_alert timestamptz;
alter table objectives add column if not exists kind text not null default 'obj';

-- ============ Positions : heure du serveur, et « sauts » impossibles ============
-- Le serveur ne croit pas le téléphone : l'heure, l'équipe et la partie viennent de la base,
-- et personne ne peut écrire la position d'un autre joueur
create or replace function hs_at() returns trigger language plpgsql security definer set search_path = public as $$
declare p players;
begin
  select * into p from players where id = new.player_id;
  if auth.uid() is not null and p.user_id is distinct from auth.uid() then raise exception 'Interdit'; end if;
  if p.id is not null then new.role := coalesce(p.role, new.role); new.game_id := p.game_id; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists hs_at_t on positions;
create trigger hs_at_t before insert or update on positions for each row execute function hs_at();
-- « age » = secondes depuis la dernière mesure GPS du téléphone : un joueur immobile reste détectable,
-- mais personne n'est éliminé hors zone sur une vieille mesure
alter table positions add column if not exists age int;
create or replace function hs_zone_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare g games; p players; dd double precision;
begin
  select * into g from games where id = new.game_id and status = 'running';
  if g.id is null or now() < g.started_at + g.head_start_sec * interval '1 second' then return new; end if;
  if new.acc is null or new.acc > 100 or coalesce(new.age, 0) > 20 then return new; end if;  -- jamais de sanction sur une vieille mesure
  -- (mesure trop floue : elle ne prouve rien)
  select * into p from players where id = new.player_id and alive for update;
  if p.id is null then return new; end if;
  dd := hs_m(new.lat, new.lng, g.lat, g.lng) - hs_zone_radius(g);
  if dd <= 10 + least(new.acc, 50) then
    if p.out_until is not null then update players set out_until = null where id = p.id; end if;
  elsif p.out_until is null then
    update players set out_until = now() + greatest(30, least(240, dd)) * interval '1 second' where id = p.id;
  elsif now() >= p.out_until then
    update players set alive = false, found_at = now(), out_reason = 'zone', out_until = null where id = p.id;
    perform check_end(g.id);
  end if;
  return new;
end $$;

-- Un saut impossible bloque détection et extraction 30 s. Les mesures imprécises ne sont pas jugées.
create or replace function hs_jump() returns trigger language plpgsql security definer set search_path = public as $$
declare la double precision; lo double precision; since timestamptz;
begin
  if coalesce(new.acc, 999) > 50 or coalesce(new.age, 0) > 20 then return new; end if;
  if tg_op = 'UPDATE' then
    if coalesce(old.acc, 999) > 50 then return new; end if;
    la := old.lat; lo := old.lng; since := old.updated_at;
  else  -- position effacée puis renvoyée : on compare avec l'historique
    select l.lat, l.lng, l.at into la, lo, since from pos_log l where l.player_id = new.player_id order by l.at desc, l.id desc limit 1;
  end if;
  if la is not null and hs_m(la, lo, new.lat, new.lng) > 150 and hs_m(la, lo, new.lat, new.lng) / greatest(1, extract(epoch from now() - since)) > 12 then
    update players set jump_at = now() where id = new.player_id;
  end if;
  return new;
end $$;
drop trigger if exists hs_jump_t on positions;
create trigger hs_jump_t after insert or update on positions for each row execute function hs_jump();

-- ============ Détection : uniquement pour le chasseur qui demande, jamais de position ============
create or replace function hs_det_r(base int, missions int) returns int language sql immutable as $$
  select greatest(15, round(base * (array[1.0, 0.8, 0.6, 0.4, 0.25])[least(greatest(coalesce(missions, 0), 0), 4) + 1]))::int $$;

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
    from (select hs_m(po.lat, po.lng, mine.lat, mine.lng) d, hs_det_r(g.det_r, p.missions) r
            from hs_fresh(p_game, 'hider') po join players p on p.id = po.player_id
           where po.updated_at > now() - interval '20 seconds' and coalesce(po.acc, 999) <= 100) x
   where x.d <= x.r;
  return json_build_object('level', lvl, 'count', n);
end $$;

create or replace function det_config(p_game uuid, p_on boolean, p_r int, p_l2 int, p_l3 int, p_x int) returns void
language sql security definer set search_path = public as $$
  update games set detect = p_on, det_r = least(200, greatest(40, p_r)), det_l2 = least(100, greatest(25, p_l2)),
    det_l3 = greatest(10, least(50, p_l3, least(100, greatest(25, p_l2)) - 5)), x_base = least(90, greatest(30, p_x))
  where id = p_game and status = 'lobby' and host = auth.uid() $$;

-- ============ Extraction : points de sortie ============
-- Aucune lecture directe : le vrai point reste secret jusqu'à la révélation
create table if not exists xpoints(game_id uuid references games on delete cascade, label text not null,
  lat double precision not null, lng double precision not null, is_real boolean not null, drop_at int,
  primary key (game_id, label));
create table if not exists xtries(player_id uuid primary key references players on delete cascade,
  game_id uuid references games on delete cascade, progress double precision not null default 0, at timestamptz not null default now());
create table if not exists clues(player_id uuid references players on delete cascade, game_id uuid references games on delete cascade,
  k text not null, shared boolean not null default false, primary key (player_id, k));
alter table xpoints enable row level security;
alter table xtries enable row level security;
alter table clues enable row level security;

create or replace function exit_add(p_game uuid, p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = public as $$
declare g games;
begin
  select * into g from games where id = p_game and status = 'lobby' and host = auth.uid() and extract for update;
  if g.id is null then raise exception 'Interdit'; end if;
  if (select count(*) from objectives where game_id = p_game and kind = 'exit') >= 8 then raise exception 'Maximum 8 sorties'; end if;
  if hs_m(p_lat, p_lng, g.lat, g.lng) > g.radius * 0.7 then raise exception 'Sortie trop loin du centre'; end if;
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
  insert into objectives(game_id, lat, lng) values (p_game, p_lat, p_lng);
end $$;

-- Au lancement : 30 minutes, 3 sorties parmi celles de l'organisateur, une vraie, deux fausses
create or replace function hs_x_start() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.duration_min := 30;
  new.shrink_sec := 240;  -- rythme des missions ; la zone, elle, ne rétrécit pas
  if (select count(*) from objectives where game_id = new.id and kind = 'obj' and hs_m(lat, lng, new.lat, new.lng) <= new.radius) < 3
    then raise exception 'Extraction : 3 objectifs requis'; end if;
  delete from xpoints where game_id = new.id;
  insert into xpoints(game_id, label, lat, lng, is_real, drop_at)
    select new.id, (array['A','B','C'])[x.l], x.lat, x.lng, x.r = 1, case x.r when 1 then null when 2 then 1200 else 1500 end
    from (select s.lat, s.lng, row_number() over (order by random()) r, row_number() over (order by random()) l
            from (select lat, lng from objectives where game_id = new.id and kind = 'exit' and hs_m(lat, lng, new.lat, new.lng) <= new.radius * 0.7
                   order by random() limit 3) s) x;
  get diagnostics n = row_count;
  if n < 3 then raise exception 'Extraction : 3 sorties requises'; end if;
  return new;
end $$;
drop trigger if exists hs_x_start_t on games;
create trigger hs_x_start_t before update of status on games for each row
  when (new.extract and old.status = 'lobby' and new.status = 'running') execute function hs_x_start();

-- La zone d'une partie Extraction ne rétrécit pas (le pouvoir Confinement agit toujours)
create or replace function hs_zone_radius(g games) returns double precision language sql stable as $$
  select greatest(30, g.radius * power(0.7,
    case when g.extract then 0 else floor(extract(epoch from now() - g.started_at) / g.shrink_sec) end
    + case when g.confine_until > now() then 1 else 0 end)) $$;

-- ============ Missions : lieux distincts, et jamais les points de sortie ============
create or replace function hs_pick(g games, ph int, seed text) returns json
language plpgsql security definer set search_path = public as $$
declare zr double precision; res json; a double precision; d double precision;
begin
  zr := case when g.extract then g.radius else greatest(30, g.radius * power(0.7, ph)) end;
  select json_build_object('lat', o.lat, 'lng', o.lng, 'safe', true) into res from objectives o
    where o.game_id = g.id and o.kind = 'obj' and hs_m(o.lat, o.lng, g.lat, g.lng) <= zr order by md5(seed || o.id::text) limit 1;
  if res is not null then return res; end if;
  a := hs_u(seed || 'a') * 6.2831853; d := sqrt(hs_u(seed || 'd')) * zr * 0.6;
  return json_build_object('lat', g.lat + d * cos(a) / 111320, 'lng', g.lng + d * sin(a) / (111320 * cos(radians(g.lat))), 'safe', false);
end $$;
create or replace function hs_points(g games, ph int, seed text, t text) returns json
language plpgsql security definer set search_path = public as $$
declare want int := case t when 'sequence' then 3 when 'split' then 2 else 1 end; zr double precision; res jsonb; i int;
begin
  zr := case when g.extract then g.radius else greatest(30, g.radius * power(0.7, ph)) end;
  select coalesce(jsonb_agg(jsonb_build_object('lat', x.lat, 'lng', x.lng, 'safe', true) order by x.k), '[]') into res
    from (select o.lat, o.lng, md5(seed || o.id::text) k from objectives o
           where o.game_id = g.id and o.kind = 'obj' and hs_m(o.lat, o.lng, g.lat, g.lng) <= zr order by k limit want) x;
  for i in jsonb_array_length(res) + 1 .. want loop
    res := res || jsonb_build_array(hs_pick(g, ph, seed || i)::jsonb);
  end loop;
  return res::json;
end $$;
create or replace function hs_split() returns trigger language plpgsql security definer set search_path = public as $$
declare g games;
begin
  if new.pts->0->>'lat' is distinct from new.pts->1->>'lat' then return new; end if;
  select * into g from games where id = new.game_id;
  new.pts := hs_points(g, new.phase, g.code || 'coop' || new.phase, 'split');
  return new;
end $$;
drop trigger if exists hs_split_t on coop;
create trigger hs_split_t before insert on coop for each row when (new.type = 'split') execute function hs_split();

-- « Inaccessible » : donne vraiment un autre lieu quand il en existe un
create or replace function mission_skip(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; pl players; m hmissions; p json; i int;
begin
  select * into g from games where id = p_game and status = 'running';
  select * into pl from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or pl.id is null then return null; end if;
  select * into m from hmissions where player_id = pl.id and phase = hs_phase(g);
  if m.player_id is null or m.done_at is not null or m.rerolls >= 2 then return json_build_object('fail', 'noskip'); end if;
  for i in 1 .. 12 loop
    p := hs_points(g, m.phase, g.code || pl.id::text || m.phase || 'x' || (m.rerolls + 1) || '.' || i, m.type);
    exit when p->0->>'lat' is distinct from m.pts->0->>'lat';
  end loop;
  update hmissions set rerolls = m.rerolls + 1, step = 0, started_at = null, pts = p
    where player_id = pl.id and phase = m.phase returning * into m;
  return hs_mview(m);
end $$;

-- ============ Indices ============
-- Tous sont calculés à partir des vrais points : ils ne peuvent pas se contredire
create or replace function hs_clue(p_game uuid, p_k text) returns text
language plpgsql security definer set search_path = public as $$
declare g games; r xpoints;
begin
  select * into g from games where id = p_game;
  select * into r from xpoints where game_id = p_game and is_real;
  return case p_k
    when 'ns' then case when r.lat > g.lat then 'n' else 's' end
    when 'ew' then case when r.lng > g.lng then 'e' else 'w' end
    when 'dist' then (round(hs_m(r.lat, r.lng, g.lat, g.lng) / 50) * 50)::int::text
    when 'north' then (r.lat >= (select max(lat) from xpoints where game_id = p_game))::text
    when 'east' then (r.lng >= (select max(lng) from xpoints where game_id = p_game))::text
    when 'near' then (not exists (select 1 from xpoints where game_id = p_game and label <> r.label
                        and hs_m(lat, lng, g.lat, g.lng) < hs_m(r.lat, r.lng, g.lat, g.lng)))::text
    when 'not' then (select label from xpoints where game_id = p_game and drop_at = 1500)
  end;
end $$;

-- Mission réussie = un indice. Un seul joueur récompensé : indice personnel. Plusieurs : le même pour tous.
create or replace function hs_clue_give() returns trigger language plpgsql security definer set search_path = public as $$
declare ids uuid[]; gid uuid; pick text;
begin
  select array_agg(n.id), (array_agg(n.game_id))[1] into ids, gid from newt n join oldt o on o.id = n.id
    where n.missions > o.missions and n.role = 'hider';
  if ids is null or not exists (select 1 from games where id = gid and extract and status = 'running') then return null; end if;
  select u.k into pick from unnest(array['ns','ew','dist','north','east','near','not']) u(k)
    where (select count(*) from clues c where c.player_id = any(ids) and c.k = u.k) < array_length(ids, 1)
    order by (select count(*) from clues c where c.player_id = any(ids) and c.k = u.k),
             md5(gid::text || case when array_length(ids, 1) = 1 then ids[1]::text else 'team' end || u.k)
    limit 1;
  if pick is not null then
    insert into clues(player_id, game_id, k, shared) select i, gid, pick, array_length(ids, 1) > 1 from unnest(ids) i on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists hs_clue_t on players;
create trigger hs_clue_t after update on players referencing new table as newt old table as oldt
  for each statement execute function hs_clue_give();

-- ============ Tentatives d'extraction ============
create or replace function hs_x_need(base int, n int) returns double precision language sql immutable as $$
  select round(base * (array[45, 35, 25, 20, 15])[least(greatest(n, 1), 5)] / 45.0)::double precision $$;

-- Cachés réellement présents au vrai point (position fraîche et assez précise)
create or replace function hs_x_present(g games) returns int language sql security definer set search_path = public as $$
  select count(*)::int from positions po join players p on p.id = po.player_id join xpoints x on x.game_id = g.id and x.is_real
   where po.game_id = g.id and p.role = 'hider' and p.alive and po.updated_at > now() - interval '15 seconds'
     and coalesce(po.acc, 999) <= 100 and hs_m(po.lat, po.lng, x.lat, x.lng) <= g.mission_dist + least(coalesce(po.acc, 0), 25) $$;

create or replace function x_start(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; x xpoints; el double precision;
begin
  select * into g from games where id = p_game and status = 'running' and extract;
  select * into me from players where game_id = p_game and user_id = auth.uid() and role = 'hider' and alive for update;
  if g.id is null or me.id is null then return json_build_object('fail', 'forbidden'); end if;
  el := extract(epoch from now() - g.started_at);
  if el < 720 then return json_build_object('fail', 'xearly'); end if;
  if el >= g.duration_min * 60 then return json_build_object('fail', 'xover'); end if;
  if coalesce(me.jump_at > now() - interval '30 seconds', false) then return json_build_object('fail', 'xjump'); end if;
  select * into x from xpoints where game_id = p_game and is_real;
  if not hs_near(me.id, json_build_object('lat', x.lat, 'lng', x.lng), g.mission_dist) then return json_build_object('fail', 'far'); end if;
  insert into xtries(player_id, game_id) values (me.id, p_game) on conflict (player_id) do nothing;
  if me.x_alert is null or me.x_alert < now() - interval '20 seconds' then
    update players set x_alert = now() where id = me.id;
    insert into events(game_id, team, msg) values (p_game, 'hunter', 'extract');
  end if;
  return json_build_object('ok', true);
end $$;

-- État visible par CE joueur ; fait aussi avancer sa tentative, avec l'horloge du serveur
create or replace function x_sync(p_game uuid) returns json
language plpgsql security definer set search_path = public as $$
declare g games; me players; t xtries; x xpoints; el double precision; ph int; here boolean := false;
  present int; prog double precision; attempt json; broke boolean := false;
begin
  select * into g from games where id = p_game and extract and status in ('running', 'ended');
  select * into me from players where game_id = p_game and user_id = auth.uid();
  if g.id is null or me.id is null then return null; end if;
  el := extract(epoch from coalesce(g.ended_at, now()) - g.started_at);
  if g.status = 'running' and el >= g.duration_min * 60 then perform check_end(p_game); end if;
  ph := case when el >= 1500 then 3 when el >= 1200 then 2 when el >= 720 then 1 else 0 end;
  select * into x from xpoints where game_id = p_game and is_real;
  if me.role = 'hider' and me.alive and g.status = 'running' and ph > 0 then
    here := hs_near(me.id, json_build_object('lat', x.lat, 'lng', x.lng), g.mission_dist);
    select * into t from xtries where player_id = me.id for update;
    if t.player_id is not null then
      if not here or t.at < now() - interval '10 seconds' or el >= g.duration_min * 60
         or coalesce(me.jump_at > now() - interval '30 seconds', false) then
        delete from xtries where player_id = me.id; broke := true;
      else
        present := greatest(1, hs_x_present(g));
        prog := t.progress + extract(epoch from now() - t.at) / hs_x_need(g.x_base, present);
        if prog >= 1 then
          delete from xtries where player_id = me.id;
          update players set alive = false, out_reason = 'extracted', found_at = now(), out_until = null, score = score + 300 where id = me.id returning * into me;
          insert into events(game_id, team, msg) values (p_game, 'hunter', 'escaped'), (p_game, 'hider', 'escaped');
          perform check_end(p_game);
        else
          update xtries set progress = prog, at = now() where player_id = me.id;
          attempt := json_build_object('progress', prog, 'need', hs_x_need(g.x_base, present));
        end if;
      end if;
    end if;
  end if;
  return json_build_object(
    'phase', ph,
    'points', coalesce((select json_agg(json_build_object('id', label, 'lat', lat, 'lng', lng) order by label)
                          from xpoints where game_id = p_game and ph > 0 and (drop_at is null or el < drop_at)), '[]'::json),
    'trying', case when me.role = 'hunter' then
        (select count(*) from xtries where game_id = p_game and at > now() - interval '10 seconds') end,
    'here', case when here and me.alive then x.label end,
    'present', case when here and me.alive then greatest(1, hs_x_present(g)) end,
    'try', attempt, 'broke', broke, 'done', me.out_reason is not distinct from 'extracted',
    'clues', case when me.role = 'hider' then coalesce((select json_agg(json_build_object('k', k, 'v', hs_clue(p_game, k), 'shared', shared) order by k)
                                                          from clues where player_id = me.id), '[]'::json) end);
end $$;

-- Quitter la zone ou couper le GPS interrompt l'extraction et remet la progression à zéro
create or replace function hs_x_leave() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then delete from xtries where player_id = old.player_id; return old; end if;
  if coalesce(new.acc, 999) <= 100 then
    delete from xtries t using games g, xpoints x where t.player_id = new.player_id and g.id = t.game_id and x.game_id = g.id and x.is_real
      and hs_m(new.lat, new.lng, x.lat, x.lng) > g.mission_dist + least(new.acc, 25);
  end if;
  return new;
end $$;
drop trigger if exists hs_x_leave_t on positions;
create trigger hs_x_leave_t after insert or update or delete on positions for each row execute function hs_x_leave();

-- Élimination ou départ : caméra éteinte et extraction annulée
create or replace function hs_cam_off() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from traps where owner = new.id and point_id is not null;
  delete from xtries where player_id = new.id;
  return new;
end $$;

-- Fin de partie : en Extraction, chacun gagne pour soi, la partie continue tant qu'un fugitif reste en jeu
create or replace function check_end(p_game uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g games; a int; n int; h int;
begin
  select * into g from games where id = p_game;
  if g.status <> 'running' then return; end if;
  select count(*) filter (where role = 'hider' and alive), count(*) filter (where role = 'hider'),
         count(*) filter (where role = 'hunter' and alive)
    into a, n, h from players where game_id = p_game;
  if now() >= g.started_at + g.duration_min * interval '1 minute' or a = 0 or h = 0 or (not g.extract and n > 1 and a <= 1) then
    update games set status = 'ended', ended_at = now() where id = p_game;
  end if;
end $$;

-- Revanche : les nouveaux réglages et les sorties suivent aussi
create or replace function hs_copy_prep() returns trigger language plpgsql security definer set search_path = public as $$
declare n uuid;
begin
  select id into n from games where code = new.next_code;
  update games set cam_points = new.cam_points, cam_range = new.cam_range, cam_duration = new.cam_duration,
    cam_cooldown = new.cam_cooldown, mission_dist = new.mission_dist, extract = new.extract, detect = new.detect,
    det_r = new.det_r, det_l2 = new.det_l2, det_l3 = new.det_l3, x_base = new.x_base where id = n;
  insert into gear(game_id, kind, lat, lng, team, public, r, duration, cooldown, fly)
    select n, kind, lat, lng, team, public, r, duration, cooldown, fly from gear where game_id = new.id;
  insert into objectives(game_id, lat, lng, kind) select n, lat, lng, kind from objectives where game_id = new.id;
  return new;
end $$;

-- ============ Droits ============
-- hs_clue et hs_x_present révèlent le vrai point : jamais appelables depuis le site
revoke execute on function hs_clue(uuid, text), hs_x_present(games), hs_pick(games, int, text), hs_points(games, int, text, text)
  from public, anon, authenticated;
grant execute on function detect(uuid), det_config(uuid, boolean, int, int, int, int), exit_add(uuid, double precision, double precision),
  obj_add(uuid, double precision, double precision), mission_skip(uuid), check_end(uuid), x_start(uuid), x_sync(uuid) to anon, authenticated;
