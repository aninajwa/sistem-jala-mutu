# Paket hasil pemeriksaan kumulatif: backend Jala Mutu (17 Desember 2026)

Untuk Peserta B (Dirah). Dokumen ini menjawab permintaan terakhir dan menggantikan `HANDOVER-INDUK-2026-12-16.md` sebagai acuan. Berkas 16 Desember tetap disimpan untuk rincian bukti uji lama.

## Kesimpulan

- Pengujian nomor 6 (unggah berkas di server baru) **lulus**.
- Pengujian nomor 7 (penyerahan Tahap 3B dengan Lendutan, online) **lulus**.
- Paket uji baru berjalan online lewat layar dari Tahap 0 sampai Tahap 6, kecuali satu langkah: **keputusan akhir "Diterima"**. Langkah itu tertahan di layar untuk semua paket yang memuat PCI.
- Sistem **belum dapat disebut selesai**. Yang tersisa: perbaikan frontend (bagian 4), tempat simpan formulir Lendutan (bagian 5, menunggu persetujuan), keputusan mentor (bagian 8), dan beberapa uji (bagian 10).
- Folder `frontend/` tidak diubah.

## 1. Commit acuan dan lingkungan

| Hal | Nilai |
|---|---|
| `main` (yang online) | `366862f`, PR 21, 17 Desember |
| `backend` | `94285c8` |
| Isi `frontend/src` | Sama di `main` dan `backend`. Perubahan frontend terakhir: `6c340ad` (P7) |
| Frontend online | `https://sistem-jala-mutu.vercel.app` |
| Backend online | `https://jalamutu-api-sg.onrender.com/api` (Render Singapura). Server lama `jalamutu-api` sudah dihentikan |
| Database | Supabase proyek Jala-Mutu. Versi lokal dan online memakai database yang sama |
| Migrasi | 135, terakhir `20261217043538`. Tidak ada yang menunggu dipasang |

## 2. Pengujian online, 17 Desember

**Identitas uji:** paket 45, kode `UJI-ONLINE-PL-1797495574268`, nama "UJI ONLINE PCI LENDUTAN 17 DES (SIMULASI)". Jenis survei: PCI Manual dan Lendutan.

**Cara uji:** browser otomatis membuka situs online dan mengisi layar dengan empat akun peran. Tidak ada data browser yang dimanipulasi dan tidak ada validasi yang dilewati. Isi dan berkasnya data simulasi.

**Paket lain tidak berubah.** Semua baris paket 1–44 (43 tabel, 630 baris) diberi sidik jari sebelum dan sesudah uji. Keduanya sama: `cd2e2d071a433c0c662c4d5267247339`.

### Nomor 6: unggah berkas

| Tempat | Hasil |
|---|---|
| Tahap 0, berkas bukan PDF | Ditolak 400 "Berkas harus PDF" |
| Tahap 0, dua PDF | 201 |
| Tahap 1, sertifikat kalibrasi | 201 |
| Tahap 3A, foto PNG | 201 |
| Tahap 4, dua PDF referensi | 201 |
| Tahap 6, laporan akhir | 201 |
| PIC mengunduh dokumen Tahap 0 | Berhasil |
| Penyedia mengunduh laporan akhir Tahap 6 | Berhasil |
| Baca daftar lampiran lewat API | Empat peran, masing-masing 6 lampiran |

Catatan: berkas laporan akhir belum ditemukan di layar Direktorat yang terbuka pertama pada Tahap 6. Tab lain di layar Direktorat belum ditelusuri, jadi ini belum dinyatakan sebagai kekurangan.

### Nomor 7: penyerahan Tahap 3B dengan Lendutan

Jadwal, Konsistensi, dan V&V Internal untuk PCI dan Lendutan diisi oleh Penyedia, lalu diserahkan. Server menjawab 200, PIC menerima notifikasi, memutuskan "Sesuai" untuk kedua survei, lalu mencatat BA dan validasi akhir. Dulu penyerahan ini selalu 409; perbaikannya terbukti online.

Jalur tambahan yang ikut teruji: rekaman harian susulan setelah BA membuka pengajuan ulang, dan BA baru bernomor berbeda diterima.

### Seluruh tahap

| Tahap | Hasil |
|---|---|
| 0 | Paket, kontrak, ruas, objek, 25 butir, dua PDF, revisi, ajukan ulang, disetujui |
| 1 | Formulir kedua survei, permintaan klarifikasi PIC, tanggapan Penyedia, 8 pemeriksaan disetujui |
| 2 | Diajukan, revisi, diajukan ulang, disetujui |
| 3A | 3 kegiatan, termasuk satu susulan |
| 3B | Diserahkan, diputuskan, BA, validasi akhir, pengajuan ulang |
| 4 | Data, V&V bertahap, VALID, referensi serah |
| 5 | Audit 1, 2, dan 3 lulus. Setelah rekaman susulan, Audit 1 diminta ditinjau ulang dan lulus lagi dengan sampel baru |
| 6 | Penyerahan, pemeriksaan PIC, kriteria, T1–T4, laporan akhir. **"Diterima" tertahan di layar** |

Audit 2 sempat menolak sampel: "PCI: unit terkecil melebihi batas 5% (0.050 km)". Itu aturan sampling, bukan galat. Penyelesaiannya menambah segmen data yang lebih kecil.

