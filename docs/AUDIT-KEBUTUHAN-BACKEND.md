# Audit dan kebutuhan backend JALA MUTU

Tanggal: 15 Desember 2026. Dasar: branch `backend` (`a008d44` sebelum digabung, `3219db6` sesudahnya), branch `frontend` (`6c340ad`), Supabase Jala-Mutu `vnvknmwcidberkjwtqjx` (dibaca saja), dan enam ZIP bahan.
P1-P7 sudah digabung ke `backend` lewat commit `3219db6`. Dua perubahan database pada 15 Desember 2026 atas persetujuan Afeeq: katalog (migrasi `20261215125407`) dan lokasi pekerjaan (`20261215131109`). Versi JSON: `AUDIT-KEBUTUHAN-BACKEND.json`.

## Ringkasan

1. P1-P7 sudah digabung ke `backend` tanpa konflik. Tes frontend lulus semua. Backend awalnya gagal 4 dari 385 tes; setelah perbaikan kecil lulus 386 dari 386. Uji browser empat peran belum dijalankan.
2. Error 503 Data Master terjadi karena fungsi `p1_admin_infrastructure_catalog` belum ada di database. Fungsi itu sudah dipasang dan diuji di database dan browser.
3. **Jangan memasang `p1-catalog-organization-candidate.sql` lebih dulu.** File itu juga mengubah pembuatan paket dan memakai kolom `personel.master_active` yang belum ada, sehingga pembuatan paket baru akan gagal.
4. SQL katalog sudah terpasang, tetapi tabelnya masih hampir kosong: 2 ruas simulasi, 0 jembatan, 0 lereng, 0 titik referensi. Data master resmi tetap dibutuhkan.

## Kebutuhan backend

| ID | Kebutuhan | Bukti | Tindak lanjut | Status |
|---|---|---|---|---|
| BE-01 | Gabungkan P1-P7 ke `backend` | Commit `3219db6`, tanpa konflik; tes lihat bagian Pengujian | Uji browser empat peran (BE-10) | Selesai; lulus tes otomatis |
| BE-03 | Fungsi katalog Data Master (ruas, jembatan, lereng, titik) | Migrasi `20261215125407`; Admin membaca keempat jenis, non-admin dan anonim ditolak (42501) | Empat tab sudah dicek di browser lokal sebagai Admin. Arsip: `backend/db-reference/p1-catalog-only-applied.sql` | Terpasang, lulus uji database dan browser |
| BE-03b | Organisasi pada pembuatan paket | `personel.master_active` tidak ada. Satu-satunya akun Penyedia aktif belum punya organisasi (0 dari 1) | Pasang setelah SQL master manual, dan setelah akun Penyedia dihubungkan ke organisasi yang benar | Jangan dipasang dulu |
| BE-04 | Lokasi pekerjaan untuk peta | Migrasi `20261215131109`; empat peran membaca lokasi paket 32-34, opsi ruas hanya untuk PIC | PIC menetapkan ruas simulasi 1 ke paket 33 lewat browser (lokasi 12). Paket yang sudah Diterima terkunci sejak 16 Desember 2026 (migrasi `20261216014422`). Arsip: `backend/db-reference/p1-package-road-location-applied.sql` | Terpasang, lulus uji baca dan tulis |
| BE-04b | Geometri ruas dan kode provinsi | `ruas_jalan.trase` kosong pada semua ruas; tidak ada tabel provinsi. Koordinat 33 Balai sudah ada | Minta geometri dan kode resmi; tab Provinsi dan Drainase juga belum punya kontrak API | Menunggu data resmi |
| BE-05 | Isi master ruas, jembatan, lereng | 2 ruas simulasi, sisanya 0 baris | Minta CSV master resmi atau spesifikasi API Channel, INVI-J, InSlope, InDrain | Menunggu data resmi |
| BE-06 | Impor CSV yang tersimpan | Tidak ada kode CSV di `backend/src`; lampiran hanya menerima PDF, JPG, PNG sampai 10 MB | Rancang tabel batch, baris bermasalah, dan riwayat impor; perlu keputusan jenis CSV yang dipakai | Belum ada |
| BE-07a | Durasi kontrak hari kalender | Kolom `durasi_hari_kalender` tidak ada | Tinjau `p1-contract-details-candidate.sql` | SQL ada, belum dipasang |
| BE-07b | Alat dan personel manual, pilihan berdasarkan ID, objek pekerjaan | Tabel dan kolom pendukung tidak ada | Pasang berurutan sesuai daftar di bawah; gate tetap `false` sampai diuji | SQL ada, belum dipasang |
| BE-08a | Review Balai per keluaran termin | Keputusan per keluaran masih draf di frontend (handover P4) | Rancang penyimpanan keputusan, catatan, bukti, versi | Belum ada |
| BE-08b | Penerimaan per cakupan (ruas, periode, volume) | KAK 2026 11.10.5 membolehkan penerimaan bertahap; API belum membawa cakupan dan sumber | Tunggu keputusan urutan penerimaan parsial | Menunggu keputusan |
| BE-08c | Batas sampling per jenis survei | Aturan database hanya satu angka, 5% panjang, untuk semua survei (`putuskan_audit`). KAK 2026: 5% jalan, 10% jembatan, 10% lereng, 10% titik lendutan. Jalur lama ini berisi 0 audit; jalur R28 belum memeriksa persentase | Setelah aturan disahkan, isi aturan per survei dan terapkan di jalur R28 | Belum ada |
| BE-08d | Cuaca dan permukaan pada survei harian | Tidak ada pemeriksaan hujan atau permukaan basah di `backend/src`; frontend sudah menolak | Periksa RPC Tahap 3A, lalu tambahkan aturan yang sama di server | Perlu dicek di RPC |
| BE-09 | Ranking Balai | RPC kepatuhan ada; bobot dan aturan seri belum disahkan | Minta rumus ke Pak Hary | Menunggu keputusan |
| BE-10 | Uji empat peran pada hasil gabungan | Belum dilakukan | Jalankan setelah SQL terpasang | Belum dilakukan |

