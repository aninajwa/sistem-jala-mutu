# Laporan hasil integrasi JALA MUTU

Diisi menurut format 08. Semua bukti berasal dari uji nyata dengan akun uji yang login, kecuali baris yang menyebut "respons tiruan". Seluruh data adalah data simulasi.

**Ringkasnya:**

- **PCI Manual** (paket 45): penerimaan akhir berhasil disimpan PIC lewat layar tanpa tiruan apa pun.
- **PCI AI dan PCI Manual** (paket 50 dan 51, survei PCI saja): Tahap 0 sampai "Diterima" selesai lewat layar dengan frontend f29375e, tanpa bantuan API untuk prasyarat. Hanya wadah paket kosong yang dibuat lewat API, karena R28 tidak punya layar membuat paket.
- **Backend** semula punya dua celah aturan pada penerimaan akhir. Keduanya ditutup dan diuji ulang pada 22 Desember.
- **Putaran kedua (22 Desember):** penahanan 3B saat koneksi putus, CSV dan bukti BA lewat layar, serta jatuh tempo koreksi dan kalibrasi PASS.
- **Putaran ketiga (22 Desember):** tiga perbaikan frontend terbukti di backend sebenarnya. SQL r28-14 lulus di database terpisah (terpasang malam harinya). Satu bug frontend baru ditemukan (masalah 5). Frontend f29375e sudah online lewat PR 24.
- **Persiapan penutupan (22 Desember malam):** definisi aktif r28-13 cocok dengan arsip, delapan paket Diterima memenuhi syarat tambahan r28-14, kelima gate online terbukti masih mati, dan status paket saat kasus terbuka sudah diperiksa. Saat itu belum ada perubahan di database atau server online.
- **Penutupan backend (22 Desember malam):** SQL r28-14 terpasang dan lulus uji. Kelima fitur online menyala satu per satu, dan simpan serta baca ulang di server online PASS. Satu celah kecil ditemukan (masalah 6) lalu ditutup dengan SQL r28-15 pada malam yang sama.
- **Penerimaan akhir (22–23 Desember, server lokal):** frontend final 864d7a5 digabung (009ba91). Masalah 1 sampai 6 selesai. PCI AI dan PCI Manual diulang dari Tahap 0 sampai "Diterima" lewat layar dengan dua paket baru, dan Tindakan Perbaikan membuka lalu mengunci lagi bukti BA. 
- **Penerimaan akhir online (23 Desember):** versi itu digabung ke `main` lewat PR 25 (1931b39) dan online. Simpan, baca ulang, hak akses empat role, antrean Tahap 3B, Tindakan Perbaikan, formulir Lendutan, riwayat berkas, dan bukti BA PASS di website online. Rincian di "Penerimaan akhir online".

## Versi dan lingkungan

| Item | Isian |
|---|---|
| Waktu WIB dan penguji | 21–23 Desember 2026, Anin dengan bantuan Claude |
| Commit frontend | Terakhir 864d7a5595def15e7171af1f021a6466c9972a00. Putaran 3 memakai f29375e, putaran 1 dan 2 memakai 5fe55a4 |
| Commit backend yang dipakai | 511f028. Kode backend tidak berubah sejak 1a46e1a, dan 1e2277e hanya menambah dokumen serta SQL usulan; SQL sampai r28-15 terpasang |
| Commit dan branch integrasi | 009ba91 di branch `backend` (864d7a5 digabung dengan backend d83d299), digabung ke `main` lewat PR 25. Sebelumnya d5aaa4c (f29375e), digabung ke `main` lewat PR 24 |
| Commit build/deployment dan status | Online: `main` 1931b39 (PR 25), digabung 23 Desember. Tes GitHub backend dan frontend serta Vercel berhasil, server menjawab 200. Sebelumnya 1e75d06 (PR 24). Lima gate baru menyala sejak 22 Desember malam, tanpa perubahan kode |
| Lingkungan, versi runtime dan alias proyek Supabase | Frontend dan backend lokal, Node v24.19.0, proyek Supabase uji "Jala-Mutu" (dipakai juga oleh server online) |
| Paket uji tersamar, survei, organisasi/Balai uji | Paket 45: PCI Manual dan Lendutan. Paket 46: delapan survei, PCI AI. Paket 49: delapan survei, uji API. Paket 47: uji konflik versi. Paket 48: uji simpan cepat 3B. Paket 50: PCI AI. Paket 51: PCI Manual. Paket 52 (PCI AI) dan 53 (PCI Manual): penerimaan akhir dengan 864d7a5. Satu organisasi Penyedia, satu Balai. |
| Role, browser/perangkat dan tipe uji | Penyedia, PIC Balai, Direktorat, Admin. Chromium otomatis di satu laptop; "perangkat lain" berarti sesi browser terpisah. |

Tes otomatis setelah penggabungan 864d7a5: typecheck dan build bersih, 139 tes server, 757 domain, 9 izin, 15 antrean Tahap 3B (batas 30 detik, dua worker), serta backend 400 dan 53. Semuanya tanpa kegagalan. Angka 1.961 tes Node dan 68 Vitest berasal dari laporan Dirah dan tidak dijalankan ulang di sini.

Tes otomatis setelah penggabungan f29375e: typecheck dan build bersih, 139 tes server, 757 domain, 58 tindak lanjut integrasi, 9 izin, 4 antrean Tahap 3B, serta backend 400 dan 53. Semuanya tanpa kegagalan.

Tes pada penggabungan sebelumnya (5fe55a4):

- Frontend: build, typecheck, 138 tes server, 757 domain, 113 notifikasi, 68 guard, 76 dokumen, 116 gate, 9 izin, 22 integrasi akhir.
- Backend: 400 tes dan 53 tes.

## Skenario

"Layar" berarti diuji lewat browser. "API" berarti dikirim ke endpoint resmi dengan akun uji.

