-- R28 Admin "Data Master" (read-only). Applied version: db-reference/20261204240000-admin-data-master-applied.sql.
-- One Admin-only read of the reference tables the R28 Data Master page shows:
-- Balai, jenis survei, alat survei and personel. Parameter mutu stays in the KAK rules in the frontend code.
-- Never returns personel.nik_internal or penyedia_jasa npwp/alamat/kontak. Table grants and RLS are not changed.

do $installer_check$
begin
  if current_user <> 'postgres' then
    raise exception 'Install this proposal as the trusted postgres role';
  end if;
end;
$installer_check$;

create or replace function public.admin_baca_data_master()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.pengguna as caller
    join public.pengguna_peran as assignment on assignment.pengguna_id = caller.pengguna_id
    join public.peran as role_catalog on role_catalog.peran_id = assignment.peran_id
    where caller.auth_user_id = auth.uid()
      and not coalesce(caller.terkunci, false)
      and role_catalog.nama = 'admin'
  ) then
    raise exception 'Hanya Admin aktif boleh membaca Data Master' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'balai', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.balai_id, 'kode', b.kode, 'nama', b.nama, 'provinsi', b.provinsi,
        'wilayah_kerja', b.wilayah_kerja, 'aktif', coalesce(b.aktif, false)
      ) order by b.nama)
      from public.balai as b), '[]'::jsonb),
    'jenis_survei', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', j.jenis_survei_id, 'kode', j.kode, 'nama', j.nama, 'metode_uji', j.metode_uji,
        'satuan_volume', j.satuan_volume, 'aktif', coalesce(j.aktif, false)
      ) order by j.kode)
      from public.jenis_survei as j), '[]'::jsonb),
    'alat', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.alat_id, 'nama', a.nama_alat, 'jenis_survei_id', a.jenis_survei_id, 'merek_tipe', a.merek_tipe,
        'nomor_seri', a.nomor_seri, 'kelas', a.kelas, 'tahun_perolehan', a.tahun_perolehan, 'kondisi', a.kondisi,
        'milik_djbm', a.milik_djbm, 'penyedia', p.nama
      ) order by a.nama_alat, a.alat_id)
      from public.alat_survei as a
      left join public.penyedia_jasa as p on p.penyedia_id = a.penyedia_id), '[]'::jsonb),
    'personel', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.personel_id, 'nama', s.nama, 'penyedia', p.nama,
        'pendidikan', s.pendidikan, 'pengalaman_tahun', s.pengalaman_tahun
      ) order by s.nama, s.personel_id)
      from public.personel as s
      left join public.penyedia_jasa as p on p.penyedia_id = s.penyedia_id), '[]'::jsonb)
  );
end;
$function$;

alter function public.admin_baca_data_master() owner to postgres;
revoke all on function public.admin_baca_data_master() from public, anon, authenticated;
grant execute on function public.admin_baca_data_master() to authenticated;
