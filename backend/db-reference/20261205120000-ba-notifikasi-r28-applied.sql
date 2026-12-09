-- R28 Berita Acara and notification state on the server. Applied 2026-12-05 to Jala-Mutu (migration ba_notifikasi_r28).
--   * ba_dokumen_r28: one R28 BA record {draft, versions} per (paket, key). The key is R28's BA identity key
--     without the "jala-ba-source-v1:" prefix, so it starts with the paket_id. Attached files stay in Storage
--     bucket lampiran-r28 (lampiran_r28); this table keeps the BA text, fields and version history.
--     Readers: everyone who can read the package. Writers: package members except Admin (penulis_lampiran_r28).
--     Optimistic version: a write names the version it read; a stale version fails with PT409.
--   * notifikasi_dibaca_r28: per user, which notification keys were read and when.
--   * pengaturan_notifikasi_r28: one row of R28 notification settings. Every signed-in user reads it;
--     only Admin writes it, with the revision it read (PT409 when stale).
-- Tables: RLS on, no grants; everything goes through the RPCs below. BA and settings writes go to audit_trail.

do $installer_check$
begin
  if current_user <> 'postgres' then
    raise exception 'Install this proposal as the trusted postgres role';
  end if;
end;
$installer_check$;

create table public.ba_dokumen_r28 (
  paket_id integer not null references public.paket_kontrak(paket_id),
  kunci text not null check (char_length(kunci) between 3 and 300),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 500000),
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  diubah_pada timestamptz not null default now(),
  primary key (paket_id, kunci),
  check (split_part(kunci, ':', 1) = paket_id::text)
);

create table public.notifikasi_dibaca_r28 (
  pengguna_id integer not null references public.pengguna(pengguna_id),
  kunci text not null check (char_length(kunci) between 1 and 300),
  dibaca_pada timestamptz not null default now(),
  primary key (pengguna_id, kunci)
);

create table public.pengaturan_notifikasi_r28 (
  id boolean primary key default true check (id),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 200000),
  revisi integer not null default 1 check (revisi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  diubah_pada timestamptz not null default now()
);

alter table public.ba_dokumen_r28 enable row level security;
alter table public.notifikasi_dibaca_r28 enable row level security;
alter table public.pengaturan_notifikasi_r28 enable row level security;
revoke all on public.ba_dokumen_r28, public.notifikasi_dibaca_r28, public.pengaturan_notifikasi_r28
  from public, anon, authenticated;

-- The caller's active pengguna_id, else an error.
create or replace function app_private.pengguna_aktif_r28()
returns integer language plpgsql stable security definer set search_path = '' as $$
declare v_user integer;
begin
  select u.pengguna_id into v_user from public.pengguna u
    where u.auth_user_id = auth.uid() and not coalesce(u.terkunci, false);
  if v_user is null then
    raise exception 'Pengguna tidak aktif' using errcode = '42501';
  end if;
  return v_user;
end $$;

-- ---------- Berita Acara ----------

create or replace function public.baca_ba_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return coalesce((select jsonb_agg(jsonb_build_object('kunci', b.kunci, 'data', b.data, 'versi', b.versi,
      'diubah_pada', b.diubah_pada) order by b.kunci)
    from public.ba_dokumen_r28 b where b.paket_id = p_paket_id), '[]'::jsonb);
end $$;

-- p_versi: the version the caller read; null when the caller saw no record yet.
create or replace function public.simpan_ba_r28(p_paket_id integer, p_kunci text, p_data jsonb, p_versi integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_user integer; v_old public.ba_dokumen_r28%rowtype; v_new integer;
begin
  v_user := app_private.penulis_lampiran_r28(p_paket_id);
  if split_part(coalesce(p_kunci, ''), ':', 1) <> p_paket_id::text or char_length(p_kunci) > 300 then
    raise exception 'Kunci berita acara tidak sesuai paket' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 500000 then
    raise exception 'Isi berita acara tidak valid' using errcode = '22023';
  end if;
  select * into v_old from public.ba_dokumen_r28 b where b.paket_id = p_paket_id and b.kunci = p_kunci for update;
  if found then
    if p_versi is distinct from v_old.versi then
      raise exception 'Berita acara sudah diubah pengguna lain; muat ulang' using errcode = 'PT409';
    end if;
    v_new := v_old.versi + 1;
    update public.ba_dokumen_r28 set data = p_data, versi = v_new, diubah_oleh = v_user, diubah_pada = now()
      where paket_id = p_paket_id and kunci = p_kunci;
  else
    if p_versi is not null then
      raise exception 'Berita acara sudah diubah pengguna lain; muat ulang' using errcode = 'PT409';
    end if;
    v_new := 1;
    insert into public.ba_dokumen_r28 (paket_id, kunci, data, versi, diubah_oleh) values (p_paket_id, p_kunci, p_data, 1, v_user);
  end if;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_user, 'ba_dokumen_r28', p_paket_id::text || ' ' || p_kunci, 'SIMPAN_BA_R28', v_old.data, p_data, localtimestamp);
  return v_new;
