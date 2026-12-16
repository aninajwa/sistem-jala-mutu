-- SUDAH DIPASANG di Supabase Jala-Mutu 2026-12-16, migrasi 20261216082303. Jangan dijalankan lagi.
-- Impor CSV per paket: pemeriksaan cakupan, penyimpanan, riwayat dan deteksi ganda.
-- Dipakai oleh route /paket/:id/impor-csv-r28 (gate IMPOR_CSV_R28_RPC).
-- Baris disimpan sebagai rekaman sumber. Tidak membuat sesi survei, karena template kolom resmi belum ditetapkan.
-- Mundur: drop kedua fungsi public + app_private di bawah, lalu kedua tabel (bila belum berisi data yang dibutuhkan).
begin;

create table public.impor_csv_r28 (
  impor_id bigint generated always as identity primary key,
  paket_id integer not null references public.paket_kontrak(paket_id),
  nama_file text not null check (length(nama_file) between 5 and 255),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  judul jsonb not null,
  kolom jsonb not null,
  jumlah_baris integer not null check (jumlah_baris between 1 and 10000),
  diimpor_oleh integer not null references public.pengguna(pengguna_id),
  diimpor_pada timestamptz not null default now(),
  unique (paket_id, sha256)
);
create index impor_csv_r28_diimpor_oleh_idx on public.impor_csv_r28(diimpor_oleh);

create table public.impor_csv_r28_baris (
  impor_id bigint not null references public.impor_csv_r28(impor_id),
  baris integer not null,
  paket_id integer not null references public.paket_kontrak(paket_id),
  sidik text not null,
  isi jsonb not null,
  primary key (impor_id, baris),
  unique (paket_id, sidik)
);

alter table public.impor_csv_r28 enable row level security;
alter table public.impor_csv_r28_baris enable row level security;
revoke all on public.impor_csv_r28, public.impor_csv_r28_baris from public, anon, authenticated;

create function app_private.impor_csv_r28_id(p_teks text) returns integer
language sql immutable set search_path to '' as $$
  select case when btrim(p_teks) ~ '^0*[0-9]{1,10}$' and btrim(p_teks)::numeric between 1 and 2147483647 then btrim(p_teks)::integer end $$;

