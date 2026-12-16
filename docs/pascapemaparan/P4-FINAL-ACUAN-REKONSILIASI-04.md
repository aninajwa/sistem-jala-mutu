# JALA MUTU · Pendalaman P4 LANJUTAN 04

## Baseline dan cakupan pemeriksaan

Tanggal pemeriksaan 13 Desember 2026 WIB. Tiga bahan kerja yang dipakai adalah MASTER HANDOVER P4, LANJUTAN 03 GABUNGAN dan `Pasted text(1).txt` dari room proyek. MASTER menyimpan kandidat historis, sumber asli dan handover. Catatan terbaru di riwayat mengonfirmasi LANJUTAN 03 terpasang di folder integrasi dengan 1.048 eksekusi tes lulus menurut log pengguna. Angka itu historis. LANJUTAN 03 menjadi satu-satunya sumber dasar patch 04. Manifest 03 memiliki 60 path baseline terpasang dan 16 operasi, dengan 73 path unik pada hasil akhirnya. Payload 03 dan source kumulatif dicocokkan untuk semua 16 operasi.

GitHub terbaca secara read-only melalui konektor dan checkout lokal terpisah. SHA penuh head `frontend` adalah `03a0cea479f93845059dabed3cfc9877400499db`, identik dengan P3. P1 `a52e11f4fd4c25d1884af0c38b7d45c7b86ed570` dan P2 `c3eee3b56e7e0ccb4e6b7ceabe22bd56067e49f6` berurutan sebagai leluhur. Checkout dibandingkan byte-per-byte setelah normalisasi CRLF ke LF. Ada 1.410 file setara, 39 file berbeda (semua frontend), 34 hanya pada ZIP dan 2 contoh konfigurasi hanya pada GitHub. Lihat `05-PERBANDINGAN-GITHUB.md` untuk daftar path. Tidak ada operasi tulis pada repository pengguna.

## Jalur source LANJUTAN 03

- **Entry point dan penugasan.** `frontend/src/App.tsx` dan `workflow/OperationalWorkflowWorkspace.tsx` mengarahkan modul `/reports:Penerimaan & termin` ke Tahap 6. `hooks/usePackageStore.ts` memisahkan state server dari mode demo. `workflow/access/packageAccess.ts`, `workflow/workflowMutationPermissions.ts` dan `workflow/access/workflowMutationGuard.ts` menilai izin dan bentuk perubahan.
- **Baca/tulis workflow.** `frontend/src/pages/serverWorkflow.ts` memilih adapter tahap. `serverStage4Submission.ts` menangani data sumber dan gerbang, `serverStage5Audit.ts` review menurut tingkat, `serverStage6Acceptance.ts` batas field R28 dan jadwal. Express memasang route paket di `backend/src/routes/paket.ts` dan memakai autentikasi, flag dan RPC. Persyaratan kesiapan FE dapat lebih ketat dari kontrak route.
- **Penerimaan dan dokumen.** `workflow/stages/Stage6AcceptanceWorkspace.tsx` memisahkan tab kerja Penyedia/Balai dan monitoring. `workflow/termOutputChecklist.ts` memproyeksikan bukti terkini. `workflow/acceptanceReadiness.ts` mengevaluasi gate akhir. `workflow/stage6HandoverStore.ts` memakai scope tautan lampiran existing untuk penyerahan. `workflow/ba/scopedEvidence.ts` menyimpan snapshot demo append-only; pencatatan itu tidak memiliki aksi server pada `serverWorkflow.ts`.
- **Bukti lintas tahap.** `workflow/DocumentAttachments.tsx`, repository attachment, dan `workflow/documents/documentCatalog.ts` menangani konteks dokumen, versi dan lihat/unduh. Menempelkan file dan menilai hasil pemeriksaan merupakan operasi terpisah. Kontrak serta limit audit/version dijabarkan pada handover Anin.

## Bukti teknis asli

