# Database FigCraft dan Figpulu

Skema penyimpanan FigCraft (editor desain, mode host v0.20) dan Figpulu (Home, label, prototipe) di PostgreSQL. Skema Drizzle ada di `server/db/schema/figcraft.ts`, migrasinya `server/db/migrations/0009_figcraft_storage.sql`, `0010_auth_sessions.sql` (kolom `users.must_change_password`) dan `0011_version_thumbnail.sql` (kolom `design_file_versions.thumbnail`).

## ERD

```mermaid
erDiagram
    users ||--o{ sessions : "punya sesi"
    users ||--o{ design_files : "pemilik"
    design_files ||--o{ design_file_versions : "versi"
    design_files |o--o| design_file_versions : "current_version_id"
    users ||--o{ design_file_versions : "created_by"
    design_files ||--o{ file_shares : "dibagikan ke"
    users ||--o{ file_shares : "penerima"
    design_files ||--o{ import_reports : "laporan import"
    design_file_versions |o--o{ import_reports : "versi hasil import"
    design_files ||--o{ figpulu_label_edits : "label"
    users ||--o{ figpulu_label_edits : "milik"
    design_files ||--o{ figpulu_prototypes : "prototipe"
    users ||--o{ figpulu_prototypes : "milik"
    users |o--o{ audit_logs : "aktor"

    users {
        uuid id PK
        varchar email UK
        text password_hash "argon2id"
        global_role global_role
        boolean is_active
        timestamptz last_login_at
        timestamptz password_changed_at
        boolean must_change_password
    }
    sessions {
        uuid id PK
        uuid user_id FK
        char64 token_hash UK "SHA-256 hex dari token"
        timestamptz created_at
        timestamptz last_seen_at
        timestamptz expires_at
        timestamptz revoked_at
        inet ip
        text user_agent
    }
    design_files {
        uuid id PK
        uuid owner_id FK
        varchar name
        design_file_source source
        uuid current_version_id FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "soft delete"
    }
    design_file_versions {
        uuid id PK
        uuid file_id FK
        int version_no "unik per file"
        bytea content "zip .figcraft"
        bigint size_bytes
        char64 sha256
        bytea thumbnail "thumbnail.png dari zip"
        design_version_origin origin
        text note
        uuid created_by FK
        timestamptz created_at
    }
    file_shares {
        uuid file_id PK
        uuid user_id PK
        file_share_role role
        uuid created_by FK
        timestamptz created_at
    }
    import_reports {
        uuid id PK
        uuid file_id FK
        uuid version_id FK
        varchar source_filename
        import_source_format source_format
        bigint source_size
        jsonb warnings "array"
        uuid created_by FK
        timestamptz created_at
    }
    figpulu_label_edits {
        uuid file_id PK
        uuid user_id PK
        jsonb data
        timestamptz updated_at
    }
    figpulu_prototypes {
        uuid file_id PK
        uuid user_id PK
        jsonb data "format v 2"
        timestamptz updated_at
    }
    audit_logs {
        bigint id PK "identity"
        timestamptz occurred_at
        uuid actor_user_id FK "kosong bila gagal login"
        uuid session_id "bukan FK"
        varchar action
        varchar entity_type
        text entity_id "bukan FK"
        audit_result result
        inet ip
        text user_agent
        jsonb details
    }
```

## Tabel

| Tabel | Isi | Catatan |
| --- | --- | --- |
| `users` (tambahan) | `last_login_at`, `password_changed_at`, `must_change_password` | `is_active` sudah ada. User tidak dihapus, hanya dinonaktifkan. |
| `sessions` | Sesi login per browser | Token mentah hanya di cookie; DB menyimpan SHA-256 (hex, unik). Sesi berakhir di `expires_at` atau saat `revoked_at` diisi. Ikut terhapus bila user dihapus. |
| `design_files` | File desain milik satu user | `source`: `created`, `imported_fig`, `imported_figcraft`. Hapus = isi `deleted_at`. `current_version_id` wajib versi dari file yang sama (FK komposit). |
| `design_file_versions` | Setiap simpan = versi baru | `version_no` 1, 2, 3 per file (unik). `content` zip .figcraft, `size_bytes` harus sama dengan panjang isi, `sha256` hex. `origin`: `save`, `import`, `restore`. |
| `file_shares` | Berbagi file ke user lain | Satu baris per (file, user), peran `editor` atau `viewer`. Pemilik tidak punya baris share. |
| `import_reports` | Hasil import .fig / .figcraft | `warnings` array JSON bagian yang tak terbaca. `version_id` jadi kosong bila versinya hilang. |
| `figpulu_label_edits` | Edit label Figpulu | Satu baris per (file, user), `data` objek JSON. |
| `figpulu_prototypes` | Prototipe Figpulu | Satu baris per (file, user), `data` objek dengan angka `v` (format `{v:2,...}`). |
| `audit_logs` | Log semua aktivitas web | Append-only, lihat di bawah. |

## Aturan hapus

- Soft delete file: isi `deleted_at`; versi, share, laporan import dan data Figpulu tetap ada.
- Hard delete file (misalnya pembersihan oleh admin): versi, share, laporan import, label dan prototipe ikut terhapus (cascade). Baris `audit_logs` tetap ada karena `entity_id` bukan FK.
- User yang masih punya file, versi, share yang dibuatnya, atau entri log tidak bisa dihapus (restrict). Gunakan `is_active = false`.
- Sesi, share yang diterima, label dan prototipe milik user ikut terhapus bila user dihapus.

## Log audit

