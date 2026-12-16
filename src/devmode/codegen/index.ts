import { cssGenerator } from './css'
import { composeGenerator } from './compose'
import { reactGenerator } from './react'
import { swiftuiGenerator } from './swiftui'
import { tailwindGenerator } from './tailwind'
import type { Generator } from './types'

export type { CodeLanguage, GenerateOptions, Generator } from './types'

// Registry of code generators, in display order. registerGenerator() replaces by id.
const generators = new Map<string, Generator>()

export function registerGenerator(g: Generator): void {
  generators.set(g.id, g)
}

export const getGenerators = (): Generator[] => [...generators.values()]
export const getGenerator = (id: string): Generator | undefined => generators.get(id)

for (const g of [cssGenerator, tailwindGenerator, reactGenerator, swiftuiGenerator, composeGenerator]) registerGenerator(g)

export const DEFAULT_GENERATOR = 'css'
