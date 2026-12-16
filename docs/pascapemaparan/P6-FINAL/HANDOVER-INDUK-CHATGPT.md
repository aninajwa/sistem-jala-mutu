# Induk kelanjutan JALA MUTU

1. P0–P4 tetap pada fondasi role, paket, persiapan/kalibrasi, pencatatan survei dan V&V, validasi, audit serta penerimaan yang dirinci di `docs/pascapemaparan`.
2. P5 di Git pada `8729f7f9f6b49e5bd878436cacece3301c3ae258`. Baca `docs/pascapemaparan/P5-QA-TERARAH` untuk lifecycle perbaikan, dokumen BA, role dan kontrak. Patch P6 hanya memperbaiki batas sesi dan keterbacaan dokumen P5 yang ditemukan.
3. P6 menggunakan `MonitoringP6a.tsx`, `criteriaMonitoring.ts`, `CriteriaTable.tsx`, `packageGeographyRead.ts`, `workflow/notifications` dan `reports`. Baca matriks keterlacakan dan manifest untuk daftar file. Paket kumulatif mengandung baseline P6A dan perubahan P6B.
4. Mode demo memakai fixture. Sesi server memakai endpoint yang ada melalui adapter. Jangan mengganti data yang gagal dimuat dengan fixture, menyimpulkan N/A dari jawaban kosong, memberi nilai nol pada data tak diketahui, atau menciptakan ranking.
5. Untuk baseline Git berikutnya, tunggu persetujuan push P6 dan periksa HEAD serta patch. Backend dan Storage dikelola Anin. Installer bekerja dari baseline P5 yang bersih dan membuat backup/rollback tanpa mutasi backend.
6. Handover P7 berisi pekerjaan setelah verifikasi P6. Jangan memulai P7 atau mengaktifkan fitur server dari artefak ini tanpa persetujuan baru.
