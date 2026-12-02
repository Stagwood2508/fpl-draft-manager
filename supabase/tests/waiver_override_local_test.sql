-- Synthetic, rollback-only regression test for local development.
begin;
do $test$
declare
  v_league uuid := gen_random_uuid();
  v_user uuid := '00000000-0000-4000-8000-000000000001';
  v_claim uuid;
  v_result jsonb;
begin
  insert into public.leagues(id,name,commissioner_id,draft_status,status,roster_type,max_size,invite_code,code)
  values(v_league,'Local waiver test',v_user,'COMPLETED','IN_SEASON','FLEXIBLE',3,'TEST' || left(v_league::text,8),'T' || left(v_league::text,8));
  insert into public.league_members(league_id,user_id,team_name,draft_order,role)
  values(v_league,v_user,'Test Manager',1,'COMMISSIONER');
  insert into public.league_settings(league_id,roster_type,initial_waiver_order_rule,dropped_player_rule)
  values(v_league,'FLEXIBLE','REVERSE_DRAFT','IMMEDIATE_FREE_AGENT');

  -- 2 GKP, 4 DEF, 6 MID, 3 FWD. Incoming player 900037 is a
  -- standard MID but is overridden to FWD in this league.
  insert into public.rosters(league_id,user_id,player_id,is_gk,is_starting,bench_order,is_starter)
  select v_league,v_user,p.id,p.id in (900001,900002),
    p.id in (900001,900007,900008,900009,900010,900031,900032,900033,900034,900049,900050),
    case p.id when 900002 then 0 when 900035 then 1 when 900036 then 2 when 900051 then 3 else null end,
    p.id in (900001,900007,900008,900009,900010,900031,900032,900033,900034,900049,900050)
  from public.players p where p.id in (900001,900002,900007,900008,900009,900010,900031,900032,900033,900034,900035,900036,900049,900050,900051);
  insert into public.league_player_overrides(league_id,player_id,custom_position) values(v_league,900037,'FWD');
  insert into public.league_gameweeks(league_id,gameweek,gw_deadline,waiver_deadline,is_waiver_processed,is_current,is_finished,status)
  values(v_league,1,now()+interval '2 hours',now()-interval '1 minute',false,true,false,'WAIVERS_OPEN')
  on conflict(league_id,gameweek) do update set gw_deadline=excluded.gw_deadline,waiver_deadline=excluded.waiver_deadline,is_waiver_processed=false,status='WAIVERS_OPEN';
  insert into public.waiver_claims(league_id,user_id,player_to_add,player_to_drop,priority_order,gameweek)
  values(v_league,v_user,900037,900051,1,1) returning id into v_claim;
  v_result := public.process_league_waivers(v_league,1);
  if not coalesce((v_result->>'success')::boolean,false) or (select status from public.waiver_claims where id=v_claim) <> 'successful'
     or not exists(select 1 from public.rosters where league_id=v_league and player_id=900037) then
    raise exception 'OVERRIDDEN_WAIVER_FAILED: %',v_result;
  end if;
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user,'role','authenticated')::text,true);
  v_result := public.claim_free_agent_with_history(v_league,900011,900007,1);
  if not coalesce((v_result->>'success')::boolean,false) then raise exception 'FREE_AGENT_FAILED: %',v_result; end if;
  update public.league_gameweeks set gw_deadline=now()-interval '1 minute',is_waiver_processed=false where league_id=v_league and gameweek=1;
  insert into public.waiver_claims(league_id,user_id,player_to_add,player_to_drop,priority_order,gameweek)
  values(v_league,v_user,900012,900011,1,1) returning id into v_claim;
  v_result := public.process_league_waivers(v_league,1);
  if v_result->>'error' <> 'GAMEWEEK_DEADLINE_PASSED'
     or (select status from public.waiver_claims where id=v_claim) <> 'pending'
     or not exists(select 1 from public.rosters where league_id=v_league and player_id=900011)
     or exists(select 1 from public.rosters where league_id=v_league and player_id=900012) then
    raise exception 'EXPIRED_WINDOW_NOT_BLOCKED: %',v_result;
  end if;
  raise notice 'OVERRIDE_WAIVER_FREE_AGENT_EXPIRED_GUARD_PASSED';
end;
$test$;
rollback;
