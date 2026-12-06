begin;

create table private.teacher_provider_models (
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('gemini','groq','grok')),
  model text not null check (
    length(model) between 1 and 100
    and model ~ '^[a-zA-Z0-9._-]+(/[a-zA-Z0-9._-]+)*$'
    and model !~ '(^|/)\.{1,2}(/|$)'
    and (provider <> 'gemini' or model not like '%/%')
  ),
  primary key(owner_id,provider)
);
alter table private.teacher_provider_models enable row level security;
revoke all on private.teacher_provider_models from public,anon,authenticated;

create function public.teacher_model_records(p_owner uuid)
returns table(provider text,model text)
language sql security definer set search_path=''
as $$
  select s.provider,s.model from private.teacher_provider_models s
  where s.owner_id=p_owner and exists (
    select 1 from public.memberships m where m.user_id=p_owner and m.role='teacher'
  )
$$;

-- One RPC keeps a replacement key and its selected model in the same transaction.
-- A model-only update can also use the school's server-side key.
create function public.write_teacher_provider(
  p_owner uuid,p_provider text,p_ciphertext text,p_model text,
  p_keep_key boolean default false,p_remove boolean default false
)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.memberships where user_id=p_owner and role='teacher') then
    raise exception 'Teacher access required' using errcode='42501';
  end if;
  if p_provider is null or p_provider not in ('gemini','groq','grok') then
    raise exception 'Invalid provider' using errcode='22023';
  end if;
  if p_remove then
    delete from private.teacher_provider_keys where owner_id=p_owner and provider=p_provider;
    delete from private.teacher_provider_models where owner_id=p_owner and provider=p_provider;
    return;
  end if;
  if not coalesce(p_keep_key,false) then
    if p_ciphertext is null then raise exception 'A key is required' using errcode='22023'; end if;
    insert into private.teacher_provider_keys(owner_id,provider,ciphertext)
    values(p_owner,p_provider,p_ciphertext)
    on conflict(owner_id,provider) do update set ciphertext=excluded.ciphertext;
  end if;
  insert into private.teacher_provider_models(owner_id,provider,model)
  values(p_owner,p_provider,p_model)
  on conflict(owner_id,provider) do update set model=excluded.model;
end;
$$;

revoke all on function public.teacher_model_records(uuid), public.write_teacher_provider(uuid,text,text,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.teacher_model_records(uuid), public.write_teacher_provider(uuid,text,text,text,boolean,boolean) to service_role;
commit;
