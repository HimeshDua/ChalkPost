begin;

-- Keep existing encrypted keys and model preferences while allowing OpenAI.
alter table private.teacher_provider_keys
  drop constraint teacher_provider_keys_provider_check,
  add constraint teacher_provider_keys_provider_check
    check (provider in ('gemini','groq','grok','openai'));
alter table private.teacher_provider_models
  drop constraint teacher_provider_models_provider_check,
  add constraint teacher_provider_models_provider_check
    check (provider in ('gemini','groq','grok','openai'));

create or replace function public.write_teacher_provider(
  p_owner uuid,p_provider text,p_ciphertext text,p_model text,
  p_keep_key boolean default false,p_remove boolean default false
)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.memberships where user_id=p_owner and role='teacher') then
    raise exception 'Teacher access required' using errcode='42501';
  end if;
  if p_provider is null or p_provider not in ('gemini','groq','grok','openai') then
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

create or replace function public.write_teacher_key(p_owner uuid,p_provider text,p_ciphertext text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.memberships where user_id=p_owner and role='teacher') then
    raise exception 'Teacher access required' using errcode='42501';
  end if;
  if p_provider is null or p_provider not in ('gemini','groq','grok','openai') then
    raise exception 'Invalid provider' using errcode='22023';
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
revoke all on function public.write_teacher_provider(uuid,text,text,text,boolean,boolean),
  public.write_teacher_key(uuid,text,text) from public,anon,authenticated;
grant execute on function public.write_teacher_provider(uuid,text,text,text,boolean,boolean),
  public.write_teacher_key(uuid,text,text) to service_role;

commit;
