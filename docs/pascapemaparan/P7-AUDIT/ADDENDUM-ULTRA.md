# Addendum P7 · audit berdasarkan dokumen pekerjaan dan bukti aktual

Baseline stabil GitHub dibaca ulang. Frontend masih pada `ec4e8f90c82c63d8c9254c08c00dab267201b996`, parent P5 `8729f7f9f6b49e5bd878436cacece3301c3ae258`. Branch integrasi-backend di `86d5418d669db38cab61336506d19c6abbe1160f` pada pemeriksaan. Kandidat P7 sebelumnya menjadi titik awal. Rekonsiliasi 32 berkas laptop dari putaran sebelumnya tetap berlaku. Tidak ada publikasi P7. Lihat master handover untuk daftar source per fase serta matriks R01–R20 historis.

## Hasil terbaru dan batas sumber

- BA32: bukti ringkasan audit trail server yang dibagikan memuat empat transaksi `SIMPAN_BA_R28` berurutan dengan versi awal kosong lalu 1, 2, 3, dan 4. Keempatnya perubahan draf saja, tanpa versi terbit atau snapshot historis baru. Pembacaan ulang versi 4 tercatat cocok. Bukti ini berasal dari Anin–Claude, diperiksa konsistensinya di Work, dan belum dicocokkan ke log HTTP browser. Panduan baca-saja sebelumnya dipertahankan sebagai metode untuk ekstrak empat baris mentah, bukan prosedur yang perlu diulang sekarang.
- Pak Hary mengarahkan CSV dan upload sebagai mekanisme sementara sambil menyiapkan API Channel. CSV master ruas belum diterima. Tiga arsip tersedia: Gorontalo, Bali, Hasil Kunjungan. ZIP Jawa Timur tidak tersedia. Hasil Kunjungan memuat formulir sampling berlabel Jawa Timur dan Bali, sebagai rujukan di arsip itu. PPT R19–R20 belum pernah dibuat. Gunakan transkrip.
- Ketiga file CSV nyata dalam Hasil Kunjungan merupakan ekspor GAPMAN IRI, bukan master ruas. Terdapat preambel alat dan tabel jarak (m), elevasi (mm), IRI (mm/m), lintang, bujur. Sebagian rekaman kehilangan koordinat, dan satu file memiliki nilai pada kolom yang judulnya kosong. Tidak ada identitas paket, Balai, ruas, atau objek di tubuh CSV. Pemilihan konteks dari server diperlukan. Data tersebut tidak digunakan sebagai titik dashboard atau dasar penilaian mutu resmi.
- Dokumen, foto dan workbook baru dipakai sebagai bahan pengujian dan referensi. Keberadaan berkas dalam ZIP tidak membuktikan penugasan paket aplikasi, identitas objek master, penerimaan pekerjaan, maupun bukti yang sudah terdaftar di Storage. Tidak ada berkas pekerjaan mentah dalam paket source atau QA.

## Perubahan frontend

