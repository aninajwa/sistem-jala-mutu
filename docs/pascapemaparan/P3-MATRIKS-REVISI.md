# P3 — Matriks revisi dan sumber (revisi 01)
| Kebutuhan | Sumber | Kondisi sebelum | Hasil revisi 01 / status |
|---|---|---|---|
| Pemeriksaan harian | Flowchart p7; Draft PP p21; KAK 2026 | Flag awal true | Default false, data lama tanpa bukti tidak diasumsikan sesuai |
| Catatan | Transkrip baris 162–170; Draft PP p21 | Catatan kejadian umum | Catatan per butir pada technicalData; uji API langsung belum |
| Elemen/foto jembatan | Transkrip baris 103; KAK §11.4, Laporan Validasi Lapangan Tabel 19 | Referensi formulir umum | Ringkasan elemen terstruktur dan foto per elemen; belum daftar resmi INVI-J atau pemeriksaan NK lengkap |
| Bukti harian | Transkrip baris 103 dan 107 | Scope seluruh jenis | Scope sesi, bukti lama tetap arsip; backend perlu otorisasi sesi |
| Bukti Verval | Transkrip baris 107 | Panel umum | Catatan ringkas, upload per baris terpilih (lihat p3PeriodicEvidence.ts), dokumen umum ditutup; cek kelengkapan semua varian masih terbuka |
| Konsistensi / repeatability | Flowchart p8–9 (TA 2027), KAK 2026, checklist asli | Perhitungan existing | Dipertahankan; belum rekonsiliasi seluruh ambang, sampel dan aturan metode dengan KAK |
| Penahanan data | Flowchart p9 | Multiple PUT | Tes konteks P1 diperbarui, kontrak transaksi backend dicatat |
| BA dan bukti periode | Formulir sumber dan flowchart p8–9 | Tautan per butir tidak terbaca dengan benar | Snapshot dan rekap hanya bukti aktif dalam periode yang tepat |
| UI/role | Arahan penyederhanaan mentor | ID internal dan catatan renggang | ID internal di riwayat harian diganti label, layout catatan rapat; preview 4 role belum |
| Lendutan | KAK 2026 / checklist Lendutan | Form internal/periodic khusus | Dipertahankan; audit lanjutan pemetaan bukti khusus belum |
| INVI-J | Transkrip baris 107 | API belum tersedia | Tidak membuat data resmi palsu; Anin / PIC sumber |

Catatan: 25 entri katalog fase consistency/internal/periodic14 cocok SHA-256 dengan dokumen DOCX di ZIP sumber (termasuk turunan IRI/Lendutan dari dokumen kalibrasi). Kecocokan hash bukan bukti semua aturan atau pemetaan UI benar. Rinci cek seluruh tabel/ambang dan preview sebelum status final. Foto/video pada sumber tidak berarti endpoint upload mendukung video; gunakan referensi valid dan catat kebutuhan backend.

## Tambahan revisi 02
| Kebutuhan | Dasar | Hasil |
|---|---|---|
| Bukti semua survei | KAK 2026 §§11.1–11.9, §11.10.4 | Bukti sesuai objek/metode, bukan template elemen jembatan untuk semua |
| Cuaca IRI optik | §11.1.3 | Hujan/basah ditolak untuk data layak, bukan sekadar menambah waktu pemanasan |
| Cuaca PCI | §11.2.6 | Cuaca mendukung/permukaan kering pada Manual dan AI, kualitas citra khusus AI |
| Lendutan periode >1 | Kontrak penyimpanan dan form aktif | Tidak jatuh ke penyimpanan browser ketika login; uji server simulasi |
| Bukti Lendutan internal/bersama | Draft PP C.4/C.5 dan parameter form aktif | Bukti selektif sesuai parameter, rekap dan BA terisolasi |
| Bukti formulir tambahan | 9 dokumen DOCX asli dicocokkan hash dan baris | 15 baris terpilih baru, tidak mengubah jawaban/ambang |
| Sampling IRI 14 harian | KAK §11.10.4 vs checklist IRI periodic14 | Maksimum 5% vs minimum 5%; konteks perlu rekonsiliasi, tidak mengarang ambang |

