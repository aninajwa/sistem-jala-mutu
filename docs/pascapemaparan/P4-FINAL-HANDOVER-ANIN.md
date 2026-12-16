# P4 JALA MUTU · Handover kumulatif integrasi untuk Anin Najwa

Baseline laptop adalah LANJUTAN 03 + payload LANJUTAN 04, dengan konfirmasi pemasangan PowerShell dari Dira. Baseline pekerjaan bersama setelah pemasangan final adalah source kumulatif yang menyertai handover ini. Repository branch frontend diverifikasi read-only pada P3, SHA `03a0cea479f93845059dabed3cfc9877400499db`. Socket backend lokal 5000. Dev frontend disiapkan pada 5174.

## Implementasi kumulatif yang dapat dipakai

| Tahap | Fungsi dan path utama | Persistensi |
|---|---|---|
| 4 Penyiapan | `Stage4DataPreparationWorkspace.tsx`, `evaluateLrsGate` di `model.ts`, `submissionReadiness.ts`, `stagedReviewPolicy.ts`, `submissionEdit.ts` | Checklist sumber per jenis/metode PCI, evaluasi paket, V&V Balai, raw/cleaned dan lampiran mutu, status unggah tercatat. Status VALID baru memerlukan Audit 1 aktif lulus dan V&V Sesuai semua jenis. Bukti scoped V&V pada server tersedia sebagai draf unduhan. |
| 5 Audit | `Stage5AuditWorkspace.tsx`, `auditSamplePlan.ts`, `auditSampleUnits.ts`, `bridgeAuditSampling.ts`, `auditSampleIntegrity.ts`, `auditSampleRevisions.ts` | Sampel, catatan, checklist, hasil audit dan versi existing. Audit 1 mencakup data internal per paket. Audit 2 membedakan tipe populasi. Audit 3 Jembatan berdasarkan objek unik, survei lain berdasarkan jumlah dan dasar penetapan. |
| 5 Temuan | `SourceDocumentChecklist.tsx`, `auditItemReview.ts`, `auditRejectionCases.ts`, `auditRejectionTransition.ts` | Catatan butir dan bukti selective, locator/jump ke item, hasil sampel dan referensi sumber. Kasus existing menyimpan `linkedRecordId` dan narasi asal unit/tanggal/bukti/versi audit jika tersedia. Referensi tekstual tetap perlu relasi resmi tingkat butir. |
| 6 Penerimaan | `Stage6AcceptanceWorkspace.tsx`, `acceptanceReadiness.ts`, `ba/ScopedEvidencePanel.tsx`, `acceptanceRecordSelection.ts` | Keputusan paket, marker BA dan metadata laporan via R28. Pemilihan ruas, tanggal, objek, rekaman dan kuantitas berlaku pada draf scope. Pengguna login mengunduh draf, demo menyimpan snapshot sesuai jalur existing. |
| 6 Termin dan jejak serah | `termOutputChecklist.ts`, `Stage6TermReviewDraft.tsx`, `stage6HandoverStore.ts`, `Stage6HandoverWorkspace.tsx` | Progres Penyedia dan jadwal kontrak dari R28. Checklist otomatis dibuka sesuai kebutuhan. Keputusan/versi review per keluaran masih draf. Serah data existing append per event pada koleksi tautan. Baca server lagi sebelum validasi snapshot dan segera sebelum PUT, dengan celah race yang masih menunggu CAS. |
| 4–6 Dokumen | `DocumentAttachments.tsx`, `repository/serverAttachments.ts`, `documents/documentCatalog.ts`, `ba/documentIdentity.ts` | Kategori existing, file, preview dan unduh sesuai role, arsip BA lokal dan tautan server existing. Artefak template unsigned tidak menjadi BA resmi. |

## Kontrak existing yang benar-benar dipakai

Base adapter `/paket` mengikuti API prefix `/api`. Berkas route dibaca dari source dan referensi RPC, dan status HTTP lokal dibuktikan tanpa autentikasi. Feature flags, RLS, keputusan role lintas paket dan perilaku transaksi aktual membutuhkan server uji berizin.

