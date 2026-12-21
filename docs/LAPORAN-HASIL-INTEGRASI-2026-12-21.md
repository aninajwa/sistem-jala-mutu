# Laporan hasil integrasi JALA MUTU

Diisi menurut format 08. Semua bukti berasal dari uji nyata dengan akun uji yang login, kecuali baris yang menyebut "respons tiruan". Seluruh data adalah data simulasi.

**Ringkasnya:**

- **PCI Manual** (paket 45): penerimaan akhir berhasil disimpan PIC lewat layar tanpa tiruan apa pun.
- **PCI AI** juga berstatus Diterima di backend, tetapi belum bisa lewat layar saja. Dua kekurangan frontend menahannya, jadi sebagian isian dikirim lewat API resmi.
- **Backend** semula punya dua celah aturan pada penerimaan akhir. Keduanya ditutup dan diuji ulang pada 22 Desember.

## Versi dan lingkungan

| Item | Isian |
|---|---|
| Waktu WIB dan penguji | 21–22 Desember 2026, Anin dengan bantuan Claude |
| Commit frontend | 5fe55a4b144112033711a159c55bacb2816b52ff |
| Commit backend yang dipakai | fe67fca |
| Commit dan branch integrasi | b984801 di branch `backend` (gabungan kedua commit di atas, tanpa mengubah kode frontend). Belum di-push. |
| Commit build/deployment dan status | Belum dideploy. Server online masih memakai `main` 4fd99e5, yaitu frontend lama dengan backend 17 Desember. |
| Lingkungan, versi runtime dan alias proyek Supabase | Frontend dan backend lokal, Node v24.19.0, proyek Supabase uji "Jala-Mutu" (dipakai juga oleh server online) |
| Paket uji tersamar, survei, organisasi/Balai uji | Paket 45: PCI Manual dan Lendutan. Paket 46: delapan survei, PCI AI. Paket 49: delapan survei, uji API. Paket 47: uji konflik versi. Satu organisasi Penyedia, satu Balai. |
| Role, browser/perangkat dan tipe uji | Penyedia, PIC Balai, Direktorat, Admin. Chromium otomatis di satu laptop; "perangkat lain" berarti sesi browser terpisah. |

Tes otomatis setelah penggabungan, semuanya tanpa kegagalan:

- Frontend: build, typecheck, 138 tes server, 757 domain, 113 notifikasi, 68 guard, 76 dokumen, 116 gate, 9 izin, 22 integrasi akhir.
- Backend: 400 tes dan 53 tes.

## Skenario

"Layar" berarti diuji lewat browser. "API" berarti dikirim ke endpoint resmi dengan akun uji.