| ID dan skenario | Role dan paket uji | Harapan | Aktual | PASS / FAIL / BLOCKED | Bukti tersamar | Penyebab / prasyarat | Pemilik dan aksi berikutnya |
|---|---|---|---|---|---|---|---|
| I01 PCI Manual, penerimaan akhir | PIC, paket 45, layar | Tersimpan "Diterima" dan tetap setelah masuk ulang | Tersimpan. Terbaca sama oleh PIC dan Penyedia di sesi lain | PASS | BA-UJI/45/T6/001 | – | – |
| I01 PCI AI, penerimaan akhir | PIC, paket 46, layar | Sama | Tersimpan. Terbaca sama oleh PIC dan Penyedia di sesi lain | PASS untuk keputusan akhir | BA-UJI/46/T6/001, PUT 200 | Prasyaratnya dibantu API, putaran 1 | – |
| I01 PCI AI, Tahap 2 lewat layar saja | Penyedia dan PIC, paket 50, layar | Semua syarat uji produksi dapat diisi | 16 dari 16 syarat. Nilai di luar batas (sampel 40%, F1 0,7) turun menjadi 15 dari 16. Nilai tetap ada setelah muat ulang. Pengajuan, revisi, dan persetujuan tersimpan | PASS setelah f29375e | Masalah 1 | Sebelumnya FAIL, 12 dari 16 | – |
| I01 PCI AI, Tahap 4 lewat layar saja | Penyedia dan PIC, paket 50, layar | Formulir lengkap dan bisa diputuskan Sesuai | Tabel "Dokumentasi Visual Sampling" tampil dengan 5 baris dan tersimpan. Keputusan Sesuai tetap setelah muat ulang | PASS setelah f29375e | Masalah 2 | Sebelumnya FAIL | – |
| I01 PCI AI, Tahap 0–6 tanpa bantuan API | Penyedia, PIC, Direktorat, paket 50, layar | Sampai "Diterima" | Kontrak, Tahap 0, 1, 2, 3A, 3B, 4, audit 1–3, empat termin, penyerahan, enam kriteria, dan penerimaan akhir tersimpan. Terbaca sama oleh empat role | PASS | BA-LAYAR/50/T6/001 | Paket kosong dibuat lewat API. Hanya survei PCI | – |
| I01 PCI Manual, Tahap 0–6 tanpa bantuan API | Penyedia, PIC, Direktorat, paket 51, layar | Sampai "Diterima" | Sama seperti paket 50; Tahap 2 lengkap 11 dari 11 syarat | PASS | BA-LAYAR/51/T6/001 | Sama | – |
| I06 simpan cepat 3B, pindah survei | PIC, paket 48, layar, 4 survei | Catatan dan keputusan setiap survei tersimpan | Jeda 0, 50, 300 dan 700 ms, masing-masing dua putaran: 4 dari 4 survei sama di server dan di layar setelah muat ulang. Semua permintaan simpan 200 | PASS | – | Isian awal paket disiapkan lewat API, dan bacaan Tahap 1–2 di browser uji memakai tiruan dari paket 46 karena data paket 48 tidak lengkap. Penyimpanan 3B ke server asli | – |
| I06 simpan cepat 3B, satu perubahan ditolak di tengah antrean | PIC, paket 48, layar | Perubahan berikutnya tetap tersimpan | Catatan survei berikutnya tidak tersimpan. Pembanding tanpa penolakan: tersimpan. Setelah 864d7a5: semua catatan survei berikutnya tersimpan pada jeda 0, 150, dan 500 ms | PASS setelah 864d7a5 | Masalah 5 | Sebelumnya FAIL | – |
| I06 pilih ulang nilai yang sama, dan konflik versi di antrean | PIC, paket 48, layar | Tanpa kiriman dan tanpa pesan palsu; data sesi lain tidak tertimpa | Pilih ulang: tanpa kiriman, versi tetap, tanpa pesan palsu, juga di tengah antrean. Konflik: 409, nilai sesi lain tetap, dan layar menyebut perubahan berikutnya belum dikirim | PASS | Masalah 5 | Bacaan Tahap 0–2 paket 48 di browser uji memakai tiruan. API Tahap 3B asli | – |
| I01 regresi PCI AI dan PCI Manual dengan 864d7a5 | Penyedia, PIC, Direktorat, paket 52 dan 53, layar | Tahap 0 sampai "Diterima" | Keduanya Diterima, audit 1–3 Lulus, terbaca sama oleh empat role. Tahap 2 lengkap 16 dari 16 (AI) dan 11 dari 11 (Manual) | PASS | BA-LAYAR/52/T6/001, BA-LAYAR/53/T6/001 | Paket kosong dibuat lewat API. Hanya survei PCI. Beberapa langkah diulang karena kesalahan skrip uji atau browser uji berhenti, lihat catatan kecil | – |
| I04 bukti BA selama Tindakan Perbaikan | Direktorat, Penyedia, PIC, paket 49; kasus lewat layar, bukti BA lewat API | Bukti terbuka hanya saat perbaikan disetujui | Kasus Terbuka 409, Menunggu Persetujuan 409, Disetujui 201, Dilaksanakan 201, Verifikasi Ulang 409. Setelah kasus ditutup, penerimaan batal dan bukti 201. Setelah diterima ulang (lewat API) 409 lagi, dan riwayat tetap | PASS | KOR-AUD3-1797952214669-0, BA-UJI/49/AKHIR-R2 | – | – |
| I07 regresi r28-14 | PIC, paket 49, API | Ditolak bila satu survei "Temuan" | 409 "pemeriksaan bertahap Balai Tahap 4 Sesuai untuk setiap survei". Setelah Sesuai: 200 | PASS | – | – | – |
| I01 kalibrasi kurang | Penyedia, paket 46, API | Ditolak | 409 sebelum kalibrasi lengkap | PASS | – | – | – |
| I01 metode berbeda | Penyedia, paket 46, API | Ditolak | 409 saat metode Tahap 2 tidak sama dengan Tahap 1 | PASS | – | – | – |
| I01 multisurvei | Paket 46, delapan survei | Seluruh survei sampai Tahap 6 | Delapan survei disetujui, diaudit, diserahkan dan diterima | PASS dengan bantuan API pada PCI AI | – | Putaran 1, sebelum f29375e | – |
| I01 server menolak penerimaan yang belum lengkap | PIC, paket 49, API | Ditolak | Uji pertama: tersimpan walau syarat belum lengkap. Setelah r28-13: 409 dengan daftar kekurangan, sedangkan penerimaan lengkap di paket 46 tetap 200 | PASS setelah perbaikan | Masalah 3 | – | – |
| I02 formulir Lendutan | Empat role, paket 45, layar dan API | Dua formulir, lintas perangkat, versi basi ditolak, tanpa ganda | 9 dari 9 pemeriksaan sesuai, termasuk respons hilang dan pembatalan | PASS | – | – | – |
| I03 lampiran, riwayat, Storage | Empat role, paket 45, layar dan API | Berkas lama tetap bisa diunduh dan izinnya benar | SHA-256 berkas lama sama. Paket lain 404, tanpa login 401 | PASS | – | – | – |
| I04 kunci bukti dan isian Tahap 4 setelah Diterima | Penyedia, paket 45 dan 46, API | Ditolak | 409 untuk hapus berkas, ubah formulir Lendutan, dan ubah isian Tahap 4 | PASS | – | – | – |
| I04 kunci isian audit setelah Diterima | Penyedia dan PIC, paket 46, API | Ditolak | Uji pertama: 200, isian masih bisa diubah (data uji sudah dikembalikan). Setelah r28-13: 409 untuk ketiga tingkat audit, juga untuk PIC di Tahap 3B dan 4 | PASS setelah perbaikan | Masalah 4 | – | – |
| I04 pembukaan lewat Tindakan Perbaikan | PIC, Penyedia, Admin, paket 49, API | Survei terbuka sesuai kasus, lalu penerimaan batal saat kasus ditutup | Siklus lengkap, diulang setelah r28-13: revisi, setuju, perbaikan, uji ulang gagal lalu lulus, tutup. Admin 403, kasus ganda 409 | PASS | – | – | – |
| I04 Tindakan Perbaikan pada paket yang sudah Diterima, lewat layar | Direktorat, Penyedia, PIC, paket 44, layar (server lokal, 22 Desember) | Kasus terbuka, diperbaiki, ditutup, lalu paket diterima ulang | Direktorat menolak Audit 3 dan kasus KOR-AUD3-1797936113233-0 terbuka. Usulan, persetujuan PIC, pelaksanaan, uji ulang Lulus, dan penutupan tersimpan. Setelah ditutup: Tahap 4 Draft, audit 1–3 perlu ditinjau ulang, T2–T4 dan penerimaan batal. Setelah VALID, audit 1–3, termin, dan laporan diulang, paket Diterima dengan BA-LAYAR/44/T6/002. Paket 46 tidak berubah | PASS | Catatan kecil | – | – |
| I05 checklist Tahap 0 | Penyedia dan PIC, paket 46, layar dan API | Tersimpan, dapat diajukan dan direview | 7 dari 7 pemeriksaan sesuai, termasuk siklus pengajuan. PIC dapat mengunduh dokumennya | PASS | – | Butir wajib lampiran menunggu pertanyaan mentor 10 | Mentor |
| I06 periode 3B dan Temuan | Penyedia dan PIC, paket 46, layar dan API | Alur lengkap, versi dan izin terjaga | Diterima. Setelah rekaman baru, status menjadi Perlu Perbaikan, diajukan ulang, lalu diterima dengan BA baru. Versi basi 409 | PASS | BA-LAYAR/46/T3B/002 | – | – |
| I06 PIC menarik VALID | PIC, paket 49, API | Status kembali Draft dengan alasan | Draft dengan alasan tersimpan. Versi basi 409 | PASS | – | – | – |
| I06 penahanan sebagian saat koneksi putus | Penyedia, paket 48, kode simpan frontend dengan koneksi diputus pada rekaman kedua | Hasil parsial terbaca, lalu sisanya bisa dilanjutkan tanpa ganda | Periode tersimpan, 1 dari 2 rekaman ditahan, layar diberi pesan "1/2 rekaman telah dikonfirmasi". Baca ulang sesuai. Lanjutan menahan sisanya. Jumlah rekaman tetap 7. Kirim ulang dengan versi lama 409 | PASS | – | Diuji dengan fungsi simpan frontend dan API asli, bukan klik layar | – |
| I07 penyerahan Tahap 6 | Penyedia dan PIC, paket 46, layar | Satu aksi, tanpa konflik palsu | Delapan penyerahan dan delapan pemeriksaan. Masing-masing satu permintaan, semuanya 200 | PASS | – | – | – |
| I07 pemeriksaan per survei sebagai syarat penerimaan di server | PIC, paket 49, API online | Ditolak bila belum lengkap | Tahap 4: SQL r28-14 terpasang. Penerimaan dengan satu survei "Temuan" ditolak 409, dan penerimaan lengkap 200. Sebelumnya 15 dari 15 pemeriksaan lulus di Postgres terpisah. Tahap 6: penyerahan per survei tidak ada di sumber resmi, jadi tidak diwajibkan server | PASS untuk Tahap 4. BLOCKED untuk Tahap 6 | `r28-14-pemeriksaan-bertahap-applied.sql`, `r28-14-mundur.sql` | – | Mentor memutuskan penyerahan Tahap 6 |
| I07 konflik versi nyata | Penyedia, paket 47, API | Perubahan basi ditolak | Urutan properti berubah di server tanpa masalah. Versi basi 409 | PASS | – | Diuji pada keterangan uji, bukan dua akun di layar | – |
| I08 catatan wajib, audit Lulus | Penyedia, paket 49, API | Hanya jawaban bermasalah tanpa catatan yang ditolak | "Tidak" tanpa catatan 400. Draf, dengan catatan, dan "Tidak relevan" 200 | PASS | – | Catatan untuk jawaban Sesuai menunggu pertanyaan mentor 15 | Mentor |
| I08 catatan wajib, Temuan 3B dan Diterima dengan Catatan | PIC, paket 45 dan 46 | Tanpa catatan ditolak | 400 dari server. Untuk penerimaan, layar juga menahan | PASS | – | – | – |
| I09 laporan akhir Direktorat | Direktorat, paket 45, layar | Dapat dibaca dan diunduh, tidak dapat diubah | Sesuai | PASS | – | – | – |
| I09 tanpa berkas dan gangguan respons | Direktorat, paket 46, layar, 503 dari respons tiruan | Tampilan kosong berbeda dari gagal | "Belum ada dokumen" dan "Lampiran gagal dimuat" tampil berbeda. Tidak ada tombol ubah | PASS | – | – | – |
| I10 CSV | Empat role, paket 46, API | Preview, simpan, duplikat, baca ulang | Preview tidak tersimpan, 422 baris paket lain, 201 simpan, 409 duplikat, 403 untuk role lain. Impor tidak membuat kegiatan | PASS | – | Uji putaran 1 di lokal; hasil online di bagian "Lima gate online" | – |
| I10 bukti BA dan tujuh format BA | Empat role, paket 46 dan 49, API | Revisi beralasan, histori tetap | 201 simpan dan revisi, 400 tanpa alasan, 409 versi basi, 403 Penyedia. Tujuh format terbaca | PASS | – | Uji putaran 1 di lokal; hasil online di bagian "Lima gate online" | – |
| I10 CSV lewat layar | Penyedia, PIC, Direktorat, paket 47, layar, gate lokal menyala | Periksa, simpan, baca ulang, tolak duplikat | Server memeriksa 2 baris tanpa masalah, batch 5 tersimpan, terbaca di sesi baru. Unggah ulang: "Berkas ini sudah diimpor". PIC hanya membaca, tanpa tombol simpan. Kegiatan harian tetap 0 | PASS | Batch 5 | Di layar Direktorat riwayat ada di bagian tertutup; dari API terbaca 200 | – |
| I10 bukti BA lewat layar | PIC, paket 49, Tahap 4 tab BA, gate lokal menyala | Simpan, koreksi beralasan, histori tetap | Versi 1 tersimpan. Tombol koreksi mati sebelum alasan diisi. Versi 2 aktif, versi 1 menjadi riwayat. Sama setelah muat ulang | PASS | UJI_LAYAR_BA_61633 | – | – |
| I11 filter ruas dan ekspor | PIC, layar | Tabel, rekap dan CSV sama | Aktivitas 82 rekaman dan tindakan perbaikan 11 rekaman, sama antara semua dan ruas terpilih | PASS untuk satu ruas | – | – | – |
| I11 membandingkan dua ruas | – | Setiap ruas terpisah | Tidak dapat dibandingkan | BLOCKED | – | Data uji hanya punya satu ruas | Pemilik data |
| I12 Data Master | Admin, layar, 403 dan 503 dari respons tiruan | Data tampil dan kegagalan terlihat jelas | Katalog tampil. Pesan "Akses ditolak" dan "Layanan belum aktif" muncul dengan tombol Coba lagi | PASS | – | – | – |
| I12 peta | PIC dan Direktorat, layar | Titik sesuai rekaman | Masing-masing 50 titik survei tampil | PASS untuk data simulasi | – | Koordinat resmi belum ada | Pemilik data |
| I12 filter lintas Balai | – | Lingkup terjaga | Tidak dapat dibandingkan | BLOCKED | – | Paket uji hanya di satu Balai | Pemilik data |
| I13 daftar jatuh tempo 3B | Empat role, paket 46, API | Tenggat tepat dan sama untuk semua role | Satu kewajiban 3B, 24 Desember, H-7, sama untuk empat role | PASS | – | – | – |
| I13 kewajiban koreksi, kalibrasi dan tugas malam | Supabase, fungsi yang sama dengan tugas malam, tanggal disimulasikan | Tenggat tepat tanpa ganda | Kalibrasi: H-30, H-7, hari ini, terlambat. Koreksi yang dibuat di hari tenggat: tanpa H-30, lalu H-7, hari ini, terlambat. Paket yang sudah Diterima tidak diingatkan. Tidak ada butir ganda. Tugas malam sukses 18–21 Desember dan hanya menghitung yang terlambat | PASS | – | Tugas malam belum mengirim notifikasi atau membuka kasus; itu menunggu keputusan mentor | Mentor |
| I14 empat role | Empat role, API dan layar | Hak sesuai peran | 22 endpoint baca 200. 19 endpoint tulis hanya menerima role yang benar, Admin selalu 403, tanpa login 401. Sebelas menu tampil sesuai kewenangan tanpa galat server | PASS | – | – | – |
| I14 dua Balai dan dua organisasi Penyedia | – | Data tidak bocor antarorganisasi | Tidak dapat diuji | BLOCKED | – | Hanya ada satu organisasi Penyedia dan satu set akun uji | Anin menyediakan akun (pertanyaan mentor 12) |
| I15 migration dan gate | Lihat tabel berikutnya | Terpasang dan aman saat mati | Sesuai | PASS | – | – | – |
| I16 regresi Tahap 0–6, delapan survei | Tiga role, paket 46, layar dan API | Alur lengkap sampai diterima | Audit 1, 2 dan 3 Lulus, empat termin selesai, delapan survei diterima. Dibaca ulang empat role di semua tahap | PASS dengan bantuan API pada PCI AI | – | Putaran 1, sebelum f29375e. PCI AI tanpa API sudah lulus di paket 50 | – |
| I17 kesiapan deployment | Online, empat role | Hasil integrasi berjalan di server online | `main` 1931b39 online. Paket 52 dan 53 terbuka untuk empat role tanpa galat server. Simpan dan baca ulang lewat layar online berhasil | PASS | "Penerimaan akhir online" | – | – |