Nama lengkap, path, duplikasi dan cakupan pembacaan ada di `06-INVENTARIS-SUMBER.md`. Ekstraksi DOCX mencakup teks dan sel tabel. Pembacaan difokuskan pada alur, kriteria, unit dan perbedaan sumber yang memengaruhi P4. Pemetaan setiap sel atau butir checklist ke kode belum selesai. PDF scan di-OCR, dengan kualitas teks yang berbeda antarhalaman. Diagram 03c dan ERD 05 diperiksa visual. Audio asli dan data kontrak resmi untuk pengujian tidak tersedia dalam bahan yang diperiksa.

| Sumber | Ketentuan teknis yang relevan | Dampak pada 04 |
|---|---|---|
| KAK 2026 11.10.4–5 | Validasi berjalan dan audit internal sebelum penyerahan. Balai memeriksa format, kelengkapan, ketelitian, kewajaran dan dokumentasi. KAK menyebut penilaian ulang acak maks. 5% panjang jalan, 10% jembatan, 10% lereng per jenis keruntuhan, 10% titik lendutan, dan 10 menit/hari lalu lintas. Direktorat mengaudit data unggahan, termasuk minimum 1% jembatan atau jumlah sesuai kebutuhan. | Pertahankan tiga actor audit dan hindari mengubah sampling lintas survei. |
| KAK 2026 11.10.5 dan Draft PP bagian E | Pengguna Jasa dapat menerima secara bertahap sesuai data yang diterima. BA akhir setelah pekerjaan lingkup KAK selesai dan diterima. BA menjadi salah satu syarat tagihan pada periode bersesuaian. Penolakan harus beralasan. | Seleksi lingkup bukti nyata dan volume eksplisit. Dokumentasikan relasi penerimaan dan termin yang masih perlu dipastikan. |
| KAK 2026 Tabel 10 | T1 30% mobilisasi, alat, survei/laporan pendahuluan, SMKK. T2 30% pengumpulan dan pengolahan Semester I, BA validasi dan BA Balai, Jembatan Khusus bila ada, SMKK. T3 20% unggahan VALID, laporan Semester I dan BA Direktorat. T4 20% siklus IRI Semester II, BA validasi, unggahan, SMKK, laporan akhir. Rentang pada tabel khusus TA 2026. | Read model T1–T4 dan BA Direktorat aktif tetap dipakai. Bobot pembayaran tidak dipakai untuk menghitung tanggal. |
| Flowchart TA 2027 03a–03d, hlm. 10–13 | 03a memuat deviasi panjang, topologi, format dan STA lintas data. 03b Audit 1 sebelum upload DJBM. 03c menggambar BA penerimaan setelah BA verval Direktorat. 03d memuat batas unggah dan sanggah serta BA penerimaan sebagai syarat pencairan. | Sebelum mengubah urutan atau tenggat, konfirmasi KAK yang mengikat kontrak dan titik penerimaan parsial. |
| ERD TA 2027 02, 04a–04b, 05, 07b | Paket berelasi dengan sesi, lokasi dan dokumen mutu. ERD 05 mengaitkan penerimaan dengan paket, termin dan BA, mencatat jenis, volume dan tanggal. Sampel audit mempunyai opsi ruas, jembatan, lereng dan STA. Relasi role/audit trail digambar terpisah. | Desain ERD membantu memeriksa bentuk data. Skema API yang terpasang harus dikonfirmasi terpisah. |
| KAK TA 2025 Lumsum Rev2, Draft PP DOCX dan Sumber PP QA QQ PDF | Survei pendahuluan, koordinasi, referensi lokasi, rencana mutu, QA/QC internal, verifikasi awal dan lanjutan. Scan hlm. 11 menempatkan BA pada verifikasi akhir Balai. Jadwal dan contoh bisa berbeda antar sumber. | Gunakan untuk konteks, dengan prioritas tahun kontrak dan konfirmasi untuk urutan yang konflik. |
| Draft Form Verval Audit Data SMD | Pre-upload, upload, validasi awal, diskusi/sanggah Balai–Penyedia, validasi lanjut, data dukung, status VALID. Atribut koordinat, STA, lajur/arah dan foto dapat memerlukan pengecekan. | Checklist R28 dan hasil dari sistem tujuan punya asal berbeda. Tidak membuat status eksternal baru di 04. |
| Tujuh dokumen dalam Lampiran Format Berita Acara | Kalibrasi (alat dan prosedur); internal (data sebelum penyerahan); konsistensi (peralatan/metode/hasil); dua-mingguan (tanggal awal–akhir, risiko dan mitigasi); bertahap (tahap kegiatan, progres, lokus); audit (internal/Balai/Direktorat, jenis, ruas, periode); penerimaan (pihak, rincian survei, hasil, tindakan, tanda tangan). | Pertahankan jalur Dokumen Mutu dan identitas BA yang sudah ada. Teks draf 04 tidak menggunakan kop atau tanda tangan BA. |
| Laporan Beton dan Laporan Survey PCI - Per Seksi | Laporan Beton memakai segmen contoh 100 m dan detail panel. Laporan PCI memakai 50 m, jenis kerusakan, densitas, nilai pengurang, foto/koordinat. | Bukti kerusakan dan nilai sumber perlu ditautkan. Unit contoh tersebut tidak diubah menjadi aturan volume penerimaan. |

