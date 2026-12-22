# Status Penyelesaian Jala Mutu

Diperbarui 2026-12-16 (bagian 22); peta tahap 2026-11-30 dari kode branch `integrasi-backend` (setelah commit `905ebbc`) dan dari pemeriksaan baca-saja ke database Supabase Jala-Mutu (`vnvknmwcidberkjwtqjx`). Bagian 7–12 di bawah adalah riwayat per fase.

## 1. Peta per tahap

"Server" artinya UI memanggil `/api` dan data tersimpan di Supabase.

| Tahap | Frontend (mode login) | Backend + RPC | Gate |
|---|---|---|---|
| Login & identitas | `AuthGate.tsx`, `/api/me` | `authenticated_identity_self` | — |
| Paket | Daftar, detail, buat, edit draft, scope survei, amandemen scope, ruas paket | `buat_paket_draft_dengan_scope`, `ubah_paket_draft`, `*_scope_survei_kontrak`, `*_pindaan_scope_survei`, `*_ruas_paket` | ruas: `PACKAGE_ROAD_ASSIGNMENT_*`; amandemen: `PACKAGE_SCOPE_AMENDMENT_RPCS` |
| **0** Persiapan | Checklist, unggah/tautkan PDF, ajukan, review PIC | `*_checklist_persiapan`, `tautkan_bukti_persiapan`, `ajukan_persiapan`, `review_persiapan` | — |
| **1** Kalibrasi & personel | `ServerStage1DirahWorkspace` | tim, alat, personel, kualifikasi, sertifikat, `*_checklist_kalibrasi_iri`, `*_konfirmasi_kalibrasi_tahap1` | `STAGE1_IRI_*`, `STAGE1_PIC_CONFIRMATION_*` |
| **2** Validasi produksi | `ServerStage2Workspace` | `simpan_uji_coba*`, `ajukan_uji_coba`, `review_uji_coba`, `*_evaluasi_uji_coba` | — |
| **3A** Survei harian | `ServerStage3DailyWorkspace`: sesi survei, data segmen | `*_sesi_survei`, `*_data_segmen` | — |
| 3A Pemeriksaan harian alat | Panel di Tahap 3A (`ServerDailyEquipmentCheckPanel`): Penyedia mencatat, peran lain membaca | RPC `*_pemeriksaan_harian_alat_prototype` dipasang 2026-12-02 | `DAILY_EQUIPMENT_CHECK_RPCS` |
| **3B** Verval 14 hari | `ServerVervalWorkspace` | `*_siklus_verval`, `*_uji_konsistensi_verval`, `ajukan/review_verval` | `STAGE3B_PRODUCTION_RPCS` |
| **4** Gerbang RNI/LRS | `ServerStage4Workspace` | `*_validasi_lrs`, `ajukan/review_validasi_lrs`, `catat/daftar_upload_sistem` | `STAGE4_LRS_RPCS`, `STAGE4_WORKFLOW_RPCS` |
| **5** Audit tingkat 1–3 | `ServerAuditWorkspace` | `baca/simpan_audit`, `putuskan_audit` | `AUDIT_ACCEPTANCE_RPCS` |
| **6** Penerimaan & termin | `ServerAcceptanceWorkspace` | `baca/catat_penerimaan`, `baca_berita_acara_paket`, `baca_progres_tahap_akhir` | `AUDIT_ACCEPTANCE_RPCS` |
| Koreksi | `ServerCorrectionDashboard` / `ServerCorrectionWorkspace` | 10 RPC `*_koreksi` | `CORRECTION_PRODUCTION_RPCS` |
| Admin | Pengguna, hak akses, jejak aktivitas, monitoring | `admin_*`, RPC penugasan peran | `ADMIN_ROLE_*` |

### Halaman umum (mode login)

| Halaman | Sumber data |
|---|---|
| Beranda `/` | Server: paket, koreksi, `GET /paket-tahap`; Admin: `GET /admin/audit-trail` |
| Data Master, Kepatuhan, Laporan | Server (`ServerMasterPage`, `ServerCompliancePage`, `ServerReportsPage`) |
| Dokumen | Server (`ServerDocuments`) |
| Verifikasi | Admin: `ServerAdminMonitoringPage`; Direktorat: `ServerDirectorateAuditPage`; PIC: antrean `GET /review-queue` |
| Notifikasi | `ServerNotificationsPage`; dihitung langsung dari data alur oleh `baca_notifikasi_saya` (tidak disimpan di tabel) |

## 2. Konfigurasi dan database (2026-11-30)

- `backend/.env` dan `frontend/.env` memakai proyek Jala-Mutu `vnvknmwcidberkjwtqjx`. Isinya data uji: 8 paket, 4 peran (`admin`, `direktorat`, `pic_balai`, `penyedia_jasa`).
- 15 gate di `backend/.env` bernilai `true`. `DAILY_EQUIPMENT_CHECK_RPCS=true` sejak 2026-12-02.
- Dari 92 RPC yang dipanggil backend, 90 terpasang. Yang belum hanya `baca_senarai_pemeriksaan_harian_alat_prototype` dan `catat_pemeriksaan_harian_alat_prototype`; endpoint-nya ditutup gate.
- Tabel `aturan_koreksi` kosong, tetapi RPC koreksi tidak memakainya (`jenis_tindakan` diisi oleh migrasi koreksi).

## 3. Hasil pemeriksaan otomatis (2026-11-30)

| Perintah | Hasil |
|---|---|
| `backend: npm test` | 305/305 lulus |
| `backend: npm run typecheck` | Lulus |
| `frontend: npm run typecheck` | Lulus |
| `frontend: npm run test:domain` | 302/302 lulus |
| `frontend: npm run test:server-journey` | Lulus untuk Penyedia dan PIC (2026-11-29). Admin dan Direktorat belum punya journey. |

## 4. Sisa pekerjaan

- **Pemeriksaan harian alat (3A).** Dipasang 2026-12-02. Item mengikuti diagram 02 (GPS, baterai, penyimpanan, bounce test kelas I); belum disahkan KAK. Satu item per alat per hari; alat harus ditugaskan ke tim paket pada tanggal itu.
- **Pembuatan akun.** Tidak ada API, karena butuh service-role key. Akun dibuat lewat undangan di dashboard Supabase; Admin menetapkan peran di web.
- **Integrasi SMD Jalan / INVI-J / InSlope / InDrain.** API luar belum tersedia; Penyedia mencatat hasil upload secara manual.
- **Satker** belum ada di data kontrak server.
- **Lampiran BA Tahap 2** belum dikirim oleh server.
- **E2E Admin dan Direktorat** belum ada.
- **Isolasi antar-penyedia (keamanan).** Dipasang di Jala-Mutu 2026-12-02: `20261201010000_penyedia_baca_paket_sendiri` (Penyedia hanya membaca dan mengubah paket yang ia buat; bukti kualifikasi hanya milik sendiri) dan `20261201020000_penyedia_organisasi_sendiri` (personel, alat dan organisasi penyedia hanya lewat paket sendiri; organisasi orang lain tidak bisa ditautkan). Salinan di `backend/db-reference/*-applied.sql`; rollback di `backend/proposals/migrations/*.rollback.sql`. Jumlah baris per peran (Penyedia, PIC Balai 1 dan 18, Direktorat, Admin) sama sebelum dan sesudah. Belum diuji dengan dua akun Penyedia (`npm run test:penyedia-isolation`).
- **Antrean review** dipasang 2026-12-02 (`20261201000000_antrean_review`). Hasil `baca_antrean_review` sama dengan jalur lama 3 RPC per paket (PIC 20/20, Direktorat 26/26, Penyedia 26/26). Nyalakan dengan `REVIEW_QUEUE_RPC=true`.
- **Migrasi** tersimpan di `backend/db-reference/*-applied.sql`; `backend/migrations/` hanya berisi satu file lama.