## Masalah yang ditemukan

### Masalah 1: uji produksi PCI AI tidak dapat dilengkapi di layar (frontend, selesai di f29375e)

- **Langkah:** pilih PCI metode AI di Tahap 1, buka Tahap 2 sebagai Penyedia, isi semua kolom PCI.
- **Hasil:** tetap "12 dari 16 persyaratan sesuai", jadi metode tidak dapat diajukan.
- **Penyebab:** `frontend/src/workflow/model.ts:822-826` mensyaratkan `segmentsWithinFive` (>50), `segmentsAtLeastFifteen` (≤12), `sections` (≥6) dengan `pciBenchmarkBalanced`, `repeats` (≥5) dengan `standardDeviation` (≤8), `f1Before` (≥0,8), dan `f1After` (≥0,9). `ProductionValidationChecklist.tsx` tidak menyediakan kolomnya untuk PCI AI.
- **Saran:** tambahkan kolom angka untuk nilai tersebut dan satu kotak centang "Enam seksi benchmark mewakili kategori kondisi". Backend sudah menerima semua isian ini.

### Masalah 2: V&V Bertahap PCI AI meminta tabel yang tidak ditampilkan (frontend, selesai di f29375e)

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

### Masalah 5: antrean simpan berhenti setelah satu perubahan ditolak (frontend, selesai di 864d7a5)