| Jenis | Yang diperiksa di checklist asli | Rincian penerimaan yang dipakai dari format BA |
|---|---|---|
| IRI | Kalibrasi jarak, sensor, validasi kecepatan, internal, 2-mingguan, bertahap dan audit. IRI Semester II berlaku menurut lingkup. | Ruas dan periode, panjang lajur-km. |
| PCI Manual | Kalibrasi dan metode, daftar segmen, foto/video, GPS, hasil PCI; konsistensi, internal, 2-mingguan, bertahap, audit. | Ruas dan panjang km. |
| PCI AI | Berkas pengambilan video, GPS, model/akurasi, konsistensi, tahapan verval sampai audit. PCI Manual dan AI merupakan varian dari satu jenis. | Pakai cakupan PCI, metode mengikuti sumber paket. |
| Lendutan | Lampiran khusus kalibrasi/validasi membedakan BB, FWD, dan LWD. Paket acuan yang tersedia tidak memuat rangkaian checklist Lendutan lengkap seperti PCI. | Titik, bilangan bulat positif. |
| Jembatan | Identitas struktur, koordinat dan elemen, foto, NK, kalibrasi, konsistensi, internal, 2-mingguan, bertahap dan audit. Rutin dan detail disebut terpisah untuk sampling. | Banyak jembatan dan total panjang meter. |
| Lereng | Kalibrasi alat, keruntuhan per jenis, konsistensi, internal, 2-mingguan dan bertahap; sampling form 2-mingguan perlu dibedakan dari audit. | Lokasi, bilangan bulat positif. |
| Drainase | Identitas ruas/segmen dan koordinat, kondisi objek, kalibrasi, konsistensi, internal, 2-mingguan, bertahap dan audit. | Panjang segmen km. |
| Lalu Lintas | Durasi/interval, lokasi dan konsistensi volume/pola. Checklist internal, kalibrasi, konsistensi, dua-mingguan dan bertahap. | Lokasi STA/titik dan tanggal. Volume arus berbeda dari jumlah lokasi. |
| RNI | Alur internal, konsistensi, kalibrasi, dua-mingguan, bertahap dan audit dengan kode ruas/segmen, koordinat dan inventori. | Panjang ruas km. |

### Ketentuan yang perlu dikonfirmasi

