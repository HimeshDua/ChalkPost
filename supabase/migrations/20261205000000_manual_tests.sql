begin;

create schema if not exists private;

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '')
);

create table public.memberships (
  class_id uuid not null references public.classes(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('teacher', 'student')),
  display_name text not null check (btrim(display_name) <> ''),
  primary key (class_id, user_id)
);

create index memberships_user_id_idx on public.memberships (user_id);

create table public.tests (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id),
  title text not null check (btrim(title) <> ''),
  subject text not null check (btrim(subject) <> ''),
  questions jsonb not null check (jsonb_typeof(questions) = 'array'),
  max_marks numeric not null check (max_marks > 0 and max_marks < 'Infinity'::numeric),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  published_at timestamptz
);

create index tests_class_id_idx on public.tests (class_id);

create table public.assignments (
  test_id uuid not null references public.tests(id),
  student_id uuid not null references auth.users(id),
  submitted_marks numeric check (submitted_marks >= 0 and submitted_marks < 'Infinity'::numeric),
  approved_marks numeric check (approved_marks >= 0 and approved_marks < 'Infinity'::numeric),
  submitted_at timestamptz,
  approved_at timestamptz,
  primary key (test_id, student_id),
  check ((submitted_marks is null) = (submitted_at is null)),
  check ((approved_marks is null) = (approved_at is null))
);

create index assignments_student_id_idx on public.assignments (student_id);

alter table public.classes enable row level security;
alter table public.memberships enable row level security;
alter table public.tests enable row level security;
alter table public.assignments enable row level security;

revoke all on table public.classes, public.memberships, public.tests, public.assignments
  from public, anon, authenticated;
grant select on table public.classes, public.memberships, public.tests, public.assignments
  to authenticated;