Pemetaan lampiran adalah pilihan implementasi pendukung pemeriksaan, bukan daftar wajib baru. P3 belum lulus penerimaan lintas role/browser, seluruh aturan teknis belum direkonsiliasi.

## Kandidat penutupan — konsistensi dan keputusan
| Kebutuhan | Sumber | Hasil / batas |
|---|---|---|
| IRI CV, PCI AI SD | KAK 2026 §11.1 / §11.2, IRI 14 harian D.6 | Batas 5/8 dipertahankan, satu fungsi untuk UI/pengajuan/BA |
| PCI Manual konsistensi | DOCX CHECKLIST PENGUJIAN KONSISTENSI tabel 3–7 (hash asli terverifikasi) | Batas 10%, 85%, 85%, 15% dievaluasi pada persentase aktual; tabel 7 tetap evaluasi existing; kegagalan numerik sumber menghalangi readiness |
| Penahanan data penilai | KAK §11.10.4 penilaian ulang visual 14 hari | Alat atau operator, scope survei dan periode, tanpa perubahan jika tidak ada kecocokan; transaksi server belum atomik |
| Batas sampling | KAK §11.10.4 dan DOCX IRI 14 harian H | Min 5% vs maksimum 5% tercatat eksplisit; klarifikasi konteks, tidak mengarang aturan |
| Bukti, alur 4 role dan BA | Transkrip 103,107,162–170; flowchart 7–9; PP 21 | Revisi 01–02 dipertahankan, uji integrasi menyeluruh tetap terbuka |

Penutupan frontend merupakan kandidat handover, bukan klaim kelulusan produksi. Tidak ada pengembangan backend dalam patch.

## Temuan visual dan tindak lanjut
| Temuan | Tindakan | Status |
|---|---|---|
| Detail memanjang di kolom sempit | Tampilan detail terpisah dari daftar | Implementasi, perlu preview |
| Catatan Penyedia tampak dapat diedit Balai | Teks baca-saja | Implementasi |
| Dua tombol catatan 3A | Kelompok pengawasan, konteks tetap terpisah | Implementasi |
| Upload umum berulang | Batasi kategori baru yang identik dengan bukti butir; arsip tetap terbaca | Implementasi parsial; sinonim perlu penerimaan |
| Berkas unggahan tidak muncul | Filter format dan pesan kegagalan; pemeriksaan API belum dilakukan | Terbuka integrasi |
- Duplikasi foto Jembatan internal/14 harian juga dipetakan eksplisit dari kategori formulir asli; dokumen tingkat periode yang berbeda dipertahankan.


## Penutupan frontend P3 - 11 Desember 2026

- Revisi 01, 02, closure dan UI FINAL telah terpasang.
- UI FINAL: typecheck, 149/149 unit test dan production build lulus.
- Preview visual empat role telah dilakukan pada paket Jembatan simulasi.
- Detail kegiatan terpisah dari daftar riwayat.
- Catatan Penyedia tampil baca-saja untuk pemeriksa.
- Screenshot terakhir menunjukkan nama berkas dan status lampiran tersimpan.
- Atas keputusan Dira, tombol Catatan Direktorat dan Catatan Pengawasan Lapangan Tahap 3A kembali tampil langsung di toolbar.
- Konteks, API, hak penulis, penerima dan riwayat catatan tidak berubah.
- Pengujian API, penyimpanan lintas perangkat, transaksi hold, pengesahan BA dan paket multi-survei masih memerlukan penerimaan bersama Anin.
- Klarifikasi sampling IRI dan verifikasi seluruh ambang teknis tetap terbuka.
- Status historis paket diterima dengan prasyarat terbaru belum lengkap perlu direkonsiliasi pada P4 dan integrasi.
- Status P3: frontend handover, bukan production-ready.
- Tidak ada perubahan backend, SQL atau konfigurasi database oleh paket P3.
- P1 dan P2 tetap dipertahankan.