-- Local-only, rolled back: simulate a processor error in one league and prove
-- both scheduler entry points still process a different league.
begin;
create or replace function public.process_league_waivers(p_league_id uuid, p_gameweek integer)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if exists(select 1 from public.leagues where id=p_league_id and name='LOCAL FORCED WAIVER FAILURE') then
    raise exception 'LOCAL_INJECTED_FAILURE';
  end if;
  update public.league_gameweeks set is_waiver_processed=true where league_id=p_league_id and gameweek=p_gameweek;
  return jsonb_build_object('success',true);
end;
$$;
do $test$
declare
  v_bad uuid := '10000000-0000-4000-8000-000000000001';
  v_good uuid := '20000000-0000-4000-8000-000000000001';
  v_user uuid := '00000000-0000-4000-8000-000000000001';
begin
  insert into public.leagues(id,name,commissioner_id,draft_status,status,roster_type,max_size,invite_code,code)
  values(v_bad,'LOCAL FORCED WAIVER FAILURE',v_user,'COMPLETED','IN_SEASON','STRICT',3,'BADWAIV','BADWAIV'),
        (v_good,'LOCAL HEALTHY WAIVER',v_user,'COMPLETED','IN_SEASON','STRICT',3,'GOODWAIV','GOODWAIV');
  insert into public.league_gameweeks(league_id,gameweek,gw_deadline,waiver_deadline,is_waiver_processed,is_current,is_finished,status)
  values(v_bad,1,now()+interval '1 hour',now()-interval '1 minute',false,true,false,'WAIVERS_OPEN'),
        (v_good,1,now()+interval '1 hour',now()-interval '1 minute',false,true,false,'WAIVERS_OPEN')
  on conflict(league_id,gameweek) do update set gw_deadline=excluded.gw_deadline,waiver_deadline=excluded.waiver_deadline,is_waiver_processed=false,status='WAIVERS_OPEN';
  perform public.check_and_process_due_waivers();
  if not (select is_waiver_processed from public.league_gameweeks where league_id=v_good and gameweek=1)
     or (select is_waiver_processed from public.league_gameweeks where league_id=v_bad and gameweek=1) then
    raise exception 'LEGACY_SCHEDULER_ISOLATION_FAILED';
  end if;
  update public.league_gameweeks set is_waiver_processed=false where league_id=v_good and gameweek=1;
  perform public.process_due_league_waivers();
  if not (select is_waiver_processed from public.league_gameweeks where league_id=v_good and gameweek=1)
     or (select is_waiver_processed from public.league_gameweeks where league_id=v_bad and gameweek=1) then
    raise exception 'LIFECYCLE_SCHEDULER_ISOLATION_FAILED';
  end if;
  raise notice 'BOTH_SCHEDULER_ISOLATION_TESTS_PASSED';
end;
$test$;
rollback;
