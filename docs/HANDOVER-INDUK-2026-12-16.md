# Handover induk: rekonsiliasi backend (16 Desember 2026)

> Digantikan oleh `HANDOVER-INDUK-2026-12-17.md`. Berkas ini disimpan untuk rincian bukti uji lama.

Untuk Peserta B (Dirah), Anin, dan Afeeq. Dokumen ini menggantikan daftar kebutuhan di handover P1–P7 untuk urusan backend.

**Kesimpulan:** backend belum dapat disebut selesai. Alur Tahap 0–6 berjalan dan tersimpan, semua SQL yang disetujui sudah terpasang, dan kode sudah online (PR 18). Tetapi beberapa layar belum tersambung (bagian 5), alur delapan survei belum diuji lewat layar, dan beberapa aturan menunggu mentor (bagian 6).

Arti status: **Online** = ada di `main` dan terpasang di database. **Di database** = SQL terpasang 16 Desember; aturan tanpa gate langsung berlaku, fitur ber-gate mati kecuali disebut menyala. **Siap pasang** = kode atau SQL selesai dan lulus uji lokal, belum dipasang. **Sebagian** = ada yang kurang. **Menunggu** = butuh keputusan atau data.

## 1. Matriks rekonsiliasi

| Kebutuhan | Keadaan sekarang | Status | Langkah berikutnya |
|---|---|---|---|
| **1. Data Master dan paket** | | | |
| Katalog jalan, jembatan, lereng, titik referensi | Terpasang (migrasi `20261215125407`) | Online | Data resmi dari mentor |
| Alat dan personel manual, status aktif | `p1-manual-master`, route dan layar ada, gate menyala | Online | – |
| Pilih alat dan personel dengan ID | `p1-assignment-master-ids`, route dan layar ada, gate menyala. API diuji online | Online | Uji lewat layar |
| Durasi kontrak dalam hari kalender | `p1-contract-details`, route dan layar ada | Di database | Nyalakan gate di Render |
| Objek pekerjaan per ruas dan jenis survei | `p1-work-objects`, route dan layar ada, gate menyala. API diuji online | Online | PIC Balai mengisi objek tiap paket; uji lewat layar |
| Semester pada lokasi paket | PIC Balai dapat memilih Semester 1, 2, atau tanpa semester untuk paket baru (`semester-lokasi-paket`). Diuji di Supabase | Online | – |
| Organisasi penyedia | Paket baru memakai organisasi pembuatnya. Paket dipisah per akun pembuat, bukan per organisasi | Sebagian | Tetapkan organisasi tiap akun |
| **2. Tahapan** | | | |
| Validasi teknis per jenis survei di server | Aturan server untuk 8 jenis survei di `r28-1` | Di database | Deploy pesan galat yang tepat |
| Metode PCI Manual/AI, cuaca, permukaan | Di `r28-1`. Metode PCI Tahap 1, 2, dan 3A harus sama (`r28-3`) | Di database | Deploy pesan galat yang tepat |
| Ambang uji produksi Tahap 2 | Diperiksa saat PIC menyetujui, di `r28-1` | Di database | Deploy pesan galat yang tepat |
| Kualifikasi personel dan "tidak berlaku" | Alur R28 hanya menyimpan dua centang (kualifikasi, pelatihan). Sumber yang jelas baru untuk Jembatan: checklist kalibrasi D.2 ahli minimal 2 tahun, D.5 asisten minimal 1 tahun | Sebagian | Daftar syarat per peran dari mentor (M10) |
| Foto/dokumen per sesi, objek, dan butir | Lampiran tersimpan per kunci isian. Server belum mewajibkan jumlah atau jenis bukti | Sebagian | Mentor: butir mana yang wajib berkas |
| Kelengkapan checklist | Jawaban disimpan di server. Layar mewajibkan semua butir wajib. Server menolak "Lulus" (Tahap 5) dan "Sesuai" (Tahap 4) bila checklist survei kosong, juga bila dikosongkan setelah keputusan (`r28-4`, `r28-5`). Belum per butir | Sebagian | Pemeriksaan per butir menunggu M10 |
| Verifikasi berkala 14 hari | Pengajuan, review, pengajuan ulang, dan BA di server | Online | – |
| Tahan data dan pemeriksaan ulang | Penahanan rekaman harian dari Tahap 3B ditolak layar ("belum tersambung") | Sebagian | Frontend F5 |
| Sampel audit per survei | Keaslian, ganda, dan kelengkapan sampel di `r28-1`. Persentase sampel tetap di layar | Di database | Mentor: 5% atau 10% |
| **3. Penerimaan dan termin** | | | |
| BA per termin T1–T4 dan penerimaan akhir | Server memeriksa peran dan syarat tahap | Online | – |
| Keputusan per output, periode, ruas, objek, volume | Belum ada tabel dan aturan | Menunggu | Mentor M1, M5, M7 |
| Cegah volume dihitung dua kali | Belum ada | Menunggu | Mentor M7 |
| Jadwal termin dari kontrak | Tanggal termin lama masih tetap untuk TA 2026 | Menunggu | Durasi kontrak + mentor M5 |
| Kunci dan riwayat bukti setelah diterima | Isian Tahap 1–4, lampiran, termin, dan laporan akhir terkunci untuk Penyedia. Diuji di Supabase pada paket 42 | Di database | – |
| **4. Tindakan Perbaikan dan Dokumen Mutu** | | | |
| Usulan, persetujuan PIC, pelaksanaan, uji ulang, tutup | Server, dengan versi dan riwayat | Online | – |
| Temuan yang sama tidak dibuka dua kali | Di `r28-1`, berdasarkan sumber, survei, ruas, rekaman, dan alasan. ID per butir checklist belum ada, seperti diminta P5 | Sebagian | Mentor M13: kapan dua temuan pada satu rekaman sah |
| Tujuh BA: simpan, versi, kewenangan | Tersimpan. Server memeriksa peran per jenis BA dan riwayat versi lewat `r28-1` | Di database | Deploy pesan galat yang tepat |
| Riwayat bukti BA per kegiatan | Route `bukti-ba` dan tabel ada, gate mati. Diuji di Supabase | Di database | Gate, lalu frontend F5 |
| Versi tautan lampiran | Simpanan basi ditolak 409. Diuji di Supabase | Di database | Layar mengirim `versi` |
| Tanda tangan resmi | Tidak ada. Semua BA berstatus bukan tanda tangan resmi | Menunggu | Mentor M10 |
| **5. Monitoring dan laporan** | | | |
| Kepatuhan | Dihitung layar dari data server. RPC `baca_kepatuhan_dashboard` memakai tabel lama; jangan disambungkan | Sebagian | Mentor M6, lalu satu rumus |
| Penerima dan status baca notifikasi | Status baca dan pengaturan per akun di server | Online | – |
| Eskalasi H-30, H-7, H+0 | Cron malam sukses, tetapi membaca tabel lama dan tidak menghasilkan kasus R28 | Menunggu | Mentor M9 |
| Laporan dan ekspor sama dengan data | Laporan dibuat layar dari data server | Sebagian | Uji ulang dengan data banyak jenis survei |
| Isolasi antar-Balai dan antar-Penyedia | Di Supabase, PIC Balai 2 dan Penyedia lain tidak dapat membuka atau mengubah paket 42: 37 fungsi baca, tabel, dan Storage. Diuji di database dengan akun yang disimulasikan, bukan login. Tabel `penyedia_jasa` hanya menerima **satu** organisasi (`penyedia_jasa_satu_organisasi`) | Sebagian | Login akun kedua; keputusan satu atau banyak organisasi (M12) |
| **6. CSV dan integrasi** | | | |
| Impor CSV tersimpan, cek cakupan, riwayat, cek ganda | Route dan `r28-2-impor-csv-applied.sql` selesai, gate mati | Di database | Deploy kode, nyalakan gate, lalu frontend F1 |
| CSV menjadi sesi survei | Belum, sengaja. Baris disimpan sebagai rekaman sumber | Menunggu | Mentor M8 |
| API Channel, SMD/LRS | Tidak ada endpoint. Tidak dibuat data palsu | Menunggu | Mentor M8 |

