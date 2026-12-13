# P4A — Handover untuk Anin (belum integrasi)

## Kontrak aktual dari source
`frontend/src/pages/serverStage6Acceptance.ts`:
- `GET /paket/:paketId/tahap6-r28` memberikan `data`, `versi`, dan array `termin`; `termin` memiliki `nomor`, `persen_bobot`, `batas_waktu`, `output_wajib`.
- `PUT /paket/:paketId/tahap6-r28` mengirim `{expected_version, data: {partialReceipts, terms: [{id,complete,note,progress?}], semesterTwoRevalidation, finalReport, finalAcceptance, ...}}`. Tanggal target `dueDate` **tidak termasuk** dalam `terms` PUT.
- Bobot persentase dan tanggal berasal dari tabel kontrak/termin, bukan kuasa perubahan Penyedia.

## Perubahan FE P4A
- Tanggal target termin dalam mode server sekarang **read-only**. Tidak boleh ada klaim tanggal berhasil disimpan.
- Penyedia tetap boleh memperbarui catatan dan progres sesuai pengaturan kebijakan lain.
- Balai bertanggung jawab pada catatan penerimaan/BA berdasarkan kewenangan existing; Admin tidak boleh meluluskan audit atau penerimaan teknis.

## Usulan pekerjaan backend untuk ditinjau Anin, bukan instruksi migrasi langsung
1. Verifikasi sumber `termin.batas_waktu` pada kontrak/SPMK dan mekanisme amendment sah (aktor berwenang, versi, log audit). Jangan menerima tanggal arbitrer dari `PUT tahap6-r28`.
2. Pastikan scope package/organisasi per GET dan PUT, version concurrency `expected_version`, audit trail, dan validasi BA penerimaan parsial/akhir secara atomik di server.
3. Periksa bahwa `complete=true` tidak dapat dibentuk hanya dari `progress=100`, serta status diterima bukan status pembayaran lunas.
4. Konfirmasi rancangan endpoint terpisah jika jadwal termin perlu diedit oleh pejabat berwenang, dengan kontrak request/response/error 400/403/409, ID kontrak & histori. Jangan menciptakan endpoint sebelum disetujui.
5. Uji dua kontrak dengan SPMK/durasi berbeda; tanggal kosong; perubahan jadwal resmi; reload; dua akun; update stale; BA tidak ada; tanpa akses; dan non-IRI jika termin T4 berkaitan Semester II.

**Status:** tanggal dan role penyunting jadwal resmi belum terkonfirmasi. Tidak ada perubahan pada backend atau DB dalam paket ini.
