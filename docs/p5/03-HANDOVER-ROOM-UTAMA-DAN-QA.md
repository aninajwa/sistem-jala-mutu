# Handover room utama — JALA MUTU P5 kandidat kumulatif

**Status: BELUM TERVERIFIKASI PENUH, BUKAN FINAL / BUKAN SIAP PRODUKSI.** Baseline P4 FINAL GitHub adalah `3f449e62a9115d6520694950fcca1a3d8f3f97b1`. P5 berasal dari ZIP source P4 1500/1500 SHA yang diverifikasi, ditambah kandidat P5A parsial sebelumnya, lalu perubahan P5A/P5B. Tidak ada perubahan backend, DB, .env, package.json, lockfile, tema, atau commit/merge/push.

## Implementasi nyata

- `correctionDuplicate.ts`: dedup per sumber/tahap/ruas/STA/survei/metode/periode/rekaman/referensi/narasi + snapshot khusus kalibrasi/kegiatan. Kasus ditutup tidak dihapus. Untuk kegiatan checklist tanpa locator item eksplisit, tidak melakukan merging berdasarkan satu dokumen yang dipakai bersama.
- `correctionCreation.ts` dan `checkpoint09Corrections.ts`: satu guard dedup pada pembukaan dan relink, termasuk identitas review kalibrasi; aturan origin yang existing dipertahankan.
- `CorrectionCaseHeader.tsx`: keterlacakan asal, record/objek **dengan label konteks sekarang, bukan snapshot historis**, lokasi/metode, bukti sebelum/sesudah, review, uji ulang, hitungan percobaan, kekurangan ID item server.
- `BaDocumentEditor.tsx`: unggah lampiran BA tepat di dekat form, cakupan mengikuti baAttachmentScope existing, pemisahan data otomatis vs isian manual, pratinjau dan download tiap revisi dengan template DOCX existing; tidak mengasumsikan TTE.
- `DocumentRoleHome.tsx`: identitas survei/periode/aktivitas/penerimaan ditampilkan pada tugas multisurvei.
- Regression baru `correctionDuplicate.p5.test.mjs` dan `ba/documentIdentity.p5.test.mjs`, serta `correctionDuplicate.test.ts` kandidat awal diperbarui agar sejalan dengan guard terbaru.

## QA yang benar-benar dijalankan

- `node --experimental-strip-types --test ...correctionDuplicate.p5.test.mjs ...documentIdentity.p5.test.mjs`: **17/17 pass** (12 + 5), log terlampir. Murni fungsi, **bukan browser atau integrasi**.
- TypeScript `transpileModule` syntax parse enam file TS/TSX utama: **lulus parse**, bukan validasi type atau build.
- 7/7 original BA DOCX byte-identical dengan `frontend/public/ba-templates`; 7/7 SHA256 dari `templateCatalog.json` benar.
- `tsc --noEmit` **GAGAL TERHAMBAT DEPENDENCY**: TS2688 `node`, `vite/client` tidak lengkap. Tidak mengubah package-lock atau versi Zod, tidak mengklaim typecheck lulus.
- Belum dijalankan: test penuh proyek, browser P4-P5 regression, upload/preview nyata, role matrix authentik, server runtime, Windows PowerShell installer/rollback, produksi, P6.

## Wajib sebelum instalasi

1. Independently review patch dan matriks acuan, terutama kemungkinan bug dedup, bukti checklist dan role review Audit tingkat 3.
2. Windows: gunakan `Uji-P5-Kandidat.ps1` untuk mengecek payload hash dan tes Node + npm **di staging copy saja**; jangan `npm ci` otomatis. Jalankan dengan Node/nodemodules P4 existing. Periksa log.
3. Barulah (jika review menyetujui) `Instal-P5-Kandidat.ps1 -Project <folder> -Apply` ke folder P4 FINAL **tanpa modifikasi lokal pada sembilan file target**. Backup otomatis eksternal; perubahan lokal diblokir; rollback otomatis saat error; rollback manual memakai `Rollback-P5-Kandidat.ps1` yang juga memeriksa hash agar perubahan user tidak ditimpa.
4. QA browser: paket IRI+PCI manual/AI+Jembatan+RNI dst; temuan berbeda pada record sama, closed vs active, dua butir/checklist & periode berbeda; submit/revisi/refuse/execute/retest/close per role, terapkan stale gates audit/BA/termin; BA tujuh format, scope, attachment upload/preview/download versi, concurrency/409, offline/local vs server.

Baca juga `01-MATRIKS-SUMBER-DAN-KEPATUHAN.md` dan `02-HANDOVER-ANIN-CLAUDE.md`; masalah role audit level 3 dan identitas item server belum terselesaikan, sehingga **P5A-P5B tidak boleh ditandai selesai penuh**.
