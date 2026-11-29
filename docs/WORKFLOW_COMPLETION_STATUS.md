# Status Penyelesaian Jala Mutu

Disusun ulang 2026-11-23 dengan membaca kode di branch `integrasi-backend` (commit `1094da4` + perubahan lokal pada `frontend/src/auth/config.ts`). Klaim di sini berasal dari kode dan test yang dijalankan, **bukan dari catatan lama**.

Tiga hal berbeda:

- **Kode ada** — route/UI tersedia di repo.
- **RPC terpasang** — fungsi sudah ada di database Supabase. Ini tidak diperiksa ulang dalam audit ini; lihat `backend/db-reference/*-applied.sql` untuk yang tercatat terpasang.
- **Terverifikasi E2E** — sudah dicoba login sungguhan di browser dan datanya terbaca kembali. **Belum ada tahap yang tercatat terverifikasi E2E.**

## 1. Peta per tahap

"Server" artinya UI memanggil `/api` dan data tersimpan di Supabase. "Demo lokal" artinya data hanya ada di localStorage browser.

| Tahap | Submodul UI | Frontend (mode login) | Backend + RPC | Gate |
|---|---|---|---|---|
| Login & identitas | — | Server (`AuthGate.tsx`, `/api/me`) | `authenticated_identity_self` | — |
| Paket | `/packages:Ringkasan Paket` | Server: daftar, detail, buat (`CreatePackageDialog`), edit draft, scope survei, amandemen scope, ruas paket | `buat_paket_draft_dengan_scope`, `ubah_paket_draft`, `baca/simpan_scope_survei_kontrak`, `*_pindaan_scope_survei`, `*_ruas_paket` | ruas: `PACKAGE_ROAD_ASSIGNMENT_*` |
| **0** Persiapan | `/entry:Persiapan & SPMK` | Server: checklist, unggah/tautkan PDF, ajukan, review PIC | `baca/simpan_checklist_persiapan`, `tautkan_bukti_persiapan`, `ajukan_persiapan`, `review_persiapan`, dokumen + Storage `dokumen-persiapan` | — |
| **1** Kalibrasi & personel | `/documents:Kalibrasi & personel` | Server (`ServerStage1DirahWorkspace`): tim, alat, personel, kualifikasi, sertifikat, checklist IRI, konfirmasi PIC | `daftar_tim_survei`, `daftar_alat_tim`, `simpan_kalibrasi_alat`, `daftar_personel_tim`, `*_checklist_kalibrasi_iri`, `*_konfirmasi_kalibrasi_tahap1` | IRI: `STAGE1_IRI_*`; konfirmasi: `STAGE1_PIC_CONFIRMATION_*` |
| **2** Validasi produksi | `/entry:Validasi produksi` | Server (`ServerStage2Workspace`): uji coba, seksi, pengukuran, evaluasi IRI, ajukan, review | `simpan_uji_coba*`, `ajukan_uji_coba`, `review_uji_coba`, `*_evaluasi_uji_coba`, `baca_kriteria_uji_coba` | — |
| **3A** Survei harian | `/entry:Survei harian` | Server (`ServerStage3DailyWorkspace`): sesi survei, data segmen, pemeriksaan harian alat | `simpan/baca_sesi_survei`, `simpan/baca_data_segmen`, `*_pemeriksaan_harian_alat_prototype` | — (pemeriksaan harian alat diberi label *prototype*) |
| **3B** Verval 14 hari | `/verification:Verval 14 hari` | Server (`ServerVervalWorkspace`) jika gate aktif | `*_siklus_verval`, `*_uji_konsistensi_verval` | `STAGE3B_PRODUCTION_RPCS` |
| **4** Gerbang RNI/LRS | `/entry:Gerbang RNI/LRS` | Server (`ServerStage4Workspace`) | `baca/simpan_validasi_lrs`, `baca_status_validasi_lrs`, `ajukan/review_validasi_lrs` | `STAGE4_LRS_RPCS`; ajukan/review: `STAGE4_WORKFLOW_RPCS` |
| **5** Audit tingkat 1–3 | `/verification:Audit tingkat 1–3` | **Demo baca saja.** `OperationalWorkflowWorkspace` dengan `serverReadOnly`, nilai tidak berasal dari server, tombol aksi dinonaktifkan | Tidak ada | — |
| **6** Penerimaan & termin | `/reports:Penerimaan & termin` | **Demo baca saja**, seperti Tahap 5 | Tidak ada | — |
| Koreksi | `/actions` | Server (`ServerCorrectionDashboard`) | 10 RPC `*_koreksi`; mutasi belum tentu terpasang | `CORRECTION_PRODUCTION_RPCS` |
| Admin | `/audit` (role Admin) | Server: pengguna, hak akses, jejak aktivitas | `admin_daftar_pengguna`, `admin_daftar_jejak_aktivitas`, RPC penugasan peran | `ADMIN_ROLE_*` |

