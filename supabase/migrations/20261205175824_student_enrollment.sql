begin;

create function private.enroll_new_student(
  p_teacher_id uuid, p_class_id uuid, p_student_id uuid, p_display_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The service-only endpoint receives the teacher ID from getUser(), never the request body.
  -- Hold the membership lock until insertion completes so revocation cannot race enrollment.
  perform 1 from public.memberships
  where class_id = p_class_id and user_id = p_teacher_id and role = 'teacher'
  for share;
  if not found then
    raise exception 'The caller no longer teaches this class.' using errcode = '42501';
  end if;

  if nullif(btrim(p_display_name), '') is null or char_length(p_display_name) > 80 then
    raise exception 'Enter a student name of up to 80 characters.' using errcode = '22023';
  end if;

  perform 1 from auth.users where id = p_student_id for update;
  if not found or exists (select 1 from public.memberships where user_id = p_student_id) then
    raise exception 'Only a new account can be enrolled here.' using errcode = '22023';
  end if;

  insert into public.memberships (class_id, user_id, role, display_name)
  values (p_class_id, p_student_id, 'student', btrim(p_display_name));
end;
$$;

create function public.enroll_new_student(
  p_teacher_id uuid, p_class_id uuid, p_student_id uuid, p_display_name text
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.enroll_new_student(p_teacher_id, p_class_id, p_student_id, p_display_name);
$$;

revoke all on function private.enroll_new_student(uuid, uuid, uuid, text),
  public.enroll_new_student(uuid, uuid, uuid, text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.enroll_new_student(uuid, uuid, uuid, text),
  public.enroll_new_student(uuid, uuid, uuid, text) to service_role;
grant select on public.memberships to service_role;

commit;