- Setiap aksi ditulis satu baris: siapa (`actor_user_id`, kosong untuk gagal login), sesi mana (`session_id`), apa (`action`), terhadap apa (`entity_type`, `entity_id`), hasil (`success`, `failure`, `denied`), `ip`, `user_agent`, dan `details` (objek JSON).
- Daftar `action` ada di `server/domain/audit/actions.ts` (`AUDIT_ACTIONS`, `AuditAction`): `auth.login`, `auth.login_failed`, `auth.login_rate_limited`, `auth.logout`, `auth.logout_all`, `auth.password_changed`, `auth.password_change_failed`, `session.revoked`, `access.denied`, `user.created`, `user.updated`, `user.deactivated`, `user.password_reset`, `audit.exported`, `file.created`, `file.opened`, `file.saved`, `file.imported`, `file.downloaded`, `file.save_conflict`, `file.renamed`, `file.deleted`, `file.restored`, `file.restored_version`, `file.shared`, `file.share_updated`, `file.unshared`, `figpulu.labels_saved`, `figpulu.prototype_saved`. DB memeriksa bentuk `area.kata_kerja`.
- Append-only: trigger `audit_logs_no_update` dan `audit_logs_no_delete` menolak setiap UPDATE dan DELETE (kode error 23001). TRUNCATE tidak ditolak karena hanya dipakai pemilik DB (misalnya `npm run db:seed -- --reset`), bukan oleh aplikasi.
- Tabel `activity_logs` (log per proyek) tidak berubah dan terpisah dari log ini.

## Password dan admin pertama

- Password di-hash dengan argon2id (`@node-rs/argon2`, 19 MiB, 2 iterasi, 1 lane), helper di `server/domain/auth/password.ts`. Panjang minimal 12 karakter.
- Admin pertama: isi `ADMIN_EMAIL` dan `ADMIN_PASSWORD` (opsional `ADMIN_NAME`) di environment, lalu jalankan:

```bash
npm run db:migrate
npm run db:seed:admin
```

- Tidak ada password bawaan; script gagal dengan pesan jelas bila variabel kosong. Bila email sudah terdaftar, tidak ada yang diubah. Pembuatan admin dicatat sebagai `user.created`.
- User lain dibuat oleh admin lewat API (`POST /api/studio/users`, lihat di bawah).

## API login, sesi dan user

Semua endpoint di bawah prefix `/api/studio`, JSON, pesan error dalam Bahasa Indonesia dengan bentuk `{ "error": { "code", "message" } }`. Route ada di `server/app/api/studio/**/route.ts`, logika di `server/domain/auth/` dan `server/domain/audit/`, helper HTTP (cookie, CSRF, guard sesi) di `server/http/studio.ts`. Tes: `server/app/api/studio/studio.test.ts`.

| Metode dan path | Siapa | Isi |
| --- | --- | --- |
| `POST auth/login` | Semua | `{ email, password }`. 200 `{ data: { user } }` + cookie sesi. 401 `invalid_credentials` (satu pesan untuk email tak dikenal dan password salah), 403 `account_inactive`, 429 `too_many_attempts` dengan header `Retry-After`. |
| `POST auth/logout` | Login | Mencabut sesi ini dan menghapus cookie. |
| `POST auth/logout-all` | Login | Mencabut semua sesi milik user, termasuk sesi ini. |
| `GET auth/me` | Login | User (`id`, `name`, `email`, `role`, `mustChangePassword`) dan sesi. 401 bila tidak ada sesi valid. |
| `POST auth/password` | Login | `{ current, new }`, password baru minimal 12 karakter. Mengisi `password_changed_at`, mematikan `must_change_password`, mencabut sesi lain. 422 bila password saat ini salah atau sama. 429 `too_many_attempts` (header `Retry-After`) setelah 5 kali password saat ini salah dalam 15 menit. |
| `GET auth/sessions` | Login | Sesi aktif milik user: browser, IP, dibuat, terakhir aktif, kedaluwarsa, `current`. |
| `DELETE auth/sessions/{id}` | Login | Mencabut satu sesi milik sendiri. 404 untuk sesi milik orang lain atau yang sudah berakhir. |
| `GET users` | Admin | Daftar user. |
| `POST users` | Admin | `{ name, email, role }`. 201 `{ data: { user, temporaryPassword } }`. Password sementara hanya ditampilkan sekali; user wajib menggantinya saat login pertama. 409 `email_taken`. |
| `PATCH users/{id}` | Admin | `{ name?, role?, isActive? }`. Menonaktifkan mencabut semua sesi user itu. 409 `self_deactivation` dan `last_admin`: admin tidak bisa menonaktifkan diri sendiri, dan admin aktif terakhir tidak bisa dinonaktifkan atau diturunkan perannya. |
| `POST users/{id}/reset-password` | Admin | Password sementara baru (ditampilkan sekali), semua sesi user dicabut, wajib ganti saat login berikutnya. |
| `GET audit` | Login | Log audit, terbaru dulu. Lihat bagian berikut. |

### Sesi dan cookie

