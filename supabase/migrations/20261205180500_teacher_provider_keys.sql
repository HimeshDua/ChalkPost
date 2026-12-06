begin;
create table private.teacher_provider_keys (
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('gemini','groq','grok')),
  ciphertext text not null check (length(ciphertext) between 30 and 4096),
  primary key(owner_id,provider)
);
alter table private.teacher_provider_keys enable row level security;
revoke all on private.teacher_provider_keys from public, anon, authenticated;

create function public.teacher_key_records(p_owner uuid)
returns table(provider text,ciphertext text)
language sql security definer set search_path=''
as $$
  select k.provider,k.ciphertext from private.teacher_provider_keys k
  where k.owner_id=p_owner and exists (
    select 1 from public.memberships m where m.user_id=p_owner and m.role='teacher'
  )
$$;

create function public.write_teacher_key(p_owner uuid,p_provider text,p_ciphertext text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.memberships where user_id=p_owner and role='teacher') then
    raise exception 'Teacher access required' using errcode='42501';
  end if;
  if p_ciphertext is null then
    delete from private.teacher_provider_keys where owner_id=p_owner and provider=p_provider;
  else
    insert into private.teacher_provider_keys(owner_id,provider,ciphertext)
    values(p_owner,p_provider,p_ciphertext)
    on conflict(owner_id,provider) do update set ciphertext=excluded.ciphertext;
  end if;
end;
$$;
revoke all on function public.teacher_key_records(uuid), public.write_teacher_key(uuid,text,text) from public,anon,authenticated;
grant execute on function public.teacher_key_records(uuid), public.write_teacher_key(uuid,text,text) to service_role;
commit;