## 2. Yang dikerjakan pada sesi ini

| Pekerjaan | Berkas | Di kode | Di database | Online |
|---|---|---|---|---|
| Pesan galat R28 yang tepat (404, 409, 400). Sebelumnya sebagian menjadi "Checklist telah berubah" atau 502 | `backend/src/services/supabase.ts` | Ya | Tidak perlu | Belum |
| Impor CSV di server | `backend/src/routes/impor-csv-r28.ts`, `backend/src/lib/csv.ts` | Ya, gate mati | Ya | Belum |
| Aturan server R28 | `backend/db-reference/r28-1-aturan-server-applied.sql` | – | Ya | Ya, database sama |
| Riwayat bukti BA per kegiatan | `backend/src/routes/bukti-ba-r28.ts`, `backend/db-reference/r28-3-bukti-dan-celah-applied.sql` | Ya, gate mati | Ya | Belum |
| Versi tautan lampiran (`versi` opsional) | `backend/src/routes/lampiran-r28.ts`, SQL yang sama | Ya | Ya | Belum |
| Pilihan semester | `backend/db-reference/semester-lokasi-paket-applied.sql` | – | Ya | Ya, database sama |
| Checklist tidak boleh kosong | `backend/db-reference/r28-4-checklist-terisi-applied.sql` | – | Ya | Ya, database sama |
| Checklist tidak boleh dikosongkan setelah keputusan | `backend/db-reference/r28-5-checklist-tetap-terisi-applied.sql` | – | Ya | Ya, database sama |
| Objek pekerjaan | `backend/db-reference/p1-work-objects-applied.sql` | Ya | Ya | Ya |
| Arsip fungsi yang tidak ada di riwayat migrasi | `backend/db-reference/fungsi-di-luar-riwayat-migrasi-applied.sql` | Ya | Sudah aktif sebelumnya | – |

