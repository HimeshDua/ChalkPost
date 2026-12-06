begin;

-- Only server-set app metadata activates provisioning. User metadata is ignored.
-- GoTrue inserts the user before updating app metadata. Defer until its transaction ends.
create function private.provision_new_teacher()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  provision jsonb;
  actor_id uuid;
  class_ids uuid[];
  teacher_name text;
  matched integer;
begin
  -- NEW is the original INSERT snapshot and does not contain GoTrue's later update.
  select account.raw_app_meta_data -> 'chalkpost_teacher_provision' into provision
  from auth.users as account where account.id = new.id;
  if provision is null then
    return new;
  end if;
  if jsonb_typeof(provision) is distinct from 'object'
    or jsonb_typeof(provision -> 'actor_id') is distinct from 'string'
    or jsonb_typeof(provision -> 'display_name') is distinct from 'string'
    or jsonb_typeof(provision -> 'class_ids') is distinct from 'array' then
    raise exception 'Invalid teacher provisioning details.' using errcode = '22023';
  end if;
  actor_id := (provision ->> 'actor_id')::uuid;
  -- Hold this lock through account creation so revocation cannot race provisioning.
  perform 1 from auth.users
  where id = actor_id and raw_app_meta_data ->> 'chalkpost_role' = 'super_admin'
  for share;
  if not found then
    raise exception 'Only a current super admin can create teachers.' using errcode = '42501';
  end if;
  teacher_name := btrim(provision ->> 'display_name');
  if teacher_name = '' or char_length(teacher_name) > 80
    or teacher_name !~ '[[:alpha:]]' or teacher_name ~ '[[:cntrl:]<>]'
    or teacher_name ~ U&'[\202A-\202E\2066-\2069]' then
    raise exception 'Invalid teacher display name.' using errcode = '22023';
  end if;
  if jsonb_array_length(provision -> 'class_ids') not between 1 and 100
    or exists (select 1 from jsonb_array_elements(provision -> 'class_ids') as item where jsonb_typeof(item) <> 'string') then
    raise exception 'Choose between 1 and 100 classes.' using errcode = '22023';
  end if;
  select array_agg(item::uuid) into class_ids
  from jsonb_array_elements_text(provision -> 'class_ids') as item;
  if cardinality(class_ids) <> (select count(distinct item) from unnest(class_ids) as item) then
    raise exception 'Choose each class once.' using errcode = '22023';
  end if;
  -- Lock in ID order, preventing deletion until every membership is inserted.
  perform 1 from public.classes where id = any(class_ids) order by id for key share;
  get diagnostics matched = row_count;
  if matched <> cardinality(class_ids) then
    raise exception 'A selected class no longer exists.' using errcode = '22023';
  end if;
  insert into public.memberships (class_id, user_id, role, display_name)
  select class_id, new.id, 'teacher', teacher_name from unnest(class_ids) as class_id;
  -- Do not repeat one-shot class IDs and names in every future access token.
  update auth.users
  set raw_app_meta_data = raw_app_meta_data - 'chalkpost_teacher_provision'
  where id = new.id;
  return new;
end;
$$;

revoke all on function private.provision_new_teacher() from public, anon, authenticated, service_role;
create constraint trigger chalkpost_provision_new_teacher
  after insert on auth.users
  deferrable initially deferred
  for each row execute function private.provision_new_teacher();

-- Refuse account creation when the required atomic-provisioning migration is missing.
create function public.teacher_provisioning_ready()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from pg_catalog.pg_trigger as trigger
    join pg_catalog.pg_class as relation on relation.oid = trigger.tgrelid
    join pg_catalog.pg_namespace as schema on schema.oid = relation.relnamespace
    join pg_catalog.pg_proc as handler on handler.oid = trigger.tgfoid
    join pg_catalog.pg_namespace as handler_schema on handler_schema.oid = handler.pronamespace
    where schema.nspname = 'auth' and relation.relname = 'users'
      and trigger.tgname = 'chalkpost_provision_new_teacher'
      and trigger.tgdeferrable and trigger.tginitdeferred and trigger.tgenabled in ('O', 'A')
      and handler_schema.nspname = 'private' and handler.proname = 'provision_new_teacher'
  );
$$;
revoke all on function public.teacher_provisioning_ready() from public, anon, authenticated;
grant execute on function public.teacher_provisioning_ready() to service_role;

-- Edge Functions use this key only after fresh Auth super-admin authorization.
grant select on public.classes to service_role;

commit;