**Menu di luar tahapan:** semua menu samping untuk empat peran terbuka online tanpa galat muat, termasuk Data Master, Paket, Analisis & Kepatuhan, Pelaporan, Dokumen Mutu, Tindakan Perbaikan, Notifikasi, dan Administrasi & Akses. Yang diperiksa: halaman terbuka dan berisi data. Ketepatan setiap angka, peta, dan ekspor CSV tidak diperiksa satu per satu pada uji ini.

**Permintaan tulis yang direkam:** 249 berhasil, 12 ditolak. Penolakan itu dijelaskan di bagian 3, kecuali dua: berkas bukan PDF (memang diuji) dan "BA penerimaan T2 menunggu periode verval Tahap 3B yang diterima" (aturan benar, terjadi saat 3B sedang diajukan ulang).

## 3. Temuan frontend: langkah, hasil, sebab

Lima temuan pertama adalah yang ditanyakan. Temuan 6 dan 7 baru ditemukan saat mengulang uji online. Semua lokasi berkas dihitung dari `frontend/src/`.

### Temuan 1. Paket dengan PCI tidak dapat "Diterima" (paling mendesak)

- **Langkah:** selesaikan Tahap 0–5 untuk paket dengan PCI. Di Tahap 6, PIC memilih "Diterima", mengisi nomor BA, lalu menekan "Simpan keputusan penerimaan".
- **Hasil aktual:** "Penerimaan tertahan: PCI: isian kalibrasi belum lengkap menurut formulir yang berlaku."
- **Hasil yang diharapkan:** keputusan terkirim ke server.
- **Permintaan API:** tidak ada yang terkirim; layar menahannya. Jawaban kalibrasi PCI ada di server: `GET /paket/45/tahap1-r28` memuat `"__jala_pci_calibration_method_v1":"manual"` beserta jawabannya.
- **Sebab:** `pages/serverStage1Review.ts:57` menyimpan jawaban PCI dengan kunci berakhiran `:pci-confirmed-v1`. `workflow/repository/workflowReconciliation.ts:12,15` memeriksanya lewat `sourceInspectionStatus` tanpa jawaban yang diajukan, sehingga membaca kunci tanpa akhiran itu dan mendapati kosong.
- **Usul:** untuk pemeriksaan `calibration`, kirim `submittedCalibrationAnswers(state, type)` ke `sourceInspectionStatus`, seperti yang sudah dilakukan `reviewReadiness.ts`. Pemeriksaannya sendiri tetap ada.

### Temuan 2. Formulir penerimaan Lendutan hanya ada di browser PIC

- **Langkah:** PIC mengisi formulir penerimaan Lendutan di Tahap 6 (87 isian), lalu membuka paket yang sama di browser lain.
- **Hasil aktual:** di browser yang sama isian tetap ada setelah muat ulang. Di browser lain kosong, dan muncul "Lendutan: formulir penerimaan belum lengkap menurut formulir yang berlaku."
- **Hasil yang diharapkan:** jawaban terbaca dari server di perangkat mana pun.
- **Permintaan API:** tidak ada; belum ada endpoint. Isian disimpan di `localStorage` dengan kunci `jala-source-exact-v1:45:5e082f210ca6976a-acceptance`.
- **Lokasi:** `workflow/stages/Stage6AcceptanceWorkspace.tsx` (`SourceDocumentChecklist phase="acceptance"`), `workflow/repository/workflowReconciliation.ts:14`.
- **Usul:** bagian 5.

### Temuan 3. Penyerahan Tahap 6 perlu diklik dua kali

- **Langkah:** Penyedia menyerahkan PCI, lalu langsung menyerahkan Lendutan.
- **Hasil aktual:** klik pertama untuk Lendutan ditolak layar: "Riwayat penyerahan berubah. Periksa data terbaru sebelum menyimpan." Klik kedua berhasil. Hanya ada satu pengguna.
- **Hasil yang diharapkan:** klik pertama berhasil bila data memang tidak berubah.
- **Permintaan API:** klik yang ditolak tidak mengirim apa pun. Kiriman PCI sebelumnya:

```
PUT /paket/45/lampiran-tautan → 200
{"lingkup":"45:stage6-handover","data":{"records":[{"id":"753973c3-…","packageId":"45","survey":"PCI","scope":"TEST-QA-P3-RUAS-001",…}]}}

GET /paket/45/lampiran → 200, tautan yang sama
{"records":[{"id":"753973c3-…","scope":"TEST-QA-P3-RUAS-001","events":[…],"status":"Diajukan","survey":"PCI","version":1,…}]}
```

- **Sebab (terbukti dari rekaman):** isinya sama, tetapi urutan kuncinya berbeda. Database menyimpan `jsonb` yang tidak mempertahankan urutan kunci. `workflow/stage6HandoverStore.ts:26` membandingkan dengan `JSON.stringify`, sehingga dianggap berubah.
- **Usul, dua langkah:**
  1. Sekarang: bandingkan isi tanpa bergantung urutan kunci. Jangan menghapus pemeriksaannya.
  2. Kemudian: kirim `versi` yang dibaca dari `GET /lampiran`; server menolak 409 bila basi. **Langkah ini baru boleh setelah gate `BUKTI_BA_R28_RPC` dinyalakan.** Selama gate mati, kiriman dengan `versi` dijawab 503 "Versi tautan lampiran belum diaktifkan". Handover 16 Desember belum menyebut syarat ini.

### Temuan 4. PIC tidak dapat menarik VALID lewat pilihan keputusan

