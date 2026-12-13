# P4 V5 — pemisahan penyerahan, penerimaan dan termin
Baseline P3 03a0cea; V1–V4 kumulatif. Kandidat, belum final.

## Acuan asli dan perbedaan
- KAK 2026 11.10.5: audit internal sebelum penyerahan; Balai dapat memeriksa selama survei atau saat menerima data; BA penerimaan parsial sesuai volume diterima, akhir setelah seluruh lingkup selesai dan data diterima. Direktorat dapat mengaudit data yang diunggah. Tabel termin: T3 20%, upload VALID, laporan survei Semester I, BA verval Direktorat. Bobot bukan persentase durasi kontrak.
- Flowchart QAQC Survey Kondisi Jalan.pdf hlm 11 (03b), 12 (03c), 13 (03d), berlabel TA 2027: Audit 1 sebelum upload; BA Balai lalu Audit 3/BA Direktorat sebelum BA penerimaan parsial/akhir; BA parsial/akhir syarat pencairan termin. Ini lebih ketat dari redaksi KAK 2026. Jangan menyatakan ketentuan Audit 3 untuk BA Balai semata-mata berasal dari kode. Draft Petunjuk Pelaksanaan 3.2.4.1–2 juga membedakan audit Balai dan Direktorat; bagian E menyebut Balai menerbitkan BA parsial/bertahap.
- BERITA ACARA PENERIMAAN DATA.docx: keputusan per survei, IRI Semester I/II, ruas dan volume, catatan/tindakan perbaikan. Flag T1–T4 bukan pengganti BA tersebut.
- BUKTI/revisi presentasi.txt: Pak Hary meminta satu workspace audit lengkap dengan checklist, catatan wajib dan lampiran; temuan mengikuti hirarki provinsi/ruas/jenis survei dan subbutir, bukan ID terisolasi. Penerimaan/termin lebih banyak checklist; jadwal dari tanggal kontrak dan hari kalender, format dari mentor masih dibutuhkan. Pak Ade meminta unduhan hasil per Balai/paket/jenis survei. Transkrip tidak menyelesaikan konflik urutan BA secara eksplisit.

## Perubahan V5
- Penyerahan Penyedia memeriksa Audit 1 yang berlaku, bukan menunggu Audit 2/3. Balai dapat menandai telah diperiksa tanpa menunggu Audit 3; status Diperiksa tetap bukan penerimaan. Draft penyerahan dibersihkan saat paket/role berubah. Ringkasan Penyedia menampilkan status audit internal paket.
- T3 tetap memerlukan VALID dan hasil audit sesuai alur existing; ditambah pemeriksaan referensi BA Direktorat (status lulus saja tidak cukup). Tidak ada nomor BA otomatis. Tidak mengubah tanggal, bobot, atau database.
- Gate penerimaan akhir dan flag administrasi termin masih konservatif sementara, tidak dinyatakan final. Konflik flowchart TA 2027 vs KAK 2026 perlu keputusan mentor: apakah BA Balai per volume/periode boleh sebelum BA Direktorat, apakah BA akhir memerlukan Audit 3, bagaimana BA pusat dan BA Balai dibedakan; jangan menyamakan penerimaan dengan status pencairan. Gate laporan akhir yang menunggu termin dan model partialReceipts perlu rekonsiliasi bersama, bukan aturan definitif.

## Backend
- Pertahankan payload existing R28 dan penyimpanan penyerahan existing (lihat P4-V4-HANDOVER-ANIN.md). Pada pengajuan validasi paket, role Penyedia, jenis survei, lingkup, bukti, Audit 1 berlaku; jangan wajibkan Audit 2/3. Pada pemeriksaan validasi role dan kepemilikan Balai, versi pengajuan, riwayat; jangan otomatis menerbitkan BA. Direktorat/Admin tidak mengubah keputusan Balai.
- Validasi T3: status upload resmi dan referensi BA verval Direktorat yang sah terkait paket/periode/survei; server harus menguji otorisasi, versi, dokumen bukan sekadar teks. Tidak ada endpoint/kolom baru dalam patch ini.
- Model BA parsial yang dibutuhkan: relasi paket/Balai/provinsi/ruas/jenis survei, periode, volume dan satuan sesuai survei, versi penyerahan, keputusan, catatan, referensi BA, identitas penandatangan, bukti dan audit trail. Ini kebutuhan desain, bukan kontrak API yang disepakati. Tautkan BA ke periode tagihan; status bayar terpisah. Format jadwal termin dari mentor, server menghasilkan jadwal per kontrak, FE read-only. Jangan menggunakan bobot 30–30–20–20 sebagai pembagi hari kalender.
- Uji negatif role, lintas paket, Audit 1 hilang/stale/duplikat, Audit 2/3 belum mulai, BA Direktorat kosong, revisi dan concurrency; uji integrasi API aktual dan browser empat role masih terbuka. Scope audit saat ini package-level, bukan bukti semua volume telah diterima. RNI/LRS dan sampling seluruh survei belum final.

## QA
58 tes domain terisolasi lulus (flowRules, stage6Handover, sourceChecklistRepository; transpile hook TS). Bukan typecheck/build atau E2E. Installer diwarisi V4, belum diuji Windows. Tidak commit/push.
