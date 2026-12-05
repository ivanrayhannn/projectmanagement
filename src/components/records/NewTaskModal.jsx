import { FormModal } from '../ui/Modal.jsx'
import { NewTaskFields } from './TaskFields.jsx'
import { createTask } from '../../store/actions.js'
import { parseTargetKey } from '../../data/lookup.js'

/** "New task" form in a modal. initial pre-fills fields (target, assignee, ticket…). */
export default function NewTaskModal({ open, onClose, initial, onCreated }) {
  return (
    <FormModal
      open={open}
      onClose={onClose}
      eyebrow="Ticket & Task Management"
      title="New task"
      submitLabel="Create task"
      onSubmit={values => {
        const task = createTask({ ...values, target: parseTargetKey(values.target) })
        onCreated?.(task)
      }}
    >
      <NewTaskFields initial={initial} />
    </FormModal>
  )
}
