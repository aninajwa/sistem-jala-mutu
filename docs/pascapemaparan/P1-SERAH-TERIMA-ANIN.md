# Serah terima P1 — 10 Desember 2026

Status: kandidat P1 teruji pada database testing; diserahkan untuk review integrasi, bukan sertifikasi kelulusan seluruh P1 atau persetujuan deployment. Basis 86d5418d669db38cab61336506d19c6abbe1160f (tree 82aa69516662004430b869b2149f96351f9d8e67).

## Hasil
- Frontend/backend typecheck dan build lulus pada kandidat Windows; 52/52 regression test closure, 29/29 QA runtime, satu skenario concurrent personel lulus (satu sukses, satu HTTP 409).
- Data Master: katalog ruas, jembatan, lereng, titik dari database; provinsi/drainase belum tersedia; dropdown tanpa ID internal; alat/personel manual dan status aktif; organisasi draft paket; kontrak; pilihan berdasarkan ID; ruas/lokasi/objek dan pembatasan role sesuai cakupan QA.
- Pengujian tambahan kalibrasi/isolasi paket gagal pada infrastruktur fixture SQL, bukan bukti kelulusan atau kegagalan bisnis. Tidak diklaim lulus. Constraint satu organisasi masih dipertahankan; isolasi lintas organisasi belum diuji. Scope concurrency hanya satu skenario personel. Tidak ada bukti API eksternal live atau seluruh browser journey.

## Untuk Anin
1. Review diff branch frontend; jangan deploy langsung. Konfirmasi sumber organisasi dari pengguna.personel_id -> personel.penyedia_id; akun tanpa relasi ini tidak dapat membuat draft dengan SQL closure. Jangan backfill atau ubah identitas tanpa mapping resmi.
2. Review proposal SQL sesuai urutan: p1-stage1-fingerprint-compatibility-candidate.sql, package-road-membership-assignment-candidate.sql, p1-contract-details-candidate.sql, p1-manual-master-candidate.sql, p1-assignment-master-ids-candidate.sql, p1-work-objects-candidate.sql, p1-catalog-organization-candidate.sql. Enam awal berasal dari SQL testing FIX2 yang sukses, tanpa wrapper/fixture testing; akhir adalah versi review katalog, bukan script testing yang berisi fixture. Periksa drift, transaksi, ACL/RLS termasuk column grants pengguna, backup dan rollout pada staging. SQL produksi belum dijalankan. Jangan jalankan semua langsung di database produksi.
3. Pastikan fungsi fingerprint terhadap data historis dan kalibrasi aktual, isolasi paket/Balai, organisasi kedua jika desain diubah, serta skenario concurrency lain. Konfirmasi pembatasan satu organisasi dan pilot akun aktif dengan mentor. Jangan menghapus constraint untuk memaksa lulus.
4. Minta endpoint, autentikasi, skema dan kode resmi API provinsi, ruas, jembatan, lereng, drainase, titik, alat/personel. Katalog sekarang bukan integrasi API eksternal. Jangan mengarang data resmi.
5. P1 gates di contoh env tetap false. Jangan menyalin env testing, akun dummy, data testing, column grant percobaan atau konfigurasi cloud QA ke produksi. Koordinasikan FE/BE dan migration sebelum mengaktifkan gate atau deploy; perubahan draft dan katalog memerlukan SQL baru walau gate P1 lain mati.
6. P2–P7 Dira fokus frontend; Anin fokus backend/migration sesuai kontrak API dan koordinasi bersama. Tidak ada deploy, merge, atau perubahan branch integrasi dalam paket serah terima ini.

Bukti QA: docs/pascapemaparan/P1-final-evidence/ berisi dua laporan runtime yang diberikan Dira. Bukti build/52 test berdasarkan log terminal Dira. Konfigurasi guard cloud QA pada laptop tidak dipromosikan: versi guard dari V4 QA-FIX dipertahankan. Paket akhir belum dibuild ulang setelah pengemasan; pengujian tercatat berlaku untuk kandidat testing, bukan produksi.
