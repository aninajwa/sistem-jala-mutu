# JALA MUTU — Master Spesifikasi Revisi Pascapemaparan
**Baseline:** integrasi-backend / 4e3bc6507f16ca9b8a4288f049a944676a617253
**Tanggal:** 9 Desember 2026
**Status:** spesifikasi kerja kumulatif; audit statis substantif sebagian, BELUM disahkan sebagai final implementasi. Tidak ada perubahan aplikasi, commit, push, deployment, database, atau pengujian runtime.

## Cara menggunakan paket
Dokumen ini memperbarui handover, bukan menggantikannya secara diam-diam. Gunakan `01-MATRIKS-R01-R20.md` untuk spesifikasi dan tes per revisi; `02-BUKTI-DAN-KEPUTUSAN.md` untuk temuan dan dasar; `03-CAKUPAN-DAN-SISA-AUDIT.md` untuk penutupan; `04-KATALOG-VERIFIKASI.json` dan `05-INDEKS-SUMBER.json` untuk verifikasi arsip. Label: RAPAT = arahan mentor; SUMBER = ketentuan tertulis (draft tetap draft); STATIS = kode terbukti; USULAN = spesifikasi kerja belum menjadi ketentuan resmi; TERBUKA = belum dibuktikan; EKSTERNAL = perlu pihak luar. Tidak ada status LULUS runtime.

## Prinsip finalisasi yang disepakati
JALA MUTU mengelola QA/QC, bukan mengganti mesin survei sumber. Data resmi diambil jika tersedia; jika tidak, lengkapi bukti yang dibutuhkan, tandai asalnya. Bedakan nilai hasil survei, pemeriksaan batas teknis, kelengkapan, keputusan mutu, dan skor agregat. Koreksi data sumber tetap dilakukan pada sistem asal; JALA MUTU menelusuri tindakan dan buktinya. Empat role tetap: Penyedia, Balai, Direktorat, Admin. PPK Fisik adalah keterlibatan pemeriksa yang perlu direkonsiliasi, bukan role kelima otomatis. Delapan jenis survei (PCI Manual/AI varian). Lingkup paket mengikuti kontrak. Pertahankan checklist PP, Tahap 0–6 termasuk 3A/3B, audit 1–3 dan lifecycle kasus yang benar. Penutupan kasus bukan kelulusan otomatis. UI sesuai tema saat ini, sederhanakan duplikasi dan kartu yang tidak membantu.

## Keputusan arsitektur kerja (usulan teknis untuk audit lanjut)
- Satu identitas paket dan referensi resmi yang stabil; hirarki paket → Balai/provinsi → ruas → objek/segmen → survei/metode/semester → tahap/periode/aktivitas → item pemeriksaan → bukti/keputusan → kasus/dokumen. Ini model konseptual, bukan DDL final. Pertahankan ID lama dan provenance; jangan mengganti PK destruktif.
- Sumber data resmi dan sistem tujuan dipetakan per survei. SMD Jalan: IRI, PCI, Lendutan, Lalin, RNI (Flowchart hlm 11); INVI-J: Jembatan; InSlope: Lereng; InDrain: Drainase. Kontrak API eksternal belum ada. Backend perlu menerima ID resmi, versi sumber, waktu pengambilan dan status; FE menampilkan asal, loading, error, kosong, serta manual fallback sah. Jangan membuat endpoint rekaan.
- Rekaman pemeriksaan harus dapat menyimpan nilai dan status per konteks, catatan dan bukti. Lampiran punya identitas sendiri; satu lampiran dapat menunjang beberapa butir bila memang sesuai. Pisahkan draf dari data diajukan/direview. Reviewer tidak mengubah data sumber Penyedia diam-diam.
- Scope server dan RLS merupakan batas akses, bukan hanya tampilan. Provider sesuai penugasan, PIC sesuai Balai/paket, Direktorat lintas Balai untuk monitoring dan Audit 3; Admin tidak memutus mutu. Multi-role, akun nonaktif, dan relasi paket harus diuji.
- Dokumen mutu: template resmi yang tersedia, draf, versi, bukti, file final dan pihak berwenang. Tidak mengklaim TTE. Termin: bobot pembayaran, tanggal kontrak, output, bukti, keputusan dan progres terpisah.
- Analitik: definisi setiap indikator, unit pembilang/penyebut, periode, scope, status kosong dan provenance. Penyebab ketidakpatuhan harus bisa dibuka sampai pemeriksaan asal. Jangan mengganti formula sebelum sumber resmi dan data aktual direkonsiliasi.

