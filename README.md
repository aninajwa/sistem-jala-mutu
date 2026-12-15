# JALA-MUTU — Dashboard QA/QC Survei Kondisi Jalan

Dashboard untuk mengawal mutu (QA/QC) paket kontrak survei kondisi jalan, mengacu KAK SKJ TA 2027 Bab 11.10. Alur kerjanya Tahap 0–6 ditambah Tindakan Perbaikan/Koreksi (diagram di `docs/alur-qaqc/`).

Status setiap tahap — mana yang sudah tersambung ke server dan mana yang masih demo — ada di **[docs/WORKFLOW_COMPLETION_STATUS.md](docs/WORKFLOW_COMPLETION_STATUS.md)**. Dokumen itu disusun dari kode, bukan dari catatan lama.

## Struktur repo

| Folder | Isi | Teknologi |
|---|---|---|
| `frontend/` | SPA dashboard, port 5173 | React 19, Vite 7, Tailwind 4, Radix UI, wouter, React Query, Leaflet, Recharts, `@supabase/supabase-js` |
| `backend/` | REST API di `/api`, port 5000 | Express 5, TypeScript, zod, pino, multer; build dengan esbuild |
| `docs/` | Diagram alur, status, spec, laporan lama | Markdown, Mermaid |
| `.github/workflows/` | CI: typecheck dan test backend/frontend di setiap push dan PR (`ci.yml`); test manajemen peran admin pada PostgreSQL 17 sungguhan | GitHub Actions |

## Arsitektur singkat

```
Browser ──login──▶ Supabase Auth
   │  Bearer token
   ▼
Frontend (Vite, proxy /api) ──▶ Backend Express /api
                                   │  requireAuth: /auth/v1/user + RPC authenticated_identity_self
                                   │  zod validation, cek peran, feature gate
                                   ▼
                          Supabase PostgREST RPC  (token pengguna, publishable key)
                          Supabase Storage (bucket private, PDF)
```

- **Backend tidak memakai service-role key.** Semua panggilan ke Supabase memakai token pengguna dan publishable key, jadi otorisasi akhir ada pada RPC (`SECURITY DEFINER`) dan RLS di database.
- **Backend tidak menulis tabel secara langsung.** Semua baca/tulis lewat RPC `/rest/v1/rpc/*` (lihat `backend/src/routes/`).
- **Tidak ada ORM.** Backend tidak terhubung langsung ke database; skema hanya diubah lewat migrasi SQL yang sudah direview.
- Kode SQL ada di tiga tempat:
  - `backend/db-reference/*-applied.sql` — salinan RPC yang tercatat sudah dipasang;
  - `*-preview.sql` / `*-candidate.sql` — belum dipasang;
  - `backend/proposals/` — rancangan, bukan migrasi siap pakai.

## Peran

Peran diambil dari database (`peran` + `penugasan`), bukan dipilih bebas di UI (`frontend/src/auth/identity.ts`).

| Kode DB | Nama di UI | Catatan |
|---|---|---|
| `penyedia_jasa` | Penyedia Jasa / Ketua Tim | Membuat paket, mengisi dan mengajukan setiap tahap |
| `pic_balai` | PIC Balai / Pengguna Jasa | Mereview/menyetujui, membuat master ruas untuk Balai-nya |
| `direktorat` | Direktorat / Pusat | Pemantauan dan audit |
| `pimpinan` | Pimpinan | Hanya daftar 50 paket pertama, baca saja (`LeadershipHome` di `AuthGate.tsx`) |
| `admin` | Admin | Kelola pengguna, peran dan jejak audit. **Ditolak untuk semua penulisan workflow** (`middleware/workflow-write.ts`) |

Akun dengan beberapa peran memilih peran setelah login. Akun yang punya peran admin langsung masuk ke area Admin.

## Menjalankan lokal

Prasyarat: Node.js ≥ 22 untuk backend, Node.js ≥ 20 untuk frontend.