- **Langkah:** setelah status VALID, PIC mengubah keputusan V&V bertahap satu survei dari "Sesuai" ke pilihan lain.
- **Hasil aktual:** "Peran aktif tidak berwenang melakukan perubahan ini."
- **Hasil yang diharapkan:** keputusan tersimpan dan status kembali ke Draft beserta alasannya.
- **Permintaan API:** tidak ada yang terkirim. Server sudah mengizinkannya sejak migrasi `20261217042108`.
- **Sebab:** `workflow/submissionEdit.ts` (`applySubmissionEdit`) ikut mengubah `validationStatus` dan `validationMessage`. `workflow/workflowMutationPermissions.ts:169-182` menganggap dua isian itu milik Penyedia dan meminta izin `submission.prepare`.
- **Usul:** izinkan PIC bila `validationStatus` berubah dari VALID ke Draft sebagai akibat perubahan review. Perubahan lain pada dua isian itu tetap ditolak.

### Temuan 5. Jawaban 3B terkirim sebelum waktunya dan dijawab 409

- **Langkah:** Penyedia mengisi formulir kalibrasi Lendutan di Tahap 1.
- **Hasil aktual:** setiap kali berhenti mengetik, layar mengirim draf 3B yang ditolak dan menampilkan "Form checklist tidak tersimpan".
- **Hasil yang diharapkan:** tidak ada kiriman 3B selama syarat 3B belum terpenuhi.
- **Permintaan dan respons:**

```
PUT /paket/45/tahap3b-r28/periode/1
{"expected_version":0,"siklus":{},"jawaban":{"Lendutan:consistency":{"t2:r1:c2":"FWD","t3:r2:c4":"Ada",…}}}

409 {"error":"Validasi produksi (Tahap 2) belum disetujui atau perlu diperiksa ulang"}   6 kali
409 {"error":"Jadwal survei paket belum dilengkapi Penyedia"}                            3 kali
```

- **Penyebab 409:** **penolakan syarat tahap, bukan konflik versi.** Tidak ada data yang tertimpa.
- **Sebab:** formulir Konsistensi Lendutan diturunkan dari jawaban kalibrasi Tahap 1. `pages/serverStage3Periodic.ts:39-43,84-95` membaca jawaban turunan itu sebagai jawaban 3B, dan `hooks/usePackageStore.ts:272-282` mengirimnya 800 ms setelah formulir mana pun berubah.
- **Usul:** jangan kirim bila Tahap 2 belum disetujui, jadwal belum ada, atau isinya hanya jawaban turunan. **Pertahankan penanganan 409 dan `expected_version`.** Server membedakan sebabnya lewat teks `error`; tampilkan apa adanya.

### Temuan 6. Catatan butir Tahap 0 memakai versi lama

- **Langkah:** centang satu butir, lalu segera simpan catatan pada butir itu (jarak uji 1,8 detik).
- **Hasil aktual:** catatan tidak tersimpan.
- **Hasil yang diharapkan:** catatan disimpan dengan versi terbaru.
- **Permintaan dan respons:**

```
PATCH /paket/45/checklist-persiapan
{"expected_version":26,"jawaban":[{"item_id":1,"jawaban":"Ya","keterangan":"Catatan uji layar"}]}
409 {"error":"Checklist telah berubah. Muat ulang sebelum menyimpan"}
```

- **Penyebab 409:** **konflik versi yang sebenarnya.** Centang sebelumnya sudah menaikkan versi ke 27. Perlindungan server bekerja benar dan tidak boleh dihapus.
- **Lokasi:** `pages/serverPreparation.ts:205-213` memakai `state.serverPreparation.version` yang belum diperbarui.
- **Usul:** tunggu simpanan sebelumnya selesai dan perbarui versi di layar sebelum mengirim catatan.

### Temuan 7. Layar menulis "tidak disimpan" padahal tersimpan

- **Kejadian:** pukul 08.32 UTC database melambat selama beberapa detik. Layar menampilkan "Perubahan tidak disimpan. Backend tidak dapat dihubungi", sedangkan simpanan 3B selesai di server dengan status 200 setelah 16,5 detik.
- **Sebab:** `auth/client.ts:29` menghentikan setiap permintaan setelah 15 detik. Batas di backend 20 detik.
- **Hasil yang diharapkan:** pesan yang jujur: "Belum pasti tersimpan. Memeriksa data terbaru…", lalu layar membaca ulang dari server sebelum pengguna mencoba lagi.
- **Risiko data:** kecil. Bila dikirim ulang, pemeriksaan versi menolak simpanan ganda.
- **Seberapa sering:** 44 dari sekitar 6.637 panggilan database melebihi 5 detik antara 08.15 dan 08.35 UTC. Penyebab perlambatan belum diketahui.

### Ringkasan semua 409

| Pesan | Jenis | Yang boleh diubah di frontend |
|---|---|---|
| "Validasi produksi (Tahap 2) belum disetujui…" | Syarat tahap | Jangan mengirim sebelum waktunya |
| "Jadwal survei paket belum dilengkapi Penyedia" | Syarat tahap | Sama |
| "BA penerimaan T2 menunggu…" | Syarat tahap | Tidak ada; pesan sudah benar |
| "Checklist telah berubah…" | Konflik versi | Pakai versi terbaru. Jangan kirim ulang otomatis tanpa membaca ulang |

## 4. Daftar kerja frontend final

### Empat kebutuhan lama

Keempatnya sudah diperiksa pada source `6c340ad`. **Semuanya masih bagian Dirah**; tiga di antaranya hanya menunggu layar.