- Cookie `figcraft_session`: token acak 32 byte (base64url), `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 7 hari. `Secure` dipasang bila permintaan lewat HTTPS (langsung atau `x-forwarded-proto: https`) atau `NODE_ENV=production`; pengembangan lokal lewat http tanpa `Secure`.
- DB hanya menyimpan SHA-256 (hex) token di `sessions.token_hash`.
- Masa berlaku 7 hari bergulir: bila aktivitas terakhir tercatat 5 menit lalu atau lebih, `last_seen_at` dan `expires_at` diperbarui dan cookie dikirim ulang. Paling banyak satu tulis per sesi per 5 menit.
- Sesi ditolak bila dicabut, kedaluwarsa, atau usernya nonaktif.
- Selama `must_change_password` aktif, sesi hanya boleh memakai `auth/me`, `auth/password`, `auth/sessions`, `auth/logout` dan `auth/logout-all`. Endpoint lain menjawab 403 `password_change_required`.

### Batas percobaan login

- Maksimal 5 gagal per email + IP dalam 15 menit, dihitung sejak login sukses terakhir dari email + IP yang sama. Percobaan ke-6 dijawab 429 walau passwordnya benar.
- Disimpan di DB, bukan memori proses: hitungan dibaca dari baris `auth.login_failed` di `audit_logs` (`details.email` dan `ip`). Dengan begitu batas tetap berlaku setelah server restart dan bila ada lebih dari satu proses, tanpa tabel tambahan. Percobaan saat terkunci dicatat sebagai `auth.login_rate_limited` dan tidak ikut dihitung, sehingga tidak memperpanjang kuncian.
- IP diambil dari entri pertama `x-forwarded-for` (atau `x-real-ip`) hanya bila env `TRUST_PROXY=1`, yaitu bila API berjalan di belakang reverse proxy milik sendiri yang menimpa header itu. Tanpa `TRUST_PROXY=1` header itu diabaikan (klien bisa mengisinya sendiri) dan IP dicatat kosong (tidak diketahui), karena route handler Next.js tidak memberi alamat koneksi. Dalam keadaan itu batas login praktis berlaku per email saja.

### Batas ganti password

- `POST auth/password` maksimal 5 kali password saat ini salah per user dalam 15 menit, dihitung sejak ganti password sukses terakhir. Berikutnya dijawab 429 walau passwordnya benar, tanpa memeriksa password, sehingga sesi yang dicuri tidak bisa dipakai menebak password.
- Hitungan dibaca dari baris `auth.password_change_failed` (result `failure`) di `audit_logs`. Percobaan saat terkunci dicatat sebagai `auth.password_change_failed` result `denied` (`details.reason` `rate_limited`) dan tidak ikut dihitung.

### CSRF

- Cookie `SameSite=Lax` sudah tidak dikirim pada POST lintas situs.
- Lapisan kedua: setiap metode selain GET/HEAD/OPTIONS wajib membawa header `Origin` yang host-nya sama dengan host permintaan (`x-forwarded-host` bila ada, lalu `Host`), atau, bila tidak ada `Origin`, header `X-Requested-With`. Halaman di situs lain tidak bisa menambahkan header itu tanpa preflight CORS, dan API ini tidak mengizinkan CORS. `Origin` dari host lain tetap ditolak walau ada `X-Requested-With`.
- Ditolak dengan 403 `csrf` dan dicatat sebagai `access.denied` (`details.reason` `csrf_origin_mismatch`, `csrf_origin_missing`, `csrf_origin_invalid`).
- Lewat proxy Vite (`/api` ke port 3001) `Host` tetap host Vite, jadi `Origin` halaman cocok.

### Audit per aksi

| Aksi | Kapan | `details` |
| --- | --- | --- |
| `auth.login` | Login sukses (entity `session`) | `email` |
| `auth.login_failed` | Email tak dikenal (aktor kosong), password salah, user nonaktif | `email`, `reason` (`unknown_email`, `wrong_password`, `no_password_set`, `inactive`) |
| `auth.login_rate_limited` | Login saat terkunci (result `denied`) | `email` |
| `auth.logout`, `auth.logout_all` | Keluar | `revokedSessions` untuk logout-all |
| `auth.password_changed` | Ganti password sukses | `revokedSessions` |
| `auth.password_change_failed` | Password saat ini salah (result `failure`) atau terkunci (result `denied`) | `reason` (`wrong_current`, `rate_limited`) |
| `session.revoked` | Mencabut satu sesi | `currentSession` |
| `user.created`, `user.updated`, `user.deactivated`, `user.password_reset` | Aksi admin (entity `user`) | `email`, `role`, `changes` (`from`/`to`), `revokedSessions` |
| `access.denied` | Setiap 403: bukan admin, CSRF, wajib ganti password (result `denied`) | `method`, `path`, `reason` |
| `audit.exported` | Ekspor CSV log | `rows`, `filters` |

- Helper: `recordAudit({ db?, actor, session, action, entity, result, details, req })` di `server/domain/audit/record.ts`. IP dari `x-forwarded-for` pertama (lalu `x-real-ip`, divalidasi sebagai IPv4/IPv6) hanya bila `TRUST_PROXY=1`, selain itu kosong; `user_agent` dari header. Kunci `details` yang mirip rahasia (`pass`, `token`, `secret`, `cookie`, `authorization`) dibuang di semua tingkat, jadi password tidak pernah masuk log.
- 401 (tanpa sesi) tidak dicatat: tidak ada aktor untuk disebut, dan pencatatan itu akan membuat siapa pun bisa membanjiri log.

### Membaca log: `GET /api/studio/audit`

- Filter (query): `actor` (UUID), `action` (satu atau beberapa dipisah koma), `entity_type` (`user`, `session`, `design_file`, `design_file_version`), `entity_id`, `result` (`success`, `failure`, `denied`), `from`, `to` (ISO 8601). Parameter lain ditolak 400.
- Paginasi cursor: urut `id` menurun, `limit` 1 sampai 200 (bawaan 50). Jawaban `{ data, nextCursor }`; kirim `cursor=<nextCursor>` untuk halaman berikutnya, `null` di halaman terakhir.
- `format=csv`: unduhan CSV (UTF-8 dengan BOM, CRLF) maksimal 10000 baris sesuai filter, kolom `id, occurred_at, actor_id, actor_name, actor_email, session_id, action, entity_type, entity_id, result, ip, user_agent, details`. Sel yang diawali `=`, `+`, `-`, `@` diberi awalan `'` agar tidak dijalankan sebagai rumus spreadsheet. Ekspor dicatat sebagai `audit.exported`.
- Admin melihat semua entri. User lain hanya melihat entri dengan aktor dirinya, atau entri tentang `design_file` yang ia miliki atau dibagikan kepadanya (`file_shares`), termasuk `design_file_version` dari file itu. Filter tidak bisa memperluas cakupan ini (`server/domain/audit/query.ts`, `visibleTo`).