## 5. Dokumen lain dan statusnya

| File | Status |
|---|---|
| `backend/openapi.yaml` | Lihat bagian 13 untuk cakupan terbaru. Kode di `backend/src/routes/` tetap sumber kebenaran. |
| `backend/API-INTEGRASI-FRONTEND.md` | Sebagian. |
| `frontend/PANDUAN-LOGIN.md` | Panduan login mode server dan mode demo. |
| `docs/laporan-v2.1/*` | Laporan historis 5 Nov 2026 (rilis V2.1). |
| `docs/agent-notes/*` | Catatan aturan domain (sampling, urutan audit, acuan survei). |
| `docs/specs/*`, `backend/proposals/*.md` | Rancangan per fitur. |

## 6. Keputusan yang masih diperlukan

- Daftar item pemeriksaan harian alat menurut KAK.
- Apakah satker disimpan di `paket_kontrak`.

## 7. Pembaruan Fase 2 (2026-11-23, branch `integrasi-ui-dirah`)

- **UI:** branch `dirah-fe` sudah digabung (commit `1001daf`). Tampilan memakai desain Dirah, dan semua sambungan server dipasang ulang.
- **Backend:**
  - `GET /api/review-queue` mengembalikan status pengajuan Tahap 0 (persiapan), Tahap 1 (konfirmasi kalibrasi) dan Tahap 2 (uji coba) untuk semua paket yang bisa dibaca pengguna. Paket yang gagal dibaca dilewati dan ditandai `partial: true`.
  - Amandemen scope dikunci dengan gate `PACKAGE_SCOPE_AMENDMENT_RPCS` (default mati) dan punya endpoint `GET /api/paket/:id/scope-amendment-capabilities`.
  - `requireAuth` menyimpan identitas per token selama 15 detik (hanya identitas yang diterima) dan menjalankan dua lookup secara paralel.
  - Timeout klien Supabase naik dari 10 ke 20 detik.
  - Kegagalan upstream dicatat ke log tanpa token.
- **Frontend:**
  - Antrean pemeriksaan PIC/Direktorat/Admin di Beranda, Verifikasi dan Paket diambil dari server.
  - Rail tahap menandai tahap yang selesai menurut server.
  - Panel amandemen scope disembunyikan saat gate mati.
  - Dashboard dan Paket Saya memakai paket server, bukan paket demo.
- **Pengujian:**
  - `npm run test:server-journey` adalah alur Playwright baca-saja untuk login Penyedia dan PIC sampai Tahap 0–4. Kredensial hanya dibaca dari env.
  - Hasil: 3/3 lulus setelah perbaikan di atas.

### Temuan database yang perlu persetujuan

- Beberapa baca kena statement timeout role `authenticated` (8 detik, kode `57014`) saat sekitar 10 request paralel per halaman.
- RPC terberat:

  | RPC | Rata-rata |
  |---|---|
  | `baca_konfirmasi_kalibrasi_tahap1` | ~480 ms |
  | `baca_pengajuan_persiapan` | ~240 ms |
  | `baca_checklist_persiapan` | ~225 ms |

  Penyebabnya policy RLS bertingkat per baris.
- Advisor mencatat 142 foreign key tanpa indeks.
- Perbaikan yang diusulkan (indeks + penyederhanaan policy) adalah migrasi baru, jadi belum dijalankan.
- Migrasi `20261118120000_package_survey_scope_amendment` sudah terpasang (RPC `ajukan_pindaan_scope_survei`, `review_pindaan_scope_survei`, `baca_pindaan_scope_survei` ada di database; gate `PACKAGE_SCOPE_AMENDMENT_RPCS`).

### Pemasangan database 2026-11-23 (disetujui pemilik proyek)

- **Migrasi `package_survey_scope_amendment` sudah terpasang.**
  - Isinya tabel `paket_survei_kontrak_pindaan` dan RPC `baca/ajukan/review_pindaan_scope_survei`.
  - Salinannya ada di `backend/db-reference/package-scope-amendment-applied.sql`.
  - Aktifkan dengan `PACKAGE_SCOPE_AMENDMENT_RPCS=true`. Journey memverifikasi panel tampil saat gate hidup.
- **Migrasi `rls_hot_path_indexes` sudah terpasang:** 12 indeks untuk kolom yang dipakai policy RLS dan RPC baca (`backend/db-reference/rls-hot-path-indexes-applied.sql`).
- **Hasil pengukuran setelah indeks:** latensi tidak membaik.
  - `authenticated_identity_self` rata-rata ~320 ms dan `baca_checklist_persiapan` rata-rata ~1,4 detik saat journey berjalan.
  - Kesimpulannya, penyebab utama adalah kapasitas compute instance Supabase di bawah beban paralel, bukan rencana query.
  - Opsi lanjutan: naikkan compute Supabase, atau kurangi request paralel per halaman (misalnya endpoint ringkasan paket gabungan dan cache antrean).
  - Backend sudah toleran: timeout 20 detik dan cache identitas. Journey 3/3 lulus.

## 8. Fase 3–4: Koreksi, Tahap 4 (pengajuan), Tahap 5–6 (2026-11-24)

### Koreksi (Fase 3)
- Migrasi `koreksi_lifecycle` dan `koreksi_stale_version_pt409`.
- Gate `CORRECTION_PRODUCTION_RPCS`.
- UI: dashboard Tindakan Perbaikan Dirah dan workspace kasus (`/actions:Koreksi berbukti`).
- Uji (menulis data, `JM_ALLOW_WRITES=1`): `test:correction-lifecycle` (API) dan `test:correction-ui` (browser).

### Tahap 4–6 (Fase 4)
Migrasi `20261124020000_tahap4_6_audit_penerimaan` (salinan applied ada di `backend/db-reference/`). Gate:
- `STAGE4_WORKFLOW_RPCS`: ajukan/review Tahap 4.
- `AUDIT_ACCEPTANCE_RPCS`: upload, audit, penerimaan.

Aturan yang disetujui pemilik proyek (2026-11-24):
1. **Sampel audit.** Auditor mengisi sampel secara manual (STA, nilai asli, nilai verifikasi). Sistem menghitung selisih %.
   - Batas sampel: PIC maksimal 5%, Direktorat minimal 1%.
