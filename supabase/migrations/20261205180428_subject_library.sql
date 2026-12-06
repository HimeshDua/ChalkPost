begin;

create function private.is_library_teacher()
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.memberships where user_id = auth.uid() and role = 'teacher'
  );
$$;
revoke all on function private.is_library_teacher() from public, anon, authenticated;
grant execute on function private.is_library_teacher() to authenticated;
grant usage on schema private to authenticated;

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120 and name !~ '[[:cntrl:]]'),
  used_bytes integer not null default 0 check (used_bytes between 0 and 10485760),
  created_at timestamptz not null default now()
);
create index subjects_owner_idx on public.subjects(owner_id);

create table public.subject_sources (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160 and title !~ '[[:cntrl:]]'),
  kind text not null check (kind in ('pdf','text','notes','past_paper','test')),
  byte_size integer not null check (byte_size between 1 and 10485760),
  content text not null check (char_length(btrim(content, E' \n\r\t')) > 0 and octet_length(content) <= 10485760),
  created_at timestamptz not null default now()
);
create index subject_sources_subject_idx on public.subject_sources(subject_id, created_at, id);

alter table public.subjects enable row level security;
alter table public.subject_sources enable row level security;
revoke all on public.subjects, public.subject_sources from public, anon, authenticated;
grant select, delete on public.subjects, public.subject_sources to authenticated;
grant insert (name), update (name) on public.subjects to authenticated;
grant insert (subject_id,title,kind,byte_size,content), update (title,kind,byte_size,content)
  on public.subject_sources to authenticated;

create policy teachers_own_subjects on public.subjects for all to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_library_teacher()))
  with check (owner_id = (select auth.uid()) and (select private.is_library_teacher()));
create policy teachers_own_sources on public.subject_sources for all to authenticated
  using (exists (select 1 from public.subjects s where s.id = subject_id))
  with check (exists (select 1 from public.subjects s where s.id = subject_id));

-- The parent counter is locked and updated atomically, including during replacement.
-- Counting max(original bytes, extracted UTF-8 bytes) prevents compressed PDFs or
-- understated caller sizes from bypassing the subject limit.
create function private.account_subject_bytes()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  difference integer;
begin
  if tg_op = 'DELETE' then
    update public.subjects set used_bytes = used_bytes - old.byte_size where id = old.subject_id;
    return old;
  end if;
  if not private.is_library_teacher() then
    raise exception 'Only teachers can change subject material.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.subject_id is distinct from old.subject_id then
    raise exception 'A source cannot be moved to another subject.' using errcode = '22023';
  end if;
  if new.byte_size is null or new.byte_size < 1 or new.byte_size > 10485760 then
    raise exception 'Each source must fit within the 10 MB subject limit.' using errcode = '22023';
  end if;
  new.byte_size := greatest(new.byte_size, octet_length(new.content));
  difference := new.byte_size - case when tg_op = 'UPDATE' then old.byte_size else 0 end;
  update public.subjects set used_bytes = used_bytes + difference
    where id = new.subject_id and owner_id = auth.uid()
      and used_bytes + difference between 0 and 10485760;
  if not found then
    if exists (select 1 from public.subjects where id = new.subject_id and owner_id = auth.uid()) then
      raise exception 'This subject has reached its 10 MB limit. Remove a source or use a smaller file.' using errcode = '22023';
    end if;
    raise exception 'This subject is unavailable.' using errcode = '42501';
  end if;
  new.title := btrim(new.title);
  return new;
end;
$$;
revoke all on function private.account_subject_bytes() from public, anon, authenticated;
create trigger subject_source_bytes before insert or update or delete on public.subject_sources
  for each row execute function private.account_subject_bytes();

create table private.ai_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  window_requests integer not null,
  usage_day date not null,
  day_requests integer not null
);
alter table private.ai_usage enable row level security;
revoke all on private.ai_usage from public, anon, authenticated;

create function private.consume_ai_quota()
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  request_time timestamptz := clock_timestamp();
  request_day date := (request_time at time zone 'UTC')::date;
  usage private.ai_usage%rowtype;
begin
  if not private.is_library_teacher() then
    raise exception 'Only teachers can generate questions.' using errcode = '42501';
  end if;
  insert into private.ai_usage(user_id,window_started_at,window_requests,usage_day,day_requests)
    values (auth.uid(),request_time,0,request_day,0) on conflict (user_id) do nothing;
  select * into usage from private.ai_usage where user_id = auth.uid() for update;
  if usage.usage_day <> request_day then usage.day_requests := 0; end if;
  if usage.window_started_at <= request_time - interval '1 minute' then
    usage.window_started_at := request_time;
    usage.window_requests := 0;
  end if;
  if usage.window_requests >= 12 or usage.day_requests >= 100 then return false; end if;
  update private.ai_usage set
    window_started_at = usage.window_started_at, window_requests = usage.window_requests + 1,
    usage_day = request_day, day_requests = usage.day_requests + 1
    where user_id = auth.uid();
  return true;
end;
$$;
create function public.consume_ai_quota()
returns boolean language sql security invoker set search_path = ''
as $$ select private.consume_ai_quota(); $$;
revoke all on function private.consume_ai_quota(), public.consume_ai_quota() from public, anon, authenticated;
grant execute on function private.consume_ai_quota(), public.consume_ai_quota() to authenticated;

commit;
