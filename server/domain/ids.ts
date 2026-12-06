import { z } from 'zod'

/** A project id in a path; anything else is answered as a project that does not exist. */
export const projectId = z.uuid({ message: 'Use the project id.' })

/** Any other record id in a path (task, criterion, …); anything else is answered as not found. */
export const recordId = z.uuid({ message: 'Use the record id.' })
