# Induk kelanjutan teknis JALA MUTU

## Baseline dan arsitektur
Frontend React, TypeScript dan Vite di `frontend/`. Sumber domain dan gerbang di `src/workflow/`. Adaptor paket/server di `src/pages/server*.ts`. Rute Node dan rujukan SQL Supabase di `backend/` milik Anin. Adaptor memakai data server dalam sesi terautentikasi dan data terisolasi dalam mode demo. Pertahankan perbedaan itu. Rujuk manifest installer dan laporan penyerahan untuk baseline/kondisi commit.

## Urutan pekerjaan
- P0–P2 mencakup konteks kontrak, role, master/penugasan, persiapan, kalibrasi dan persetujuan produksi.
- P3 mencakup rekaman survei harian serta V&V internal dan bersama per periode, berikut checklist menurut jenis survei, bukti, dan revisi.
- P4 mencakup penyiapan data, gerbang VALID, tiga tingkat audit, penerimaan dan Termin I–IV. Lihat paket P4 untuk cakupan draf dan status integrasi.
- P5 membawa Tindakan Perbaikan dan Dokumen Mutu. Identitas, transisi dan bukti ditemukan pada adapter sumber. Dokumen resmi dan draft memiliki status berbeda. Lihat 03 serta docs/p5 untuk detail kumulatif.
- P6 mencakup dashboard, kepatuhan, peta, notifikasi dan pelaporan. Baca status penyerahan untuk source tahap berjalan serta batas P6B. P7 belum menjadi lingkup pekerjaan.

## Menjalankan
Di Windows, frontend berjalan normal pada 5173, backend pada 5000. Pakai konfigurasi proyek yang sudah tersedia. Jalankan `npm run dev -- --port 5173` dari frontend. Installer memakai worktree bersih P4 FINAL, staging tanpa .env lokal, backup file terdampak dan SHA-256. Untuk QA lokal, gunakan perintah terarah pada petunjuk installer. Mode role testing hanya untuk demo terisolasi. Jangan menyetel mode tersebut pada produksi atau menggunakan data paket produksi untuk uji mutasi.

## Keputusan dan risiko penting
Kewenangan harus dijaga server dan UI. Jangan mengubah urutan workflow, templat BA asli, API, SQL, database atau kredensial tanpa wewenang. Jangan menjadikan status demo, attachment atau draft sebagai bukti lulus atau BA resmi. Jangan memakai narasi sebagai identitas temuan atau menghitung peringkat tanpa metode yang disetujui. KAK tahun kontrak, arahan mentor, dan referensi teknis dicatat di 01. Kontrak yang digunakan dan kebutuhan integrasi di 02. Cara reproduksi, hasil dan cakupan nyata tercatat pada laporan QA penyerahan.
