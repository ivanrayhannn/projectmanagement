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
