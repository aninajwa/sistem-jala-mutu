# P4 — Checklist keluaran termin dan cakupan penerimaan

Baseline 03a0cea; kumulatif terhadap kandidat Catatan & Bukti. Tidak ada perubahan backend.

## Acuan langsung
- Update_KAK_2026_Rev_7552.docx, tabel Tahapan / Persentase / Perkiraan Rentang Waktu / Output Pekerjaan. T1: mobilisasi, kalibrasi/validasi alat, survei pendahuluan, laporan pendahuluan, SMKK. T2: pengumpulan dan pengolahan data Semester I sesuai lingkup, BA validasi, BA verval Pengguna Jasa, laporan Jembatan Khusus jika ada, SMKK. T3: unggah DJBM VALID, laporan hasil survei Semester I, BA verval Direktorat. T4: kalibrasi/validasi, pengumpulan, pengolahan, BA validasi dan unggah IRI Semester II, SMKK, laporan akhir.
- Transkrip revisi presentasi: Pak Ade menekankan laporan pendahuluan sebagai pemeriksaan termin; Pak Hary meminta bentuk checklist dan jadwal dari tanggal mulai dan durasi kontrak, dengan format termin yang beliau buat. Rentang perkiraan dan bobot bukan rumus tanggal.

## Implementasi
`termOutputChecklist.ts`: proyeksi baca-saja berdasarkan sumber dan state paket; status Tercatat bukan kelulusan resmi. T1 memakai kesiapan gabungan persiapan/kalibrasi/produksi untuk indikasi kalibrasi; laporan pendahuluan memakai keputusan yang ada. T3 menggunakan status VALID dan BA audit Direktorat yang masih berlaku. T4 menggunakan kesiapan gabungan Semester II dan referensi laporan akhir; IRI Semester II tidak ditampilkan sebagai kewajiban paket non-IRI. Keluaran tanpa bukti khusus berstatus Perlu konfirmasi, tidak disimpulkan dari progres atau flag termin. T2 belum punya referensi hasil validasi semester/BA Balai yang dapat dipastikan identik, sehingga tidak memakai BA periode sebagai pengganti.

`Stage6AcceptanceWorkspace.tsx`: checklist pada kartu Penyedia dan tabel Balai, tanpa submenu atau penyimpanan palsu. `ScopedEvidencePanel.tsx`: riwayat bukti dibatasi paket aktif dan menampilkan ruas serta rentang tanggal rekaman yang disimpan; rentang ini bukan periode resmi kontrak. `flowRules.ts`: token legacy BA penerimaan T1–T4 ditampilkan sebagai dokumen pendukung termin, bukan BA resmi; payload dan jurnal tetap sama.

## Kebutuhan integrasi (usulan kontrak, bukan endpoint yang telah tersedia)
R28 GET/PUT tetap tidak diubah. Anin perlu menyepakati kontrak per paket + termin + identitas keluaran + jenis survei yang berlaku: referensi dokumen resmi/rekaman, versi bukti, status pemeriksaan, catatan, pemeriksa, waktu dan sumber status. Backend menentukan applicability dari kontrak; Penyedia memasok bukti, Balai memeriksa sesuai kewenangan, Direktorat mengesahkan BA miliknya, Admin tidak mengambil keputusan teknis. Validasi server: paket penugasan, referensi nyata, cakupan jenis/ruas/volume/periode, versi terkini, jejak perubahan, idempotensi, tidak mengubah status bayar. Untuk jadwal perlu format resmi mentor dan data kontrak; jangan menghitung tanggal dari bobot. Tidak ada endpoint baru yang dipanggil.

BA parsial masih menggunakan identitas scope T1–T4/final existing; belum mendukung banyak penerimaan per survei/ruas/periode di satu termin. Perlu identitas penerimaan stabil dan versi, relasi rekaman sumber, satuan volume, tanggal periode resmi, keputusan Balai, referensi BA, dan mekanisme koreksi. Jangan anggap penyerahan Diperiksa sebagai Diterima. Konflik KAK 2026 vs flowchart TA 2027 tentang BA Direktorat sebelum BA penerimaan belum terselesaikan; gate penerimaan akhir dan keterkaitan termin tetap belum dikoreksi di kandidat ini. Perlu menyelaraskan frontend/backend dan aturan dokumen, bukan mengubah satu guard saja.

## QA
QA/unit-term.log: 86 tes Node terisolasi dari flowRules, auditSampleIntegrity, auditItemReview, stage6Handover, termOutputChecklist. Lima tes baru. Test referensi token legacy diperbarui karena label berubah; status historis tetap sama. QA/term-output.log: lima tes baru terpisah. TS transpile bukan typecheck. Pengujian browser/API/Windows belum dilakukan. Belum final, belum commit/push.
