-- Remove a card's approval while its month is still open for audit work (an in-audit month, or a finalized one that was reopened).
-- The card goes back to "unreviewed". Any adjustment (points / new-logo override and its reason) and notes stay on the card,
-- and scores do not change: approval never affects a score, only adjustments do.
alter table public.card_audit drop constraint card_audit_status_check;
alter table public.card_audit add constraint card_audit_status_check check (status in ('approved', 'adjusted', 'on_hold', 'unreviewed'));

create function public.audit_unapprove(p_card uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_super_admin() then raise exception 'Only the super admin can do that.'; end if;
  if not app.audit_month_is_editable(p_card) then raise exception 'That card is in a finalized month.'; end if;
  update public.card_audit set status = 'unreviewed', reviewed_by = auth.uid(), reviewed_at = now()
   where card_id = p_card and status in ('approved', 'adjusted');
end $$;

-- Approving again: a card that carries an adjustment is Adjusted, otherwise Approved.
create or replace function public.audit_approve(p_card uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_super_admin() then raise exception 'Only the super admin can do that.'; end if;
  if not app.audit_month_is_editable(p_card) then raise exception 'That card is in a finalized month.'; end if;
  insert into public.card_audit (card_id, status, reviewed_by) values (p_card, 'approved', auth.uid())
  on conflict (card_id) do update
    set status = case when public.card_audit.new_logo_override is not null or public.card_audit.points_override is not null then 'adjusted' else 'approved' end,
        reviewed_by = auth.uid(), reviewed_at = now()
    where public.card_audit.status in ('approved', 'on_hold', 'unreviewed');
end $$;

revoke execute on function public.audit_unapprove(uuid) from public, anon;
grant execute on function public.audit_unapprove(uuid) to authenticated;

create or replace function public.card_activity(p_card uuid) returns table (at timestamptz, who text, what text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_super_admin() then raise exception 'Only the super admin can do that.'; end if;
  return query
  select l.at, coalesce(p.first_name || ' ' || p.last_name, 'System'),
         case
           when l.table_name = 'tally_cards' and l.action = 'INSERT' then 'Card created.'
           when l.table_name = 'tally_cards' and l.action = 'UPDATE' and (l.old_row ->> 'submitted') = 'false' and (l.new_row ->> 'submitted') = 'true' then 'Card submitted.'
           when l.table_name = 'tally_cards' and l.action = 'UPDATE' and (l.old_row ->> 'deleted_at') is null and (l.new_row ->> 'deleted_at') is not null then 'Card deleted.'
           when l.table_name = 'tally_cards' and l.action = 'UPDATE' then 'Card edited.'
           when l.table_name = 'card_audit' and l.action = 'DELETE' then 'Audit: hold released.'
           when l.table_name = 'card_audit' and (l.new_row ->> 'status') = 'unreviewed' then 'Audit: approval removed. Back to unreviewed.'
           when l.table_name = 'card_audit' and (l.new_row ->> 'status') = 'on_hold' then 'Audit: waiting for information. ' || coalesce(l.new_row ->> 'notes', '')
           when l.table_name = 'card_audit' then 'Audit: ' || (l.new_row ->> 'status') || coalesce('. ' || (l.new_row ->> 'reason'), '')
                                                  || case when l.new_row ->> 'notes' is distinct from l.old_row ->> 'notes' and l.new_row ->> 'notes' is not null
                                                          then ' Note: ' || (l.new_row ->> 'notes') else '' end
           when l.table_name = 'tally_card_files' and l.action = 'INSERT' then 'PDF added: ' || (l.new_row ->> 'file_name')
           when l.table_name = 'tally_card_files' and l.action = 'DELETE' then 'PDF removed: ' || (l.old_row ->> 'file_name')
           else l.action || ' ' || l.table_name end
  from public.audit_log l left join public.profiles p on p.id = l.actor_id
  where l.row_key = p_card::text and l.table_name in ('tally_cards', 'card_audit')
     or (l.table_name = 'tally_card_files' and coalesce(l.new_row ->> 'card_id', l.old_row ->> 'card_id') = p_card::text)
  order by l.at desc limit 50;
end $$;
