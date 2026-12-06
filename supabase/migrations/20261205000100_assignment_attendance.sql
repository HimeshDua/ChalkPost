begin;

alter table public.assignments
  add column absent_at timestamptz,
  add constraint assignments_absence_excludes_approval
    check (absent_at is null or approved_at is null);

create or replace function private.publish_test(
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

  update public.tests set published_at = now() where id = p_test_id;
end;
$$;

create or replace function private.submit_marks(p_test_id uuid, p_marks numeric)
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

  if assignment.absent_at is not null then
    raise exception 'You are marked absent for this test.' using errcode = '22023';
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

create or replace function private.approve_marks(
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

  if assignment.absent_at is not null then
    raise exception 'Clear the absence before approving marks.' using errcode = '22023';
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

create function private.set_assignment_absence(
  p_test_id uuid,
  p_student_id uuid,
  p_absent boolean,
  p_submitted_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  assignment public.assignments%rowtype;
begin
  perform 1
  from public.tests as test
  where test.id = p_test_id
    and test.published_at is not null
    and private.class_role(test.class_id) = 'teacher';

  if not found then
    raise exception 'You can only change attendance for classes you teach.' using errcode = '42501';
  end if;

  select * into assignment
  from public.assignments as assigned
  where assigned.test_id = p_test_id and assigned.student_id = p_student_id
  for update;

  if not found then
    raise exception 'This student is not assigned to the test.' using errcode = '22023';
  end if;

  if p_absent is null then
    raise exception 'Choose whether the student was absent.' using errcode = '22023';
  end if;

  if assignment.approved_at is not null then
    raise exception 'Attendance cannot change after marks are approved.' using errcode = '22023';
  end if;

  if (assignment.absent_at is not null) = p_absent then
    return;
  end if;

  if assignment.submitted_at is distinct from p_submitted_at then
    raise exception 'The student submission changed. Review the latest marks before changing attendance.' using errcode = '40001';
  end if;

  update public.assignments
  set absent_at = case when p_absent then clock_timestamp() else null end
  where test_id = p_test_id and student_id = p_student_id;
end;
$$;

create function public.set_assignment_absence(
  p_test_id uuid,
  p_student_id uuid,
  p_absent boolean,
  p_submitted_at timestamptz
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.set_assignment_absence(p_test_id, p_student_id, p_absent, p_submitted_at);
$$;

revoke all on function
  private.set_assignment_absence(uuid, uuid, boolean, timestamptz),
  public.set_assignment_absence(uuid, uuid, boolean, timestamptz)
  from public, anon, authenticated;

grant execute on function
  private.set_assignment_absence(uuid, uuid, boolean, timestamptz),
  public.set_assignment_absence(uuid, uuid, boolean, timestamptz)
  to authenticated;

commit;
