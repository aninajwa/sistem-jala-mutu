# P1 — Data Master, identitas, objek, hak akses
Baseline 4e3bc65. Spesifikasi kandidat untuk persetujuan; bukan perubahan codingan. R01/R02/R10/R18/R19. Dasar: register 08, catatan manual rapat, KAK 2026 bab 3,7,11, ERD desain hlm 3–5,8–12, Flowchart hlm 3,17. ERD/Flowchart berlabel TA 2027, bukan bukti schema aktif. Tidak ada pengujian runtime.

## 1. Bukti statis tambahan dari ZIP baseline
| Locator | Kondisi terbukti | Implikasi |
|---|---|---|
| backend/src/routes/admin-data-master.ts | GET /admin/data-master; flag ADMIN_MASTER_READ_RPC, requireAuth, admin saja, RPC admin_baca_data_master; cache no-store | Pertahankan read-only resmi. Jangan membuka endpoint admin ke penyedia untuk selector. |
| frontend/src/pages/MasterPage.tsx:70–83,125–132 | mode server memakai loadServerMaster; mode nonserver memakai registry lokal; parameter sumber ditambahkan dari masterSourceParameterRows | Jangan menyatakan seluruh parameter berasal dari server. Jangan fallback demo pada kegagalan server. |
| frontend/src/pages/serverMaster.ts | empat array balai, jenis_survei, alat, personel; survey row dicocokkan nama dan builtinMasterId; kode BAL/ALT fallback lokal | ID server jenis survei perlu dipertahankan di adapter; label boleh berubah, kode fallback bukan kode resmi. |
| backend/src/routes/ruas-jalan.ts | GET ruas paket mengecek paket terlihat lalu RPC baca_ruas_paket; assignment GET/POST khusus PIC scope Balai/paket; tiga flag PACKAGE_ROAD_ASSIGNMENT_*; create ruas oleh admin/PIC sesuai scope | Pertahankan mekanisme assignment dan flags; runtime belum diketahui. |
| backend/src/schemas/ruas-jalan.ts | create hanya nomor_ruas/nama_ruas, strict | Belum ada input provinsi/geometri pada kontrak ini; jangan mengirim field baru sebelum BE siap. |
| backend/src/routes/paket.ts:37–42,60–132 | requireAuth, denyAdminWorkflowWrites; list paginated 50; POST draft oleh Penyedia dengan RPC buat_paket_draft_dengan_scope; PATCH draft oleh Penyedia; scope PUT terpisah | Pertahankan lifecycle draft dan declared scope; assignment ruas berbeda dari deklarasi survei. |
| backend/src/schemas/paket.ts:8–29 | draft nama, nomor, tahun, balai, jenis_survei_ids; PATCH nama, nomor, tahun, nama_ppk, tgl_spmk; tidak menerima durasi/tgl_selesai; scope expected_version | Kontrak jadwal P4 perlu dikoordinasikan sejak P1; durasi belum dapat dikirim melalui PATCH ini. |
| backend/src/middleware/auth.ts:47–87 | bearer token, cache identity, RPC authenticated_identity_self dan auth user; profil terkunci ditolak, peran/penugasan wajib | Uji invalidasi cache saat cabut akses; tidak menyimpulkan bypass tanpa runtime/RLS. |
| backend/src/routes/admin-role-management.ts:53–89 | baca peran/assignment, mutasi V1 hanya pic_balai, scope_balai_id & scope_paket_id, If-Match update/delete | UI tidak boleh menawarkan mutasi role lain yang tidak didukung. ETag/version dipertahankan. |
| backend/openapi.yaml | endpoint P1 aktual tercatat; tidak ada path lookup objek jembatan/lereng tersendiri pada daftar path | Kontrak lookup baru/extension perlu kesepakatan, bukan endpoint yang sudah ada. |
| frontend/src/workflow/roleNavigation.ts | Admin Data Master tiga submenu; Administrasi & Akses lima submenu; Balai/Dir memiliki paket dan monitoring | Pertahankan menu yang benar, perluasan referensi pada submenu yang ada. |

