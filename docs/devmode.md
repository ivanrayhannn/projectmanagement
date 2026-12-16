# FigCraft Dev Mode

Viewer terpisah untuk handoff desain ke developer. Membuka file `.figcraft`, menampilkan kanvas dengan mode desain minimal, dan menyediakan Dev Mode (inspeksi, kode, ekspor, Ready for dev, Compare, anotasi). Editor FigCraft asli berupa wasm, jadi viewer ini dibangun sendiri di atas React + TypeScript.

Kode: `devmode.html` dan `src/devmode/`. Tidak ada dependency baru (zip memakai `fflate` yang sudah ada).

## Menjalankan

```bash
npm install
npm run dev            # lalu buka http://localhost:5173/devmode.html
```

Build produksi menghasilkan dua halaman, `dist/index.html` (DX Hub) dan `dist/devmode.html`:

```bash
npm run build
npm run preview        # lalu buka /devmode.html
```

Contoh `design/figcraft/dashboard-mobil/dashboard-mobil.figcraft` ikut di-bundle sebagai aset dan dimuat otomatis.

Test unit: `npx vitest run src/devmode`.

## Membuka file

- Tombol **Buka file .figcraft** di toolbar menerima `.figcraft` (zip berisi `document.json`) atau `document.json` langsung.
- `devmode.html?file=<url>` memuat dokumen dari URL lain (harus bisa di-fetch dari browser, same-origin atau CORS).

## Shortcut

| Shortcut | Aksi |
| --- | --- |
| `Shift+D` | Toggle Dev Mode (juga tombol di kanan atas toolbar) |
| `Shift+N` | Tambah anotasi pada elemen terpilih (kedua mode) |
| `Shift+1` | Zoom to fit |
| `Ctrl/Cmd+0` | Zoom 100% |
| `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` / `Ctrl+Y` | Undo / redo (mode desain) |
| `Delete` / `Backspace` | Hapus elemen terpilih (mode desain) |
| `Enter` atau double-click teks | Edit teks (mode desain) |
| `Esc` | Tutup popover anotasi, atau batalkan pilihan |
| `Space` + drag, middle-drag | Geser kanvas |
| `Ctrl/Cmd` + scroll | Zoom |

Shortcut tidak aktif saat mengetik di input, textarea, atau saat mengedit teks.

## Fitur per tahap

1. **Toggle Dev Mode**: status `devMode` di store (persisten). Saat aktif kanvas read-only (drag, resize, edit teks, hapus, undo ditolak di level store) dan warna aksen berganti dari biru ke hijau.
2. **Inspeksi kanvas**: hover menampilkan outline dan label ukuran (`320 × 48`). Pilih satu elemen lalu hover elemen lain untuk garis jarak px (atas/bawah/kiri/kanan, atau ke tepi parent bila bersarang). Anak frame auto layout menampilkan arsiran padding dan gap.
3. **Panel Inspect** (menggantikan panel Properti): nama layer + tipe, layout (W/H/X/Y, sizing, padding, gap, direction, alignment), tampilan (fill, stroke, radius, opacity, shadow) dengan format warna HEX/RGB/HSL, tipografi, token (nama + nilai asli), instance (komponen, variant, props). Klik nilai mana pun untuk menyalin.
4. **Kode** (tab Code): CSS, Tailwind, React (JSX + Tailwind), SwiftUI, Jetpack Compose. Satu modul per bahasa di `src/devmode/codegen/*.ts` (input node, output string). Auto layout dipetakan ke flexbox/stack, token dipakai sebagai variabel/konstanta, rekursif untuk children, dengan syntax highlighting dan tombol Copy.
5. **Ekspor** (tab Export): PNG 1x/2x/3x atau SVG, beberapa baris pengaturan per elemen. Lebih dari satu file atau beberapa elemen terpilih diunduh sebagai ZIP.
6. **Ready for dev**: di mode desain pilih frame tingkat atas lalu **Tandai Ready for dev** (catatan opsional). Snapshot frame disimpan saat ditandai. Di Dev Mode panel kiri hanya menampilkan frame Ready (dengan badge); centang "Tampilkan semua layer" untuk pohon lengkap.
7. **Compare**: frame Ready yang berubah setelah ditandai mendapat badge "Ada perubahan". Tombol **Compare** membuka daftar properti berubah (sebelum → sesudah) per elemen dan menyorot elemen di kanvas; klik elemen untuk memilih dan zoom ke sana. Tandai ulang untuk memperbarui snapshot.
8. **Anotasi**: catatan dengan kategori pada elemen, pin bernomor di kanvas, daftar di panel kiri dengan filter. Klik item untuk lompat ke elemen (pindah halaman bila perlu). Terlihat di mode desain dan Dev Mode; bisa diedit, ditandai selesai, dan dihapus.

## Penyimpanan data

Semua data Dev Mode disimpan di `localStorage` browser dengan prefix `figcraft-devmode:`. File `.figcraft` / `document.json` tidak pernah diubah.

| Kunci | Isi |
| --- | --- |
| `figcraft-devmode:edits:<docKey>` | Edit mode desain (patch per node + daftar node terhapus) |
| `figcraft-devmode:handoff:<docKey>` | Frame Ready for dev beserta snapshot |
| `figcraft-devmode:annotations:<docKey>` | Anotasi |
| `figcraft-devmode:devMode`, `colorFormat`, `inspectTab`, `codeGenerator`, `showAnnotations`, `handoffShowAll` | Preferensi UI |

`docKey` = nama file + hash isi `document.json`. Bila localStorage penuh atau diblokir, muncul peringatan dan data hanya tersimpan selama tab terbuka.

## Keterbatasan yang diketahui

- Data terikat ke hash isi dokumen: bila file `.figcraft` diubah di editor FigCraft, edit, status Ready, snapshot, dan anotasi lama tidak lagi muncul untuk file baru itu (masih ada di localStorage).
- Data hanya lokal per browser; tidak ada sinkronisasi antar pengguna atau kembali ke editor FigCraft.
- Mode desain sengaja minimal: pilih, drag, resize, edit teks, hapus, undo/redo. Tidak ada membuat elemen baru, edit properti lewat panel, atau re-layout auto layout setelah anak dipindah/diubah ukurannya.
- Renderer kanvas mencakup subset fitur FigCraft (frame, shape, teks, vektor, instance, fill solid/gradient, stroke, shadow). Efek atau fitur lain bisa tampil berbeda dari editor asli.
- Kode yang dihasilkan adalah titik awal, bukan kode produksi. Vektor di SwiftUI/Compose ditulis sebagai referensi aset (ekspor manual lewat tab Export); di React/web dirender sebagai SVG inline.
- Ekspor PNG/SVG hanya menyematkan font Inter; font lain jatuh ke font sistem.
- Contoh dashboard-mobil hanya memiliki token teks (variabel `characters`); pemetaan token warna/angka diuji lewat unit test.
