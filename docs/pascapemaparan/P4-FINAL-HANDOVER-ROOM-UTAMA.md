# Handover ChatGPT room utama · JALA MUTU P4

Dira intern frontend, Anin Najwa intern backend. Lampirkan ZIP source kumulatif final sebagai baseline P5. Source tersebut direkonstruksi dari `SOURCE-KUMULATIF/` dalam LANJUTAN 03, ditambah payload LANJUTAN 04 sesuai SHA, lalu payload final sesuai manifest. P0–P3 dan modifikasi 01–04 dipertahankan. GitHub frontend masih di P3 `03a0cea479f93845059dabed3cfc9877400499db`. Source online dapat dipakai untuk baca kontrak dan riwayat. Mulai dari kumulatif, karena P4 lokal belum didorong ke GitHub.

## Arsitektur dan titik mulai

- `frontend/src/App.tsx` → `OperationalWorkflowWorkspace.tsx` → workspace Tahap 4, 5, 6. Store `usePackageStore.ts` memisahkan demo dan server. Adapter `serverWorkflow.ts`, `serverStage4Submission.ts`, `serverStage5Audit.ts`, `serverStage6Acceptance.ts` menerjemahkan data R28.
- P4 menyelesaikan penyiapan paket (bukti raw/cleaned, RNI/LRS, V&V), audit dan sampling berjenjang, penerimaan dan checklist termin. Final memperkeras gerbang VALID terhadap Audit 1, tanggal dan integritas populasi, jejak sampel/temuan, draf cakupan Tahap 4 dan 6, refresh handover serta keterbacaan termin.
- P5 dapat membaca kasus yang telah dihasilkan P4 melalui `pages/serverCorrections.ts`, `workflow/auditRejectionTransition.ts` dan `workflow/auditRejectionCases.ts`. Deduplikasi existing mencegah kasus aktif kedua untuk sumber/jenis/rekaman yang sama. `originReference` mengandung locator tekstual unit/bukti/versi audit, `linkedRecordId` adalah relasi yang tersedia. Jangan membuat ulang ID resmi dari teks. Jaga audit trail, keadaan sebelum/sesudah dan hubungan koreksi dengan evidence snapshot.
- Gunakan `P4-FINAL-MATRIKS-KEPATUHAN.md`, `P4-FINAL-ACUAN-REKONSILIASI-04.md`, `P4-FINAL-PEMETAAN-BUTIR.csv` dan `P4-FINAL-LOCATOR-ASLI.json` untuk R01–R20, locator transkrip, referensi KAK/ERD/flowchart, identitas DOCX dan kontrol sumber. Pemetaan kolom dan sel menunjukkan struktur dan kebijakan FE, tidak membuktikan kesesuaian seluruh konfigurasi kontrak tahun berbeda.
- `P4-FINAL-HANDOVER-ANIN.md` memuat route existing, contoh usulan dan urutan integrasi. `P4-FINAL-QA.md` memuat pengujian dan batas pembuktian. `P4-FINAL-DAFTAR-FILE.md` dibuat dari diff source baseline terhadap kumulatif.
- Dira mengonfirmasi LANJUTAN 04 terpasang pada Windows. Pemasangan final di laptop menunggu Dira menjalankan installer yang menyertai paket. Gunakan default `C:\Users\apita\Downloads\sistem-jala-mutu-integrasi`, frontend 5174, backend 5000.

## Yang masih menunggu pihak lain

Persistensi resmi cakupan parsial/akhir, review termin resmi, versioning lintas akun, identitas temuan per butir, verifikasi status eksternal dan login integration test membutuhkan Anin atau akses uji. Konflik BA terhadap Audit 3, definisi applicability RNI/LRS dan jadwal memerlukan mentor. KAK 2026 dan flowchart TA 2027 dibedakan. Jangan tafsirkan draf atau persentase progres sebagai izin untuk menyelesaikan pembayaran. P5–P7 tidak diubah dalam pekerjaan ini.