### Halaman umum (di luar workspace paket)

| Halaman | Sumber data |
|---|---|
| Dashboard `/` | Campuran: `useServerDashboard` (paket + koreksi) dan blok lokal (review per jenis survei). Kartu "Penerimaan akhir" tertulis *Belum tersedia dari server*. Ada banner "Dashboard umum masih pratinjau lokal". |
| Dokumen `/documents` | Untuk PIC: server (`ServerPicDocuments`). Katalog BA/arsip lampiran: lokal (`documentRepository`, `attachmentRepository`). |
| Data Master, Entry, Verifikasi, Kepatuhan, Laporan, Notifikasi | Demo lokal (`useDemoStore`, `demoData.ts`). Penjadwal notifikasi hanya berjalan di mode demo. |

## 2. Konfigurasi lokal saat ini (perhatian)

Nilai di bawah dibaca dari `.env` lokal (bukan template). Nilai rahasia tidak dibaca.

- `backend/.env` dan `frontend/.env` mengarah ke proyek **utama** `vnvknmwcidberkjwtqjx`, bukan Sandbox.
- Gate yang `true`: `STAGE1_IRI_*`, `STAGE1_PIC_CONFIRMATION_*`, `PACKAGE_ROAD_ASSIGNMENT_*`, `STAGE4_LRS_RPCS`.
- Gate yang `false` atau tidak diisi: `STAGE4_WORKFLOW_RPCS`, `STAGE3B_PRODUCTION_RPCS`, `CORRECTION_PRODUCTION_RPCS`, `ADMIN_ROLE_*`.
- Perubahan lokal yang belum di-commit di `frontend/src/auth/config.ts` menambahkan URL proyek utama ke allowlist login. Sebelumnya hanya Sandbox yang diizinkan.

Akibatnya: setiap simpan/ajukan dari dev lokal **menulis ke database utama**.

**Keputusan (2026-11-23):** proyek `Jala-Mutu` (`vnvknmwcidberkjwtqjx`) dipakai untuk pengembangan; Sandbox tidak dipakai. Pemeriksaan baca-saja via Supabase MCP menunjukkan isinya data uji, bukan produksi:

- 8 paket, semuanya bernama `UJIAN …`, `UJI ALUR …`, `PW-TEST-…` atau `JM_E2E_TEST …`, berstatus `DRAFT`.
- 36 akun: admin 1, direktorat 1, pic_balai 33, penyedia_jasa 1. Peran `pimpinan` belum ada di tabel `peran`.
- 51 migrasi terpasang (terakhir `add_authenticated_identity_self`).

### RPC yang dipanggil backend tetapi belum terpasang (17 dari 83)

| Area | RPC hilang | Gate |
|---|---|---|
| Koreksi | `buat_koreksi`, `ubah_koreksi`, `verifikasi_koreksi`, `ajukan_koreksi`, `review_koreksi`, `laksana_koreksi`, `uji_ulang_koreksi`, `tutup_koreksi` | `CORRECTION_PRODUCTION_RPCS` |
| Amandemen scope paket | `ajukan_pindaan_scope_survei`, `baca_pindaan_scope_survei`, `review_pindaan_scope_survei` | **tidak ada gate**, jadi endpoint mengembalikan 503 "Fungsi database … belum tersedia" |
| Tahap 4 | `ajukan_validasi_lrs`, `review_validasi_lrs` | `STAGE4_WORKFLOW_RPCS` |
| Tahap 3B | `buat_siklus_verval`, `simpan_uji_konsistensi_verval` (yang terpasang: `buat_siklus_verval_testqa`) | `STAGE3B_PRODUCTION_RPCS` |
| Tahap 3A | `baca_senarai_pemeriksaan_harian_alat_prototype`, `catat_pemeriksaan_harian_alat_prototype` | — |

Tabel ERD untuk Tahap 5–6 (`audit`, `sampel_audit`, `upload_sistem`, `upload_pesan_validasi`, `berita_acara`, `penandatangan_ba`, `penerimaan_data`, `termin`) dan Koreksi (`kasus_temuan`, `tindakan_perbaikan`, `uji_ulang`, `koreksi_data`, `verifikasi_koreksi`, `riwayat_status_kasus`) sudah ada, tetapi masih kosong. Tabel referensi `aturan_sampling_audit`, `aturan_koreksi` dan `jenis_tindakan` juga kosong.

## 3. Hasil pemeriksaan otomatis (2026-11-23)

