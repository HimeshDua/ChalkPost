begin;

-- Null keeps existing tests on the original requirement: answer every question.
alter table public.tests
  add column attempt_count integer,
  add constraint test_attempt_count_within_questions
    check (attempt_count is null or attempt_count between 1 and jsonb_array_length(questions));

create function private.save_test(
  p_test_id uuid,
  p_class_id uuid,
  p_title text,
  p_subject text,
  p_questions jsonb,
  p_max_marks numeric,
  p_student_ids uuid[],
  p_expected_student_ids uuid[],
  p_attempt_count numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id uuid;
  selected_students uuid[];
  saved_students uuid[];
  expected_students uuid[];
begin
  if private.class_role(p_class_id) is distinct from 'teacher' then
    raise exception 'You can only save tests for classes you teach.' using errcode = '42501';
  end if;

  if coalesce(btrim(p_title), '') = '' or coalesce(btrim(p_subject), '') = '' then
    raise exception 'Enter a title and subject.' using errcode = '22023';
  end if;
  if p_max_marks is null or p_max_marks <= 0 or p_max_marks >= 'Infinity'::numeric then
    raise exception 'Maximum marks must be a positive number.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_questions) is distinct from 'array' then
    raise exception 'Questions must be a list.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_questions) as question(value)
    where jsonb_typeof(question.value -> 'text') is distinct from 'string'
      or btrim(question.value ->> 'text') = ''
      or question.value <> jsonb_build_object('text', question.value ->> 'text')
  ) then
    raise exception 'Each question must have text.' using errcode = '22023';
  end if;

  if p_attempt_count is not null and (
    p_attempt_count < 1 or p_attempt_count > jsonb_array_length(p_questions)
    or p_attempt_count <> trunc(p_attempt_count)
  ) then
    raise exception 'Choose a whole number of questions between 1 and the question total.' using errcode = '22023';
  end if;

  if p_test_id is not null then
    select draft_student_ids into saved_students from public.tests
    where id = p_test_id and class_id = p_class_id and published_at is null
    for update;
    if not found then
      raise exception 'Only an existing draft in this class can be edited.' using errcode = '22023';
    end if;
  end if;

  if p_test_id is not null then
    if p_expected_student_ids is not null then
      select coalesce(array_agg(distinct selected.id order by selected.id), '{}'::uuid[])
        into expected_students from unnest(p_expected_student_ids) as selected(id);
    end if;
    if saved_students is distinct from expected_students then
      raise exception 'The draft recipients changed. Review the latest version before saving.' using errcode = '40001';
    end if;
  end if;

  if p_student_ids is not null then
    select coalesce(array_agg(distinct selected.id order by selected.id), '{}'::uuid[])
      into selected_students from unnest(p_student_ids) as selected(id);
    if exists (
      select 1 from unnest(selected_students) as selected(id)
      where not exists (
        select 1 from public.memberships as membership
        where membership.class_id = p_class_id and membership.user_id = selected.id
          and membership.role = 'student'
        for share
      )
    ) then
      raise exception 'Select students from this class.' using errcode = '22023';
    end if;
  end if;

  if p_test_id is null then
    insert into public.tests (class_id, title, subject, questions, max_marks, created_by, draft_student_ids, attempt_count)
    values (p_class_id, btrim(p_title), btrim(p_subject), p_questions, p_max_marks, auth.uid(), selected_students, p_attempt_count)
    returning id into saved_id;
  else
    update public.tests
    set title = btrim(p_title), subject = btrim(p_subject), questions = p_questions,
      max_marks = p_max_marks, draft_student_ids = selected_students, attempt_count = p_attempt_count
    where id = p_test_id
    returning id into saved_id;
  end if;
  return saved_id;
end;
$$;