- **Langkah:** Tahap 3B, Keputusan Balai, sebagai PIC. Tulis catatan PCI, lalu selagi masih menyimpan pilih RNI dan pilih "Temuan" tanpa catatan, lalu pilih Lereng dan tulis catatan.
- **Hasil:** muncul "Uraian temuan wajib diisi sebelum meminta perbaikan." untuk RNI. Itu benar. Tetapi catatan Lereng tidak terkirim dan layar kembali ke catatan lama. Hanya satu permintaan simpan terkirim (untuk PCI). Tidak ada pesan tentang Lereng.
- **Pembanding:** langkah yang sama tanpa memilih "Temuan" menyimpan kedua catatan.
- **Penyebab:** di `frontend/src/hooks/usePackageStore.ts`, antrean hanya dilanjutkan oleh `finishSave` setelah sebuah penyimpanan selesai. Bila perubahan dari antrean ditolak atau tidak mengubah apa pun, `saveToServer` keluar lebih awal dan `finishSave` tidak dipanggil, sehingga sisa antrean tertahan.
- **Saran:** pada efek `drainTick`, lanjutkan ke antrean berikutnya bila `saveToServer` tidak memulai penyimpanan.
- **Uji ulang dengan 864d7a5:** 6 dari 6 lewat layar dengan API Tahap 3B asli di paket 48: penolakan di tengah antrean pada tiga jeda, pilih ulang nilai yang sama, pilih ulang di tengah antrean, dan konflik versi dari sesi lain. Saat konflik, sisa antrean sengaja tidak dikirim dan layar meminta pengguna memeriksa kembali.

