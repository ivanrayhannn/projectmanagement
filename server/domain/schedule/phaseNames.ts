import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Db, Tx } from '../../db/client'
import { PHASE_LABEL_MAX, projects, schedulePhase, schedulePhaseNames } from '../../db/schema'
import { logActivity } from '../activity/log'
import { lockProject, standing } from './revisions'

// What a project calls its schedule phases. The seven phases and their order are fixed (Requirement
// to Hypercare); a PM may name them the project's way, e.g. TMAP's "UR · User Requirement" for
// Requirement. Only renamed phases are stored; the others keep their standard name.

export const PHASES = schedulePhase.enumValues
export type Phase = (typeof PHASES)[number]
export type PhaseName = { phase: Phase; label: string; renamed: boolean }

/** The project's phase names in phase order; standard names where none is set. */
export async function phaseNames(db: Db | Tx, projectId: string): Promise<PhaseName[]> {
  const rows = await db.select({ phase: schedulePhaseNames.phase, label: schedulePhaseNames.label }).from(schedulePhaseNames).where(eq(schedulePhaseNames.projectId, projectId)).orderBy(asc(schedulePhaseNames.phase))
  const byPhase = new Map(rows.map(r => [r.phase, r.label]))
  return PHASES.map(phase => ({ phase, label: byPhase.get(phase) ?? phase, renamed: byPhase.has(phase) }))
}

export async function listPhaseNames(db: Db, projectId: string) {
  const [project] = await db.select({ id: projects.id, code: projects.code }).from(projects).where(eq(projects.id, projectId))
  return project ? { data: { project, phases: await phaseNames(db, projectId) } } : null
}

/** Body of PUT /api/projects/{id}/schedule/phases: the phases to name; a phase left out keeps its name. */
export const phaseNamesBody = z
  .object({
    changedBy: z.uuid({ message: 'Use the id of the person changing the schedule.' }),
    phases: z
      .array(z.object({ phase: z.enum(PHASES, { message: `Use one of: ${PHASES.join(', ')}.` }), label: z.string({ message: 'Give the phase a name.' }) }).strict())
      .min(1, { message: 'Name at least one phase.' })
      .max(PHASES.length, { message: 'Name each phase once.' }),
  })
  .strict()
export type PhaseNamesBody = z.infer<typeof phaseNamesBody>

export type PhaseNamesResult =
  | { kind: 'not_found' }
  | { kind: 'invalid'; errors: Record<string, string> }
  | { kind: 'ok'; data: { result: 'saved' | 'unchanged'; changes: string[]; phases: PhaseName[] } }

/** Renames phases; a name equal to the standard one puts the phase back. Only a PM of the project. */
export async function renamePhases(db: Db, projectId: string, body: PhaseNamesBody): Promise<PhaseNamesResult> {
  return db.transaction(async (tx): Promise<PhaseNamesResult> => {
    const [project] = await lockProject(tx, projectId)
    if (!project) return { kind: 'not_found' }
    const errors: Record<string, string> = {}
    const person = await standing(tx, project, body.changedBy)
    if (!person) errors.changedBy = 'No active person with this id.'
    else if (!person.pm) errors.changedBy = 'Only a PM of this project can name its phases.'

    const current = await phaseNames(tx, projectId)
    const next = new Map(current.map(p => [p.phase, p.label]))
    const sent = new Set<Phase>()
    body.phases.forEach((p, i) => {
      const label = p.label.trim()
      if (sent.has(p.phase)) errors[`phases.${i}.phase`] = `${p.phase} is named twice.`
      else if (!label) errors[`phases.${i}.label`] = 'Give the phase a name.'
      else if (label.length > PHASE_LABEL_MAX) errors[`phases.${i}.label`] = `Keep it to ${PHASE_LABEL_MAX} characters.`
      sent.add(p.phase)
      if (label) next.set(p.phase, label)
    })
    // A name the project already uses for another phase (after this change) is refused.
    body.phases.forEach((p, i) => {
      const label = next.get(p.phase)!.toLowerCase()
      const other = PHASES.find(q => q !== p.phase && next.get(q)!.toLowerCase() === label)
      if (other && !errors[`phases.${i}.label`]) errors[`phases.${i}.label`] = `“${next.get(other)}” is already the name of ${other}.`
    })
    if (Object.keys(errors).length) return { kind: 'invalid', errors }

    const changes = current.filter(p => next.get(p.phase) !== p.label).map(p => `${p.label} renamed to ${next.get(p.phase)}`)
    if (changes.length) {
      await tx.delete(schedulePhaseNames).where(eq(schedulePhaseNames.projectId, projectId))
      const renamed = [...next].filter(([phase, label]) => label !== phase)
      if (renamed.length) await tx.insert(schedulePhaseNames).values(renamed.map(([phase, label]) => ({ projectId, phase, label })))
      await logActivity(tx, [
        { projectId, entityType: 'project', entityId: projectId, action: 'phase-names', summary: `Phase names: ${changes.join('; ')}`, actorId: body.changedBy, before: { phases: current }, after: { phases: [...next].map(([phase, label]) => ({ phase, label })) } },
      ])
    }
    return { kind: 'ok', data: { result: changes.length ? 'saved' : 'unchanged', changes, phases: await phaseNames(tx, projectId) } }
  })
}