2. **Audit tingkat 1 (Penyedia).** Checklist audit internal ditambah nomor BA Audit Internal, tanpa sampling.
3. **Penolakan audit tingkat 2 atau 3.** Sistem otomatis membuka kasus Koreksi dengan tahap tertahan `Audit tingkat N`.
   - Audit tingkat itu baru bisa diulang setelah kasus koreksinya ditutup.
4. **Termin T1–T4 (30/30/20/20).** Dibuat otomatis per paket.
   - PIC mencatat BA Penerimaan secara berurutan.
   - Termin 3–4 dan penerimaan akhir memerlukan Audit tingkat 3 Lulus.
5. **Upload ke SMD Jalan / INVI-J / InSlope / InDrain.** Dicatat manual oleh Penyedia, karena API SMD belum tersedia.

Syarat pengajuan Tahap 4:
- Kriteria LRS terpenuhi untuk setiap ruas paket: deviasi ≤ 30 m, topologi nol, format sesuai glossary, dan STA konsisten.
- Upload terakhir setiap jenis survei berstatus VALID.

Selama Tahap 4 sedang ditinjau atau sudah disetujui, catatan upload dikunci.

Alur peran:
1. Penyedia: LRS, upload, lalu ajukan Tahap 4.
2. PIC: setujui Tahap 4.
3. Penyedia: Audit tingkat 1.
4. PIC: Audit tingkat 2.
5. Direktorat: Audit tingkat 3.
6. PIC: termin T1–T4. Penerimaan akhir menandai paket SELESAI.

UI:
- Panel upload di Tahap 4.
- `/verification:Audit tingkat 1–3` dan `/reports:Penerimaan & termin` di workspace paket.

Uji (menulis data): `test:audit-acceptance-ui`. Butuh kredensial `JM_PROVIDER_*`, `JM_PIC_*` dan `JM_DIRECTOR_*` di env.

## 9. Tahap 3B Verval 14 hari dan rail lengkap (2026-11-25)

Migrasi yang dipasang:
- `20261125000000_status_tahap_akhir`: paket menjadi SELESAI saat penerimaan akhir dicatat, dan rail Tahap 4–6 mendapat status dari server.
- `20261125010000_rail_tahap1_3_direktorat`: Direktorat dan Admin boleh membaca konfirmasi Tahap 1, dan rail menerima jumlah sesi survei dan siklus verval.
- `20261125020000_verval_14_hari`: gate `STAGE3B_PRODUCTION_RPCS`.

Aturan Verval 14 hari (disetujui pemilik proyek 2026-11-25, mengikuti flowchart 02):
1. **Periode siklus.** Siklus 1 dimulai pada tanggal sesi survei pertama. Siklus N+1 dimulai sehari setelah siklus N berakhir. Setiap siklus berlangsung 14 hari, dan jatuh temponya hari terakhir periode.
2. **Membuka siklus berikutnya.** Siklus baru boleh dibuka segera setelah siklus sebelumnya DITERIMA, tanpa menunggu tanggal. Siklus yang melewati jatuh tempo ditandai "Terlambat".
3. **Uji konsistensi.**
   - Minimal 2 ulangan. Server menghitung rata-rata, SD, dan KV.
   - IRI dan jenis lain lulus kalau KV ≤ 5%. PCI lulus kalau SD ≤ 8.
   - PCI dan Drainase wajib memakai rater yang berbeda untuk setiap ulangan.
   - Yang dinilai adalah uji terakhir per jenis survei.
4. **Pengajuan BA.**
   - Butuh uji untuk setiap jenis survei paket.
   - Kalau ada yang tidak konsisten, siklus menjadi DITAHAN dan kasus Koreksi dibuka otomatis (tahap tertahan `Verval 14 hari`).
   - Setelah kasus ditutup, Penyedia menguji ulang lalu mengajukan kembali.
5. **Pemeriksaan PIC.**
   - DITERIMA: BA `VERVAL_2_MINGGUAN` dicatat.
   - PERLU_PERBAIKAN: catatan wajib diisi.
6. **Syarat Tahap 4.** Pengajuan Tahap 4 membutuhkan minimal satu siklus DITERIMA, dan tidak boleh ada siklus yang masih terbuka.

Rail paket:
- Tahap 1 hijau saat konfirmasi PIC disetujui dan snapshot-nya cocok.
- Tahap 3A dan 3B hijau saat Tahap 4 DISETUJUI, karena periode survei dianggap selesai. Sebelum itu, 3B menampilkan "n/m siklus diterima", atau status tertahan kalau ada siklus DITAHAN.

UI: `ServerVervalWorkspace` ditulis ulang dan membaca semua data dengan satu panggilan `GET /paket/:id/verval`.

Uji (menulis data): `test:verval-ui`. Lulus 2026-11-25 pada paket 3, siklus 1 DITERIMA.

## 10. Halaman ringkasan dan peran Direktorat memakai data server (2026-11-25)

Migrasi yang dipasang:
- `20261125040000_tahap_paket_saya`
- `20261125050000_direktorat_baca`
- `20261125060000_notifikasi_saya`

Semua migrasi ini hanya membaca data dan tidak mengubah tabel.

| Halaman | Sumber server |
|---|---|
| Beranda (tahap per paket, KPI) | `GET /paket-tahap` → `baca_tahap_paket_saya` (tahap aktif, audit, sesi, koreksi; satu panggilan) |
| Audit Tingkat 3 (Direktorat) | sama, melalui adapter `attachServerAuditFacts` ke antrean Dirah |
| Notifikasi (semua peran) | `GET /notifikasi` → `baca_notifikasi_saya` (tugas aktif dihitung langsung dari data, tanpa penyimpanan) |
| Analisis & Kepatuhan, Dashboard & Laporan | `useServerEnrichedPackages`: paket + fakta tahap/audit/sesi/penerimaan + kasus koreksi |
| Dokumen Mutu (semua peran) | `GET /paket/:id/dokumen` (PDF di Supabase Storage, tombol Buka PDF lewat `/download`) + `GET /paket/:id/berita-acara` |

Akses Direktorat dan Admin untuk membaca sesi survei, siklus verval, dan validasi LRS dibuka lewat `assert_survei_read` dan `assert_validasi_lrs_access` (mode baca). Hak tulis tidak berubah.

Diperiksa di browser untuk ketiga peran:
- Notifikasi: Penyedia 3 tugas, PIC 2 tugas, Direktorat 0 tugas.
- PDF terbuka di tab baru.
- Paket 3 tampil di "Hasil & Riwayat" Audit Tingkat 3.
- Halaman Tahap 4 Direktorat tidak lagi menampilkan error ruas.

Sisa: performa (sekitar 10 RPC per halaman paket), dan RPC lama yang masih memakai kode `40001` (checklist, kalibrasi, LRS, scope) yang bisa membuat request menggantung saat terjadi konflik.

## 11. Teknis: performa, PT409, dan data uji (2026-11-25)