### Catatan kecil

- Pada 3B, keputusan Balai yang dipilih cepat setelah menulis catatan dapat tidak tersimpan: selesai di f29375e, dan kasus pada masalah 5 selesai di 864d7a5.
- Paket dapat diterima dengan referensi laporan akhir tanpa berkasnya. Ini terjadi di paket 46 karena berkasnya terhapus saat uji. Apakah berkas wajib mengikuti pertanyaan mentor 10.
- Frontend, usulan Tindakan Perbaikan (Penyedia): pesan "Perubahan tidak disimpan. Aksi ini belum tersambung ke server." muncul saat formulir diisi cepat oleh skrip uji, padahal draf tersimpan di server (versi kasus naik dan isinya terbaca ulang). Dengan jeda 3 detik antarisian, pesan tidak muncul. Pesan berasal dari `usePackageStore.ts` baris 206 (f29375e). Di Tahap 3B, pesan yang sama muncul saat skrip memilih ulang nilai yang sudah tersimpan, jadi tidak ada yang perlu dikirim. Kemungkinan pemicunya sama di sini, tetapi belum dibuktikan. Dengan 864d7a5, pengisian cepat yang sama di paket 49 tidak lagi memunculkan pesan itu dan datanya tersimpan.
- Browser uji beberapa kali berhenti ("Page crashed") dan langkahnya lulus saat diulang. Kejadian ini sudah tercatat sejak 16 Desember, sebelum 864d7a5, jadi bukan akibat perbaikan ini. Tahap 2 paket 53 dibuka 15 kali berturut-turut: memori halaman tetap 28 MB dan tidak ada yang berhenti. Memori laptop uji sering tersisa sekitar 2 GB; itu dugaan penyebab, belum terbukti.
- Frontend, formulir "Buka temuan baru" di `CorrectionWorkspace.tsx`: hanya tampil bila layar dibuka bukan dari `/actions:`, sedangkan satu-satunya rute layar itu adalah `/actions:Koreksi berbukti`. Menurut kode, formulir ini tidak terjangkau. Kasus tetap bisa dibuka dari layar tahap asal.
- Selama kasus dari penolakan Audit 3 masih terbuka, data Tahap 6 di server tetap berisi penerimaan akhir. Penerimaan baru dibatalkan saat kasus ditutup, sesuai keputusan yang sudah ada. Tampilan selama masa itu diperiksa 22 Desember dengan membaca kode dan menjalankan fungsi status paket, bukan lewat layar dengan kasus terbuka: daftar paket menulis "Perlu tindak lanjut", dan dashboard tidak menghitungnya sebagai Diterima. Rincian Tahap 6 tetap menampilkan keputusan "Diterima" yang tercatat; layar Balai dan Direktorat juga menampilkan jumlah temuan terbuka, sedangkan ringkasan Penyedia dan Admin tidak. Ini bukan bug yang melanggar aturan yang kami temukan. Aturan resmi tentang label selama kasus terbuka tidak ditemukan, jadi tidak ada yang diubah.
- Audit Tingkat 2 panjang jalan memerlukan segmen yang cukup pendek: satu rekaman 1 km ditolak dengan pesan "unit terkecil melebihi batas 5%". Setelah segmen 0,05 km ditambahkan lewat layar, sampel terbentuk. Ini aturan layar, bukan bug.
- Tahap 4: mencatat status VALID mengosongkan referensi penyerahan untuk Balai. Urutan yang benar adalah VALID dulu, lalu referensi penyerahan.
- Audit npm frontend (dilaporkan Dirah, tidak diuji ulang di sini): dua temuan high pada dependency pengujian jsdom dan parse5 di f29375e. Dirah memperbaruinya di 864d7a5 dan melaporkan nol temuan.

### Masalah 6: bukti BA masih dapat ditambah lewat API setelah paket Diterima (backend, selesai)

- **Langkah:** sebagai PIC, kirim `POST /paket/49/bukti-ba` setelah paket 49 Diterima.
- **Hasil uji pertama:** 201. Layar sudah menahan ini dengan pesan "Paket telah diterima. Perubahan bukti mengikuti Tindakan Perbaikan."
- **Dampak:** kecil. Histori hanya bertambah, jadi bukti lama tidak hilang atau berubah, dan hanya PIC yang dapat melakukannya.
- **Perbaikan:** migrasi r28-15 (`backend/db-reference/r28-15-kunci-bukti-ba-applied.sql`) memakai kunci yang sama dengan isian audit. Bukti hanya terbuka lagi lewat Tindakan Perbaikan yang disetujui.
- **Uji:** 20 dari 20 pemeriksaan di database terpisah, termasuk kasus perbaikan, mundur, dan pasang ulang. Online di paket 49, 9 dari 9: bukti baru dan koreksi oleh PIC ditolak 409, tiga peran lain 403, dan riwayat empat versi terbaca sama oleh empat peran. Paket yang belum diterima tetap dapat diubah: online di paket 48, 8 dari 8, yaitu simpan baru dan koreksi 201, versi lama 409, Penyedia 403, dan kedua versi terbaca oleh empat peran. Pembukaan lewat Tindakan Perbaikan setelah r28-15 diuji di database terpisah, lalu diulang di paket 49 dengan server lokal dan database sebenarnya (lihat I04). Sidik bukti dan penerimaan semua paket Diterima sama sebelum dan sesudah pemasangan.

