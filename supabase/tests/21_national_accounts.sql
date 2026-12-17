begin;
insert into public.dealerships (id, name, is_securitas) values
  ('5e000000-0000-0000-0000-000000000005', 'Securitas', true), ('a0000000-0000-0000-0000-00000000000a', 'Dealer A', false);
insert into public.reps (id, dealership_id, first_name, last_name) values
  ('11111111-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'Olive', 'Other'),
  ('11111111-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-00000000000a', 'Otto', 'Other'),
  ('11111111-0000-0000-0000-0000000000a3', 'a0000000-0000-0000-0000-00000000000a', 'Opal', 'Other'),
  ('11111111-0000-0000-0000-0000000000b1', '5e000000-0000-0000-0000-000000000005', 'Sam', 'Secur'),
  ('11111111-0000-0000-0000-0000000000b2', '5e000000-0000-0000-0000-000000000005', 'Sue', 'Secur'),
  ('11111111-0000-0000-0000-0000000000b3', '5e000000-0000-0000-0000-000000000005', 'Zed', 'Secur');
insert into auth.users (id, email) select ('f0000000-0000-0000-0000-00000000000' || g)::uuid, 'u' || g || '@test' from generate_series(1, 5) g;
-- 1 super admin, 2 Securitas salesperson, 3 other-dealership salesperson, 4 manager assigned to Securitas, 5 team admin at Securitas
insert into public.profiles (id, email, first_name, last_name, preset, scope, dealership_id, rep_id, participates_in_rankings, can_enter_own, can_enter_for_dealership, can_report) values
  ('f0000000-0000-0000-0000-000000000001', 'u1@test', 'Admin', 'One', 'super_admin', 'all', null, null, false, false, true, true),
  ('f0000000-0000-0000-0000-000000000002', 'u2@test', 'Sam', 'Secur', 'salesperson_view', 'own', '5e000000-0000-0000-0000-000000000005', '11111111-0000-0000-0000-0000000000b1', true, false, false, false),
  ('f0000000-0000-0000-0000-000000000003', 'u3@test', 'Olive', 'Other', 'salesperson_view', 'own', 'a0000000-0000-0000-0000-00000000000a', '11111111-0000-0000-0000-0000000000a1', true, false, false, false),
  ('f0000000-0000-0000-0000-000000000004', 'u4@test', 'Mia', 'Mgr', 'manager_owner', 'assigned', null, null, false, false, false, true),
  ('f0000000-0000-0000-0000-000000000005', 'u5@test', 'Tia', 'Team', 'team_admin', 'dealership', '5e000000-0000-0000-0000-000000000005', null, false, false, true, false);
insert into public.profile_dealerships (profile_id, dealership_id) values ('f0000000-0000-0000-0000-000000000004', '5e000000-0000-0000-0000-000000000005');

delete from public.months;
insert into public.months (month_start, status) values ('2026-09-01', 'finalized'), ('2026-10-01', 'open'), ('2026-11-01', 'open');
create function t.card(p_rep text, p_month date, p_rmr numeric, p_inst numeric, p_nl boolean, p_pts int) returns void language sql as $$
  insert into public.tally_cards (dealership_id, rep_id, entry_month, sale_date, business_name, customer_type, term_months, install_amount, rmr_amount, points, is_new_logo)
  select r.dealership_id, r.id, p_month, p_month + 3, 'Co ' || gen_random_uuid()::text, 'existing', 36, p_inst, p_rmr, p_pts, p_nl from public.reps r where r.first_name = p_rep
$$;
-- Company-wide the three Dealer A reps beat every Securitas rep; among Securitas, Sam > Sue > Zed.
select t.card('Olive', '2026-10-01', 900, 900, true, 9); select t.card('Otto', '2026-10-01', 800, 800, true, 8); select t.card('Opal', '2026-10-01', 700, 700, true, 7);
select t.card('Sam', '2026-10-01', 300, 300, true, 3); select t.card('Sue', '2026-10-01', 200, 200, true, 2); select t.card('Zed', '2026-10-01', 100, 100, true, 1);
select t.card('Sam', '2026-09-01', 50, 50, true, 1);
-- Sue and Zed become National Accounts salespeople.
update public.reps set national_accounts = true where first_name in ('Sue', 'Zed');
select t.as_user('f0000000-0000-0000-0000-000000000001');
select public.start_audit('2026-10-01'); select public.finalize_month('2026-10-01');
select t.as_owner();

-- Only Securitas salespeople can be National Accounts ------------------------------------------------------------
select t.throws('another dealership cannot have National Accounts reps', $q$update public.reps set national_accounts = true where first_name = 'Olive'$q$);

-- The main boards leave them out -------------------------------------------------------------------------------------
select t.as_user('f0000000-0000-0000-0000-000000000003');
select t.eq('the company board has the four others only', $q$select count(*) from public.board('month', '2026-10-01')$q$, 4);
select t.eq('Sue and Zed are not on the company board', $q$select count(*) from public.board('month', '2026-10-01') where first_name in ('Sue', 'Zed')$q$, 0);
select t.eq('so Sam ranks 4th in RMR, not lower', $q$select count(*) from public.board('month', '2026-10-01') where first_name = 'Sam' and rmr_rank = 4$q$, 1);
select t.eq('a rep at another dealership cannot see the National Accounts board', $q$select count(*) from public.national_board('month', '2026-10-01')$q$, 0);
select t.as_user('f0000000-0000-0000-0000-000000000002');
select t.eq('the Securitas board lists only Sam now', $q$select count(*) from public.securitas_board('month', '2026-10-01')$q$, 1);

-- Their own competition ----------------------------------------------------------------------------------------------
select t.eq('Securitas sees the National Accounts board with Sue and Zed', $q$select count(*) from public.national_board('month', '2026-10-01') where first_name in ('Sue', 'Zed')$q$, 2);
select t.eq('nobody else is on it', $q$select count(*) from public.national_board('month', '2026-10-01')$q$, 2);
select t.eq('they are ranked among themselves: Sue first, Zed second', $q$select count(*) from public.national_board('month', '2026-10-01') where (first_name, rmr_rank, overall_rank) in (('Sue', 1, 1), ('Zed', 2, 2))$q$, 2);
select t.eq('year to date works too', $q$select count(*) from public.national_board('ytd', '2026-10-01') where first_name = 'Sue' and overall_rank = 1$q$, 1);
select t.eq('a month not yet finalized shows nothing', $q$select count(*) from public.national_board('month', '2026-11-01')$q$, 0);
select t.as_owner();

-- The 10th Cronus Trip spot ------------------------------------------------------------------------------------------
select t.as_user('f0000000-0000-0000-0000-000000000003');
select t.eq('the National Accounts winner takes the last spot', $q$select count(*) from public.cronus_trip('2026-10-01') where first_name = 'Sue' and reason = 'National Accounts winner'$q$, 1);
select t.eq('it is the final slot', $q$select ((select slot from public.cronus_trip('2026-10-01') where first_name = 'Sue') = (select max(slot) from public.cronus_trip('2026-10-01')))::int$q$, 1);
select t.eq('Zed does not get a spot', $q$select count(*) from public.cronus_trip('2026-10-01') where first_name = 'Zed'$q$, 0);
select t.eq('there is no separate Securitas leader slot any more', $q$select count(*) from public.cronus_trip('2026-10-01') where reason = 'Securitas leader'$q$, 0);
select t.as_owner();

-- With nobody flagged, the old rule still applies ---------------------------------------------------------------------
update public.reps set national_accounts = false;
select t.as_user('f0000000-0000-0000-0000-000000000003');
select t.eq('there is no National Accounts spot', $q$select count(*) from public.cronus_trip('2026-10-01') where reason = 'National Accounts winner'$q$, 0);
select t.eq('and Sue and Zed are back in the main Cronus picks', $q$select count(*) from public.cronus_trip('2026-10-01') where first_name in ('Sue', 'Zed')$q$, 2);
select t.as_owner();
rollback;
