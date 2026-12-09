-- DIPASANG di Jala-Mutu 2026-12-02 (salinan di backend/db-reference/*-applied.sql). Pasang SETELAH 20261201010000_penyedia_baca_paket_sendiri.sql;
-- policy personel dan alat di bawah bergantung pada paket_kontrak yang sudah terisolasi.
--
-- Lanjutan isolasi antar-penyedia, untuk data milik ORGANISASI penyedia (bukan milik paket):
--
--   1. personel (nama, NIK internal, pendidikan) dan alat_survei: policy SELECT mengizinkan
--      setiap akun penyedia_jasa membaca SEMUA baris. kualifikasi_personel ikut terbuka
--      karena policy-nya membaca lewat personel.
--   2. penyedia_jasa (nama, NPWP, alamat, kontak): sama, semua organisasi terbaca.
--   3. Pembajakan organisasi: app_private.daftar_tim_survei menautkan paket ke p_penyedia_id
--      APA PUN (ID berurutan, mudah ditebak). Setelah itu daftar_personel_tim dan
--      daftar_alat_tim mengizinkan memasukkan personel/alat organisasi itu ke tim, sehingga
--      datanya terbaca lewat tim sendiri.
--
-- Database tidak menyimpan pemilik organisasi. Fungsi app_private.penyedia_milik_pengguna
-- memakai dua jejak yang sudah ada: siapa yang membuat organisasi (audit_trail
-- CREATE_PROVIDER, ditulis oleh daftar_penyedia_tunggal) dan paket siapa yang sudah memakainya.
-- Setelah migrasi ini, organisasi hanya bisa ditautkan oleh pemiliknya, jadi kedua jejak itu
-- tetap konsisten.
--
-- Alur aplikasi tidak berubah: backend membaca personel dan alat hanya lewat tim paket
-- (anggota_tim -> personel, penugasan_alat -> alat_survei), dan keduanya selalu dibuat
-- sekaligus ditautkan ke tim. GET /api/penyedia kini hanya mengembalikan organisasi milik
-- penyedia itu (ditambah organisasi paket yang boleh ia baca), bukan semua organisasi.
--
-- Data hari ini: 1 organisasi (7), dibuat oleh pengguna 3 dan hanya dipakai paket pengguna 3.

begin;

-- Jejak pembuat organisasi; audit_trail belum punya indeks selain primary key.
create index if not exists audit_trail_create_provider_idx
  on public.audit_trail (record_id, pengguna_id)
  where tabel = 'penyedia_jasa' and aksi = 'CREATE_PROVIDER';

create or replace function app_private.penyedia_milik_pengguna(p_penyedia_id integer, p_pengguna_id integer)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select exists (select 1 from public.audit_trail a
                 where a.tabel = 'penyedia_jasa' and a.aksi = 'CREATE_PROVIDER'
                   and a.record_id = p_penyedia_id::text and a.pengguna_id = p_pengguna_id)
      or exists (select 1 from public.paket_kontrak p
                 where p.penyedia_id = p_penyedia_id and p.created_by = p_pengguna_id);
$function$;
revoke all on function app_private.penyedia_milik_pengguna(integer, integer) from public, anon;
-- Policy dievaluasi dengan hak pemanggil, jadi authenticated perlu EXECUTE.
grant execute on function app_private.penyedia_milik_pengguna(integer, integer) to authenticated;

-- 1. Personel dan alat: direktorat/admin tetap semua; selain itu hanya lewat tim paket yang
--    boleh dibaca (anggota_tim/penugasan_alat -> tim_survei -> paket_kontrak, semua ber-RLS).
drop policy if exists personel_read_scope on public.personel;
create policy personel_read_scope on public.personel
for select to authenticated
using (
  exists (select 1 from public.pengguna u
          join public.pengguna_peran pp using (pengguna_id) join public.peran r using (peran_id)
          where u.auth_user_id = (select auth.uid()) and not coalesce(u.terkunci, false)
            and r.nama in ('direktorat', 'admin'))
  or exists (select 1 from public.anggota_tim a where a.personel_id = personel.personel_id)
);

drop policy if exists alat_read_scope on public.alat_survei;
create policy alat_read_scope on public.alat_survei
for select to authenticated
using (
  exists (select 1 from public.pengguna u
          join public.pengguna_peran pp using (pengguna_id) join public.peran r using (peran_id)
          where u.auth_user_id = (select auth.uid()) and not coalesce(u.terkunci, false)
            and r.nama in ('direktorat', 'admin'))
  or exists (select 1 from public.penugasan_alat a where a.alat_id = alat_survei.alat_id)
);

-- 2. Organisasi: direktorat/admin semua; penyedia organisasi miliknya; selain itu organisasi
--    dari paket yang boleh dibaca (PIC Balai melihat nama penyedia paketnya).
drop policy if exists penyedia_read_scope on public.penyedia_jasa;
create policy penyedia_read_scope on public.penyedia_jasa
for select to authenticated
using (
  exists (select 1 from public.pengguna u
          join public.pengguna_peran pp using (pengguna_id) join public.peran r using (peran_id)
          where u.auth_user_id = (select auth.uid()) and not coalesce(u.terkunci, false)
            and (r.nama in ('direktorat', 'admin')
                 or (r.nama = 'penyedia_jasa'
                     and app_private.penyedia_milik_pengguna(penyedia_jasa.penyedia_id, u.pengguna_id))))
  or exists (select 1 from public.paket_kontrak p where p.penyedia_id = penyedia_jasa.penyedia_id)
);

-- 3. Menautkan organisasi ke paket: hanya organisasi milik pemanggil. Selain satu cek baru
--    (ditandai), isi fungsi sama persis dengan yang terpasang.
create or replace function app_private.daftar_tim_survei(p_paket_id integer, p_penyedia_id integer, p_jenis_survei_id integer, p_nama_tim text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare actor integer; org_id integer; t public.tim_survei;
begin
 actor:=app_private.assert_tahap_kalibrasi(p_paket_id);
 if p_nama_tim is null or length(btrim(p_nama_tim)) not between 1 and 255 or p_penyedia_id is null or p_penyedia_id<1 or p_jenis_survei_id is null or p_jenis_survei_id<1 then raise exception 'Maklumat tim tidak valid' using errcode='22023';end if;
 if not exists(select 1 from public.penyedia_jasa where penyedia_id=p_penyedia_id) then raise exception 'Organisasi penyedia tidak ditemukan' using errcode='22023';end if;
 -- Baru: organisasi harus milik pemanggil. Pesan sama dengan "tidak ditemukan" agar ID
 -- organisasi lain tidak bisa ditebak.
 if not app_private.penyedia_milik_pengguna(p_penyedia_id, actor) then raise exception 'Organisasi penyedia tidak ditemukan' using errcode='22023';end if;
 if not exists(select 1 from public.jenis_survei where jenis_survei_id=p_jenis_survei_id and aktif is true) then raise exception 'Jenis survei tidak aktif atau tidak ditemukan' using errcode='22023';end if;
 select penyedia_id into org_id from public.paket_kontrak where paket_id=p_paket_id;
 if org_id is not null and org_id<>p_penyedia_id then raise exception 'Penyedia paket tidak sepadan' using errcode='22023';end if;
 if exists(select 1 from public.tim_survei where paket_id=p_paket_id and jenis_survei_id=p_jenis_survei_id and lower(btrim(nama_tim))=lower(btrim(p_nama_tim))) then raise exception 'Nama tim untuk jenis survei ini sudah digunakan dalam paket' using errcode='23505';end if;
 if org_id is null then
  update public.paket_kontrak set penyedia_id=p_penyedia_id where paket_id=p_paket_id;
  insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_lama,nilai_baru,waktu) values(actor,'paket_kontrak',p_paket_id::text,'LINK_PROVIDER',jsonb_build_object('penyedia_id',null),jsonb_build_object('penyedia_id',p_penyedia_id),localtimestamp);
 end if;
 insert into public.tim_survei(paket_id,jenis_survei_id,nama_tim) values(p_paket_id,p_jenis_survei_id,btrim(p_nama_tim)) returning * into t;
 insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values(actor,'tim_survei',t.tim_id::text,'CREATE_SURVEY_TEAM',to_jsonb(t),localtimestamp);
 return to_jsonb(t);
end $function$;

commit;

-- ---------------------------------------------------------------------------------------
-- Otomatis: `cd frontend && npm run test:penyedia-isolation` dengan dua akun Penyedia di env
-- (lihat kepala frontend/scripts/verifyPenyediaIsolation.ts). Jalankan sebelum pemasangan:
-- baris CELAH menunjukkan celah yang masih terbuka. Sesudah kedua migrasi, semua baris harus
-- TERTUTUP. Uji di bawah ini tetap berguna untuk hal yang tidak dicakup skrip.
--
-- Verifikasi di Sandbox (setelah 20261201010000), dengan penyedia A dan B; B punya
-- organisasi, tim, personel ber-bukti kualifikasi dan alat. Dengan token A:
--   GET /api/penyedia                                  -> hanya organisasi A
--   REST langsung /rest/v1/personel, /alat_survei, /kualifikasi_personel, /penyedia_jasa
--     (token A + publishable key)                       -> tanpa baris milik B
--   POST /api/paket/<paket A>/tim dengan penyedia_id B  -> 400 "Organisasi penyedia tidak ditemukan"
--   POST .../personel dengan personel_id milik B        -> 400 (org paket A bukan org B)
-- Milik sendiri: buat organisasi baru (POST /api/penyedia) -> langsung muncul di GET /api/penyedia;
--   buat tim dengan organisasi itu, tambah personel dan alat -> jalan seperti sebelumnya.
-- PIC Balai: nama penyedia paketnya tetap tampil. Direktorat/Admin: jumlah baris sebelum = sesudah.
--
-- Rollback: 20261201020000_penyedia_organisasi_sendiri.rollback.sql
