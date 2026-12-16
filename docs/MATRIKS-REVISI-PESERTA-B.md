# Matriks pemeriksaan: Tahap 0, catatan wajib, dan laporan per ruas

Tanggal: 15 Desember 2026. Diperiksa langsung dari dokumen sumber, kode frontend di branch `backend` (sama dengan `frontend` 6c340ad untuk bagian ini), dan database Jala-Mutu. Belum ada kode frontend yang diubah.

Singkatan: **RP** = `revisi presentasi.txt` (nomor baris). **KAK** = `Update_KAK_2026_Rev_7552.docx`. **PP** = Draft Petunjuk Pelaksanaan QC/QA.

## 1. Tahap 0: status jawaban

Struktur empat kelompok dan 25 butir tetap. Server dan API sudah mengenal semua status di bawah ini sejak 15 Desember 2026. Layar belum.

| Status | Arti | Alasan | Boleh dipakai di |
|---|---|---|---|
| (kosong) | Belum diisi | - | Semua butir |
| Ya | Tersedia / sudah dilakukan | Opsional | Semua butir |
| Tidak Ada | Datanya memang tidak tersedia | Wajib | AWAL-01 s.d. AWAL-04 |
| Tidak Berlaku | Tidak termasuk lingkup paket | Wajib | AWAL-02, AWAL-04, KOOR-04, DOK-04, DOK-11 |
| Tidak | Persyaratan belum terpenuhi | Wajib | Semua butir |

Daftar butir di kolom terakhir adalah usulan dari tabel di bawah, bukan kutipan sumber.

## 2. Tahap 0: butir yang diminta diperiksa

| Butir | Dasar sumber | Kondisi di kode sekarang | Usulan |
|---|---|---|---|
| DOK-01 Laporan Pendahuluan | RP 69: yang wajib di Laporan Pendahuluan. KAK Bab 19 | Centang terkunci sampai PDF tertaut. Server menolak pengajuan tanpa PDF | Tetap, lampiran wajib |
| DOK-09 Program Mutu | KAK 11.10.1 dan Bab 19 (Quality Management Plan) | Centang terkunci sampai PDF tertaut. Server menolak pengajuan tanpa PDF (sejak 16 Desember 2026) | Tetap, lampiran wajib |
| AWAL-01 Survei tahun sebelumnya | RP 170: kalau tidak ada, tulis alasannya. KAK Bab 9 | Ada tempat upload, belum mengunci centang | "Tidak Ada" + alasan. Lampiran opsional |
| AWAL-02 BA verval jembatan | Tidak ditemukan sebagai syarat tersendiri di KAK/PP | Sama seperti AWAL-01 | "Tidak Berlaku" bila paket tanpa survei Jembatan |
| AWAL-03 PHO/FHO penanganan | KAK 11.4: basis data jembatan diperbarui saat FHO bila ada penanganan | Sama seperti AWAL-01 | "Tidak Ada" + alasan |
| AWAL-04 Peta dan dataset lereng | KAK 11.5: lokasi lereng ada di Lampiran E | Sama seperti AWAL-01 | "Tidak Berlaku" bila paket tanpa survei Lereng |
| LAP-05 Rencana validasi per 200 km | KAK Bab 19: bagian isi Laporan Pendahuluan | Ada tempat upload, belum mengunci centang | Tidak perlu unggah ulang. Rujuk ke DOK-01 |
| DOK-02 s.d. DOK-08 | KAK Bab 19: bagian isi Laporan Pendahuluan | Tanpa tempat upload | Tetap, rujuk ke DOK-01 |
| DOK-10 RKK / SMKK | KAK 12.1.1 | Ada tempat upload, belum mengunci centang | Lihat keputusan K2 |
| DOK-11 RMLLP | KAK 12.1.1 dan PP 3.2.1.1 mencantumkannya **tanpa** "bila diperlukan" | Sama seperti DOK-10 | "Tidak Berlaku" hanya dengan alasan yang dinilai Balai. Dasar sumbernya lemah |
| KOOR-04 BKJTK | KAK 11.4.3: wajib berkoordinasi dengan Balai Jembatan untuk Jembatan Khusus | Centang saja | "Tidak Berlaku" bila tidak ada jembatan khusus di paket |
| DOK-04 Uji coba jembatan | KAK 11.10.8: setiap tim survei jembatan **wajib** membuat laporan uji coba | Centang saja, label "bila ada" | Berlaku bila paket memuat survei Jembatan. Selain itu "Tidak Berlaku" |

