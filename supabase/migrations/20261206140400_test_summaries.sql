begin;

-- Keep classroom lists small. Both underlying tables still enforce the caller's policies.
create view public.test_summaries with (security_invoker = true) as
select t.id, t.class_id, t.title, t.subject, t.max_marks, t.attempt_count,
       t.created_at, t.created_by, t.published_at, t.revision,
       cardinality(t.draft_student_ids) as recipient_count,
       coalesce(p.pending_count, 0) as pending_count,
       coalesce(p.assignment_count, 0) as assignment_count,
       coalesce(p.reviewed_count, 0) as reviewed_count
from public.tests t
left join (
  select test_id, count(*)::integer as assignment_count,
         (count(*) filter (where approved_marks is not null or absent_at is not null))::integer as reviewed_count,
         (count(*) filter (where submitted_marks is not null and approved_marks is null and absent_at is null))::integer as pending_count
  from public.assignments
  group by test_id
) p on p.test_id = t.id;

revoke all on public.test_summaries from public, anon, authenticated;
grant select on public.test_summaries to authenticated;
commit;