| Kebutuhan | Server | Layar | Yang perlu dibuat |
|---|---|---|---|
| Status "Tidak Ada" dan "Tidak Berlaku" di Tahap 0 | Selesai. `PATCH /checklist-persiapan` menerima `Ya`, `Tidak`, `Tidak Ada`, `Tidak Berlaku` | Belum. `pages/serverPreparation.ts` hanya mengenal `Ya`, `Tidak`, dan kosong | Tambah dua pilihan. Alasan wajib untuk keduanya. "Tidak" tetap menahan pengajuan |
| Lampiran V&V bertahap terlihat | Selesai. `GET /paket/:id/lampiran` memberi berkas ke empat peran paket (diuji online) | Sebagian. PIC dan Direktorat melihat formulirnya; Penyedia hanya melihat ringkasan; Admin tidak melihat | Tampilkan lampiran `<paket>:form-<id dokumen>` secara baca saja bagi Penyedia, lokasi `workflow/stages/Stage4DataPreparationWorkspace.tsx` |
| Catatan wajib menurut makna jawaban | Tidak ada aturan khusus | Belum. `workflow/auditItemReview.ts` mewajibkan catatan untuk semua jawaban audit; fase lain tidak sama sekali | Pakai `sourceQuestionNeedsAttention` dari `sourceConcernEvaluation.ts`: wajib bila jawabannya bermasalah. Apakah "Sesuai" pada audit tetap perlu catatan menunggu keputusan (mentor nomor 15) |
| Filter ruas di laporan | Data tersedia: tiap kegiatan harian membawa ruasnya | Belum. `reports/ReportFilters.tsx` dan `query.ts` belum punya filter ruas | Tambah filter ruas untuk laporan kegiatan harian dan tindakan perbaikan. Filter provinsi menunggu daftar resmi |

### Semua pekerjaan, urut prioritas

| No | Pekerjaan | Berhasil bila |
|---|---|---|
| 1 | Temuan 1, PCI tertahan | Paket dengan PCI dapat "Diterima" tanpa mengubah data browser |
| 2 | Temuan 7, pesan batas waktu | Layar membaca ulang dan menampilkan keadaan sebenarnya |
| 3 | Temuan 6, versi Tahap 0 | Centang lalu catatan cepat tersimpan keduanya |
| 4 | Temuan 5, kiriman 3B dini | Mengisi Tahap 1 tidak menghasilkan panggilan `tahap3b-r28` |
| 5 | Temuan 3, klik kedua | Dua penyerahan berurutan berhasil pada klik pertama; perubahan dari orang lain tetap ditolak |
| 6 | Temuan 4, menarik VALID | Keputusan PIC tersimpan dan status menjadi Draft |
| 7 | Temuan 2, formulir Lendutan | Setelah kontrak bagian 5 disetujui dan dipasang |
| 8 | Empat kebutuhan lama di atas | Sesuai tabel |
| 9 | Riwayat Tindakan Perbaikan: gagal muat terlihat seperti kosong (`serverCorrections.ts`) | "Riwayat gagal dimuat" berbeda dari "Belum ada riwayat" |
| 10 | Tombol ganti/lepas bukti masih aktif setelah "Diterima" | Tombol mati beserta alasannya |
| 11 | Survei harian saat objek pekerjaan belum didaftarkan | Layar menjelaskan bahwa Balai perlu mendaftarkan objek |
| 12 | Tahan rekaman dari Tahap 3B (`serverStage3Periodic.ts`) | Tersimpan lewat periode (`heldRecordIds`), lalu `PUT /tahap3a-r28/:sesiId` |
| 13 | Hapus kegiatan harian dan hapus penugasan alat | Tombol disembunyikan; data dipertahankan untuk jejak |
| 14 | Impor CSV ke server (`SurveyCsvPanel.tsx`) | Riwayat tetap ada setelah muat ulang. Perlu gate menyala |
| 15 | Bukti BA per kegiatan (`ba/scopedEvidence.ts`) | Tersimpan di server. Perlu gate menyala |
| 16 | Usulan akun (`AuditPage.tsx`) | Menunggu keputusan siapa yang membuat akun |

## 5. Usulan: penyimpanan formulir penerimaan Lendutan

**Status: usulan. Belum ada kode atau SQL yang dibuat.** Implementasi dimulai setelah disepakati.

### Formulir sumber

Dokumen: "Lampiran Checklist/checklist Survey Lendutan/CHECKLIST KALIBRASI dan VALIDASI LENDUTAN.docx". Di frontend: id `5e082f210ca6976a-acceptance`, SHA-256 `744ef5182ea246e0b6b8a68865cde6e4819a433f39be5700e46e05061dd76e8f`.

| Tabel | Isi |
|---|---|
| T46 | Informasi umum |
| T47 | Peralatan: FWD, BB, atau LWD |
| T48 | Rincian data: lima baris dan total |
| T49 | Verifikasi audit |
| T50 | Kualitas data |
| T51 | Status penerimaan |
| p135, T52 | Catatan, rekomendasi, tanda tangan |

Dua puluh tiga isian wajib menurut aturan frontend sekarang:

- 12 pilihan: `t47:r1:c2`; `t49:r2`, `r3`, `r5` (`:c3`); `t50:r2` sampai `r6` (`:c3`); `t51:r2` sampai `r4` (`:c3`).
- 6 teks: `value:t46:r2:c2` sampai `r7` (nama kontrak, nomor kontrak, lokasi, penyedia, pengguna, periode data).
- 3 alat: `value:t47:r2:c2` sampai `r4` (nama/merek, nomor seri, tanggal kalibrasi terakhir).
- 2 nomor dan tanggal: `paragraph:p127:s0` dan `s1`.

