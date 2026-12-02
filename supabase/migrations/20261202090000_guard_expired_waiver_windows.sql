-- Never apply an overdue waiver to a squad after its gameweek deadline.
-- Keep this guard in the processing function itself so it also covers manual
-- commissioner calls and every scheduler, not just one scheduled job.
do $migration$
declare
  v_definition text;
  v_old constant text := $old$  select
    coalesce(ls.initial_waiver_order_rule, 'REVERSE_DRAFT') as initial_waiver_order_rule,$old$;
  v_new constant text := $new$  if v_gameweek_row.gw_deadline is null
     or v_gameweek_row.gw_deadline <= pg_catalog.now() then
    return jsonb_build_object('success', false, 'error', 'GAMEWEEK_DEADLINE_PASSED');
  end if;

  select
    coalesce(ls.initial_waiver_order_rule, 'REVERSE_DRAFT') as initial_waiver_order_rule,$new$;
begin
  select pg_catalog.pg_get_functiondef('public.process_league_waivers(uuid,integer)'::regprocedure)
  into v_definition;
  if pg_catalog.strpos(v_definition, v_old) = 0 then
    raise exception 'Unexpected process_league_waivers definition; deadline safeguard not applied';
  end if;
  execute pg_catalog.replace(v_definition, v_old, v_new);
end;
$migration$;

-- The existing scheduler must not repeatedly visit expired windows.
create or replace function public.check_and_process_due_waivers()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_league record;
begin
  for v_league in
    select league_id, gameweek
    from public.league_gameweeks
    where waiver_deadline is not null
      and waiver_deadline <= pg_catalog.now()
      and gw_deadline > pg_catalog.now()
      and not coalesce(is_waiver_processed, false)
  loop
    perform public.process_league_waivers(v_league.league_id, v_league.gameweek);
  end loop;
end;
$$;
