-- Rollback untuk 20261201010000_penyedia_baca_paket_sendiri.sql.
-- Definisi di bawah disalin dari database Jala-Mutu (pg_get_functiondef / pg_policies) pada
-- 2026-12-01, sebelum migrasi dipasang. Jalankan hanya bila migrasi harus dibatalkan.

begin;

drop policy if exists paket_kontrak_select_sesuai_penugasan on public.paket_kontrak;
create policy paket_kontrak_select_sesuai_penugasan on public.paket_kontrak
for select to authenticated
using (exists (select 1 from public.pengguna p
  join public.pengguna_peran pp on pp.pengguna_id = p.pengguna_id
  join public.peran r on r.peran_id = pp.peran_id
  where p.auth_user_id = (select auth.uid()) and coalesce(p.terkunci, false) = false
    and (r.nama in ('admin', 'direktorat', 'penyedia_jasa')
      or (r.nama = 'pic_balai' and pp.scope_balai_id = paket_kontrak.balai_id
          and (pp.scope_paket_id is null or pp.scope_paket_id = paket_kontrak.paket_id)))));

CREATE OR REPLACE FUNCTION app_private.assert_persiapan_editable(p_paket_id integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare package_status text;
begin
 if auth.uid() is null or not exists(select 1 from public.pengguna u join public.pengguna_peran pp using(pengguna_id) join public.peran r using(peran_id) where u.auth_user_id=auth.uid() and not coalesce(u.terkunci,false) and r.nama='penyedia_jasa') then raise exception 'Hanya Penyedia Jasa aktif boleh mengubah persiapan' using errcode='42501';end if;
 select status into package_status from public.paket_kontrak where paket_id=p_paket_id for update;
 if not found then raise exception 'Paket tidak ditemukan' using errcode='P0002';end if;
 if package_status is distinct from 'DRAFT' then raise exception 'Paket bukan berstatus DRAFT' using errcode='55000';end if;
 if exists(select 1 from public.checklist_pengisian q join public.checklist_template t using(template_id) where q.paket_id=p_paket_id and t.no_dokumen='JM-PERSIAPAN-TAHAP0' and t.revisi='DRAFT-01' and q.status not in ('DRAFT','PERLU_REVISI')) then raise exception 'Persiapan dikunci ketika menunggu semakan atau sudah disetujui' using errcode='55000';end if;
end $function$;

CREATE OR REPLACE FUNCTION app_private.boleh_baca_bukti_kualifikasi(p_dokumen_id integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.dokumen d join public.kualifikasi_personel q on q.dokumen_id=d.dokumen_id and q.kualifikasi_id=d.sumber_id
 where d.dokumen_id=p_dokumen_id and d.sumber_tipe='KUALIFIKASI' and d.status='TERSEDIA'
 and exists(select 1 from public.pengguna u join public.pengguna_peran pp using(pengguna_id) join public.peran r using(peran_id)
 where u.auth_user_id=auth.uid() and not coalesce(u.terkunci,false) and (r.nama in ('penyedia_jasa','direktorat','admin') or (r.nama='pic_balai' and exists(select 1 from public.anggota_tim a join public.tim_survei t using(tim_id) join public.paket_kontrak p using(paket_id) where a.personel_id=q.personel_id and p.balai_id=pp.scope_balai_id and (pp.scope_paket_id is null or pp.scope_paket_id=p.paket_id))))));
$function$;

CREATE OR REPLACE FUNCTION app_private.boleh_upload_bukti_kualifikasi(p_personel text, p_kualifikasi text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.pengguna u join public.pengguna_peran pp using(pengguna_id) join public.peran r using(peran_id) where u.auth_user_id=auth.uid() and not coalesce(u.terkunci,false) and r.nama='penyedia_jasa')
 and exists(select 1 from public.kualifikasi_personel k join public.personel pe using(personel_id) join public.anggota_tim a using(personel_id) join public.tim_survei ti using(tim_id) join public.paket_kontrak p using(paket_id)
 where k.personel_id::text=p_personel and k.kualifikasi_id::text=p_kualifikasi and pe.penyedia_id=p.penyedia_id and p.status='DRAFT'
 and exists(select 1 from public.checklist_pengisian ch join public.checklist_template ct using(template_id) where ch.paket_id=p.paket_id and ct.no_dokumen='JM-PERSIAPAN-TAHAP0' and ct.revisi='DRAFT-01' and ch.status='DISETUJUI'));
$function$;

commit;