## Urutan implementasi setelah audit ditutup dan disetujui
1. Fondasi identitas, scope, kontrak API, hubungan kasus dan bukti (R01/R02/R10/R18). Dira dan Anin menyepakati kontrak terlebih dahulu. API eksternal yang belum tersedia tidak menghalangi pengujian adapter dengan fixture berlabel.
2. Checklist dan formulir Tahap 0–3B (R04–R07), seluruh jenis dan varian. Audit 55 entri katalog terhadap tabel/renderer/persistensi; jangan meregenerasi dari nol jika sudah tepat.
3. Tahap 4–6, audit, penerimaan, BA, termin (R08/R09/R11/R12). Pertahankan gerbang RNI/LRS hingga policy tujuan sistem jelas. Tanggal resmi, status VALID, keputusan dan dokumen dipisah.
4. Dashboard, analisis, peta, notifikasi, laporan (R03/R13–R17). Berdasarkan data yang sudah konsisten, bukan UI dummy.
5. Uji menyeluruh R19, lalu R20 (PPT aktual). Uji clean build FE/BE, unit, contract, browser, role, penyimpanan lintas sesi, skenario positif/negatif, data sintetis berlabel lalu dataset nyata berizin.

Kandidat terpisah: port 5174 atau kosong lain, backend dan database test terisolasi. Tidak mengandalkan port untuk isolasi data. Bukti, ZIP/patch, backup, manifest perubahan dan instruksi pasang setelah kandidat lulus review. Tidak ada izin commit/push/migration/deploy dari persetujuan audit ini.

## Keputusan terbaru — metode paket P0–P7
Urutan audit global lama digantikan oleh paket terfokus sesuai arahan Dira. P0-KOORDINASI.md adalah cakupan final dan pembagian tanggung jawab; P1-SPESIFIKASI.md adalah kandidat spesifikasi P1. Temuan V2 dan addendum tetap berlaku dengan status bukti masing-masing. P2–P7 belum dispesifikasikan rinci pada turn ini. Pembacaan historis yang tersisa tidak menghambat paket yang telah punya dasar jelas. Seluruh implementasi menunggu persetujuan spesifikasi paket.

## Status P1 terbaru — kandidat kategori A
P0 tetap berlaku. P1 dipertajam pada P1-SPESIFIKASI.md bagian 8. Kontrak backend P1-BACKEND-ANIN.md memisahkan aktual/usulan. P1A-B-C-DAN-UJI.md menetapkan kategori A/B/C, preview terisolasi dan batas hasil. Enam file frontend berubah pada kandidat terpisah, manifest/diff disertakan. Unit 40/40 dengan harness isolasi; build terblokir dependensi, browser belum diuji. Tidak ada pemasangan, database, commit/push/deploy. P2–P7 dan R01–R20 tetap wajib.


## Update P1 fullstack — 9 Desember 2026
Baseline 86d5418 (tree identik). Kandidat lokasi/assignment, API, SQL scope version, akses, paging dan QA lokal tersedia. P1A dipertahankan. Lihat HANDOVER-BACKEND-ANIN.md, MANIFEST-P1-FULLSTACK.json dan README-P1-QA-WINDOWS.md di root. Manual master, kontrak, lookup resmi, RLS/runtime dan build masih terbuka. P2–P7 dan R01–R20 tetap wajib.

### Status P1 Fullstack V2 (86d5418)
Kandidat kumulatif menambahkan informasi kontrak dan master manual alat/personel, memperkuat pembacaan identitas lokasi. Scope P1 masih terbuka pada selector referensi master berdasarkan ID (R28), lookup resmi dan pemetaan objek seluruh survei, akses, pengujian integrasi dan kompatibilitas legacy. Kontrak, file, bukti uji dan keputusan tersisa dikonsolidasikan pada HANDOVER-BACKEND-ANIN.md dan P1-SPESIFIKASI.md. P1 belum siap pasang; P2–P7 tetap wajib. Tidak ada perubahan produksi/remote.