## Migration, gate, Storage dan isolasi

| Objek | Lingkungan/versi | Sebelum | Sesudah | Bukti read-only atau hasil uji | PASS / FAIL / BLOCKED | Pemilik |
|---|---|---|---|---|---|---|
| Migration 20261217142202 · fungsi, signature dan grants | Supabase Jala-Mutu | Terpasang | Tidak diubah | Ada di ledger, tidak dapat dijalankan tanpa login | PASS | Anin |
| Migration 20261217142206 · fungsi, signature dan grants | Supabase Jala-Mutu | Terpasang | Tidak diubah | Sama, ditambah uji 409 setelah diterima | PASS | Anin |
| Migration 20261217142210 · fungsi, signature dan grants | Supabase Jala-Mutu | Terpasang | Tidak diubah | Sama, ditambah hasil baca empat role | PASS | Anin |
| Migration 20261217142214 · trigger dan aturan catatan | Supabase Jala-Mutu | Terpasang | Tidak diubah | Uji 400 dan 200 pada I08 | PASS | Anin |
| Migration 20261221170517 (r28-13) · syarat dan kunci penerimaan | Supabase Jala-Mutu | Belum ada | Terpasang 22 Desember | Kedua celah terbukti sebelum, dan tertutup sesudah pemasangan | PASS | Anin |
| Migration 20261222132422 (r28-14) · pemeriksaan bertahap Tahap 4 | Supabase Jala-Mutu | Definisi r28-13 | Terpasang 22 Desember | Uji negatif, positif, dan regresi di paket 49. Rincian di bawah | PASS | Anin |
| Migration 20261222140826 (r28-15) · kunci bukti BA setelah Diterima | Supabase Jala-Mutu | Tidak ada pemicu pada tabel bukti BA | Terpasang 22 Desember | Rincian di masalah 6 | PASS | Anin |
| Gate Lendutan | Lokal dan online menyala | Mati, 503 | Menyala 22 Desember | Lihat "Lima gate online" | PASS | Anin |
| Gate riwayat berkas | Lokal dan online menyala | Mati, 503 | Menyala 22 Desember | Lihat "Lima gate online" | PASS | Anin |
| Gate jatuh tempo jika dipakai | Lokal dan online menyala | Mati, 503 | Menyala 22 Desember | Lihat "Lima gate online" | PASS | Anin |
| Gate CSV, BA dan lampiran terkait | Lokal dan online menyala | Mati, 503 | Menyala 22 Desember | Lihat "Lima gate online" | PASS | Anin |
| Storage · aktif, historis, penggantian dan hash | Supabase Jala-Mutu | – | – | Empat bucket privat, batas 10 MB. Hash berkas lama sama | PASS | Anin |
| RLS/izin · empat role | Supabase Jala-Mutu | – | – | Semua tabel publik memakai RLS dan tidak dapat ditulis langsung. Uji peran pada I14 | PASS | Anin |
| RLS/izin · dua Balai dan dua organisasi | – | – | – | Akun uji belum tersedia | BLOCKED | Anin |

**Cakupan klaim "data paket lama tidak berubah".** Klaim ini hanya untuk putaran pertama: sidik 42 tabel dan 630 baris milik paket bernomor di bawah 45, diambil sebelum dan sesudah uji putaran itu. Klaim ini tidak berlaku lagi untuk paket 44, karena paket itu kemudian sengaja dipakai untuk uji Tindakan Perbaikan (I04): penerimaannya batal lalu diterima ulang dengan BA-LAYAR/44/T6/002. Sidik lengkap tidak diambil ulang setelah itu. Pada pembacaan 22 Desember malam, paket 46, 50, dan 51 masih Diterima dengan nomor BA yang sama.

### Lima gate online

Dinyalakan 22 Desember malam, satu per satu, dengan persetujuan Anin. Setelah setiap restart server sehat, lalu fitur diuji lewat API online dengan akun yang login. Tidak ada gate yang perlu dikembalikan.

| Urutan dan gate | Paket simulasi | Hasil | PASS / FAIL |
|---|---|---|---|
| 1. RIWAYAT_LAMPIRAN_R28_RPC | 47 | 13 dari 13. Unggah, ganti, riwayat terbaca empat role, berkas lama terunduh dengan hash sama. Paket lain 400/404, Admin dan PIC tidak dapat mengganti berkas Penyedia (403), tanpa login 401 | PASS |
| 2. JATUH_TEMPO_R28_RPC | Semua paket yang boleh dilihat | 5 dari 5. Satu tugas terlambat (paket 34), tanpa butir ganda, tanpa login 401 | PASS |
| 3. STAGE6_R28_FORMULIR_RPC | 47 | 19 dari 19. Dua formulir dalam satu paket, isi terbaca ulang, versi basi 409, isian dan tanggal salah 400, role lain 403, formulir batal terkunci, paket 46 yang sudah Diterima 409 | PASS |
| 4. BUKTI_BA_R28_RPC | 49 | 13 dari 13. Simpan, revisi beralasan, histori dua versi terbaca empat role, versi basi 409, tanpa alasan 400, role lain 403 | PASS |
| 5. IMPOR_CSV_R28_RPC | 47 | 13 dari 13. Periksa tanpa simpan, simpan, baca ulang empat role, isi sama 409, baris paket lain 422, role lain 403, tidak membuat kegiatan | PASS |

Uji layar di website online:

- CSV: Penyedia memeriksa dan menyimpan berkas (batch 7). Batch itu terbaca lagi di sesi baru oleh Penyedia dan PIC.
- Bukti BA, formulir Lendutan, dan riwayat berkas: simpan dan baca ulang lewat layar online diuji 23 Desember, lihat "Penerimaan akhir online".
- Jatuh tempo: hanya API. Frontend 864d7a5 tidak memiliki layar yang memanggil `/jatuh-tempo`, jadi tidak ada layar yang dapat diuji. Versi laporan sebelumnya menulis fitur ini sudah diuji lewat layar lokal; itu keliru.
- Paket 50 dan 51: empat role membuka Tahap 2 dan Tahap 6 tanpa galat server, tetap Diterima.

Percobaan pertama bukti BA memakai paket 48 dan gagal karena paket itu tidak punya kegiatan berstatus Tercatat. Itu kesalahan data uji, bukan fitur.

### Penerimaan akhir online

Dijalankan 23 Desember di https://sistem-jala-mutu.vercel.app dengan `main` 1931b39, setelah penggabungan. Penulisan hanya ke paket simulasi 48 dan 49.

| Yang diuji | Cara | Hasil | PASS / FAIL |
|---|---|---|---|
| Baca paket 52 dan 53, Tahap 2 dan Tahap 6, empat role | Layar | Tahap 2 lengkap (16 dari 16 dan 11 dari 11), Tahap 6 Diterima, tanpa galat server. Pada percobaan pertama browser uji berhenti saat role Admin; diulang 12 dari 12 | PASS |
| Antrean simpan Tahap 3B (masalah 5) | Layar, PIC, paket 48 | 6 dari 6: penolakan di tengah antrean (0, 150, 500 ms), pilih ulang nilai yang sama, konflik versi 409. Bacaan Tahap 0–2 memakai tiruan, API Tahap 3B asli | PASS |
| Tindakan Perbaikan pada paket Diterima | Layar, tiga role, paket 49; bukti BA lewat API | 11 dari 11, dari penolakan Audit 3 sampai kasus ditutup dan penerimaan batal. Bukti BA hanya terbuka saat kasus Disetujui atau Dilaksanakan | PASS |
| Formulir Lendutan | Layar, paket 49 | PIC membuat dan mengubah (versi 2). Empat role membaca isi yang sama di sesi baru; hanya PIC punya tombol simpan | PASS |
| Riwayat berkas | Layar, paket 49 | Penyedia mengunggah lalu mengganti berkas. Empat role mengunduh versi lama dengan isi yang sama | PASS |
| Bukti BA | Layar, PIC, paket 49 | Simpan, koreksi terkunci sebelum alasan diisi, versi 2 aktif, tetap ada setelah muat ulang | PASS |
| Jatuh tempo | API, empat role | 5 dari 5, tanpa login 401 | PASS untuk API. Tidak ada layarnya |
| r28-14 dan r28-15 | API, paket 49 | Penerimaan dengan IRI "Temuan" 409. Setelah diterima ulang, bukti BA dan formulir Lendutan baru 409, riwayat tetap | PASS |
| Penerimaan ulang paket 49 | API | BA-UJI/49/ONLINE-R3. Layar menahannya karena isian formulir IRI paket ini dibuat lewat API dan tidak lengkap; itu perilaku yang benar | PASS lewat API |

Batasan: keputusan "Diterima" lewat layar dibuktikan di server lokal dengan kode dan database yang sama (paket 52 dan 53), tidak diulang di website online. Setelah uji, paket 44, 46, 50, 51, 52, dan 53 tetap Diterima dengan nomor BA yang sama untuk empat role.

### Kondisi sebelum lima gate online dinyalakan

Diambil 22 Desember malam, hanya membaca.

| Hal | Kondisi |
|---|---|
| Kode online | `main` 1e75d06 |
| Kesehatan server | Satu jawaban 502 pada permintaan pertama, lalu 200 setelah 13 detik dan 200 terus pada 11 cek berikutnya. Penyebab 502 belum dipastikan dari log Render; polanya mirip server yang baru bangun. Pola yang sama terulang malam harinya: 502, lalu 200 setelah 17 detik, lalu normal |
| STAGE6_R28_FORMULIR_RPC (formulir Lendutan) | Belum didefinisikan di Render, mati, 503 |
| RIWAYAT_LAMPIRAN_R28_RPC (riwayat berkas) | Belum didefinisikan di Render, mati, 503 |
| JATUH_TEMPO_R28_RPC (jatuh tempo) | Belum didefinisikan di Render, mati, 503 |
| IMPOR_CSV_R28_RPC (CSV) | Belum didefinisikan di Render, mati, 503 |
| BUKTI_BA_R28_RPC (bukti BA) | Belum didefinisikan di Render, mati, 503 |
| Fitur lama (Tahap 6, lampiran) | 200 untuk Penyedia dan PIC |
| Pemulihan | Ubah gate yang bermasalah ke `false` atau hapus dari Render, lalu tunggu server restart. Tidak perlu mengubah database |

Urutan yang dipakai: riwayat berkas, jatuh tempo, formulir Lendutan, bukti BA, CSV. Dua yang pertama hanya membaca data. Setelah setiap restart: cek kesehatan, hak akses, simpan, baca ulang, penolakan, dan fitur lama. Bila satu gagal, gate itu dimatikan dan urutan dihentikan.

### Pemeriksaan sebelum pemasangan r28-14

Semua hanya membaca database aktif, dilakukan sebelum r28-14 dipasang.

| Pemeriksaan | Hasil |
|---|---|
| Definisi aktif dibandingkan arsip r28-13 | Isi ketiga fungsi sama (sidik tanpa spasi) |
| Berkas mundur | Isinya sama dengan definisi aktif sekarang, jadi mundur mengembalikan keadaan ini |
| Trigger | Empat trigger penjaga aktif: periode 3B, penyerahan Tahap 4, audit, dan penerimaan |
| Signature dan izin | Signature tidak berubah. Ketiga fungsi hanya dapat dijalankan pemilik database |
| Identitas survei | Dicocokkan dengan kode survei kontrak, aturan yang sama dengan penyimpanan Tahap 4 |
| Paket yang sudah Diterima | Delapan paket memenuhi syarat tambahan r28-14. Paket 33 dan 42 diterima sebelum r28-13 dan belum memenuhi sebagian syarat r28-13; keduanya tidak diubah, tetapi akan ditolak bila isi penerimaannya diubah |
| Sumber resmi | Laporan sebelumnya menyebut diagram 03 memuat pemeriksaan bertahap per survei. Itu tidak tepat. Diagram 03 memuat pemeriksaan Pengguna Jasa dan BA Verval sebelum BA Penerimaan. Pemeriksaan bertahap per jenis survei berasal dari diagram 02 dan formulir "Checklist/BA Verifikasi dan Validasi Bertahap". Tidak ditemukan kalimat resmi yang menulis bahwa penerimaan akhir ditolak bila satu survei belum "Sesuai" |