### Pemeriksaan ulang AWAL-02 dan AWAL-04 (16 Desember 2026)

KAK 2026, Draft PP, dan Lampiran Checklist tidak memuat checklist khusus Tahap 0, dan tidak menyebut kedua butir ini sebagai dokumen persiapan wajib. Aturan statusnya adalah penafsiran dari lingkup survei berikut.

| Butir | Isi sumber | Tidak Ada | Tidak Berlaku |
|---|---|---|---|
| AWAL-02 | KAK 11.4 memakai hasil Pemeriksaan Detail 2025 untuk menentukan jembatan yang diperiksa. KAK juga mengenal jembatan yang baru diserahterimakan. Checklist Audit Jembatan menanyakan apakah BA verval sudah dibuat | Paket punya survei Jembatan, tetapi BA lama tidak tersedia | Paket tanpa survei Jembatan |
| AWAL-04 | KAK 11.5: lokasi survei lereng ditetapkan Pengguna Jasa di Lampiran E, dan inventarisasi dilakukan untuk lereng yang belum ada di basis data | Paket punya survei Lereng, tetapi peta atau dataset belum tersedia | Paket tanpa survei Lereng |

"Tidak Berlaku" bukan pemenuhan otomatis: server mewajibkan alasan dan menolaknya bila survei itu ada di kontrak. Jawaban dan alasannya ikut tersimpan dalam pengajuan, lalu Balai menyetujui atau mengembalikan paket dengan catatan. Layar Balai masih perlu menampilkan status dan alasannya (Peserta B).

Server bisa mengetahui paket memuat survei Jembatan atau Lereng dari lingkup kontrak. Jembatan khusus belum bisa diketahui otomatis, karena master jembatan masih kosong.

## 3. Catatan wajib per jawaban

Kode sudah punya pemetaan jawaban temuan di `sourceFormSemantics.json` dan `sourceConcernEvaluation.ts`. Hasil lengkap per butir ada di `MATRIKS-JAWABAN-TEMUAN.csv`: 55 formulir, 4.251 butir pilihan.

| Formulir | Butir | Punya jawaban temuan | Punya jawaban perlu perhatian | Tanpa keduanya |
|---|---|---|---|---|
| Kalibrasi & validasi | 631 | 611 | 18 | 2 |
| Konsistensi | 578 | 550 | 9 | 19 |
| Verval internal | 927 | 896 | 55 | 26 |
| Verval 14 hari | 691 | 605 | 70 | 36 |
| Verval bertahap | 818 | 721 | 38 | 59 |
| Audit tingkat 1-3 | 588 | 568 | 6 | 14 |
| Penerimaan | 18 | 17 | 1 | 1 |

**Aturan yang diusulkan:** catatan wajib bila jawabannya termasuk temuan atau perlu perhatian. Jawaban lain opsional.

**Kondisi sekarang:** kewajiban catatan per butir hanya ada di audit (`missingAuditNotes`), dan di sana berlaku untuk **semua** jawaban, termasuk "Sesuai".

**"Tidak" yang bukan temuan** (contoh):
- PCI Manual, verval bertahap `t10`: jenis kerusakan "Ditemukan: Tidak" (12 butir).
- IRI, konsistensi `t13`: kondisi lapangan seperti hujan atau kemacetan (11 butir).
- Lendutan, kalibrasi `t6:r3`: "Apakah penggantian sensor diperlukan?" Di sini justru "Ya" yang berarti temuan.
- PCI AI, verval internal `t21`: "Perlu perbaikan ..." Di sini juga "Ya" yang berarti temuan.
- "N/A", "Tidak Relevan", dan "Tidak Ada Data Historis".

**Pemetaan yang perlu diperiksa lagi.** Jawaban ini terlihat buruk, tetapi di kode belum dianggap temuan:

| Formulir | Butir | Jawaban | Sekarang |
|---|---|---|---|
| Drainase, verval internal | t13:r10:c2 | PERLU SURVEI ULANG | Tidak ditandai |
| Drainase, kalibrasi | t11:r6:c2 | PERLU KALIBRASI/VALIDASI ULANG | Tidak ditandai |
| Drainase, verval 14 hari | t13:r7:c2 | Gagal | Perlu perhatian |
| Lereng, verval 14 hari | t13:selection | Perlu revisi | Tidak ditandai |
| Lereng, kalibrasi | t19:selection | Data tidak valid, perlu survei ulang | Perlu perhatian |
| Jembatan, kalibrasi | paragraph:p19 | Perlu pemeriksaan ulang | Tidak ditandai |
| Jembatan, kalibrasi | t14:r4:c2, t14:r6:c2 | Perlu Dilengkapi | Tidak ditandai |
| Jembatan, kalibrasi | t14:r8:c2 | Kurang | Tidak ditandai |
| Jembatan, verval 14 hari | t15:r5:c2, t15:r7:c2 | Kurang | Tidak ditandai |
| Jembatan, verval 14 hari | t15:r2:c2 | Perlu Percepatan | Tidak ditandai |
| PCI Manual, konsistensi | paragraph:p13 | Hasil Tidak Konsisten | Perlu perhatian |
| Lalu Lintas, verval internal | t9:r6:c3 s.d. t9:r8:c3 | Ada (gangguan) | Tidak ditandai |

Catatan Penyedia, PIC Balai, dan Direktorat tetap terpisah.

## 4. Laporan per ruas

| Dimensi | Filter di `src/reports` | Data di server |
|---|---|---|
| Balai, paket, jenis survei, tahap, status, tanggal | Sudah ada | Ada |
| Ruas | **Belum ada.** Aktivitas hanya menaruh ruas di teks `context`. Koreksi punya `road`, tetapi tidak dibawa ke laporan | Ada di sesi harian (`sesi_survei.ruas_id`) |
| Provinsi | Belum ada | **Belum ada data.** `balai.provinsi` kosong di 33 Balai, dan `ruas_jalan` tidak punya kolom provinsi |
| Jembatan / lereng | Belum ada | Kolomnya ada di `lokasi_pekerjaan`, tetapi master jembatan dan lereng masih kosong |

Filter ruas hanya sah untuk **aktivitas harian** dan **tindakan perbaikan**. Keputusan verval dicatat per paket dan survei, sedangkan audit dan penerimaan dicatat per paket. Keduanya jangan disalin ke tiap ruas. Saat filter ruas aktif, tampilkan keterangan bahwa rekaman itu berlaku untuk seluruh paket.

## 5. Pembagian kerja

| Pekerjaan | Siapa |
|---|---|
| Status "Tidak Ada" dan "Tidak Berlaku" di database dan API Tahap 0 | Backend (Anin), **selesai** |
| Kolom provinsi pada ruas, setelah ada daftar resminya | Backend (Anin) |
| Pilihan status + alasan di layar Tahap 0, dikirim dalam satu permintaan | Frontend (Peserta B) |
| Catatan wajib mengikuti jawaban temuan / perlu perhatian | Frontend (Peserta B) |
| Perbaikan pemetaan pada tabel bagian 3 | Frontend (Peserta B) |
| Filter ruas di laporan | Frontend (Peserta B) |

## 6. Keputusan yang perlu disepakati

| No | Pertanyaan | Saran |
|---|---|---|
| K1 | Apakah "Tidak" (belum terpenuhi) menahan pengajuan? | Ya. "Tidak Ada" dan "Tidak Berlaku" beralasan boleh lanjut. **Disetujui Peserta B 16 Desember 2026, sudah dipasang di server.** Draf tetap bisa disimpan |
| K2 | Lampiran apa yang wajib di Tahap 0? | Hanya Laporan Pendahuluan dan Program Mutu, seperti penguncian di layar sekarang. **Dipasang di server 16 Desember 2026** |
| K3 | Di audit, apakah catatan tetap wajib untuk jawaban "Sesuai"? | Cukup untuk temuan dan perlu perhatian, supaya sama dengan tahap lain |

## Batas pemeriksaan

- Pemetaan jawaban diambil dari kode. Keempat ribu butir tidak dibandingkan satu per satu dengan pedoman tiap survei.
- KAK dan PP ditelusuri lewat bagian terkait dan pencarian kata kunci.
