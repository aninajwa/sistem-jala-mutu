# Kelanjutan P6B

P6A sudah memakai proyeksi paket existing pada dashboard, navigator sumber dan CSV existing. Kode monitoring tidak menyimpan data monitoring atau merekayasa keputusan mutu. Angka dashboard adalah hasil keputusan dan status tercatat; persentase skor lintas Balai, bobot, dan urutan ranking memerlukan ketetapan.

| Acuan | Implementasi P6A | Hal yang perlu diselesaikan P6B |
|---|---|---|
| Pak Hary, transkrip pascapemaparan baris 49–51 dan 142–146; R03/R13 | Tabel kegiatan, jumlah keputusan per Balai/Penyedia, bulan keputusan | Validasi formula dan denominator terhadap data pilot; pastikan flag dan RLS RPC kepatuhan. |
| Pak Hary baris 150–158; R15, KAK 2026 Lampiran A–F | Hubungan paket–ruas–objek dari endpoint lokasi dan objek | Konfirmasi kode provinsi, ID referensi resmi, geometri/CRS dan layer untuk ruas, jembatan, lereng; uji data lintas Balai. |
| Arahan pengguna dan sumber QAQC; R16 | Tugas saat ini berdasarkan penugasan dan status, dengan akses ke sumber | Konfirmasi kelengkapan kontrak notifikasi persisten, penerima, jadwal, serta frekuensi yang disepakati. |
| Ringkasan pelaporan Pak Hary, pembicaraan revisi pra-pemaparan sekitar baris 181; R17 | CSV terfilter untuk aktivitas, pemeriksaan, tahapan dan koreksi dari snapshot paket | Tambah data riwayat keputusan dari server dengan version/scope, referensi bukti yang tahan perubahan, serta rekap kepatuhan yang disahkan. |

Pertahankan pemisahan akses Penyedia, PIC Balai, Direktorat dan Admin. Provinsi dan geometri belum muncul dari kontrak GET lokasi paket yang digunakan P6A. QA browser P6A memakai fixture demo; fungsi integrasi API perlu diuji dengan akun dan paket uji Anin.