create function app_private.impor_csv_r28(p_paket_id integer, p_nama_file text, p_sha256 text, p_judul jsonb, p_kolom jsonb, p_baris jsonb, p_simpan boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_actor integer; v_balai integer; v_lebar integer; v_kunci text; v_objek jsonb := null; v_periksa jsonb;
  v_masalah jsonb; v_bermasalah integer; v_jumlah integer; v_id bigint; v_lama bigint;
begin
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider');
  -- Mengunci paket supaya dua impor bersamaan tidak menyimpan baris yang sama.
  select p.balai_id into v_balai from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  perform app_private.assert_isian_penyedia_terbuka(p_paket_id);
  if jsonb_typeof(p_judul) is distinct from 'array' or jsonb_typeof(p_kolom) is distinct from 'object' or jsonb_typeof(p_baris) is distinct from 'array'
     or p_simpan is null or p_nama_file is null or length(p_nama_file) not between 5 and 255 or coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Berkas impor tidak valid' using errcode = '22023'; end if;
  v_lebar := jsonb_array_length(p_judul); v_jumlah := jsonb_array_length(p_baris);
  if v_lebar not between 1 and 128 or v_jumlah not between 1 and 10000 or pg_column_size(p_baris) > 8388608 then
    raise exception 'CSV maksimal 10.000 baris dan 128 kolom' using errcode = '22023'; end if;
  if not p_kolom ?& array['paket_id', 'balai_id', 'ruas_id', 'jenis_survei_id']
     or exists (select 1 from jsonb_each(p_kolom) k where k.key not in ('paket_id', 'balai_id', 'ruas_id', 'jenis_survei_id', 'semester', 'objek_id')
       or jsonb_typeof(k.value) <> 'number' or k.value::text !~ '^[0-9]{1,3}$')
     or (select count(distinct k.value) <> count(*) or max(k.value::text::numeric) >= v_lebar from jsonb_each(p_kolom) k) then
    raise exception 'Pemetaan kolom tidak valid' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_baris) b where jsonb_typeof(b) <> 'object' or jsonb_typeof(b->'isi') is distinct from 'array'
       or jsonb_typeof(b->'baris') is distinct from 'number' or b->>'baris' !~ '^[0-9]{1,9}$') then
    raise exception 'Baris CSV tidak valid' using errcode = '22023'; end if;
  if (select count(distinct b->>'baris') from jsonb_array_elements(p_baris) b) <> v_jumlah then
    raise exception 'Nomor baris CSV ganda' using errcode = '22023'; end if;

  select i.impor_id into v_lama from public.impor_csv_r28 i where i.paket_id = p_paket_id and i.sha256 = p_sha256;
  if v_lama is not null then raise exception 'Berkas ini sudah diimpor (impor nomor %)', v_lama using errcode = '55000'; end if;

  -- Daftar objek hanya ada setelah p1-work-objects dipasang.
  if p_kolom ? 'objek_id' and to_regclass('public.p1_objek_pekerjaan') is not null then
    execute 'select coalesce(jsonb_object_agg(o.objek_id, o.lokasi_id), ''{}'') from public.p1_objek_pekerjaan o
      join public.lokasi_pekerjaan l on l.lokasi_id = o.lokasi_id where o.aktif and l.paket_id = $1' into v_objek using p_paket_id;
  end if;

  with b as materialized (
    select (x->>'baris')::integer baris, x->'isi' isi, encode(sha256(convert_to((x->'isi')::text, 'UTF8')), 'hex') sidik,
      app_private.impor_csv_r28_id(x->'isi'->>((p_kolom->>'paket_id')::int)) paket, app_private.impor_csv_r28_id(x->'isi'->>((p_kolom->>'balai_id')::int)) balai,
      app_private.impor_csv_r28_id(x->'isi'->>((p_kolom->>'ruas_id')::int)) ruas, app_private.impor_csv_r28_id(x->'isi'->>((p_kolom->>'jenis_survei_id')::int)) jenis,
      nullif(btrim(x->'isi'->>((p_kolom->>'semester')::int)), '') semester, x->'isi'->>((p_kolom->>'objek_id')::int) objek
    from jsonb_array_elements(p_baris) x
  ), l as materialized (
    select lokasi_id, ruas_id, jenis_survei_id, semester from public.lokasi_pekerjaan where paket_id = p_paket_id
  ), pasangan as materialized (
    select ruas_id, jenis_survei_id, array_agg(semester) semester from l where ruas_id is not null and jenis_survei_id is not null group by 1, 2
  ), nomor as materialized (
    select b.*, first_value(baris) over (partition by sidik order by baris) pertama from b
  ), c as (
    select n.baris, array_remove(array[
      case when jsonb_array_length(n.isi) <> v_lebar then 'Jumlah kolom berbeda dari judul.' end,
      case when n.paket is distinct from p_paket_id then 'ID paket tidak cocok dengan paket yang dibuka.' end,
      case when n.balai is distinct from v_balai then 'ID Balai tidak cocok dengan penugasan paket.' end,
      case when p.ruas_id is null then 'Pasangan ruas dan jenis survei belum tercatat untuk paket ini.' end,
      case when n.semester is not null and p.ruas_id is not null and (app_private.impor_csv_r28_id(n.semester) = any(p.semester)) is not true
        then 'Semester tidak cocok dengan penugasan lokasi.' end,
      case when p_kolom ? 'objek_id' and v_objek is null then 'Daftar objek paket belum tersedia untuk validasi.'
        when p_kolom ? 'objek_id' and o.lokasi_id is null then 'Objek tidak aktif atau tidak sesuai penugasan ruas, survei, dan semester.' end,
      case when n.pertama <> n.baris then format('Isi baris sama dengan baris %s.', n.pertama) end,
      case when r.impor_id is not null then format('Isi baris sudah diimpor (impor nomor %s, baris %s).', r.impor_id, r.baris) end
    ], null) masalah
    from nomor n
    left join pasangan p on p.ruas_id = n.ruas and p.jenis_survei_id = n.jenis
    left join l o on o.lokasi_id = (v_objek->>(app_private.impor_csv_r28_id(n.objek)::text))::int and o.ruas_id = n.ruas and o.jenis_survei_id = n.jenis
      and (n.semester is null or o.semester = app_private.impor_csv_r28_id(n.semester))
    left join public.impor_csv_r28_baris r on r.paket_id = p_paket_id and r.sidik = n.sidik
  )
  select count(*) filter (where cardinality(masalah) > 0),
    coalesce(jsonb_agg(jsonb_build_object('baris', baris, 'masalah', masalah) order by baris) filter (where cardinality(masalah) > 0), '[]')
    into v_bermasalah, v_periksa from c;
  -- Jumlah selalu lengkap; rincian dibatasi supaya jawaban tetap ringan.
  select coalesce(jsonb_agg(e order by n), '[]') into v_masalah from jsonb_array_elements(v_periksa) with ordinality x(e, n) where n <= 500;

  if p_simpan and v_bermasalah = 0 then
    insert into public.impor_csv_r28(paket_id, nama_file, sha256, judul, kolom, jumlah_baris, diimpor_oleh)
      values (p_paket_id, p_nama_file, p_sha256, p_judul, p_kolom, v_jumlah, v_actor) returning impor_id into v_id;
    insert into public.impor_csv_r28_baris(impor_id, baris, paket_id, sidik, isi)
      select v_id, (x->>'baris')::integer, p_paket_id, encode(sha256(convert_to((x->'isi')::text, 'UTF8')), 'hex'), x->'isi' from jsonb_array_elements(p_baris) x;
    insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_baru)
      values (v_actor, 'impor_csv_r28', v_id::text, 'IMPOR_CSV', jsonb_build_object('paket_id', p_paket_id, 'nama_file', p_nama_file, 'sha256', p_sha256, 'jumlah_baris', v_jumlah));
  end if;
  return jsonb_build_object('disimpan', v_id is not null, 'impor_id', v_id, 'jumlah_baris', v_jumlah, 'jumlah_bermasalah', v_bermasalah, 'masalah', v_masalah);
