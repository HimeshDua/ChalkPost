import { Menu } from '@base-ui/react/menu'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { KeyIcon } from '@phosphor-icons/react/dist/csr/Key'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { useRef, useState } from 'react'
import { Chip, GradeChip } from '../../components/ui/chip'
import { Mascot } from '../../components/mascots'
import { Button } from '../../components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import type { Backend } from '../../data/backend'
import type { Membership, StudentLogin } from '../../domain/classroom'
import type { StudentCounts } from './roster'
import { StudentEditor, type EditorMode } from './student-editor'
import { studentPath } from './student-record'
import './class-roster-table.css'

type ClassRosterTableProps = {
  rows: Membership[]
  countsByStudent: Map<string, StudentCounts>
  avatars: Map<string, string>
  client: Backend
  classId: string
  studentLogins: Map<string, StudentLogin>
  editor: { studentId: string; mode: EditorMode } | null
  onEdit: (studentId: string, mode: EditorMode) => void
  onClose: (studentId: string, mode: EditorMode) => void
  refresh: () => Promise<boolean>
}

type StudentRowProps = Pick<ClassRosterTableProps, 'client' | 'classId' | 'refresh'> & {
  member: Membership
  login?: StudentLogin
  avatar?: string
  mode?: EditorMode
  counts?: StudentCounts
  onEdit: (mode: EditorMode) => void
  onClose: (mode: EditorMode) => void
}

function StudentRow({
  client, classId, member, login, avatar, mode, counts, onEdit, onClose, refresh,
}: StudentRowProps) {
  const [busy, setBusy] = useState(false)
  const actionButton = useRef<HTMLButtonElement>(null)
  const openingEditor = useRef(false)
  const canRename = Boolean(login?.can_manage)
  const canReset = Boolean(login?.can_reset_password)
  const canEdit = mode === 'name' ? canRename : mode === 'password' && canReset
  const studentName = member.display_name
  const overall = counts?.overall
  const pending = counts?.pending ?? 0

  function closeEditor(action: EditorMode) {
    onClose(action)
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) actionButton.current?.focus()
    })
  }

  function selectAction(action: EditorMode) {
    if (mode === action) {
      closeEditor(action)
      return
    }
    openingEditor.current = true
    onEdit(action)
  }

  return (
    <>
      <tr role="row" className="class-roster-row">
        <th role="rowheader" scope="row" className="class-roster-student">
          <Tooltip>
            <TooltipTrigger
              render={
                <a
                  className="class-roster-profile"
                  href={'#' + studentPath(member.user_id)}
                />
              }
            >
              <Mascot variant={avatar} size={32} />
              <span className="class-roster-identity">
                <strong>{studentName}</strong>
                {login?.username && <span className="class-roster-login">{login.username}</span>}
              </span>
            </TooltipTrigger>
            <TooltipContent>View student profile</TooltipContent>
          </Tooltip>
        </th>
        <td role="cell" className="class-roster-grade">
          {overall ? <GradeChip grade={overall.grade} label={`${overall.grade} \u00b7 ${overall.percentage}%`} /> : <Chip label="Ungraded" />}
        </td>
        <td role="cell" className="class-roster-count">{counts?.assigned ?? 0}<span className="roster-count-label" aria-hidden="true"> assigned</span></td>
        <td role="cell" className="class-roster-count" data-pending={pending > 0}>{pending}<span className="roster-count-label" aria-hidden="true"> to review</span></td>
        <td role="cell" className="class-roster-actions">
          {(canRename || canReset) && (
            <Menu.Root onOpenChange={(open) => {
              if (open) openingEditor.current = false
            }}>
              <Menu.Trigger
                render={<Button variant="ghost" size="icon-sm" className="class-roster-action" ref={actionButton} />}
                aria-label={`Account actions for ${studentName}`}
                disabled={busy}
              >
                <DotsThreeIcon className="size-5" weight="bold" aria-hidden="true" />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner className="z-50" align="end" sideOffset={4}>
                  <Menu.Popup
                    className="class-roster-menu"
                    aria-label={`Account actions for ${studentName}`}
                    finalFocus={() => !openingEditor.current}
                  >
                    {canRename && (
                      <Menu.Item className="class-roster-menu-item" onClick={() => selectAction('name')}>
                        <PencilSimpleIcon size={16} aria-hidden="true" />
                        Edit name
                      </Menu.Item>
                    )}
                    {canReset && (
                      <Menu.Item className="class-roster-menu-item" onClick={() => selectAction('password')}>
                        <KeyIcon size={16} aria-hidden="true" />
                        Reset password
                      </Menu.Item>
                    )}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          )}
          {mode && canEdit && (
            <StudentEditor
              key={mode}
              client={client}
              classId={classId}
              studentId={member.user_id}
              studentName={studentName}
              loginEmail={login?.username}
              mode={mode}
              busy={busy}
              setBusy={setBusy}
              refresh={refresh}
              onClose={closeEditor}
            />
          )}
        </td>
      </tr>
    </>
  )
}

export function ClassRosterTable({
  rows, countsByStudent, avatars, client, classId, studentLogins, editor, onEdit, onClose, refresh,
}: ClassRosterTableProps) {
  return (
    <div className="class-roster">
      <table role="table" className="class-roster-table" aria-label="Student roster">
        <colgroup>
          <col />
          <col className="class-roster-grade-column" />
          <col className="class-roster-metric-column" />
          <col className="class-roster-metric-column" />
          <col className="class-roster-action-column" />
        </colgroup>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">Student</th>
            <th role="columnheader" scope="col" className="class-roster-grade">Grade</th>
            <th role="columnheader" scope="col" className="class-roster-count">Assigned tests</th>
            <th role="columnheader" scope="col" className="class-roster-count">Marks to review</th>
            <th role="columnheader" scope="col"><span className="sr-only">Account actions</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map(member => (
            <StudentRow
              key={member.user_id}
              client={client}
              classId={classId}
              member={member}
              login={studentLogins.get(member.user_id)}
              avatar={avatars.get(member.user_id)}
              mode={editor?.studentId === member.user_id ? editor.mode : undefined}
              counts={countsByStudent.get(member.user_id)}
              onEdit={mode => onEdit(member.user_id, mode)}
              onClose={mode => onClose(member.user_id, mode)}
              refresh={refresh}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