create function private.class_role(p_class_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select membership.role
  from public.memberships as membership
  where membership.class_id = p_class_id and membership.user_id = (select auth.uid());
$$;

-- Read membership and assignments directly so that the two RLS policies never
-- invoke one another. Every result is scoped to the caller's actual membership.
create function private.can_read_test(p_test_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tests as test
    join public.memberships as membership
      on membership.class_id = test.class_id and membership.user_id = (select auth.uid())
    where test.id = p_test_id
      and (
        membership.role = 'teacher'
        or (
          membership.role = 'student'
          and p_student_id = membership.user_id
          and test.published_at is not null
          and exists (
            select 1
            from public.assignments as assignment
            where assignment.test_id = test.id and assignment.student_id = membership.user_id
          )
        )
      )
  );
$$;

create policy class_members_read_classes on public.classes
  for select to authenticated using (private.class_role(id) is not null);

create policy members_read_own_and_teachers_read_rosters on public.memberships
  for select to authenticated using (
    user_id = (select auth.uid()) or private.class_role(class_id) = 'teacher'
  );

create policy teachers_and_assigned_students_read_tests on public.tests
  for select to authenticated using (private.can_read_test(id, (select auth.uid())));

create policy teachers_and_assigned_students_read_assignments on public.assignments
  for select to authenticated using (private.can_read_test(test_id, student_id));

create function private.save_test(
  p_test_id uuid,
  p_class_id uuid,
  p_title text,
  p_subject text,
  p_questions jsonb,
  p_max_marks numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id uuid;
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

  if p_test_id is null then
    insert into public.tests (class_id, title, subject, questions, max_marks, created_by)
    values (p_class_id, btrim(p_title), btrim(p_subject), p_questions, p_max_marks, auth.uid())
    returning id into saved_id;
  else
    update public.tests
    set title = btrim(p_title), subject = btrim(p_subject), questions = p_questions, max_marks = p_max_marks
    where id = p_test_id and class_id = p_class_id and published_at is null
    returning id into saved_id;

    if not found then
      raise exception 'Only an existing draft in this class can be edited.' using errcode = '22023';
    end if;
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
  p_max_marks numeric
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
    or target_test.max_marks is distinct from p_max_marks then
    raise exception 'The draft changed. Review the latest version before publishing.' using errcode = '40001';
  end if;

  select array_agg(distinct selected.id order by selected.id) into selected_students
  from unnest(p_student_ids) as selected(id);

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

  if exists (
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

  update public.tests set published_at = now() where id = p_test_id;
end;
$$;

create function private.submit_marks(p_test_id uuid, p_marks numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  student uuid := auth.uid();
  assignment public.assignments%rowtype;
  maximum numeric;
begin
  select test.max_marks into maximum
  from public.tests as test
  where test.id = p_test_id
    and test.published_at is not null
    and private.class_role(test.class_id) = 'student';

  if not found then
    raise exception 'This test is unavailable to you.' using errcode = '42501';
  end if;

  select * into assignment
  from public.assignments as assigned
  where assigned.test_id = p_test_id and assigned.student_id = student
  for update;

  if not found then
    raise exception 'This test is unavailable to you.' using errcode = '42501';
  end if;

  if p_marks is null or p_marks < 0 or p_marks > maximum then
    raise exception 'Enter marks between 0 and %.', maximum using errcode = '22023';
  end if;

  if assignment.submitted_marks = p_marks then
    return;
  end if;

  if assignment.approved_at is not null then
    raise exception 'Your teacher has already approved the marks.' using errcode = '22023';
  end if;

  update public.assignments
  set submitted_marks = p_marks,
    submitted_at = greatest(clock_timestamp(), assignment.submitted_at + interval '1 microsecond')
  where test_id = p_test_id and student_id = student;
end;
$$;

create function private.approve_marks(
  p_test_id uuid,
  p_student_id uuid,
  p_marks numeric,
  p_submitted_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  assignment public.assignments%rowtype;
  maximum numeric;
begin
  select test.max_marks into maximum
  from public.tests as test
  where test.id = p_test_id
    and test.published_at is not null
    and private.class_role(test.class_id) = 'teacher';

  if not found then
    raise exception 'You can only approve marks for classes you teach.' using errcode = '42501';
  end if;

  select * into assignment
  from public.assignments as assigned
  where assigned.test_id = p_test_id and assigned.student_id = p_student_id
  for update;

  if not found then
    raise exception 'This student is not assigned to the test.' using errcode = '22023';
  end if;

  if p_marks is null or p_marks < 0 or p_marks > maximum then
    raise exception 'Enter marks between 0 and %.', maximum using errcode = '22023';
  end if;

  if assignment.approved_marks = p_marks then
    return;
  end if;

  if assignment.approved_at is not null then
    raise exception 'The official marks have already been recorded.' using errcode = '22023';
  end if;

  if assignment.submitted_at is distinct from p_submitted_at then
    raise exception 'The student submission changed. Review the latest marks before approving.' using errcode = '40001';
  end if;

  update public.assignments
  set approved_marks = p_marks, approved_at = clock_timestamp()
  where test_id = p_test_id and student_id = p_student_id;
end;
$$;

-- The API exposes invoker wrappers. The private implementations can write
-- only after checking the authenticated user's role and the affected rows.
create function public.save_test(
  p_test_id uuid,
  p_class_id uuid,
  p_title text,
  p_subject text,
  p_questions jsonb,
  p_max_marks numeric
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.save_test(p_test_id, p_class_id, p_title, p_subject, p_questions, p_max_marks);
$$;

create function public.publish_test(
  p_test_id uuid,
  p_student_ids uuid[],
  p_title text,
  p_subject text,
  p_questions jsonb,
  p_max_marks numeric
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.publish_test(p_test_id, p_student_ids, p_title, p_subject, p_questions, p_max_marks);
$$;

create function public.submit_marks(p_test_id uuid, p_marks numeric)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.submit_marks(p_test_id, p_marks);
$$;

create function public.approve_marks(
  p_test_id uuid,
  p_student_id uuid,
  p_marks numeric,
  p_submitted_at timestamptz
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.approve_marks(p_test_id, p_student_id, p_marks, p_submitted_at);
$$;

grant usage on schema private to authenticated;

revoke all on function
  private.class_role(uuid),
  private.can_read_test(uuid, uuid),
  private.save_test(uuid, uuid, text, text, jsonb, numeric),
  private.publish_test(uuid, uuid[], text, text, jsonb, numeric),
  private.submit_marks(uuid, numeric),
  private.approve_marks(uuid, uuid, numeric, timestamptz),
  public.save_test(uuid, uuid, text, text, jsonb, numeric),
  public.publish_test(uuid, uuid[], text, text, jsonb, numeric),
  public.submit_marks(uuid, numeric),
  public.approve_marks(uuid, uuid, numeric, timestamptz)
  from public, anon, authenticated;

grant execute on function
  private.class_role(uuid),
  private.can_read_test(uuid, uuid),
  private.save_test(uuid, uuid, text, text, jsonb, numeric),
  private.publish_test(uuid, uuid[], text, text, jsonb, numeric),
  private.submit_marks(uuid, numeric),
  private.approve_marks(uuid, uuid, numeric, timestamptz),
  public.save_test(uuid, uuid, text, text, jsonb, numeric),
  public.publish_test(uuid, uuid[], text, text, jsonb, numeric),
  public.submit_marks(uuid, numeric),
  public.approve_marks(uuid, uuid, numeric, timestamptz)
  to authenticated;

commit;
