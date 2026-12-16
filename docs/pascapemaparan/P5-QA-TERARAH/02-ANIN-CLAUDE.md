# Handover integrasi P5 untuk Anin Najwa dan Claude

## Kontrak yang sudah digunakan

| Kontrak | Bentuk request/response existing | Source dan SQL |
|---|---|---|
| GET `/paket/:id/koreksi-r28` | `{data:[{kasus_id,data,versi,ajuan}]}`; adapter merekonsiliasi ID dan versi server | `frontend/src/pages/serverCorrections.ts`, `backend/src/routes/koreksi-r28.ts`, `baca_koreksi_r28` |
| PUT `/paket/:id/koreksi-r28/:kasusId` | `{expected_version,data}`; versi 0 untuk kasus baru | `simpan_koreksi_r28`; verifikasi koreksi SQL 20261205210000 dengan DB aktif |
| GET `/paket/:id/koreksi-r28/riwayat` | `{data:[{kasus_id,waktu,peran,ajuan,sebelum,sesudah}]}` | `baca_riwayat_koreksi_r28`; kasus tetap dimuat bila riwayat gagal, sehingga respons kosong dan gangguan perlu dibedakan di kontrak berikutnya |
| GET/PUT `/paket/:id/ba` | GET daftar `kunci,data,versi`; PUT `kunci,expected_version,data`, data berisi `draft` dan `versions` | `frontend/src/workflow/ba/serverBa.ts`; `backend/src/routes/ba-r28.ts`; baca/simpan BA R28 |
| GET/POST/DELETE `/paket/:id/lampiran`, GET `/paket/:id/lampiran/berkas?kunci=...`, PUT `/paket/:id/lampiran-tautan` | indeks `lampiran,tautan`; upload multipart; akses blob; tautan `lingkup,data` | `frontend/src/workflow/repository/serverAttachments.ts`; `lampiran-r28.ts` dan bucket `lampiran-r28` |

## Pekerjaan integrasi berurutan

1. Konfirmasi deploy SQL `20261205210000-koreksi-r28-pemeriksa-riwayat-applied.sql`. Dalam paket uji, Penyedia membuka/mengajukan/melaksanakan, PIC Balai sesuai penugasan meretur atau menyetujui, dan pemeriksa sumber menguji ulang/menutup. Untuk Audit 1/2/3 jalankan berturut Penyedia/Balai/Direktorat. Tolak Admin menulis, akun asing membaca, Reviewer Audit 3 menyetujui usulan sebagai Direktorat, dan versi lama menulis. Pastikan status kembali ke tahap audit asal untuk pemeriksaan ulang dengan rekaman raw tetap sama.
2. Sediakan identitas temuan otoritatif dari transaksi tahap sumber. Hubungkan paket dan Balai, kode provinsi dan ruas, survei dan metode, objek, periode, rekaman, versi checklist, butir, tingkat audit dan referensi bukti. Tolak duplikasi aktif berdasarkan ID temuan yang benar dengan unique constraint/transaksi dan idempotency. Simpan dugaan duplikat sebagai informasi terpisah. Kemunculan ulang setelah penutupan dapat memiliki ID temuan baru dan relasi ke kasus terdahulu. Jangan menurunkan identitas dari narasi.
3. Untuk konflik versi, uji dua akun membaca versi sama, satu menyimpan, satu mendapat konflik tanpa menimpa. Baca ulang versi terkini. Pertahankan snapshot versi, aktor/trusted timestamp dan referensi artefak berkas immutable per pengajuan serta hasil pelaksanaan. Riwayat tidak boleh berubah ketika draft berikutnya diperbaiki.
4. Uji penyimpanan lampiran dengan file PDF yang benar, ikat ke identitas dokumen atau percobaan, baca dari sesi perangkat kedua dan cek hash payload. Uji tenant asing, role baca tanpa hak tulis, file terlepas dan draft lama. Terapkan status penerbitan resmi/nomor/TTE lewat proses yang ditetapkan dan simpan terpisah dari snapshot draft. Jangan menafsirkan `reviewed-local` sebagai BA terbit.
5. Untuk monitoring P6, sediakan data terotorisasi per penugasan yang memuat cakupan, versi dan timestamp sumber, gate/stage, checklist applicability, pemeriksaan dan dokumen wajib. Backend perlu membedakan tidak terukur, belum diperiksa, dan nol. Untuk peta gunakan ID master provinsi, ruas, objek dan geometri resmi. Notifikasi persisten/penjadwalan serta pengingat masih memerlukan kontrak, aturan penerima dan frekuensi yang disepakati. Peringkat menunggu definisi pembilang, penyebut, bobot, ambang, periode dan perlakuan data tidak lengkap.

Contoh **usulan bentuk data**, tanpa route atau kolom yang diasumsikan tersedia

```json
{
  "findingId": "<id dari transaksi tahap asal>",
  "packageId": "<id paket>",
  "origin": {
    "stage": "Audit tingkat 3",
    "reviewId": "<id pemeriksaan>",
    "sourceRevision": 7,
    "itemId": "<id butir>",
    "recordId": "<id rekaman>"
  },
  "caseVersion": 3,
  "attempt": 2,
  "evidence": [{ "fileId": "<id Storage>", "sha256": "<digest snapshot>" }],
  "previousCaseId": null
}
```