```bash
# Terminal 1 — backend
cp "backend/.env copy.example" backend/.env   # isi SUPABASE_PUBLISHABLE_KEY; gate tahap yang sudah jadi sudah true
cd backend && npm install && npm run dev     # build lalu jalankan di http://localhost:5000
# health check: http://localhost:5000/api/healthz

# Terminal 2 — frontend
cp frontend/.env.example frontend/.env       # isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY (proyek yang sama)
cd frontend && npm install && npm run dev    # http://localhost:5173, /api diproxy ke :5000
```

### Setelah `git pull`

`.env` tidak ikut di-commit, jadi gate baru tidak masuk otomatis. Kalau layar menampilkan "… belum diaktifkan", bandingkan `backend/.env` dengan `backend/.env copy.example`, salin baris gate yang belum ada, lalu restart backend (`npm run build` lalu `npm start`, atau `npm run dev`). Untuk melihat baris yang belum ada:

```powershell
cd backend; Compare-Object (Get-Content '.env copy.example' | Where-Object { $_ -match '^[A-Z]' } | ForEach-Object { ($_ -split '=')[0] }) (Get-Content .env | Where-Object { $_ -match '^[A-Z]' } | ForEach-Object { ($_ -split '=')[0] }) | Where-Object SideIndicator -eq '<='
```

Database tidak perlu diubah: migrasi sudah terpasang di proyek Jala-Mutu bersama. Test `backend/tests/env-example-gates.test.mjs` memastikan setiap pengaturan yang dibaca kode ada di file contoh.

### Proyek Supabase yang diizinkan

- **Frontend** hanya menerima dua URL (`frontend/src/auth/config.ts`):
  - Jala-Mutu utama: `vnvknmwcidberkjwtqjx`;
  - Jala-Mutu-Admin-Sandbox: `yehwlrlbtcxtlogenahw`.

  Secret atau service-role key ditolak.
- **Backend** dengan `ADMIN_SANDBOX_QA=true` akan menolak start kecuali `SUPABASE_URL` adalah Sandbox (`backend/src/config/supabase.ts`).
- Pengembangan memakai proyek `Jala-Mutu`. Isinya saat ini data uji (lihat dokumen status), tetapi penulisan dari lokal tetap mengubah database bersama itu.

### Feature gate backend

Gate di bawah ini fail-closed di kode: kalau barisnya tidak ada atau nilainya bukan `true`, endpoint terkait mengembalikan 503. Di `backend/.env copy.example`, gate fitur yang sudah selesai dan migrasinya sudah terpasang di Jala-Mutu ditulis `true`; fitur yang belum siap ditulis `false`. Memakai proyek Supabase lain: pasang dulu migrasi `backend/db-reference/*-applied.sql` yang terkait atau set gate-nya `false`.