### Struktur data

Tabel baru `stage6_r28_formulir`, satu baris per paket dan jenis survei:

| Kolom | Isi |
|---|---|
| `paket_id`, `survei` | Kunci utama. Untuk sekarang `survei` hanya `LENDUTAN` |
| `dokumen_id`, `dokumen_sha256` | Versi formulir yang diisi |
| `jawaban` | `jsonb`, pasangan kunci dan teks dengan format kunci yang sekarang |
| `versi` | Mulai 1, naik setiap simpan |
| `diubah_oleh`, `updated_at` | Diisi server |

Setiap simpan mencatat nilai lama dan baru di `audit_trail`. RLS aktif dan tabel tidak diberi akses langsung; semua lewat fungsi database.

### Endpoint

```
GET /paket/:id/tahap6-r28/formulir/LENDUTAN
200 {"data":{"survei":"LENDUTAN","dokumen_id":"…","dokumen_sha256":"…","jawaban":{…},"versi":3,
     "lengkap":false,"belum_diisi":["value:t46:r2:c2"],"diubah_pada":"…"}}
     Belum pernah diisi: versi 0, jawaban {}

PUT /paket/:id/tahap6-r28/formulir/LENDUTAN
{"expected_version":3,"dokumen_id":"…","dokumen_sha256":"…","jawaban":{…}}
200 bentuk yang sama dengan GET, versi 4
```

| Kode | Arti |
|---|---|
| 400 | Bentuk salah, kunci tidak dikenal, atau pilihan di luar daftar |
| 403 | Peran tidak berwenang |
| 404 | Paket tidak ada atau di luar cakupan |
| 409 | Versi basi, paket tidak memuat Lendutan, audit belum lulus, atau paket sudah diterima |
| 503 | Gate mati, atau database sibuk dan tidak dapat dihubungi. Baca teksnya |

### Hak akses

| Peran | Baca | Tulis |
|---|---|---|
| PIC Balai paket | Ya | Ya |
| Penyedia paket | Ya | Tidak |
| Direktorat | Ya | Tidak |
| Admin | Ya | Tidak |

Ini mengikuti layar R28 sekarang, yang hanya dapat diisi PIC Balai.

### Validasi

1. Kunci isian harus dikenal formulir; pilihan harus salah satu yang tercetak. Maksimal 200 kunci dan 5.000 karakter per isian.
2. Draf belum lengkap boleh disimpan.
3. Keputusan "Diterima" ditolak server bila paket memuat Lendutan dan formulirnya belum lengkap atau `t51:r2:c3` berisi "Ditolak".
4. Setelah paket diterima, formulir terkunci. Terbuka lagi lewat tindakan perbaikan, sama seperti bukti lain.
5. SHA-256 berbeda dari versi yang didukung ditolak, supaya jawaban tidak menempel pada formulir yang sudah berubah.

### Versi dan baca ulang

- Layar membaca GET saat Tahap 6 dibuka dan menyimpan `versi`.
- Setiap PUT mengirim `expected_version`. Versi basi dijawab 409; layar membaca ulang dan menampilkan perbedaan, tidak menimpa.
- Kelengkapan di `workflowReconciliation.ts` dihitung dari jawaban server, bukan `localStorage`.
- Isian lama di browser tidak dipindahkan diam-diam. Bila ada, layar menawarkan "Pakai isian dari browser ini" dan PIC memutuskan.

### Pemasangan

Gate baru `STAGE6_R28_FORMULIR_RPC`, mati secara bawaan. Urutannya: SQL disetujui dan dipasang, backend online dengan gate mati, frontend siap, gate dinyalakan. **Aturan nomor 3 baru aktif bersama frontend**, supaya paket Lendutan tidak tertahan sebelum layarnya siap.

### Yang perlu disepakati

1. Apakah bentuk di atas cocok dengan `SourceDocumentChecklist`?
2. Bila formulir berisi "Diterima dengan Catatan", apakah keputusan paket wajib sama? Usul kami: wajib sama atau lebih ketat.
3. Apakah Penyedia perlu mengisi bagian peralatan (T47), atau cukup PIC? Usul kami: cukup PIC, seperti sekarang.

## 6. Rekonsiliasi handover P1–P7

Arti status: **Selesai** = kode online dan SQL terpasang. **Sebagian** = ada yang kurang, disebutkan. **Frontend** = server siap, layar belum. **Menunggu** = perlu keputusan atau data luar.

### Per fase

