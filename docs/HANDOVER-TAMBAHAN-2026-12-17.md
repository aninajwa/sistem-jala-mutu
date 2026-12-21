# Tambahan handover 17 Desember 2026

Melengkapi `HANDOVER-INDUK-2026-12-17.md`. Bila berbeda, dokumen ini yang berlaku. Commit acuan: commit di branch `backend` yang memuat dokumen ini (sebelumnya `dd8dd57`).

**Status: keempat SQL terpasang di Supabase Jala-Mutu pada 17 Desember 2026. Kode backend sudah online sejak 17 Desember 2026, sedangkan ketiga gate baru di server online masih mati.** Hasil uji lewat browser: `docs/LAPORAN-HASIL-INTEGRASI-2026-12-21.md`.

| Pekerjaan | SQL (`backend/db-reference/`) dan migrasi | Gate baru | Keadaan sekarang |
|---|---|---|---|
| 1. Formulir penerimaan Lendutan | `r28-9-formulir-lendutan`, `20261217142202` | `STAGE6_R28_FORMULIR_RPC` | Menunggu backend online dan gate |
| 2. Pengaman bukti setelah Diterima dan riwayat berkas | `r28-10-pengaman-bukti`, `20261217142206` | `RIWAYAT_LAMPIRAN_R28_RPC` (hanya riwayat) | Pengaman **sudah berlaku** |
| 3. Pengingat jatuh tempo | `r28-11-jatuh-tempo`, `20261217142210` | `JATUH_TEMPO_R28_RPC` (hanya endpoint) | Tugas malam **sudah** memakai jadwal baru |
| 4. Catatan wajib untuk jawaban bermasalah | `r28-12-catatan-wajib`, `20261217142214` | Tidak ada | **Sudah berlaku** |

## 1. Formulir penerimaan Lendutan

Menggantikan usulan di bagian 5 handover induk.

### Hasil pencocokan dengan formulir asli

- Satu formulir asli memuat **satu** alat, satu periode, dan lima baris ruas. Jadi satu baris per paket dan survei tidak cukup. Satu paket sekarang boleh punya beberapa formulir, masing-masing dengan UUID sendiri, dan tidak saling menimpa. Lebih dari lima ruas memakai formulir berikutnya.
- Formulir penerimaan **tidak** punya isian khusus FWD, LWD, atau BB; bedanya hanya pilihan Jenis Alat. Perbedaan metode ada di bagian kalibrasi dokumen yang sama.
- Dua puluh tiga isian wajib di handover induk benar, tetapi kurang satu syarat: tabel rincian data (T48) perlu minimal satu baris ruas yang lengkap. Baris yang baru terisi sebagian dihitung belum lengkap.
- Audit Direktorat (`t49:r4`) tertulis "jika diperlukan". Server mewajibkannya hanya bila `applicable:t49:r4` = `yes`.

### Endpoint

Alamat dasar: `/api/paket/:id/tahap6-r28/formulir/LENDUTAN`

| Permintaan | Guna |
|---|---|
| `GET` | Semua formulir paket yang belum dibatalkan |
| `PUT /:formulirId` | Simpan satu formulir. `formulirId` = UUID buatan layar, `expected_version` 0 untuk formulir baru |
| `DELETE /:formulirId?versi=` | Batalkan formulir yang salah dibuat. Datanya tetap tersimpan |

Contoh simpan draf:

```json
PUT …/formulir/LENDUTAN/11111111-1111-4111-8111-111111111111
{ "expected_version": 0,
  "dokumen_id": "5e082f210ca6976a-acceptance",
  "sha256": "744ef5182ea246e0b6b8a68865cde6e4819a433f39be5700e46e05061dd76e8f",
  "jawaban": { "t47:r1:c2": "FWD" } }
```

Jawaban (daftar `belum_diisi` dipotong; aslinya 23 butir):

```json
{ "data": {
  "formulir_id": "11111111-1111-4111-8111-111111111111",
  "dokumen_id": "5e082f210ca6976a-acceptance",
  "sha256": "744ef5182ea246e0b6b8a68865cde6e4819a433f39be5700e46e05061dd76e8f",
  "versi": 1, "jawaban": { "t47:r1:c2": "FWD" },
  "lengkap": false, "terkunci": false,
  "belum_diisi": [ { "kunci": "paragraph:p127:s0", "label": "Nomor" }, { "kunci": "paragraph:p127:s1", "label": "Tanggal" } ],
  "catatan_kurang": [],
  "dibuat_pada": "2026-12-17T14:17:22.733+00:00", "diubah_pada": "2026-12-17T14:17:22.733+00:00" } }
```