- **Performa.** Halaman paket memuat 17 request API tanpa duplikat; yang paling lambat 246 ms. Saturasi compute Supabase tidak terulang. Halaman ringkasan memakai panggilan gabungan (`/paket-tahap`, `/verval`, `/notifikasi`).
- **PT409.** Migrasi `20261125070000_stale_version_pt409_semua` mengganti `errcode '40001'` menjadi `'PT409'` di 17 fungsi lama. Tidak ada lagi fungsi yang memakai 40001; 26 fungsi kini memakai PT409.
  - Uji di database nyata: simpan LRS dengan versi usang mendapat 409 dalam 0,9 detik. Sebelumnya request menggantung sekitar 20 detik lalu 503.
- **Data uji.** Kasus koreksi uji #1, #2, dan #4 ditutup lewat SQL yang disetujui pemilik proyek. Riwayat status tetap tercatat. Sekarang tidak ada kasus terbuka.

## 12. Beranda memakai data server sepenuhnya (2026-11-29)

- **Beranda Admin.** Panel "Aktivitas administratif terbaru" membaca 6 kejadian terbaru dari `GET /admin/audit-trail` (`AdminRecentActivity`). Sebelumnya panel ini kosong dengan catatan "audit trail server belum terhubung". Panel "Usulan akun" tetap draf sesi lokal karena tidak ada API pembuatan akun.
- **Tampilan "Status koreksi server".** KPI "Rekaman survei" dan "Penerimaan akhir", grafik "Aktivitas survei menurut jenis" dan "Tren pencatatan per bulan", serta panel "Langkah selanjutnya" kini dihitung dari `GET /paket-tahap` (`summarizeServerStages`). Tidak ada lagi teks "Belum tersedia dari server" di tampilan ini.
- **Rail Tahap 0.** Pembacaan checklist, dokumen, dan pengajuan persiapan di `ServerPackageWorkspace` hanya menunggu paket termuat, bukan setiap perubahan objek `contract`. Sebelumnya scope survei yang datang belakangan membatalkan dan mengulang request itu, sehingga Tahap 0 sempat tampak belum selesai. Sekarang 2 request, bukan 4.
- **Rail Tahap 6 PIC.** Diperiksa di browser dan tampil normal. Laporan "rail kosong" sebelumnya berasal dari screenshot yang diambil sebelum data selesai dimuat.
- **Bersih-bersih.** Dua file `*.backup-20261015-091606` dihapus dari repo.

## 13. Perapian teknis (2026-11-30)

- **Pemeriksaan harian alat** ditutup gate `DAILY_EQUIPMENT_CHECK_RPCS` (default mati). Sebelumnya endpoint memanggil RPC yang tidak terpasang dan menjawab 503 dengan pesan database.
- **Identitas paket** di workspace kini menampilkan nama penyedia (`GET /penyedia`) dan ruas resmi (`GET /paket/:id/ruas-jalan`), bukan hanya ID penyedia.
- **Beranda Admin (login)** tidak lagi menampilkan draf "Usulan akun" dari sesi browser. Panel menjelaskan bahwa akun diundang lewat Supabase, lalu peran ditetapkan di Administrasi & Akses.
- **`backend/openapi.yaml`** mencakup semua 124 operasi route Express (sebelumnya 41). Test `tests/openapi-coverage.test.mjs` gagal kalau ada route baru yang belum didokumentasikan atau path dokumen yang tidak dilayani. `PATCH /paket/{id}/koreksi/{koreksiId}` yang sebelumnya salah tercatat di bawah `/review` dipindahkan ke path yang benar.

## 14. Audit izin database (2026-12-01)

Pemeriksaan baca-saja ke database Jala-Mutu: 77 tabel, 170 fungsi di `public` dan `app_private`.

**Aman:**
- Semua tabel memakai RLS. Peran `authenticated` tidak punya hak INSERT/UPDATE/DELETE di tabel mana pun, jadi semua penulisan lewat RPC. `anon` tidak bisa membaca apa pun.
- Setiap RPC tulis Tahap 3–6 dan Koreksi memakai `app_private.koreksi_aktor` lalu mengecek peran yang tepat untuk aksinya (Penyedia pemilik, PIC Balai ber-scope, atau Direktorat untuk Audit tingkat 3).
- Objek anak (tim, uji coba, seksi, siklus, kasus koreksi, kalibrasi, dokumen) selalu dicocokkan dengan `paket_id`, jadi ID dari paket lain ditolak.
- PIC Balai dibatasi ke Balai/paket penugasannya di semua RPC tulis dan baca. Fungsi Admin memakai `admin_role_mutation_authorize`.

**Temuan:**
- Isolasi antar-penyedia: lihat bagian 4 (dua rancangan migrasi `20261201010000` dan `20261201020000`).
- `simpan_uji_coba_seksi` dan `simpan_uji_coba_pengukuran` melempar error tanpa kode (P0001), sehingga backend menjawab 502 "Permintaan Supabase gagal". Backend kini meneruskan pesannya (409 bila "bukan DRAFT", selain itu 400).
- `simpan_uji_coba_pengukuran` menolak `rater_personel_id` yang bukan anggota tim paket (400). Migrasi `20261202000000_uji_coba_penilai_anggota_tim`, dipasang 2026-12-02.

## 15. Uji alur lengkap semua peran (2026-12-01/02)

`frontend: npm run test:full-flow` (menulis data uji) membawa paket 12 `UJI-ALUR-20261201151030` dari Tahap 0 sampai SELESAI dengan akun Penyedia, PIC DKI-Jabar dan Direktorat: persiapan, ruas, Tahap 1 (tim, personel, kualifikasi + PDF, alat, kalibrasi + PDF, checklist IRI, konfirmasi PIC), uji coba Tahap 2, sesi 3A, Verval 3B, LRS + upload SMD, audit tingkat 1–3, termin 1–4 dan penerimaan akhir. Hasilnya 8 Berita Acara dan 4 PDF.

`npm run test:role-ui` (baca saja) membuka 89 halaman untuk keempat peran: 70 OK, 1 error, sisanya teks yang perlu dicek. Foto ada di `frontend/test-results/ui-tour/` (tidak di-commit).

**Temuan:**
- Tabel `penyedia_jasa` punya indeks unik `penyedia_jasa_satu_organisasi` pada `(true)`: seluruh sistem hanya menerima **satu organisasi penyedia**. Perlu keputusan sebelum dipakai lebih dari satu perusahaan.
- Error 502 yang tersisa adalah timeout database (`57014`) saat beban serentak. Backend kini menjawabnya 503 "Database sedang sibuk", menyimpan antrean review per pengguna 30 detik, dan membaca 4 paket sekaligus (sebelumnya 8). Perbaikan penuh: migrasi `20261201000000_antrean_review` (dipasang 2026-12-02) dengan `REVIEW_QUEUE_RPC=true`.
- Workspace paket (2026-12-02): "BA & dokumen workflow" menampilkan PDF paket dan Berita Acara dari server (`ServerDocuments` mode `packageOnly`). "Matriks cakupan diagram" diganti matriks Tahap 0–6 dengan status server. Kartu "Progres keseluruhan" dan catatan header menampilkan `N/8 tahap selesai` (`serverOverallProgress`). Checklist formulir sumber (`SourceDocumentChecklist`) tetap lokal: belum ada tabel server.
- Diperbaiki: sub-menu sidebar menempel (CSS ikut lazy load), teks dan status lokal yang menyesatkan di halaman Kalibrasi mode server, tombol "Buka PDF", dan kartu "Panjang survei" kini menjumlahkan km sesi server.