| Fase | Diminta | Keadaan | Status |
|---|---|---|---|
| P1 | Katalog jalan, jembatan, lereng, titik referensi | Terpasang; isinya belum data resmi | Sebagian, data mentor |
| P1 | Alat dan personel manual, status aktif, pilih dengan ID | Online | Selesai |
| P1 | Durasi kontrak | Online | Selesai |
| P1 | Objek pekerjaan per ruas dan survei | Online, dipakai di paket 45 | Selesai |
| P1 | Semester pada lokasi paket | Online | Selesai |
| P1 | Organisasi penyedia | Database hanya menerima satu organisasi | Menunggu, mentor 12 |
| P1 | Provinsi dan drainase | Belum ada kontrak dan data | Menunggu, mentor 8 |
| P2 | Metode PCI Manual/AI konsisten | Ditegakkan server pada Tahap 1, 2, dan 3A | Selesai |
| P2 | Ambang uji produksi | Diperiksa saat PIC menyetujui | Selesai |
| P2 | Kualifikasi personel, "tidak berlaku" | Hanya dua centang | Menunggu, mentor 10 |
| P3 | Isian teknis, cuaca, permukaan, koordinat | Ditegakkan server untuk 8 jenis survei | Selesai |
| P3 | Lampiran per kegiatan | Online. Jumlah dan jenis wajib belum diatur | Sebagian, mentor 10 |
| P3 | Verval 14 hari, pengajuan ulang, BA | Online, diuji ulang di paket 45 | Selesai |
| P3 | Tahan data | Server tersedia | Frontend |
| P3 | Sampel IRI 14 hari, "min" atau "maks" 5% | Dokumen berbeda | Menunggu, mentor 4 |
| P4 | Penyerahan, VALID, audit 1–3 | Online | Selesai |
| P4 | Server menolak "Lulus"/"Sesuai" dengan checklist kosong | Online. Pemeriksaan per butir belum | Sebagian, mentor 10 |
| P4 | Penyerahan Tahap 6 aman terhadap versi basi | Server siap (`versi`), gate mati | Frontend lalu gate |
| P4 | Penerimaan per keluaran, ruas, objek, dan volume | Belum ada | Menunggu, mentor 1, 5, 7 |
| P4 | Formulir penerimaan Lendutan | Belum ada tempat di server | Usulan bagian 5 |
| P5 | Siklus tindakan perbaikan, usulan disetujui PIC | Online | Selesai |
| P5 | Cegah temuan ganda | Berdasarkan sumber, survei, ruas, rekaman, alasan. ID per butir belum | Sebagian, mentor 13 |
| P5 | Tujuh BA, versi, kewenangan | Online | Selesai |
| P5 | Riwayat bukti BA per kegiatan | Server siap, gate mati | Frontend lalu gate |
| P5 | Tanda tangan resmi | Tidak ada | Menunggu, mentor 10 |
| P6 | Lokasi 503 | Diperbaiki, migrasi `20261215131109` | Selesai |
| P6 | Audit empat PUT BA32 | Empat `SIMPAN_BA_R28` cocok dengan log; hanya draf | Selesai |
| P6 | Status baca dan pengaturan notifikasi | Tersimpan per akun | Selesai |
| P6 | Rumus kepatuhan dan peringkat | Dihitung di layar; tidak ada rumus resmi | Menunggu, mentor 6 |
| P7 | Data Master 503 | Diperbaiki, migrasi `20261215125407` | Selesai |
| P7 | Impor CSV tersimpan | Server siap, gate mati | Frontend lalu gate |
| P7 | API eksternal (INVI-J, SMD/LRS, Channel) | Tidak ada endpoint. Tidak dibuat data palsu | Menunggu, mentor 8 |

### Per topik yang ditanyakan

| Topik | Yang sudah ada | Yang belum |
|---|---|---|
| Data Master | Katalog, alat dan personel manual, status aktif | Data resmi; provinsi dan drainase |
| Tahapan | Tahap 0–6 tersimpan di server dan diuji online | "Diterima" untuk PCI (temuan 1) |
| Tindakan Perbaikan | Usul, setuju, laksanakan, uji ulang, tutup; diuji di Supabase pada paket 42 dan lewat layar lokal pada paket 44 | ID temuan per butir; pesan riwayat gagal dimuat |
| Dokumen Mutu | Dokumen berversi, tujuh BA, lampiran | Tanda tangan resmi; bukti BA per kegiatan di layar |
| Penerimaan dan termin | T1–T4, laporan akhir, keputusan akhir, kunci setelah diterima | Per keluaran dan volume; jadwal termin dari kontrak |
| Kepatuhan | Layar menghitung dari data server. Jangan memakai `GET /kepatuhan`, yang membaca tabel lama | Rumus resmi |
| Notifikasi | Tugas aktif, status baca per akun, notifikasi ke PIC terbukti online | Eskalasi H-30, H-7, H+0: cron membaca tabel lama dan tidak menghasilkan kasus R28 |
| Laporan | Dibuat layar dari data server | Filter ruas; uji ketepatan dengan data banyak |
| Peta | Memakai lokasi, objek, dan koordinat kegiatan harian | Geometri ruas dan kode provinsi resmi |
| CSV | Ekspor dari layar. Impor: cek cakupan, ganda, dan riwayat di server | Layar impor; aturan CSV menjadi sesi survei |

## 7. Kontrak backend terbaru

Semua respons: `{ "data": … }` atau `{ "error": "…" }`. Tampilkan `error` apa adanya.

| Kode | Arti |
|---|---|
| 400 | Isian salah |
| 401 | Sesi berakhir |
| 403 | Peran tidak berwenang |
| 404 | Tidak ada atau di luar cakupan |
| 409 | Versi basi, syarat tahap belum terpenuhi, atau data terkunci. Baca teksnya |
| 502 | Respons database tidak sesuai |
| 503 | Gate mati, atau database sibuk dan tidak dapat dihubungi. Baca teksnya |

Alamat di bawah diawali `/paket/:id`.

