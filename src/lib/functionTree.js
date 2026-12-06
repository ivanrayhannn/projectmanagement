// Builds the Function List tree (Module → Function → Sub-function) and rolls figures up.
// PRD business rule 1: a parent's progress is the man-day weighted average of its children.

/** Weighted progress of nodes by man-days; equal weights when no node has an estimate. */
export function weightedProgress(nodes) {
  if (!nodes.length) return 0
  const mandays = nodes.reduce((sum, n) => sum + n.mandays, 0)
  if (mandays === 0) return Math.round(nodes.reduce((sum, n) => sum + n.progress, 0) / nodes.length)
  return Math.round(nodes.reduce((sum, n) => sum + n.progress * n.mandays, 0) / mandays)
}

function rollUp(node, children) {
  if (!children.length) return { ...node, children }
  return {
    ...node,
    children,
    mandays: children.reduce((sum, c) => sum + c.mandays, 0),
    progress: weightedProgress(children),
  }
}

function functionNode(fn, byParent) {
  const children = (byParent.get(fn.id) ?? []).map(child => functionNode(child, byParent))
  return rollUp({ ...fn, kind: 'function' }, children)
}

/**
 * Tree for one project: modules (by `order`) with their top-level functions (by code), each with
 * sub-functions. Every node gets `children`, `mandays` and `progress`; modules also get `count`
 * (functions incl. sub-functions). Returns { modules, mandays, progress, count }.
 */
export function buildFunctionTree(allModules, allFunctions, projectId) {
  const functions = allFunctions.filter(f => f.projectId === projectId).sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))
  const byParent = new Map()
  for (const f of functions) {
    const key = f.parentId ?? 'module:' + f.moduleId
    byParent.set(key, [...(byParent.get(key) ?? []), f])
  }
  const modules = allModules
    .filter(m => m.projectId === projectId)
    .sort((a, b) => a.order - b.order)
    .map(m => {
      const children = (byParent.get('module:' + m.id) ?? []).map(f => functionNode(f, byParent))
      const count = functions.filter(f => f.moduleId === m.id).length
      return { ...rollUp({ ...m, kind: 'module', mandays: 0, progress: 0 }, children), count }
    })
  return {
    modules,
    mandays: modules.reduce((sum, m) => sum + m.mandays, 0),
    progress: weightedProgress(modules.filter(m => m.children.length)),
    count: functions.length,
  }
}

/**
 * What a set of patches ([{ id, patch }]) does to the rolled-up figures of one project: the
 * project's weighted progress before and after, and each module or parent function whose
 * progress moves. Returns { project: { before, after }, nodes: [{ id, kind, code, name, before, after }] }.
 */
export function progressImpact(allModules, allFunctions, projectId, patches) {
  const byId = new Map(patches.map(p => [p.id, p.patch]))
  const patched = allFunctions.map(f => (byId.has(f.id) ? { ...f, ...byId.get(f.id) } : f))
  const before = buildFunctionTree(allModules, allFunctions, projectId)
  const after = buildFunctionTree(allModules, patched, projectId)
  const flat = tree => {
    const out = new Map()
    const walk = node => {
      if (node.children.length) out.set(node.id, node)
      node.children.forEach(walk)
    }
    tree.modules.forEach(walk)
    return out
  }
  const was = flat(before)
  const nodes = [...flat(after).values()]
    .filter(node => was.get(node.id)?.progress !== node.progress)
    .map(node => ({ id: node.id, kind: node.kind, code: node.code ?? null, name: node.name, before: was.get(node.id).progress, after: node.progress }))
  return { project: { before: before.progress, after: after.progress }, nodes }
}
