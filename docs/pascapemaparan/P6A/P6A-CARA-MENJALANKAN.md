# Menjalankan P6A

P6A berada pada ZIP kumulatif terpisah dengan baseline P5 FRONTEND FINAL `8729f7f9f6b49e5bd878436cacece3301c3ae258`. Ekstrak ke folder baru agar source dan pengaturan P5 yang sedang dipakai tetap terlindungi. Lihat `MANIFEST-P6A.json` untuk daftar file dan SHA-256. Gunakan dependency yang sesuai lockfile. Untuk browser demo:

```powershell
Set-Location .\SOURCE-KUMULATIF\frontend
npm ci
$env:VITE_ENABLE_ROLE_TESTING = "true"
npm run dev -- --port 5173
```

Pilih peran, buka beranda dan panel **Monitoring paket dan pekerjaan**. Gunakan filter Balai, paket, dan survei. Panel **Pekerjaan** memakai rujukan penugasan. **Laporan** dapat diunduh sesuai filter, dan analisis per Balai, Penyedia, serta bulan tersedia untuk Balai/Direktorat. Akses berkas demo tidak mengirim ke backend.

Untuk verifikasi browser otomatis, hentikan Vite manual atau atur port uji terpisah, lalu jalankan:

```powershell
$env:TEST_PORT = "5191"
npm run test:ui09 -- --groups=monitoring-p6a
Remove-Item Env:VITE_ENABLE_ROLE_TESTING
Remove-Item Env:TEST_PORT
```

Untuk melihat referensi ruas dan objek, gunakan sesi server pada paket uji yang ditugaskan, pilih paket pada Monitoring dan buka **Lokasi dan objek survei**. Tombol **Muat referensi lokasi** membaca API yang sudah dipakai di P1. Geometri resmi dan provinsi lokasi memerlukan kontrak P6B.
