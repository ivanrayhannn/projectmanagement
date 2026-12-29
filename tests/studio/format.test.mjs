// Indonesian date and name formatting of the Studio screens (src/studio/app/format.js).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { baseName, bytes, initials, logTime, relative, roleLabel } from '../../src/studio/app/format.js'

test('relative dates like the mockups', () => {
  const now = new Date(2026, 11, 25, 15, 0)
  assert.equal(relative(new Date(2026, 11, 25, 14, 3), { now }), 'hari ini 14.03')
  assert.equal(relative(new Date(2026, 11, 24, 16, 40), { now, capital: true }), 'Kemarin 16.40')
  assert.equal(relative(new Date(2026, 11, 21, 9, 5), { now }), '21 Des 2026')
  assert.equal(relative(new Date(2026, 11, 22, 10, 31), { now, withTime: true }), '22 Des 2026 10.31')
  assert.equal(logTime(new Date(2026, 11, 25, 14, 3, 12), now), '25 Des 14.03.12')
})

test('initials, sizes, roles, names', () => {
  assert.equal(initials('Dimas Prasetyo'), 'DP')
  assert.equal(initials('admin'), 'AD')
  assert.equal(bytes(1874310), '1,8 MB')
  assert.equal(roleLabel('member'), 'User')
  assert.equal(baseName('surat-jalan.fig'), 'surat-jalan')
  assert.equal(baseName('a.FIGCRAFT'), 'a')
})