- Jawaban JSON juga membawa `total` (jumlah baris yang cocok dengan filter, untuk "Menampilkan 1 sampai 25 dari N"). Baris tentang file desain membawa `entityName`, nama file saat ini.
- `GET /api/studio/auth/me?optional=1` menjawab 200 `{ data: null }` bila belum login (bukan 401), dipakai halaman Studio saat dibuka agar konsol browser bersih.
- `GET /api/studio/users` membawa `fileCount` per user: jumlah file miliknya yang tidak di Sampah.

## API file desain

Semua di bawah `/api/studio/files`, lewat guard sesi yang sama (`studioSession`: CSRF, 401, wajib ganti password). Route di `server/app/api/studio/files/**/route.ts`, logika di `server/domain/designFiles/`, helper HTTP di `server/http/studioFiles.ts` dan `server/http/studioFigpulu.ts`. Tes: `server/app/api/studio/files/files.test.ts` dan `server/domain/designFiles/convertFig.test.ts`.

### Hak akses file desain

File bersifat pribadi milik pembuatnya. Pemilik bisa membagikannya sebagai `editor` atau `viewer`. Admin global tidak otomatis bisa membuka file orang lain; admin melihat aktivitasnya lewat log audit.

| Aksi | Pemilik | Editor | Viewer | Orang lain, termasuk admin |
| --- | --- | --- | --- | --- |
| Lihat metadata, buka, unduh, thumbnail | Ya | Ya | Ya | 404 |
| Lihat versi, laporan import | Ya | Ya | Ya | 404 |
| Baca data Figpulu | Ya | Ya | Ya | 404 |
| Simpan versi, pulihkan versi | Ya | Ya | 403 | 404 |
| Simpan data Figpulu | Ya | Ya | 403 | 404 |
| Ganti nama, hapus, pulihkan dari Sampah, bagikan | Ya | 403 | 403 | 404 |

- 404 `not_found` dengan pesan yang sama untuk file yang tidak ada, file milik orang lain dan id yang bukan UUID, agar keberadaan file tidak bocor. 403 `forbidden` hanya untuk orang yang sudah punya peran pada file itu tetapi perannya kurang.
- Keduanya dicatat sebagai `access.denied` (entity `design_file`, `details.reason` `no_access` atau `role_insufficient`, `need`, `role`). Alasan `no_access` sama untuk file yang tidak ada dan file orang lain, karena user bisa membaca entri log miliknya sendiri.
- File di Sampah hilang bagi penerima share (404). Pemiliknya mendapat 404 `in_trash` sampai file dipulihkan.

### Endpoint