## 2. Spesifikasi halaman dan interaksi (Dira)
### Admin /data-master
- Pertahankan Balai & Wilayah, Referensi Survei, Alat & Personel. Tambahkan tab internal Provinsi/Ruas/Objek pada Balai & Wilayah sesuai kontrak yang disepakati, bukan banyak menu sidebar. Tabel: kode resmi, nama, induk, status, asal data, waktu sinkron jika tersedia. Filter Balai/provinsi/ruas/jenis objek, pencarian dan detail.
- Jenis survei: delapan jenis, PCI Manual dan AI sebagai metode/varian; tampilkan kode server, metode, satuan, status; parameter uji tetap sumber KAK berversi, bukan diedit bebas. Jangan mengganti ID builtin tanpa mapping. Alat/personel: nama, penyedia, tipe/serial/kualifikasi yang sudah sah; jangan tampilkan NIK/NPWP/kontak yang tidak disediakan API. Input manual boleh bila kontrak dan role memungkinkan; server read-only saat ini tidak boleh ditampilkan seolah mendukung simpan.
- State loading, kosong, tidak berizin, flag belum aktif, error, data stale dan retry. Jangan mengganti error dengan data dummy. Kode internal fallback ditandai internal; tidak boleh diekspor sebagai kode resmi.
### Paket Saya / detail paket (Penyedia)
- Draft: nama, nomor kontrak, tahun, Balai, lingkup jenis survei (minimal satu), PPK, SPMK sesuai schema saat ini. Tambahkan durasi hari kalender dan tanggal akhir hanya setelah kontrak P4 disepakati; tampilkan belum ditetapkan jika tidak tersedia. Jangan mengirim field tidak didukung. Jangan memaksa delapan survei pada paket nyata.
- Bedakan lingkup kontrak yang dideklarasikan dan ruas yang ditetapkan PIC. Selector hanya menampilkan ruas/objek anggota paket dan metode yang relevan. Bila scope belum ditetapkan, tampilkan pesan tindakan yang diperlukan, jangan menawarkan ruas sembarang. Perubahan induk membersihkan pilihan anak yang tidak lagi sah, dengan konfirmasi jika ada isian yang belum disimpan. Data yang sudah disetujui tidak dihapus diam-diam.
### Balai / paket dan penugasan ruas
- Tabel lingkup per ruas, jenis, semester; gunakan assignment capability yang sudah ada. PIC ditugaskan dapat menambah hubungan ruas–survei–semester; jangan memberi hak ke Admin atau Penyedia melalui UI. Perubahan lingkup setelah draft gunakan mekanisme amendment yang ada setelah audit kontrak. Opsi objek hanya pada ruas dan jenis yang sah. PPK Fisik sebagai identitas/penugasan pemeriksa bila disahkan, bukan role baru.
### Direktorat / paket
- Baca lintas Balai sesuai scope; tampilkan hierarki dan kode resmi; tanpa edit master, scope paket atau keputusan Audit 1/2. Admin baca monitoring, tidak mengambil keputusan mutu.
### Admin /audit
- Pertahankan Pengguna & Penugasan, Hak Akses, Jejak Aktivitas, Keamanan Akun, Riwayat Backup. Form penugasan PIC: pilih pengguna, Balai wajib, paket opsional (hanya paket Balai itu); gunakan version/If-Match untuk ubah/cabut. Mutasi role lain tidak diaktifkan tanpa kontrak. Akun terkunci/nonaktif dan status penugasan tampil sesuai server. Jangan menyimpan token atau data pribadi di laporan debug.

## 3. Konteks objek seluruh survei (model usulan)
| Survei | Identitas pemeriksaan | Input konteks FE | Sistem sumber |
|---|---|---|---|
| IRI | ruas/segmen LRS | STA awal/akhir, lajur, arah, semester, metode | SMD Jalan |
| PCI Manual | ruas/unit penilaian | STA/unit, lajur/arah, tipe perkerasan, metode Manual | SMD Jalan |
| PCI AI | ruas/unit penilaian | sama identitas unit, metode AI, referensi video/deteksi | SMD Jalan |
| Lendutan | ruas/titik uji | STA/titik, lajur, metode alat | SMD Jalan |
| RNI | ruas, simpul/LRP, fitur inventori | jenis fitur, lokasi, STA/geometri, perubahan trase | SMD Jalan |
| Jembatan | nomor jembatan dan elemen | jembatan pada ruas, jenis pemeriksaan, level/elemen | INVI-J |
| Lereng | kode lereng | lokasi/STA, objek lereng | InSlope |
| Drainase | objek atau segmen drainase | lokasi/STA, sisi dan jenis objek | InDrain |
| Lalu Lintas | titik pengamatan | lokasi, arah, periode, metode | SMD Jalan |
Field teknis hasil/ambang dan wajib/opsional per checklist diselesaikan P2–P4; tabel ini menetapkan konteks identitas, bukan menyalin struktur jembatan. KAK 2026 bab 11 dan ERD 01a/04a menjadi dasar; ID resmi, metode dan granularitas final mengikuti kontrak sumber.

