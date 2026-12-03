-- Run after the activity migration inside a transaction, then roll back.
do $$ begin
  if has_table_privilege('authenticated', 'public.live_player_events', 'select') then raise exception 'Event table exposed directly'; end if;
  if has_function_privilege('anon', 'public.get_league_live_activity(uuid,integer)', 'execute') then raise exception 'Anonymous execution allowed'; end if;
  if not has_function_privilege('authenticated', 'public.get_league_live_activity(uuid,integer)', 'execute') then raise exception 'Authenticated users cannot access RPC'; end if;
end $$;
insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003');
insert into public.leagues (id, name, commissioner_id) values
  ('20000000-0000-4000-8000-000000000001', 'Activity test', '10000000-0000-4000-8000-000000000001');
insert into public.league_members (league_id, user_id, team_name) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Test owner'),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Test member');
insert into public.players (id, web_name, team_name, element_type) values (987654321, 'Test player', 'Test club', 'MID');
insert into public.league_gameweeks (league_id, gameweek, gw_deadline, waiver_deadline, is_finished)
values ('20000000-0000-4000-8000-000000000001', 1, now() - interval '1 day', now() - interval '1 day', false)
on conflict (league_id, gameweek) do update set gw_deadline = excluded.gw_deadline, waiver_deadline = excluded.waiver_deadline, is_finished = false;
insert into public.gameweek_lineup_snapshots (league_id, user_id, gameweek, deadline_at, starting_player_ids, bench_player_ids, effective_starting_player_ids, effective_bench_player_ids)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, now() - interval '1 day', array[987654321], '{}', array[987654321], '{}');
insert into public.player_gameweek_stats (player_id, gameweek, yellow_cards, red_cards)
values (987654321, 1, 0, 0);
update public.player_gameweek_stats set yellow_cards = 1, red_cards = 1 where player_id = 987654321 and gameweek = 1;
update public.player_gameweek_stats set red_cards = 1 where player_id = 987654321 and gameweek = 1;
update public.player_gameweek_stats set goals_scored = 1, assists = 1, saves = 3, defensive_contribution = 100 where player_id = 987654321 and gameweek = 1;
select pg_catalog.set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$ begin
  if (select count(*) from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1)) <> 6 then raise exception 'Scoring events missing or duplicated'; end if;
  if not exists (select 1 from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1) where event_type = 'YELLOW_CARD' and points_value = -1 and manager_name = 'Test owner' and was_starting) then raise exception 'Owner or yellow card points incorrect'; end if;
  if not exists (select 1 from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1) where event_type = 'RED_CARD' and points_value = -3) then raise exception 'Red card points incorrect'; end if;
  if not exists (select 1 from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1) where event_type = 'GOAL' and points_value = 5 and manager_name = 'Test owner' and was_starting) then raise exception 'Goal or captured owner incorrect'; end if;
  if not exists (select 1 from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1) where event_type = 'ASSIST' and points_value = 3) then raise exception 'Assist points incorrect'; end if;
  if not exists (select 1 from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1) where event_type = 'DEFCON' and points_value > 0) then raise exception 'DEFCON milestone missing'; end if;
end $$;
update public.player_gameweek_stats set yellow_cards = 0 where player_id = 987654321 and gameweek = 1;
update public.player_gameweek_stats set goals_scored = 0 where player_id = 987654321 and gameweek = 1;
do $$ begin
  if exists (select 1 from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1) where event_type = 'YELLOW_CARD') then raise exception 'Corrected card remained visible'; end if;
  if exists (select 1 from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1) where event_type = 'GOAL') then raise exception 'Corrected goal remained visible'; end if;
end $$;
select pg_catalog.set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
do $$ begin
  begin
    perform * from public.get_league_live_activity('20000000-0000-4000-8000-000000000001', 1);
    raise exception 'Non-member was allowed to read activity';
  exception when insufficient_privilege then null; end;
end $$;
