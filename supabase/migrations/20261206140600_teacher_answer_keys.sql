begin;

create table private.teacher_answer_keys (
  test_id uuid not null references public.tests(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  questions text[] not null check (cardinality(questions) between 1 and 100),
  answers text[] not null check (cardinality(answers) between 1 and cardinality(questions)),
  provider text not null check (provider in ('gemini', 'groq', 'grok', 'openai')),
  primary key (test_id, owner_id)
);

alter table private.teacher_answer_keys enable row level security;
revoke all on private.teacher_answer_keys from public, anon, authenticated;

create function private.read_teacher_answer_key(p_test_id uuid, p_questions text[])
returns table(answers text[], provider text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  current_questions text[];
begin
  select array(select question.value ->> 'text'
    from jsonb_array_elements(test.questions) with ordinality as question(value, position)
    order by question.position)
  into current_questions
  from public.tests as test
  where test.id = p_test_id and test.published_at is not null
    and auth.uid() is not null and exists (
      select 1 from public.memberships as membership
      where membership.class_id = test.class_id
        and membership.user_id = auth.uid() and membership.role = 'teacher'
    );

  if not found then
    raise exception 'Teacher access to an assigned test is required.' using errcode = '42501';
  end if;

  return query select key.answers, key.provider
  from private.teacher_answer_keys as key
  where key.test_id = p_test_id and key.owner_id = auth.uid()
    and key.questions = p_questions and key.questions = current_questions;
end;
$$;

create function private.write_teacher_answer_key(
  p_test_id uuid, p_questions text[], p_answers text[], p_provider text, p_expected_answers text[]
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  current_questions text[];
begin
  -- Lock the test while checking its immutable, published question list.
  select array(select question.value ->> 'text'
    from jsonb_array_elements(test.questions) with ordinality as question(value, position)
    order by question.position)
  into current_questions
  from public.tests as test
  where test.id = p_test_id and test.published_at is not null
    and auth.uid() is not null and exists (
      select 1 from public.memberships as membership
      where membership.class_id = test.class_id
        and membership.user_id = auth.uid() and membership.role = 'teacher'
    )
  for share of test;

  if not found then
    raise exception 'Teacher access to an assigned test is required.' using errcode = '42501';
  end if;
  if p_questions is distinct from current_questions then
    raise exception 'The questions changed. Refresh the test before saving answers.' using errcode = '40001';
  end if;
  if cardinality(p_questions) not between 1 and 100
    or p_answers is null or cardinality(p_answers) not between 1 and cardinality(p_questions)
    or coalesce(array_ndims(p_answers), 0) <> 1 or array_lower(p_answers, 1) <> 1
    or exists (select 1 from unnest(p_answers) as answer(value)
      where value is null or btrim(value, E' \n\r\t') = '' or length(value) > 4000)
    or p_provider is null or p_provider not in ('gemini', 'groq', 'grok', 'openai')
    or p_expected_answers is null then
    raise exception 'Enter valid answers and an AI provider.' using errcode = '22023';
  end if;

  insert into private.teacher_answer_keys as key (test_id, owner_id, questions, answers, provider)
  select p_test_id, auth.uid(), p_questions, p_answers, p_provider
  where p_expected_answers = '{}'::text[] or exists (
    select 1 from private.teacher_answer_keys as previous
    where previous.test_id = p_test_id and previous.owner_id = auth.uid()
      and previous.answers = p_expected_answers
  )
  on conflict (test_id, owner_id) do update
    set questions = excluded.questions, answers = excluded.answers, provider = excluded.provider
    where key.answers = p_expected_answers
      and cardinality(excluded.answers) >= cardinality(key.answers);
  if not found then
    raise exception 'A newer answer key was saved. Refresh before continuing.' using errcode = '40001';
  end if;
end;
$$;

create function public.read_teacher_answer_key(p_test_id uuid, p_questions text[])
returns table(answers text[], provider text)
language sql stable security invoker set search_path = ''
as $$ select * from private.read_teacher_answer_key(p_test_id, p_questions); $$;

create function public.write_teacher_answer_key(
  p_test_id uuid, p_questions text[], p_answers text[], p_provider text, p_expected_answers text[]
)
returns void
language sql security invoker set search_path = ''
as $$ select private.write_teacher_answer_key(p_test_id, p_questions, p_answers, p_provider, p_expected_answers); $$;

revoke all on function
  private.read_teacher_answer_key(uuid, text[]),
  private.write_teacher_answer_key(uuid, text[], text[], text, text[]),
  public.read_teacher_answer_key(uuid, text[]),
  public.write_teacher_answer_key(uuid, text[], text[], text, text[])
  from public, anon, authenticated;
grant execute on function
  private.read_teacher_answer_key(uuid, text[]),
  private.write_teacher_answer_key(uuid, text[], text[], text, text[]),
  public.read_teacher_answer_key(uuid, text[]),
  public.write_teacher_answer_key(uuid, text[], text[], text, text[])
  to authenticated;

commit;