| Area | Perubahan | Source | Kontrak |
|---|---|---|---|
| CSV dengan ID | Validasi ID objek opsional terhadap lokasi/ruas/survei/semester, objek aktif, laporan masalah, konfirmasi dan unduh status lokal. | `workflow/intake/surveyCsv.ts`, `SurveyCsvPanel.tsx` | `GET /paket/:id/objek-pekerjaan`, `GET /paket/:id/lokasi-pekerjaan`; tanpa POST baru. |
| Ekspor alat | Adapter GAPMAN terpisah, pengecekan per baris, tampilan ID lokasi IRI dan objek aktif, konfirmasi setelah format dan konteks sesuai, unduh masalah. | `workflow/intake/gapmanCsv.ts`, `GapmanCsvReview.tsx` | Lokasi, objek, dan penugasan existing. File asli tetap di perangkat. |
| Upload bukti | Tautan Penyedia dari hasil cek lokal ke formulir upload sumber Tahap 4. Teks menjelaskan beda upload bukti dan impor CSV. | `workflow/PackageHub.tsx`, `pages/PackageLocationPanel.tsx`, `Stage4DataPreparationWorkspace.tsx` | `POST /paket/:id/lampiran` saat ini menerima PDF/JPG/PNG. CSV asli perlu kontrak ingest atau bukti baru yang berizin. |
| Dashboard lokasi | Filter ruas dan survei, detail lokasi, semester, objek, sumber, status aktif, tahap paket dan tautan sumber. Snapshot di luar filter tidak dimuat. Fallback ruas tetap diberi label terbatas. | `pages/MonitoringP6a.tsx`, `pages/packageGeographyRead.ts` (existing) | RPC `baca_lokasi_paket_p1` dan `p1_read_work_objects`; adapter peta cakupan Balai tetap tidak mengarang geometri. |
| Data Master | Filter provinsi dari label pada catatan Balai dan filter status aktual. Pencarian atau filter kosong punya reset. Tab kode resmi provinsi masih menunggu katalog yang berwenang. | `pages/MasterPage.tsx` | `GET /admin/data-master`; jenis katalog ruas, jembatan, lereng, titik di route infrastruktur. Input manual alat/personel existing. |
| QA | Tambah browser GAPMAN desktop/mobile dan latihan filter master, uji unit format dan validasi objek. | `scripts/verifySurveyCsvBrowser.mjs`, `scripts/verifyUi09Final.ts`, `workflow/intake/*.test.ts` | Fixture dipisah dari data lapangan dan server aktif. |

## Tugas Claude setelah Anin menyetujui integrasi

1. Jalankan verifikasi akses existing di sandbox dua Balai dengan penugasan Penyedia/PIC berbeda. Uji baca lokasi, objek, histori BA serta upload PDF dan unduh hash dari akun kedua yang berizin. Uji pihak di luar paket dan Admin untuk keputusan teknis. Simpan kode HTTP, keputusan RPC/RLS/Storage dan korelasi log yang disamarkan.
2. Diagnosis geometri dan lokasi. Gunakan kontrak existing `paket/:id/lokasi-pekerjaan`, `ruas-jalan/assignment`, `objek-pekerjaan`, `p1_admin_infrastructure_catalog`. Dokumentasikan hasil 403/404/503 dan flag rollout/grant. Setelah master resmi disetujui, sepakati tautan kode provinsi/ruas, objek, sumber, versi, CRS dan tipe geometri. Pastikan token pengguna yang berlaku mengisolasi paket dan Balai pada semua pembacaan.
3. Rancang kontrak ingest CSV dan API Channel bersama Anin. Usulan operasi, bukan endpoint existing: pemeriksaan batch dengan paket/Balai yang berasal dari otorisasi, ruas/lokasi/objek/survei dari scope version, nama sumber, versi format, checksum, field dipetakan, serta hasil per baris. Konfirmasi memakai pengenal batch + idempotency key. Server memeriksa scope ulang, menyimpan audit/riwayat per pengguna berizin dan mengembalikan status tercatat. Acceptance: pengajuan duplikat tidak menghitung ulang rekaman, versi usang ditolak, kehilangan koordinat dan kolom tak dikenal tidak diam-diam diimpor, batching dapat dilacak, hasil unduhan sesuai versi. Pisahkan jalur master ruas dari data pengukuran dan lampiran. API Channel kelak menjalankan validasi dan provenance yang sama.
4. Temuan, penerimaan, notifikasi dan laporan lanjut mengikuti backlog yang bernama fitur dalam master, dengan sumber, daftar field, kontrak, kewenangan dan acceptance. Hasil BA32 berguna sebagai regresi draf dan histori existing. Tidak perlu menulis ulang BA32 atau mengulangi PUT.
5. Buktikan volume parsial/akhir anti-overlap dan jadwal kontrak nyata tanpa menetapkan formula baru. Konfirmasi perlakuan RNI/LRS, ranking serta rekap mutu pada data hilang. Pelaporan resmi, outbox persisten, dan komposit tidak diturunkan dari angka fixture.

```mermaid
flowchart LR
  CSV["CSV dan bukti"] --> FE["Pemeriksaan frontend"]
  FE --> API["API paket dan objek"]
  FE -.-> Batch["Impor / API Channel mendatang"]
  Batch -.-> DB["Data dan audit berizin"]
```
