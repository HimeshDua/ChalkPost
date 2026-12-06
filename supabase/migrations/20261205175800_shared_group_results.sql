begin;

alter table public.assignments
  add column group_id uuid,
  add column group_label text,
  add column group_kind text,
  add constraint assignments_group_result_complete check (
    (group_id is null and group_label is null and group_kind is null)
    or (group_id is not null and group_label is not null and group_kind is not null
      and length(btrim(group_label)) between 1 and 80
      and group_kind in ('group', 'team') and approved_at is not null)
  );

create table private.group_results (
  test_id uuid not null references public.tests(id),
  group_id uuid not null,
  label text not null,
  kind text not null,
  marks numeric not null,
  student_ids uuid[] not null,
  answers jsonb not null,
  approved_at timestamptz not null,
  approved_by uuid not null references auth.users(id),
  primary key (test_id, group_id)
);
alter table private.group_results enable row level security;
revoke all on table private.group_results from public, anon, authenticated;

create function private.approve_group_marks(
  p_test_id uuid,
  p_group_id uuid,
  p_label text,
  p_kind text,
  p_marks numeric,
  p_members jsonb,
  p_answers jsonb default '[]'::jsonb
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  target public.tests%rowtype;
  existing private.group_results%rowtype;
  selected uuid[];
  answers jsonb;
  member jsonb;
  answer jsonb;
  assignment public.assignments%rowtype;
  approved_time timestamptz := clock_timestamp();
begin
  select * into target from public.tests t
  where t.id = p_test_id and t.published_at is not null
    and private.class_role(t.class_id) = 'teacher'
  for update;
  if not found then
    raise exception 'You can only record group marks for published tests in classes you teach.' using errcode = '42501';
  end if;
  if p_group_id is null or p_label is null or length(btrim(p_label)) not between 1 and 80
    or p_label ~ '[[:cntrl:]]' or p_kind is null or p_kind not in ('group', 'team') then
    raise exception 'Choose a group or team and enter a label of up to 80 characters.' using errcode = '22023';
  end if;
  if p_marks is null or p_marks < 0 or p_marks > target.max_marks
    or p_marks >= 'Infinity'::numeric or p_marks <> round(p_marks, 2) then
    raise exception 'Enter marks within the test total, using at most two decimal places.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_members) is distinct from 'array' then
    raise exception 'Select the group members.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_members) not between 2 and 100 then
    raise exception 'Select between 2 and 100 group members.' using errcode = '22023';
  end if;
  for member in select value from jsonb_array_elements(p_members) loop
    if jsonb_typeof(member) is distinct from 'object'
      or jsonb_typeof(member -> 'student_id') is distinct from 'string'
      or not member ? 'submitted_at'
      or jsonb_typeof(member -> 'submitted_at') not in ('null', 'string')
      or member - 'student_id' - 'submitted_at' <> '{}'::jsonb then
      raise exception 'Each member needs an ID and the latest submission version.' using errcode = '22023';
    end if;
  end loop;
  select array_agg((m ->> 'student_id')::uuid order by (m ->> 'student_id')::uuid)
    into selected from jsonb_array_elements(p_members) m;
  if cardinality(selected) <> (select count(distinct id) from unnest(selected) id) then
    raise exception 'Select each student once.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'array' then
    raise exception 'Question attribution must be a list.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_answers) > jsonb_array_length(target.questions) then
    raise exception 'Only record one answering student per question.' using errcode = '22023';
  end if;
  for answer in select value from jsonb_array_elements(p_answers) loop
    if jsonb_typeof(answer) is distinct from 'object'
      or jsonb_typeof(answer -> 'question_index') is distinct from 'number'
      or jsonb_typeof(answer -> 'student_id') is distinct from 'string'
      or answer - 'question_index' - 'student_id' <> '{}'::jsonb then
      raise exception 'Choose the question and the student who answered it.' using errcode = '22023';
    end if;
    if (answer ->> 'question_index')::numeric <> trunc((answer ->> 'question_index')::numeric)
      or (answer ->> 'question_index')::numeric < 0
      or (answer ->> 'question_index')::numeric >= jsonb_array_length(target.questions)
      or not (answer ->> 'student_id')::uuid = any(selected) then
      raise exception 'Choose a valid question and an answering student from this group.' using errcode = '22023';
    end if;
  end loop;
  if jsonb_array_length(p_answers) <> (
    select count(distinct (a ->> 'question_index')::integer) from jsonb_array_elements(p_answers) a
  ) then
    raise exception 'Only record one answering student per question.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(a order by (a ->> 'question_index')::integer), '[]'::jsonb)
    into answers from jsonb_array_elements(p_answers) a;

  select * into existing from private.group_results g
    where g.test_id = p_test_id and g.group_id = p_group_id;
  if found then
    if existing.label = btrim(p_label) and existing.kind = p_kind and existing.marks = p_marks
      and existing.student_ids = selected and existing.answers = answers then
      return;
    end if;
    raise exception 'This group result was already saved with different details. Refresh the test.' using errcode = '40001';
  end if;

  -- Acquire assignment locks in the same order for every group operation.
  perform 1 from public.assignments a
    where a.test_id = p_test_id and a.student_id = any(selected)
    order by a.student_id for update;
  for member in select value from jsonb_array_elements(p_members) loop
    perform 1 from public.memberships m where m.class_id = target.class_id
      and m.user_id = (member ->> 'student_id')::uuid and m.role = 'student' for share;
    if not found then
      raise exception 'Every group member must be a student in this class.' using errcode = '22023';
    end if;
    select * into assignment from public.assignments a
      where a.test_id = p_test_id and a.student_id = (member ->> 'student_id')::uuid;
    if not found then
      raise exception 'Every group member must be assigned to this test.' using errcode = '22023';
    end if;
    if assignment.approved_at is not null or assignment.absent_at is not null then
      raise exception 'A selected student already has approved marks or is absent. Refresh and adjust the group.' using errcode = '40001';
    end if;
    if assignment.submitted_at is distinct from (member ->> 'submitted_at')::timestamptz then
      raise exception 'A student submission changed. Refresh before recording group marks.' using errcode = '40001';
    end if;
  end loop;

  insert into private.group_results(test_id, group_id, label, kind, marks, student_ids, answers, approved_at, approved_by)
  values (p_test_id, p_group_id, btrim(p_label), p_kind, p_marks, selected, answers, approved_time, auth.uid());
  update public.assignments set approved_marks = p_marks, approved_at = approved_time,
    group_id = p_group_id, group_label = btrim(p_label), group_kind = p_kind
    where test_id = p_test_id and student_id = any(selected);
end;
$$;

create function public.approve_group_marks(
  p_test_id uuid, p_group_id uuid, p_label text, p_kind text, p_marks numeric,
  p_members jsonb, p_answers jsonb default '[]'::jsonb
)
returns void language sql security invoker set search_path = ''
as $$ select private.approve_group_marks(p_test_id, p_group_id, p_label, p_kind, p_marks, p_members, p_answers); $$;

create function private.get_test_groups(p_test_id uuid)
returns table(group_id uuid, label text, kind text, marks numeric, student_ids uuid[], answers jsonb, approved_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.tests t where t.id = p_test_id and private.class_role(t.class_id) = 'teacher') then
    raise exception 'Only the class teacher can view group answer records.' using errcode = '42501';
  end if;
  return query select g.group_id, g.label, g.kind, g.marks, g.student_ids, g.answers, g.approved_at
    from private.group_results g where g.test_id = p_test_id order by g.approved_at, g.group_id;
end;
$$;

create function public.get_test_groups(p_test_id uuid)
returns table(group_id uuid, label text, kind text, marks numeric, student_ids uuid[], answers jsonb, approved_at timestamptz)
language sql security invoker set search_path = ''
as $$ select * from private.get_test_groups(p_test_id); $$;

revoke all on function private.approve_group_marks(uuid, uuid, text, text, numeric, jsonb, jsonb),
  public.approve_group_marks(uuid, uuid, text, text, numeric, jsonb, jsonb),
  private.get_test_groups(uuid), public.get_test_groups(uuid) from public, anon, authenticated;
grant execute on function private.approve_group_marks(uuid, uuid, text, text, numeric, jsonb, jsonb),
  public.approve_group_marks(uuid, uuid, text, text, numeric, jsonb, jsonb),
  private.get_test_groups(uuid), public.get_test_groups(uuid) to authenticated;

commit;