| Variabel | Membuka |
|---|---|
| `STAGE1_IRI_CHECKLIST_ENABLED`, `STAGE1_IRI_PROJECT_DRAFT_ACCEPTED`, `STAGE1_IRI_AUTHORIZATION_CONTRACT_INSTALLED` | Checklist kalibrasi IRI Tahap 1 (ketiganya harus `true`) |
| `STAGE1_PIC_CONFIRMATION_ENABLED`, `_APPROVED`, `_AUTHORIZATION_INSTALLED` | Pengajuan/review konfirmasi kalibrasi Tahap 1 |
| `PACKAGE_ROAD_ASSIGNMENT_ENABLED`, `_APPROVED`, `_AUTHORIZATION_INSTALLED` | Penetapan ruas jalan ke paket |
| `STAGE3B_PRODUCTION_RPCS` | Siklus Verval 14 hari (Tahap 3B): buka siklus, uji konsistensi, ajukan BA, review PIC. Butuh migrasi `20261125020000` |
| `STAGE4_LRS_RPCS` | Baca/simpan validasi LRS Tahap 4 |
| `STAGE4_WORKFLOW_RPCS` | Ajukan/review Tahap 4. Butuh migrasi `20261124020000` |
| `AUDIT_ACCEPTANCE_RPCS` | Catatan upload ke SMD/INVI-J/InSlope/InDrain, Audit berjenjang (Tahap 5), Termin dan penerimaan (Tahap 6). Butuh migrasi `20261124020000` |
| `CORRECTION_PRODUCTION_RPCS` | Semua endpoint Koreksi |
| `PACKAGE_SCOPE_AMENDMENT_RPCS` | Penambahan jenis survei (pindaan scope). Butuh migrasi `20261118120000`. Saat mati, panel disembunyikan |
| `ADMIN_ROLE_READS_ENABLED`, `ADMIN_ROLE_MANAGEMENT_ENABLED` | Baca/ubah penugasan peran oleh Admin |
| `STAGE1_R28_ASSIGNMENT_RPC` | Tahap 1 R28 "penugasan alat & personel": `POST /paket/:id/kalibrasi-r28` dan `PATCH /paket/:id/kalibrasi-r28/:kalibrasiId` lewat RPC `simpan_penugasan_kalibrasi_r28` (alat, penanggung jawab dan kalibrasi dalam satu transaksi). Butuh migrasi `20261203120000` (dipasang di Jala-Mutu 2026-12-03) |
| `STAGE1_R28_REVIEW_RPC` | Tahap 1 R28 langkah 2: `GET /paket/:id/tahap1-r28`, checklist + jawaban form per survei (`PUT .../checklist/:kode`, Penyedia), pemeriksaan PIC per survei × bagian (`PUT .../review/:kode`) dan tanggapan Penyedia (`POST .../review/:kode/tanggapan`). Konfirmasi paket (`stage1_pic_konfirmasi`, guard Tahap 2) diisi otomatis. Butuh migrasi `20261203140000` (dipasang di Jala-Mutu 2026-12-03) |
| `STAGE2_R28_PRODUKSI_RPC` | Tahap 2 R28 validasi produksi: `GET /paket/:id/tahap2-r28`, hasil uji per survei (`PUT .../produksi/:kode`, Penyedia), pengajuan (`POST .../pengajuan`, Penyedia), keputusan PIC dengan nomor BA (`POST .../review`) dan catatan PIC (`PUT .../catatan`). Perubahan nilai mengembalikan keputusan ke Draft. Dashboard menghitung Tahap 2 selesai dari persetujuan ini. Butuh migrasi `20261204010000` (dipasang di Jala-Mutu 2026-12-04) |
| `STAGE3A_R28_HARIAN_RPC` | Tahap 3A R28 survei harian: `GET /paket/:id/tahap3a-r28`, catat kegiatan (`POST /paket/:id/tahap3a-r28`, Penyedia) dan ubah kegiatan (`PUT /paket/:id/tahap3a-r28/:sesiId`, cek versi). Setiap kegiatan menjadi baris `sesi_survei` + isian R28 di `stage3_r28_harian`. Syarat: persetujuan Tahap 2 R28 berlaku, ruas di lokasi pekerjaan, tanggal tidak di masa depan, alat tim Tahap 1 berkalibrasi. Butuh migrasi `20261204090000` (dipasang di Jala-Mutu 2026-12-04) |
| `STAGE3B_R28_VERVAL_RPC` | Tahap 3B R28 verval berkala: `GET /paket/:id/tahap3b-r28`, jadwal survei (`PUT …/jadwal`, Penyedia) dan simpan periode (`PUT …/periode/:periode`, Penyedia/PIC, cek versi). Penyedia mengisi data teknis dan menyerahkan periode; PIC me-review, meminta pengajuan ulang atau mencatat BA. Baris `siklus_verval` periode ikut diperbarui (Dashboard, gerbang Tahap 4). Belum: tahan data 14 hari, temuan → koreksi. Butuh migrasi `20261204120000` (dipasang di Jala-Mutu 2026-12-04) |
| `STAGE4_R28_PENYERAHAN_RPC` | Tahap 4 R28 penyiapan data & gerbang RNI/LRS: `GET`/`PUT /paket/:id/tahap4-r28` (cek versi). Penyedia mengisi referensi data, isian gerbang RNI/LRS dan dokumen mutu; PIC mengisi review dan form V&V bertahap. Status VALID tidak dari layar ini; konfirmasi kesiapan dan referensi penyerahan setelah Audit Tingkat 1 lulus (migrasi `20261204170000`). Belum: kasus koreksi LRS, bukti kegiatan bertahap. Butuh migrasi `20261204150000` (dipasang di Jala-Mutu 2026-12-04) |
| `STAGE5_R28_AUDIT_RPC` | Tahap 5 R28 audit: `GET /paket/:id/tahap5-r28`, `PUT /paket/:id/tahap5-r28/:tingkat` (cek versi per tingkat). Tingkat 1 Penyedia (audit internal), Tingkat 2 PIC Balai (termasuk permintaan klarifikasi), Tingkat 3 Direktorat; Penyedia hanya menanggapi klarifikasi Tingkat 2/3. Server menandai tingkat berikutnya perlu pemeriksaan ulang saat tingkat sebelumnya atau data Tahap 4 berubah. Belum: keputusan Ditolak (kasus koreksi). Butuh migrasi `20261204170000` dan `20261205160000` |
| `KOREKSI_R28_RPC` | Tindakan Perbaikan R28: `GET /paket/:id/koreksi-r28`, `PUT /paket/:id/koreksi-r28/:kasusId` (cek versi per kasus). Kasus dibuka Penyedia/PIC (Direktorat hanya Audit Tingkat 3); identitas temuan tetap; Penyedia menyusun, mengajukan dan melaksanakan; pemeriksa (PIC, Direktorat untuk Audit Tingkat 3, Penyedia untuk Audit Tingkat 1) menyetujui/mengembalikan, mencatat uji ulang dan menutup. Butuh migrasi `20261205200000` (dipasang di Jala-Mutu 2026-12-05) |
| `STAGE6_R28_PENERIMAAN_RPC` | Tahap 6 R28 penerimaan: `GET`/`PUT /paket/:id/tahap6-r28` (cek versi). Termin dari tabel `termin` (tanpa termin: template KAK tanpa tanggal). Penyedia mengisi progres/selesai termin dan bukti Semester II; PIC mencatat BA penerimaan parsial T1/T2, kriteria penerimaan dan keputusan Ditolak. Termin selesai hanya dengan BA parsialnya. Belum: T3/T4, revalidasi Semester II, laporan akhir, Diterima/penerimaan akhir (butuh VALID dan Audit Tingkat 3), serah per jenis survei (lokal seperti R28). Butuh migrasi `20261204190000` dan perbaikan `20261204200000` (dipasang di Jala-Mutu 2026-12-04) |
| `CATATAN_KONTEKS_RPC` | Catatan Direktorat R28 Tahap 0–4 dan Catatan Pengawasan Lapangan Tahap 3A: `GET`/`POST /paket/:id/catatan`, `GET /catatan-saya` (catatan untuk saya lintas paket, untuk halaman Notifikasi; migrasi `20261204220000`), `PATCH /paket/:id/catatan/:catatanId` (ubah teks atau tarik dengan alasan, hanya penulis), `POST /paket/:id/catatan/:catatanId/dibaca` (hanya peran penerima). Penulis: Direktorat; PIC Balai paket hanya untuk Pengawasan Lapangan. Penyedia melihat catatan untuk Penyedia; PIC, Direktorat dan Admin (baca saja) melihat semua. Status dibaca per orang. Catatan tidak mengubah hasil pemeriksaan. Butuh migrasi `20261204210000` (dipasang di Jala-Mutu 2026-12-04) |
| `ADMIN_MASTER_READ_RPC` | Data Master R28 untuk Admin, baca saja: `GET /admin/data-master` (RPC `admin_baca_data_master`) mengembalikan Balai, jenis survei, alat survei dan personel. Tanpa NIK, NPWP atau kontak. Tambah/ubah referensi dari halaman masih ditolak ("belum tersambung ke server"). Butuh migrasi `20261204240000` |
| `ADMIN_SECURITY_READ_RPC` | Keamanan Akun dan Riwayat Backup R28 untuk Admin, baca saja: `GET /admin/keamanan-akun` (RPC `admin_baca_keamanan_akun`). MFA dari faktor terverifikasi `auth.mfa_factors`, status terkunci dari `pengguna`, riwayat login = 200 sesi terbaru `auth.sessions` (waktu saja; IP tidak dikirim), backup dari `backup_log`. Gagal login tidak disimpan Supabase Auth di database, jadi `null` ("Tidak tercatat"). Tanpa email, ID auth, ID sesi atau IP. Butuh migrasi `20261204250000` |
| `LAMPIRAN_R28_RPC` | Lampiran R28 (Tahap 1–6, BA, koreksi) di bucket privat `lampiran-r28`: `GET /paket/:id/lampiran` (daftar file aktif dan tautan kategori/status), `POST /paket/:id/lampiran` (multipart `file` + `kunci`; PDF, JPG, PNG, maks 10 MB, isi file dicek), `GET /paket/:id/lampiran/berkas?kunci=` (unduh, ukuran dan SHA-256 dicek), `DELETE /paket/:id/lampiran?kunci=` (hanya pengunggah; ditandai dihapus, tidak dibuang), `PUT /paket/:id/lampiran-tautan` (`{lingkup, data}`). Baca: pembaca paket. Tulis: anggota paket kecuali Admin. Kunci dan lingkup diawali `<paket_id>:`. Butuh migrasi `20261204260000` |
| `BA_R28_RPC` | Berita Acara R28 di server: `GET /paket/:id/ba` (semua BA paket: `{kunci, data, versi}`), `PUT /paket/:id/ba` (`{kunci, data, versi}`; versi yang dibaca, `null` untuk BA baru; versi basi 409). Baca: pembaca paket. Tulis: anggota paket kecuali Admin. Kunci diawali `<paket_id>:`. File lampiran BA tetap di `lampiran-r28`. Butuh migrasi `20261205120000` |
| `NOTIFIKASI_R28_RPC` | Notifikasi R28 di server: `GET/POST /notifikasi/dibaca` (status baca per pengguna; POST `{kunci: string[]}` maks 500), `GET /notifikasi/pengaturan` (semua pengguna login), `PUT /notifikasi/pengaturan` (`{data, revisi}`; hanya Admin; revisi basi 409). Butuh migrasi `20261205120000` |
| `DAILY_EQUIPMENT_CHECK_RPCS` | Pemeriksaan harian alat Tahap 3A (GPS, baterai, penyimpanan, bounce test kelas I). RPC dipasang di Jala-Mutu 2026-12-02 (`db-reference/20261202010000-pemeriksaan-harian-alat-applied.sql`); item mengikuti diagram 02, belum disahkan KAK |
| `REVIEW_QUEUE_RPC` | Antrean review (`GET /review-queue`) dalam satu panggilan RPC `baca_antrean_review`, bukan 3 RPC per paket. Butuh migrasi `20261201000000` (dipasang di Jala-Mutu 2026-12-02) |
| `VOLUME_READ_RPC` | Target volume per lokasi (`GET /paket/:id/volume`) lewat RPC `baca_volume_lokasi_paket` untuk panel "Progres volume". Butuh migrasi `20261203000000` (dipasang di Jala-Mutu 2026-12-03) |
| `COMPLIANCE_RPC` | Dashboard Lapis 2 (kepatuhan per jenis survei) dan Lapis 3 (peringkat Balai) lewat `GET /kepatuhan` dan RPC `baca_kepatuhan_dashboard`. Butuh migrasi `20261203020000` (dipasang di Jala-Mutu 2026-12-03) |
| `SCHEDULE_RPC` | Jadwal & Pengingat (kalender notifikasi) lewat `GET /jadwal` dan RPC `baca_jadwal_saya`: tanggal verval, termin, koreksi, kalibrasi dan penerimaan akhir, termasuk yang sudah selesai. Butuh migrasi `20261203070000` (dipasang di Jala-Mutu 2026-12-03) |
| `P1_CONTRACT_DETAILS_ENABLED` | Durasi kontrak dalam hari kalender pada `PATCH /paket/:id`. Butuh `proposals/p1-contract-details-candidate.sql` (belum dipasang di Jala-Mutu). Biarkan `false` |
| `P1_MASTER_MANUAL_ENABLED` | Alat dan personel manual oleh Admin: `GET/POST/PATCH /admin/data-master/manual`; juga butuh `ADMIN_MASTER_READ_RPC`. Butuh `proposals/p1-manual-master-candidate.sql` (belum dipasang). Biarkan `false` |
| `P1_ASSIGNMENT_MASTER_IDS_ENABLED` | Penugasan alat dan personel Tahap 1 berdasarkan ID master: `GET /paket/:id/kalibrasi-r28/opsi-master`. Butuh `proposals/p1-assignment-master-ids-candidate.sql` setelah SQL master manual (belum dipasang). Biarkan `false` |
| `P1_WORK_OBJECTS_ENABLED` | Objek pekerjaan per lokasi: `/paket/:id/objek-pekerjaan`. Butuh `proposals/p1-work-objects-candidate.sql` setelah SQL master manual dan penugasan (belum dipasang). Biarkan `false` |
| `P1_LOCAL_QA` | Hanya uji lokal: backend menolak menyala kecuali Supabase di `127.0.0.1:54321` dan `PORT=5001`. Biarkan `false` |

