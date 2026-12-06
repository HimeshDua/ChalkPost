begin;

alter table public.classes
  add column avatar_key text,
  add constraint classes_avatar_key_check check (
    avatar_key in ('summit', 'orbit', 'beacon', 'compass', 'oak', 'wave')
  );

create function private.set_class_avatar(p_class_id uuid, p_avatar_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  failed_constraint text;
begin
  if auth.uid() is null or private.class_role(p_class_id) is distinct from 'teacher' then
    raise exception 'You can only change the emblem for classes you teach.' using errcode = '42501';
  end if;

  update public.classes
  set avatar_key = p_avatar_key
  where id = p_class_id;

  if not found then
    raise exception 'This class is unavailable.' using errcode = '42501';
  end if;
exception
  when check_violation then
    get stacked diagnostics failed_constraint = constraint_name;
    if failed_constraint = 'classes_avatar_key_check' then
      raise exception 'Choose one of the available class emblems.' using errcode = '22023';
    end if;
    raise;
end;
$$;

create function public.set_class_avatar(p_class_id uuid, p_avatar_key text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.set_class_avatar(p_class_id, p_avatar_key);
$$;

revoke all on function private.set_class_avatar(uuid, text), public.set_class_avatar(uuid, text)
  from public, anon, authenticated;
grant execute on function private.set_class_avatar(uuid, text), public.set_class_avatar(uuid, text)
  to authenticated;

commit;
