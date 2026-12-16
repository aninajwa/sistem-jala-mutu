# Handover teknis Anin dan Claude

Baseline P5 Git `8729f7f9f6b49e5bd878436cacece3301c3ae258`. P6 disiapkan untuk branch frontend setelah persetujuan. Branch integrasi-backend, migration, database dan Storage tidak diubah.

## Prioritas 1 · Empat PUT BA paket 32

HTTP 200 hanya membuktikan kontrak server menerima penggantian record pada kunci tertentu dan menaikkan versi. Route memanggil `simpan_ba_r28`; RPC mencatat `audit_trail` dengan aksi `SIMPAN_BA_R28`, `nilai_lama`, `nilai_baru`, pengguna, identitas paket/kunci, dan waktu. GET `/api/paket/32/ba` memanggil `baca_ba_r28` dan hanya menunjukkan snapshot terkini.

1. Gunakan akun dengan penugasan paket 32. Jalankan pemeriksaan GET-only melalui `Periksa-BA-Paket.ps1` dari laptop yang membuka port 5000. Jika log HTTP tersedia, ambil waktu, actor yang sesuai penugasan, `kunci`, versi request, dan versi response untuk empat PUT.
2. Di jalur audit yang sudah diotorisasi, cocokkan dengan empat event `ba_dokumen_r28` / `SIMPAN_BA_R28` untuk paket dan kunci tersebut. Bandingkan terpisah `draft` dan `versions` pada nilai lama/baru. Periksa status, versi dokumen, identitas aktivitas/survei/audit, dan referensi lampiran. Snapshot saat ini tanpa audit/delta lama tidak cukup membuktikan empat peristiwa hanya draf.
3. Jika hanya draft berubah, catat hash ringkasan sebelum/sesudah serta identitas pengujian. Jika `versions` berubah, periksa penanggung jawab dokumen dan jenis keputusan sebelum menentukan tindakan. Jangan menghapus atau memperbaiki data berdasarkan asumsi.
4. R28 yang ada menguji scope paket dan optimistic concurrency. Konfirmasi apakah server perlu memvalidasi transisi resmi per tipe BA, mengunci versi reviewed, dan memisahkan draf serta histori resmi sebagai entitas. UI P5 tetap memegang gate yang sudah ada.

Pada Work, koneksi HTTP ke localhost:5000 ditolak. Tidak ada sesi Windows, akses audit, kredensial, atau izin Storage aktif yang digunakan. Perbaikan P5 pada adapter BA mengisolasi data/respons sesi lama dari sesi baru. Tidak ada perubahan data paket 32 yang dilakukan oleh Work.

## Prioritas 2 · Lokasi dan peta

| Kontrak aktual | Diagnosis | Retest yang diminta |
|---|---|---|
| GET `/api/paket/:id/lokasi-pekerjaan` | Memanggil `baca_lokasi_paket_p1` setelah pemeriksaan paket. Database `PGRST202` dimapping ke 503 RPC tidak ditemukan; `57014` juga 503 ketika pernyataan timeout. Endpoint ini sendiri tidak memakai tiga flag penetapan. | Ambil body 503 dan log server tanpa token. Verifikasi fungsi public/app_private, schema cache, grant authenticated, dan paket in-scope. Uji out-of-scope tidak bocor. |
| GET `/api/paket/:id/ruas-jalan/assignment` | Memerlukan ketiga flag `PACKAGE_ROAD_ASSIGNMENT_ENABLED`, `PACKAGE_ROAD_ASSIGNMENT_APPROVED`, `PACKAGE_ROAD_ASSIGNMENT_AUTHORIZATION_INSTALLED` serta RPC `daftar_opsi_ruas_paket` yang mengembalikan `scope_version`. Pakai PIC yang ditugaskan. | Jangan hidupkan flag sebelum otorisasi terpasang dan disetujui. Setelah aktif, cocokkan `scope_version` dan scope survei kontrak. |
| GET `/api/paket/:id/ruas-jalan`, GET `/api/paket/:id/objek-pekerjaan` | Fallback hanya ruas yang melekat pada paket. Objek yang aktif dipetakan via paket/lokasi, bukan nama atau perkiraan koordinat. | Sediakan sumber resmi kode provinsi, ID ruas/jembatan/lereng, tipe geometri, CRS, dan versi. Tentukan grant by scope. P6 belum mengasumsikan route spasial baru. |

## Prioritas 3 · Notifikasi, dokumen, ekspor dan formula

- Uji `GET/POST /api/notifikasi/dibaca` dari dua sesi akun yang sama, lalu satu akun berbeda. ID tugas dibuat dari identitas dan status tugas yang tersedia. Pastikan revoke assignment segera menghilangkan tugas dari UI. API yang ada menyimpan status baca dan pengaturan, tanpa outbox pengiriman pusat.
- Uji lampiran berindeks pada paket valid dan paket asing. Pastikan file yang sudah ditarik atau tanpa objek Storage tidak boleh dianggap terbukti tersedia. Ringkasan P6 hanya mengklaim tautan metadata yang diketahui dan memberi pembacaan ulang per paket. Verifikasi unggah/unduh memakai paket sandbox; log token dan payload sensitif dilarang dibagikan.
- Untuk kepatuhan agregat, cocokkan cara denominator dengan contoh multi-Balai dan multisurvei. GET `/kepatuhan` dan `COMPLIANCE_RPC` ada, namun aturan M9a/M9c, bobot, data tidak berlaku, cakupan dan tie belum disahkan untuk peringkat. Konfirmasi ke Pak Hary sebelum menjadikan ranking resmi.
- CSV P6 informatif dari snapshot yang dimuat. Layanan ekspor resmi berikutnya perlu versi, penomoran, rujukan bukti stabil, periode dan filter, serta uji RLS. Tambahkan pengujian lintas akun untuk Penyedia, PIC Balai, Direktorat dan Admin sebelum aktivasi live.
