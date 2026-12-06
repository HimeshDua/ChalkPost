begin;

create extension if not exists pgcrypto with schema extensions;

-- Only the reset function's service client may compare a candidate. Never return the hash.
create function private.student_password_matches(p_student_id uuid, p_candidate text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored text;
begin
  select encrypted_password into strict stored from auth.users where id = p_student_id;
  if stored is null or stored = '' then
    return false;
  end if;
  if stored !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' then
    raise exception 'Unsupported password format';
  end if;
  -- pgcrypto accepts the 2a prefix. Supabase passwords are limited to 72 bytes.
  stored := '$2a$' || substr(stored, 5);
  return extensions.crypt(p_candidate, stored) = stored;
end;
$$;

create function public.student_password_matches(p_student_id uuid, p_candidate text)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select private.student_password_matches(p_student_id, p_candidate);
$$;

revoke all on function private.student_password_matches(uuid, text),
  public.student_password_matches(uuid, text) from public, anon, authenticated;
grant execute on function private.student_password_matches(uuid, text),
  public.student_password_matches(uuid, text) to service_role;

commit;
