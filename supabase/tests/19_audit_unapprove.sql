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

-- Removing an approval ------------------------------------------------------------------------------------
select t.as_user('f0000000-0000-0000-0000-000000000001');
select public.audit_approve(t.cid('plain'));
select public.audit_approve(t.cid('newlogo'));
select public.audit_adjust(jsonb_build_object('card_id', t.cid('short'), 'points', 3, 'reason', 'Hand count'));
select t.eq('two approved and one adjusted are reviewed', $q$select reviewed from public.audit_months() where month_start = '2026-10-01'$q$, 3);
select t.as_user('f0000000-0000-0000-0000-000000000002');
select t.throws('a team admin cannot remove an approval', $q$select public.audit_unapprove(t.cid('plain'))$q$);
select t.as_user('f0000000-0000-0000-0000-000000000001');
select public.audit_unapprove(t.cid('plain'));
select t.eq('the card goes back to unreviewed', $q$select count(*) from public.audit_queue('2026-10-01') where business_name = 'Plain Co' and audit_status = 'unreviewed'$q$, 1);
select t.eq('it no longer counts as reviewed', $q$select reviewed from public.audit_months() where month_start = '2026-10-01'$q$, 2);
select t.eq('the activity panel says the approval was removed', $q$select count(*) from public.card_activity(t.cid('plain')) where what like 'Audit: approval removed%'$q$, 1);
select public.audit_unapprove(t.cid('short'));
select t.eq('an adjusted card keeps its override when unapproved', $q$select points_override from public.card_audit where card_id = t.cid('short')$q$, 3);
select t.eq('and its points do not change', $q$select points from public.tally_cards where id = t.cid('short')$q$, 3);
select t.eq('it is back in the to-do list', $q$select count(*) from public.audit_queue('2026-10-01') where business_name = 'Short Co' and audit_status = 'unreviewed'$q$, 1);
select public.audit_approve(t.cid('short'));
select t.eq('approving it again makes it Adjusted, not Approved', $q$select count(*) from public.card_audit where card_id = t.cid('short') and status = 'adjusted'$q$, 1);
select public.audit_save_notes(t.cid('newlogo'), 'Checked with the dealer', false);
select public.audit_unapprove(t.cid('newlogo'));
select t.eq('notes stay on an unapproved card', $q$select count(*) from public.card_audit where card_id = t.cid('newlogo') and status = 'unreviewed' and notes = 'Checked with the dealer'$q$, 1);
select public.audit_approve(t.cid('newlogo'));
select t.eq('approving again brings it back as Approved', $q$select count(*) from public.card_audit where card_id = t.cid('newlogo') and status = 'approved'$q$, 1);
select public.audit_unapprove(t.cid('resi'));
select t.eq('a card that was never approved is left alone', $q$select count(*) from public.card_audit where card_id = t.cid('resi')$q$, 0);
select public.audit_approve(t.cid('plain'));
select public.finalize_month('2026-10-01');
select t.throws('a finalized month cannot be changed', $q$select public.audit_unapprove(t.cid('plain'))$q$);
select public.reopen_month('2026-10-01', 'Checking an approval');
select public.audit_unapprove(t.cid('plain'));
select t.eq('after reopening, an approval can be removed', $q$select count(*) from public.card_audit where card_id = t.cid('plain') and status = 'unreviewed'$q$, 1);
select t.as_owner();