end $$;

-- ---------- Notification read status ----------

create or replace function public.baca_notifikasi_dibaca_r28()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user integer := app_private.pengguna_aktif_r28();
begin
  return coalesce((select jsonb_object_agg(d.kunci, d.dibaca_pada)
    from public.notifikasi_dibaca_r28 d where d.pengguna_id = v_user), '{}'::jsonb);
end $$;

create or replace function public.tandai_notifikasi_dibaca_r28(p_kunci text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare v_user integer := app_private.pengguna_aktif_r28(); v_count integer;
begin
  if p_kunci is null or cardinality(p_kunci) = 0 or cardinality(p_kunci) > 500
     or exists (select 1 from unnest(p_kunci) k where k is null or char_length(k) not between 1 and 300) then
    raise exception 'Daftar notifikasi tidak valid' using errcode = '22023';
  end if;
  insert into public.notifikasi_dibaca_r28 (pengguna_id, kunci)
    select v_user, k from (select distinct unnest(p_kunci) as k) s
  on conflict (pengguna_id, kunci) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------- Notification settings (Admin) ----------

create or replace function public.baca_pengaturan_notifikasi_r28()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.pengguna_aktif_r28();
  return (select jsonb_build_object('data', p.data, 'revisi', p.revisi, 'diubah_pada', p.diubah_pada)
    from public.pengaturan_notifikasi_r28 p);
end $$;

-- p_revisi: the revision the caller read; null when no settings exist yet.
create or replace function public.simpan_pengaturan_notifikasi_r28(p_data jsonb, p_revisi integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_user integer; v_old public.pengaturan_notifikasi_r28%rowtype; v_new integer;
begin
  select caller.pengguna_id into v_user
    from public.pengguna as caller
    join public.pengguna_peran as assignment on assignment.pengguna_id = caller.pengguna_id
    join public.peran as role_catalog on role_catalog.peran_id = assignment.peran_id
    where caller.auth_user_id = auth.uid() and not coalesce(caller.terkunci, false) and role_catalog.nama = 'admin'
    limit 1;
  if v_user is null then
    raise exception 'Hanya Admin boleh mengubah pengaturan notifikasi' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 200000 then
    raise exception 'Pengaturan notifikasi tidak valid' using errcode = '22023';
  end if;
  select * into v_old from public.pengaturan_notifikasi_r28 for update;
  if found then
    if p_revisi is distinct from v_old.revisi then
      raise exception 'Pengaturan sudah diubah Admin lain; muat ulang' using errcode = 'PT409';
    end if;
    v_new := v_old.revisi + 1;
    update public.pengaturan_notifikasi_r28 set data = p_data, revisi = v_new, diubah_oleh = v_user, diubah_pada = now();
  else
    if p_revisi is not null then
      raise exception 'Pengaturan sudah diubah Admin lain; muat ulang' using errcode = 'PT409';
    end if;
    v_new := 1;
    insert into public.pengaturan_notifikasi_r28 (data, revisi, diubah_oleh) values (p_data, 1, v_user);
  end if;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_user, 'pengaturan_notifikasi_r28', 'r28', 'PENGATURAN_NOTIFIKASI_R28', v_old.data, p_data, localtimestamp);
  return v_new;
end $$;

revoke all on function app_private.pengguna_aktif_r28() from public, anon, authenticated;
revoke all on function public.baca_ba_r28(integer), public.simpan_ba_r28(integer, text, jsonb, integer),
  public.baca_notifikasi_dibaca_r28(), public.tandai_notifikasi_dibaca_r28(text[]),
  public.baca_pengaturan_notifikasi_r28(), public.simpan_pengaturan_notifikasi_r28(jsonb, integer) from public, anon;
grant execute on function public.baca_ba_r28(integer), public.simpan_ba_r28(integer, text, jsonb, integer),
  public.baca_notifikasi_dibaca_r28(), public.tandai_notifikasi_dibaca_r28(text[]),
  public.baca_pengaturan_notifikasi_r28(), public.simpan_pengaturan_notifikasi_r28(jsonb, integer) to authenticated;