| Perintah | Hasil |
|---|---|
| `backend: npm run typecheck` | Lulus |
| `backend: node --test tests/*.test.mjs` | 283/283 lulus setelah perbaikan Fase 1 (sebelumnya 233 lulus / 50 gagal) |
| `frontend: npm run typecheck` | Lulus |
| `frontend: npm run test:domain` | 240/240 lulus |
| `frontend: npm run test:permissions` | 9/9 lulus |
| `frontend: npm run test:auth` | 4/4 lulus |

Ke-50 kegagalan berasal dari test yang tertinggal dari kode. Tidak ada kode route yang diubah. Perbaikan di Fase 1:

- **`tests/api.test.mjs`:**
  - server test sekarang dijalankan dengan gate `CORRECTION_PRODUCTION_RPCS`, `STAGE3B_PRODUCTION_RPCS` dan `STAGE1_PIC_CONFIRMATION_*`;
  - mock ditambah `baca_konfirmasi_kalibrasi_tahap1` (status `DISETUJUI`), yang menjadi syarat Tahap 2/3A;
  - mock pembuatan paket memakai `buat_paket_draft_dengan_scope` + `jenis_survei_ids`;
  - test create Verval memakai kontrak produksi (`request_id`).
- **Test kontrak:**
  - penanda header SQL admin disamakan dengan header baru (`CANDIDATE ONLY; … never in shared databases`);
  - test audit trail menormalkan CRLF (sebelumnya gagal hanya di checkout Windows);
  - test Verval/OpenAPI disesuaikan dengan route produksi yang di-gate.
- **Belum dijalankan:** test unit `backend/src/**/*.test.ts` (tidak masuk `npm test`) dan `tests/admin-role-management-runtime.pg.mjs` (butuh PostgreSQL 17, jalan di CI).

Skrip Playwright frontend (`test:browser`, `test:journey`, dan lainnya) tidak dijalankan.

## 4. Utang teknis yang terlihat di kode

- **Dua jalur UI hidup berdampingan:**
  - jalur demo lokal (`useDemoStore`, `usePackageStore`, `OperationalWorkflowWorkspace`, `PackageDetailPage`);
  - jalur server (`ServerPackageWorkspace` dan `Server*Workspace`).

  `App.tsx` memilih jalurnya berdasarkan `authenticatedRole`.
- **Komponen yang terlalu besar:** `ServerPackageWorkspace.tsx` 1.284 baris, `App.tsx` 617 baris.
- ~~File cadangan yang ikut ter-commit~~ (dihapus 2026-11-29).
- **`backend/openapi.yaml` (31 path) tidak lengkap** dibanding ~110 handler route. `backend/API-INTEGRASI-FRONTEND.md` juga hanya mencakup sebagian.
- **`backend/migrations/` hanya berisi satu file** (`Migration_4E_4G_QAQC.sql`). Riwayat skema yang sebenarnya tersebar di `db-reference/` dan `proposals/`.

## 5. Dokumen lain dan statusnya

| File | Status |
|---|---|
| `frontend/PANDUAN-LOGIN.md` | **Usang.** Menyebut workspace workflow masih lokal, padahal Tahap 0–4 sudah server-backed. |
| `docs/laporan-v2.1/*` | Laporan historis 5 Nov 2026 (rilis V2.1). Bukan status terkini. |
| `docs/agent-notes/*` | Catatan desain 17 Okt 2026 (sampling, urutan audit, acuan survei). Masih relevan sebagai aturan domain. |
| `docs/specs/*`, `backend/proposals/*.md` | Spesifikasi/rancangan per fitur. Rujuk saat mengerjakan fitur terkait. |
| `docs/admin-sandbox-auth-setup.md` | Panduan menyiapkan akun di Sandbox untuk QA Admin. |
| `backend/API-INTEGRASI-FRONTEND.md` | Sebagian. Kode di `backend/src/routes/` adalah sumber kebenaran. |

## 6. Keputusan yang masih diperlukan (dari kode yang ada)

- **Koreksi:** siapa yang boleh membuat, memverifikasi, mereview dan menutup kasus; transisi status; versi/konkurensi. `backend/proposals/koreksi-rpc-proposal.sql` masih rancangan.
- **Tahap 5–6:** belum ada kontrak RPC, aturan peran, maupun lifecycle sama sekali.
- **Tahap 3B dan Tahap 4 (ajukan/review):** perlu verifikasi RPC di Sandbox sebelum gate dinyalakan.
- **Proyek Supabase untuk pengembangan:** proyek utama atau Sandbox (lihat bagian 2).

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
- Migrasi kandidat `backend/proposals/migrations/20261118120000_package_survey_scope_amendment.sql` juga belum dipasang.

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
