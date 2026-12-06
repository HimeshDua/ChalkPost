begin;

create function private.canonical_library_subject(p_name text)
returns text language sql immutable strict set search_path = ''
as $$
  select case lower(btrim(p_name, U&' \00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') collate "C")
    when 'math' then 'Math'
    when 'maths' then 'Math'
    when 'mathematics' then 'Math'
    when 'physics' then 'Physics'
    when 'chemistry' then 'Chemistry'
    when 'isl/ethic' then 'ISL/Ethic'
    when 'pst' then 'PST'
  end;
$$;
revoke all on function private.canonical_library_subject(text) from public, anon, authenticated;
grant execute on function private.canonical_library_subject(text) to authenticated;

alter table public.subjects add column canonical_name text
  generated always as (private.canonical_library_subject(name)) stored;

do $$
begin
  if exists (
    select 1 from public.subjects where canonical_name is not null
    group by owner_id, canonical_name having count(*) > 1
  ) then
    raise exception 'Resolve duplicate library subjects before applying this migration.' using errcode = '23505';
  end if;
end;
$$;
alter table public.subjects add constraint subjects_owner_canonical_name_key
  unique (owner_id, canonical_name);

create function public.get_or_create_subject(p_name text)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  subject_name text := private.canonical_library_subject(p_name);
  subject_id uuid;
begin
  if subject_name is null then
    raise exception 'Choose a library subject.' using errcode = '22023';
  end if;
  insert into public.subjects(name) values (subject_name)
    on conflict (owner_id, canonical_name) do nothing
    returning id into subject_id;
  if subject_id is not null then return subject_id; end if;

  -- Use a new snapshot after a competing insert commits.
  select id into subject_id from public.subjects
    where owner_id = auth.uid() and canonical_name = subject_name;
  if subject_id is null then
    raise exception 'This subject changed. Try saving again.' using errcode = '40001';
  end if;
  return subject_id;
end;
$$;
revoke all on function public.get_or_create_subject(text) from public, anon, authenticated;
grant execute on function public.get_or_create_subject(text) to authenticated;

alter table public.subject_sources add column version integer not null default 1;

create function private.bump_subject_source_version()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
revoke all on function private.bump_subject_source_version() from public, anon, authenticated;
create trigger subject_source_version before update on public.subject_sources
  for each row execute function private.bump_subject_source_version();

revoke update, delete on public.subject_sources from public, anon, authenticated;
revoke update (title, kind, byte_size, content) on public.subject_sources from public, anon, authenticated;

create function private.update_subject_source(
  p_source_id uuid, p_version integer, p_title text, p_kind text, p_byte_size integer, p_content text
)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_library_teacher() then
    raise exception 'Only teachers can change subject material.' using errcode = '42501';
  end if;
  update public.subject_sources source
    set title = p_title, kind = p_kind, byte_size = p_byte_size, content = p_content
    where source.id = p_source_id and source.version = p_version
      and exists (
        select 1 from public.subjects subject
        where subject.id = source.subject_id and subject.owner_id = auth.uid()
      );
  return found;
end;
$$;

create function public.update_subject_source(
  p_source_id uuid, p_version integer, p_title text, p_kind text, p_byte_size integer, p_content text
)
returns boolean language sql security invoker set search_path = ''
as $$
  select private.update_subject_source(p_source_id, p_version, p_title, p_kind, p_byte_size, p_content);
$$;
revoke all on function private.update_subject_source(uuid, integer, text, text, integer, text),
  public.update_subject_source(uuid, integer, text, text, integer, text) from public, anon, authenticated;
grant execute on function private.update_subject_source(uuid, integer, text, text, integer, text),
  public.update_subject_source(uuid, integer, text, text, integer, text) to authenticated;

create function private.delete_subject_source(p_source_id uuid, p_version integer)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_library_teacher() then
    raise exception 'Only teachers can change subject material.' using errcode = '42501';
  end if;
  delete from public.subject_sources source
    where source.id = p_source_id and source.version = p_version
      and exists (
        select 1 from public.subjects subject
        where subject.id = source.subject_id and subject.owner_id = auth.uid()
      );
  return found;
end;
$$;

create function public.delete_subject_source(p_source_id uuid, p_version integer)
returns boolean language sql security invoker set search_path = ''
as $$
  select private.delete_subject_source(p_source_id, p_version);
$$;
revoke all on function private.delete_subject_source(uuid, integer),
  public.delete_subject_source(uuid, integer) from public, anon, authenticated;
grant execute on function private.delete_subject_source(uuid, integer),
  public.delete_subject_source(uuid, integer) to authenticated;

commit;
