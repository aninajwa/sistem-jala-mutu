# P4 — Lingkup BA dan integritas penyerahan
Baseline 03a0cea, lanjutan kandidat Integritas Kontrak. Belum final.

## Dasar
Format BERITA ACARA PENERIMAAN DATA.docx: tabel ruas, periode dan ukuran sesuai survei (mis. IRI lajur-km, Lalu Lintas lokasi dan tanggal); keputusan berdasarkan pemeriksaan format, ketelitian, kelengkapan, kewajaran. Transkrip pembicaraan revisi.txt: Pak Hary menegaskan verifikasi/validasi terhadap pedoman, bukan menghitung ulang. Perubahan ini adalah penjagaan integritas sumber, bukan penetapan urutan BA yang baru.

## Perubahan
- Seleksi sumber BA harus termasuk ruas kontrak aktif, selain paket, survei, ID unik dan status Tercatat. UI hanya menawarkan rekaman sesuai ruas. Riwayat lama tidak dihapus.
- Duplikasi penyerahan untuk satu survei pada model existing (satu riwayat per survei) memblokir pengajuan/review dan kesiapan. Tidak memilih entri terakhir secara diam-diam. Review harus merupakan tindakan terakhir, sesudah pengajuan Penyedia yang sah.
- Ringkasan kesiapan akhir menyertakan hasil pemeriksaan penyerahan; refresh pada event penyimpanan lokal/server. Pengingat administratif tidak dihitung sebagai temuan mutu teknis pada ringkasan keputusan.

## Anin
Kontrak existing: PUT /paket/:id/lampiran-tautan dengan lingkup <paket_id>:stage6-handover, data.records. Tidak ada endpoint/payload baru. Validasi server perlu mengecek paket dan penugasan Balai/Penyedia, identitas survei/ruas/rekaman, riwayat actor serta transaksi versi untuk mencegah overwrite bersamaan. Jangan mempercayai role atau status kiriman client. Model satu riwayat per survei masih tidak memadai untuk banyak penerimaan parsial; rancangan identitas penerimaan per ruas, periode, volume dan bukti sumber harus disepakati sebelum migrasi. Jangan menjadikan penandaan T1–T4 sebagai BA resmi. Catatan ini tidak mengubah backend atau database.

## QA
107 tes domain/seleksi BA lulus (8 file), menggunakan hook transpile TypeScript dan package type commonjs sementara hanya di salinan uji. Typecheck/build gagal karena definisi node dan vite/client tidak tersedia. Browser, API, Windows dan integrasi mutasi BA belum diuji. Log aktual di QA. Konflik KAK 2026 vs flowchart TA 2027, jadwal termin resmi, sampling lintas survei, RNI/LRS dan relasi temuan persisten tetap terbuka.