| Bagian | Endpoint |
|---|---|
| Tahap 0 | `PATCH /checklist-persiapan`; `GET/POST /dokumen`, `POST /dokumen/:id/versi`, `GET /dokumen/:id/download` |
| Tahap 1 | `GET /tahap1-r28`; `PUT /tahap1-r28/checklist/:kode`; `PUT /tahap1-r28/review/:kode`; `POST …/tanggapan` |
| Tahap 2 | `GET /tahap2-r28`; `PUT …/produksi/:kode`; `PUT …/catatan`; `POST …/pengajuan`; `POST …/review` |
| Tahap 3A | `GET/POST /tahap3a-r28`; `PUT /tahap3a-r28/:sesiId` |
| Tahap 3B | `GET /tahap3b-r28`; `PUT …/jadwal`; `PUT …/periode/:periode` |
| Tahap 4, 5, 6 | `GET/PUT /tahap4-r28`; `GET /tahap5-r28`, `PUT /tahap5-r28/:tingkat`; `GET/PUT /tahap6-r28` |
| Objek | `GET/POST /objek-pekerjaan`; `PATCH /objek-pekerjaan/:objekId` |
| Tindakan Perbaikan | `GET /koreksi-r28`; `PUT /koreksi-r28/:kasusId`; `GET /koreksi-r28/riwayat` |
| BA | `GET/PUT /ba` |
| Lampiran | `GET/POST/DELETE /lampiran`; `GET /lampiran/berkas`; `PUT /lampiran-tautan` |
| Notifikasi (tanpa awalan paket) | `GET/POST /notifikasi/dibaca`; `GET/PUT /notifikasi/pengaturan` |

### Tiga kontrak yang menunggu layar

**Impor CSV** (`IMPOR_CSV_R28_RPC`, mati). `GET` dan `POST /impor-csv-r28`.
Kirim `{ nama_file, isi, kolom: { paket_id, balai_id, ruas_id, jenis_survei_id, semester?, objek_id? }, simpan }`; `kolom` adalah nomor kolom mulai 0. Terima `{ disimpan, impor_id, jumlah_baris, jumlah_bermasalah, masalah: [{ baris, masalah: [teks] }] }`. Kode 200 hasil cek, 201 tersimpan, 422 ada masalah, 409 berkas sama. Batas: CSV UTF-8, 2 MB, 10.000 baris, 128 kolom. Penyedia mengimpor; peran lain membaca. Jangan menulis "menjadi data survei".

**Bukti BA per kegiatan** (`BUKTI_BA_R28_RPC`, mati). `GET` dan `POST /bukti-ba`.
Kirim `{ versi, data: { kind, survey, activityRef atau acceptanceScope, reference, recordIds, note, decision?, volume?, unit?, bridgeLength?, correctionReason? } }`. Server mengisi salinan rekaman, waktu, dan pencatat. PIC Balai mencatat; peran lain membaca. Revisi menambah riwayat.

**Versi tautan lampiran** (gate yang sama, `BUKTI_BA_R28_RPC`). `GET /lampiran` sudah memberi `versi` per tautan. `PUT /lampiran-tautan` menerima `{ lingkup, data, versi }` dan menjawab `{ lingkup, versi }`; versi basi 409. Selama gate mati, jangan mengirim `versi`.

### Gate

Semua gate alur R28, `LAMPIRAN_R28_RPC`, `BA_R28_RPC`, `NOTIFIKASI_R28_RPC`, dan empat gate P1 menyala di Render. Yang mati hanya `IMPOR_CSV_R28_RPC` dan `BUKTI_BA_R28_RPC`; keduanya dinyalakan setelah layarnya siap.

Untuk backend lokal, `backend/.env` perlu `P1_WORK_OBJECTS_ENABLED`, `P1_ASSIGNMENT_MASTER_IDS_ENABLED`, `P1_MASTER_MANUAL_ENABLED`, dan `P1_CONTRACT_DETAILS_ENABLED` bernilai `true`. Tanpa yang pertama, kegiatan harian baru ditolak.

### SQL 16–17 Desember

Arsip di `backend/db-reference/*-applied.sql`.

| Arsip | Migrasi | Pengaruh |
|---|---|---|
| `r28-1-aturan-server` | `20261216082021` | Aturan teknis, BA, dan kunci bukti ditegakkan server |
| `p1-stage1-fingerprint-compatibility` | `20261216082125` | Persetujuan Tahap 1 tetap berlaku |
| `p1-contract-details` | `20261216082129` | Durasi kontrak |
| `p1-manual-master` | `20261216082258` | Alat dan personel manual |
| `r28-2-impor-csv` | `20261216082303` | Impor CSV |
| `r28-3-bukti-dan-celah` | `20261216125441` | Bukti BA, versi tautan, kunci termin |
| `p1-assignment-master-ids` | `20261216125544` | Alat dan personel dengan ID |
| `semester-lokasi-paket` | `20261216130504` | Pilihan semester |
| `r28-4-checklist-terisi` | `20261216130508` | Checklist kosong ditolak |
| `r28-5-checklist-tetap-terisi` | `20261216132547` | Checklist tidak dapat dikosongkan |
| `p1-work-objects` | `20261216134410` | Objek pekerjaan |
| `r28-6-pic-batal-valid` | `20261217042108` | PIC dapat menarik VALID |
| `r28-7-lendutan-tanpa-checklist-bertahap` | `20261217042113` | Lendutan dapat "Sesuai" di Tahap 4 |
| `r28-8-ajukan-ulang-setelah-ba` | `20261217043538` | Pengajuan ulang setelah BA |

**Jangan dipasang:** `p1-catalog-organization-candidate.sql`. Aturannya akan menghalangi Penyedia membuat paket.

## 8. Pertanyaan untuk mentor

