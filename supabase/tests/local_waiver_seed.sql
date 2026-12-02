-- Synthetic data for an isolated local database only; never run on production.
insert into auth.users (id, email, created_at, updated_at)
select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       'test-manager-' || n || '@example.invalid', now(), now()
from generate_series(1, 3) n;

insert into public.players (id, web_name, team_name, element_type, is_active)
select 900000 + n, 'Test Player ' || n, 'Test Club',
  case when n <= 6 then 'GKP' when n <= 30 then 'DEF'
       when n <= 48 then 'MID' else 'FWD' end, true
from generate_series(1, 57) n;

insert into public.gameweeks (gameweek_number, fpl_deadline_time)
select n, now() + (n || ' days')::interval from generate_series(1, 38) n;
