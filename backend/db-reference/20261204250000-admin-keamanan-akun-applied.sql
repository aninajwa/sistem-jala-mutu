-- R28 Admin "Keamanan Akun" and "Riwayat Backup" (read-only). Applied version: db-reference/20261204250000-admin-keamanan-akun-applied.sql.
-- Sources:
--   MFA: a verified factor in auth.mfa_factors. Locked: pengguna.terkunci.
--   Login history: auth.sessions (one row per sign-in: time only; IP addresses are not returned, user decision 2026-12-04). Supabase Auth keeps no failed sign-ins in the
--   database, so failed logins are reported as null ("Tidak tercatat"), never as 0.
--   Backup history: public.backup_log (ERD 07b).
-- Never returns email, password hash, auth ids, session ids, IP addresses, tokens or user agents. Table grants and RLS are not changed.

do $installer_check$
begin
  if current_user <> 'postgres' then
    raise exception 'Install this proposal as the trusted postgres role';
  end if;
end;
$installer_check$;

create or replace function public.admin_baca_keamanan_akun()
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
    raise exception 'Hanya Admin aktif boleh membaca keamanan akun' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'akun', coalesce((
      select jsonb_agg(jsonb_build_object(
        'pengguna_id', u.pengguna_id,
        'username', u.username,
        'mfa_aktif', exists (
          select 1 from auth.mfa_factors as f
          where f.user_id = u.auth_user_id and f.status = 'verified'),
        'gagal_login', null,
        'terkunci', coalesce(u.terkunci, false)
      ) order by u.pengguna_id)
      from public.pengguna as u), '[]'::jsonb),
    'login', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.nomor, 'pengguna_id', l.pengguna_id, 'waktu', l.created_at, 'berhasil', true
      ) order by l.created_at desc)
      from (
        select row_number() over (order by s.created_at desc) as nomor, u.pengguna_id, s.created_at
        from auth.sessions as s
        join public.pengguna as u on u.auth_user_id = s.user_id
        order by s.created_at desc
        limit 200
      ) as l), '[]'::jsonb),
    'backup', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.backup_id, 'paket_id', b.paket_id, 'media', b.media, 'lokasi', b.lokasi,
        'waktu', b.waktu, 'berhasil', b.berhasil
      ) order by b.waktu desc)
      from (select * from public.backup_log order by waktu desc limit 200) as b), '[]'::jsonb)
  );
end;
$function$;

alter function public.admin_baca_keamanan_akun() owner to postgres;
revoke all on function public.admin_baca_keamanan_akun() from public, anon, authenticated;
grant execute on function public.admin_baca_keamanan_akun() to authenticated;
