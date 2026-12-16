# Diagnosis Data Master dan peta pengawasan

Baseline kumulatif P7 Penutupan di atas P6 `ec4e8f90c82c63d8c9254c08c00dab267201b996`. Kandidat ini hanya menambah perubahan frontend, dokumentasi, dan pengujian. Tidak ada perubahan database, migration, konfigurasi, dependency, atau template BA. Tidak ada commit atau push.

## Empat tab katalog dan arti error

| Hasil | Bukti kontrak |
|---|---|
| Balai & Wilayah, Referensi Survei, Alat & Personel | Memakai `GET /api/admin/data-master` → `admin_baca_data_master`. Pembacaan ini berbeda dari katalog infrastruktur. |
| Jalan & Ruas, Jembatan, Lereng, Titik Referensi | Berbagi `GET /api/admin/data-master/infrastructure`. Route mengautentikasi Admin dan mengirim `{p_kind,p_page,p_query}` ke `/rest/v1/rpc/p1_admin_infrastructure_catalog`. Nama, parameter dan bentuk kembalian cocok dengan OpenAPI dan SQL usulan. |
| Provinsi, Drainase | Kedua jenis tidak termasuk enum route maupun SQL katalog. Respons 400 jika dikirim ke route yang ada dengan Admin. Frontend tidak mengirim permintaan untuk kedua tab itu. Nama provinsi di profil Balai bukan katalog kode provinsi. |

`backend/src/services/supabase.ts` mengubah `PGRST202` dari RPC tersebut menjadi HTTP 503 dengan nama fungsi dan pesan cache. Simulasi upstream secara sengaja mengembalikan PGRST202 dan menghasilkan pesan tersebut untuk keempat tab melalui backend asli. `42501` menghasilkan 403, dan PIC ditolak sebelum meneruskan katalog. Katalog kosong hanya ditampilkan jika respons sukses memuat `rows: []`. Hasil invalid, izin, 503 dan tab tanpa kontrak dibedakan. Rincian teknis dipertahankan.

Definisi RPC hanya ditemukan dalam `backend/proposals/p1-catalog-organization-candidate.sql`; pencarian `backend/migrations` dan `backend/db-reference` tidak menemukan pemasangannya. SQL usulan mendefinisikan pembungkus `public` dan implementasi `app_private`, bertanda tangan `(text,integer,text)` dengan argumen bernama `p_kind,p_page,p_query`. Keduanya memberi EXECUTE kepada `authenticated`. Isi fungsi internal mengecek Admin aktif dan token yang punya `auth.uid()`. Usulan yang sama juga memuat perubahan prosedur pembuatan paket di bagian lain, sehingga file utuh bukan patch katalog tersendiri.

Jika isi respons deployment persis sama seperti fixture 503, titik kegagalannya adalah resolusi tanda tangan RPC di PostgREST. Penyebab di proyek aktif masih perlu dibedakan antara fungsi belum ada, tanda tangan atau nama argumen berbeda, schema tidak diekspos, dan cache metadata tertinggal. HTTP 403 menunjukkan pemeriksaan izin yang berbeda. Hubungan antara proposal repo dan database aktif tidak disimpulkan tanpa metadata dari deployment itu.

## Pemeriksaan baca-saja untuk Anin

Jalankan di SQL Editor proyek yang sama dengan backend yang menghasilkan error. Tidak membutuhkan token pengguna di laporan. Pemeriksaan berikut membaca katalog PostgreSQL dan konfigurasi yang tampak dari sesi SQL.

```sql
select n.nspname as schema,
       p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as signature,
       p.proargnames,
       pg_get_function_result(p.oid) as result,
       p.prosecdef as security_definer,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_schema_privilege('authenticated', n.oid, 'USAGE') as authenticated_schema_usage
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.proname = 'p1_admin_infrastructure_catalog'
order by n.nspname, signature;

select current_setting('pgrst.db_schemas', true) as exposed_schemas_session;
```

- Nol baris berarti nama fungsi belum tercatat pada proyek SQL yang diperiksa. Jika pembungkus `public` absen atau nama argumen berbeda, kontrak aktif belum cocok. `p_kind`, `p_page`, dan `p_query` harus sama dengan payload route. Periksa juga schema yang dipublikasikan melalui pengaturan Data API proyek. Hasil `current_setting` kosong di SQL Editor tidak membuktikan schema tidak diekspos.
- Jika kedua tanda tangan dan grants cocok tetapi request aktif masih PGRST202, cocokkan referensi proyek backend dengan proyek SQL dan schema yang dipublikasikan. Tinjau cache PostgREST bersama pemilik deployment. Jika 403, periksa penugasan Admin aktif, EXECUTE, USAGE dan pesan database. Jika muncul 502, periksa log upstream untuk schema tabel/kolom, misalnya empat tabel pada SQL usulan. Jangan mengubah grants atau menjalankan SQL usulan utuh tanpa review.
- Uji penerimaan setelah deployment yang disetujui: Admin aktif memperoleh 200 untuk keempat jenis, pencarian dan halaman sesuai, Admin terkunci serta PIC/Direktorat tidak dapat memakai route Admin, dan filter paket pada peta tetap terisolasi. Status HTTP dan hasil ringkas cukup untuk bukti, tanpa header atau token.

## Arahan mentor dan aktivasi

`revisi presentasi.txt` baris 150–158 membahas titik pada dashboard Direktorat dan Balai, referensi data master serta API jalan/jembatan dan alternatif input manual alat/personel. Frasa “api jalan nyalaa .. api jembatan nyalaaa” mendukung tujuan konektor yang berfungsi; transkrip itu tidak menentukan sakelar Admin, lifecycle konektor, audit atau siapa yang boleh mengubahnya. Diskusi klarifikasi pada addendum Ultra menyebut CSV dan upload sebagai sementara serta API Channel sebagai rencana.

Frontend tetap memisahkan katalog referensi baca-saja, asal data sebagai filter, dan status operasional entri manual dari status konektor. Pengaktifan entri alat/personel menggunakan kontrak `/api/admin/data-master/manual` jika gate dan hak tersedia. Tidak ditemukan endpoint atau RPC yang menyimpan konfigurasi on/off, health atau izin konektor eksternal. Sakelar Admin baru memerlukan kontrak tersendiri.

## Peta

Dashboard Direktorat sebelumnya memakai peta berbasis adapter titik Balai yang tidak terhubung ke data live aplikasi. Kandidat ini memakai `PortfolioSurveyMap` bagi akun server Direktorat/PIC. Peta Direktorat mulai dari seluruh paket yang diberikan principal dan dapat dipersempit per Balai. PIC hanya meminta ID paket penugasannya. Pembacaan menggunakan tiga GET existing per paket dengan maksimal dua paket diproses bersamaan. Paket lain tetap bisa dimuat saat sebagian layanan menolak atau gagal.

Titik berasal dari koordinat rekaman harian yang cocok dengan ID paket, lokasi, ruas, jenis survei, dan objek dari penetapan server. Detail menampilkan sumber objek dan tautan paket. Ini adalah titik pengukuran dalam cakupan, sementara geometri resmi ruas/poligon dan data yang belum terhubung tetap memerlukan kontrak atau referensi yang disetujui. Fixture koordinat dalam tes tidak dikirim ke data pengguna.