| Metode dan path | Siapa | Isi |
| --- | --- | --- |
| `GET files?scope=mine\|shared\|trash` | Login | Daftar untuk grid Home, terbaru diubah dulu: `id`, `name`, `source`, `owner`, `myRole`, `currentVersion` (`no`, `createdAt`, `createdBy`, `sizeBytes`, `sha256`), `thumbnailUrl` (kosong bila versi tidak punya thumbnail). `shareCount`: jumlah orang yang diberi akses (hanya untuk pemilik, selain itu `null`). `trash`: file milik sendiri yang dihapus. |
| `POST files` | Login | `{ name }` (maks 200 karakter). File kosong baru; versi 1 adalah template .figcraft kosong (satu page) yang dibuat oleh engine FigCraft (`server/domain/designFiles/emptyTemplate.ts`), dengan nama dokumen di dalamnya sama dengan nama file (FigCraft menampilkannya sebagai judul tab). 201 `{ data: { file } }`. |
| `POST files/import` | Login | `multipart/form-data`: `file`, opsional `name` (bawaan nama file tanpa ekstensi). Jenis ditentukan dari isi, bukan ekstensi: zip berisi `document.json` adalah .figcraft dan disimpan apa adanya; zip berisi `canvas.fig` atau kanvas `fig-kiwi` adalah .fig dan dikonversi dulu. Versi 1 dengan origin `import`, plus baris `import_reports` (`warnings` berisi bagian yang tak terbaca). 201 `{ data: { file, importReport } }`. 413 `too_large`, 422 `invalid_file`, 504 `conversion_timeout`. |
| `GET files/{id}` | Baca | `{ file, permissions: { canEdit, canManage } }`. |
| `PATCH files/{id}` | Pemilik | `{ name }`. Hanya nama di database yang berubah; nama dokumen di dalam .figcraft (judul tab FigCraft) tetap nama lama sampai file disimpan dengan nama baru dari editor. |
| `POST files/{id}/duplicate` | Baca | Opsional `{ name }` (bawaan `Salinan <nama>`). File baru milik pemanggil (viewer juga boleh) berisi salinan versi terkini dan thumbnailnya, versi 1 dengan catatan "Duplikat dari <nama> versi N". Nama dokumen di dalam .figcraft ikut nama baru. Dicatat `file.duplicated` (`sourceFileId`, `sourceName`, `sourceVersion`). 201 `{ data: { file } }`. |
| `DELETE files/{id}` | Pemilik | Soft delete (`deleted_at`). |
| `POST files/{id}/restore` | Pemilik | Mengeluarkan file dari Sampah. 404 `not_in_trash` bila tidak di Sampah. |
| `GET files/{id}/content?version=&purpose=` | Baca | Byte .figcraft (`application/zip`, `Content-Disposition` attachment, `X-Version-No`, `ETag` = SHA-256). Tanpa `version`: versi terkini. `purpose=open` dicatat `file.opened` (dibuka di editor), selain itu `file.downloaded`. |
| `PUT files/{id}/content` | Tulis | Body byte .figcraft (maks 50 MB), header `If-Match: <nomor versi dasar>`. 201 versi baru (origin `save`). 200 `unchanged: true` bila SHA-256 sama dengan versi terkini (tidak ada versi baru). 409 `version_conflict` dengan `currentVersion` bila versi dasar bukan versi terkini (orang lain sudah menyimpan). 428 tanpa `If-Match`, 413, 422 `invalid_file`. |
| `GET files/{id}/thumbnail?version=` | Baca | `thumbnail.png` versi itu. `ETag` = SHA-256 versi, `If-None-Match` dijawab 304. Dengan `version` boleh di-cache privat 1 tahun (versi tidak pernah berubah). 404 `no_thumbnail`. |
| `GET files/{id}/versions` | Baca | Semua versi, terbaru dulu: `no`, `origin`, `note`, `sizeBytes`, `sha256`, `createdAt`, `createdBy`, `isCurrent`, `thumbnailUrl`. |
| `POST files/{id}/versions/{no}/restore` | Tulis | Menyalin versi `no` menjadi versi baru (origin `restore`, catatan "Dipulihkan dari versi N"). 201. |
| `GET files/{id}/shares` | Pemilik | Daftar share: `user` (`id`, `name`, `email`, `isActive`), `role`, `createdAt`. |
| `PUT files/{id}/shares` | Pemilik | `{ email, role: editor\|viewer }`. 201 bila baru, 200 bila peran diubah atau sudah sama (`change`: `added`, `updated`, `unchanged`). 422 bila tidak ada user aktif dengan email itu atau email pemilik sendiri. |
| `DELETE files/{id}/shares?email=` atau `?userId=` | Pemilik | Berhenti membagikan. 404 `share_not_found`. |
| `GET files/{id}/figpulu/labels`, `GET files/{id}/figpulu/prototype` | Baca | Data milik pemanggil; bila belum ada, milik pemilik file (jadi viewer melihat label dan prototipe pemilik). `{ data, updatedAt, userId, own }`, `data` kosong bila belum ada. |
| `PUT files/{id}/figpulu/labels`, `PUT files/{id}/figpulu/prototype` | Tulis | Body objek JSON, maks 1 MB. Prototipe wajib `{ "v": 2, ... }`. 422 `invalid_data`, 413. |
| `GET files/{id}/import-report` | Baca | Laporan import file, terbaru dulu (`versionNo`, `sourceFilename`, `sourceFormat`, `sourceSize`, `warnings`, `createdBy`). Kosong untuk file yang dibuat di FigCraft. |

### Validasi upload

- Batas ukuran 50 MB (`MAX_DESIGN_FILE_BYTES` di `server/domain/designFiles/figcraftZip.ts`), untuk import dan simpan. `Content-Length` diperiksa dulu, lalu body dibaca dengan batas sehingga upload besar berhenti di tengah.
- Magic byte diperiksa, ekstensi tidak dipercaya. .figcraft wajib zip yang memuat `document.json` berisi objek JSON (maks 256 MB setelah diekstrak). `thumbnail.png` (PNG asli, maks 5 MB) disalin ke `design_file_versions.thumbnail` agar grid Home tidak membaca seluruh file.
- File palsu (mis. teks bernama `.figcraft`) ditolak 422 dan dicatat `file.imported` result `failure` tanpa entity.

### Konversi .fig

- Memakai logika yang sama dengan `scripts/figpulu-import-fig.mjs`, yang kini dipindah ke modul bersama `scripts/lib/fig-convert.mjs` (`sniffFig`, `convertFig`). CLI memanggil modul itu langsung; perilaku dan pesan errornya tidak berubah.
- API menjalankan `node scripts/lib/fig-convert.mjs <in.fig> <out.figcraft>` sebagai child process dengan timeout (bawaan 120 detik, env `FIG_IMPORT_TIMEOUT_MS`) di folder sementara yang hanya boleh dibaca dan ditulis engine. Alasannya: engine `figcraft-cli` adalah proses terpisah, dan konversi yang macet tidak boleh menahan proses API. Lokasi skrip dicari dari folder kerja (root repo atau `server/`), bisa ditimpa env `FIG_CONVERT_SCRIPT`.
- `figcraft-cli` harus ada di `.figcraft/bin/` (`scripts/fetch-figcraft-cli.sh`).

### Simpan dan konflik

