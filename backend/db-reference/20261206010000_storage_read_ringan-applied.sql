-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx as migration storage_read_ringan.
-- Storage read for dokumen-persiapan and dokumen-kalibrasi: same access, cheaper plan.
-- The old inline policies ran nested RLS (dokumen, dokumen_versi, paket_kontrak, pengguna, peran) on every storage call.

create or replace function app_private.boleh_baca_dokumen_storage(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.dokumen_versi v
    join public.dokumen d on d.dokumen_id = v.dokumen_id
    join public.paket_kontrak p on p.paket_id = d.paket_id
    join public.pengguna u on u.auth_user_id = (select auth.uid()) and not coalesce(u.terkunci, false)
    join public.pengguna_peran pp on pp.pengguna_id = u.pengguna_id
    join public.peran r on r.peran_id = pp.peran_id
    where v.bucket_id = p_bucket and v.object_path = p_name and d.status = 'TERSEDIA'
      -- same as paket_kontrak + dokumen RLS: Penyedia only its own packages, PIC only its Balai/paket scope
      and (r.nama in ('direktorat', 'admin')
        or (r.nama = 'pic_balai' and pp.scope_balai_id = p.balai_id and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))
        or (r.nama = 'penyedia_jasa' and p.created_by = u.pengguna_id and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id)))
      and (p_bucket <> 'dokumen-kalibrasi' or (d.sumber_tipe = 'KALIBRASI' and exists (
        select 1 from public.kalibrasi_alat k
        where k.dokumen_id = d.dokumen_id and k.kalibrasi_id = d.sumber_id and k.paket_id = d.paket_id)))
  );
$$;

create or replace function app_private.penyedia_aktif()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pengguna u
    join public.pengguna_peran pp on pp.pengguna_id = u.pengguna_id
    join public.peran r on r.peran_id = pp.peran_id
    where u.auth_user_id = (select auth.uid()) and not coalesce(u.terkunci, false) and r.nama = 'penyedia_jasa');
$$;

revoke all on function app_private.boleh_baca_dokumen_storage(text, text) from public, anon;
revoke all on function app_private.penyedia_aktif() from public, anon;
grant execute on function app_private.boleh_baca_dokumen_storage(text, text) to authenticated;
grant execute on function app_private.penyedia_aktif() to authenticated;

drop policy dokumen_storage_read_sesuai_paket on storage.objects;
create policy dokumen_storage_read_sesuai_paket on storage.objects for select to authenticated
using (bucket_id = 'dokumen-persiapan' and (
  app_private.boleh_baca_dokumen_storage(bucket_id, name)
  or (owner_id = (select auth.uid())::text and app_private.penyedia_aktif())));

drop policy kalibrasi_storage_read on storage.objects;
create policy kalibrasi_storage_read on storage.objects for select to authenticated
using (bucket_id = 'dokumen-kalibrasi' and (
  app_private.boleh_baca_dokumen_storage(bucket_id, name)
  or (owner_id = (select auth.uid())::text and app_private.penyedia_aktif())));