Folder `frontend/` tidak disentuh.

## 3. SQL

**Terpasang:** 135 migrasi, terakhir `20261217043538`. Sebelas dipasang 16 Desember dan tiga 17 Desember, semuanya setelah disetujui. Arsipnya di `backend/db-reference/*-applied.sql`.

| No | Arsip | Migrasi | Gate | Pengaruh |
|---|---|---|---|---|
| 1 | `r28-1-aturan-server` | `20261216082021` | Tidak ada, langsung berlaku | Isian yang ditolak layar kini ditolak server juga. Bukti terkunci setelah Diterima |
| 2 | `p1-stage1-fingerprint-compatibility` | `20261216082125` | Tidak ada | Persetujuan Tahap 1 tetap berlaku saat kolom baru ditambah |
| 3 | `p1-contract-details` | `20261216082129` | `P1_CONTRACT_DETAILS_ENABLED`, menyala di Render | Durasi kontrak |
| 4 | `p1-manual-master` | `20261216082258` | `P1_MASTER_MANUAL_ENABLED`, menyala di Render | Admin menambah alat dan personel |
| 5 | `r28-2-impor-csv` | `20261216082303` | `IMPOR_CSV_R28_RPC`, masih mati | Impor CSV. Layar menunggu F1 |
| 6 | `p1-assignment-master-ids` | `20261216125544` | `P1_ASSIGNMENT_MASTER_IDS_ENABLED`, menyala di Render | Pilih alat dan personel dengan ID. Lihat peringatan di bawah |
| 7 | `p1-work-objects` | `20261216134410` | `P1_WORK_OBJECTS_ENABLED`, menyala di Render | **Kegiatan harian baru wajib memakai objek** yang didaftarkan PIC Balai. Kegiatan lama tidak berubah |
| 8 | `r28-3-bukti-dan-celah` | `20261216125441` | `BUKTI_BA_R28_RPC` untuk bukti BA, masih mati; tiga aturan lain langsung berlaku | Riwayat bukti BA. Termin terkunci untuk Penyedia setelah Diterima. Tautan lampiran berversi. Metode PCI Tahap 1 = Tahap 2 |
| 9 | `semester-lokasi-paket` | `20261216130504` | Tidak ada | Paket baru dapat memilih Semester 1 atau 2 |
| 10 | `r28-4-checklist-terisi` | `20261216130508` | Tidak ada | Audit "Lulus" dan bertahap "Sesuai" ditolak bila checklist survei kosong |
| 11 | `r28-5-checklist-tetap-terisi` | `20261216132547` | Tidak ada | Checklist tidak dapat dikosongkan setelah "Lulus" atau "Sesuai". Keputusan lama tetap sah |
| 12 | `r28-6-pic-batal-valid` | `20261217042108` | Tidak ada | PIC dapat mengubah review bertahap setelah VALID; status kembali ke Draft beserta alasannya |
| 13 | `r28-7-lendutan-tanpa-checklist-bertahap` | `20261217042113` | Tidak ada | Lendutan dapat diputuskan "Sesuai" di Tahap 4. Formulir bertahapnya memang tidak ada |
| 14 | `r28-8-ajukan-ulang-setelah-ba` | `20261217043538` | Tidak ada | Rekaman harian yang berubah setelah BA 3B membuka pengajuan ulang. BA lama tetap tercatat; BA baru wajib bernomor baru |

**Pengaruh nomor 6 selama gate mati:** menambah alat baru tetap bisa. Memasukkan ulang nomor seri yang sudah tercatat kini ditolak 409 ("Nomor seri sudah tercatat; gunakan ID referensi alat"); sebelumnya terbentuk data ganda. Kode yang online sudah mendukung ID, jadi cukup nyalakan `P1_ASSIGNMENT_MASTER_IDS_ENABLED` dan `P1_MASTER_MANUAL_ENABLED` di Render.