- Simpan mengunci baris `design_files` (`SELECT ... FOR UPDATE`) lalu membandingkan `If-Match` dengan nomor versi terkini, sehingga dua editor yang mulai dari versi yang sama tidak saling menimpa: yang pertama menyimpan menang, yang kedua mendapat 409 dan harus memuat versi terbaru.
- SHA-256 dihitung di server. Isi yang identik dengan versi terkini tidak membuat versi baru dan dicatat `file.saved` dengan `details.unchanged: true`.

### Audit file

| Aksi | Kapan | `details` |
| --- | --- | --- |
| `file.created` | File kosong baru | `name`, `versionNo`, `size` |
| `file.imported` | Import sukses, atau gagal (result `failure`, tanpa entity) | `name`, `sourceFilename`, `format`, `size`, `storedSize`, `warnings` (jumlah), `versionNo`; saat gagal `reason` |
| `file.opened`, `file.downloaded` | Isi file dibaca (`purpose=open` atau tidak) | `versionNo`, `size`, `role` |
| `file.saved` | Simpan versi | `versionNo`, `baseVersion`, `size`, `unchanged` |
| `file.save_conflict` | 409 (result `failure`) | `baseVersion`, `currentVersion`, `size` |
| `file.renamed` | Ganti nama | `from`, `to` |
| `file.deleted`, `file.restored` | Ke Sampah dan kembali | `name` |
| `file.restored_version` | Pulihkan versi | `fromVersion`, `versionNo`, `size` |
| `file.shared`, `file.share_updated`, `file.unshared` | Share | `userId`, `email`, `role` atau `from`/`to` |
| `figpulu.labels_saved`, `figpulu.prototype_saved` | Data Figpulu disimpan | `size` |
| `access.denied` | 404 atau 403 pada file | `method`, `path`, `reason`, `need`, `role` |

- Semua memakai `entity_type` `design_file` dan `entity_id` id file, sehingga muncul di log pemilik dan penerima share (`visibleTo`). Isi file, label dan prototipe tidak pernah masuk `details`; hanya ukuran dan nomor versi.

### Memindahkan endpoint lama ke sesi

Endpoint project management lama masih menerima identitas lewat `?viewedBy` atau field body (`server/http/reader.ts`, `server/domain/access/policy.ts`) dan belum diubah. Cara memindahkannya nanti:

1. Di tiap route, panggil `studioSession(request)` dari `server/http/studio.ts` dan pakai `guard.ctx.session.user.id` sebagai pengganti `viewedBy` atau `changedBy`. Aturan RBAC di `policy.ts` tetap sama karena sudah menerima id user.
2. `issueReader` di `server/http/reader.ts` cukup diganti sumber id-nya: dari query ke sesi. Selama masa transisi bisa menerima keduanya (sesi diutamakan, `viewedBy` hanya bila tidak ada sesi), lalu `viewedBy` dihapus setelah frontend mengirim cookie.
3. Hapus field `changedBy` dan sejenisnya dari skema body setelah semua klien memakai sesi, karena identitas dari body bisa dipalsukan.
4. Untuk penolakan 403 dari RBAC lama, panggil `recordDenied` agar tercatat di `audit_logs`.

## FigCraft di Studio

Studio menyematkan editor FigCraft web v0.20 dalam iframe pada mode host. Editor memberikan setiap simpan ke halaman Studio, dan Studio menyimpannya sebagai versi baru lewat API file di atas.

### Menyiapkan bundle

```bash
npm run studio:figcraft          # unduh versi ter-pin, cek SHA-256, pasang ke studio-dist/figcraft/
npm run studio:figcraft -- --check
node scripts/studio-figcraft.mjs --from <folder-build>   # pakai build lokal (trunk build --release)
```

- Versi ter-pin ada di `hosting/studio-figcraft.tsv`: FigCraft **0.20.0**, `figcraft-web-0.20.0.zip` dari release resmi GitHub `storytold/figcraft` (SHA-256 zip `cc35a815...77d8`, sama dengan `SHA256SUMS.txt` release itu), plus SHA-256 file `.js` dan `.wasm`. Script berhenti bila unduhan gagal atau ada SHA-256 yang tidak cocok; tidak ada mirror. Untuk naik versi: ganti baris di `hosting/studio-figcraft.tsv` dengan nilai dari release baru.
- `--from` menyalin build lokal apa adanya (dicatat sebagai `local`, tidak dicek ke pin). Build dari source: `trunk build --release` di `apps/figcraft-web` repo FigCraft.
- `studio-dist/` masuk `.gitignore`. File wasm sekitar 26 MB (26.116.028 byte) tidak pernah masuk git dan tidak ikut `vite build` maupun deploy GitHub Pages.
- Vite (`npm run dev` dan `vite preview`) menyajikan folder itu di `/figcraft-studio/` lewat plugin `scripts/lib/studio-figcraft-serve.mjs`: `.wasm` sebagai `application/wasm`, file ber-hash `immutable`, `index.html` `no-cache`. Bila bundle belum dipasang, path itu menjawab 404 dengan petunjuk `npm run studio:figcraft`.
- Proxy `/api` Vite memakai `changeOrigin: false` agar API melihat `Host` milik Vite, sehingga cek CSRF (Origin harus sama dengan Host) lolos. `STUDIO_API_URL` mengganti alamat API (bawaan `http://localhost:3001`).

### Jembatan `src/studio/figcraftHost.js`

```js
import { createFigcraftHost } from './studio/figcraftHost.js'
const host = createFigcraftHost({ container, author: user.name })
host.on('saved', ({ version }) => ...)
await host.open(fileId)
```