- **Penerimaan parsial.** KAK 2026 11.10.5 dan Draft PP E mengizinkan penerimaan bertahap oleh Pengguna Jasa. Flowchart TA 2027 03c menempatkan BA parsial/akhir setelah BA Direktorat. Pastikan kapan Balai boleh menerbitkan BA parsial, apakah T1/T2 punya BA administratif yang berbeda, dan apakah BA akhir harus merekonsiliasi seluruh penerimaan parsial.
- **Batas waktu.** KAK 2026 bagian 11 membedakan selesai, diterima, unggah, dan sanggah. Perkiraan di Tabel 10 dan flowchart 03d berbeda konteks tahun. Minta format Pak Hary dan contoh kontrak, khususnya perubahan jadwal/amendemen dan batas IRI II. React saat ini menampilkan tanggal resmi read-only bila ada.
- **Audit dan akses.** Transkrip awal `pembicaraan revisi.txt` bagian 189 dan 366–404 memuat admin luas, perubahan nama role dan validasi internal tidak tercatat. Presentasi selanjutnya 110–120, KAK dan 03b/03c membedakan tiga tingkat. Pertahankan role server sekarang, minta konfirmasi jika audit internal atau admin akan diubah.
- **RNI/LRS.** Tanyakan Mas Kiki/Mas Made penerapan terhadap paket Jembatan, Lereng, Drainase, lintas sistem, jenis ruas dan perubahan inventori. Diagram 03a dan ERD 05 juga menuliskan bentuk batas deviasi berbeda (`<30` dan maks. 30 m). Jangan mengubah batas inklusif tanpa acuan.
- **Bukti dan volume resmi.** Konfirmasi satuan per rincian, identitas objek dan penghitungan wilayah yang beririsan, pengakuan volume saat perbaikan, relasi BA dengan versi pengajuan dan syarat wajib per keluaran. Konfirmasi dokumen mana yang PDF/foto dan mana yang butuh berkas sumber lain.

## Rekonsiliasi langsung R01–R20

Locator baris menggunakan `revisi presentasi.txt` (RP), `pembicaraan revisi.txt` (PR) dan transkrip Whisper (W). Dua PDF transkrip otomatis dibandingkan sebagai salinan pembahasan, bukan pengukuran independen. RP dan PR mencatat pertemuan/pembahasan berbeda. Pesan koordinasi Anin 11 Desember di master menyebut link contoh Gorontalo dan CSV ruas yang sedang disiapkan. Ketersediaan API autentik atau dataset penuh belum terbukti dari percakapan itu.

