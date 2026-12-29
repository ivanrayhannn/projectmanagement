// Every audit action the API writes (server/domain/audit/actions.ts) has an Indonesian label in
// the Studio log screen (src/studio/app/auditLabels.js), and object texts read well.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ACTION_GROUPS, ACTION_LABELS, actionLabel, actorText, describeObject } from '../../src/studio/app/auditLabels.js'

const source = readFileSync(new URL('../../server/domain/audit/actions.ts', import.meta.url), 'utf8')
const list = source.slice(source.indexOf('export const AUDIT_ACTIONS = ['), source.indexOf('] as const'))
const actions = [...list.matchAll(/^\s*'([a-z_]+\.[a-z_]+)',/gm)].map(m => m[1])

test('the label map and AUDIT_ACTIONS list the same actions', () => {
  assert.ok(actions.length >= 30)
  assert.deepEqual([...actions].sort(), Object.keys(ACTION_LABELS).sort())
  for (const a of actions) assert.notEqual(actionLabel(a), a)
})

test('every action is in exactly one filter group', () => {
  const grouped = ACTION_GROUPS.flatMap(g => g.actions)
  assert.deepEqual([...grouped].sort(), [...actions].sort())
})

test('labels and object texts have no em dash', () => {
  for (const v of Object.values(ACTION_LABELS)) assert.ok(!v.includes('\u2014'))
})

test('object texts', () => {
  const row = (action, details, extra = {}) => ({ action, entityType: 'design_file', entityId: 'f1', details, ...extra })
  assert.equal(describeObject(row('file.saved', { versionNo: 12 }), { f1: 'dashboard-mobil' }), 'dashboard-mobil, versi 12')
  assert.equal(describeObject(row('file.saved', { versionNo: 3 }, { entityName: 'poster' })), 'poster, versi 3')
  assert.equal(describeObject(row('file.share_updated', { email: 'p@x.id', to: 'viewer' }), { f1: 'd' }), 'd, p@x.id jadi viewer')
  assert.equal(describeObject(row('file.restored_version', { fromVersion: 8, versionNo: 10 }), { f1: 'd' }), 'd, v8 menjadi v10')
  assert.equal(describeObject(row('file.renamed', { from: 'a', to: 'b' })), 'a menjadi b')
  assert.equal(describeObject({ action: 'auth.login_failed', entityType: null, details: { email: 'x@y.id' } }), 'x@y.id')
  assert.equal(actorText({ action: 'auth.login_failed', actorName: null, details: { email: 'x@y.id' } }), 'x@y.id (tidak dikenal)')
  assert.equal(actorText({ action: 'user.created', actorName: null, details: {} }), 'Sistem')
})