**Backend lokal** memakai database yang sama. Pastikan `backend/.env` berisi `P1_WORK_OBJECTS_ENABLED=true`, `P1_ASSIGNMENT_MASTER_IDS_ENABLED=true`, dan `P1_MASTER_MANUAL_ENABLED=true`. Tanpa yang pertama, kegiatan harian baru ditolak.

**Belum dipasang:** tidak ada yang menunggu.

**Jangan dipasang:** `p1-catalog-organization-candidate.sql`. Katalognya sudah terpasang, dan aturan organisasinya akan menghalangi Penyedia membuat paket karena akun belum punya organisasi.

## 4. Bukti uji

| Uji | Hasil |
|---|---|
| `cd backend && npm test` | 393 dari 393 dan 52 dari 52 lulus |
| `npm run typecheck` (backend) | 0 galat |
| Aturan `r28-1` (terima dan tolak; 8 jenis survei, audit, 7 BA, kunci bukti, koreksi) | 115 dari 115 |
| Impor CSV tanpa dan dengan kandidat P1 (10.000 baris, dua Balai, dua Penyedia) | 21 dari 21 dan 37 dari 37 |
| Alur Tahap 1–6 sampai Diterima, 8 jenis survei dalam satu paket, dengan `r28-1` dan `r28-2` | 73 dari 73 |
| Alur yang sama ditambah kandidat P1 nomor 2, 3, 4, 6, 7 | 82 dari 82 |
| Semua kandidat dipasang di atas paket yang sudah Diterima: persetujuan dan data tetap sama | 77 dari 77 |

| Alur Tahap 1–6, koreksi, dan `r28-3` (tanpa kandidat 6 dan 7) | 123 dari 123 |
| Alur yang sama dengan kandidat 6 dan 7 | 132 dari 132 |
| Alur yang sama dengan 6, 8, 9, dan 10 | 127 dari 127 |
| Alur yang sama ditambah 11 | 129 dari 129 |
| Semester: pilihan, simpan, ganda, peran, paket diterima tetap terkunci | 10 dari 10 |

Uji SQL berjalan di salinan lokal (PGlite) yang dibangun dari 121 migrasi. Definisi fungsi, hak akses, dan constraint salinan itu sama dengan Supabase. Uji memanggil RPC asli, bukan layar. Skrip ujinya tidak ada di repo.

Setelah pemasangan, di Supabase:

| Uji | Hasil |
|---|---|
| Isi fungsi yang dipasang dibanding berkas | Sama semua |
| Persetujuan Tahap 1, rekaman harian, audit, penerimaan, BA, dan koreksi sebelum dan sesudah | Tidak berubah |
| API lokal dengan akun empat peran: baca tahap, periksa CSV, penolakan peran, versi basi, master manual | 45 dari 45 |
| Aturan di database, semua dibatalkan: lampiran paket 35 terkunci, paket 41 terbuka, koordinat salah dan temuan ganda ditolak, 24 rekaman lama tetap sah | Sesuai |

**Alur penuh di Supabase (16 Desember, paket 42 "UJI PENUH 8 SURVEI 16 DES (SIMULASI)"):** satu paket baru, delapan jenis survei, empat peran, lewat API lokal. `r28-3` belum terpasang saat uji ini. Checklist audit dan bertahap dikirim kosong dan diterima; dari situ celah nomor 10 ditemukan.

| Bagian | Yang diuji | Hasil |
|---|---|---|
| Tahap 0 | Buat paket, 8 ruas, kontrak, dua PDF, 25 butir, revisi, ajukan ulang, setuju, kunci | Lulus setelah skrip diperbaiki¹ |
| Tahap 1–2 | 8 penugasan dan checklist, 32 pemeriksaan PIC, ketidaksesuaian dan tanggapan, IRI R² 0,90 ditolak, revisi, setuju | 72 dari 72 |
| Tahap 3A–3B | 8 kegiatan, aturan cuaca/permukaan/koordinat, lampiran, impor CSV tersimpan, periode 14 hari | 31 dari 31 |
| Tahap 4–5 dan 7 BA | Temuan bertahap, VALID, audit 1–3, revisi BA, riwayat BA tidak dapat dihapus | 39 dari 39 |
| Tahap 6, koreksi, baca ulang | Tolak, terima, kunci; koreksi ditolak, gagal uji ulang, lulus, ditutup; diterima kembali; baca ulang empat peran | 103 dari 103 |
| Server online | Paket 42 dibaca ulang empat peran lewat Render | 41 dari 41 |
| Status baca notifikasi | Tersimpan, terbaca lagi, tidak terlihat akun lain | Lulus |

