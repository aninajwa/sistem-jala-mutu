-- Rollback untuk 20261201020000_penyedia_organisasi_sendiri.sql.
-- Definisi di bawah disalin dari database Jala-Mutu (pg_policies / pg_get_functiondef) pada
-- 2026-12-01, sebelum migrasi dipasang.

begin;

drop policy if exists personel_read_scope on public.personel;
create policy personel_read_scope on public.personel
for select to authenticated
using ((exists (select 1 from public.pengguna u join public.pengguna_peran pp using (pengguna_id) join public.peran r using (peran_id)
         where u.auth_user_id = (select auth.uid()) and not coalesce(u.terkunci, false)
           and r.nama in ('penyedia_jasa', 'direktorat', 'admin')))
    or (exists (select 1 from public.anggota_tim a where a.personel_id = personel.personel_id)));

drop policy if exists alat_read_scope on public.alat_survei;
create policy alat_read_scope on public.alat_survei
for select to authenticated
using ((exists (select 1 from public.pengguna u join public.pengguna_peran pp using (pengguna_id) join public.peran r using (peran_id)
         where u.auth_user_id = (select auth.uid()) and not coalesce(u.terkunci, false)
           and r.nama in ('penyedia_jasa', 'direktorat', 'admin')))
    or (exists (select 1 from public.penugasan_alat a where a.alat_id = alat_survei.alat_id)));

drop policy if exists penyedia_read_scope on public.penyedia_jasa;
create policy penyedia_read_scope on public.penyedia_jasa
for select to authenticated
using ((exists (select 1 from public.pengguna u join public.pengguna_peran pp using (pengguna_id) join public.peran r using (peran_id)
         where u.auth_user_id = (select auth.uid()) and not coalesce(u.terkunci, false)
           and r.nama in ('penyedia_jasa', 'direktorat', 'admin')))
    or (exists (select 1 from public.paket_kontrak p where p.penyedia_id = penyedia_jasa.penyedia_id)));

CREATE OR REPLACE FUNCTION app_private.daftar_tim_survei(p_paket_id integer, p_penyedia_id integer, p_jenis_survei_id integer, p_nama_tim text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor integer; org_id integer; t public.tim_survei;
begin
 actor:=app_private.assert_tahap_kalibrasi(p_paket_id);
 if p_nama_tim is null or length(btrim(p_nama_tim)) not between 1 and 255 or p_penyedia_id is null or p_penyedia_id<1 or p_jenis_survei_id is null or p_jenis_survei_id<1 then raise exception 'Maklumat tim tidak valid' using errcode='22023';end if;
 if not exists(select 1 from public.penyedia_jasa where penyedia_id=p_penyedia_id) then raise exception 'Organisasi penyedia tidak ditemukan' using errcode='22023';end if;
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

drop function if exists app_private.penyedia_milik_pengguna(integer, integer);
drop index if exists public.audit_trail_create_provider_idx;

commit;