`GET` memberi array dengan bentuk yang sama. Paket tanpa formulir memberi array kosong.

`jawaban` selalu dikirim **utuh**, bukan hanya yang berubah. Setelah timeout, kirim ulang dengan UUID dan versi yang sama: bila simpanan pertama sudah masuk, jawabannya 409, lalu baca ulang.

### Aturan

| Kode | Arti |
|---|---|
| 400 | Bentuk salah, kunci di luar formulir, pilihan tidak tercetak di formulir, tanggal atau angka tidak sah, versi dokumen berbeda, atau paket tidak memuat Lendutan |
| 403 | Bukan PIC Balai paket |
| 404 | Paket atau formulir tidak ditemukan |
| 409 | Versi basi, formulir sudah dibatalkan, atau paket sudah diterima |
| 503 | Gate mati, atau database sibuk. Baca teksnya |

- Tulis: PIC Balai paket. Baca: Penyedia paket, PIC Balai, Direktorat, Admin.
- Batas: 100 kunci, 4.000 karakter per isian. Tanggal `YYYY-MM-DD`. Panjang ruas boleh memakai koma atau titik. Jumlah titik bilangan bulat.
- `catatan_kurang` berisi kolom catatan yang perlu diisi bila jawabannya: Tidak Dilaksanakan, Belum Ditindaklanjuti, Tidak Memenuhi Persyaratan, Diterima dengan Catatan, Ditolak, Tidak Lengkap, atau Perlu Perbaikan. Status per ruas (T48) tidak punya kolom catatan di formulir.
- Formulir terkunci setelah paket diterima. `terkunci` memberi tahu layar.
- Setiap simpan dan pembatalan dicatat di `audit_trail`, nilai lama dan baru.

**Sengaja belum ada:** server belum menahan keputusan "Diterima" karena formulir belum lengkap, dan belum membandingkan hasil formulir dengan keputusan paket. Yang pertama menunggu layar siap, yang kedua menunggu mentor (pertanyaan 16).

## 2. Pengaman bukti setelah Diterima

**Pembukaan lewat tindakan perbaikan.** Dulu satu tindakan perbaikan yang disetujui membuka bukti seluruh paket. Sekarang yang terbuka hanya bukti milik kasus itu (`<paket>::correction::<kasus>`) dan bukti yang terkait:

- tahap bukti sama dengan `blockedStage` kasus, dan jenis surveinya sama bila kasus menyebut survei;
- untuk kasus dengan `linkedRecordId`, bukti sesi yang terbuka hanya sesi itu;
- untuk Verval 14 hari dengan `cyclePeriod`, hanya periode itu.

Setelah kasus ditutup, penerimaan akhir batal seperti sebelumnya. Bagian lain baru terbuka saat itu, sampai paket diterima kembali.

**Keterangan bukti (`lampiran-tautan`).** PIC Balai dan Direktorat tidak dapat lagi mengubah atau menghapus keterangan setelah paket diterima. Menambah tetap boleh, karena PIC masih mengunggah Berita Acara sesudah menerima. Pelanggaran dijawab 409.

**Riwayat berkas.**

- `GET /paket/:id/lampiran/riwayat?kunci=` (kunci boleh tidak dikirim): berkas yang diganti atau dihapus, terbaru dulu.
- `GET /paket/:id/lampiran/riwayat/:lampiranId/berkas`: unduh berkas lama, ukuran dan SHA-256 dicek.

```json
{ "data": [ { "lampiran_id": 8, "kunci": "1:stage4:documents:1", "nama_file": "a.pdf", "mime": "application/pdf", "ukuran": 10, "sha256": "…",
  "alasan": "DIGANTI", "pengganti": { "lampiran_id": 12, "nama_file": "b.pdf", "sha256": "…", "diunggah_pada": "…" },
  "diunggah_pada": "…", "dihapus_pada": "…", "diunggah_oleh_peran": ["penyedia_jasa"], "dihapus_oleh_peran": ["penyedia_jasa"] } ] }
```

**Belum dipersempit:** isian data (bukan berkas), misalnya termin, masih terbuka untuk Penyedia selama ada tindakan perbaikan yang disetujui.

