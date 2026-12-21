# Pembaruan matriks A–D

Baca bersama `../FINALISASI-INTEGRASI/MATRIKS-A-D.md` untuk butir yang tetap berlaku, serta Handover Anin–Claude untuk audit route dan SQL.

| Kelompok | Bukti dan perubahan sejak kandidat 49 payload | Batas |
|---|---|---|
| A1 PCI | Regresi kalibrasi resmi Manual/AI dan penyerahan melalui adapter versi Tahap 6. | Keputusan akhir melalui layar terautentikasi memerlukan paket uji resmi. |
| A2/A3 | Semantik urutan JSON penyerahan, CAS yang bergantung gate, penarikan VALID berdasarkan review tetap diuji. | CAS lintas pengguna produksi belum dibuktikan. |
| A4 | Debounce Tahap 3B tetap scoped. Penahanan mendeteksi commit sebagian dan membaca ulang. | Atomicity dua endpoint menunggu kontrak server. |
| A5/A6 | Tahap 0 memberi cek versi dan draf bertahan. Lendutan melakukan GET rekonsiliasi setelah timeout/409, tidak retry mutasi otomatis. | Ketika GET belum menampilkan perubahan, UI menyatakan hasil belum pasti dan meminta baca ulang. |
| B1/B2/B3/B5/B6/B8/B10/B11 | Payload dan regresi status berdasarkan checklist, evidence wajib, form read-only, laporan ruas, histori koreksi, data master/peta tetap dibawa dari kandidat sebelumnya. Laporan akhir Direktorat membedakan gagal dan kosong. | Katalog resmi dan QA lintas organisasi menunggu data dan akses. |
| B4 | Catatan audit untuk jawaban bermasalah; pengecualian Tidak Ada Data, Tidak Relevan, Tidak Diperlukan, applicability dan status PCI diperiksa. | Catatan positif mengikuti keputusan mentor. |
| B7/B9 | Lock bukti per lingkup kasus, sesi/jenis/periode; akses lihat/unduh; tambah BA sah; file lama dari server. Penahanan sebagian dilaporkan dan direkonsiliasi. | Server tetap otoritas akhir, objek historis belum diuji di Storage aktif. |
| C1 | UUID Lendutan, banyak formulir, seluruh map per PUT, versi, pembatalan, daftar kelengkapan dan catatan server. | Gate mati menurut Anin. Relasi keputusan paket masih menunggu kebijakan. |
| C2/C3/C4 | CSV dan bukti BA dari kandidat sebelumnya; history berkas tambahan; kontrol pengganti berkas pada kunci server yang sama. | Aktivasi bertahap dan koneksi editor/snapshot perlu staging. |
| C5 | PUT catatan/keputusan dan GET jatuh tempo diaudit; inbox tidak digandakan. | API jadwal dipertahankan opsional sesuai handover. |
| D1–D5 | QA unit, frontend adapter, domain, izin, guard, notifikasi, build dan Chromium, sesuai log QA. Audit dependency terarah. | Windows asli untuk payload baru dan uji aktif tetap perlu. Bukti Windows 49 payload bukan hasil untuk versi baru. |