## Urutan SQL

Urutan dari serah terima P1. Katalog-saja dan nomor 2 sudah dipasang; yang lain belum. Nomor 2 tidak bergantung pada nomor 1; nomor 1 wajib sebelum nomor 4.

0. `p1-catalog-only-applied.sql` (terpasang 15 Desember 2026)
1. `p1-stage1-fingerprint-compatibility-candidate.sql`
2. `package-road-membership-assignment-candidate.sql` (terpasang 15 Desember 2026)
3. `p1-contract-details-candidate.sql`
4. `p1-manual-master-candidate.sql`
5. `p1-assignment-master-ids-candidate.sql`
6. `p1-work-objects-candidate.sql`
7. Bagian organisasi dari `p1-catalog-organization-candidate.sql`

Nomor 1 dan 2 sudah ditinjau baris demi baris. Nomor 3-6 baru diperiksa ketergantungan dan daftar perubahannya. Sepakati dengan Afeeq siapa yang memasang SQL, dan pasang satu per satu.

## Hasil baca sumber

| Topik | Isi sumber | Catatan |
|---|---|---|
| Sampling lendutan | KAK 2026, Draft PP, dan Form SMD sama-sama menulis 10% titik | Angka 5% untuk lendutan tidak ditemukan pada teks yang terbaca. Mohon Dira menunjukkan asalnya |
| Sampling panjang jalan | KAK dan PP: maksimum 5%. Handover P3 mencatat form IRI 14 harian: minimum 5% | Bisa jadi dua kegiatan berbeda; perlu konfirmasi |
| Termin 2026 | 30/30/20/20; perkiraan s.d. Februari, Mei minggu 3, Juni minggu 1, Oktober-November minggu 4 | Khusus TA 2026. Tabel `termin` masih 0 baris |
| Data Semester I | KAK 2026: Juni minggu 1. Draft PP: Juni minggu 2 | Perlu konfirmasi |
| Penerimaan bertahap | Dibolehkan KAK 2026 dan PP | Urutan terhadap audit Direktorat belum diputuskan |

## Klasifikasi dataset

| Dataset | Isi | Pemakaian |
|---|---|---|
| Hasil Kunjungan, tiga CSV GAPMAN | 228 baris; 18 perlu ditinjau (2 + 3 tanpa koordinat, 13 berisi kolom tanpa judul) | Data uji impor CSV |
| Hasil Kunjungan, `Data Anomali survei.xlsx` | Sekitar 74.800 baris IRI per 100 m; 435 kode ruas Jawa Timur-Bali beserta namanya | Referensi dan data uji. Bukan master resmi |
| Hasil Kunjungan, formulir audit Jatim dan Bali | Volume, kalibrasi, konsistensi per survei | Acuan skenario uji paket multi-survei |
| Jawa Timur 2025, Bali 2025 | Kontrak, kalibrasi, BA, checklist, laporan | Contoh dokumen untuk uji unggah dan alur |
| Gorontalo 2024 | BA dan bukti audit; 25 dari 47 PDF berupa pindaian | Referensi; beda tahun anggaran |

Dataset memuat nama dan identitas orang. Jangan dimasukkan ke Git.

## Pengujian

| Pemeriksaan | Hasil |
|---|---|
| Frontend: typecheck, build, domain, server | Lulus; 757 dan 138 tes |
| Backend sebelum perbaikan | 381 dari 385 lulus |
| Backend setelah perbaikan | 386 dari 386 lulus, unit 46 dari 46, typecheck lulus |
| SQL katalog | Dipasang di Jala-Mutu. Sebagai Admin: 2 ruas, 0 jembatan, 0 lereng, 0 titik. Non-admin dan anonim ditolak. API Supabase sudah mengenali fungsinya |
| Cron `jm-eskalasi-harian` | Lima jadwal terakhir (11-15 Desember, 01:00 WIB) berstatus berhasil. Isi notifikasinya belum dicek |
| Browser dengan empat peran | Belum dijalankan |

Empat tes yang gagal: tiga tes masih mengikuti perilaku lama, sedangkan kode P1 kini memeriksa ulang identitas pada `/me`, rute admin, dan setiap perubahan data, serta menambah satu rute katalog. Satu tes menemukan `P1_LOCAL_QA` belum ada di contoh env.

## Keputusan yang dibutuhkan dari mentor

1. Kapan penerimaan parsial boleh diterbitkan: sebelum atau setelah audit Direktorat?
2. Batas sampling per jenis survei dan artinya (maksimum atau minimum).
3. Batas deviasi RNI/LRS: tepat 30 m diterima atau ditolak?
4. Tanggal termin: dari data kontrak atau dari tabel KAK?
5. Rumus, bobot, dan aturan seri untuk ranking Balai.

## Batas audit

- Belum dibaca: PDF pindaian, foto, video, file `.rgd`, dan ZIP di dalam ZIP sumber (termasuk salinan Draft PP).
- ERD dan flowchart berupa gambar; hanya judul diagramnya yang terbaca.
- Checklist dan format BA baru ditelusuri lewat kata kunci, belum dicocokkan butir demi butir.
- Dokumen Balai diklasifikasi dari struktur folder, nama file, dan sebagian isi.
