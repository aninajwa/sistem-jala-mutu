-- DIPASANG di Jala-Mutu 2026-12-02 (salinan di backend/db-reference/*-applied.sql). Review dulu, uji di Sandbox, baru pasang di Jala-Mutu.
--
-- Isolasi antar-penyedia. Hari ini beberapa cek akses hanya bertanya "apakah pemanggil
-- penyedia_jasa?", bukan "apakah paket ini miliknya?". Akibatnya penyedia A bisa:
--
--   1. MEMBACA semua paket penyedia lain (policy SELECT paket_kontrak): nama, nomor dan nilai
--      kontrak, PPK, tanggal. Policy checklist_pengisian, checklist_jawaban, dokumen,
--      dokumen_versi, tim_survei, kalibrasi_alat dan storage.objects (PDF persiapan) membaca
--      lewat paket_kontrak, jadi ikut terbuka.
--   2. MENGUBAH paket DRAFT penyedia lain: app_private.assert_persiapan_editable hanya
--      mengecek peran. Fungsi ini adalah satu-satunya cek pemilik untuk ubah_paket_draft,
--      simpan_checklist_persiapan, tautkan_bukti_persiapan, daftar_dokumen_persiapan,
--      tambah_versi_dokumen_persiapan, ajukan_persiapan dan assert_paket_scope_survei_writer.
--   3. MEMBACA PDF bukti kualifikasi personel penyedia lain (boleh_baca_bukti_kualifikasi).
--   4. MENGUNGGAH bukti kualifikasi untuk personel penyedia lain (boleh_upload_bukti_kualifikasi).
--
-- Aturan pemilik dipakai sama di semua tempat, sesuai RPC yang sudah benar
-- (baca_tahap_paket_saya, ambil_senarai_uji_coba): penyedia_jasa hanya untuk paket yang ia
-- buat (paket_kontrak.created_by), dan bila penugasannya dibatasi ke satu paket
-- (scope_paket_id), hanya paket itu. Admin, direktorat dan pic_balai tidak berubah.
--
-- Data hari ini: 8 paket, semua dibuat oleh satu-satunya akun penyedia (pengguna 3), jadi
-- tidak ada pengguna yang kehilangan akses ke datanya sendiri.

begin;

-- 1. Baca paket --------------------------------------------------------------------------
-- Subquery di dalam policy ikut terkena RLS tabel yang dibacanya, jadi policy lain yang
-- JOIN/EXISTS ke paket_kontrak otomatis ikut tertutup.
drop policy if exists paket_kontrak_select_sesuai_penugasan on public.paket_kontrak;
create policy paket_kontrak_select_sesuai_penugasan on public.paket_kontrak
for select to authenticated
using (exists (
  select 1
  from public.pengguna p
  join public.pengguna_peran pp on pp.pengguna_id = p.pengguna_id
  join public.peran r on r.peran_id = pp.peran_id
  where p.auth_user_id = (select auth.uid())
    and coalesce(p.terkunci, false) = false
    and (
      r.nama in ('admin', 'direktorat')
      or (r.nama = 'pic_balai' and pp.scope_balai_id = paket_kontrak.balai_id
          and (pp.scope_paket_id is null or pp.scope_paket_id = paket_kontrak.paket_id))
      or (r.nama = 'penyedia_jasa' and paket_kontrak.created_by = p.pengguna_id
          and (pp.scope_paket_id is null or pp.scope_paket_id = paket_kontrak.paket_id))
    )
));

-- 2. Tulis persiapan -----------------------------------------------------------------------
-- Sama seperti sebelumnya, ditambah cek pemilik. Paket orang lain dijawab P0002 (404),
-- sama dengan jawaban baca, supaya keberadaannya tidak terbuka.
create or replace function app_private.assert_persiapan_editable(p_paket_id integer)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_actor integer; package_status text;
begin
  if auth.uid() is null then raise exception 'Login diperlukan' using errcode = '42501'; end if;
  select u.pengguna_id into v_actor from public.pengguna u
  where u.auth_user_id = auth.uid() and not coalesce(u.terkunci, false)
    and exists (select 1 from public.pengguna_peran pp join public.peran r using (peran_id)
                where pp.pengguna_id = u.pengguna_id and r.nama = 'penyedia_jasa');
  if v_actor is null then raise exception 'Hanya Penyedia Jasa aktif boleh mengubah persiapan' using errcode = '42501'; end if;
  select p.status into package_status from public.paket_kontrak p
  where p.paket_id = p_paket_id and p.created_by = v_actor
    and exists (select 1 from public.pengguna_peran pp join public.peran r using (peran_id)
                where pp.pengguna_id = v_actor and r.nama = 'penyedia_jasa'
                  and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))
  for update of p;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  if package_status is distinct from 'DRAFT' then raise exception 'Paket bukan berstatus DRAFT' using errcode = '55000'; end if;
  if exists (select 1 from public.checklist_pengisian q join public.checklist_template t using (template_id)
             where q.paket_id = p_paket_id and t.no_dokumen = 'JM-PERSIAPAN-TAHAP0' and t.revisi = 'DRAFT-01'
               and q.status not in ('DRAFT', 'PERLU_REVISI')) then
    raise exception 'Persiapan dikunci ketika menunggu semakan atau sudah disetujui' using errcode = '55000';
  end if;
end $function$;

-- 3. Baca bukti kualifikasi ----------------------------------------------------------------
-- Penyedia: hanya dokumen yang ia unggah, atau personel di tim paket miliknya.
create or replace function app_private.boleh_baca_bukti_kualifikasi(p_dokumen_id integer)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select exists (
    select 1 from public.dokumen d
    join public.kualifikasi_personel q on q.dokumen_id = d.dokumen_id and q.kualifikasi_id = d.sumber_id
    where d.dokumen_id = p_dokumen_id and d.sumber_tipe = 'KUALIFIKASI' and d.status = 'TERSEDIA'
      and exists (
        select 1 from public.pengguna u
        join public.pengguna_peran pp using (pengguna_id)
        join public.peran r using (peran_id)
        where u.auth_user_id = auth.uid() and not coalesce(u.terkunci, false)
          and (
            r.nama in ('direktorat', 'admin')
            or (r.nama = 'pic_balai' and exists (
              select 1 from public.anggota_tim a join public.tim_survei t using (tim_id) join public.paket_kontrak p using (paket_id)
              where a.personel_id = q.personel_id and p.balai_id = pp.scope_balai_id
                and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id)))
            or (r.nama = 'penyedia_jasa' and (
              d.diunggah_oleh = u.pengguna_id
              or exists (
                select 1 from public.anggota_tim a join public.tim_survei t using (tim_id) join public.paket_kontrak p using (paket_id)
                where a.personel_id = q.personel_id and p.created_by = u.pengguna_id
                  and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))))
          )));
$function$;

-- 4. Unggah bukti kualifikasi --------------------------------------------------------------
-- Sama seperti sebelumnya, ditambah: paket yang menghubungkan personel itu harus milik pemanggil.
create or replace function app_private.boleh_upload_bukti_kualifikasi(p_personel text, p_kualifikasi text)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select exists (
    select 1
    from public.pengguna u
    -- Explicit ON joins: pengguna also has a personel_id column, so USING (personel_id) is ambiguous.
    join public.kualifikasi_personel k on k.personel_id::text = p_personel and k.kualifikasi_id::text = p_kualifikasi
    join public.personel pe on pe.personel_id = k.personel_id
    join public.anggota_tim a on a.personel_id = k.personel_id
    join public.tim_survei ti on ti.tim_id = a.tim_id
    join public.paket_kontrak p on p.paket_id = ti.paket_id
    where u.auth_user_id = auth.uid() and not coalesce(u.terkunci, false)
      and pe.penyedia_id = p.penyedia_id and p.status = 'DRAFT' and p.created_by = u.pengguna_id
      and exists (select 1 from public.pengguna_peran pp join public.peran r using (peran_id)
                  where pp.pengguna_id = u.pengguna_id and r.nama = 'penyedia_jasa'
                    and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))
      and exists (select 1 from public.checklist_pengisian ch join public.checklist_template ct using (template_id)
                  where ch.paket_id = p.paket_id and ct.no_dokumen = 'JM-PERSIAPAN-TAHAP0'
                    and ct.revisi = 'DRAFT-01' and ch.status = 'DISETUJUI'));
$function$;

commit;

-- ---------------------------------------------------------------------------------------
-- Otomatis: `cd frontend && npm run test:penyedia-isolation` dengan dua akun Penyedia di env
-- (lihat kepala frontend/scripts/verifyPenyediaIsolation.ts). Jalankan sebelum pemasangan:
-- baris CELAH menunjukkan celah yang masih terbuka. Sesudah kedua migrasi, semua baris harus
-- TERTUTUP. Uji di bawah ini tetap berguna untuk hal yang tidak dicakup skrip.
--
-- Verifikasi di Sandbox. Butuh DUA akun penyedia_jasa (A dan B). Paket B: DRAFT, berisi
-- checklist persiapan, satu PDF persiapan, satu tim dengan personel ber-bukti kualifikasi.
-- Dengan token A:
--   Baca (semua harus 404 atau ditolak):
--     GET /api/paket                              -> hanya paket A
--     GET /api/paket/<B>, /dokumen, /checklist-persiapan, /pengajuan-persiapan -> 404
--     GET /storage/v1/object/authenticated/dokumen-persiapan/<path PDF B>      -> 400/404
--     unduh bukti kualifikasi personel B          -> ditolak
--   Tulis (semua harus 404, tidak ada baris audit_trail baru untuk paket B):
--     PATCH /api/paket/<B>, PATCH /checklist-persiapan, PATCH /checklist-persiapan/bukti,
--     POST /dokumen, POST /dokumen/<id>/versi, POST /pengajuan-persiapan, PUT /survey-scope
--     POST bukti kualifikasi untuk personel B     -> ditolak
--   Milik sendiri: semua endpoint di atas untuk paket A tetap jalan seperti sebelumnya.
--   PIC Balai, Direktorat, Admin: jumlah paket dan dokumen sebelum = sesudah.
--   POST /api/paket oleh A -> 201 dan langsung terlihat; nomor kontrak milik B -> 409.
-- Lalu `npm run test:server-journey` di frontend.
--
-- Rollback: 20261201010000_penyedia_baca_paket_sendiri.rollback.sql (definisi yang terpasang
-- pada 2026-12-01, disalin langsung dari database).
