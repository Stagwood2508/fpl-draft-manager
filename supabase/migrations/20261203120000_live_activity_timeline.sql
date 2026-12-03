-- Record disciplinary events without changing the existing notification behaviour.
alter table public.live_player_events drop constraint if exists live_player_events_event_type_check;
alter table public.live_player_events add constraint live_player_events_event_type_check
  check (event_type in ('GOAL', 'ASSIST', 'SAVE_POINT', 'DEFCON', 'YELLOW_CARD', 'RED_CARD'));
alter table public.live_player_events add column if not exists owner_id uuid references auth.users(id) on delete set null;
alter table public.live_player_events add column if not exists was_starting boolean;

-- Capture the locked squad owner and lineup state at detection time, including
-- for existing goal/assist notification producers which insert into this table.
create or replace function public.capture_live_event_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is null then
    select s.user_id, new.player_id = any(s.effective_starting_player_ids)
      into new.owner_id, new.was_starting
    from public.gameweek_lineup_snapshots s
    where s.league_id = new.league_id and s.gameweek = new.gameweek
      and (new.player_id = any(s.starting_player_ids) or new.player_id = any(s.bench_player_ids))
    order by s.captured_at, s.id limit 1;
  end if;
  return new;
end;
$$;
drop trigger if exists capture_live_event_owner on public.live_player_events;
create trigger capture_live_event_owner before insert on public.live_player_events
for each row execute function public.capture_live_event_owner();
revoke all on function public.capture_live_event_owner() from public, anon, authenticated;

create or replace function public.detect_live_card_events()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old_yellow integer := case when tg_op = 'UPDATE' then coalesce(old.yellow_cards, 0) else 0 end;
  v_old_red integer := case when tg_op = 'UPDATE' then coalesce(old.red_cards, 0) else 0 end;
  v_snapshot record;
  v_level integer;
begin
  if coalesce(new.yellow_cards, 0) <= v_old_yellow and coalesce(new.red_cards, 0) <= v_old_red then return new; end if;
  for v_snapshot in
    select s.league_id, s.user_id, new.player_id = any(s.effective_starting_player_ids) as is_starting
    from public.gameweek_lineup_snapshots s
    join public.league_gameweeks gw on gw.league_id = s.league_id and gw.gameweek = s.gameweek
    where s.gameweek = new.gameweek
      and (new.player_id = any(s.starting_player_ids) or new.player_id = any(s.bench_player_ids))
      and gw.gw_deadline <= pg_catalog.now() and not coalesce(gw.is_finished, false)
  loop
    if coalesce(new.yellow_cards, 0) > v_old_yellow then
      for v_level in (v_old_yellow + 1)..coalesce(new.yellow_cards, 0) loop
        insert into public.live_player_events (league_id, gameweek, player_id, event_type, event_level, source_value, points_value, owner_id, was_starting)
        values (v_snapshot.league_id, new.gameweek, new.player_id, 'YELLOW_CARD', v_level, v_level, -1, v_snapshot.user_id, v_snapshot.is_starting)
        on conflict (league_id, gameweek, player_id, event_type, event_level) do nothing;
      end loop;
    end if;
    if coalesce(new.red_cards, 0) > v_old_red then
      for v_level in (v_old_red + 1)..coalesce(new.red_cards, 0) loop
        insert into public.live_player_events (league_id, gameweek, player_id, event_type, event_level, source_value, points_value, owner_id, was_starting)
        values (v_snapshot.league_id, new.gameweek, new.player_id, 'RED_CARD', v_level, v_level, -3, v_snapshot.user_id, v_snapshot.is_starting)
        on conflict (league_id, gameweek, player_id, event_type, event_level) do nothing;
      end loop;
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists live_card_event_detection on public.player_gameweek_stats;
create trigger live_card_event_detection after insert or update of yellow_cards, red_cards on public.player_gameweek_stats
for each row execute function public.detect_live_card_events();
revoke all on function public.detect_live_card_events() from public, anon, authenticated;

-- The table remains private. Only members of the requested league can fetch
-- its events; stale goals/cards are filtered when the source data is corrected.
create or replace function public.get_league_live_activity(p_league_id uuid, p_gameweek integer)
returns table (event_id bigint, detected_at timestamptz, player_id integer, player_name text,
  player_code integer, photo_code integer, team_id integer, manager_id uuid, manager_name text,
  event_type text, points_value integer, was_starting boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_current_league_member(p_league_id) then
    raise exception 'Not a member of this league' using errcode = '42501';
  end if;
  if p_gameweek is null or p_gameweek < 1 or p_gameweek > 38 then
    raise exception 'Invalid gameweek' using errcode = '22023';
  end if;
  return query
    select e.id, e.created_at, e.player_id, coalesce(p.web_name, 'Unknown player')::text,
      p.code::integer, p.photo_code::integer, p.team_id::integer,
      coalesce(e.owner_id, owner.user_id), coalesce(m.team_name, 'Manager')::text,
      e.event_type, e.points_value, e.was_starting
    from public.live_player_events e
    join public.players p on p.id = e.player_id
    join public.player_gameweek_stats stats on stats.player_id = e.player_id and stats.gameweek = e.gameweek
    left join lateral (
      select s.user_id, e.player_id = any(s.effective_starting_player_ids) as is_starting
      from public.gameweek_lineup_snapshots s
      where s.league_id = e.league_id and s.gameweek = e.gameweek
        and (e.player_id = any(s.starting_player_ids) or e.player_id = any(s.bench_player_ids))
      order by s.captured_at, s.id limit 1
    ) owner on e.owner_id is null
    left join public.league_members m on m.league_id = e.league_id and m.user_id = coalesce(e.owner_id, owner.user_id)
    where e.league_id = p_league_id and e.gameweek = p_gameweek
      and coalesce(e.owner_id, owner.user_id) is not null
      and case e.event_type
        when 'GOAL' then e.event_level <= coalesce(stats.goals_scored, 0)
        when 'ASSIST' then e.event_level <= coalesce(stats.assists, 0)
        when 'SAVE_POINT' then e.event_level <= coalesce(stats.saves, 0) / 3
        when 'YELLOW_CARD' then e.event_level <= coalesce(stats.yellow_cards, 0)
        when 'RED_CARD' then e.event_level <= coalesce(stats.red_cards, 0)
        when 'DEFCON' then e.event_level <= public.calculate_player_defcon_points(e.league_id, p.element_type::text, coalesce(stats.defensive_contribution, 0))
        else false end
    order by e.created_at desc, e.id desc limit 250;
end;
$$;
revoke all on function public.get_league_live_activity(uuid, integer) from public, anon;
grant execute on function public.get_league_live_activity(uuid, integer) to authenticated;
