# QA P2
Bukti terminal Dira: A 12/12; B 29/29; C 34/34; D 37/37, typecheck masing-masing lulus. E: tes policy tambahan dan regresi dengan transport simulasi, lihat laporan pengemasan. Typecheck/build dijalankan installer pada Windows. Browser, Supabase, izin lintas paket, validasi resmi, BA dan integrasi Anin belum diuji. Tidak ada perubahan backend/SQL. Skenario uji: Penyedia unggah dan unduh tiap bukti terpilih; catatan item kosong tidak auto-centang; RMPK terpisah; koordinasi tanpa upload; PIC baca paket sendiri, Direktorat read-only, Admin tidak menjadi reviewer; reload/perangkat kedua; gagal upload/link, stale version, dokumen terkunci; uji PCI kedua metode dan BA setelah integrasi. Jangan commit/push sebagai final sampai hasil disepakati.

E: bukti terminal Windows 39/39, typecheck dan build lulus. F: uji regresi tambahan acuan jabatan dan autofill BA; verifikasi SHA template asli. Belum uji browser, live API atau empat role.

## Kandidat penutupan setelah F
Bukti Windows F dari Dira: 41/41, typecheck dan production build lulus. Kandidat ini: 97/97 unit test terisolasi dengan Node 22 dan transpile TypeScript global, loader menggantikan modul auth Supabase dengan fungsi yang melempar bila dipanggil. Tidak ada koneksi Supabase. Tes reviewReadiness tambahan belum dapat dijalankan karena React tidak tersedia; installer memasukkannya untuk lingkungan Windows. Instalasi npm lokal tidak lengkap (cache miss); bukan kegagalan kode yang telah terbukti. Typecheck penuh, build, UI browser, akses empat role, penyimpanan resmi dan pengujian integrasi kandidat belum dikonfirmasi. Log terisolasi disertakan di ZIP. Tes BA lama yang menganggap angka uji produksi sebagai angka kalibrasi dikoreksi agar tidak mengarang data. Installer memeriksa hash kumulatif A–F, backup, rollback source jika pemeriksaan gagal, tidak commit/push. Setelah lulus, preview empat role dan cek data resmi sebelum commit/handover. Tidak mengklaim seluruh P2 selesai produksi.

## Preview Penyedia (11 Desember 2026)
Kandidat penutupan: typecheck, 107 unit test dan build lulus di laptop Dira. Preview menemukan placeholder catatan terlalu spesifik, baris kalibrasi renggang, unggahan umum mendominasi dan panel pengajuan muncul saat uji coba terkunci. Patch preview memperbaiki empat temuan ini tanpa mengubah aturan kelulusan, identitas bukti atau API. Pengujian visual ulang dan lintas role masih terbuka.

## Perapihan akhir preview (11 Desember 2026)
Catatan Tahap 0/1/2 ringkas dan dapat diperbesar; placeholder netral. Lampiran per butir mempertahankan identitas lama; tidak ada unggahan baru pada konfirmasi yang tidak memerlukan bukti. IRI: unggahan sertifikat di 5.4, bukti lama 2.1 tetap terbaca. Dokumen umum bernama sesuai kebutuhan sumber dan bukti hasil uji keseluruhan tetap tersedia dalam bagian tertutup. Form pengajuan Tahap 2 tidak muncul ketika uji coba terkunci. Tidak ada perubahan aturan kelulusan/API. Referensi: transkrip baris 63–87, 91–103, 162–170; sembilan berkas kalibrasi cocok SHA-256 dengan katalog. Pemetaan lampiran merupakan kebijakan UI selektif, bukan daftar wajib baru. Pengujian visual ulang, sumber seluruh ambang teknis, dan perjalanan empat role masih terbuka.

## Penutupan frontend P2 - 11 Desember 2026

- Kandidat closure: typecheck, 107/107 unit test dan build lulus.
- UI FINAL: typecheck dan 108/108 unit test lulus.
- Preview visual empat role menggunakan paket IRI pada database testing.
- Preview bukan pengujian transaksi end-to-end.
- Detail kualifikasi, pengesahan BA, izin jembatan, validasi PCI server dan status N/A membutuhkan integrasi backend.
- Validasi server wajib menolak persetujuan tanpa persyaratan yang sah.
- Pengujian seluruh survei dalam satu paket dan verifikasi ambang teknis masih terbuka.
- P2 ditutup sebagai frontend handover, bukan production-ready.
- Konfigurasi sementara testing telah dikembalikan.
- Perubahan backend P1 tetap dipertahankan.