## 16. Ambang berlaku, kepatuhan KAK, eskalasi dan kunci alat (2026-12-03)

Integrasi SMD tidak dikerjakan (keputusan 2026-12-03, waktu magang). Nilai uji tetap diisi Penyedia.

Migrasi yang dipasang (`backend/db-reference/*-applied.sql`):
- `20261203030000_ambang_berlaku`: 42 baris `ambang_batas` dari `DRAFT` ke `BERLAKU` dan constraint status (`DRAFT`/`BERLAKU`/`DICABUT`). Kriteria dan evaluasi uji coba membaca ambang `BERLAKU`; `aturan.mode = KAK_2026`, `sumber_nilai = INPUT_PENYEDIA`. Keputusan lulus Tahap 2 tetap oleh PIC.
- `20261203040000_kepatuhan_kak` (diagram 05 M9a/M9c): `baca_kepatuhan_dashboard` menambah `lulus_validasi_persen` per jenis, `ringkasan` (tindak lanjut selesai, temuan terbuka), `tren_bulanan` 12 bulan, dan `skor_persen` Balai = rata-rata bobot sama dari verval tepat waktu, uji konsisten, tindak lanjut selesai. Peringkat Balai memakai skor.
- `20261203050000_eskalasi_kunci_alat`:
  - `aturan_notifikasi` diisi 6 aturan (verval dan kalibrasi: H-30 level 1, H-7 level 2, H+0 level 3 + kasus otomatis). Peran "Atasan" tidak ada: level 1 Penyedia + PIC, level 2 dan 3 juga Direktorat (Pusat).
  - `baca_notifikasi_saya`: notifikasi "Eskalasi Pusat" untuk Direktorat.
  - `pg_cron` aktif; job `jm-eskalasi-harian` (18:00 UTC = 01:00 WIB) memanggil `app_private.eskalasi_harian()`: membuka kasus koreksi untuk verval lewat jatuh tempo (`tahap_tertahan = 'Verval terlambat'`, tidak memblokir pengajuan BA) dan kalibrasi kedaluwarsa (`'Kalibrasi alat'`). Idempoten lewat `sumber_tipe` + `sumber_id`. **Diganti 2026-12-17** oleh SQL `r28-11-jatuh-tempo`: sumbernya jadwal R28 dan tugas ini tidak lagi membuka kasus.
  - Kunci alat: `simpan_sesi_survei` menolak (55000) alat tanpa kalibrasi berlaku pada tanggal sesi.

Frontend: `CompliancePanels` menampilkan kartu ringkasan, kolom lulus validasi, tren bulanan dan skor Balai. Uji: `npm run typecheck`, `npm run test:domain` 849/849, backend `npm test` 43/43.
- Perbaikan 2026-12-03: `siklus_verval.jatuh_tempo` kini NOT NULL (migrasi `20261203060000_verval_jatuh_tempo_wajib`; paket 9 dari prototipe TEST/QA memakai `periode_selesai`). Halaman Verval tidak crash lagi bila tanggal kosong (`daysUntil` aman null). Dialog Dirah (Buat Paket) kini scroll di dalam dialog.
- Jadwal & Pengingat (2026-12-03): migrasi `20261203070000_baca_jadwal_saya` dipasang (baca saja). `GET /jadwal` (gate `SCHEDULE_RPC`) mengirim tanggal verval, termin, koreksi, kalibrasi dan penerimaan akhir dengan tanda `selesai`; kalender Dira menampilkan yang aktif, riwayat lewat centang "kegiatan selesai".

## 17. Persiapan deploy: R28 lampiran, catatan, BA dan notifikasi di server (2026-12-04/05)

UI tetap R28 (Dirah). Yang kini tersimpan di server untuk pengguna login:

| Data R28 | Disimpan di | Gate | Migrasi |
|---|---|---|---|
| Lampiran Tahap 1–6, BA, koreksi | Storage privat `lampiran-r28` + tabel `lampiran_r28`, `tautan_lampiran_r28` | `LAMPIRAN_R28_RPC` | `20261204260000` |
| Catatan Direktorat (Tahap 0–4, 3A, 3B) dan Catatan Pengawasan Lapangan 3A | `catatan_konteks` (+ status baca per penerima) | `CATATAN_KONTEKS_RPC` | `20261204210000`, `20261205090000` |
| Berita Acara (draf + riwayat versi per kunci BA) | `ba_dokumen_r28` (jsonb, versi optimistis, PT409) | `BA_R28_RPC` | `20261205120000` |
| Status baca notifikasi per pengguna | `notifikasi_dibaca_r28` | `NOTIFIKASI_R28_RPC` | `20261205120000` |
| Pengaturan notifikasi (Admin) | `pengaturan_notifikasi_r28` (satu baris, revisi, PT409) | `NOTIFIKASI_R28_RPC` | `20261205120000` |
| Penyerahan data Tahap 6 (Penyedia ajukan, PIC periksa) | `tautan_lampiran_r28`, lingkup `<paket>:stage6-handover` | `LAMPIRAN_R28_RPC` | — |
| Nilai pemeriksaan periode Lendutan (internal, 14 hari) | `tautan_lampiran_r28`, lingkup `<paket>:lendutan-period:<fase>` | `LAMPIRAN_R28_RPC` | — |

Perubahan lain:
- Tahap 6 tidak punya Catatan Direktorat lagi (catatan hanya Tahap 0–4, termasuk 3A/3B). Di 3A/3B semua peran paket melihat semua catatan.
- Lonceng notifikasi di topbar dengan titik merah; tandai dibaca Tahap 2 ada di tahapnya.
- Tahap 4 baru terbuka bila semua periode 3B di jadwal selesai diperiksa. Pengguna login mendapat tugas periode di Notifikasi.
- Jejak Aktivitas dan Riwayat Backup memakai WIB (`audit_trail.waktu` disimpan UTC).
- Backend mencatat error 500 dengan stack di log; pengguna hanya melihat pesan umum.
- `/entry` (Entri Survei demo) dialihkan ke `/packages` saat login. Halaman berat dimuat lazy.

Pemeriksaan 2026-12-05: backend `npm test` 357/357 + 43/43; frontend `typecheck`, `test:server` 84/84, `test:domain` 734/734. Browser (data Jala-Mutu): Penyedia menyimpan draf BA paket 3 (`PUT /api/paket/3/ba` 200, baris + audit tercatat), PIC membaca BA itu dari server, Admin menyimpan pengaturan notifikasi (`PUT /api/notifikasi/pengaturan` 200).

