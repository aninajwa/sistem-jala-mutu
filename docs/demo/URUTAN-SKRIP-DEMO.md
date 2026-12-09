# Urutan skrip demo Paket A / Paket B (Jembatan, SIMULASI)

Paket A (id 33, `DEMO-A-JBT-2026`) = latihan, sudah dijalankan penuh Tahap 0–6 pada 2026-12-06.
Paket B (id 32, `DEMO-B-JBT-2026`) = live demo, masih di kondisi awal yang sama dengan Paket A sebelum dry run:
hanya baris master (kontrak DRAFT, SPMK 2026-11-02, survei Jembatan, ruas id 2, lokasi "Rutin"). Tidak ada data tahap.

Semua nilai isian ada di `frontend/scripts/uji/demo-skenario.ts`. Yang berbeda antara A dan B hanya identitas
(nomor seri alat, nomor BA, nama berkas). Kredensial hanya dari variabel lingkungan `JM_<PERAN>_EMAIL/PASSWORD`.

Jalankan dari folder `frontend/`. Untuk Paket B tambahkan `JM_DEMO=B` (Tahap 0: `JM_UJI_PAKET_ID=32`).
Tanpa `JM_HEADLESS=1` jendela browser tampil (berguna saat latihan).

| No | Perintah | Peran | Hasil yang diharapkan |
|---|---|---|---|
| 1 | `tahap0.ts` (`JM_UJI_PAKET_ID`) | Penyedia → PIC | Laporan pendahuluan disetujui |
| 2 | `demo-tahap1.ts` | Penyedia → PIC | Kalibrasi & personel Sesuai |
| 3 | `demo-tahap2.ts`, lalu `demo-tahap2-balai.ts` | Penyedia → PIC | Validasi produksi disetujui |
| 4 | `demo-tahap3a.ts` | Penyedia | 6 rekaman survei harian |
| 5 | `demo-tahap3b.ts` | Penyedia | Periode 1 diserahkan |
| 6 | `demo-tahap3b-balai.ts` (`JM_FASE=temuan`) | PIC | Temuan JBT-SIM-04 → kasus 1 terbuka |
| 7 | `demo-kasus1.ts` | Penyedia ↔ PIC | Kasus 1 ditutup |
| 8 | `demo-tahap3b.ts` (ajukan ulang), lalu `demo-tahap3b-balai.ts` (`JM_FASE=tutup`) | Penyedia → PIC | Validasi periode akhir dicatat **sebelum** BA, lalu BA periode 1 |
| 9 | `demo-tahap4.ts` (`JM_FASE=data`) | Penyedia | Paket data, gerbang LRS, dokumen mutu, 3 lampiran |
| 10 | `demo-tahap4-balai.ts`, lalu `uji-tahap4-hasil-review.ts` | PIC | Form V&V bertahap lengkap; Hasil review Jembatan **Sesuai** (opsi A) |
| 11 | `demo-tahap4.ts` (`JM_FASE=valid`) | Penyedia | VALID tercatat (manual, dengan bukti) |
| 12 | `demo-tahap5.ts` (`JM_LEVEL=1`) | Penyedia | Audit Tingkat 1 Lulus |
| 13 | `demo-tahap4.ts` (`JM_FASE=serah`) | Penyedia | Referensi serah + kesiapan lokal |
| 14 | `demo-tahap5.ts` (`JM_LEVEL=2 JM_FASE=tolak`) | PIC | Audit 2 Ditolak → kasus 2 terbuka |
| 15 | `demo-kasus2.ts` | Penyedia ↔ PIC | Usulan dikembalikan → revisi → disetujui → laksana → ditutup |
| 16 | `demo-tahap5.ts` (`JM_LEVEL=1`), `demo-tahap4.ts` (`JM_FASE=valid`), `demo-tahap4.ts` (`JM_FASE=serah`) | Penyedia | Penutupan kasus mengembalikan VALID ke Draft dan audit ke tinjau ulang: catat ulang |
| 17 | `demo-tahap5.ts` (`JM_LEVEL=2`), lalu `JM_LEVEL=3` | PIC, Direktorat | Audit 2 dan 3 Lulus |
| 18 | `demo-tahap6.ts` | Penyedia ↔ PIC | Penyerahan diperiksa, 5 kriteria, T1–T4, laporan akhir, Diterima + BA akhir |
| 19 | `demo-dampak.ts` | 3 peran | Dashboard, Notifikasi, Tindakan Perbaikan, Dokumen Mutu, Pelaporan, Analisis & Kepatuhan terbuka tanpa galat |

Contoh: `$env:JM_DEMO='B'; $env:JM_LEVEL='2'; $env:JM_FASE='tolak'; node --import tsx scripts/uji/demo-tahap5.ts`

## Catatan urutan (dari dry run Paket A)
- Langkah 8: validasi periode akhir (lokasi uji, alat tidak berubah) dicatat sebelum nomor BA. Sejak migrasi
  `20261206110000` PIC tetap bisa mencatatnya setelah BA, tetapi urutan ini yang benar.
- Langkah 13 dan 16: mencatat VALID mengosongkan referensi serah, sedangkan server meminta referensi serah untuk
  Audit Tingkat 2. Catat VALID dulu, baru referensi serah.
- Langkah 16: penutupan kasus 2 (bukan audit-saja) mengembalikan VALID ke Draft dan menandai semua audit tinjau ulang.
  Ini aturan R28, bukan galat.
- Sampel Audit 2 dipilih acak; kasus 2 mengikuti sampel pertama.
