-- R28 attachments on the server (Tahap 1-6, BA, corrections). Applied version: db-reference/20261204260000-lampiran-r28-applied.sql.
-- R28 keeps every attachment behind one key -> file store and one "links" store (categories and status per scope).
-- Logged-in users now keep both here:
--   * files in the private Storage bucket lampiran-r28 (PDF, JPG, PNG; 10 MB), object path <paket_id>/<uuid>.<ext>;
--   * lampiran_r28: one active file per (paket, key); replaced or deleted rows are kept (dihapus_pada);
--   * tautan_lampiran_r28: the R28 links record per (paket, scope), last write wins.
-- Readers: everyone who can read the package (assert_survei_read). Writers: package members except Admin
-- (Penyedia owning the package, PIC Balai in scope, Direktorat). Only the uploader replaces or deletes a file.
-- Tables: RLS on, no grants; everything goes through the RPCs below. Every write goes to audit_trail.

do $installer_check$
begin
  if current_user <> 'postgres' then
    raise exception 'Install this proposal as the trusted postgres role';
  end if;
end;
$installer_check$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lampiran-r28', 'lampiran-r28', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);

create table public.lampiran_r28 (
  lampiran_id bigint generated always as identity primary key,
  paket_id integer not null references public.paket_kontrak(paket_id),
  kunci text not null check (char_length(kunci) between 3 and 300),
  object_path text not null unique check (object_path ~ '^[1-9][0-9]{0,9}/[0-9a-f-]{36}\.(pdf|jpg|png)$'),
  nama_file text not null check (char_length(nama_file) between 1 and 255),
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png')),
  ukuran integer not null check (ukuran between 1 and 10485760),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  diunggah_oleh integer not null references public.pengguna(pengguna_id),
  diunggah_pada timestamptz not null default now(),
  dihapus_pada timestamptz,
  dihapus_oleh integer references public.pengguna(pengguna_id),
  check (split_part(kunci, ':', 1) = paket_id::text and split_part(object_path, '/', 1) = paket_id::text)
);
create unique index lampiran_r28_aktif on public.lampiran_r28 (paket_id, kunci) where dihapus_pada is null;

create table public.tautan_lampiran_r28 (
  paket_id integer not null references public.paket_kontrak(paket_id),
  lingkup text not null check (char_length(lingkup) between 3 and 300),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 200000),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  diubah_pada timestamptz not null default now(),
  primary key (paket_id, lingkup),
  check (split_part(lingkup, ':', 1) = paket_id::text)
);

alter table public.lampiran_r28 enable row level security;
alter table public.tautan_lampiran_r28 enable row level security;
revoke all on public.lampiran_r28, public.tautan_lampiran_r28 from public, anon, authenticated;

-- The caller's pengguna_id when they may write attachments of the package (not Admin), else an error.
create or replace function app_private.penulis_lampiran_r28(p_paket_id integer)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare v_access record;
begin
  select * into v_access from app_private.akses_catatan_konteks(p_paket_id);
  if not (v_access.o_peran && array['penyedia_jasa', 'pic_balai', 'direktorat']) then
    raise exception 'Hanya anggota paket boleh mengubah lampiran' using errcode = '42501';
  end if;
  return v_access.o_pengguna_id;
end $$;