Belum:
- Isi kotak masuk notifikasi (rekaman kejadian) masih dibentuk di browser dari perubahan yang dilihat browser itu; status bacanya kini di server. Tugas dan catatan sudah dari data server.
- Daftar penerima di Pengaturan Notifikasi Admin belum diisi dari akun server (kosong saat login).
- Halaman `/entry` belum tersambung (dialihkan saat login).
- Leaked Password Protection hanya ada di paket Pro Supabase; project masih Free, jadi belum bisa dinyalakan.
- Saat deploy: semua gate di README harus `true`, isi `FRONTEND_ORIGIN` dan `VITE_API_BASE_URL`.

## 18. Uji alur penuh paket 14: Tahap 3B sampai penerimaan akhir (2026-12-05)

Paket 14 "UJI OTOMATIS - Alur R28" dijalankan dari 3B (7/7 periode DITERIMA) sampai penerimaan akhir. Tiga penghambat alur ditemukan dan diperbaiki:
- **VALID Tahap 4 tidak pernah bisa dicatat.** Tidak ada integrasi SMD, jadi Penyedia mencatat hasil unggah sistem sumber (Draft/VALID/Error) dengan bukti ≥5 karakter di panel baru "Hasil unggah sistem sumber" (tab Penyerahan). VALID hanya setelah PIC menyatakan V&V bertahap Sesuai untuk semua jenis survei. PIC hanya boleh mengembalikan ke Draft. Migrasi `20261205140000-stage4-hasil-sistem-sumber`, aturan klien `sourceResultError` (`submissionEdit.ts`).
- **Audit Tingkat 3 belum tersambung.** `simpan_audit_r28`: Tingkat 3 hanya Direktorat (lewat `akses_catatan_konteks`), mulai setelah Tingkat 2 Lulus. Penyedia boleh menanggapi klarifikasi Tingkat 2 dan 3. Route `PUT /paket/:id/tahap5-r28/:tingkat` menerima peran `direktorat`; adapter `serverStage5Audit.ts` menyimpan Tingkat 3 untuk Direktorat.
- **Penerimaan akhir Tahap 6 selalu ditolak.** `simpan_penerimaan_r28` kini menerima T3/T4, laporan akhir, revalidasi Semester II dan keputusan Diterima bila Tahap 4 VALID dan Audit Tingkat 3 Lulus tanpa `requiresReview`. Klien tidak lagi memblokir; server yang memeriksa. Migrasi `20261205160000-audit3-penerimaan-akhir`.

Bukti (API dengan token peran, UI Playwright): Audit 1 Penyedia, 2 PIC, 3 Direktorat → 200; Audit 3 oleh PIC → 403. PIC mencatat BA T3/T4, Penyedia menyelesaikan termin dan laporan akhir, PIC mencatat Diterima + penerimaan akhir → semua 200. Penyerahan Tahap 6 lewat UI: Penyedia "Ajukan penyerahan" → PIC (login lain) "Tandai telah diperiksa", keduanya `PUT /lampiran-tautan` 200. UI PIC: termin 4/4, "Penerimaan telah dicatat oleh Balai". Tes: backend 357/357 + 43/43; frontend `typecheck`, `test:server` 88/88, `test:domain` 734/734.

Belum:
- `paket_kontrak.status` tetap `DRAFT` setelah penerimaan akhir R28 (hanya alur lama yang mengisi `SELESAI`). Frontend tidak membacanya.
- Syarat Semester II R28 (kalibrasi ulang, uji produksi ulang, survei harian Semester II) adalah isian data di Tahap 1/2/3A; tidak diuji lewat UI pada paket 14.
- ~~`localReadinessConfirmed` Tahap 4 selalu ditolak server~~ (selesai 2026-12-05, migrasi `20261205180000-stage4-kesiapan-lokal`): hanya Penyedia, setelah Audit Tingkat 1 Lulus, file data terisi dan V&V bertahap Sesuai; PIC ditolak 403. "Catat kesiapan lokal" tidak lagi menimpa bukti hasil sistem sumber bila status sudah VALID/Error. Diuji di UI paket 14 (PUT 200, bukti tetap).
- Keputusan audit Ditolak (membuka kasus koreksi) belum tersambung.

## 19. Opsi A Tahap 4 dan dry run Paket A Tahap 0–6 (2026-12-06)

**Opsi A: Hasil review V&V bertahap untuk setiap jenis survei.** PIC Balai menetapkan "Hasil review" (Belum Diperiksa / Sesuai / Temuan) per jenis survei di Tahap 4 · V&V Bertahap, juga untuk survei yang punya form sumber (Jembatan, IRI, PCI, ...). Kontrak API tetap `stagedReviews`.
- Form sumber lengkap adalah prasyarat keputusan, bukan kelulusan otomatis. Sesuai juga butuh tidak ada butir bermasalah dan kesimpulan form (bila ada) Sesuai. Temuan butuh catatan (`stagedReviewDecisionError`, `stagedReviewPolicy.ts`).
- Temuan atau keputusan non-Sesuai mengembalikan VALID ke Draft. Perubahan jawaban form sumber membuka ulang keputusan survei itu ke Belum Diperiksa dan mengosongkan VALID, kesiapan lokal dan referensi serah (`reopenChangedReviews`, `serverStage4Submission.ts`).
- Penyedia tidak melihat kontrolnya dan server menolak PUT `stagedReviews` dari Penyedia (403).
- Tes: `stagedSourceReview.test.ts` (8), uji server nyata `scripts/uji/uji-tahap4-hasil-review.ts` (8/8).

**Perbaikan dari dry run Paket A:**
- Migrasi `20261206110000-verval-r28-validasi-akhir-setelah-ba`: PIC boleh mencatat validasi periode akhir (lokasi uji, alat tidak berubah) pada periode yang sudah DITERIMA. Sebelumnya paket macet: BA bisa dicatat tanpa validasi akhir, dan setelah itu validasi akhir tidak bisa diisi lagi, padahal gerbang "Tahap 3 selesai" memintanya.
- `submissionEdit.ts`: referensi serah baru tidak lagi menulis ulang audit yang sudah ditandai tinjau ulang. Sebelumnya, setelah kasus audit ditutup, Penyedia tidak bisa mencatat referensi serah ("Audit tingkat 2 bukan kewenangan Penyedia"), sedangkan server meminta referensi itu untuk Audit 2. Tes di `workflowMutationGuard.test.ts`.

**Bukti dry run Paket A (paket 33):** Tahap 3B validasi akhir tersimpan (versi 45), VALID, Audit 1 Lulus, Audit 2 Ditolak → kasus 2 (usulan dikembalikan, direvisi, disetujui, dilaksanakan, Lulus, ditutup) → Audit 1/2/3 Lulus, Tahap 6 Diterima dengan BA `BA-SIM-A/T6/PENERIMAAN/001`, termin T1–T4 selesai. Menu dampak 18/18 untuk Penyedia, PIC dan Direktorat. Tes: frontend `typecheck`, `test:domain` 747, `test:server` 111, `test:guard` 68, build; backend 361 + 43. Urutan skrip: `docs/demo/URUTAN-SKRIP-DEMO.md`.

