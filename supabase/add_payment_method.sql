-- One-off: add payments.method (Cash / UPI / Card) and backfill older payments as Cash.
-- Safe to re-run. Run in the Supabase SQL Editor.

begin;

alter table public.payments
    add column if not exists method text check (method in ('Cash', 'UPI', 'Card'));

-- Payments recorded before the method selector existed default to Cash
update public.payments
set method = 'Cash'
where method is null;

commit;
