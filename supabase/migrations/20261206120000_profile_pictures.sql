-- Keep the allowed pictures in one database constraint, including existing keys.
alter table public.profiles
  drop constraint profiles_avatar_key_check,
  add constraint profiles_avatar_key_check check (avatar_key in (
    'owl', 'fox', 'cat', 'frog', 'panda', 'axolotl', 'bunny', 'tiger', 'bear', 'penguin', 'koala', 'dot'
  ));

create or replace function private.update_my_profile(p_display_name text, p_avatar_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  failed_constraint text;
begin
  if caller_id is null then
    raise exception 'Sign in to edit your profile.' using errcode = '42501';
  end if;

  if btrim(p_display_name) = '' then
    raise exception 'Enter a display name.' using errcode = '22023';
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
exception
  when check_violation then
    get stacked diagnostics failed_constraint = constraint_name;
    if failed_constraint = 'profiles_avatar_key_check' then
      raise exception 'Choose one of the available avatars.' using errcode = '22023';
    end if;
    raise;
end;
$$;