**Gap yang tetap terbuka (didokumentasikan, tidak diklaim selesai):**
- **BA V&V Bertahap:** bukti per kegiatan (`baScopedEvidence`, tab BA "Simpan bukti") belum tersambung ke server dan ditolak sebagai "belum tersambung". Bukti itu hanya mengisi dokumen BA, bukan gerbang tahap. Template BA V&V Bertahap punya 124 isian; alur BA penuh belum ada.
- **VALID manual:** status VALID dicatat Penyedia dengan bukti teks sebagai mekanisme sementara. Bukan hasil integrasi SMD/LRS. Server mewajibkan peran Penyedia, bukti ≥5 karakter dan review V&V bertahap Sesuai untuk semua survei.
- **Kelengkapan form sumber untuk keputusan review** hanya diperiksa di frontend; server percaya browser PIC (`shortcut:` di `serverStage4Submission.ts`).
- Gerbang Audit 2: frontend menerima "referensi serah atau VALID", server hanya referensi serah.
- UI 3B menampilkan centang review sebagai tercentang meski server menolak (409).
- Dua lampiran ganda Tahap 4 di Paket A ("Lepaskan" tidak menghapusnya).
- Nama ruas master id 2 "TEST-QA-P3-RUAS-001 SIMULASI TEST/QA PAKET #3" dipakai Paket A dan B (dibiarkan; master dipakai paket lain).
- `paket_kontrak.status` tetap `DRAFT` setelah penerimaan akhir (sudah tercatat di bagian 18).
- Satu kali `22P02` dari `simpan_penerimaan_r28` saat centang beruntun di Tahap 6; tidak terulang, akar belum ditemukan.

## 20. Penggabungan P1–P7 (2026-12-15)

- **Kode:** P1–P7 dari branch `frontend` (`6c340ad`) sudah digabung ke `backend` (commit `3219db6`). Tes otomatis, typecheck, dan build lulus. Uji browser: lihat uji alur penuh di bawah dan bagian 21.
- **Database:** katalog Data Master (jalan, jembatan, lereng, titik referensi) dipasang 2026-12-15 (migrasi `20261215125407`, arsip `backend/db-reference/p1-catalog-only-applied.sql`) dan lulus uji hak akses di database; empat tabnya sudah dicek di browser lokal sebagai Admin (2 ruas simulasi, tiga tab lain kosong, tanpa error). Lokasi pekerjaan dipasang 2026-12-15 (migrasi `20261215131109`, arsip `backend/db-reference/p1-package-road-location-applied.sql`): `GET /paket/:id/lokasi-pekerjaan` menjawab 200 untuk empat peran, dan PIC hanya bisa menetapkan ruas untuk survei dalam lingkup kontrak. Penetapan ruas oleh PIC sudah diuji di browser lokal (paket 33, lokasi 12); duplikat dan versi usang ditolak 409, peran lain 403. Paket yang sudah Diterima tidak bisa ditambah ruas lagi sejak 2026-12-16. SQL P1 lain belum dipasang. Gate `P1_*` tetap `false`.
- **Aturan checklist Tahap 0:** dipasang 2026-12-15 (migrasi `20261215133618`, arsip `backend/db-reference/stage0-checklist-rules-applied.sql`). Server menolak jawaban "Tidak" tanpa catatan, dan menolak pengajuan bila ada butir yang belum dijawab.
- **Status jawaban Tahap 0:** dipasang 2026-12-15 (migrasi `20261215150823`, arsip `backend/db-reference/stage0-answer-status-applied.sql`). API menerima "Tidak Ada" dan "Tidak Berlaku" pada butir tertentu, dengan alasan wajib dan pengecekan lingkup survei. "Tidak" menahan pengajuan. Layar Tahap 0 belum punya pilihan ini (bagian Peserta B). Daftar butir dan dasarnya: `docs/MATRIKS-REVISI-PESERTA-B.md`.
- **Program Mutu wajib di Tahap 0:** dipasang 2026-12-16 (migrasi `20261216014200`, arsip `backend/db-reference/stage0-program-mutu-applied.sql`). Server menolak pengajuan tanpa PDF Program Mutu pada DOK-09. Paket 33 dan 34 sudah disetujui sebelumnya tanpa PDF itu dan tidak diperiksa ulang.
- **Kunci ruas setelah Diterima:** dipasang 2026-12-16 (migrasi `20261216014422`, arsip `backend/db-reference/package-road-lock-accepted-applied.sql`). Server menolak penambahan ruas (409) bila penerimaan akhir tercatat atau keputusan Balai Diterima / Diterima dengan Catatan. Penambahan jenis survei dikunci dengan aturan yang sama (migrasi `20261216020007`, arsip `backend/db-reference/package-survey-scope-lock-accepted-applied.sql`); PIC masih bisa menolak permohonan yang menunggu.
- **Kunci isian Penyedia setelah penerimaan akhir:** dipasang 2026-12-16 (migrasi `20261216022414`, arsip `backend/db-reference/package-provider-input-lock-accepted-applied.sql`). Penyedia tidak bisa mengubah Tahap 1–4 (409) selama `finalAcceptance` aktif, kecuali ada kasus koreksi berstatus Disetujui / Dilaksanakan. Penerimaan akhir hanya dicatat atau dibatalkan PIC Balai. Belum tercakup: lampiran dan RPC lama yang tidak dipakai layar R28.
- **Uji alur penuh paket baru:** 2026-12-16, paket 35 (`UJI-GABUNG-20261216`) berjalan Tahap 0–6 sampai Diterima lewat layar R28 dengan akun Penyedia, Balai, dan Direktorat. Organisasi paket 35 diisi lewat API karena bug pertama di bawah. Unggah berkas di Tahap 2, 3B, 4 (Balai), dan 6 diuji terpisah pada paket 41 (`UJI-UNGGAH-20261216`): semua unggahan tersimpan. Unduhan oleh pihak lain berhasil, kecuali laporan uji coba Tahap 2 dari Penyedia yang tidak dicek. Lampiran V&V Bertahap dari Balai tidak tampil untuk Penyedia di layar Tahap 4.
- **Dua perbaikan dari uji itu:** dipasang 2026-12-16 (migrasi `20261216034327`, arsip `backend/db-reference/package-organization-and-acceptance-fix-applied.sql`). Paket baru otomatis memakai organisasi pembuatnya, sehingga Tahap 1 tidak macet. Balai bisa menyimpan Tahap 6 sebelum Penyedia mengisi. Masih terbuka: akun Penyedia tanpa organisasi tetap macet di Tahap 1, dan database hanya mengizinkan satu organisasi penyedia.
- **Daftar kebutuhan dan urutan SQL:** `docs/AUDIT-KEBUTUHAN-BACKEND.md`.

