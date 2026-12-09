# Paket serah terima Jala Mutu (R28 + backend) — 2026-12-06

## 1. Versi

- Cabang: `integrasi-backend`. SHA ada di nama file ZIP dan di `git log -1`.
- Frontend: UI R28 Peserta B (`origin/dirah-fe` `ba99937`) apa adanya, disambungkan ke backend.
- Backend: Express 5 di `/api`. Backend hanya memanggil Supabase dengan token pengguna dan hanya lewat RPC; service-role key tidak dipakai.
- Database: Supabase `Jala-Mutu` (`vnvknmwcidberkjwtqjx`), berisi data uji. 74 migration terpasang; salinannya ada di `backend/db-reference/*-applied.sql`.
- ZIP serah terima dibuat dari file yang dilacak git. Tidak berisi `.env`, `node_modules`, `.claude/`, `.agents/`, catatan perencanaan atau skrip sementara.

## 2. Cara menjalankan

Langkah lengkap ada di `README.md` bagian "Menjalankan lokal". Ringkasnya:

1. Salin `backend/.env copy.example` ke `backend/.env`. Isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY`. Gate R28 sudah bernilai `true` di file contoh.
2. Jalankan `cd backend && npm install && npm run dev`. Backend berjalan di `:5000`; cek dengan `/api/healthz`.
3. Salin `frontend/.env.example` ke `frontend/.env`. Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. Jalankan `cd frontend && npm install && npm run dev`. Buka `:5173`; `/api` diproxy ke backend.
5. Masuk dengan akun uji 4 role (Penyedia, PIC Balai, Direktorat, Admin). Akun diberikan terpisah; kredensial tidak ada di repo.

Skrip uji browser (`frontend/scripts/uji/*.ts`) membaca `JM_PROVIDER_EMAIL/PASSWORD`, `JM_PIC_…`, `JM_DIREKTORAT_…` dan `JM_ADMIN_…` dari env.

## 3. Hasil uji

| Dokumen | Isi |
|---|---|
| `docs/bukti/uji-akhir.md` | Hasil perintah uji. Ringkas: backend 361+43, domain 734, server 111, typecheck dan build lulus. |
| `docs/bukti/03-MASTER-CHECKLIST-INTEGRASI-terisi.xlsx` | 342 butir terisi. Ringkasannya di bawah. |
| `docs/bukti/status-25-temuan.md` | Status 25 temuan matriks penyelarasan. |

Ringkasan 342 butir checklist:

| Status | Jumlah |
|---|---|
| Sesuai teruji | 141 |
| Sesuai belum teruji | 183 |
| Sebagian | 15 |
| Belum tersedia | 3 |
| Tidak sesuai | 0 |

Rincian per sheet:

| Sheet | Hasil |
|---|---|
| Navigasi | 80 teruji |
| Checklist sumber | 55 sesuai sumber (hash + jumlah butir); belum diuji di browser per field |
| Form dinamis | 10 teruji, 108 dicek terhadap mesin form |
| Tujuh BA | 7 Sebagian, karena TTE belum ada |
| Uji fungsional | 82 butir dinilai per butir |

Kriteria status checklist:

| Status | Kriteria |
|---|---|
| Sesuai teruji | Dijalankan di browser atau API pada backend dan Supabase nyata. |
| Sesuai belum teruji | Ada di kode, sesuai sumber, dan lulus uji unit atau kontrak, tetapi tidak dijalankan sebagai alur nyata. |
| Sebagian | Ada bagian yang belum, atau ada keterbatasan eksternal. Catatannya ditulis per butir. |
| Belum tersedia | Belum tersambung ke server. |

Hitungan "Sesuai teruji" dan "Sesuai belum teruji" dibuat dari skrip di `frontend/scripts/uji/`. Penilaian 82 butir uji fungsional ditulis tangan di `docs/bukti/uji-fungsional.json`. Pengisian Excel bisa diulang dengan perintah berikut:

```
cd frontend
node --import tsx scripts/uji/isi-checklist.ts "<03-MASTER-CHECKLIST-INTEGRASI.xlsx>"
```

## 4. Screenshot 4 role

`docs/bukti/navigasi/`, satu file per menu × submenu, dengan data server:

| Role | File |
|---|---|
| Penyedia | 001–015 |
| PIC Balai | 016–037 |
| Direktorat | 038–060 |
| Admin | 061–080 |

Tahap 2 untuk 8 jenis survei ada di `docs/bukti/form-dinamis/tahap2-*.png`.

## 5. Matriks FE–BE

| Layar R28 | Adapter frontend | Endpoint backend | RPC / tabel |
|---|---|---|---|
| Login, role | `auth/AuthGate`, `auth/identity` | `GET /me` | `authenticated_identity_self` |
| Paket, Dashboard, stage | `pages/serverPackages`, `workflow/stageProgress` | `GET /paket…`, `tahap-paket` | `baca_tahap_paket_saya`, `tahap_paket_baca_r28` |
| Tahap 0 | `pages/serverPreparation`, `ServerStage0Documents` | `/paket/:id/checklist-persiapan`, `pengajuan-persiapan` | `checklist_pengisian`, `ajukan_persiapan`, `review_persiapan` |
| Tahap 1 | `pages/serverCalibration`, `serverStage1Review` | `/paket/:id/kalibrasi-r28`, `/tahap1-r28` | `simpan_penugasan_kalibrasi_r28`, `stage1_r28_survei`, `stage1_r28_review` |
| Tahap 2 | `pages/serverStage2Production` | `/paket/:id/tahap2-r28` | `simpan_produksi_r28`, `stage2_r28_pengajuan` |
| Tahap 3A | `pages/serverStage3Daily` | `/paket/:id/tahap3a-r28` | `sesi_survei` + `stage3_r28_harian` |
| Tahap 3B | `pages/serverStage3Periodic` | `/paket/:id/tahap3b-r28` | `simpan_verval_r28`, `siklus_verval` |
| Tahap 4 | `pages/serverStage4Submission` | `/paket/:id/tahap4-r28`, `stage4-lrs` | `simpan_penyerahan_r28`, `stage4_r28_penyerahan` |
| Tahap 5 | `pages/serverStage5Audit` | `/paket/:id/tahap5-r28/:tingkat` | `simpan_audit_r28`, `stage5_r28_audit` |
| Tahap 6 | `pages/serverStage6Acceptance`, `stage6HandoverStore` | `/paket/:id/tahap6-r28` | `stage6_r28_penerimaan`, `termin` |
| Tindakan Perbaikan | `pages/serverCorrections` | `/paket/:id/koreksi-r28` | `koreksi_r28` + trigger reset tahap |
| Berita Acara | `workflow/ba/serverBa` | `/paket/:id/ba` | `simpan_ba_r28`, `ba_dokumen_r28` |
| Lampiran | `workflow/repository/serverAttachments` | `/paket/:id/lampiran…` | bucket privat `lampiran-r28` |
| Catatan Direktorat/Pengawasan | `pages/serverContextNotes`, `useServerNotes` | `/paket/:id/catatan`, `/catatan-saya` | catatan konteks |
| Notifikasi | `workflow/notifications/serverNotifications` | `/notifikasi/dibaca`, `/notifikasi/pengaturan` | status baca per pengguna |
| Admin | `pages/serverAdmin`, `serverMaster` | `/admin/users`, `/admin/roles`, `/admin/audit-trail`, `/admin/data-master`, `/admin/keamanan-akun` | RPC `admin_*` (baca; peran di balik gate) |

Rincian endpoint dan gate:

- `README.md`, tabel "Feature gate backend". Setiap gate fail-closed (`=== 'true'`).
- `backend/.env copy.example`.
- `backend/API-INTEGRASI-FRONTEND.md`.
- `backend/openapi.yaml`.

## 6. Perubahan terhadap R28 (`ba99937` → sekarang, `frontend/src`)

Tampilan, menu, form, alur dan hak role R28 tidak diubah. Perubahannya:

- **Baru (30 file).**
  - `auth/*`: login Supabase, identitas server, stabilitas sesi.
  - Adapter `pages/server*.ts`.
  - Penyimpanan server untuk BA, lampiran, notifikasi dan catatan.
  - `workflow/stageProgress.ts` dan `workflow/stages/commitState.ts`.
- **Diubah (65 file).**
  - `App.tsx`: mode server, `readsEveryPackage`.
  - Workspace tahap: simpan ke server dan tolak tulis saat gagal.
  - Repository dokumen, lampiran dan notifikasi: sumber server.
  - Izin mutasi: Admin baca saja.
- **Dihapus (3 file).** Dua file `*.backup-20261015` dan `Stage6DirectorateNotes.tsx`, yang diganti catatan server.
- **Aturan saat login.** Data demo lokal tidak pernah tampil. Layar yang belum tersambung menolak tulis dengan pesan "belum tersambung ke server".

Daftar file lengkap: `git diff --name-status ba99937 HEAD -- frontend/src`.

## 7. Skenario demo (paket 13 "UJI ALUR R28" dan paket 14 "UJI OTOMATIS", 8 jenis survei)

1. **Tahap 0.** Penyedia mencentang checklist, mengunggah PDF Laporan Pendahuluan, lalu mengajukan. PIC mengembalikan untuk revisi. Penyedia mengajukan ulang, lalu PIC menyetujui.
2. **Tahap 1.** Penyedia memilih alat dan personel dari referensi dan mengunggah sertifikat. PIC me-review per subjek. Temuan formal membuka Tindakan Perbaikan.
3. **Tahap 2 (paket 14).** Penyedia mengisi hasil uji produksi per jenis survei; field berubah mengikuti metode. Penyedia mengajukan, lalu PIC menyetujui dengan nomor BA.
4. **Tahap 3A dan 3B.** Penyedia mencatat kegiatan harian dengan form dinamis, lalu menahan data untuk periode 3B. Penyedia menyerahkan periode. PIC me-review dan mencatat BA Verval. Jika rekaman diubah setelah BA, periode ditandai perlu review ulang.
5. **Tahap 4–6.** Penyedia mengisi kesiapan data dan gerbang RNI/LRS, lalu Audit 1. PIC melakukan Audit 2 dan klarifikasi. Penyedia mencatat VALID manual. Direktorat melakukan Audit 3. PIC mencatat Termin dan penerimaan.
6. **Tindakan Perbaikan.** Usulan diajukan, direview, dilaksanakan, diuji ulang, lalu ditutup. Penutupan membuka ulang tahap asal dan tahap sesudahnya. Kasus tidak lulus otomatis.
7. **Dokumen Mutu.** Pilih satu dari 7 format BA, isi, unduh DOCX bertanda DRAFT, lalu simpan versi.
8. **Pelaporan dan Notifikasi.** Rekap lintas paket cocok dengan DB. Deep link notifikasi membuka paket dan tahap yang tepat.
9. **Admin.** Lihat pengguna, hak akses, jejak aktivitas, keamanan & backup, dan Data Master. Semua tulis workflow ditolak.

## 8. Keterbatasan (jujur)

- **VALID, SMD dan LRS.** Tidak ada API eksternal. VALID dicatat manual oleh Penyedia dengan bukti dan diberi label manual. Syarat Audit 3 dan T3 memakai catatan ini.
- **TTE.** Belum ada tanda tangan elektronik. DOCX BA bertanda "DRAFT LOKAL — BELUM DITANDATANGANI / DISAHKAN".
- **Kewenangan BA di server.** `simpan_ba_r28` hanya memeriksa keanggotaan paket dan menolak Admin; peran per jenis BA dicek di frontend. Setiap simpan tercatat di `audit_trail`.
- **Data Master.** Tambah, edit dan nonaktif referensi belum tersambung. Usulan akun baru juga belum tersambung.
- **Hapus.** Hapus penugasan dan hapus kegiatan harian belum tersambung.
- **Status paket.** `paket_kontrak.status` tetap DRAFT; kolom ini tidak dipakai UI R28.
- **Reset izin jembatan.** Reset izin pemeriksaan jembatan setelah koreksi belum dilakukan di server (`bridgeInspectionPermit`, ditandai `shortcut:` di kode).
- **Cakupan form dinamis.** Form harian (18 varian) dan koreksi (90 varian) baru dicek terhadap mesin form, belum disimpan per varian di server.
- **Error `simpan_penyerahan_r28`.** Ada error 500 yang terlihat saat uji pengguna 2026-12-06 03:31 UTC dan belum diselidiki.
- **Typecheck backend.** `npm run typecheck` menemukan error tipe `req.params` lama di `stage1-r28.ts` dan `stage2-r28.ts`. Build dan semua tes tetap lulus.
- **Belum diuji.** Uji beban, uji penetrasi, tampilan mobile dan isi file ekspor baris per baris.
- **Pemeriksaan migration.** Migration perlu diperiksa pihak berwenang sebelum dipasang di database production. Database production belum ada.

## 9. Bukti backend untuk task list Peserta A

Ini pembaruan atas evaluasi 3 Desember (`JALA-MATRIKS-REALISASI-TASK-LIST-BACKEND.xlsx`, commit `a17f157`). Status awal di file itu tetap. Tabel berikut hanya mencatat bukti baru.

| Tugas | Bukti baru sejak a17f157 |
|---|---|
| 7–10 Pengajuan & status | RPC R28 per tahap (Tahap 1–6) dan tahap dari fakta tiap tahap (`tahap_paket_baca_r28`, migration 20261206020000). |
| 11–16 Ambang 8 jenis survei | Nilai uji produksi 8 jenis survei disimpan di server (`simpan_produksi_r28`, 10 varian teruji di paket 14). Evaluasi ambang tetap di mesin R28 frontend (`evaluateProductionTest`); ambang server masih DRAFT. |
| 17–18 Verval | Verval R28 per periode (`simpan_verval_r28`), tahan data 14 hari, dan review ulang otomatis saat rekaman berubah (trigger `harian_r28_tandai_review`). |
| 19 Penyerahan data | Dokumen mutu Tahap 4 R28 (`simpan_penyerahan_r28`). `kewajiban_dokumen` masih kosong. |
| 20–23 Audit | Audit R28 tingkat 1–3 dengan sampel per survei. Penolakan membuka kasus koreksi (migration 20261205220000). |
| 24–26 Tindakan Perbaikan | `koreksi_r28` (migration 20261205200000–20261206040000). Penutupan membuka ulang Tahap 0, 2, 3B–6. |
| 29 Uji regresi | Backend 361+43 tes. Paket 14 dengan 8 jenis survei. Skrip `formdinamis.ts`, `ba.ts`, `navigasi.ts`. |
| 41 Keamanan | Admin ditolak di semua route tulis workflow (BE test). Lookup identitas paralel digabung, sehingga tidak ada lonjakan auth (`pendingIdentity`). Uji beban dan penetrasi belum ada. |
| 44 Dokumentasi | Dokumen ini, `docs/bukti/*` dan README tabel gate. |