| ID dan skenario | Role dan paket uji | Harapan | Aktual | PASS / FAIL / BLOCKED | Bukti tersamar | Penyebab / prasyarat | Pemilik dan aksi berikutnya |
|---|---|---|---|---|---|---|---|
| I01 PCI Manual, penerimaan akhir | PIC, paket 45, layar | Tersimpan "Diterima" dan tetap setelah masuk ulang | Tersimpan. Terbaca sama oleh PIC dan Penyedia di sesi lain | PASS | BA-UJI/45/T6/001 | – | – |
| I01 PCI AI, penerimaan akhir | PIC, paket 46, layar | Sama | Tersimpan. Terbaca sama oleh PIC dan Penyedia di sesi lain | PASS untuk keputusan akhir | BA-UJI/46/T6/001, PUT 200 | Prasyaratnya dibantu API, lihat dua baris berikut | – |
| I01 PCI AI, Tahap 2 lewat layar saja | Penyedia, paket 46, layar | Semua syarat uji produksi dapat diisi | Berhenti di "12 dari 16 persyaratan sesuai" | **FAIL** | Masalah 1 | Tidak ada kolom isian untuk syarat PCI AI | Dirah (frontend) |
| I01 PCI AI, Tahap 4 lewat layar saja | Penyedia dan PIC, paket 46, layar | Formulir lengkap dan bisa diputuskan Sesuai | "338/338 wajib" tetapi "1 isian perlu dilengkapi", sehingga Sesuai tertahan | **FAIL** | Masalah 2 | Tabel wajib tidak ditampilkan | Dirah (frontend) |
| I01 kalibrasi kurang | Penyedia, paket 46, API | Ditolak | 409 sebelum kalibrasi lengkap | PASS | – | – | – |
| I01 metode berbeda | Penyedia, paket 46, API | Ditolak | 409 saat metode Tahap 2 tidak sama dengan Tahap 1 | PASS | – | – | – |
| I01 multisurvei | Paket 46, delapan survei | Seluruh survei sampai Tahap 6 | Delapan survei disetujui, diaudit, diserahkan dan diterima | PASS dengan bantuan API pada PCI AI | – | Dua baris FAIL di atas | – |
| I01 server menolak penerimaan yang belum lengkap | PIC, paket 49, API | Ditolak | Uji pertama: tersimpan walau syarat belum lengkap. Setelah r28-13: 409 dengan daftar kekurangan, sedangkan penerimaan lengkap di paket 46 tetap 200 | PASS setelah perbaikan | Masalah 3 | – | – |
| I02 formulir Lendutan | Empat role, paket 45, layar dan API | Dua formulir, lintas perangkat, versi basi ditolak, tanpa ganda | 9 dari 9 pemeriksaan sesuai, termasuk respons hilang dan pembatalan | PASS | – | – | – |
| I03 lampiran, riwayat, Storage | Empat role, paket 45, layar dan API | Berkas lama tetap bisa diunduh dan izinnya benar | SHA-256 berkas lama sama. Paket lain 404, tanpa login 401 | PASS | – | – | – |
| I04 kunci bukti dan isian Tahap 4 setelah Diterima | Penyedia, paket 45 dan 46, API | Ditolak | 409 untuk hapus berkas, ubah formulir Lendutan, dan ubah isian Tahap 4 | PASS | – | – | – |
| I04 kunci isian audit setelah Diterima | Penyedia dan PIC, paket 46, API | Ditolak | Uji pertama: 200, isian masih bisa diubah (data uji sudah dikembalikan). Setelah r28-13: 409 untuk ketiga tingkat audit, juga untuk PIC di Tahap 3B dan 4 | PASS setelah perbaikan | Masalah 4 | – | – |
| I04 pembukaan lewat Tindakan Perbaikan | PIC, Penyedia, Admin, paket 49, API | Survei terbuka sesuai kasus, lalu penerimaan batal saat kasus ditutup | Siklus lengkap, diulang setelah r28-13: revisi, setuju, perbaikan, uji ulang gagal lalu lulus, tutup. Admin 403, kasus ganda 409 | PASS | – | Belum diulang di paket yang diterima lewat layar | – |
| I05 checklist Tahap 0 | Penyedia dan PIC, paket 46, layar dan API | Tersimpan, dapat diajukan dan direview | 7 dari 7 pemeriksaan sesuai, termasuk siklus pengajuan. PIC dapat mengunduh dokumennya | PASS | – | Butir wajib lampiran menunggu pertanyaan mentor 10 | Mentor |
| I06 periode 3B dan Temuan | Penyedia dan PIC, paket 46, layar dan API | Alur lengkap, versi dan izin terjaga | Diterima. Setelah rekaman baru, status menjadi Perlu Perbaikan, diajukan ulang, lalu diterima dengan BA baru. Versi basi 409 | PASS | BA-LAYAR/46/T3B/002 | – | – |
| I06 PIC menarik VALID | PIC, paket 49, API | Status kembali Draft dengan alasan | Draft dengan alasan tersimpan. Versi basi 409 | PASS | – | – | – |
| I06 penahanan sebagian saat koneksi putus | – | Hasil parsial terbaca, lalu lanjut sisanya | Tidak diuji dalam putaran ini | BLOCKED | – | Perlu skenario putus koneksi tersendiri | Anin–Claude |
| I07 penyerahan Tahap 6 | Penyedia dan PIC, paket 46, layar | Satu aksi, tanpa konflik palsu | Delapan penyerahan dan delapan pemeriksaan. Masing-masing satu permintaan, semuanya 200 | PASS | – | – | – |
| I07 konflik versi nyata | Penyedia, paket 47, API | Perubahan basi ditolak | Urutan properti berubah di server tanpa masalah. Versi basi 409 | PASS | – | Diuji pada keterangan uji, bukan dua akun di layar | – |
| I08 catatan wajib, audit Lulus | Penyedia, paket 49, API | Hanya jawaban bermasalah tanpa catatan yang ditolak | "Tidak" tanpa catatan 400. Draf, dengan catatan, dan "Tidak relevan" 200 | PASS | – | Catatan untuk jawaban Sesuai menunggu pertanyaan mentor 15 | Mentor |
| I08 catatan wajib, Temuan 3B dan Diterima dengan Catatan | PIC, paket 45 dan 46 | Tanpa catatan ditolak | 400 dari server. Untuk penerimaan, layar juga menahan | PASS | – | – | – |
| I09 laporan akhir Direktorat | Direktorat, paket 45, layar | Dapat dibaca dan diunduh, tidak dapat diubah | Sesuai | PASS | – | – | – |
| I09 tanpa berkas dan gangguan respons | Direktorat, paket 46, layar, 503 dari respons tiruan | Tampilan kosong berbeda dari gagal | "Belum ada dokumen" dan "Lampiran gagal dimuat" tampil berbeda. Tidak ada tombol ubah | PASS | – | – | – |
| I10 CSV | Empat role, paket 46, API | Preview, simpan, duplikat, baca ulang | Preview tidak tersimpan, 422 baris paket lain, 201 simpan, 409 duplikat, 403 untuk role lain. Impor tidak membuat kegiatan | PASS | – | Gate lokal menyala, online mati | – |
| I10 bukti BA dan tujuh format BA | Empat role, paket 46 dan 49, API | Revisi beralasan, histori tetap | 201 simpan dan revisi, 400 tanpa alasan, 409 versi basi, 403 Penyedia. Tujuh format terbaca | PASS | – | Gate lokal menyala, online mati | – |
| I11 filter ruas dan ekspor | PIC, layar | Tabel, rekap dan CSV sama | Aktivitas 82 rekaman dan tindakan perbaikan 11 rekaman, sama antara semua dan ruas terpilih | PASS untuk satu ruas | – | – | – |
| I11 membandingkan dua ruas | – | Setiap ruas terpisah | Tidak dapat dibandingkan | BLOCKED | – | Data uji hanya punya satu ruas | Pemilik data |
| I12 Data Master | Admin, layar, 403 dan 503 dari respons tiruan | Data tampil dan kegagalan terlihat jelas | Katalog tampil. Pesan "Akses ditolak" dan "Layanan belum aktif" muncul dengan tombol Coba lagi | PASS | – | – | – |
| I12 peta | PIC dan Direktorat, layar | Titik sesuai rekaman | Masing-masing 50 titik survei tampil | PASS untuk data simulasi | – | Koordinat resmi belum ada | Pemilik data |
| I12 filter lintas Balai | – | Lingkup terjaga | Tidak dapat dibandingkan | BLOCKED | – | Paket uji hanya di satu Balai | Pemilik data |
| I13 daftar jatuh tempo 3B | Empat role, paket 46, API | Tenggat tepat dan sama untuk semua role | Satu kewajiban 3B, 24 Desember, H-7, sama untuk empat role | PASS | – | – | – |
| I13 kewajiban koreksi, kalibrasi dan tugas malam | – | Tenggat tepat tanpa ganda | Tidak diuji dalam putaran ini | BLOCKED | – | Perlu data dengan tanggal khusus dan menunggu tugas malam berjalan | Anin–Claude |
| I14 empat role | Empat role, API dan layar | Hak sesuai peran | 22 endpoint baca 200. 19 endpoint tulis hanya menerima role yang benar, Admin selalu 403, tanpa login 401. Sebelas menu tampil sesuai kewenangan tanpa galat server | PASS | – | – | – |
| I14 dua Balai dan dua organisasi Penyedia | – | Data tidak bocor antarorganisasi | Tidak dapat diuji | BLOCKED | – | Hanya ada satu organisasi Penyedia dan satu set akun uji | Anin menyediakan akun (pertanyaan mentor 12) |
| I15 migration dan gate | Lihat tabel berikutnya | Terpasang dan aman saat mati | Sesuai | PASS | – | – | – |
| I16 regresi Tahap 0–6, delapan survei | Tiga role, paket 46, layar dan API | Alur lengkap sampai diterima | Audit 1, 2 dan 3 Lulus, empat termin selesai, delapan survei diterima. Dibaca ulang empat role di semua tahap | PASS dengan bantuan API pada PCI AI | – | Masalah 1 dan 2 | Dirah |
| I17 kesiapan deployment | – | Hasil integrasi berjalan di server online | Belum dideploy | BLOCKED | – | Perlu persetujuan push, merge dan gate | Anin |