## 21. Versi online dari `main` (2026-12-16)

- **Merge:** PR nomor 16 (`backend` ke `main`) digabung sebagai `2aabfc0`. CI di `main` lulus. Langkah CI `test:auth` diganti `test:server` karena skrip lamanya sudah tidak ada.
- **Server:** Render `jalamutu-api` (`https://jalamutu-api.onrender.com/api`), branch layanan dan Blueprint sekarang `main`. Sebelumnya `integrasi-backend`.
- **Pindah region (2026-12-17):** server aktif sekarang Render `jalamutu-api-sg` di Singapura (`https://jalamutu-api-sg.onrender.com/api`), satu region dengan Supabase. Simpan lalu baca ulang turun dari sekitar 2 detik menjadi 0,7–0,9 detik. `jalamutu-api` (Oregon) ditangguhkan sebagai cadangan. Vercel `VITE_API_BASE_URL` sudah diarahkan ke server baru.
- **Tampilan:** Vercel `https://sistem-jala-mutu.vercel.app`, Production Branch sekarang `main`. Setiap perubahan yang masuk `main` langsung online.
- **Cek online tanpa login:** `/api/healthz` 200, empat endpoint tanpa token 401, CORS menerima alamat Vercel.
- **Cek online per peran (baca saja):** Penyedia, Balai, Direktorat, dan Admin bisa membuka halaman menu utama dan satu paket dengan data server. Notifikasi dibuka sebagai Direktorat dan Admin saja. Riwayat Backup (Admin) belum dicek.
- **Cek simpan online:** Penyedia mengunggah PDF uji ke Laporan Pendahuluan paket 32 (checklist 4/25 menjadi 5/25) dan mengosongkan satu catatan. Keduanya tetap setelah aplikasi dibuka ulang. Penulisan oleh Balai, Direktorat, dan Admin di versi online belum diuji.
- **Masih terbuka:** Admin › Alat & Personel menampilkan "Pengelolaan manual Data Master belum diaktifkan" (SQL dan gate `P1_*` belum aktif). Lampiran masih bisa diganti setelah paket Diterima.
- **Render Free** tidur bila lama tidak dipakai; permintaan pertama bisa tertunda 50 detik atau lebih. Ping berkala (`docs/DEPLOY.md` bagian 4) belum dipastikan terpasang.

## 22. Rekonsiliasi P1–P7 (2026-12-16)

- Matriks, bukti, daftar frontend, dan pertanyaan mentor: `docs/HANDOVER-INDUK-2026-12-16.md`.
- Kode baru (online sejak PR 18): pesan galat R28 yang tepat dan route impor CSV di balik `IMPOR_CSV_R28_RPC=false`.
- Terpasang 2026-12-16 (migrasi `20261216082021`–`20261216082303`): aturan server R28, penjaga sidik jari Tahap 1, durasi kontrak, alat/personel manual, impor CSV. Arsip di `backend/db-reference/`. Gate alat/personel manual menyala di Render; durasi kontrak dan impor CSV masih mati.
- Malam 2026-12-22: r28-13 (`20261221170517`), r28-14 (`20261222132422`), dan r28-15 (`20261222140826`, kunci bukti BA setelah Diterima) terpasang; lima gate (formulir Lendutan, riwayat lampiran, jatuh tempo, impor CSV, bukti BA) menyala di Render. Bukti dan sisa pekerjaan: `docs/LAPORAN-HASIL-INTEGRASI-2026-12-21.md`.
- Terpasang kemudian pada hari yang sama: `p1-assignment-master-ids` (`20261216125544`) dan `r28-3-bukti-dan-celah` (`20261216125441`). Uji di Supabase 32 dari 32.
- Terpasang juga: `semester-lokasi-paket` (`20261216130504`), `r28-4-checklist-terisi` (`20261216130508`), dan `r28-5-checklist-tetap-terisi` (`20261216132547`).
- Terpasang terakhir: `p1-work-objects` (`20261216134410`), gate menyala di Render. Kegiatan harian baru wajib memakai objek dari PIC Balai. Uji online 18 dari 18.
- Alur penuh lewat API di Supabase: paket 42, delapan jenis survei, empat peran, Tahap 0–6, koreksi, lalu diterima kembali. Belum lewat layar.
- Celah: paket baru tidak dapat memakai semester, dan server menerima audit "Lulus" atau bertahap "Sesuai" dengan checklist kosong. Keduanya sudah ditutup.

## 23. Uji layar 8 survei (2026-12-17)

- Paket 44, delapan jenis survei, empat peran, Tahap 0–6 lewat layar lokal. Audit tingkat 1–3 lulus, T1–T4 selesai. Rincian: `docs/HANDOVER-INDUK-2026-12-16.md` bagian 4.
- **Belum tuntas di layar:** "Diterima" tertahan untuk semua paket dengan PCI karena kunci penyimpanan di frontend (F7). Di paket 44 keputusan tersimpan setelah kunci itu ditiru di browser uji. Formulir penerimaan Lendutan tidak tersimpan di server (F8).
- SQL terpasang: `r28-6` (`20261217042108`), `r28-7` (`20261217042113`), `r28-8` (`20261217043538`).
- Kode backend yang online sejak PR 20: V&V Internal Lendutan pada penyerahan 3B, dan batas kiriman 512 KB.

## 24. Integrasi frontend final dan uji delapan survei PCI AI (2026-12-22)

- Frontend final Dirah (5fe55a4) digabung ke branch `backend` sebagai b984801. Belum di-push dan belum dideploy.
- Paket 45 (PCI Manual, Lendutan) dan paket 46 (delapan survei, PCI AI) berstatus Diterima. PCI AI masih butuh bantuan API di Tahap 2 dan Tahap 4 karena dua kekurangan frontend.
- Celah backend: server menerima paket yang belum lengkap, dan isian audit tidak terkunci setelah paket diterima. Ditutup oleh r28-13 (`20261221170517`, `backend/db-reference/r28-13-penerimaan-lengkap-applied.sql`) dan sudah diuji ulang.
- Rincian dan bukti: `docs/LAPORAN-HASIL-INTEGRASI-2026-12-21.md`.

## 25. Penerimaan akhir online (2026-12-23)

- Frontend final Dirah (864d7a5) digabung ke `backend` (009ba91), lalu ke `main` lewat PR 25 (1931b39) dan online.
- Paket 52 (PCI AI) dan 53 (PCI Manual) Diterima lewat layar di server lokal. Antrean simpan Tahap 3B, Tindakan Perbaikan, formulir Lendutan, riwayat berkas, dan bukti BA PASS lewat layar online.
- Tetap BLOCKED: dua ruas, dua Balai, dua organisasi Penyedia, dan aturan yang menunggu 18 jawaban mentor. Status: siap pengujian terintegrasi, belum siap operasional.
- Rincian dan bukti: `docs/LAPORAN-HASIL-INTEGRASI-2026-12-21.md`, bagian "Penerimaan akhir online".
