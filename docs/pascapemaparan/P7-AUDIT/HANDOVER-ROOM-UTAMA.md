# Handover room utama · P7

> **Pembaruan:** [Addendum Ultra](ADDENDUM-ULTRA.md) mencatat implementasi lanjutan, bukti BA32 yang sudah diterima, serta QA dengan data GAPMAN. Bagian di bawah adalah histori kandidat sebelumnya.

Baseline GitHub P6 R1 `ec4e8f90c82c63d8c9254c08c00dab267201b996`, parent P5 `8729f7f9f6b49e5bd878436cacece3301c3ae258`. Kandidat P7 belum dipublikasikan. Rekonstruksi dari source kumulatif atau terapkan installer di clone `frontend` bersih yang berada tepat di commit P6. Manifest kedua ZIP sama. Folder laptop P4/P5 tetap disimpan. Rekonsiliasi 32/32 file ZIP lokal mencakup satu perbedaan P6 yang murni menambah regression browser.

Perubahan inti berada dalam `frontend/src/workflow/intake`, `PackageLocationPanel.tsx`, `PackageHub.tsx`, `serverPackages.ts`, `model.ts` serta serializer CSV bersama. Penyedia dan PIC paket yang berwenang dapat memetakan kolom CSV, melihat ID resmi penugasan, meninjau cakupan dan mengunduh masalah. Pembacaan referensi yang gagal memblokir pemeriksaan cakupan. Data validasi tinggal dalam halaman aktif dan tidak menulis server. Browser fixture memeriksa desktop/mobile, alur file dan ketiadaan tulis HTTP.

Mulai dari master handover, matriks R01–R20, manifest perubahan, bukti QA dan daftar blocker yang tertaut. Bukti lapangan yang masih diperlukan: hasil BA32 tersamar dan empat kecocokan log lama, akses sandbox bertugas, data paket 2025 Mas Kiki, PPT revisi terakhir dan keputusan skema impor, ranking serta penerimaan parsial. Sampai tersedia, P7 berstatus kandidat. P5 tetap sebagai commit publikasi existing.