## Masalah yang ditemukan

### Masalah 1: uji produksi PCI AI tidak dapat dilengkapi di layar (frontend)

- **Langkah:** pilih PCI metode AI di Tahap 1, buka Tahap 2 sebagai Penyedia, isi semua kolom PCI.
- **Hasil:** tetap "12 dari 16 persyaratan sesuai", jadi metode tidak dapat diajukan.
- **Penyebab:** `frontend/src/workflow/model.ts:822-826` mensyaratkan `segmentsWithinFive` (>50), `segmentsAtLeastFifteen` (≤12), `sections` (≥6) dengan `pciBenchmarkBalanced`, `repeats` (≥5) dengan `standardDeviation` (≤8), `f1Before` (≥0,8), dan `f1After` (≥0,9). `ProductionValidationChecklist.tsx` tidak menyediakan kolomnya untuk PCI AI.
- **Saran:** tambahkan kolom angka untuk nilai tersebut dan satu kotak centang "Enam seksi benchmark mewakili kategori kondisi". Backend sudah menerima semua isian ini.

### Masalah 2: V&V Bertahap PCI AI meminta tabel yang tidak ditampilkan (frontend)

- **Langkah:** buka Tahap 4, V&V Bertahap, PCI AI, lalu isi semua yang terlihat.
- **Hasil:** "338/338 wajib" bersamaan dengan "1 isian perlu dilengkapi". Pilihan Sesuai tertahan.
- **Penyebab:** tabel 22 "A. Dokumentasi Visual Sampling" diwajibkan `sourceFormValidation.ts:134`, tetapi berada setelah judul LAMPIRAN. `SourceDocumentChecklist.tsx:100` menyembunyikan semua blok setelah judul itu. Hanya formulir `c9001994803ff66a` yang terdampak.
- **Saran:** tampilkan tabel yang punya isian wajib walau berada setelah LAMPIRAN, atau jadikan tidak wajib.