- Membuat iframe `/figcraft-studio/index.html?host=parent&save=managed` (opsional `&author=`, `&webgl`). Mode host FigCraft hanya jalan bila halaman induk satu origin, jadi editor wajib disajikan dari origin Studio.
- `open(fileId)` menunggu `figcraft:ready`, membaca `GET files/{id}` (nama, izin) dan `GET files/{id}/content?purpose=open` (dicatat `file.opened`), lalu mengirim `figcraft:open` dengan nama `<nama file>.figcraft`. Versi dasar diambil dari header `X-Version-No`.
- `figcraft:save` dengan `id`: `PUT files/{id}/content` dengan `If-Match: <versi dasar>` dan `X-Requested-With`. Bila 2xx, jembatan mengirim `figcraft:saved` sehingga editor menandai dokumen tersimpan, dan versi dasar naik. Bila 409, 4xx, 5xx atau jaringan gagal, simpan tidak dikonfirmasi dan dokumen tetap belum tersimpan.
- Simpan diproses satu per satu, berurutan.
- Event untuk UI: `ready`, `opened`, `dirty`, `saving`, `saved` (`version`, `unchanged`, `confirmed`), `failed` (`reason`, `message`), `conflict` (`latest` = `currentVersion` dari API), `export` (salinan atau ekspor seperti PNG, SVG, PDF yang biasanya diunduh). Nilai `reason`: `unauthorized`, `forbidden`, `not_found`, `read_only`, `too_large`, `invalid_file`, `unknown_document`, `not_confirmed`, `network`, `server`, `app_failed`, `app_timeout`, `open_failed`.
- Viewer (`permissions.canEdit` false): simpan tidak dikirim ke API, UI mendapat `failed` dengan `read_only`. Protokol v0.20 tidak punya cara membuka file read-only, jadi viewer tetap bisa mengubah kanvas secara lokal; perubahan itu tidak pernah tersimpan.
- Setelah konflik: `host.reloadLatest(fileId)` membuka versi terbaru di tab baru, lalu user mengulang perubahannya.
- Simpan Sebagai (`saveAs: true`) tidak didukung: ditolak, event `failed` membawa `saveAs: true` dan pesan "Simpan Sebagai tidak tersedia di Studio. Gunakan Duplikat untuk membuat salinan file ini." Halaman file menampilkannya dengan tombol Duplikat.
- `host.retrySave()` mengirim ulang simpan terakhir yang gagal karena jaringan atau server (`canRetry` bernilai true, `failed` membawa `retryable: true`). Dipakai tombol "coba lagi" di status simpan.
- `host.open(fileId, { version: N })` membuka versi lama di tab baru bernama `<nama> (versi N).figcraft` sebagai hanya-baca: simpan dari tab itu tidak dikirim ke API.

### Protokol ringkas (FigCraft 0.20, kontrak `craft-web-host` versi 1)

| Pesan | Arah | Isi |
| --- | --- | --- |
| `figcraft:ready` | editor ke Studio | `version` ("1"), `appVersion` ("0.20.0"). Kirim `open` setelah ini. |
| `figcraft:open` | Studio ke editor | `name`, `bytes` (ArrayBuffer, ditransfer). Selalu membuka tab baru. Batas 512 MB. |
| `figcraft:dirty` | editor ke Studio | `dirty`: gabungan semua tab. |
| `figcraft:save` | editor ke Studio | `name`, `bytes`, `saveAs`, `id` (`save-1`, `save-2`, ...) untuk simpan dokumen. Ekspor tanpa `id`. |
| `figcraft:saved` | Studio ke editor | `id` simpan yang sudah disimpan. |
| `figcraft:failed` | editor ke Studio | `error`, dan `id` bila simpan tidak dikonfirmasi dalam 30 detik. |

### Keterbatasan

- **Timeout 30 detik.** Tidak ada pesan untuk menolak simpan. Simpan yang tidak dikonfirmasi (konflik, viewer, error) baru dianggap gagal oleh editor setelah 30 detik: editor menampilkan pesannya sendiri dan mengirim `figcraft:failed`. UI Studio sudah tahu lebih dulu lewat event `failed` atau `conflict`. Bila API baru menjawab sukses setelah 30 detik, versi tetap tersimpan di DB tetapi editor masih menganggap belum tersimpan (`saved` dengan `confirmed: false`).
- **Tab.** Setiap `open` menambah tab dan Studio tidak bisa menutup tab. `dirty` berlaku untuk semua tab sekaligus.
- **Ukuran.** wasm sekitar 26 MB (sekitar 7 MB dengan gzip). Server produksi perlu kompresi dan cache seperti di `site/HOSTING.md`.
- **Format zip.** FigCraft web menyimpan `document.json` dengan ukuran zip64. Pemeriksa upload (`checkFigcraft` di `server/domain/designFiles/figcraftZip.ts`) membaca ukuran asli dari extra field zip64; tanpa itu setiap simpan dari editor ditolak 422.

### Tes