## P1 V3 — status implementasi
Penugasan Tahap 1 berdasarkan ID master telah dikodekan pada FE, API, schema dan proposal SQL `p1-assignment-master-ids-candidate.sql`. Lookup terikat organisasi dan scope paket; legacy dipertahankan dengan penolakan ambiguitas; flag opt-in default false. 53 unit/regresi dan 17 kontrak statis lulus; belum diuji SQL/API/browser. Temuan blocker kompatibilitas hash review (kolom master baru) serta sisa objek seluruh survei dan RLS dirinci pada HANDOVER-BACKEND-ANIN.md. P1 belum final. P2–P7 tetap wajib.

## P1 V4 update — internal context and compatibility
Referensi teknis terbaru: `P1-MATRIKS-PENUTUPAN.md`, `HANDOVER-BACKEND-ANIN.md` V4. Kandidat menambahkan patch fingerprint/snapshot legacy, registry objek internal berbasis lokasi kontrak, scope dan versi; form PIC + selector harian, API/RPC kandidat, FK pair dan pelacakan sumber. Tidak mengganti ID lama atau membuat kode resmi. Status kandidat internal tersedia, bukan lulus runtime. Per-elemen evidence, konsumsi identitas lintas tahap dan kasus serta integrasi eksternal masih terbuka; P2–P7 tetap wajib. Jangan memasang migration atau mengubah GitHub/produksi tanpa persetujuan.


## V4-QA-FIX — konsolidasi patch Windows (2026-12-09)
Checkpoint ini menggantikan V4 untuk pengembangan P2. Bukan pemasangan atau persetujuan rilis.
- Folder proyek utama yang benar: `%USERPROFILE%\Downloads\sistem-jala-mutu-integrasi`. Folder `sistem-jala-mutu` adalah proyek lama dan bukan tujuan pemasangan.
- Folder QA aktif: `%USERPROFILE%\Downloads\JALA-P1-V4-QA-20261209-133913`. Jangan ekstrak ulang atau menimpa folder ini; patch di laptop sudah diterapkan.
- Baseline referensi terakhir yang telah diverifikasi: `integrasi-backend` SHA `86d5418d669db38cab61336506d19c6abbe1160f`, tree `82aa69516662004430b869b2149f96351f9d8e67`. Wajib verifikasi ulang sebelum pemasangan, termasuk path absolut, remote, branch, SHA lokal/remote, git status, perubahan lokal, backup dan kompatibilitas. Nantinya satu branch `frontend` dari integrasi-backend terbaru berisi FE+BE sampai handover Anin. Tidak ada persetujuan pembuatan branch, pemasangan, migration produksi, commit, push atau deployment saat ini.
- TS7030: `frontend/src/pages/serverWorkObjects.ts`, `dailyWorkContextError` menambahkan `return undefined;` pada jalur valid.
- TS2345: `backend/src/routes/stage1-r28.ts` dan `stage2-r28.ts` menolak `req.params.kode` yang bukan string apabila terdefinisi, sebelum regex lama. Tidak mengubah kontrak endpoint, schema, RPC, RLS atau SQL.
- Bukti dari terminal Windows pengguna (Node v24.19.0), folder log `QA-LOGS-20261209-135158`: typecheck FE dan BE lulus, build FE dan BE lulus, unit FE 133/133, kontrak statis BE 30/30, tidak ada gagal/skipped. Bukti asli disimpan dalam `docs/pascapemaparan/P1-closure-evidence/WINDOWS-QA-20261209-135158.txt`. Patch source di arsip ini direproduksi sesuai perintah yang berhasil di laptop; tidak ada pengujian build baru di container dan belum ada verifikasi hash file langsung dari laptop.
- API runtime, SQL/PostgreSQL, RLS, browser empat role dan fingerprint legacy masih terbuka. Tiga kerentanan dependensi FE dilaporkan saat instalasi sebelumnya; jangan menjalankan audit fix --force tanpa review. P2–P7 dan R01–R20 tetap wajib. Integrasi eksternal menunggu Pak Hary.