### Masalah 3: server menerima paket yang belum lengkap (backend, selesai)

- **Langkah:** sebagai PIC, kirim penerimaan akhir langsung ke API untuk paket yang sudah VALID dan lulus Audit Tingkat 3.
- **Hasil:** tersimpan "Diterima" walau syarat lain kosong.
- **Dampak:** pengguna layar tidak terdampak, karena layar sudah menahan.
- **Perbaikan:** migrasi r28-13 (`backend/db-reference/r28-13-penerimaan-lengkap-applied.sql`). Server sekarang memeriksa keputusan, nomor BA, empat termin, laporan akhir, enam kriteria, revalidasi IRI, periode 3B, dan tindakan perbaikan terbuka. Paket yang sudah diterima tidak diubah. Penyerahan per survei tetap diperiksa oleh layar saja.

### Masalah 4: isian audit tidak terkunci setelah paket diterima (backend, selesai)

- **Langkah:** ubah isian Audit Tingkat 1 atau 2 lewat API pada paket yang sudah diterima.
- **Hasil:** 200, sedangkan paket tetap berstatus Diterima.
- **Perbaikan:** termasuk dalam r28-13. Keputusan PIC di Tahap 3B dan 4 ikut dikunci, karena sebelumnya hanya isian Penyedia yang dikunci di sana. Pembukaan tetap lewat Tindakan Perbaikan.

### Catatan kecil

- Pada 3B, keputusan Balai yang dipilih kurang dari sekitar 0,7 detik setelah menulis catatan, lalu langsung pindah survei, dapat tidak tersimpan tanpa pesan. Dengan kecepatan normal semuanya tersimpan. Pemilik: Dirah, prioritas rendah.
- Paket dapat diterima dengan referensi laporan akhir tanpa berkasnya. Ini terjadi di paket 46 karena berkasnya terhapus saat uji. Apakah berkas wajib mengikuti pertanyaan mentor 10.

