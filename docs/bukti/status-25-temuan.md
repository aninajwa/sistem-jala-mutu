# Status 25 temuan — Matriks Penyelarasan R28 ↔ Integrasi (069cb27)

Sumber temuan: `JALA-MATRIKS-PENYELARASAN-R28-INTEGRASI-069cb27.xlsx`. Status ini ditulis dari kode cabang `integrasi-backend` (2026-12-06) dan dari bukti di `docs/bukti/`.

Catatan umum: sejak commit `d42739b`, UI adalah R28 (Dirah) apa adanya. Layar lama `Server*Workspace` / `ServerDocuments` / `ServerMasterPage` yang dirujuk beberapa temuan sudah tidak dipakai. Setiap layar R28 disambungkan ke tabel dan RPC `*_r28` miliknya sendiri (`/paket/:id/tahap{0..6}-r28`, `koreksi-r28`, `ba-r28`, `lampiran-r28`, `notifikasi-r28`). Karena itu temuan tentang kontrak lama (`atribut_detail`, `siklus-verval`, `audit/:tingkat`) diselesaikan dengan kontrak R28 baru, bukan dengan memperluas schema lama.

Arti status:

| Status | Arti |
|---|---|
| **Selesai teruji** | Disambungkan dan diuji di browser atau backend nyata. |
| **Selesai** | Disambungkan; diuji unit/kontrak. |
| **Sebagian** | Ada bagian yang belum. |
| **Keterbatasan eksternal** | Butuh sistem atau keputusan di luar proyek. |