| Route existing | Input/hasil yang relevan | Batas |
|---|---|---|
| `GET/PUT /paket/:id/tahap4-r28` | GET `data`, `jawaban`, `versi`. PUT `expected_version`, perubahan snapshot `data`, `jawaban`. Penyedia raw/cleaned, metadata, RNI/LRS, bukti status dan kesiapan. Balai V&V; form terkait survey. | Tidak ada provenance validasi eksternal terverifikasi, hasil per ruas/sistem atau penyimpanan resmi snapshot cakupan V&V pada adapter. |
| `GET /paket/:id/tahap5-r28`, `PUT /paket/:id/tahap5-r28/:tingkat` | `expected_version`, `data` audit dengan `sampleIds`, `sampleUnits`, `samplingCoverage`, hasil, BA referensi, dan `jawaban`. Kewenangan per tingkat. | Unit ↔ versi rekaman dan bukti harus ditegakkan server. Riwayat versi tahap mengambil bentuk yang dikembalikan server. |
| `GET/PUT /paket/:id/tahap6-r28` | GET `data`, `versi`, `termin`. PUT `expected_version`, `data` termasuk progres, marker `partialReceipts`, `acceptanceDecision`, BA akhir, catatan. | Slot marker termin bukan identitas BA per cakupan. Belum ada keputusan per kode keluaran. Jadwal resmi adalah baris kontrak. |
| `GET /paket/:id/lampiran`, `PUT /paket/:id/lampiran-tautan`, CRUD lampiran termasuk `berkas` | Scope `<paket>:stage6-handover`. Event baru memakai `submissionVersion` yang selaras dengan pengajuan. File terpisah. | Tautan JSON whole-collection tidak CAS. GET refresh membantu menangkap write yang sudah terjadi, tidak mengunci race setelah read. |
| `GET/PUT /paket/:id/koreksi-r28[/:kasus_id]` | Pembacaan existing dan penulisan kasus audit melalui workflow legacy. Versi kasus existing, `linkedRecordId`, `originReference`. | Operasi perbaikan P5 tidak ditambah. Harap gunakan identitas temuan resmi saat desain persistence tersedia. |
| `GET /paket/:id/penerimaan`, `POST /paket/:id/penerimaan/:termin` | Capability terpisah, jenis PARSIAL/AKHIR, nomor BA, tanggal, jumlah opsional dan versi. | Frontend scoped tidak mengirim ke sini. Skema belum membawa kumpulan sumber, satuan, relasi overlap dan versi bukti. |

## Kontrak yang diusulkan untuk dirancang bersama

Contoh berikut hanya bentuk data diskusi, tanpa endpoint baru pada aplikasi. `actorId` dan timestamp berasal dari server. ID di contoh simbolik.

**1. Penerimaan per cakupan dan banyak BA** — prioritas utama. Identitas cakupan memuat paket, jenis penerimaan, survei/metode, periode, ruas/lokasi/objek/segmen dan referensi rekaman beserta versi. Volume harus ditelusuri ke unit kontrak. Validasi komputasi dan overlap pada server. Mengubah draf dan mengesahkan keputusan perlu role dan tahap yang berbeda dengan transaksi versioned.

```json
{
  "expectedVersion": 2,
  "kind": "PARSIAL",
  "survey": "IRI",
  "period": {"from": "2026-01-01", "to": "2026-01-31"},
  "sources": [{"recordId": "<id-rekaman>", "recordVersion": 4, "roadId": "<id-ruas>", "objectId": "<id-objek>"}],
  "quantity": {"value": 12.5, "unit": "lajur-km"},
  "evidenceIds": ["<lampiran-versi>"],
  "note": "<catatan>"
}
```

Usulan hasil `{id, version, status, sourceSnapshot, overlapConflicts, actorId, recordedAt, baId}`. Cakupan akhir mengacu keadaan pekerjaan yang disepakati, termasuk aturan rekonsiliasi dengan BA sebelumnya. Cek write tanpa hak, source milik paket lain, duplikat, versi usang, overlaps lintas BA, kuantitas melewati kontrak, dan kapan BA parsial boleh diterbitkan.

**2. Review Balai per keluaran termin** — prioritas utama. Identitas `{paketId, termId, outputCode}`. Usulan request `{expectedVersion, sourceVersionIds, decision, note, evidenceIds}`, response `{reviewId, version, status, actorId, reviewedAt, replacedReviewId, history}`. Bukti/progres berubah → tampilkan review historis dan kebutuhan periksa ulang. Usulan hasil draf FE tidak dimigrasi menjadi keputusan tanpa pemeriksaan dan otorisasi.

**3. Event penyerahan dan temuan** — prioritas utama. Resource penyerahan perlu revision number, event id/idempotency, pengikat role penugasan, append-only history, dan 409 untuk konflik. Temuan audit perlu audit id/version, survey/method, form id/hash, question id, unit key, record id/version, ruas/objek dan attachment id/version. Deduplikasi aktif dengan natural key ini. `originReference` lama adalah narasi penelusuran, `linkedRecordId` tetap dapat dibaca P5. Gunakan snapshot untuk koreksi yang menghasilkan revisi data, jangan mutasi bukti lama.

**4. Integrasi VALID dan RNI/LRS** — perlu data dari pemilik sistem. Usulan respons validasi `{system, checkedAt, externalStatus, externalReference, sourceVersions, roads, errors, provenance}`. Backend menentukan ekspor/validasi per sistem, pemetaan GID/segmen dan batas data nyata. Putuskan apa yang harus diverifikasi secara langsung dan siapa dapat mencatat hasil manual.

**5. Jadwal dan lampiran**. Jadwal dan perubahan kontrak datang dari backend sebagai data kontrak berversi. Jangan menghitung tanggal dari bobot pembayaran. Otorisasi file berbeda dari otorisasi keputusan. Uji preview/downloader role dan paket, versi lampiran, penarikan bukti, jejak revisi, relogin dan akses paralel.

Fixture browser, mock adapter dan HTTP lokal dijelaskan di `P4-FINAL-QA.md`. Untuk integrasi lakukan verifikasi 401/403/409, akses record/attachment paket lain, rollback transaksi, dua reviewer bersamaan, PUT ulang dengan idempotency, 8 survei + PCI Manual/AI, dan riwayat saat refresh lintas perangkat. Pertanyaan mentor terdapat pada matriks sumber.
