-- Roster validation and waiver pre-validation must resolve league overrides
-- in exactly the same way for both the incoming player and existing squad.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  select pg_catalog.pg_get_functiondef('public.validate_roster_entry()'::regprocedure) into v_definition;
  v_old := 'select case upper(p.element_type::text)';
  v_new := 'select case upper(coalesce(lpo.custom_position, p.element_type::text))';
  if strpos(v_definition, v_old) = 0 then raise exception 'Unexpected roster position lookup'; end if;
  v_definition := replace(v_definition, v_old, v_new);
  v_old := 'from public.players p' || E'\n' || '  where p.id = new.player_id;';
  v_new := 'from public.players p' || E'\n' || '  left join public.league_player_overrides lpo on lpo.league_id = new.league_id and lpo.player_id = p.id' || E'\n' || '  where p.id = new.player_id;';
  if strpos(v_definition, v_old) = 0 then raise exception 'Unexpected incoming player lookup'; end if;
  v_definition := replace(v_definition, v_old, v_new);
  v_old := 'join public.players p on p.id = r.player_id' || E'\n' || '    where r.league_id = new.league_id';
  v_new := 'join public.players p on p.id = r.player_id' || E'\n' || '    left join public.league_player_overrides lpo on lpo.league_id = r.league_id and lpo.player_id = p.id' || E'\n' || '    where r.league_id = new.league_id';
  if strpos(v_definition, v_old) = 0 then raise exception 'Unexpected roster player lookup'; end if;
  v_definition := replace(v_definition, v_old, v_new);
  v_old := 'and case upper(p.element_type::text)';
  v_new := 'and case upper(coalesce(lpo.custom_position, p.element_type::text))';
  if strpos(v_definition, v_old) = 0 then raise exception 'Unexpected roster position count'; end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;

-- A rejected roster-cap change is an invalid claim, not a fatal batch error.
do $migration$
declare
  v_definition text;
  v_old constant text := $old$          when unique_violation then$old$;
  v_new constant text := $new$          when raise_exception then
            if SQLERRM not like 'FLEXIBLE_ROSTER_CAP:%' and SQLERRM not like 'STRICT_ROSTER_CAP:%' then
              raise;
            end if;
            update public.waiver_claims
            set status = 'failed', failure_reason = 'INVALID_ROSTER',
                processed_at = pg_catalog.now(), gameweek = p_gameweek
            where id = v_claim.id;
            v_failure_count := v_failure_count + 1;
          when unique_violation then$new$;
begin
  select pg_catalog.pg_get_functiondef('public.process_league_waivers(uuid,integer)'::regprocedure) into v_definition;
  if strpos(v_definition, v_old) = 0 then raise exception 'Unexpected waiver exception handler'; end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;

-- An unexpected error in one league must not roll back other league windows.
create or replace function public.check_and_process_due_waivers()
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_league record;
begin
  for v_league in
    select league_id, gameweek from public.league_gameweeks
    where waiver_deadline is not null and waiver_deadline <= pg_catalog.now()
      and gw_deadline > pg_catalog.now() and not coalesce(is_waiver_processed, false)
  loop
    begin
      perform public.process_league_waivers(v_league.league_id, v_league.gameweek);
    exception when others then
      raise warning 'Waiver processing failed for league %, gameweek %: %', v_league.league_id, v_league.gameweek, sqlerrm;
    end;
  end loop;
end;
$$;

-- The separate lifecycle worker also visits due windows; isolate its errors
-- and exclude expired or missing gameweek deadlines at the query boundary.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  select pg_catalog.pg_get_functiondef('public.process_due_league_waivers()'::regprocedure) into v_definition;
  v_old := 'and lg.waiver_deadline <= pg_catalog.now()';
  v_new := 'and lg.waiver_deadline <= pg_catalog.now() and lg.gw_deadline > pg_catalog.now()';
  if strpos(v_definition, v_old) = 0 then raise exception 'Unexpected lifecycle waiver filter'; end if;
  v_definition := replace(v_definition, v_old, v_new);
  v_old := $old$    v_result := public.process_league_waivers(v_due.league_id, v_due.gameweek);
    if coalesce((v_result ->> 'success')::boolean, false) then
      v_processed := v_processed + 1;
    end if;$old$;
  v_new := $new$    begin
      v_result := public.process_league_waivers(v_due.league_id, v_due.gameweek);
      if coalesce((v_result ->> 'success')::boolean, false) then
        v_processed := v_processed + 1;
      end if;
    exception when others then
      raise warning 'Waiver processing failed for league %, gameweek %: %', v_due.league_id, v_due.gameweek, sqlerrm;
    end;$new$;
  if strpos(v_definition, v_old) = 0 then raise exception 'Unexpected lifecycle waiver loop'; end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;