## Migration, gate, Storage dan isolasi

| Objek | Lingkungan/versi | Sebelum | Sesudah | Bukti read-only atau hasil uji | PASS / FAIL / BLOCKED | Pemilik |
|---|---|---|---|---|---|---|
| Migration 20261217142202 · fungsi, signature dan grants | Supabase Jala-Mutu | Terpasang | Tidak diubah | Ada di ledger, tidak dapat dijalankan tanpa login | PASS | Anin |
| Migration 20261217142206 · fungsi, signature dan grants | Supabase Jala-Mutu | Terpasang | Tidak diubah | Sama, ditambah uji 409 setelah diterima | PASS | Anin |
| Migration 20261217142210 · fungsi, signature dan grants | Supabase Jala-Mutu | Terpasang | Tidak diubah | Sama, ditambah hasil baca empat role | PASS | Anin |
| Migration 20261217142214 · trigger dan aturan catatan | Supabase Jala-Mutu | Terpasang | Tidak diubah | Uji 400 dan 200 pada I08 | PASS | Anin |
| Migration 20261221170517 (r28-13) · syarat dan kunci penerimaan | Supabase Jala-Mutu | Belum ada | Terpasang 22 Desember | Kedua celah terbukti sebelum, dan tertutup sesudah pemasangan | PASS | Anin |
| Gate Lendutan | Lokal menyala, online mati | – | – | Menyala: berfungsi. Mati: 503 dengan pesan jelas | PASS lokal | Anin |
| Gate riwayat berkas | Lokal menyala, online mati | – | – | Sama | PASS lokal | Anin |
| Gate jatuh tempo jika dipakai | Lokal menyala, online mati | – | – | Sama | PASS lokal | Anin |
| Gate CSV, BA dan lampiran terkait | Lokal menyala; CSV dan BA online mati | – | – | Sama. Saat semuanya mati, fitur lama tetap 200 | PASS lokal | Anin |
| Storage · aktif, historis, penggantian dan hash | Supabase Jala-Mutu | – | – | Empat bucket privat, batas 10 MB. Hash berkas lama sama | PASS | Anin |
| RLS/izin · empat role | Supabase Jala-Mutu | – | – | Semua tabel publik memakai RLS dan tidak dapat ditulis langsung. Uji peran pada I14 | PASS | Anin |
| RLS/izin · dua Balai dan dua organisasi | – | – | – | Akun uji belum tersedia | BLOCKED | Anin |

Status gate online di atas adalah catatan 17 Desember dan tidak diperiksa ulang di dashboard. Data paket lama (nomor di bawah 45) tidak berubah selama uji: 42 tabel dan 630 baris dengan sidik yang sama sebelum dan sesudah.

## Kesiapan sistem

- **Status yang diusulkan:** siap pengujian terintegrasi. Belum siap operasional terbatas.
- **Ringkasan bukti yang mendasari status:** paket PCI Manual dan paket delapan survei dengan PCI AI berstatus Diterima di backend aktif. Hak akses empat role, lampiran, CSV, BA dan tindakan perbaikan sesuai.
- **Skenario kritis yang gagal atau masih BLOCKED:** PCI AI lewat layar saja (masalah 1 dan 2), isolasi antarorganisasi, dan deployment.
- **Tindakan pemulihan dan persetujuan deployment:** kode dapat dikembalikan ke `main` 4fd99e5. Cara mundur SQL tertulis di berkasnya. Push, merge dan gate online masing-masing menunggu persetujuan Anin.
- **Rujukan masalah tersisa serta penanggung jawab:**
  - Frontend, Dirah: masalah 1 dan 2, lalu catatan kecil 3B.
  - Backend, Anin: penahanan sebagian, jatuh tempo koreksi dan kalibrasi, deployment.
  - Data dan akun, Anin bersama pemilik data: ruas kedua, Balai kedua, organisasi Penyedia kedua, koordinat resmi.
  - Mentor: 17 pertanyaan pada dokumen 07 masih terbuka.