## 3. Pengingat jatuh tempo

Tugas malam dulu membaca tabel lama dan dapat membuka kasus sendiri di tabel lama. Sekarang sumbernya periode 3B, tenggat tindakan perbaikan, dan masa berlaku kalibrasi. Tugas malam tidak membuka kasus apa pun; itu menunggu keputusan mentor.

`GET /jatuh-tempo` memberi daftar untuk paket yang boleh dilihat pengguna:

```json
{ "data": [ { "paket_id": 1, "nama_paket": "Uji lokal", "jenis": "VERVAL", "rujukan": "1",
  "judul": "Verifikasi dan validasi internal periode 1", "jatuh_tempo": "2026-12-20", "sisa_hari": 3, "status": "H-7" } ] }
```

`jenis`: `VERVAL`, `KOREKSI`, `KALIBRASI`. `status`: `H-30`, `H-7`, `HARI_INI`, `TERLAMBAT`. Batasnya sama dengan layar sekarang dan tanggalnya memakai waktu Jakarta. Layar tidak wajib memakai endpoint ini.

## 4. Catatan wajib untuk jawaban bermasalah

Server menolak (400) tiga kiriman berikut. Layar sekarang sudah memintanya, jadi kiriman yang sah tidak berubah:

1. Audit "Lulus" dengan jawaban seperti Tidak, Tidak Sesuai, Belum, Rusak, Terlambat, Perlu Perbaikan, atau Ditolak tanpa catatan pada butir itu. Draf tetap boleh disimpan.
2. Keputusan "Temuan" Balai di Tahap 3B tanpa uraian.
3. "Diterima dengan Catatan" tanpa catatan penerimaan.

"Tidak Ada Data", "Tidak Relevan", "Tidak Diperlukan", dan butir yang dinyatakan tidak berlaku tidak ikut. Catatan untuk jawaban "Sesuai" tidak diperiksa server sampai mentor menjawab pertanyaan 15.

## 5. Laporan akhir untuk Direktorat di Tahap 6

Server sudah mengizinkan Direktorat membaca berkasnya. Yang kurang di layar: tab dokumen pada `Stage6MonitoringOverview.tsx` hanya menulis "Laporan akhir: Tersedia". Perlu daftar lampiran baca saja untuk lingkup `<paket>:stage6-report`. Ini masuk daftar kerja frontend.

## 6. Hasil uji

| Uji | Hasil |
|---|---|
| SQL di Postgres lokal, alur Tahap 1–6 dan aturan baru | 210 lulus, 0 gagal (129 di antaranya uji lama) |
| Tiap SQL dilepas satu per satu | Ujinya gagal, jadi uji memang memeriksa SQL itu |
| Backend `npm test` | 400 dan 53 lulus, 0 gagal |
| Backend `npm run typecheck` | Bersih |
| Database Jala-Mutu sesudah pemasangan | 18 fungsi sama persis dengan versi yang diuji; data audit, verval, penerimaan, lampiran, tautan, dan paket tidak berubah; tabel formulir tertutup dari akses langsung |
| Tugas malam dijalankan sekali di Jala-Mutu | Menghitung 1 tindakan perbaikan terlambat (paket 34), tidak membuka kasus |

Belum diuji: situs online, browser, dan akun sungguhan.

## 7. Urutan menyalakan

1. SQL dipasang (selesai 17 Desember), lalu backend dinaikkan. Gate tetap mati.
2. Layar selesai disambungkan.
3. Gate dinyalakan: formulir Lendutan, riwayat berkas, jatuh tempo, lalu `IMPOR_CSV_R28_RPC` dan `BUKTI_BA_R28_RPC`.
4. Aturan yang menahan penerimaan ditambahkan setelah mentor menjawab.

## 8. Perubahan uji integrasi (bagian 11 handover induk)

- Temuan 7 menjadi syarat lulus: setelah timeout, layar membaca ulang server sebelum menulis "tidak disimpan".
- Uji akhir juga mencakup: delapan survei online, semua peran, satu siklus Tindakan Perbaikan, data tetap ada di perangkat lain, ketepatan laporan dan kepatuhan, serta pemisahan dua Balai dan dua Penyedia setelah akunnya tersedia.
- Tidak boleh melewati validasi atau mengubah penyimpanan browser.

Masih terbuka dan tidak kami putuskan sendiri: penerimaan per output, volume, termin, dan identitas temuan.
