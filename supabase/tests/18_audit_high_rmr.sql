begin;
insert into public.dealerships (id, name) values ('a0000000-0000-0000-0000-00000000000a', 'Dealership A');
insert into public.reps (id, dealership_id, first_name, last_name) values ('11111111-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'Ann', 'A1');
insert into auth.users (id, email) values ('f0000000-0000-0000-0000-000000000001', 'u1@test'), ('f0000000-0000-0000-0000-000000000002', 'u2@test');
insert into public.profiles (id, email, first_name, last_name, preset, scope, dealership_id, rep_id, participates_in_rankings, can_enter_own, can_enter_for_dealership, can_report) values
  ('f0000000-0000-0000-0000-000000000001', 'u1@test', 'Admin', 'One', 'super_admin', 'all', null, null, false, false, true, true),
  ('f0000000-0000-0000-0000-000000000002', 'u2@test', 'Team', 'Admin', 'team_admin', 'dealership', 'a0000000-0000-0000-0000-00000000000a', null, false, false, true, false);
delete from public.months where month_start > '2026-09-01';
insert into public.months (month_start, status) values ('2026-10-01', 'open'), ('2026-11-01', 'open');

create function t.mk(p_name text, p_type text, p_term int, p_month date, p_product text default 's1000', p_sale date default null, p_rmr numeric default 100, p_install numeric default 2000) returns uuid language plpgsql as $$
declare cid uuid;
begin
  insert into public.tally_cards (dealership_id, rep_id, entry_month, sale_date, business_name, customer_type, term_months, install_amount, rmr_amount, is_late_entry, submitted)
  values ('a0000000-0000-0000-0000-00000000000a', '11111111-0000-0000-0000-000000000001', p_month, coalesce(p_sale, p_month + 2), p_name, p_type::public.customer_type, p_term, p_install, p_rmr, coalesce(p_sale, p_month + 2) < p_month, true)
  returning id into cid;
  insert into public.tally_card_products (card_id, product_id, quantity) select cid, id, 1 from public.products where key = p_product;
  perform app.refresh_card_score(cid);
  return cid;
end $$;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;
insert into ids select 'newlogo', t.mk('Riverside Dental', 'new_logo', 36, '2026-10-01');
insert into ids select 'short', t.mk('Short Co', 'existing', 6, '2026-10-01');
insert into ids select 'plain', t.mk('Plain Co', 'existing', 36, '2026-10-01');
insert into ids select 'resi', t.mk('Home Owner', 'residential', 36, '2026-10-01');
insert into ids select 'late', t.mk('Late Co', 'existing', 36, '2026-10-01', p_sale => '2026-09-15');
create function t.cid(n text) returns uuid language sql as $$ select id from ids where name = n $$;
select t.as_user('f0000000-0000-0000-0000-000000000001');
select public.start_audit('2026-10-01');
select t.as_owner();

insert into ids select 'highrmr', t.mk('Pricey Monthly', 'existing', 36, '2026-10-01', p_rmr => 201, p_install => 2000);
insert into ids select 'exact', t.mk('Exactly Ten', 'existing', 36, '2026-10-01', p_rmr => 200, p_install => 2000);
insert into ids select 'noinstall', t.mk('No Install', 'existing', 36, '2026-10-01', p_rmr => 100, p_install => 0);

select t.as_user('f0000000-0000-0000-0000-000000000001');
select t.eq('RMR above 10% of the install is tagged High RMR', $q$select count(*) from public.audit_queue('2026-10-01') where business_name = 'Pricey Monthly' and 'high_rmr' = any (reasons)$q$, 1);
select t.eq('RMR of exactly 10% is not tagged', $q$select count(*) from public.audit_queue('2026-10-01') where business_name = 'Exactly Ten' and 'high_rmr' = any (reasons)$q$, 0);
select t.eq('RMR with no installation is not tagged', $q$select count(*) from public.audit_queue('2026-10-01') where business_name = 'No Install' and 'high_rmr' = any (reasons)$q$, 0);
select t.eq('an ordinary card has no High RMR tag', $q$select count(*) from public.audit_queue('2026-10-01') where business_name = 'Plain Co' and cardinality(reasons) = 0$q$, 1);
select t.as_owner();