create function private.publish_test(
  p_test_id uuid,
  p_student_ids uuid[],
  p_title text,
  p_subject text,
  p_questions jsonb,
  p_max_marks numeric,
  p_attempt_count numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_test public.tests%rowtype;
  selected_students uuid[];
  published_students uuid[];
  requested_students uuid[];
begin
  select * into target_test
  from public.tests as test
  where test.id = p_test_id and private.class_role(test.class_id) = 'teacher'
  for update;

  if not found then
    raise exception 'You can only publish tests for classes you teach.' using errcode = '42501';
  end if;

  if target_test.title is distinct from p_title
    or target_test.subject is distinct from p_subject
    or target_test.questions is distinct from p_questions
    or target_test.max_marks is distinct from p_max_marks
    or target_test.attempt_count is distinct from p_attempt_count then
    raise exception 'The draft changed. Review the latest version before publishing.' using errcode = '40001';
  end if;

  if target_test.published_at is null then
    if p_student_ids is not null then
      select coalesce(array_agg(distinct selected.id order by selected.id), '{}'::uuid[])
        into requested_students from unnest(p_student_ids) as selected(id);
    end if;
    if target_test.draft_student_ids is distinct from requested_students then
      raise exception 'The draft recipients changed. Review the latest version before publishing.' using errcode = '40001';
    end if;
  end if;
  if p_student_ids is null then
    select array_agg(student.user_id order by student.user_id) into selected_students
    from (
      select membership.user_id
      from public.memberships as membership
      where membership.class_id = target_test.class_id and membership.role = 'student'
      order by membership.user_id
      for share
    ) as student;

    if selected_students is null then
      raise exception 'No students are enrolled in this class.' using errcode = '22023';
    end if;
  else
    select array_agg(distinct selected.id order by selected.id) into selected_students
    from unnest(p_student_ids) as selected(id);
  end if;

  if selected_students is null or exists (select 1 from unnest(selected_students) as selected(id) where selected.id is null) then
    raise exception 'Select at least one valid student.' using errcode = '22023';
  end if;

  if target_test.published_at is not null then
    select array_agg(assignment.student_id order by assignment.student_id) into published_students
    from public.assignments as assignment
    where assignment.test_id = p_test_id;

    if selected_students = published_students then
      return;
    end if;

    raise exception 'The student list cannot change after publication.' using errcode = '22023';
  end if;

  if jsonb_array_length(target_test.questions) = 0 then
    raise exception 'Add at least one question before publishing.' using errcode = '22023';
  end if;

  if p_student_ids is not null and exists (
    select 1
    from unnest(selected_students) as selected(id)
    where not exists (
      select 1
      from public.memberships as membership
      where membership.class_id = target_test.class_id
        and membership.user_id = selected.id
        and membership.role = 'student'
      for share
    )
  ) then
    raise exception 'Select students from this class.' using errcode = '22023';
  end if;

  insert into public.assignments (test_id, student_id)
  select p_test_id, selected.id from unnest(selected_students) as selected(id);

  update public.tests set published_at = now(), draft_student_ids = null where id = p_test_id;
end;
$$;

-- Preserve the stored question requirement when an older client saves a draft.
create or replace function private.save_test(
  p_test_id uuid, p_class_id uuid, p_title text, p_subject text,
  p_questions jsonb, p_max_marks numeric, p_student_ids uuid[], p_expected_student_ids uuid[]
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  saved_attempt_count integer;
begin
  if private.class_role(p_class_id) is distinct from 'teacher' then
    raise exception 'You can only save tests for classes you teach.' using errcode = '42501';
  end if;
  if p_test_id is not null then
    select attempt_count into saved_attempt_count from public.tests
    where id = p_test_id and class_id = p_class_id and published_at is null
    for update;
    if not found then
      raise exception 'Only an existing draft in this class can be edited.' using errcode = '22023';
    end if;
  end if;
  return private.save_test(p_test_id, p_class_id, p_title, p_subject, p_questions,
    p_max_marks, p_student_ids, p_expected_student_ids, saved_attempt_count);
end;
$$;

-- Old publication requests describe tests that require every question.
create or replace function private.publish_test(
  p_test_id uuid, p_student_ids uuid[], p_title text, p_subject text,
  p_questions jsonb, p_max_marks numeric
)
returns void language sql security definer set search_path = ''
as $$
  select private.publish_test(p_test_id, p_student_ids, p_title, p_subject, p_questions, p_max_marks, null);
$$;

create function public.save_test(
  p_test_id uuid, p_class_id uuid, p_title text, p_subject text,
  p_questions jsonb, p_max_marks numeric, p_student_ids uuid[],
  p_expected_student_ids uuid[], p_attempt_count numeric
)
returns uuid language sql security invoker set search_path = ''
as $$
  select private.save_test(p_test_id, p_class_id, p_title, p_subject, p_questions,
    p_max_marks, p_student_ids, p_expected_student_ids, p_attempt_count);
$$;

create function public.publish_test(
  p_test_id uuid, p_student_ids uuid[], p_title text, p_subject text,
  p_questions jsonb, p_max_marks numeric, p_attempt_count numeric
)
returns void language sql security invoker set search_path = ''
as $$
  select private.publish_test(p_test_id, p_student_ids, p_title, p_subject, p_questions, p_max_marks, p_attempt_count);
$$;

revoke all on function
  private.save_test(uuid, uuid, text, text, jsonb, numeric, uuid[], uuid[], numeric),
  public.save_test(uuid, uuid, text, text, jsonb, numeric, uuid[], uuid[], numeric),
  private.publish_test(uuid, uuid[], text, text, jsonb, numeric, numeric),
  public.publish_test(uuid, uuid[], text, text, jsonb, numeric, numeric)
  from public, anon, authenticated;
grant execute on function
  private.save_test(uuid, uuid, text, text, jsonb, numeric, uuid[], uuid[], numeric),
  public.save_test(uuid, uuid, text, text, jsonb, numeric, uuid[], uuid[], numeric),
  private.publish_test(uuid, uuid[], text, text, jsonb, numeric, numeric),
  public.publish_test(uuid, uuid[], text, text, jsonb, numeric, numeric)
  to authenticated;

commit;
