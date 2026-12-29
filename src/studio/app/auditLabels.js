// Indonesian labels for the audit log (server/domain/audit/actions.ts, AUDIT_ACTIONS). Every action
// the API writes has a label here; tests/studio/auditLabels.test.mjs checks the two lists match.

export const ACTION_LABELS = {
  'auth.login': 'Masuk',
  'auth.login_failed': 'Gagal masuk',
  'auth.login_rate_limited': 'Masuk diblokir sementara',
  'auth.logout': 'Keluar',
  'auth.logout_all': 'Keluar dari semua perangkat',
  'auth.password_changed': 'Mengganti password',
  'auth.password_change_failed': 'Gagal mengganti password',
  'session.revoked': 'Mencabut sesi',
  'access.denied': 'Akses ditolak',
  'user.created': 'Menambah user',
  'user.updated': 'Mengubah user',
  'user.deactivated': 'Menonaktifkan user',
  'user.password_reset': 'Mereset password user',
  'audit.exported': 'Mengekspor log',
  'file.created': 'Membuat file',
  'file.opened': 'Membuka file',
  'file.saved': 'Menyimpan file',
  'file.imported': 'Mengimpor file',
  'file.downloaded': 'Mengunduh file',
  'file.renamed': 'Mengganti nama file',
  'file.deleted': 'Memindahkan file ke Sampah',
  'file.save_conflict': 'Konflik saat menyimpan',
  'file.restored': 'Memulihkan file dari Sampah',
  'file.restored_version': 'Memulihkan versi',
  'file.shared': 'Membagikan file',
  'file.share_updated': 'Mengubah akses file',
  'file.unshared': 'Mencabut akses file',
  'file.duplicated': 'Menduplikat file',
  'figpulu.labels_saved': 'Menyimpan label Figpulu',
  'figpulu.prototype_saved': 'Menyimpan prototipe Figpulu',
}

/** Groups for the action filter, in this order. */
export const ACTION_GROUPS = [
  { label: 'Masuk dan sesi', prefix: ['auth.', 'session.'] },
  { label: 'File desain', prefix: ['file.'] },
  { label: 'Figpulu', prefix: ['figpulu.'] },
  { label: 'User dan akses', prefix: ['user.', 'access.'] },
  { label: 'Log', prefix: ['audit.'] },
].map(g => ({ label: g.label, actions: Object.keys(ACTION_LABELS).filter(a => g.prefix.some(p => a.startsWith(p))) }))

export const actionLabel = action => ACTION_LABELS[action] ?? action

export const RESULT_LABELS = { success: 'Berhasil', failure: 'Gagal', denied: 'Ditolak' }
export const RESULT_CLASS = { success: 'ok', failure: 'fail', denied: 'deny' }

const REASONS = {
  unknown_email: 'email tidak terdaftar',
  wrong_password: 'password salah',
  no_password_set: 'akun belum punya password',
  inactive: 'akun nonaktif',
  wrong_current: 'password saat ini salah',
  rate_limited: 'terlalu banyak percobaan',
  admin_only: 'khusus admin',
  csrf_origin_mismatch: 'asal permintaan tidak cocok',
  csrf_origin_missing: 'asal permintaan tidak ada',
  csrf_origin_invalid: 'asal permintaan tidak valid',
  password_change_required: 'wajib ganti password dulu',
  no_access: 'tidak punya akses',
  role_insufficient: 'peran tidak cukup',
}
export const reasonLabel = reason => REASONS[reason] ?? reason

const ROLE = { editor: 'editor', viewer: 'viewer' }

/**
 * What a log row is about, in words: "dashboard-mobil, versi 12", "Putri Lestari jadi viewer".
 * names maps file ids to their current names (files the reader can see).
 */
export function describeObject(row, names = {}) {
  const d = row.details ?? {}
  const shortId = id => (id ? String(id).slice(0, 8) : '')
  if (row.entityType === 'design_file' || d.sourceFilename || row.action.startsWith('file.') || row.action.startsWith('figpulu.')) {
    const name = names[row.entityId] ?? row.entityName ?? d.name ?? d.to ?? (d.sourceFilename ? d.sourceFilename : null) ?? (row.entityId ? `file ${shortId(row.entityId)}` : 'file')
    switch (row.action) {
      case 'file.saved':
        return d.unchanged ? `${name}, versi ${d.versionNo} (tanpa perubahan)` : `${name}, versi ${d.versionNo}`
      case 'file.opened':
      case 'file.created':
        return d.versionNo ? `${name}, versi ${d.versionNo}` : name
      case 'file.downloaded':
        return d.versionNo ? `${name}.figcraft, versi ${d.versionNo}` : name
      case 'file.imported':
        return d.sourceFilename ? (d.versionNo ? `${d.sourceFilename} menjadi ${name}, versi ${d.versionNo}` : d.sourceFilename) : name
      case 'file.save_conflict':
        return `${name}, versi ${d.baseVersion} sudah tidak terbaru (terkini ${d.currentVersion})`
      case 'file.renamed':
        return `${d.from} menjadi ${d.to}`
      case 'file.restored_version':
        return `${name}, v${d.fromVersion} menjadi v${d.versionNo}`
      case 'file.shared':
        return `${name}, ${d.email} sebagai ${ROLE[d.role] ?? d.role}`
      case 'file.share_updated':
        return `${name}, ${d.email} jadi ${ROLE[d.to] ?? d.to}`
      case 'file.unshared':
        return `${name}, akses ${d.email} dicabut`
      case 'file.duplicated':
        return `${d.sourceName ?? 'file'} versi ${d.sourceVersion} menjadi ${name}`
      case 'access.denied':
        return `${name}, ${reasonLabel(d.reason)}`
      default:
        return name
    }
  }
  if (row.entityType === 'user') return d.email ?? `user ${shortId(row.entityId)}`
  if (row.action === 'access.denied') return `${d.method ?? ''} ${d.path ?? ''}${d.reason ? `, ${reasonLabel(d.reason)}` : ''}`.trim()
  if (row.action.startsWith('auth.login')) return d.email ?? ''
  if (row.action === 'auth.password_change_failed') return reasonLabel(d.reason)
  if (row.action === 'audit.exported') return `${d.rows ?? 0} baris`
  if (row.entityType === 'session') return `Sesi ${shortId(row.entityId)}`
  return ''
}

/** Who did it: the actor's name; with no actor, the e-mail tried at sign-in, or "Sistem" (scripts such as db:seed:admin). */
export const actorText = row => {
  if (row.actorName) return row.actorName
  if (row.action.startsWith('auth.')) return row.details?.email ? `${row.details.email} (tidak dikenal)` : 'Tidak dikenal'
  return 'Sistem'
}