end $$;

create function app_private.baca_impor_csv_r28(p_paket_id integer) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  perform app_private.assert_stage1_confirmation_access(p_paket_id, 'read');
  return coalesce((select jsonb_agg(jsonb_build_object('impor_id', i.impor_id, 'nama_file', i.nama_file, 'sha256', i.sha256, 'judul', i.judul, 'kolom', i.kolom,
      'jumlah_baris', i.jumlah_baris, 'diimpor_oleh', u.username, 'diimpor_pada', i.diimpor_pada) order by i.impor_id desc)
    from public.impor_csv_r28 i join public.pengguna u on u.pengguna_id = i.diimpor_oleh where i.paket_id = p_paket_id), '[]');
end $$;

create function public.impor_csv_r28(p_paket_id integer, p_nama_file text, p_sha256 text, p_judul jsonb, p_kolom jsonb, p_baris jsonb, p_simpan boolean)
returns jsonb language sql security invoker set search_path to '' as $$
  select app_private.impor_csv_r28(p_paket_id, p_nama_file, p_sha256, p_judul, p_kolom, p_baris, p_simpan) $$;
create function public.baca_impor_csv_r28(p_paket_id integer) returns jsonb
language sql stable security invoker set search_path to '' as $$ select app_private.baca_impor_csv_r28(p_paket_id) $$;

revoke all on function app_private.impor_csv_r28_id(text) from public, anon, authenticated;
revoke all on function app_private.impor_csv_r28(integer, text, text, jsonb, jsonb, jsonb, boolean), app_private.baca_impor_csv_r28(integer),
  public.impor_csv_r28(integer, text, text, jsonb, jsonb, jsonb, boolean), public.baca_impor_csv_r28(integer) from public, anon;
grant execute on function app_private.impor_csv_r28(integer, text, text, jsonb, jsonb, jsonb, boolean), app_private.baca_impor_csv_r28(integer),
  public.impor_csv_r28(integer, text, text, jsonb, jsonb, jsonb, boolean), public.baca_impor_csv_r28(integer) to authenticated;
commit;