## 4. Kontrak data dan API untuk Anin + Dira
Pertahankan ID internal paket/ruas/survei/assignment; mapping namespace eksternal + kode resmi unik dalam namespace yang disahkan, jangan mengasumsikan kode ruas unik global. Simpan provenance dan versi referensi; kode/nama lama tetap dapat ditelusuri. Relasi konseptual: Balai → scope wilayah/provinsi → ruas → objek/segmen; paket → lingkup survei → lokasi pekerjaan (ruas, jenis, semester, objek bila relevan). Tidak menetapkan DDL sebelum schema/FK/RLS diperiksa. Referensi global bukan izin akses paket.

| Kontrak | Status | Kebutuhan perubahan |
|---|---|---|
| GET /me | aktual | role/assignment canonical; cek cache revoke dan scope provider |
| GET /admin/data-master | aktual, gated | perluasan referensi resmi + provenance/pagination atau endpoint terpisah disepakati; jangan expose ke role lain |
| GET /balai, /jenis-survei | aktual | ID stabil, mapping varian, filter aktif sesuai aturan |
| GET/POST /paket, GET/PATCH /paket/{id} | aktual | koordinasi field kontrak durasi dengan P4; jangan tambah payload tanpa schema |
| GET declared-survey-scope, PUT survey-scope | aktual | pertahankan expected_version, cek amendment dan scope efektif |
| GET /paket/{id}/ruas-jalan | aktual | hasil lokasi anggota paket dan jenis/semester yang terkait; verifikasi shape aktual RPC |
| GET/POST /paket/{id}/ruas-jalan/assignment | aktual gated | pertahankan PIC; verifikasi flags dan RPC sebelum enable |
| POST /balai/{balaiId}/ruas-jalan | aktual | manual nomor/nama saja; otorisasi admin pada router perlu cek interaksi denyAdminWorkflowWrites, jangan menganggap aktif |
| Lookup objek paket | kebutuhan baru/extension, path belum disetujui | request paket, ruas, jenis/metode, semester sesuai konteks; response ID internal, kode resmi nullable, nama, induk, tipe, status, sumber/version; pagination; server memvalidasi seluruh scope |
| /admin/users, /admin/roles, /admin/users/{id}/roles | aktual | V1 PIC only; pertahankan If-Match dan scope; role lain hanya setelah approval |
| Referensi bukti/kasus | kontrak lintas P2–P5 | ID konteks stabil, origin record/version dan item, attachment ID; validasi kecocokan induk; jangan percaya label bebas |

### Contoh kontrak konseptual (bukan payload endpoint yang sudah ada)
ContextRef: paket_id, jenis_survei_id, metode_id atau kode metode yang disahkan, semester, lokasi_id/ruas_id, objek_id nullable untuk survei segmen, identitas segmen/titik jika relevan. Reference: internal_id, source_system, official_code nullable, parent_id, display_name, version/update_time nullable, status. EvidenceRef: lampiran_id, context_ref, origin_record_id, item_id, source_version. Tentukan tipe ID, nullability, mapping legacy, error dan version bersama; tidak mengarang endpoint luar. Server wajib menolak relasi induk tidak cocok, cross-scope, ID nonaktif baru, stale update; referensi historis nonaktif tetap dapat dibaca jika sah.

## 5. Matriks kewenangan target
| Aksi | Penyedia | PIC Balai | Direktorat | Admin |
|---|---|---|---|---|
| Master global | lookup terbatas | lookup terbatas | baca sesuai scope | baca; pengelolaan hanya kontrak tersedia |
| Draft paket | buat/ubah milik sah | baca/review sesuai penugasan | monitoring | monitoring |
| Deklarasi scope | sesuai draft/amendment | review sesuai aturan | baca | baca |
| Assignment ruas | baca | kelola bila ditugaskan/flag aktif | baca | baca |
| Pilih objek pemeriksaan | pada paket sah | baca/review | baca/Audit 3 | baca |
| Penugasan akun | tidak | tidak | tidak | PIC V1 melalui API aktif |
| Keputusan mutu | Audit 1 sesuai konteks | review/Audit 2 | Audit 3 | tidak |
Scope server selalu lebih menentukan daripada role UI. Tentukan provider berdasarkan penugasan dan organisasi, bukan created_by semata tanpa rekonsiliasi. Periksa RPC SECURITY DEFINER, GRANT/REVOKE, RLS SELECT/UPDATE/INSERT, storage dan multi-role. Belum terbukti semuanya benar atau rusak.

