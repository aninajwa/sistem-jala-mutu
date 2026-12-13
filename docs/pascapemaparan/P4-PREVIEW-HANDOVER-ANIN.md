# P4 — Handover kandidat preview (12 Desember 2026)
Baseline `03a0cea479f93845059dabed3cfc9877400499db`. Bukan penutupan P4. Enam file perubahan room ini dipertahankan apa adanya; tidak ada perubahan bisnis baru pada pengemasan.

## Perubahan yang dibawa
- `frontend/src/workflow/auditSampleIntegrity.test.ts`
- `frontend/src/workflow/auditSampleIntegrity.ts`
- `frontend/src/workflow/stages/Stage4DataPreparationWorkspace.tsx`
- `frontend/src/workflow/stages/Stage6AcceptanceWorkspace.tsx`
- `frontend/src/workflow/termOutputChecklist.test.ts`
- `frontend/src/workflow/termOutputChecklist.ts`

## Kontrak dan dependensi
Pertahankan seluruh kontrak pada P4-CHECKLIST-SYNC-HANDOVER-ANIN.md serta handover P4 sebelumnya. Tidak ada endpoint atau migrasi baru pada kandidat ini. Gerbang VALID Tahap 4 yang baru masih perlu verifikasi per jenis survei; jangan menerapkannya sebagai aturan server final sebelum rekonsiliasi. Bukti unggah bukan konfirmasi otomatis dari sistem eksternal. Sampling Lendutan: bedakan 5% audit data dan maksimum 10% penilaian ulang titik; jangan menganggap keduanya identik. Perlu klarifikasi metode dan tingkat audit.

- Temuan audit: persistensi identitas paket, provinsi, ruas, jenis/metode, tahap, level, objek, rekaman sumber dan butir checklist; deduplikasi, otorisasi dan expected_version. Belum tuntas; tidak ada endpoint fiktif.
- Penerimaan: persistensi lingkup ruas/periode/volume/satuan, snapshot audit dan BA, konflik versi dan penerimaan parsial/akhir. Belum tuntas.
- Termin Balai: checklist kini tampil, tetapi keputusan/catatan resmi, hak akses dan transaksi server masih perlu integrasi. Bedakan keluaran tercatat, penerimaan, pengesahan BA dan pembayaran.
- RNI/LRS: API resmi, mekanisme per survei dan jadwal resmi belum lengkap; jangan mengarang aturan. Backend Anin tidak berubah.
- Integrasi: uji role Penyedia/Balai/Direktorat/Admin, paket multi-survei, data kosong, bukti gagal, konflik 409, scope 403 dan reload lintas perangkat pada lingkungan testing, bukan database utama.

## QA
Log asli 36 tes domain lulus (loader TypeScript terisolasi); bukan typecheck atau browser. Typecheck dan build gagal TS2688 node/vite/client. npm offline ENOTCACHED. Browser, API aktual, installer Windows belum diuji. Lihat PATCH-INSTALLER/QA/room-* di ZIP. Riwayat 107 domain dan 10 adapter adalah historis, bukan hasil ulang kandidat ini. Tidak commit/push.
