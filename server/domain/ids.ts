import { z } from 'zod'

/** A project id in a path; anything else is answered as a project that does not exist. */
export const projectId = z.uuid({ message: 'Use the project id.' })
