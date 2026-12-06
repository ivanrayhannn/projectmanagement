import { describe, expect, it } from 'vitest'
import { editRefusal, managesProject, seeRefusal, seesProject, type Standing } from './policy'

const me = 'u-1'
const as = (globalRole: Standing['globalRole'], projectRole: Standing['projectRole'] = null, onProject = projectRole !== null): Standing => ({ id: me, name: 'Ana', globalRole, projectRole, onProject })
const mine = { code: 'TSK-1', assigneeId: me }
const theirs = { code: 'TSK-2', assigneeId: 'u-2' }

describe('role rules for an issue (PRD: Admin, PM, Member, Vendor, Viewer; RBAC per project)', () => {
  it('lets an admin see and change every issue, on any project', () => {
    expect(seeRefusal(as('admin'), theirs)).toBeNull()
    expect(editRefusal(as('admin'), theirs)).toBeNull()
  })

  it('lets PMs and members work on the issues of the projects they are on', () => {
    for (const role of ['pm', 'member'] as const) {
      expect(editRefusal(as(role, 'dev'), theirs)).toBeNull()
      expect(seeRefusal(as(role), theirs)).toBe('Only people on the project see its issues; TSK-2 is not shared with Ana.')
      expect(editRefusal(as(role), theirs)).toBe('Only people on the project change TSK-2.')
    }
    // The PIC is on the project without a member row.
    expect(editRefusal(as('pm', null, true), theirs)).toBeNull()
  })

  it('lets a vendor see and change only the issues assigned to them', () => {
    for (const vendor of [as('vendor'), as('member', 'vendor')]) {
      expect(seeRefusal(vendor, mine)).toBeNull()
      expect(editRefusal(vendor, mine)).toBeNull()
      expect(seeRefusal(vendor, theirs)).toBe('A vendor sees only the issues assigned to them; TSK-2 is not shared with Ana.')
      expect(editRefusal(vendor, theirs)).toBe('A vendor changes only the issues assigned to them; TSK-2 is not.')
    }
  })

  it('lets a viewer read and change nothing: Management every project, a project viewer that project', () => {
    expect(seeRefusal(as('viewer'), theirs)).toBeNull()
    expect(editRefusal(as('viewer'), mine)).toBe('A viewer cannot change TSK-1.')
    expect(seeRefusal(as('member', 'viewer'), theirs)).toBeNull()
    expect(editRefusal(as('member', 'viewer'), theirs)).toBe('A viewer cannot change TSK-2.')
  })
  it('lets people on the project, admins and Management see its board, and its PMs manage it', () => {
    expect(seesProject(as('member', 'dev'))).toBe(true)
    expect(seesProject(as('viewer'))).toBe(true)
    expect(seesProject(as('vendor'))).toBe(false)
    expect(seesProject(as('pm'))).toBe(false)
    expect(managesProject(as('admin'))).toBe(true)
    expect(managesProject({ ...as('member', null, true), pic: true })).toBe(true)
    expect(managesProject(as('member', 'pm'))).toBe(true)
    expect(managesProject(as('pm', 'dev'))).toBe(false)
  })
})