¹ Putaran pertama gagal karena skrip uji: semester diisi (lihat matriks) dan nomor dokumen salah dibaca. Putaran kedua berisi 3 "gagal" karena catatan putaran pertama masih tersimpan. Penolakan "Tidak Berlaku" tanpa alasan terbukti pada putaran pertama.

**Setelah SQL nomor 6 dan 8 terpasang (Supabase, API lokal):**

| Uji | Hasil |
|---|---|
| Isi fungsi yang terpasang dibanding berkas | Sama semua |
| Bukti BA (peran, versi, satuan, koreksi, baca ulang), kunci termin, tautan berversi, hak master, paket 42 | 32 dari 32 |
| Penugasan dengan ID, nomor seri ganda, ID asing, metode PCI berbeda (dibatalkan setelah uji) | Sesuai |
| PIC Balai 2 dan Penyedia lain terhadap paket 42 (dibatalkan setelah uji) | Semua tertutup |
| Semester di paket 43 lewat API: pilihan, simpan 1 dan 2, ganda, peran, paket diterima terkunci | 9 dari 9 |
| Checklist kosong ditolak, checklist berisi (paket 33 dan 35) diterima (dibatalkan setelah uji) | Sesuai |
| Checklist dikosongkan setelah keputusan ditolak (paket 33 dan 35); simpan ulang tanpa perubahan tetap diterima (paket 33, 35, 42) (dibatalkan setelah uji) | Sesuai |
| Durasi kontrak tersimpan, terbaca PIC, konflik versi, peran (paket 43) | Lulus |
| Master manual: tambah, nomor seri ganda, nonaktif, konflik versi, hilang dari pilihan | Lulus |

**Online setelah PR 18 (Render, 16 Desember):**

| Uji | Hasil |
|---|---|
| Data Master manual dan pilihan ID: Admin, Penyedia, PIC | 7 dari 7 |
| Objek pekerjaan di paket 41: daftar, ganda, varian salah, kegiatan tanpa objek, kegiatan dengan objek, kunci identitas, empat peran, kegiatan lama | 18 dari 18 |
| Semua SQL bersama di salinan lokal, alur penuh | 138 dari 138 |

Sisa data uji di Supabase: satu objek dan satu kegiatan harian di paket 41, paket 43 "UJI DURASI DAN MASTER 16 DES (SIMULASI)" dengan dua lokasi, alat 33 dan personel 27 (nonaktif), 11 bukti BA dan satu tautan uji di paket 42.

**Alur penuh lewat layar (17 Desember, paket 44 "UJI LAYAR 8 SURVEI 16 DES (SIMULASI)"):** delapan jenis survei, empat peran, Tahap 0 sampai penerimaan. Frontend dan backend lokal, database Supabase. Skripnya tidak ada di repo.

| Bagian | Hasil |
|---|---|
| Tahap 0–3B, Tindakan Perbaikan, BA 3B | Selesai lewat layar |
| Tahap 4: 7 formulir bertahap, 8 keputusan "Sesuai", VALID, PIC membatalkan VALID dengan mengubah formulir | Selesai lewat layar |
| Rekaman susulan setelah BA 3B, pengajuan ulang, BA baru | Selesai lewat layar, sesudah SQL nomor 14 |
| Audit tingkat 1, 2, 3 (152, 9, dan 8 unit sampel; 8 formulir tiap tingkat) | Lulus ketiganya |
| Tahap 6: 8 penyerahan, Semester II, T1–T4, laporan akhir | Selesai lewat layar |
| Keputusan "Diterima" | **Tertahan di layar oleh F7.** Tersimpan di server (`BA-LAYAR/44/T6/001`) hanya setelah kunci PCI yang benar ditiru di browser uji |
| Baca ulang kedelapan tahap: Penyedia, PIC, Direktorat, Admin | Terbuka |
| PIC mengunduh dokumen Tahap 0 | Lulus |
| `npm test` backend, 17 Desember | 393 dari 393 dan 53 dari 53 |

Dua perbaikan kode backend dari uji ini online sejak PR 20 (17 Desember): V&V Internal Lendutan dibaca dari lampiran saat 3B diserahkan (`stage3b-r28.ts`; dulu selalu 409), dan batas kiriman 512 KB untuk 3B, Tahap 4, dan BA (`app.ts`; dulu 100 KB).

**Belum diuji:**

