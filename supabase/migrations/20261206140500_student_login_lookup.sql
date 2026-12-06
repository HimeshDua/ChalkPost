begin;

-- Filter membership before computing account permissions. Only the roster
-- entry point requests every student.
create function private.list_class_student_logins(p_class_id uuid, p_student_id uuid)
returns table (student_id uuid, username text, can_manage boolean, can_reset_password boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.class_role(p_class_id) is distinct from 'teacher' then
    raise exception 'You can only view student logins for classes you teach.' using errcode = '42501';
  end if;

  return query
  select student.user_id, account.email::text,
    private.can_manage_class_student(p_class_id, student.user_id),
    private.can_reset_class_student_password(p_class_id, student.user_id)
  from public.memberships as student
  join auth.users as account on account.id = student.user_id
  where student.class_id = p_class_id and student.role = 'student'
    and (p_student_id is null or student.user_id = p_student_id)
  order by student.user_id;
end;
$$;

create or replace function private.list_class_student_logins(p_class_id uuid)
returns table (student_id uuid, username text, can_manage boolean, can_reset_password boolean)
language sql stable security invoker set search_path = ''
as $$
  select * from private.list_class_student_logins(p_class_id, null);
$$;

create function public.list_class_student_logins(p_class_id uuid, p_student_id uuid)
returns table (student_id uuid, username text, can_manage boolean, can_reset_password boolean)
language sql stable strict security invoker set search_path = ''
as $$
  select * from private.list_class_student_logins(p_class_id, p_student_id);
$$;

revoke all on function
  private.list_class_student_logins(uuid, uuid),
  public.list_class_student_logins(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  private.list_class_student_logins(uuid, uuid),
  public.list_class_student_logins(uuid, uuid)
  to authenticated;

commit;
