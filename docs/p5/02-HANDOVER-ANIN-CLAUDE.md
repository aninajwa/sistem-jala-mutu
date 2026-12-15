# Handover P5 ke Anin dan Claude — TIDAK MEMODIFIKASI BACKEND

Repository `aninajwa/sistem-jala-mutu`, branch frontend HEAD `3f449e62a9115d6520694950fcca1a3d8f3f97b1` (verifikasi konektor read-only); integrasi-backend HEAD `86d5418d669db38cab61336506d19c6abbe1160f`, ancestor empat commit. `backend/src/routes/koreksi-r28.ts` Git blob `124f904903553e243be0b7e7478e9bad8a93c926` identik pada kedua branch. `backend/src/routes/ba-r28.ts` blob `7d429452c75c6999edb4a00d59cd5089662c2967` pada integrasi-backend; BA server bergantung flag BA_R28_RPC dan optimistic 409. Snapshot backend dari ZIP frontend bukan pengganti verifikasi server berjalan.

Kandidat frontend saja menambah guard duplikasi konservatif, provenance, bukti sebelum/sesudah, lampiran BA inline serta pratinjau versi. Endpoint/payload server **tetap** GET/PUT R28 yang ada. Mutasi data luar tidak dilakukan. Perhatikan `correctionDuplicate.ts` bukan transaction-safe dan tidak dianggap constraint server; kasus serentak tetap butuh server.

Prioritas integrasi:
1. Bentuk model temuan otoritatif dengan `finding_id`, paket, Balai, provinsi, ruas/segment/STA, jenis survei/metode, objek, sumber tahap/periode, form/checklist version & item identity, record id/version, evidence id/version, submission inspection snapshot. Definisikan unique active identity yang membedakan dua butir/objek/periode, dan histori closed; **draft kontrak dahulu**, jangan menambah field diam-diam.
2. Validasi hubungan paket/role/ruas/jenis/metode/periode/item dan expected_version **server-side**; dedup dengan transaksi dan aturan masa aktif/retensi. Migrasi non-destruktif dan backfill audit historis harus diputuskan bersama.
3. Audit matriks persetujuan vs uji ulang: SQL R28 menyatakan Direktorat reviewer Audit 3 dan Penyedia reviewer Audit 1; FE sekarang Balai menyetujui semua usulan, berbeda. Tentukan aktor proposal/review/approval/retest/close di tiap tahap dan langkah bukti berlapis; jangan cukup mengganti label UI.
4. Verifikasi rekaman sumber dan bukti raw/cleaned, attachment availability/ACL, expiry/revision dan stale gates audit/penerimaan/termin lintas paket, dua browser, dua user, server restart.
5. BA: pastikan 7 jenis BA, identitas paket/survei/periode/audit/kegiatan/penerimaan, local-vs-server draft, versi 409, ruang lampiran dan persyaratan per survei. Dokumen DOCX yang terunduh masih DRAFT; pengesahan nyata terpisah.

Tidak ada perintah melakukan git commit, push, merge, migration atau perubahan .env. Seluruh implementasi kandidat adalah frontend only.