## 6. Kriteria penerimaan P1
| ID | Skenario | Expected |
|---|---|---|
| P1-T01 | Paket subset dan multi-survei, 2 ruas, 2 objek satu ruas | pilihan sesuai scope, tidak mencampur objek/varian |
| P1-T02 | rename referensi, nonaktifkan, reload | ID historis tidak berubah; pilihan baru menolak nonaktif |
| P1-T03 | API lookup gagal/503/empty | pesan tepat, retry, tidak fallback dummy |
| P1-T04 | Penyedia A meminta paket/objek B melalui API langsung | ditolak tanpa kebocoran data |
| P1-T05 | PIC A mencoba assignment paket Balai B; flag off | 403/404 sesuai kontrak, 503 saat disabled, tidak ada write |
| P1-T06 | Admin mencoba keputusan mutu langsung; Direktorat mencoba review Balai | ditolak |
| P1-T07 | Cabut penugasan PIC pada dua sesi, stale If-Match | akses dicabut sesuai kebijakan cache; stale mutation ditolak |
| P1-T08 | ID resmi null/manual, kode sama dari namespace berbeda | tidak menyamar resmi, tidak collision |
| P1-T09 | Simpan draft dan scope, reload, user sah kedua | persistensi server; ID tetap, versi konsisten |
| P1-T10 | Bukti/temuan dari objek lain dipasang pada konteks salah | server menolak, tidak memindahkan file/rekaman |
| P1-T11 | Delapan survei dengan PCI dua varian | metode yang benar, tidak muncul elemen jembatan untuk survei lain |
| P1-T12 | Paginasi lebih dari 50 paket, filter dan role | data tidak terpotong diam-diam, jumlah benar |
Semua NOT RUN; test DB terisolasi, fixture terlabel, port terpisah. Uji FE unit/typecheck/build, BE schema/contract/RLS, browser lintas akun. Bukti hasil dan manifest setelah izin implementasi.

## 7. Batas dan gate persetujuan
P1 siap sebagai spesifikasi kandidat FE/BE, bukan DDL final atau klaim audit penuh. Sisa pemeriksaan terfokus: full RPC baca_ruas_paket/daftar_opsi/tambah_lokasi/buat_ruas, chain scope amendment, schema aktif dan RLS semua tabel, admin flags/runtime, canonical survey IDs/varian, package UI mapping dan cache TTL/revocation. Kontrak lookup objek, sumber resmi dan tipe ID final perlu keputusan bersama. API eksternal tidak menghalangi kandidat internal dan fixture; live sync menunggu P7. Tidak ada perubahan aplikasi atau database. Jangan enable flag atau menginstal migration tanpa izin.

## 8. Penajaman setelah persetujuan P1 (menggantikan status bagian 7 yang lama)
Audit terfokus source: F06/F07 RPC kandidat package-road-membership-assignment-candidate.sql belum filter/validasi scope deklarasi; F08 ruas unik bukan lokasi per survei/semester; F09 amendment/version/PIC tersedia; F10 reset konfirmasi Tahap1 tersedia; F11 cache identity 15 detik; F12 admin master route vs denyAdminWorkflowWrites; F13 adapter nama survei dan fallback ID. Lihat P1-BACKEND-ANIN.md untuk locator, request-response aktual, kontrak usulan dan penerimaan. Definisi proposal tidak dibuktikan aktif; RLS seluruh tabel, cache lintas instance dan grant aktif belum diuji. Jangan menganggap kelemahan statis sebagai bukti insiden.
### Dasar konteks identitas (bukan penetapan field wajib final)
KAK 2026 bab 11.1 mengatur nilai IRI per 100m dan seksi kalibrasi; 11.2 membedakan PCI manual/AI dan prosedur perkerasan; 11.3 alat/metode dan titik uji lendutan; 11.4 dan Lampiran B-2 nomor jembatan serta evaluasi level 4/5; 11.5 lereng; 11.6 drainase; 11.8 titik/ruas pengamatan dan 3x24/7x24 menurut LHRT (tepat 5000 belum jelas); 11.9 deskripsi ruas/LRP dan perubahan trase. ERD hlm 3–5 (master, parameter, paket), 7–10 (sesi, verval, audit, kasus). Delapan survei sesuai KAK bab 11; PCI dua varian. Granularitas ID/namespace eksternal dan field wajib per form masih perlu kontrak resmi dan P2–P4. Tidak menyalin elemen jembatan ke jenis lain.
Kategori A/B/C, hasil implementasi dan uji aktual: P1A-B-C-DAN-UJI.md. A subset sudah dikerjakan, belum lulus build/browser. B dan C belum diimplementasikan. Tidak ada perubahan backend atau produksi.

