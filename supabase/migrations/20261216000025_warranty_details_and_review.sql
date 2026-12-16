-- Warranty details on a tally card, and the warranty council's review of them.
-- Each card with a Sonitrol Warranty carries one level and the address of the business where the warranty system is installed.
alter table public.tally_cards
  add column warranty_level integer check (warranty_level in (5000, 10000, 15000, 20000, 25000)),
  add column warranty_address text,
  add constraint warranty_details_together check ((warranty_level is null) = (warranty_address is null));

create or replace function public.save_tally_card(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_rep uuid := nullif(p ->> 'rep_id', '')::uuid;
  v_month date := nullif(p ->> 'entry_month', '')::date;
  v_sale date := nullif(p ->> 'sale_date', '')::date;
  v_dealer uuid;
  v_wlevel int := nullif(p ->> 'warranty_level', '')::int;
  v_waddr text := nullif(trim(coalesce(p ->> 'warranty_address', '')), '');
  v_has_w boolean;
  old public.tally_cards;
  me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from public.profiles where id = me and active) then
    raise exception 'Please sign in again.';
  end if;
  if v_rep is null or v_month is null or v_sale is null then raise exception 'Choose the salesperson, the month and the sale date.'; end if;
  if coalesce(trim(p ->> 'business_name'), '') = '' then raise exception 'Enter the business name.'; end if;
  if v_month <> date_trunc('month', v_month)::date then raise exception 'Invalid month.'; end if;
  if not app.can_enter_for_rep(v_rep) then raise exception 'You cannot enter cards for that salesperson.'; end if;
  if not app.month_allows_entry(v_month) then raise exception 'That month is not open for entry.'; end if;
  select dealership_id into v_dealer from public.reps where id = v_rep;

  -- Warranty details: only kept while a Sonitrol Warranty is on the card.
  select exists (
    select 1 from jsonb_array_elements(coalesce(p -> 'products', '[]'::jsonb)) x
      join public.products pr on pr.id = (x ->> 'product_id')::uuid
     where pr.key = 'warranty' and coalesce((x ->> 'quantity')::int, 0) > 0) into v_has_w;

  if v_id is not null then
    select * into old from public.tally_cards where id = v_id and deleted_at is null;
    if old.id is null then raise exception 'Card not found.'; end if;
    if not app.can_enter_for_rep(old.rep_id) then raise exception 'You cannot change that card.'; end if;
    if not app.month_allows_entry(old.entry_month) then raise exception 'That card is in a month that is closed for changes.'; end if;
    if v_has_w then
      if (v_wlevel is null) <> (v_waddr is null) then raise exception 'Enter both the warranty level and the address where the warranty system is installed.'; end if;
      if v_wlevel is not null and v_wlevel not in (5000, 10000, 15000, 20000, 25000) then raise exception 'Choose a warranty level.'; end if;
      -- Required on new cards. A card that already existed without details (older cards) is left alone.
      if v_wlevel is null and old.warranty_level is not null then raise exception 'Enter the warranty level and the address where the warranty system is installed.'; end if;
    else
      v_wlevel := null; v_waddr := null;
    end if;
    update public.tally_cards set
      dealership_id = v_dealer, rep_id = v_rep, entry_month = v_month, sale_date = v_sale,
      business_name = trim(p ->> 'business_name'), zip_code = nullif(trim(p ->> 'zip_code'), ''),
      industry_id = nullif(p ->> 'industry_id', '')::uuid,
      customer_type = coalesce(nullif(p ->> 'customer_type', ''), 'existing')::public.customer_type,
      addendum = coalesce((p ->> 'addendum')::boolean, false),
      contract_number = nullif(trim(p ->> 'contract_number'), ''),
      term_months = coalesce((p ->> 'term_months')::int, 0),
      install_amount = coalesce((p ->> 'install_amount')::numeric, 0),
      rmr_amount = coalesce((p ->> 'rmr_amount')::numeric, 0),
      comments = nullif(trim(p ->> 'comments'), ''), warranty_level = v_wlevel, warranty_address = v_waddr,
      is_late_entry = v_sale < v_month, updated_at = now()
    where id = v_id;
    -- A submitted card that is edited into something that needs a PDF (a new logo, residential, or TCV of $15,000+) must have one.
    -- Cards that already needed one before the edit are left alone, so old cards can still be corrected.
    if old.submitted
       and not (old.customer_type <> 'existing' or old.tcv >= 15000)
       and not app.upload_requirement_met(v_id) then
      raise exception 'This card now needs a PDF upload (new logos, residential, and TCV of $15,000 or more). Add the PDF, then save.';
    end if;
  else
    if v_has_w then
      if v_wlevel is null or v_waddr is null then raise exception 'Enter the warranty level and the address where the warranty system is installed.'; end if;
      if v_wlevel not in (5000, 10000, 15000, 20000, 25000) then raise exception 'Choose a warranty level.'; end if;
    else
      v_wlevel := null; v_waddr := null;
    end if;
    insert into public.tally_cards (dealership_id, rep_id, entered_by, entry_month, sale_date, business_name, zip_code, industry_id,
      customer_type, addendum, contract_number, term_months, install_amount, rmr_amount, comments, warranty_level, warranty_address, is_late_entry, submitted)
    values (v_dealer, v_rep, me, v_month, v_sale, trim(p ->> 'business_name'), nullif(trim(p ->> 'zip_code'), ''),
      nullif(p ->> 'industry_id', '')::uuid,
      coalesce(nullif(p ->> 'customer_type', ''), 'existing')::public.customer_type,
      coalesce((p ->> 'addendum')::boolean, false), nullif(trim(p ->> 'contract_number'), ''),
      coalesce((p ->> 'term_months')::int, 0), coalesce((p ->> 'install_amount')::numeric, 0),
      coalesce((p ->> 'rmr_amount')::numeric, 0), nullif(trim(p ->> 'comments'), ''), v_wlevel, v_waddr, v_sale < v_month, false)
    returning id into v_id;
  end if;

  delete from public.tally_card_products where card_id = v_id;
  insert into public.tally_card_products (card_id, product_id, quantity)
    select v_id, (x ->> 'product_id')::uuid, (x ->> 'quantity')::int
    from jsonb_array_elements(coalesce(p -> 'products', '[]'::jsonb)) x
    where coalesce((x ->> 'quantity')::int, 0) > 0;
  delete from public.tally_card_lead_sources where card_id = v_id;
  insert into public.tally_card_lead_sources (card_id, lead_source_id)
    select v_id, (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p -> 'lead_source_ids', '[]'::jsonb)) x;

  perform app.refresh_card_score(v_id);
  -- If the card moved to another company or dealership, the old one needs recalculating too.
  if old.id is not null and (old.dealership_id, old.business_key) is distinct from
     (select (dealership_id, business_key) from public.tally_cards where id = v_id) then
    perform app.refresh_company(old.dealership_id, old.business_key);
  end if;
  return v_id;