- Alur penuh lewat layar di versi **online**. Paket 44 memakai frontend dan backend lokal.
- Paket dengan PCI sampai "Diterima" tanpa tiruan di browser (menunggu F7).
- Online, penulisan diuji sebagai Penyedia dan PIC Balai; belum sebagai Direktorat dan Admin.
- Dua Balai dan dua Penyedia dengan login sungguhan.

**Galat lama:**

- `22P02` pada Tahap 6: penyebabnya ditemukan. Teks `'terms'` dibaca sebagai array. Log terakhir 16 Desember 03:31 UTC; perbaikannya (`20261216034327`) terpasang 03:43 UTC. Sesudah itu tidak muncul lagi, termasuk saat jalur yang sama diuji di paket 42.
- 500 `simpan_penyerahan_r28` (6 Desember): paling mungkin penolakan aturan biasa. PostgREST menjawab HTTP 500 untuk kode `55000`; backend mengubahnya menjadi 409. Log hari itu tidak diperiksa.
- Batas waktu database (`57014`) tiga kali pada 16 Desember, 02:11–02:55 UTC, di pembacaan ringan. Penyebabnya belum diketahui. Tidak terulang selama uji paket 42.

**Sumber yang sudah dibaca:** P4-FINAL-PEMETAAN-BUTIR.csv (5.113 baris: 1.925 wajib, 1.547 kondisional, 1.226 opsional, 415 teks; diperiksa lewat rekap, bukan satu per satu), P5-QA-TERARAH, dan P5-REVISI. `docs/p5/04` dibaca pada bagian KAK 2026, KAK 2025, dan Draft PP; formulir checklist dan contoh BA di dalamnya dicari lewat kata kunci angka, batas, sampel, dan termin. Berkas itu ekstrak, bukan dokumen asli utuh, jadi KAK, PP, dan flowchart asli tetap perlu dibaca ahli.

**Yang didapat dari pembacaan itu:** kelengkapan checklist tidak dijaga server (nomor 10), syarat pengalaman personel Jembatan, ID temuan per butir (M13), dan batas waktu semester: KAK 2026 menulis minggu ke-3 Mei untuk Semester I dan minggu ke-4 November untuk Semester II, yang hanya berisi IRI (M5).

## 5. Kebutuhan frontend

Semua respons memakai `{ data }` atau `{ error }`. Tampilkan `error` apa adanya. 409 berarti data berubah atau terkunci: muat ulang, jangan kirim ulang otomatis.

### F1. Impor CSV ke server
- **Masalah:** `SurveyCsvPanel.tsx` memeriksa di browser saja. Riwayat hilang saat halaman ditutup.
- **API:** `GET /paket/:id/impor-csv-r28` (riwayat) dan `POST /paket/:id/impor-csv-r28`.
- **Kirim:** `{ nama_file, isi, kolom: { paket_id, balai_id, ruas_id, jenis_survei_id, semester?, objek_id? }, simpan }`. `isi` adalah teks CSV. `kolom` adalah nomor kolom mulai 0.
- **Terima:** `{ disimpan, impor_id, jumlah_baris, jumlah_bermasalah, masalah: [{ baris, masalah: [teks] }] }`. Rincian maksimal 500 baris; jumlahnya selalu lengkap.
- **Kode:** 200 hasil cek, 201 tersimpan, 422 tidak disimpan karena ada masalah, 409 berkas sama sudah diimpor, 503 gate mati.
- **Validasi:** `.csv` UTF-8, 2 MB, 10.000 baris, 128 kolom. Disimpan seluruhnya atau tidak sama sekali.
- **Hak akses:** Penyedia paket mengimpor. Balai, Direktorat, dan Admin hanya membaca riwayat.
- **Berhasil bila:** riwayat tetap ada setelah refresh dan berkas sama ditolak. Jangan tulis "menjadi data survei".

### F2. Riwayat Tindakan Perbaikan gagal dimuat
- **Masalah:** `serverCorrections.ts` mengubah kegagalan menjadi daftar kosong, jadi terlihat seperti tidak ada riwayat.
- **API:** `GET /paket/:id/koreksi-r28/riwayat`. Respons: daftar `{ kasus_id, waktu, peran, ajuan, sebelum, sesudah }`.
- **Hak akses:** semua peran paket, baca saja.
- **Berhasil bila:** "Riwayat gagal dimuat" berbeda dari "Belum ada riwayat", dengan tombol coba lagi.

