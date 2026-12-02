-- One-time, user-authorised closure. This never updates squad or roster data.
do $$
declare v_count integer;
begin
  update public.waiver_claims w
  set status = 'failed',
      failure_reason = 'This claim could not be processed because of a system error before the gameweek deadline. No squad changes were made.',
      processed_at = pg_catalog.now()
  from public.league_gameweeks lg
  where w.league_id = 'a2ce5602-2b8a-45f0-bfe4-b7e8e9f985cd'
    and w.gameweek in (11, 12, 13)
    and w.status = 'pending'
    and lg.league_id = w.league_id and lg.gameweek = w.gameweek
    and lg.gw_deadline < pg_catalog.now();
  get diagnostics v_count = row_count;
  if v_count <> 14 then
    raise exception 'Expected exactly 14 expired claims; updated %, rolling back', v_count;
  end if;
end;
$$;
