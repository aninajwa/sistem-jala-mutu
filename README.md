<div align="center">

<img src="frontend/public/jala-mutu-mark.png" alt="Logo JALA MUTU" width="96">

# JALA MUTU

**Jaminan & Pengendalian Mutu Survei Jalan**

Aplikasi web untuk mengawal mutu (QA/QC) paket survei kondisi jalan dan jembatan,<br>dari persiapan sampai penerimaan akhir.

[![CI](https://github.com/aninajwa/sistem-jala-mutu/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aninajwa/sistem-jala-mutu/actions/workflows/ci.yml) ![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white) ![Express](https://img.shields.io/badge/Express-5-333333?logo=express&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white) ![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)

[**Buka aplikasi**](https://sistem-jala-mutu.vercel.app) · [Status fitur](docs/WORKFLOW_COMPLETION_STATUS.md) · [Panduan deploy](docs/DEPLOY.md)

</div>

> Server memakai paket gratis. Bila lama tidak dipakai, pembukaan pertama bisa butuh sekitar satu menit.

## Alur kerja

```mermaid
flowchart LR
  T0[0 · Persiapan] --> T1[1 · Kalibrasi] --> T2[2 · Validasi produksi] --> T3A[3A · Survei harian]
  T3A --> T3B[3B · Verval 14 hari] --> T4[4 · Gerbang RNI/LRS] --> T5[5 · Audit 1–3] --> T6[6 · Penerimaan]
```

Temuan selama alur ditangani lewat **Tindakan Perbaikan** sampai kasusnya ditutup. Acuan: KAK SKJ TA 2027 Bab 11.10.

## Peran

| Peran | Tugas utama |
|---|---|
| **Penyedia Jasa** | Membuat paket, mengisi data, dan mengajukan tiap tahap |
| **PIC Balai** | Memeriksa pengajuan, Audit Tingkat 2, dan penerimaan |
| **Direktorat** | Memantau lintas Balai dan Audit Tingkat 3 |
| **Admin** | Mengelola akun dan memantau; tidak mengubah isi alur kerja |

## Teknologi

| Bagian | Dibuat dengan | Berjalan di |
|---|---|---|
| [`frontend/`](frontend) | React 19, Vite 7, Tailwind 4 | Vercel |
| [`backend/`](backend) | Express 5, TypeScript, Zod | Render |
| Database, login, berkas | PostgreSQL, Auth, Storage | Supabase |

Backend memanggil Supabase dengan token pengguna dan hanya lewat RPC, tanpa service-role key. Hak akses diperiksa lagi di database.

## Menjalankan di komputer sendiri

Butuh **Node.js 22** atau lebih baru.

**1. Backend** · `http://localhost:5000`

```bash
cp "backend/.env copy.example" backend/.env   # isi SUPABASE_PUBLISHABLE_KEY
cd backend
npm install
npm run dev
```

**2. Frontend** · `http://localhost:5173` (terminal kedua)

```bash
cp frontend/.env.example frontend/.env        # isi URL dan publishable key Supabase
cd frontend
npm install
npm run dev
```

> [!WARNING]
> Versi lokal memakai database bersama yang sama dengan versi online. Data yang disimpan dari lokal ikut berubah di sana.

## Pengujian

```bash
cd backend  && npm run typecheck && npm test
cd frontend && npm run typecheck && npm run test:domain && npm run test:permissions && npm run test:server
```

Jalankan tiap baris dari folder utama repo. GitHub Actions menjalankan tes yang sama di setiap pull request.

## Aturan kontribusi

- Kerjakan di branch `backend`, lalu masuk ke `main` lewat pull request. Perubahan di `main` langsung online.
- Jangan commit `.env` atau kunci rahasia.
- Perubahan database lewat migrasi SQL yang sudah direview, lalu diarsipkan di [`backend/db-reference/`](backend/db-reference).

## Dokumentasi

| Dokumen | Isi |
|---|---|
| [Status fitur](docs/WORKFLOW_COMPLETION_STATUS.md) | Yang sudah jalan, hasil uji, dan yang masih terbuka |
| [Alur QA/QC](docs/alur-qaqc) | Diagram tiap tahap |
| [Panduan deploy](docs/DEPLOY.md) | Vercel, Render, dan Supabase |
| [Serah terima](docs/SERAH-TERIMA.md) | Ringkasan teknis untuk pengembang berikutnya |

<details>
<summary><b>Untuk pengembang: feature gate backend</b></summary>

<br>

Gate bersifat fail-closed: fitur hanya aktif bila nilainya `true`, selain itu endpoint-nya mengembalikan 503. Nyalakan gate hanya setelah migrasinya terpasang.

Setelah `git pull`, gate baru tidak masuk otomatis ke `.env`. Perintah ini menampilkan baris yang belum ada:

```powershell
cd backend; Compare-Object (Get-Content '.env copy.example' | Where-Object { $_ -match '^[A-Z]' } | ForEach-Object { ($_ -split '=')[0] }) (Get-Content .env | Where-Object { $_ -match '^[A-Z]' } | ForEach-Object { ($_ -split '=')[0] }) | Where-Object SideIndicator -eq '<='
```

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
| `P1_CONTRACT_DETAILS_ENABLED` | Durasi kontrak dalam hari kalender pada `PATCH /paket/:id`. SQL terpasang 2026-12-16 (`db-reference/p1-contract-details-applied.sql`). Menyala di Render sejak 2026-12-17 |
| `P1_MASTER_MANUAL_ENABLED` | Alat dan personel manual oleh Admin: `GET/POST/PATCH /admin/data-master/manual`; juga butuh `ADMIN_MASTER_READ_RPC`. SQL terpasang 2026-12-16 (`db-reference/p1-manual-master-applied.sql`). Menyala di Render |
| `P1_ASSIGNMENT_MASTER_IDS_ENABLED` | Penugasan alat dan personel Tahap 1 berdasarkan ID master: `GET /paket/:id/kalibrasi-r28/opsi-master`. SQL terpasang 2026-12-16 (`db-reference/p1-assignment-master-ids-applied.sql`). Menyala di Render, bersama `P1_MASTER_MANUAL_ENABLED`. Bila `false`, nomor seri yang sudah tercatat ditolak 409 |
| `P1_WORK_OBJECTS_ENABLED` | Objek pekerjaan per lokasi: `/paket/:id/objek-pekerjaan`. SQL terpasang 2026-12-16 (`db-reference/p1-work-objects-applied.sql`). Menyala di Render dan **harus** `true`: bila `false`, kegiatan harian baru ditolak |
| `IMPOR_CSV_R28_RPC` | Impor CSV per paket: `GET/POST /paket/:id/impor-csv-r28` (cek dulu, lalu simpan seluruh berkas atau tidak sama sekali). SQL terpasang 2026-12-16 (`db-reference/r28-2-impor-csv-applied.sql`). Menyala di server online sejak 2026-12-22 |
| `BUKTI_BA_R28_RPC` | Riwayat bukti BA per kegiatan atau penerimaan: `GET/POST /paket/:id/bukti-ba` (dicatat PIC Balai, hanya bertambah). SQL terpasang 2026-12-16 (`db-reference/r28-3-bukti-dan-celah-applied.sql`). Menyala di server online sejak 2026-12-22. `versi` opsional pada `PUT /paket/:id/lampiran-tautan` memakai gate yang sama (503 selama `false`) |
| `STAGE6_R28_FORMULIR_RPC` | Formulir Berita Acara Penerimaan Data Lendutan: `GET /paket/:id/tahap6-r28/formulir/LENDUTAN`, `PUT …/:formulirId`, `DELETE …/:formulirId?versi=`. Satu paket boleh punya beberapa formulir (UUID dari pengirim). Ditulis PIC Balai, draf boleh sebagian, terkunci setelah paket diterima. Server melaporkan kelengkapan dan belum menahan penerimaan. Butuh SQL `r28-9-formulir-lendutan` (terpasang 2026-12-17, `db-reference/r28-9-formulir-lendutan-applied.sql`). Menyala di server online sejak 2026-12-22 |
| `RIWAYAT_LAMPIRAN_R28_RPC` | Berkas lampiran yang diganti atau dihapus, baca saja: `GET /paket/:id/lampiran/riwayat?kunci=`, `GET /paket/:id/lampiran/riwayat/:lampiranId/berkas`. Juga butuh `LAMPIRAN_R28_RPC` dan SQL `r28-10-pengaman-bukti` (terpasang 2026-12-17, `db-reference/r28-10-pengaman-bukti-applied.sql`). Menyala di server online sejak 2026-12-22 |
| `JATUH_TEMPO_R28_RPC` | Pengingat jatuh tempo dari jadwal R28 (periode 3B, tindakan perbaikan, kalibrasi): `GET /jatuh-tempo`, sesuai paket yang boleh dilihat pengguna. Butuh SQL `r28-11-jatuh-tempo` (terpasang 2026-12-17, `db-reference/r28-11-jatuh-tempo-applied.sql`). Menyala di server online sejak 2026-12-22 |
| `P1_LOCAL_QA` | Hanya uji lokal: backend menolak menyala kecuali Supabase di `127.0.0.1:54321` dan `PORT=5001`. Biarkan `false` |

Di frontend, `VITE_ADMIN_ROLE_MUTATIONS_ENABLED` menampilkan aksi ubah peran.

</details>
