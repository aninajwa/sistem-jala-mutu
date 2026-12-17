# Deploy JALA MUTU (gratis): Vercel + Render + Supabase

| Bagian | Tempat | Konfigurasi di repo |
|---|---|---|
| Frontend (React/Vite) | Vercel, paket Hobby | `frontend/vercel.json` (build Vite, rewrite SPA ke `index.html`) |
| Backend (Express) | Render, Web Service Free | `render.yaml` (Blueprint, root `backend/`, health check `/api/healthz`) |
| Database | Supabase proyek Jala-Mutu | Tidak berubah |

Alurnya: browser membuka frontend di Vercel, login langsung ke Supabase Auth, lalu memanggil backend Render
di `https://<backend>/api` dengan header `Authorization: Bearer <token>`. Tidak memakai cookie, jadi beda domain tidak masalah.

Jangan pernah menulis nilai rahasia ke file. Semua nilai diisi di dashboard.

## 1. Backend di Render (deploy pertama)
1. Masuk ke render.com dengan akun GitHub.
2. Pilih **New → Blueprint**, pilih repo ini. Render membaca `render.yaml` (branch `main`).
3. Isi tiga nilai yang diminta:
   - `SUPABASE_URL`: URL proyek Jala-Mutu (sama dengan `backend/.env`).
   - `SUPABASE_PUBLISHABLE_KEY`: publishable key (sama dengan `backend/.env`). Jangan pakai service-role atau secret key.
   - `FRONTEND_ORIGIN`: isi sementara `https://example.com`. Ganti setelah langkah 2 selesai.
4. Tunggu sampai deploy selesai. Cek `https://<nama>.onrender.com/api/healthz`; harus menjawab `{"status":"ok"}`.

Gate fitur sudah tertulis di `render.yaml` dan sama dengan `backend/.env` lokal. Gate baru: tambahkan ke `render.yaml`,
README, dan `backend/.env copy.example`.

**Server aktif sejak 2026-12-17:** `jalamutu-api-sg` (Singapura, satu region dengan Supabase), dibuat manual, bukan lewat Blueprint.
`render.yaml` hanya mengatur server lama `jalamutu-api` (Oregon, ditangguhkan). Gate baru di `render.yaml` harus ditambahkan juga
di dashboard `jalamutu-api-sg` → Environment. Region service Render tidak bisa diubah setelah dibuat; pilih Singapura sejak awal.

## 2. Frontend di Vercel
1. Masuk ke vercel.com dengan akun GitHub. Pilih **Add New → Project**, lalu pilih repo ini.
2. **Root Directory:** `frontend`. Framework terbaca Vite. Production branch: `main`
   (periksa di Settings → Git).
3. Environment Variables:
   - `VITE_SUPABASE_URL`: URL proyek Jala-Mutu. Frontend hanya menerima proyek ini.
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: publishable key.
   - `VITE_API_BASE_URL`: `https://<nama>.onrender.com/api`. Harus `https` dan diakhiri `/api`.
   - Jangan isi `VITE_ENABLE_ROLE_TESTING`. Mode demo lokal hanya untuk development.
4. Deploy. Catat URL-nya, misalnya `https://jalamutu.vercel.app`.

Variabel `VITE_*` dibaca saat build. Setelah mengubahnya, jalankan **Redeploy**.

## 3. Sambungkan
1. Di Render, ubah `FRONTEND_ORIGIN` menjadi URL Vercel persis, tanpa `/` di akhir (contoh `https://jalamutu.vercel.app`).
   Simpan; Render deploy ulang sendiri. Kalau salah, browser menolak request karena CORS.
2. Opsional: di Supabase → Authentication → URL Configuration, isi **Site URL** dengan URL Vercel. Ini hanya dipakai untuk tautan di email (mis. reset password). Login biasa tidak butuh.

## 4. Supaya backend tidak tidur
Render Free menidurkan service setelah ±15 menit tanpa request. Bangunnya butuh 30–60 detik, sedangkan frontend
menyerah setelah 15 detik ("Backend tidak dapat dihubungi").
- Buat job gratis di cron-job.org atau UptimeRobot: `GET https://<nama>.onrender.com/api/healthz` setiap 10 menit.
- Kuota Render Free 750 jam/bulan, cukup untuk satu service menyala terus.
- Supabase Free mem-pause proyek yang lama tidak dipakai. Ping ini tidak menyentuh database, jadi buka aplikasinya minimal sekali seminggu.

## 5. Setelah deploy
- Setiap merge atau push ke `main` men-deploy ulang Vercel dan Render secara otomatis.
- Perubahan database tetap lewat migration SQL yang disetujui. Simpan sebagai `backend/db-reference/*-applied.sql`.
- Cek cepat: login sebagai tiap peran, buka Dashboard dan satu paket, unggah satu lampiran kecil.

## Batas paket gratis
- **Render Free:** RAM 512 MB, CPU kecil. Cukup untuk demo dan uji, bukan untuk banyak pengguna serentak.
- **Unggahan:** maksimal 10 MB per berkas. Batas ini diatur backend, bukan Render.
- Ketentuan paket gratis bisa berubah; cek situs masing-masing.
