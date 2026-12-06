begin;

alter table public.tests add column if not exists revision integer not null default 1 check (revision > 0);

create function private.save_test(
  p_test_id uuid,
  p_class_id uuid,
  p_title text,
  p_subject text,
  p_questions jsonb,
  p_max_marks numeric,
  p_student_ids uuid[],
  p_expected_student_ids uuid[],
  p_attempt_count numeric,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id uuid;
  saved_revision integer;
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
    select draft_student_ids, revision into saved_students, saved_revision from public.tests
    where id = p_test_id and class_id = p_class_id and published_at is null
    for update;
    if not found then
      raise exception 'Only an existing draft in this class can be edited.' using errcode = '22023';
    end if;
    if saved_revision is distinct from p_expected_revision then
      raise exception 'This draft changed. Reload the latest version before saving.' using errcode = '40001';
    end if;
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
    returning id, revision into saved_id, saved_revision;
  else
    update public.tests
    set title = btrim(p_title), subject = btrim(p_subject), questions = p_questions,
      max_marks = p_max_marks, draft_student_ids = selected_students, attempt_count = p_attempt_count,
      revision = revision + 1
    where id = p_test_id
    returning id, revision into saved_id, saved_revision;
  end if;
  return jsonb_build_object('id', saved_id, 'revision', saved_revision);
end;
$$;

create function public.save_test(
  p_test_id uuid, p_class_id uuid, p_title text, p_subject text,
  p_questions jsonb, p_max_marks numeric, p_student_ids uuid[],
  p_expected_student_ids uuid[], p_attempt_count numeric, p_expected_revision integer
)
returns jsonb language sql security invoker set search_path = ''
as $$
  select private.save_test(p_test_id, p_class_id, p_title, p_subject, p_questions,
    p_max_marks, p_student_ids, p_expected_student_ids, p_attempt_count, p_expected_revision);
$$;

-- All older save overloads pass through this one. A missing revision permits
-- creation only, so cached clients cannot overwrite an existing draft.
create or replace function private.save_test(
  p_test_id uuid, p_class_id uuid, p_title text, p_subject text,
  p_questions jsonb, p_max_marks numeric, p_student_ids uuid[],
  p_expected_student_ids uuid[], p_attempt_count numeric
)
returns uuid language sql security definer set search_path = ''
as $$
  select (private.save_test(p_test_id, p_class_id, p_title, p_subject, p_questions,
    p_max_marks, p_student_ids, p_expected_student_ids, p_attempt_count, null) ->> 'id')::uuid;
$$;

create function private.publish_test(
  p_test_id uuid, p_student_ids uuid[], p_title text, p_subject text,
  p_questions jsonb, p_max_marks numeric, p_attempt_count numeric, p_expected_revision integer
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  saved_revision integer;
begin
  select revision into saved_revision from public.tests
  where id = p_test_id and private.class_role(class_id) = 'teacher'
  for update;
  if not found then
    raise exception 'You can only publish tests for classes you teach.' using errcode = '42501';
  end if;
  if saved_revision is distinct from p_expected_revision then
    raise exception 'The draft changed. Review the latest version before publishing.' using errcode = '40001';
  end if;
  perform private.publish_test(p_test_id, p_student_ids, p_title, p_subject, p_questions, p_max_marks, p_attempt_count);
end;
$$;

create function public.publish_test(
  p_test_id uuid, p_student_ids uuid[], p_title text, p_subject text,
  p_questions jsonb, p_max_marks numeric, p_attempt_count numeric, p_expected_revision integer
)
returns void language sql security invoker set search_path = ''
as $$
  select private.publish_test(p_test_id, p_student_ids, p_title, p_subject, p_questions, p_max_marks, p_attempt_count, p_expected_revision);
$$;

revoke all on function
  private.save_test(uuid, uuid, text, text, jsonb, numeric, uuid[], uuid[], numeric, integer),
  public.save_test(uuid, uuid, text, text, jsonb, numeric, uuid[], uuid[], numeric, integer),
  private.publish_test(uuid, uuid[], text, text, jsonb, numeric, numeric, integer),
  public.publish_test(uuid, uuid[], text, text, jsonb, numeric, numeric, integer)
  from public, anon, authenticated;
grant execute on function
  private.save_test(uuid, uuid, text, text, jsonb, numeric, uuid[], uuid[], numeric, integer),
  public.save_test(uuid, uuid, text, text, jsonb, numeric, uuid[], uuid[], numeric, integer),
  private.publish_test(uuid, uuid[], text, text, jsonb, numeric, numeric, integer),
  public.publish_test(uuid, uuid[], text, text, jsonb, numeric, numeric, integer)
  to authenticated;

commit;