end $$;

-- A new card with a warranty cannot be submitted without the details. Imported history is left alone.
create or replace function public.submit_tally_card(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.tally_cards;
begin
  select * into c from public.tally_cards where id = p_id and deleted_at is null;
  if c.id is null then raise exception 'Card not found.'; end if;
  if not app.can_enter_for_rep(c.rep_id) then raise exception 'You cannot change that card.'; end if;
  if not app.month_allows_entry(c.entry_month) then raise exception 'That month is not open for entry.'; end if;
  if not app.upload_requirement_met(c.id) then
    raise exception 'This card needs a PDF upload (new logos, residential, and TCV of $15,000 or more).';
  end if;
  if c.legacy_id is null and c.warranty_level is null and exists (
       select 1 from public.tally_card_products cp join public.products pr on pr.id = cp.product_id
        where cp.card_id = c.id and pr.key = 'warranty' and cp.quantity > 0) then
    raise exception 'Enter the warranty level and the address where the warranty system is installed.';
  end if;
  update public.tally_cards set submitted = true, updated_at = now() where id = p_id;
end $$;

-- The warranty council's review: one row per card they have approved or left a note on. Reached only through the functions below.
create table public.warranty_reviews (
  card_id uuid primary key references public.tally_cards (id),
  approved_at timestamptz,
  approved_by uuid references auth.users (id),
  note text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
alter table public.warranty_reviews enable row level security;
create policy warranty_reviews_admin on public.warranty_reviews for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());
create trigger audit_warranty_reviews after insert or update or delete on public.warranty_reviews
  for each row execute function app.audit_change();

-- Council members and the super admin may use the warranty review.
create function app.is_warranty_reviewer() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select preset in ('warranty_council', 'super_admin') from public.profiles where id = auth.uid() and active), false)
$$;