### F3. Bukti setelah paket diterima (SQL nomor 1 sudah berlaku)
- **Masalah:** tombol ganti dan lepas lampiran masih terlihat setelah Diterima.
- **API:** route lampiran R28 yang ada. Server menjawab 409 "Paket sudah diterima. Bukti hanya dapat diganti lewat tindakan perbaikan."
- **Hak akses:** Penyedia tidak dapat menambah, mengganti, atau melepas. Balai dapat menambah, tetapi tidak mengganti atau melepas. Terbuka lagi bila kasus Disetujui atau Dilaksanakan; bukti milik kasus terbuka tetap dapat diunggah.
- **Berhasil bila:** tombol mati dengan alasan, dan pesan 409 tampil bila tetap dicoba.

### F4. Objek pekerjaan (SQL nomor 7 sudah berlaku)
- **Masalah:** kegiatan baru ditolak bila Balai belum mendaftarkan objek.
- **API:** `GET/POST /paket/:id/objek-pekerjaan`, `PATCH /paket/:id/objek-pekerjaan/:objekId`. Survei harian mengirim `locationId` dan `objectId` di `data`.
- **Validasi:** `technicalData.assetId` sama dengan referensi objek dan variannya cocok (misalnya Kelas 1, Manual, FWD).
- **Hak akses:** PIC Balai paket menulis; peran paket lain membaca.
- **Berhasil bila:** layar survei harian menjelaskan "Balai perlu mendaftarkan objek" saat daftarnya kosong.

### F5. Aksi yang masih ditolak layar
| Aksi | Berkas | Keadaan server |
|---|---|---|
| Tahan rekaman dari Tahap 3B | `serverStage3Periodic.ts:111` | Tersedia: simpan periode (`heldRecordIds`), lalu ubah tiap rekaman lewat `PUT /paket/:id/tahap3a-r28/:sesiId` dengan versinya |
| Hapus kegiatan harian | `serverStage3Daily.ts:61` | Tidak ada. Usul: sembunyikan tombolnya; data dipertahankan untuk jejak |
| Hapus penugasan alat | `serverCalibration.ts:81` | Tidak ada. Usul sama |
| Usulan akun | `AuditPage.tsx:337` | Tidak ada. Perlu keputusan siapa yang membuat akun |
| Bukti per kegiatan pada BA | `ba/scopedEvidence.ts` (`baScopedEvidence`) | SQL terpasang, menunggu gate: `GET/POST /paket/:id/bukti-ba`, kontrak di bawah |

**Kontrak `bukti-ba`:**
- **Kirim:** `{ versi, data: { kind, survey, activityRef atau acceptanceScope, reference, recordIds, note, decision?, volume?, unit?, bridgeLength?, correctionReason? } }`. Jawaban 201.
- **Server mengisi sendiri** salinan rekaman harian, waktu, dan pencatat.
- **Hak akses:** PIC Balai mencatat; peran paket lain membaca. Revisi menambah riwayat, tidak menimpa.
- **Kode:** 409 versi berubah, 503 gate mati.

**Tautan lampiran:** `GET /paket/:id/lampiran` memberi `versi`; kirim kembali pada `PUT …/lampiran-tautan`. Tanpa `versi`, perilaku lama tetap berlaku.

Untuk setiap aksi: berhasil bila data tetap ada setelah refresh, atau tombolnya tidak tampil. Hak akses mengikuti menu R28 yang sekarang.

### F6. Kepatuhan
- **Masalah:** angka dihitung di `complianceMetrics.ts`, jadi tidak ada satu sumber resmi.
- **API:** belum ada. Kontrak dibuat setelah rumus M6 diputuskan. Jangan memakai `GET /kepatuhan` yang membaca tabel lama.
- **Berhasil bila:** dashboard, peringkat, dan ekspor menampilkan angka yang sama.

### F7. Penerimaan akhir tertahan untuk paket dengan PCI (paling mendesak)
- **Masalah:** tombol "Diterima" selalu ditolak: "PCI: isian kalibrasi belum lengkap", walau jawabannya lengkap di server.
- **Penyebab:** `serverStage1Review.ts:57` menyimpan jawaban dengan `pciCalibrationFormKey` (akhiran `:pci-confirmed-v1`). `workflowReconciliation.ts` memeriksanya lewat `sourceInspectionStatus`, yang membaca kunci tanpa akhiran itu.
- **Usul:** pada mode server, kirim `submittedCalibrationAnswers(state,type)` dan metode PCI yang diajukan ke `sourceInspectionStatus`, seperti di `reviewReadiness.ts`.
- **Berhasil bila:** paket dengan PCI dapat disimpan "Diterima" tanpa peringatan itu.

