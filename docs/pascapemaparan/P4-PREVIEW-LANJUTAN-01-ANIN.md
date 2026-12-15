# P4 — Koreksi pascapreview 01 (12 Desember 2026)

Baseline Git: 03a0cea; baseline file: P4 PREVIEW KUMULATIF yang terpasang.

## Perubahan nyata
- Tahap 4: routeLengthDeviation dan topologyErrors opsional. Tidak ada nilai default 0; nilai 0 eksplisit tetap sah. Input kosong menghapus field dari payload, bukan mengirim null. Domain menolak nilai hilang sebagai lulus.
- Audit: label checklist visual Tingkat 1 untuk paket tanpa PCI tidak lagi menyebut foto PCI. Key lama tetap digunakan agar keputusan tersimpan tidak berubah. Tidak mengubah checklist teknis atau sampling.
- Termin: status berdasarkan complete dan progress tercatat; tanpa progres ditampilkan Belum ada progres, bukan status pembayaran atau jadwal.

## API dan kebutuhan Anin
Referensi backend/db-reference/20261205180000-stage4-kesiapan-lokal-applied.sql: pemeriksaan tipe hanya untuk field yang hadir, dua field numerik tidak boleh null, p_data menggantikan data tersimpan, expected_version diperiksa. Uji aktual PUT /paket/:id/tahap4-r28 dan GET ulang: kosong -> 0 -> kosong; field lain tetap, versi naik, role Penyedia saja boleh mengubah, konflik 409. PIC tidak boleh menimpa angka. Nilai nol historis yang sudah tersimpan tidak bisa dibedakan dari nol default lama tanpa riwayat; jangan migrasi atau menghapus otomatis.

## Arahan mentor
Transkrip revisi presentasi.txt baris 63, 83, 162, 170: attachment langsung di checklist relevan, checklist resmi tidak dihapus, catatan tetap. Baris 140: Pak Ade meminta hasil dapat diunduh sebagai laporan; bukan bukti bahwa akses preview lampiran sudah selesai. Baris 183,187: hierarki temuan dan termin berbentuk checklist dengan catatan.

## Belum selesai
RNI/LRS per jenis survei dan gate VALID sesuai mekanisme masing-masing; attachment/readback lintas role; identitas temuan persisten; penerimaan parsial ruas/periode/volume/satuan; catatan dan keputusan termin Balai (kontrak endpoint/payload, role, expected_version, snapshot bukti, 403/409 dan riwayat masih perlu disepakati); API sumber dan jadwal resmi. Tidak membuat endpoint fiktif.

## QA
40 tes terisolasi lulus dengan loader TypeScript dan mock auth/client yang menolak jaringan. Percobaan tanpa mock terhambat @supabase/supabase-js. Full typecheck, build, browser, API aktual dan Windows installer belum diuji untuk delta ini. Pengujian penuh dilakukan installer di laptop. Tidak mengubah backend/database/Git.