-- Months the council can see: only after the audit is finalized, and only months that have warranties.
create function public.warranty_months()
returns table (month_start date, total integer, approved integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_warranty_reviewer() then raise exception 'You do not have access to that.'; end if;
  return query
  select m.month_start,
         count(*)::int,
         count(*) filter (where r.approved_at is not null)::int
    from public.months m
    join public.tally_cards c on c.entry_month = m.month_start and c.deleted_at is null and c.submitted and c.warranty_level is not null
    left join public.warranty_reviews r on r.card_id = c.id
   where m.status = 'finalized'
   group by m.month_start
   order by m.month_start desc;
end $$;

create function public.warranty_list(p_month date)
returns table (card_id uuid, dealership text, rep_name text, business_name text, contract_number text, sale_date date,
               warranty_level integer, warranty_address text, approved_at timestamptz, approved_by_name text, note text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_warranty_reviewer() then raise exception 'You do not have access to that.'; end if;
  return query
  select c.id, d.name, trim(rp.first_name || ' ' || rp.last_name), c.business_name, c.contract_number, c.sale_date,
         c.warranty_level, c.warranty_address, r.approved_at,
         (select trim(p.first_name || ' ' || p.last_name) from public.profiles p where p.id = r.approved_by), r.note
    from public.tally_cards c
    join public.months m on m.month_start = c.entry_month and m.status = 'finalized'
    join public.dealerships d on d.id = c.dealership_id
    join public.reps rp on rp.id = c.rep_id
    left join public.warranty_reviews r on r.card_id = c.id
   where c.entry_month = p_month and c.deleted_at is null and c.submitted and c.warranty_level is not null
   order by d.name, rp.last_name, rp.first_name, c.business_name;
end $$;

-- Approve (or take back an approval) and keep a note. Only for warranties the council can see.
create function public.warranty_review(p_card uuid, p_approved boolean, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not app.is_warranty_reviewer() then raise exception 'You do not have access to that.'; end if;
  if not exists (
    select 1 from public.tally_cards c join public.months m on m.month_start = c.entry_month and m.status = 'finalized'
     where c.id = p_card and c.deleted_at is null and c.submitted and c.warranty_level is not null) then
    raise exception 'That warranty is not available for review.';
  end if;
  insert into public.warranty_reviews (card_id, approved_at, approved_by, note, updated_by)
  values (p_card, case when p_approved then now() end, case when p_approved then auth.uid() end, v_note, auth.uid())
  on conflict (card_id) do update
    set approved_at = case when p_approved then coalesce(public.warranty_reviews.approved_at, now()) end,
        approved_by = case when p_approved then coalesce(public.warranty_reviews.approved_by, auth.uid()) end,
        note = v_note, updated_at = now(), updated_by = auth.uid();
end $$;

revoke execute on function public.warranty_months(), public.warranty_list(date), public.warranty_review(uuid, boolean, text) from public, anon;
grant execute on function public.warranty_months(), public.warranty_list(date), public.warranty_review(uuid, boolean, text) to authenticated;