## Pembaruan implementasi P1 Fullstack V2 — baseline 86d5418
Kebutuhan P1 tetap berlaku. Kontrak draft (SPMK, tanggal selesai, durasi) dan master manual (alat/personel) sudah mempunyai kandidat FE/API/schema/SQL, dengan feature flag default false. Detail kontrak aktual kandidat dan review di HANDOVER-BACKEND-ANIN.md; dokumen di atas yang menyatakan endpoint master hanya read-only atau durasi tidak diterima menggambarkan baseline lama, bukan kandidat baru. Identitas lokasi aktual ditampilkan pada ringkasan; tidak menebak kode objek. Master manual yang sudah terkait pekerjaan dikunci sementara; masih perlu selector ID R28 dan pengujian transaksi. Master resmi dan delapan survei belum sepenuhnya terintegrasi. Test terisolasi 24/24 dan statis 10/10; full build/API/SQL/browser belum lulus karena dependency tidak tersedia dan database disposable belum ada. P1 belum ditutup.


## P1 V3 — status implementasi
Penugasan Tahap 1 berdasarkan ID master telah dikodekan pada FE, API, schema dan proposal SQL `p1-assignment-master-ids-candidate.sql`. Lookup terikat organisasi dan scope paket; legacy dipertahankan dengan penolakan ambiguitas; flag opt-in default false. 53 unit/regresi dan 17 kontrak statis lulus; belum diuji SQL/API/browser. Temuan blocker kompatibilitas hash review (kolom master baru) serta sisa objek seluruh survei dan RLS dirinci pada HANDOVER-BACKEND-ANIN.md. P1 belum final. P2–P7 tetap wajib.

## V4 work-object contract and closure gate
See `P1-MATRIKS-PENUTUPAN.md` and handover root V4. Scoped PIC maintains source-backed internal references on actual locations; providers select location/object in daily records, not official code. Historical rows remain unlinked if no evidence. Exact fingerprint guards preserve old hash semantics; PostgreSQL verification and full FE–BE browser/build/RLS remain open. Internal reference vocabulary follows current R28 forms; technical granularity and per-element evidence continue in P2/P3/P5; external API data not invented. No P1 final acceptance until runtime matrix passes.


## V4-QA-FIX — konsolidasi patch Windows (2026-12-09)
Checkpoint ini menggantikan V4 untuk pengembangan P2. Bukan pemasangan atau persetujuan rilis.
- Folder proyek utama yang benar: `%USERPROFILE%\Downloads\sistem-jala-mutu-integrasi`. Folder `sistem-jala-mutu` adalah proyek lama dan bukan tujuan pemasangan.
- Folder QA aktif: `%USERPROFILE%\Downloads\JALA-P1-V4-QA-20261209-133913`. Jangan ekstrak ulang atau menimpa folder ini; patch di laptop sudah diterapkan.
- Baseline referensi terakhir yang telah diverifikasi: `integrasi-backend` SHA `86d5418d669db38cab61336506d19c6abbe1160f`, tree `82aa69516662004430b869b2149f96351f9d8e67`. Wajib verifikasi ulang sebelum pemasangan, termasuk path absolut, remote, branch, SHA lokal/remote, git status, perubahan lokal, backup dan kompatibilitas. Nantinya satu branch `frontend` dari integrasi-backend terbaru berisi FE+BE sampai handover Anin. Tidak ada persetujuan pembuatan branch, pemasangan, migration produksi, commit, push atau deployment saat ini.
- TS7030: `frontend/src/pages/serverWorkObjects.ts`, `dailyWorkContextError` menambahkan `return undefined;` pada jalur valid.
- TS2345: `backend/src/routes/stage1-r28.ts` dan `stage2-r28.ts` menolak `req.params.kode` yang bukan string apabila terdefinisi, sebelum regex lama. Tidak mengubah kontrak endpoint, schema, RPC, RLS atau SQL.
- Bukti dari terminal Windows pengguna (Node v24.19.0), folder log `QA-LOGS-20261209-135158`: typecheck FE dan BE lulus, build FE dan BE lulus, unit FE 133/133, kontrak statis BE 30/30, tidak ada gagal/skipped. Bukti asli disimpan dalam `docs/pascapemaparan/P1-closure-evidence/WINDOWS-QA-20261209-135158.txt`. Patch source di arsip ini direproduksi sesuai perintah yang berhasil di laptop; tidak ada pengujian build baru di container dan belum ada verifikasi hash file langsung dari laptop.
- API runtime, SQL/PostgreSQL, RLS, browser empat role dan fingerprint legacy masih terbuka. Tiga kerentanan dependensi FE dilaporkan saat instalasi sebelumnya; jangan menjalankan audit fix --force tanpa review. P2–P7 dan R01–R20 tetap wajib. Integrasi eksternal menunggu Pak Hary.
