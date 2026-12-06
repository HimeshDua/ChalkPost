begin;

alter table public.tests
  add column if not exists revision integer not null default 1 check (revision > 0);

commit;