Nomor 1–14 sama dengan handover 16 Desember. Nomor 15–17 ditambahkan dari pembacaan ulang P1–P7.

| No | Pertanyaan | Yang tertahan |
|---|---|---|
| 1 | Penerimaan parsial dilakukan sebelum atau sesudah audit Direktorat? KAK 2026 §11.10.5 dan flowchart 03c berbeda | Penerimaan per keluaran |
| 2 | Deviasi panjang LRS tepat 30 m: lolos atau tidak? | Aturan Tahap 4 |
| 3 | Sampel audit Lendutan 5% (formulir T31) atau 10% (KAK)? | Sampling audit |
| 4 | Formulir IRI 14 hari menulis "min 5%", KAK "maks 5%". Mana yang benar? | Sampling 3B |
| 5 | Format jadwal dan termin kontrak seperti apa, dan siapa yang boleh mengubahnya? Semester I minggu pertama (KAK) atau kedua Juni (PP)? | Jadwal termin |
| 6 | Apa rumus peringkat kepatuhan: komponen, bobot, dan nilai sama? | Kepatuhan |
| 7 | Apa satuan volume, identitas objek, dan aturan tumpang tindih tiap survei? Bagaimana selama koreksi? | Volume |
| 8 | Apakah sumber resmi CSV atau API Channel? Kami perlu template kolom, kode master, daftar provinsi, geometri ruas, data drainase, data 2025, dan akses SMD/LRS | Data Master, peta, CSV, integrasi |
| 9 | Saat H+0, apakah kasus koreksi dibuka otomatis, dan atas nama siapa? | Eskalasi |
| 10 | Butir mana yang wajib berkas, apa syarat kualifikasi tiap peran, kapan personel boleh "tidak berlaku", dan apakah BA perlu tanda tangan elektronik resmi? | Bukti wajib, personel, BA |
| 11 | Apakah gerbang RNI/LRS berlaku untuk survei di luar SMD? Apa output jembatan khusus dan SMKK? | Tahap 4 |
| 12 | Apakah sistem dipakai lebih dari satu perusahaan penyedia? | Organisasi |
| 13 | Bolehkah dua temuan pada satu rekaman dibuka bersamaan, dan apa identitas resmi satu temuan? | Tindakan Perbaikan |
| 14 | BA 3B tertahan bila jembatan pada periode itu hanya Inventarisasi. Apakah itu memang aturannya? | BA 3B |
| 15 | Pada audit, apakah jawaban "Sesuai" tetap memerlukan catatan, atau hanya jawaban bermasalah? | Catatan wajib |
| 16 | Bila formulir penerimaan Lendutan berisi "Diterima dengan Catatan", bolehkah paketnya "Diterima" penuh? | Formulir Lendutan |
| 17 | Siapa yang berwenang membuat dan mengusulkan akun pengguna? | Usulan akun |

## 9. Bukti uji

| Uji | Hasil |
|---|---|
| Backend `npm test`, 17 Desember | 394 dari 394 dan 53 dari 53 |
| Frontend `test:domain`, 17 Desember | 757 dari 757 |
| Frontend `test:server`, 17 Desember | 138 dari 138 |
| Pemeriksaan tipe backend dan frontend | 0 galat |
| Paket 45 lewat layar online, empat peran | Tahap 0–6 selesai, kecuali "Diterima" (bagian 2) |
| Sidik jari paket 1–44 sebelum dan sesudah | Sama |
| Paket 44, delapan jenis survei, layar lokal dengan database Supabase | Tahap 0–6. "Diterima" saat itu tersimpan hanya setelah kunci PCI ditiru di browser uji; itu **bukan** bukti bahwa layar sudah benar |
| Paket 42, delapan jenis survei lewat API, baca ulang empat peran online | 41 dari 41 pada baca ulang |
| Balai lain dan Penyedia lain terhadap paket 42 | Tertutup. Akun disimulasikan di database, bukan login |

Uji otomatis frontend lulus walau temuan 1–7 ada. Artinya belum ada uji yang menjaga ketujuh hal itu; sebaiknya ditambahkan bersama perbaikannya.

## 10. Yang belum diuji atau belum dibuktikan

- "Diterima" untuk paket dengan PCI tanpa manipulasi. Menunggu temuan 1.
- Delapan jenis survei lewat layar online. Yang online baru PCI dan Lendutan; delapan jenis diuji lewat layar lokal.
- Dua Balai dan dua Penyedia dengan login sungguhan. Perlu akun kedua.
- Penulisan sebagai Admin secara online. Direktorat sudah menulis Audit 3.
- Siklus Tindakan Perbaikan lengkap lewat layar online. Menunya terbuka; siklusnya diuji di lokal.
- Ketepatan angka laporan, kepatuhan, peta, dan ekspor dengan data banyak.
- Penyebab perlambatan database pada temuan 7.

## 11. Uji integrasi bersama

Setelah temuan 1 sampai 6 diperbaiki, jalankan paket baru dengan syarat berikut:

1. Memakai situs online, empat akun peran, tanpa mengubah `localStorage` dan tanpa melewati validasi.
2. Memuat PCI dan Lendutan, dari Tahap 0 sampai "Diterima".
3. Setiap simpanan dibaca ulang dari browser lain.
4. Membuka satu tindakan perbaikan setelah diterima, sampai ditutup dan diterima kembali.
5. Sidik jari paket lain diperiksa sebelum dan sesudah.

Formulir Lendutan masuk uji ini hanya bila bagian 5 sudah disetujui dan dipasang.
