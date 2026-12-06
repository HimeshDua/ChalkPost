begin;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  avatar_key text not null default 'owl'
    check (avatar_key in ('owl', 'fox', 'cat', 'frog', 'panda', 'axolotl'))
);

alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;

create function private.provision_membership_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.user_id, btrim(new.display_name))
  on conflict (user_id) do nothing;

  return new;
end;
$$;

create trigger provision_membership_profile
after insert on public.memberships
for each row execute function private.provision_membership_profile();

-- Memberships do not store enrollment time. Prefer the teaching membership
-- for mixed accounts, then use class ID to make the initial choice stable.
insert into public.profiles (user_id, display_name)
select distinct on (membership.user_id) membership.user_id, btrim(membership.display_name)
from public.memberships as membership
order by membership.user_id, (membership.role = 'teacher') desc, membership.class_id
on conflict (user_id) do nothing;

create function private.keep_profile_login_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.profiles as profile where profile.user_id = old.id) then
    raise exception 'The login email for this account cannot be changed.' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger chalkpost_keep_profile_login_email
before update of email on auth.users
for each row
when (old.email is distinct from new.email)
execute function private.keep_profile_login_email();

create function private.is_teacher_of_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships as student
    join public.memberships as teacher on teacher.class_id = student.class_id
    where student.user_id = p_student_id
      and student.role = 'student'
      and teacher.user_id = (select auth.uid())
      and teacher.role = 'teacher'
  );
$$;

create policy users_and_class_teachers_read_profiles on public.profiles
  for select to authenticated using (
    user_id = (select auth.uid()) or private.is_teacher_of_student(user_id)
  );

create function private.can_manage_class_student(p_class_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.class_role(p_class_id) is not distinct from 'teacher'
    and exists (
      select 1 from public.memberships as student
      where student.class_id = p_class_id and student.user_id = p_student_id and student.role = 'student'
    )
    and not exists (
      select 1 from public.memberships as teacher
      where teacher.user_id = p_student_id and teacher.role = 'teacher'
    );
$$;

create function private.can_reset_class_student_password(p_class_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_manage_class_student(p_class_id, p_student_id)
    and not exists (
      select 1 from public.memberships as student
      where student.user_id = p_student_id and student.role = 'student'
        and not exists (
          select 1 from public.memberships as teacher
          where teacher.class_id = student.class_id
            and teacher.user_id = (select auth.uid())
            and teacher.role = 'teacher'
        )
    );
$$;

create function private.update_my_profile(p_display_name text, p_avatar_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null then
    raise exception 'Sign in to edit your profile.' using errcode = '42501';
  end if;

  if btrim(p_display_name) = '' then
    raise exception 'Enter a display name.' using errcode = '22023';
  end if;

  if p_avatar_key not in ('owl', 'fox', 'cat', 'frog', 'panda', 'axolotl') then
    raise exception 'Choose one of the available avatars.' using errcode = '22023';
  end if;

  if p_display_name is null and p_avatar_key is null then
    perform 1 from public.profiles where user_id = caller_id;
  else
    update public.profiles
    set display_name = coalesce(btrim(p_display_name), display_name),
      avatar_key = coalesce(p_avatar_key, avatar_key)
    where user_id = caller_id;
  end if;

  if not found then
    raise exception 'Your profile is unavailable.' using errcode = '42501';
  end if;
end;
$$;

create function private.rename_class_student(p_class_id uuid, p_student_id uuid, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_class_student(p_class_id, p_student_id) then
    raise exception 'You cannot rename this student account.' using errcode = '42501';
  end if;

  if nullif(btrim(p_display_name), '') is null then
    raise exception 'Enter a display name.' using errcode = '22023';
  end if;

  update public.profiles
  set display_name = btrim(p_display_name)
  where user_id = p_student_id;

  if not found then
    raise exception 'This student profile is unavailable.' using errcode = '22023';
  end if;
end;
$$;

create function private.list_class_student_logins(p_class_id uuid)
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
  order by student.user_id;
end;
$$;

create function public.update_my_profile(p_display_name text, p_avatar_key text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.update_my_profile(p_display_name, p_avatar_key);
$$;

create function public.rename_class_student(p_class_id uuid, p_student_id uuid, p_display_name text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.rename_class_student(p_class_id, p_student_id, p_display_name);
$$;

create function public.list_class_student_logins(p_class_id uuid)
returns table (student_id uuid, username text, can_manage boolean, can_reset_password boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.list_class_student_logins(p_class_id);
$$;

create function public.can_manage_class_student(p_class_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.can_manage_class_student(p_class_id, p_student_id);
$$;

create function public.can_reset_class_student_password(p_class_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.can_reset_class_student_password(p_class_id, p_student_id);
$$;

revoke all on function
  private.provision_membership_profile(),
  private.keep_profile_login_email(),
  private.is_teacher_of_student(uuid),
  private.can_manage_class_student(uuid, uuid),
  private.can_reset_class_student_password(uuid, uuid),
  private.update_my_profile(text, text),
  private.rename_class_student(uuid, uuid, text),
  private.list_class_student_logins(uuid),
  public.can_manage_class_student(uuid, uuid),
  public.can_reset_class_student_password(uuid, uuid),
  public.update_my_profile(text, text),
  public.rename_class_student(uuid, uuid, text),
  public.list_class_student_logins(uuid)
  from public, anon, authenticated;

grant execute on function
  private.is_teacher_of_student(uuid),
  private.can_manage_class_student(uuid, uuid),
  private.can_reset_class_student_password(uuid, uuid),
  private.update_my_profile(text, text),
  private.rename_class_student(uuid, uuid, text),
  private.list_class_student_logins(uuid),
  public.can_manage_class_student(uuid, uuid),
  public.can_reset_class_student_password(uuid, uuid),
  public.update_my_profile(text, text),
  public.rename_class_student(uuid, uuid, text),
  public.list_class_student_logins(uuid)
  to authenticated;

commit;