| # | Prio | Modul | Temuan | Status | Bukti / catatan |
|---|---|---|---|---|---|
| 1 | P0 | Paket dan SPMK | Buat draft oleh Penyedia | Keterbatasan eksternal | Paket uji dibuat dari data master. Lingkup ditambah lewat pindaan yang direview PIC (`package-scope-amendment`; paket 14 → 8 jenis). Pembuatan paket dari SMD menunggu API/keputusan pemilik. Penyedia hanya melihat paket penugasannya (BE test scope, RLS). |
| 2 | P0 | Tahap 0 | Empat langkah R28 vs persiapan server | Selesai teruji | `frontend/scripts/uji/tahap0.ts`: isi, simpan, ajukan; ditolak saat kurang; PIC kembalikan; ajukan ulang; setujui. Penutupan koreksi mengembalikan Tahap 0 ke PERLU_REVISI (migration 20261206040000). |
| 3 | P0 | Tahap 1 | Panel kalibrasi/personel | Selesai teruji | `tahap1.ts` dan `semua.ts`: alat dan personel dipilih dari referensi; sertifikat PDF disimpan di Storage; review PIC per subjek mengendalikan Tahap 2. |
| 4 | P0 | Tahap 2 | Rater ID dan uji coba | Selesai teruji | `formdinamis.ts`: 10 varian produksi untuk 8 jenis survei disimpan dan dibaca ulang (paket 14). Key di luar daftar RPC `simpan_produksi_r28` ditolak server. Rater dipilih dari anggota tim. |
| 5 | P0 | Tahap 3A detail | Form tidak mengirim atribut_detail | Selesai | Form dinamis R28 disimpan utuh di `stage3_r28_harian.data` (commit 7c8fdbe). 18 varian harian cocok dengan checklist (sheet Form dinamis), tetapi belum disimpan per varian di backend nyata. |
| 6 | P0 | Tahap 3A sesi dan bukti | Field sesi terbatas | Selesai teruji | Waktu, cuaca, ruas, alat, operator, gangguan, QC dan bukti ada di data R28. Lampiran disimpan di Storage (`lampiran-r28`). Tidak memakai local fallback saat login (CLAUDE.md, `serverWorkflow`). |
| 7 | P0 | Pemeriksaan harian alat | Gate prototype | Selesai | Gate lama `pemeriksaan-harian-alat` tetap mati. Checklist harian R28 disimpan bersama rekaman harian; butirnya mengikuti checklist sumber (hash cocok, sheet Checklist sumber). |
| 8 | P0 | Tahap 3B teknis | Ulangan numerik strict | Selesai teruji | `simpan_verval_r28` menyimpan checklist, bukti, keputusan per survei, objek dan rekaman ditahan. `test:verval-ui`, `serverStage3Periodic.test` (Tahan data). |
| 9 | P0 | Tahap 3B kelengkapan | Submit hanya versi + nomor BA | Selesai teruji | Kelengkapan per survei dan data ditahan diperiksa sebelum BA. Perubahan rekaman setelah BA menandai periode perlu review ulang (trigger `harian_r28_tandai_review`, migration 20261206050000). Riwayat ada di `audit_trail`. |
| 10 | P0 | Tahap 4 | Status VALID dikirim dari endpoint | Keterbatasan eksternal | VALID, SMD dan LRS dicatat manual oleh Penyedia dengan bukti dan diberi label manual (commit af8df9d). Tidak ada API VALID, sehingga status ini tidak diklaim sebagai hasil sistem. Admin ditolak. |
| 11 | P0 | Tahap 5 sampel | Sampel hanya STA + nilai | Selesai | Sampel R28 lengkap (unit, tipe, populasi, bukti, kelompok) disimpan di `tahap5-r28`. `auditSampleIntegrity.test`. |
| 12 | P0 | Tahap 5 keputusan | Hanya Lulus/Ditolak | Selesai teruji | Peran pemilik dicek di route `auditRole` dan RPC. Klarifikasi dan riwayat disimpan. Penolakan membuka kasus koreksi (commit e97167e). Admin ditolak (BE test). `test:audit-acceptance-ui`. |
| 13 | P0 | Audit 3 | VALID dan sampling 1% | Sebagian | Audit 3 hanya untuk Direktorat dan hanya setelah Audit 2 serta catatan VALID manual. Ambang 1% universal dari SQL usulan tidak dipakai; sampling mengikuti aturan R28 per survei. Asal VALID tetap keterbatasan eksternal. |
| 14 | P0 | Tahap 6 | Payload penerimaan | Selesai teruji | Termin T1–T4, parsial/akhir, BA, bukti dan alasan disimpan di `tahap6-r28`. Penerimaan dibatalkan saat data berubah (trigger). `test:audit-acceptance-ui`. |
| 15 | P0 | Dokumen Mutu | activeTab tidak diteruskan | Selesai teruji | Halaman Dokumen R28 per submenu (navigasi N-009..011, 030..033, …). 7 format BA diisi, dirender dan disimpan di server (`ba.ts`, sheet Tujuh BA). Peran per jenis BA hanya dicek di FE. TTE belum ada. |
| 16 | P0 | Tindakan Perbaikan | Lifecycle koreksi | Selesai teruji | `koreksi_r28`: usulan → review → laksana → uji ulang → tutup (`semua.ts`). Penutupan membuka ulang tahap asal dan tidak meluluskan audit. Uji ulang Audit 1/3 dengan hasil Gagal belum dijalankan di browser. |
| 17 | P1 | Verifikasi & Review | Antrean server | Selesai teruji | Navigasi N-019..021; tugas membuka paket dan tahap yang tepat. |
| 18 | P1 | Monitoring Audit 3 | Adapter R28 | Selesai teruji | Navigasi N-038..048 (Direktorat), `readsEveryPackage` memuat semua paket. |
| 19 | P1 | Data Master | ServerMasterPage | Sebagian | Data Master R28 membaca referensi dari server (commit 68dfa9d). Tambah/edit/nonaktif belum tersambung dan ditolak dengan pesan "belum tersambung ke server". |
| 20 | P1 | Administrasi dan akses | Hak akses/Jejak; lainnya fallback | Selesai teruji | Pengguna, Hak Akses, Jejak Aktivitas dan Keamanan & Backup punya fungsi berbeda dari RPC Admin (BE test). Beri/cabut peran ada di balik gate. Usulan akun baru belum tersambung. |
| 21 | P1 | Monitoring Workflow | Adapter R28 | Selesai teruji | Admin hanya bisa memantau; semua tulis workflow ditolak (`denyAdminWorkflowWrites`, BE test). |
| 22 | P1 | Notifikasi | tasksOnly hanya tab Tugas | Selesai teruji | Tab Semua / Tugas / Jadwal per role (navigasi). Status baca per user ada di server (`notifikasi-r28`). Deep link diuji di `semua.ts`. |
| 23 | P1 | Dashboard dan volume | Gate COMPLIANCE_RPC/VOLUME_READ_RPC | Selesai | Dashboard R28 menghitung dari data paket server yang sudah dimuat, tanpa `/kepatuhan` atau `/volume`. Gate itu tetap mati dan tidak diaktifkan. |
| 24 | P1 | Pelaporan/Analisis | Adapter R28 | Selesai teruji | Rekap memuat semua paket dalam scope; jumlahnya cocok dengan DB (4 rekaman · 3 paket). Ekspor memakai data yang sama, tetapi isi file belum dicocokkan baris per baris. |
| 25 | P2 | Navigasi dan teks | Banner/label internal | Selesai teruji | 80/80 konteks navigasi, 0 gagal; screenshot ada di `docs/bukti/navigasi/`. |

Ringkasan:

| Status | Jumlah |
|---|---|
| Selesai teruji | 17 |
| Selesai | 4 |
| Sebagian | 2 |
| Keterbatasan eksternal | 2 |
