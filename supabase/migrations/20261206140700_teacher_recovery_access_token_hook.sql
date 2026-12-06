begin;

-- Auth can see only the two membership columns and teacher rows needed by its hook.
grant usage on schema public to supabase_auth_admin;
grant select (role, user_id) on public.memberships to supabase_auth_admin;
create policy auth_reads_teacher_memberships on public.memberships
  for select to supabase_auth_admin using (role = 'teacher');

create function public.teacher_recovery_access_token(event jsonb)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  -- Auth can identify an email link as generic OTP. On refresh the original
  -- sign-in method is in the trusted AMR claim, not authentication_method.
  if event->>'authentication_method' in ('otp', 'recovery', 'magiclink')
     or exists (
       select 1 from jsonb_array_elements(event->'claims'->'amr') as methods(method)
       where method->>'method' in ('otp', 'recovery', 'magiclink')
     ) then
    if not exists (
      select 1 from public.memberships
      where user_id = (event->>'user_id')::uuid and role = 'teacher'
    ) then
      return jsonb_build_object('error', jsonb_build_object(
        'http_code', 403, 'message', 'This sign-in link is unavailable.'
      ));
    end if;
  end if;

  return jsonb_build_object('claims', event->'claims');
end;
$$;

revoke all on function public.teacher_recovery_access_token(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.teacher_recovery_access_token(jsonb) to supabase_auth_admin;

commit;
