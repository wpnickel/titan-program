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
create function t.cid(n text) returns uuid language sql as $$ select id from ids where name = n $$;
insert into auth.users (id, email) values ('f0000000-0000-0000-0000-000000000003', 'u3@test');
insert into public.profiles (id, email, first_name, last_name, preset, scope, can_report) values
  ('f0000000-0000-0000-0000-000000000003', 'u3@test', 'Wanda', 'Council', 'warranty_council', 'assigned', false);

create function t.wjson(p_name text, p_warranty boolean, p_level text default '', p_addr text default '') returns jsonb language sql as $$
  select jsonb_build_object('rep_id', '11111111-0000-0000-0000-000000000001', 'entry_month', '2026-10-01', 'sale_date', '2026-10-05',
    'business_name', p_name, 'customer_type', 'existing', 'term_months', 36, 'install_amount', 2000, 'rmr_amount', 100,
    'warranty_level', p_level, 'warranty_address', p_addr,
    'products', case when p_warranty then jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where key = 'warranty'), 'quantity', 1)) else '[]'::jsonb end)
$$;

-- Entry: a warranty needs its level and address -----------------------------------------------------------
select t.as_user('f0000000-0000-0000-0000-000000000002');
select t.throws('a new card with a warranty needs the details', $q$select public.save_tally_card(t.wjson('W Missing', true))$q$);
select t.throws('a warranty level needs an address', $q$select public.save_tally_card(t.wjson('W Half', true, '10000', ''))$q$);
select t.throws('the level must be one of the five', $q$select public.save_tally_card(t.wjson('W Odd', true, '7000', '1 Main St'))$q$);
insert into ids select 'w1', public.save_tally_card(t.wjson('Alpha Warranty Co', true, '10000', '12 Oak Street, Dallas TX 75201'));
select t.eq('details are saved on the card', $q$select count(*) from public.tally_cards where id = t.cid('w1') and warranty_level = 10000 and warranty_address like '12 Oak%'$q$, 1);
insert into ids select 'plain', public.save_tally_card(t.wjson('No Warranty Co', false, '25000', '9 Elm St'));
select t.eq('details are dropped when there is no warranty on the card', $q$select count(*) from public.tally_cards where id = t.cid('plain') and warranty_level is null and warranty_address is null$q$, 0 + 1);
select public.save_tally_card(t.wjson('Alpha Warranty Co', false) || jsonb_build_object('id', t.cid('w1')));
select t.eq('taking the warranty off the card clears its details', $q$select count(*) from public.tally_cards where id = t.cid('w1') and warranty_level is null$q$, 1);
select t.as_owner();

-- A card that existed before this feature (warranty, no details) can still be edited; a new draft cannot be submitted without them.
insert into ids select 'old', t.mk('Old Warranty Co', 'existing', 36, '2026-10-01', 'warranty');
select t.as_user('f0000000-0000-0000-0000-000000000002');
select public.save_tally_card(t.wjson('Old Warranty Co', true) || jsonb_build_object('id', t.cid('old')));
select t.eq('an older card with a warranty but no details can still be saved', $q$select count(*) from public.tally_cards where id = t.cid('old')$q$, 1);
select t.as_owner();
update public.tally_cards set submitted = false where id = t.cid('old');
select t.as_user('f0000000-0000-0000-0000-000000000002');
select t.throws('a new card with a warranty cannot be submitted without details', $q$select public.submit_tally_card(t.cid('old'))$q$);
select t.as_owner();
update public.tally_cards set legacy_id = 900001 where id = t.cid('old');
select t.as_user('f0000000-0000-0000-0000-000000000002');
select public.submit_tally_card(t.cid('old'));
select t.eq('imported history is exempt', $q$select count(*) from public.tally_cards where id = t.cid('old') and submitted$q$, 1);
select t.as_owner();

-- Review: only after the audit is finalized, only by the council and the super admin ------------------------
insert into ids select 'a', t.mk('Alpha Warranty Co', 'existing', 36, '2026-10-01', 'warranty');
insert into ids select 'b', t.mk('Bravo Warranty Co', 'existing', 36, '2026-10-01', 'warranty');
insert into ids select 'nw', t.mk('Plain Co', 'existing', 36, '2026-10-01', 's1000');
update public.tally_cards set warranty_level = 15000, warranty_address = '1 First Ave' where id = t.cid('a');
update public.tally_cards set warranty_level = 25000, warranty_address = '2 Second Ave' where id = t.cid('b');
select t.as_user('f0000000-0000-0000-0000-000000000003');
select t.eq('nothing is available before the month is finalized', $q$select count(*) from public.warranty_months()$q$, 0);
select t.throws('and a review cannot be saved yet', $q$select public.warranty_review(t.cid('a'), true, '')$q$);
select t.as_owner();
select t.as_user('f0000000-0000-0000-0000-000000000001');
select public.start_audit('2026-10-01');
select public.finalize_month('2026-10-01');
select t.as_user('f0000000-0000-0000-0000-000000000003');
select t.eq('a finalized month shows with its warranties', $q$select total from public.warranty_months() where month_start = '2026-10-01'$q$, 2);
select t.eq('none approved yet', $q$select approved from public.warranty_months() where month_start = '2026-10-01'$q$, 0);
select t.eq('the list holds only cards with a warranty', $q$select count(*) from public.warranty_list('2026-10-01')$q$, 2);
select t.eq('the list shows the level and address', $q$select count(*) from public.warranty_list('2026-10-01') where business_name = 'Alpha Warranty Co' and warranty_level = 15000 and warranty_address = '1 First Ave'$q$, 1);
select public.warranty_review(t.cid('a'), true, 'Matches the contract');
select t.eq('approving counts', $q$select approved from public.warranty_months() where month_start = '2026-10-01'$q$, 1);
select t.eq('the approver and note are kept', $q$select count(*) from public.warranty_list('2026-10-01') where business_name = 'Alpha Warranty Co' and approved_at is not null and approved_by_name = 'Wanda Council' and note = 'Matches the contract'$q$, 1);
select public.warranty_review(t.cid('a'), false, 'Address needs checking');
select t.eq('an approval can be taken back, keeping the note', $q$select count(*) from public.warranty_list('2026-10-01') where business_name = 'Alpha Warranty Co' and approved_at is null and note = 'Address needs checking'$q$, 1);
select t.throws('a card with no warranty cannot be reviewed', $q$select public.warranty_review(t.cid('nw'), true, '')$q$);
select t.eq('the council cannot read tally cards directly', $q$select count(*) from public.tally_cards$q$, 0);
select t.throws('the council has no audit access', $q$select * from public.audit_queue('2026-10-01')$q$);
select t.as_user('f0000000-0000-0000-0000-000000000002');
select t.throws('a team admin cannot open the warranty list', $q$select * from public.warranty_list('2026-10-01')$q$);
select t.throws('or approve a warranty', $q$select public.warranty_review(t.cid('b'), true, '')$q$);
select t.as_user('f0000000-0000-0000-0000-000000000001');
select t.eq('the super admin sees the same list', $q$select count(*) from public.warranty_list('2026-10-01')$q$, 2);
select public.reopen_month('2026-10-01', 'Fixing a card');
select t.eq('a reopened month disappears from the list', $q$select count(*) from public.warranty_months()$q$, 0);
select t.as_owner();
