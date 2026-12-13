# P4 — Lanjutan 02: akses bukti checklist

Baseline file: P4 LANJUTAN 01 terpasang, Git HEAD 03a0cea. QA laptop sebelumnya: typecheck/build lulus, 1042 eksekusi tes lulus (log asli terlampir).

## Implementasi
- Lampiran umum yang sudah ditautkan secara eksplisit ke butir (scope form, item ID) tampil langsung di butir yang sama. Tautan detached, metadata hilang, scope lain dan file beda paket tidak ditampilkan. Tidak menganggap bukti sebagai persetujuan. Tidak mengubah checklist atau persyaratan upload.
- Tombol Lihat pada lampiran per butir, dokumen umum, indeks bukti periode dan bukti sumber BA; pratinjau PDF melalui iframe sandbox, JPG/PNG melalui img; format lain unduh. URL blob dilepas saat dialog ditutup/unmount, respons tertunda diabaikan. Jika PDF tidak tampil pada browser, gunakan Unduh.
- Menggunakan attachmentRepository.get dan endpoint existing; tidak menambah endpoint, tidak memodifikasi backend, tidak melakukan upload ulang atau menyimpan data palsu.

## Sumber
Transkrip asli revisi presentasi.txt baris 63, 83, 162–170: upload di sebelah butir relevan, catatan dan checklist tetap ada; baris 140–144: Pak Ade meminta hasil laporan per Balai/paket/survei dapat diunduh. Preview lampiran merupakan keputusan UX pendukung, bukan pengganti laporan P6.

## Integrasi Anin
Existing GET /paket/:id/lampiran dan GET /paket/:id/lampiran/berkas?kunci=...; server harus memeriksa principal, scope paket, akses role, kunci file, MIME, dan isi file. Existing PUT /paket/:id/lampiran-tautan tetap digunakan oleh fitur lama, tidak diubah. Verifikasi readback lintas perangkat, 403 di luar penugasan, kehilangan file, tautan lepas, versi/konflik, perubahan session, PDF/JPG/PNG aktual. Jangan gunakan database utama untuk transaksi uji. Preview tidak memberi persetujuan, tidak mengubah histori.

## QA dan batasan
8 tes domain/adapter terisolasi lulus, termasuk 3 tes baru untuk scope, deduplikasi, MIME; browser dialog dan API aktual belum diuji, full build/typecheck menunggu laptop. Tidak menutup gerbang VALID per survei, identitas temuan persisten, penerimaan parsial, catatan/keputusan Balai per termin. Upload selektif Tahap 4 masih perlu spesifikasi butir, serta kebutuhan backend dan mentor tetap terbuka.