### F8. Formulir penerimaan Lendutan hanya ada di browser PIC
- **Masalah:** layar menulis "Isian tersimpan", tetapi tidak ada kiriman ke server. Di browser lain formulirnya kosong, dan paket yang sudah Diterima tetap meminta pemeriksaan formulir.
- **Server:** belum ada tempat khusus untuk jawaban ini. Bentuknya perlu disepakati bersama.
- **Berhasil bila:** jawaban terbaca dari perangkat lain setelah refresh.

### F9. Temuan layar lain
| Temuan | Berkas |
|---|---|
| Penyerahan Tahap 6 berikutnya sering ditolak "Riwayat penyerahan berubah" walau hanya satu pengguna; klik kedua berhasil. Daftar di layar tidak sama dengan bacaan server terbaru | `stage6HandoverStore.ts:24` |
| PIC tidak dapat menarik VALID lewat pilihan keputusan; mengubah isi formulir bisa | `workflowMutationPermissions.ts` |
| Jawaban 3B dikirim sebelum syaratnya lengkap, muncul pesan 409 | `serverStage3Periodic.ts` |
| Simpanan terasa lambat: median sekitar 2 detik, terlama sekitar 8 detik (jaringan lokal ke Supabase) | – |

## 6. Hambatan luar dan pertanyaan untuk mentor

| No | Pertanyaan |
|---|---|
| M1 | Apakah penerimaan parsial dilakukan sebelum atau sesudah audit Direktorat? KAK 2026 bagian 11.10.5 dan flowchart 03c berbeda. |
| M2 | Deviasi panjang LRS tepat 30 m: lolos atau tidak? |
| M3 | Sampel audit Lendutan 5% (formulir T31) atau 10% (KAK)? |
| M4 | Formulir IRI 14 hari menulis "min 5%", KAK "maks 5%". Mana yang benar? |
| M5 | Format jadwal dan termin kontrak seperti apa, dan siapa yang boleh mengubahnya? Semester I minggu pertama (KAK) atau kedua Juni (PP)? |
| M6 | Apa rumus peringkat kepatuhan: komponen, bobot, dan aturan nilai sama? |
| M7 | Apa satuan volume, identitas objek, dan aturan tumpang tindih tiap survei? Bagaimana volume dihitung selama koreksi? |
| M8 | Apakah sumber resmi CSV atau API Channel? Kami perlu template kolom, kode master, geometri, data 2025, dan akses SMD/LRS. |
| M9 | Saat H+0, apakah kasus koreksi dibuka otomatis, dan atas nama siapa? |
| M10 | Butir checklist mana yang wajib berkas, apa syarat kualifikasi tiap peran, dan apakah BA memerlukan tanda tangan elektronik resmi? |
| M11 | Apakah gerbang RNI/LRS berlaku untuk survei yang tidak masuk SMD? Apa output jembatan khusus dan SMKK? |
| M12 | Apakah sistem dipakai lebih dari satu perusahaan penyedia? Database sekarang hanya menerima satu organisasi. |
| M13 | Bolehkah dua temuan berbeda pada satu rekaman dibuka bersamaan, dan apa identitas resmi satu temuan (butir, objek, periode)? |
| M14 | BA 3B tertahan bila jembatan pada periode itu hanya berjenis Inventarisasi. Apakah itu memang aturannya? |

## 7. Branch dan deploy

- `main` = `b85607e` (PR 20, 17 Desember). Render dan Vercel sudah memakai versi itu.
- `P1_CONTRACT_DETAILS_ENABLED` menyala di Render sejak 17 Desember. Simpan, muat ulang, dan baca sebagai PIC lulus di layar online (paket 43).
- Vercel dan Render mengikuti `main`. Keduanya menjawab 200 pada 16 Desember. Lokal dan online memakai database yang sama.
- Publikasi: commit di `backend`, PR ke `main`, lalu ubah gate di Render sesuai bagian 3.
- Batal pasang `r28-1` dan `r28-2`: langkahnya ada di baris awal tiap berkas.

## 8. Menjalankan dan menguji

1. Backend: salin `backend/.env copy.example` menjadi `backend/.env`, isi URL dan kunci publik Supabase, lalu `npm install`, `npm run build`, dan `node --env-file=.env dist/index.mjs`.
2. Frontend: `npm install`, lalu `npm run dev` di `frontend/`.
3. Uji: `npm test` dan `npm run typecheck` di `backend/`; `npm run typecheck`, `test:domain`, dan `test:server` di `frontend/`.
4. Uji berikutnya: alur delapan jenis survei lewat layar, lalu dua Balai dan dua Penyedia. Akun kedua dibuat pemilik proyek. Kata sandi tidak ditulis di berkas.
