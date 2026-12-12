-- One-off backfill: one payment per existing member from their current amount_paid,
-- dated on join_date (the only date available). Run once in the SQL Editor after schema.sql.
-- Skips members that already have any payment, so re-running is harmless.
insert into public.payments (member_id, member_name, amount, paid_at)
select m.id, m.name, m.amount_paid, m.join_date::timestamptz
from public.members m
where coalesce(m.amount_paid, 0) > 0
  and not exists (select 1 from public.payments p where p.member_id = m.id);
