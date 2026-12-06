import type {
  Assignment,
  GroupResult,
  GroupAnswer,
  Class,
  Membership,
  Profile,
  Question,
  StudentLogin,
  Test,
  TestSummary,
} from '../domain/classroom'

type Table<Row> = { Row: Row; Insert: never; Update: never; Relationships: [] }
type Subject = {
  id: string
  name: string
  canonical_name: string | null
  owner_id: string
  created_at: string
  used_bytes: number
}
type Source = {
  id: string
  subject_id: string
  title: string
  kind: 'pdf' | 'text' | 'notes' | 'past_paper' | 'test'
  byte_size: number
  content: string
  created_at: string
  version: number
}
type Editable<Row, Insert> = {
  Row: Row
  Insert: Insert
  Update: Partial<Insert>
  Relationships: []
}
export type Database = {
  public: {
    Tables: {
      subjects: Editable<Subject, Pick<Subject, 'name'>>
      subject_sources: Omit<Table<Source>, 'Insert'> & {
        Insert: Omit<Source, 'id' | 'created_at' | 'version'>
      }
      classes: Table<Class>
      memberships: Table<Membership>
      profiles: Table<Profile>
      tests: Table<Test>
      assignments: Table<Assignment>
    }
    Views: { test_summaries: { Row: TestSummary; Relationships: [] } }
    Functions: {
      read_teacher_answer_key: {
        Args: { p_test_id: string; p_questions: string[] }
        Returns: { answers: string[]; provider: string }[]
      }
      write_teacher_answer_key: {
        Args: {
          p_test_id: string
          p_questions: string[]
          p_answers: string[]
          p_provider: string
          p_expected_answers: string[]
        }
        Returns: undefined
      }
      get_or_create_subject: { Args: { p_name: string }; Returns: string }
      delete_subject_source: { Args: { p_source_id: string; p_version: number }; Returns: boolean }
      update_subject_source: {
        Args: {
          p_source_id: string
          p_version: number
          p_title: string
          p_kind: Source['kind']
          p_byte_size: number
          p_content: string
        }
        Returns: boolean
      }
      set_class_avatar: { Args: { p_class_id: string; p_avatar_key: string | null }; Returns: undefined }
      get_test_groups: { Args: { p_test_id: string }; Returns: GroupResult[] }
      approve_group_marks: {
        Args: {
          p_test_id: string
          p_group_id: string
          p_label: string
          p_kind: 'group' | 'team'
          p_marks: number
          p_members: { student_id: string; submitted_at: string | null }[]
          p_answers: GroupAnswer[]
        }
        Returns: undefined
      }
      save_test: {
        Args: {
          p_expected_student_ids: string[] | null
          p_student_ids: string[] | null
          p_test_id: string | null
          p_class_id: string
          p_title: string
          p_subject: string
          p_questions: Question[]
          p_max_marks: number
          p_attempt_count: number | null
          p_expected_revision: number | null
        }
        Returns: { id: string; revision: number }
      }
      publish_test: {
        Args: {
          p_test_id: string
          p_student_ids: string[] | null
          p_title: string
          p_subject: string
          p_questions: Question[]
          p_max_marks: number
          p_attempt_count: number | null
          p_expected_revision: number | null
        }
        Returns: undefined
      }
      submit_marks: { Args: { p_test_id: string; p_marks: number }; Returns: undefined }
      approve_marks: {
        Args: {
          p_test_id: string
          p_student_id: string
          p_marks: number
          p_submitted_at: string | null
        }
        Returns: undefined
      }
      set_assignment_absence: {
        Args: {
          p_test_id: string
          p_student_id: string
          p_absent: boolean
          p_submitted_at: string | null
        }
        Returns: undefined
      }
      update_my_profile: {
        Args: { p_display_name: string | null; p_avatar_key: string | null }
        Returns: undefined
      }
      rename_class_student: {
        Args: { p_class_id: string; p_student_id: string; p_display_name: string }
        Returns: undefined
      }
      list_class_student_logins: { Args: { p_class_id: string; p_student_id?: string }; Returns: StudentLogin[] }
    }
  }
}
