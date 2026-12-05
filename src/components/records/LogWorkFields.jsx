import { Field } from '../ui/Modal.jsx'
import { MemberSelect } from './TaskFields.jsx'
import { useDb } from '../../store/db.js'
import { CURRENT_MEMBER_ID } from '../../data/team.js'
import { TODAY } from '../../lib/dates.js'

/** Fields for logging man-hours against a task (Catat). taskId fixes the task when given. */
export default function LogWorkFields({ taskId, member }) {
  const db = useDb()
  const openTasks = db.tasks.filter(t => t.status !== 'done' || t.id === taskId)
  return (
    <>
      {taskId ? (
        <input type="hidden" name="taskId" value={taskId} />
      ) : (
        <Field label="Task" wide>
          <select className="input" name="taskId" required defaultValue="">
            <option value="" disabled>Choose a task</option>
            {openTasks.map(t => <option key={t.id} value={t.id}>{t.id} · {t.title}</option>)}
          </select>
        </Field>
      )}
      <Field label="Person">
        <MemberSelect name="member" defaultValue={member ?? CURRENT_MEMBER_ID} />
      </Field>
      <Field label="Date">
        <input className="input" type="date" name="date" required defaultValue={TODAY} max={TODAY} />
      </Field>
      <Field label="Hours">
        <input className="input" type="number" name="hours" min="0.25" max="12" step="0.25" required defaultValue="1" />
      </Field>
      <Field label="Activity" wide>
        <input className="input" name="activity" required placeholder="What was done" />
      </Field>
      <p className="form__note">New entries start as Logged (Catat). A reviewer marks them Reviewed or Adjusts them; reviewed hours on MA tasks count toward the contract quota.</p>
    </>
  )
}