Artinya, r28-14 adalah penjaga konsistensi, bukan aturan baru dari kalimat resmi. Server sudah mewajibkan semua survei "Sesuai" sebelum status VALID, dan penerimaan mewajibkan VALID. Celah yang ditutup r28-14, menurut pembacaan fungsi server: lewat API, PIC dapat mengubah keputusan survei setelah VALID tanpa menarik status VALID.

### Pemasangan dan uji r28-14

Terpasang 22 Desember malam, migrasi 20261222132422, dengan persetujuan Anin. Diuji lewat API online di paket simulasi 49.

| Uji | Hasil |
|---|---|
| Celah terbukti | PIC dapat mengubah IRI menjadi "Temuan" sementara status tetap VALID |
| Negatif | Penerimaan ditolak 409. Yang disebut kurang hanya pemeriksaan bertahap Tahap 4 |
| Aturan lama r28-13 | Tanpa nomor BA tetap ditolak 409 |
| Positif | Setelah IRI kembali "Sesuai" dan syarat lengkap, penerimaan 200. Paket 49 kini Diterima dengan BA-UJI/49/R28-14 |
| Paket yang sudah Diterima | Tidak ada baris penerimaan yang berubah saat pemasangan. Paket 44, 45, 46, 50, dan 51 tetap Diterima dengan versi yang sama setelah semua uji |
| Izin | Fungsi tetap hanya dapat dijalankan pemilik database |

## Kesiapan sistem

Diperbarui 23 Desember setelah penerimaan akhir online.

- **Status yang diusulkan:** siap pengujian terintegrasi. Belum siap operasional terbatas.
- **Ringkasan bukti:** PCI Manual dan PCI AI sampai "Diterima" lewat layar. Simpan cepat 3B, penahanan saat koneksi putus, CSV, bukti BA, jatuh tempo, dan Tindakan Perbaikan PASS. Masalah 1 sampai 6 selesai. Yang online `main` 1931b39 (frontend 864d7a5), lima fitur baru menyala, dan r28-14 serta r28-15 terpasang.
- **Tidak ada FAIL terbuka. Masih BLOCKED:**
  - Isolasi antar-Balai dan antarorganisasi Penyedia.
  - Penyerahan per survei Tahap 6 di server, dan notifikasi otomatis tugas malam: menunggu mentor.
- **Pemulihan:** kode dapat dikembalikan ke `main` 1e75d06. Cara mundur SQL tertulis di setiap berkasnya.

### Prasyarat setiap BLOCKED

| Skenario | Prasyarat | Penanggung jawab | Tindakan agar bisa lanjut |
|---|---|---|---|
| Penyerahan Tahap 6 per survei di server | Keputusan apakah ini aturan resmi | Mentor | Jika wajib, server ditambah aturan yang sama dengan layar |
| Dua ruas, dua Balai, dua organisasi Penyedia | Tempat uji terpisah beserta data dan akunnya. Anin memutuskan 22 Desember untuk tidak membuat proyek Supabase baru sekarang | Anin | Diuji sebelum sistem dipakai lebih dari satu perusahaan Penyedia |
| Notifikasi dan kasus otomatis dari tugas malam | Keputusan aturan | Mentor | Tugas malam saat ini hanya menghitung yang terlambat |

## Kebutuhan data resmi

Data simulasi tidak dipakai sebagai data resmi, dan aturan bisnis tidak ditetapkan dari asumsi.

**Menahan pengujian teknis** (bisa diganti data simulasi yang diberi label jelas, bila diizinkan):

| Kebutuhan | Yang ditahan | Pemilik |
|---|---|---|
| Ruas kedua dalam satu paket | Filter ruas dan konsistensi ekspor | Anin (simulasi) atau pemilik data |
| Balai kedua dengan paket dan akun PIC | Cakupan paket dan peta lintas Balai | Anin (simulasi) atau pemilik data |
| Organisasi Penyedia kedua dengan akun | Penolakan baca, tulis, dan unduh paket orang lain | Anin (simulasi), pertanyaan mentor 12 |

**Menahan kesiapan operasional** (tidak boleh diganti data karangan):

| Kebutuhan | Dipakai untuk | Pemilik |
|---|---|---|
| CSV master ruas Pak Hary | Daftar ruas resmi, kode ruas, panjang | Pak Hary |
| Dataset 2025 Mas Kiki | Data pembanding dan drainase 2025 | Mas Kiki |
| Koordinat dan geometri ruas resmi | Peta dan titik survei (sekarang 50 titik simulasi) | Pemilik data |
| Referensi Balai dan provinsi resmi | Cakupan PIC Balai dan laporan | Pemilik data |
| Jembatan, lereng, objek, titik referensi | Objek pekerjaan dan impor CSV berobjek | Pemilik data |
| Akses SMD, LRS, INVI-J, API Channel | Unggah dan validasi otomatis Tahap 4 | Direktorat, perlu izin dan kontrak (pertanyaan mentor 8) |

## Rujukan masalah tersisa

- **Frontend, Dirah:** tidak ada bug terbuka yang menahan. Satu catatan kecil tersisa: formulir "Buka temuan baru" tidak terjangkau dari menu. Daftar jatuh tempo server juga belum punya layar; ini opsional menurut kesepakatan.
- **Data dan akun, Anin bersama pemilik data:** lihat "Kebutuhan data resmi".
- **Mentor:** 17 pertanyaan pada dokumen 07 masih terbuka, ditambah pertanyaan 18: apakah penyerahan per survei di Tahap 6 (diajukan Penyedia, diperiksa Balai) wajib sebelum BA Penerimaan? Diagram 03 memuat BA Verval Pengguna Jasa dan Direktorat sebelum BA Penerimaan, tanpa penyerahan per survei di Tahap 6. Sampai dijawab, server tidak mewajibkannya.