-- Storage policies call these: they never raise, they answer true or false.
create or replace function app_private.boleh_unggah_lampiran_r28(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.penulis_lampiran_r28(split_part(p_name, '/', 1)::integer);
  return true;
exception when others then return false;
end $$;

create or replace function app_private.boleh_baca_lampiran_r28(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_paket integer;
begin
  select l.paket_id into v_paket from public.lampiran_r28 l where l.object_path = p_name;
  if not found then return false; end if;
  perform app_private.assert_survei_read(v_paket);
  return true;
exception when others then return false;
end $$;

create or replace function app_private.lampiran_r28_berdaftar(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lampiran_r28 l where l.object_path = p_name)
$$;

revoke all on function app_private.penulis_lampiran_r28(integer), app_private.boleh_unggah_lampiran_r28(text),
  app_private.boleh_baca_lampiran_r28(text), app_private.lampiran_r28_berdaftar(text) from public, anon;
grant execute on function app_private.boleh_unggah_lampiran_r28(text), app_private.boleh_baca_lampiran_r28(text),
  app_private.lampiran_r28_berdaftar(text) to authenticated;

create policy lampiran_r28_storage_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'lampiran-r28'
  and owner_id = (select auth.uid())::text
  and name ~ '^[1-9][0-9]{0,9}/[0-9a-f-]{36}\.(pdf|jpg|png)$'
  and app_private.boleh_unggah_lampiran_r28(name)
);
create policy lampiran_r28_storage_read on storage.objects for select to authenticated
using (
  bucket_id = 'lampiran-r28'
  and (app_private.boleh_baca_lampiran_r28(name)
    or (owner_id = (select auth.uid())::text and not app_private.lampiran_r28_berdaftar(name)))
);
-- Only an upload that was never registered (a failed registration) may be removed from Storage.
create policy lampiran_r28_storage_cleanup on storage.objects for delete to authenticated
using (
  bucket_id = 'lampiran-r28'
  and owner_id = (select auth.uid())::text
  and not app_private.lampiran_r28_berdaftar(name)
);

create or replace function public.baca_lampiran_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user integer;
begin
  perform app_private.assert_survei_read(p_paket_id);
  select u.pengguna_id into v_user from public.pengguna u where u.auth_user_id = auth.uid();
  return jsonb_build_object(
    'lampiran', coalesce((select jsonb_agg(jsonb_build_object(
        'kunci', l.kunci, 'nama_file', l.nama_file, 'mime', l.mime, 'ukuran', l.ukuran, 'sha256', l.sha256,
        'diunggah_pada', l.diunggah_pada, 'milik_saya', l.diunggah_oleh = v_user) order by l.diunggah_pada)
      from public.lampiran_r28 l where l.paket_id = p_paket_id and l.dihapus_pada is null), '[]'::jsonb),
    'tautan', coalesce((select jsonb_agg(jsonb_build_object('lingkup', t.lingkup, 'data', t.data) order by t.lingkup)
      from public.tautan_lampiran_r28 t where t.paket_id = p_paket_id), '[]'::jsonb));
end $$;

-- Download: the stored object for one active key, after the package read check.
create or replace function public.berkas_lampiran_r28(p_paket_id integer, p_kunci text)
returns table (bucket_id text, object_path text, nama_file text, mime text, ukuran integer, sha256 text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return query select 'lampiran-r28'::text, l.object_path, l.nama_file, l.mime, l.ukuran, l.sha256
    from public.lampiran_r28 l where l.paket_id = p_paket_id and l.kunci = p_kunci and l.dihapus_pada is null;
  if not found then raise exception 'Lampiran tidak ditemukan' using errcode = 'P0002'; end if;
end $$;

create or replace function public.daftar_lampiran_r28(
  p_paket_id integer, p_kunci text, p_object_path text, p_nama_file text, p_mime text, p_ukuran integer, p_sha256 text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user integer; v_old public.lampiran_r28; v_row public.lampiran_r28;
begin
  v_user := app_private.penulis_lampiran_r28(p_paket_id);
  if split_part(coalesce(p_kunci, ''), ':', 1) <> p_paket_id::text then
    raise exception 'Kunci lampiran tidak sesuai paket' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'lampiran-r28' and o.name = p_object_path
      and o.owner_id = auth.uid()::text) then
    raise exception 'File belum terunggah' using errcode = '22023';
  end if;
  select * into v_old from public.lampiran_r28 l
    where l.paket_id = p_paket_id and l.kunci = p_kunci and l.dihapus_pada is null for update;
  if found then
    if v_old.diunggah_oleh <> v_user then
      raise exception 'Hanya pengunggah boleh mengganti lampiran ini' using errcode = '42501';
    end if;
    update public.lampiran_r28 set dihapus_pada = now(), dihapus_oleh = v_user where lampiran_id = v_old.lampiran_id;
  end if;
  insert into public.lampiran_r28 (paket_id, kunci, object_path, nama_file, mime, ukuran, sha256, diunggah_oleh)
  values (p_paket_id, p_kunci, p_object_path, p_nama_file, p_mime, p_ukuran, p_sha256, v_user)
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_user, 'lampiran_r28', v_row.lampiran_id::text, 'UNGGAH_LAMPIRAN_R28',
    case when v_old.lampiran_id is null then null else jsonb_build_object('nama_file', v_old.nama_file, 'sha256', v_old.sha256) end,
    jsonb_build_object('kunci', v_row.kunci, 'nama_file', v_row.nama_file, 'ukuran', v_row.ukuran, 'sha256', v_row.sha256),
    localtimestamp);
  return jsonb_build_object('kunci', v_row.kunci, 'nama_file', v_row.nama_file, 'mime', v_row.mime, 'ukuran', v_row.ukuran,
    'sha256', v_row.sha256, 'diunggah_pada', v_row.diunggah_pada, 'milik_saya', true);
end $$;

create or replace function public.hapus_lampiran_r28(p_paket_id integer, p_kunci text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user integer; v_row public.lampiran_r28;
begin
  v_user := app_private.penulis_lampiran_r28(p_paket_id);
  select * into v_row from public.lampiran_r28 l
    where l.paket_id = p_paket_id and l.kunci = p_kunci and l.dihapus_pada is null for update;
  if not found then raise exception 'Lampiran tidak ditemukan' using errcode = 'P0002'; end if;
  if v_row.diunggah_oleh <> v_user then
    raise exception 'Hanya pengunggah boleh menghapus lampiran ini' using errcode = '42501';
  end if;
  update public.lampiran_r28 set dihapus_pada = now(), dihapus_oleh = v_user where lampiran_id = v_row.lampiran_id;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_user, 'lampiran_r28', v_row.lampiran_id::text, 'HAPUS_LAMPIRAN_R28',
    jsonb_build_object('kunci', v_row.kunci, 'nama_file', v_row.nama_file, 'sha256', v_row.sha256), null, localtimestamp);
end $$;

create or replace function public.simpan_tautan_lampiran_r28(p_paket_id integer, p_lingkup text, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user integer; v_old jsonb;
begin
  v_user := app_private.penulis_lampiran_r28(p_paket_id);
  if split_part(coalesce(p_lingkup, ''), ':', 1) <> p_paket_id::text then
    raise exception 'Lingkup tautan tidak sesuai paket' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 200000 then
    raise exception 'Tautan lampiran tidak valid' using errcode = '22023';
  end if;
  select t.data into v_old from public.tautan_lampiran_r28 t where t.paket_id = p_paket_id and t.lingkup = p_lingkup;
  insert into public.tautan_lampiran_r28 (paket_id, lingkup, data, diubah_oleh, diubah_pada)
  values (p_paket_id, p_lingkup, p_data, v_user, now())
  on conflict (paket_id, lingkup) do update set data = excluded.data, diubah_oleh = excluded.diubah_oleh, diubah_pada = now();
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_user, 'tautan_lampiran_r28', p_paket_id::text || ' ' || p_lingkup, 'TAUTAN_LAMPIRAN_R28', v_old, p_data, localtimestamp);
end $$;

revoke all on function public.baca_lampiran_r28(integer), public.berkas_lampiran_r28(integer, text),
  public.daftar_lampiran_r28(integer, text, text, text, text, integer, text), public.hapus_lampiran_r28(integer, text),
  public.simpan_tautan_lampiran_r28(integer, text, jsonb) from public, anon;
grant execute on function public.baca_lampiran_r28(integer), public.berkas_lampiran_r28(integer, text),
  public.daftar_lampiran_r28(integer, text, text, text, text, integer, text), public.hapus_lampiran_r28(integer, text),
  public.simpan_tautan_lampiran_r28(integer, text, jsonb) to authenticated;