- Unit, iframe dan API palsu: `npm run test:studio` (`tests/studio/figcraftHost.test.mjs`).
- End-to-end, Chromium dengan Next API, Vite dev dan PostgreSQL: `TEST_DATABASE_URL=<db sementara> npm run test:e2e:studio` (`tests/e2e/studio/figcraft-host.e2e.mjs`). Alurnya: buat admin, editor dan viewer, buat file dan bagikan, buka, edit, simpan (versi 2, audit `file.opened` dan `file.saved`), konflik dua tab (409, `file.save_conflict`), muat ulang lalu simpan (versi 3), viewer tidak bisa menyimpan, import `.fig` lewat API lalu buka dan simpan. Langkah import butuh `.figcraft/bin/figcraft-cli`: contoh `.fig` dibuat saat tes oleh engine dari `design/figcraft/dashboard-mobil/dashboard-mobil.figcraft` (`tests/fixtures/sample-fig.mjs`), atau diambil dari `STUDIO_TEST_FIG` bila diisi. Tanpa engine langkah itu dilewati dengan alasan yang dicetak. Port 3101 (API) dan 5199 (Vite), bisa diganti `E2E_API_PORT` dan `E2E_VITE_PORT`.
- Halaman uji manual: `npm run dev` dan `npm run api:dev`, lalu buka `/src/studio/dev/host-test.html` (tambah `?webgl` di browser tanpa GPU). Halaman ini bukan UI final.
- UI Studio end-to-end: `TEST_DATABASE_URL=<db sementara> npm run test:e2e:studio-ui` (`tests/e2e/studio/studio-ui.e2e.mjs`). Alurnya: login salah, email tidak dikenal dan batas percobaan; admin menambah tiga user dan menonaktifkan satu; ganti password wajib; dua user di dua browser; buat file, edit dan simpan; import .figcraft (tarik dan lepas) dan .fig dengan laporannya; bagikan sebagai viewer lalu editor; konflik; pulihkan versi; Simpan Sebagai; duplikat; ganti nama; Sampah dan pulihkan; cabut sesi; keluar; Log aktivitas A, B dan admin dengan pelaku yang benar, filter, detail dan CSV. Port 3111 dan 5211. Dengan `STUDIO_SHOTS=<folder>` juga mengambil screenshot (deviceScaleFactor 2) login, home, file, bagikan, riwayat versi, kelola user, log (1440 px) serta home dan log (390 px), dan memeriksa kontras teks, overflow 390 px, ukuran target sentuh dan error konsol (`tests/e2e/studio/studio-shots.mjs`).
- Unit UI: `tests/studio/auditLabels.test.mjs` (setiap aksi di `AUDIT_ACTIONS` punya label Indonesia dan ada di satu grup filter) dan `tests/studio/format.test.mjs`.

## UI Studio

Halaman Studio adalah entry Vite terpisah: `studio/index.html` dan `src/studio/app/`. Rute memakai hash: `#/` (Home: File saya, `#/?tab=shared`, `#/?tab=trash`), `#/file/<id>`, `#/users` (hanya admin; user biasa dikembalikan ke Home), `#/log`, `#/password`, `#/sessions`.

- Label aksi log ada di satu file, `src/studio/app/auditLabels.js`.
- `npm run build` tidak menyertakan Studio, jadi `dist/` dan GitHub Pages tidak berubah. `npm run build:studio` membangunnya ke `studio-dist/app/` (diabaikan git).
- Tombol "Buka di Figpulu" di halaman file sengaja nonaktif: Figpulu belum membaca file dari database. Menekannya menampilkan penjelasan.
- Entry Studio tidak memakai React StrictMode, supaya editor FigCraft (wasm 26 MB) tidak dimuat dua kali saat pengembangan.

## Cara menjalankan Studio lokal

1. **PostgreSQL.** Pasang PostgreSQL 15 atau lebih baru, lalu buat user dan database untuk pengembangan, misalnya:

   ```bash
   sudo -u postgres createuser --pwprompt studio_dev
   sudo -u postgres createdb -O studio_dev studio_dev
   ```

2. **Environment.** Salin `.env.example` ke `.env` dan isi `DATABASE_URL` (contoh `postgres://studio_dev:<password>@localhost:5432/studio_dev`), `ADMIN_EMAIL`, `ADMIN_PASSWORD` (minimal 12 karakter) dan opsional `ADMIN_NAME`. `.env` tidak boleh masuk git. Script npm tidak membaca `.env` sendiri, jadi muat dulu ke shell di setiap terminal:

   ```bash
   set -a; . ./.env; set +a
   ```

   Karena `.env` dibaca sebagai skrip shell, apit nilai yang berisi spasi atau karakter seperti `$`, `` ` `` atau `\` dengan tanda kutip tunggal, misalnya `ADMIN_PASSWORD='rahasia $aya panjang'`.

3. **Pasang dependensi dan migrasi.**

   ```bash
   npm install
   npm run db:migrate
   ```

4. **Admin pertama.** `npm run db:seed:admin`. Admin ini login dengan `ADMIN_EMAIL` dan `ADMIN_PASSWORD`; user lain dibuat dari menu Kelola user dan wajib mengganti password sementara saat login pertama.

5. **Bundle FigCraft.** `npm run studio:figcraft` (sekali saja, butuh internet ke GitHub). Hasilnya di `studio-dist/figcraft/`, tidak masuk git.

6. **Jalankan API dan Vite** di dua terminal (keduanya setelah langkah 2):

   ```bash
   npm run api:dev   # Next API di http://localhost:3001
   npm run dev       # Vite di http://localhost:5173, /api diteruskan ke API
   ```

7. **Buka** http://localhost:5173/studio/ lalu login sebagai admin. Di browser tanpa GPU (misalnya Chromium headless) tambahkan `?webgl` pada alamat halaman agar FigCraft memakai renderer WebGL.

8. **Opsional:** import `.fig` butuh `.figcraft/bin/figcraft-cli`, dipasang dengan `scripts/fetch-figcraft-cli.sh` (lihat bagian Konversi .fig). Tanpa itu import `.fig` gagal dengan pesan jelas; import `.figcraft` tetap jalan.