Di frontend, `VITE_ADMIN_ROLE_MUTATIONS_ENABLED` menampilkan aksi ubah peran.

### Mode demo

Mode demo dimatikan (2026-12-03): `?testRoles=1` tidak berfungsi. Hanya `VITE_ENABLE_ROLE_TESTING=true` di `npm run dev` (untuk skrip uji lama). Mode ini melewati login dan memakai paket demo `PAKET-DEMO-00x` yang disimpan di browser. Tidak ada yang dikirim ke server.

## Test

```bash
cd backend
npm run typecheck   # tsc
npm test            # build + node --test tests/*.test.mjs (Supabase di-mock)

cd frontend
npm run typecheck
npm run test:domain       # aturan workflow, adapter server, dashboard
npm run test:permissions  # vitest: matriks izin
npm run test:auth
# test:browser, test:journey, test:login, dll. = skrip Playwright (butuh app berjalan)
```

Hasil terakhir (2026-12-06): typecheck frontend lulus, test backend 361/361 + unit 43/43, `test:domain` 734/734, `test:server` 111/111, build lulus. Typecheck backend masih menemukan error tipe `req.params` lama di `stage1-r28.ts`/`stage2-r28.ts` (build tetap jalan). Rincian dan bukti uji nyata: `docs/bukti/uji-akhir.md`, serah terima: `docs/SERAH-TERIMA.md`. CI (`.github/workflows/ci.yml`) menjalankan semuanya di setiap push dan PR.

## Aturan penting

- Jangan commit `.env`. Jangan taruh secret/service-role key di frontend.
- Perubahan database dilakukan lewat migrasi SQL yang sudah direview, diuji dulu di Sandbox/branch terisolasi, baru dipasang.
- Jangan nyalakan feature gate hanya karena kodenya sudah ada. RPC-nya harus terpasang dan terverifikasi.