| ID | Bukti mentor | Pemeriksaan source dan status |
|---|---|---|
| R01 | RP 158, PR 111–153, W audio 1 sekitar 30–31 menit. Kode resmi API, input manual yang relevan. | `admin/masterRegistry.ts`, `pages/serverAssignmentMaster.ts`, `pages/serverWorkObjects.ts`. Fondasi ada, sumber eksternal belum diuji. |
| R02 | RP 5–27 dan 97–107, PDF awal hlm. 1–3 dan 7–8. Foto per elemen dan konteks objek. | `DailyBridgeElements.tsx`, `InlineItemEvidence.tsx`, `repository/itemEvidence.ts`. Jalur ada, mapping resmi Invi-J belum diverifikasi. |
| R03 | RP 39–49, PDF awal hlm. 3. Ringkas dan tabular. | Dashboard role existing. Desain tidak diubah dalam 04. |
| R04 | RP 63, 81–87, 162–168, W 33:10–33:37. Bukti selektif berdampingan, catatan tetap ada. | `SourceDocumentChecklist.tsx`, `DocumentAttachments.tsx`, `linkedChecklistEvidence.ts`. Posisi bukti 03 dipertahankan. Draf termin menambah referensi dan catatan. |
| R05 | RP 63–87. Empat bagian persiapan tetap ada dan laporan pendahuluan di posnya. | `Stage0PreparationWorkspace.tsx`, `serverPreparation.ts`; checklist T1 membaca persetujuan laporan. |
| R06 | RP 89–97, PR 35–83. Cross-check uji coba, ABR/CV awal, metode per survei. | `productionReadiness.ts`, `surveyStandards.ts`, `serverStage2Production.ts`. Belum ada sertifikasi seluruh ambang P2. |
| R07 | RP 97–108, PR 69–89 dan 201–225. Bukti harian, V&V berkala dan perbedaan ABR/CV. | `Stage3DailyWorkspace.tsx`, `Stage3PeriodicWorkspace.tsx`, `periodicSubmission.ts`. Tercatat dipakai sebagai kandidat cakupan, gate berkala dipertahankan. |
| R08 | RP 108–110, W 23:20–23:55. RNI/LRS perlu dijelaskan. | `Stage4DataPreparationWorkspace.tsx`, `serverStage4Submission.ts`, `lrsFindingScope.ts`. Status lokal dan eksternal terpisah. Applicability terbuka. |
| R09 | RP 110–124, 159–168, W sekitar 33 menit. Audit satu tempat dengan narasi, dokumen dan temuan sumber. | `Stage5AuditWorkspace.tsx`, `auditSampleIntegrity.ts`, `auditItemReview.ts`. Audit 1/2/3 ada. Penautan temuan resmi lintas item belum lengkap. |
| R10 | RP 175–184, W 34–37 menit. Hierarki Balai, ruas, survei, tahap/butir dan kasus. | `serverCorrections.ts` dan `lrsFindingScope.ts`. Untuk penerimaan, seleksi 04 memakai identitas rekaman existing. FK dan deduplikasi server menunggu Anin. |
| R11 | RP 73, 126, 183–187 dan 213, W audio 2 01:32–02:08. Checklist otomatis, catatan dan jadwal kontrak. | `termOutputChecklist.ts` tetap. Draf hasil per keluaran 04. Jadwal dari `termin`, format otomatis belum diterima. |
| R12 | RP 120–146, 185–187, PR 381–390. Template BA dan banyak survei. | `documentCatalog.ts`, `ba/documentIdentity.ts`, `ba/scopedEvidence.ts`. Template/arsip tetap. Banyak penerimaan resmi per survei belum didukung. |
| R13 | RP 140–146 dan 187–188, W sekitar 40–42 menit. Skor, tren, peringkat. | Rumus existing pada `backend/db-reference/20261203040000-kepatuhan-kak-applied.sql` perlu validasi definisi dan dataset. Di luar 04. |
| R14 | RP 188–190, W 41:17–41:36. Kepatuhan Balai dan Direktorat. | Role dashboard existing. Penugasan per paket dikunci untuk perubahan baru. |
| R15 | RP 150–157. Peta di dashboard Balai/Direktorat. | Peta existing. Cakupan marker dan data resmi di luar 04. |
| R16 | RP 188–190, W 42:06–42:30. Pengingat bagian kosong dan belum ditindaklanjuti. | Repository notifikasi dan catatan existing. Tidak ada event server baru untuk draf. |
| R17 | RP 138–145. Laporan per Balai/paket/jenis. | Arsip BA dan lampiran tetap, draf kerja bisa diunduh. Laporan resmi lintas scope di luar 04. |
| R18 | RP 189–212, PR 392–406, W audio 2 00:00–01:15. Akun per organisasi/paket. | `packageAccess.ts`, `workflowMutationPermissions.ts`, middleware backend. Penulisan baru memeriksa principal pada FE. Akses server lintas paket belum diuji terautentikasi. |
| R19 | RP 146–148 dan 187–190, PDF lanjutan hlm. 4–5. Uji data nyata, termasuk paket multi-survei. | Tes lokal dan mock dijalankan. Data aktual masih terbuka. |
| R20 | W audio 2 sekitar 04:38, RP akhir. Samakan PPT dan fungsi aktual. | Handover menyatakan status dan batas pembuktian. PPT dan tahap setelah P4 di luar pekerjaan ini. |
