# P4 — Konsistensi sinkronisasi checklist Tahap 4–5
Baseline 03a0cea. Kandidat kumulatif setelah Lingkup BA; bukan final.

## Implementasi
- GET Tahap 4 dan Tahap 5 R28: untuk setiap formulir aktif di lingkup paket, versi server yang lebih baru menggantikan cache, termasuk ketika key jawaban tidak lagi tersedia (jawaban kosong). Draft versi sama tetap dipertahankan. Versi 0 dapat dihidrasi bila marker belum ada. Tidak mengubah form survei di luar lingkup.
- Respons audit dengan nomor tingkat di luar 1–3, duplikat, atau data.level berbeda dari tingkat ditolak sebelum cache ditulis. Audit internal tetap berbeda dari audit Balai/Direktorat. Dasar integritas kontrak: backend/db-reference/20261204170000-stage5-audit-r28-applied.sql, validasi p_data.level terhadap p_tingkat. Dasar kebutuhan pengguna: revisi presentasi.txt baris 162–199 (catatan, keterkaitan data, konsistensi yang diisi dan ditampilkan).
- Tidak ada endpoint baru, perubahan payload, migrasi, atau perubahan visual. Tidak menetapkan aturan sampling, RNI/LRS atau penerimaan baru.

## Anin
GET /paket/:id/tahap4-r28 dan GET /paket/:id/tahap5-r28 tetap menjadi snapshot otoritatif. `jawaban` adalah snapshot lengkap pada versi terkait, bukan delta. PUT tetap memakai expected_version. Verifikasi penghapusan jawaban, reload lintas perangkat, konflik versi, pergantian role, level kosong dan respons duplikat; uji otorisasi dari server. Perubahan versi yang lebih baru menggantikan draft lama mengikuti kebijakan existing; belum tersedia dialog rekonsiliasi draft konflik. Audit yang sama sekali tidak memiliki baris server tidak dihapus otomatis oleh perbaikan ini. Jangan menganggap cache frontend sebagai bukti resmi.

## QA dan status
107 tes domain terisolasi dijalankan ulang; 10 pemeriksaan adapter terisolasi lulus (7 sebelumnya + 3 baru) dengan mock jaringan/cache dan katalog sumber. Tes TypeScript server baru ditambahkan pada dua file existing, belum dijalankan melalui runner proyek. Typecheck/build terhambat definisi node/vite/client. Browser, API dan Windows belum diuji. Konflik KAK 2026 vs flowchart TA 2027, BA parsial, sampling seluruh survei, relasi temuan persisten, RNI/LRS, pemeriksaan resmi termin dan format jadwal masih terbuka. Tidak commit/push.
