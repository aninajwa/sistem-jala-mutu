-- r28-9: formulir "Berita Acara Penerimaan Data - Survei Lendutan" disimpan di server.
-- STATUS: TERPASANG di Jala-Mutu 2026-12-17, migrasi 20261217142202.
-- Sumber aturan: dokumen asli CHECKLIST KALIBRASI dan VALIDASI LENDUTAN.docx, bagian Berita Acara Penerimaan Data.
-- Satu formulir asli memuat satu alat (FWD/BB/LWD), satu periode, dan lima baris ruas. Karena itu satu paket boleh
-- punya beberapa formulir. Identitasnya UUID dari pengirim, sehingga metode, periode, atau ruas lain tidak menimpa.
-- Draf boleh disimpan sebagian. Server melaporkan kelengkapan, tetapi BELUM menahan penerimaan paket.
-- Mundur: drop function public.batalkan_formulir_lendutan_r28(integer,uuid,integer),
--   public.simpan_formulir_lendutan_r28(integer,uuid,integer,text,text,jsonb), public.baca_formulir_lendutan_r28(integer),
--   app_private.r28_formulir_lendutan_json(public.stage6_r28_formulir), app_private.r28_formulir_lendutan_periksa(jsonb),
--   app_private.r28_formulir_lendutan_butir(); drop table public.stage6_r28_formulir;
begin;

create table public.stage6_r28_formulir (
  formulir_id uuid primary key,
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  dokumen_id text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  jawaban jsonb not null check (jsonb_typeof(jawaban) = 'object' and pg_column_size(jawaban) <= 65536),
  versi integer not null default 1 check (versi >= 1),
  dibuat_oleh integer not null references public.pengguna(pengguna_id),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  dibuat_pada timestamptz not null default clock_timestamp(),
  diubah_pada timestamptz not null default clock_timestamp(),
  dibatalkan_pada timestamptz
);
create index stage6_r28_formulir_paket on public.stage6_r28_formulir(paket_id, dibuat_pada);
alter table public.stage6_r28_formulir enable row level security;
revoke all on public.stage6_r28_formulir from public, anon, authenticated;

-- Isi formulir asli. wajib: YA, BARIS (wajib bila baris ruas itu dipakai), BERLAKU (wajib bila dinyatakan berlaku), TIDAK.
create function app_private.r28_formulir_lendutan_butir()
returns table(urut integer, kunci text, label text, jenis text, wajib text, opsi text[], kunci_catatan text, perlu_catatan text[])
language sql immutable set search_path to '' as $$
  select row_number() over (order by b.bagian, b.baris, b.kolom)::integer, b.kunci, b.label, b.jenis, b.wajib, b.opsi, b.kunci_catatan, b.perlu_catatan
  from (
    select 1 bagian, 0 baris, 0 kolom, 'paragraph:p127:s0' kunci, 'Nomor' label, 'teks' jenis, 'YA' wajib, null::text[] opsi, null::text kunci_catatan, null::text[] perlu_catatan
    union all select 1, 0, 1, 'paragraph:p127:s1', 'Tanggal', 'tanggal', 'YA', null, null, null
    union all select 2, r.n, 2, 'value:t46:r' || r.n || ':c2', r.l, 'teks', 'YA', null, null, null
      from (values (2, 'Nama Kontrak'), (3, 'Nomor Kontrak'), (4, 'Lokasi'), (5, 'Penyedia Jasa'), (6, 'Pengguna Jasa'), (7, 'Periode Data')) r(n, l)
    union all select 3, 1, 2, 't47:r1:c2', 'Jenis Alat Uji Lendutan', 'pilihan', 'YA', array['FWD', 'BB', 'LWD'], null, null
    union all select 3, r.n, 2, 'value:t47:r' || r.n || ':c2', r.l, r.j, 'YA', null, null, null
      from (values (2, 'Nama/Merk Alat', 'teks'), (3, 'Nomor Seri Alat', 'teks'), (4, 'Tanggal Kalibrasi Terakhir', 'tanggal')) r(n, l, j)
    union all select 4, r.n, k.n, 'value:t48:r' || r.n || ':c' || k.n, 'Ruas ' || (r.n - 1) || ': ' || k.l, k.j, 'BARIS', null, null, null
      from generate_series(2, 6) r(n), (values (2, 'Provinsi', 'teks'), (3, 'Nomor Ruas', 'teks'), (4, 'Nama Ruas', 'teks'),
        (5, 'Panjang Ruas (km)', 'angka'), (6, 'Jumlah Titik', 'bulat')) k(n, l, j)
    union all select 4, r.n, 7, 't48:r' || r.n || ':c7', 'Ruas ' || (r.n - 1) || ': Status', 'pilihan', 'BARIS',
        array['Diterima', 'Diterima dengan Catatan', 'Ditolak'], null, null from generate_series(2, 6) r(n)
    union all select 5, 4, 1, 'applicable:t49:r4', 'Audit Direktorat berlaku', 'pilihan', 'TIDAK', array['yes', 'no'], null, null
    union all select r.b, r.n, 3, r.t || ':r' || r.n || ':c3', r.l, 'pilihan', case when r.t = 't49' and r.n = 4 then 'BERLAKU' else 'YA' end,
        r.o, 'value:' || r.t || ':r' || r.n || ':c4', r.p
      from (values
        (5, 't49', 2, 'Audit Internal Penyedia Jasa', array['Dilaksanakan', 'Tidak Dilaksanakan'], array['Tidak Dilaksanakan']),
        (5, 't49', 3, 'Audit Pengguna Jasa', array['Dilaksanakan', 'Tidak Dilaksanakan'], array['Tidak Dilaksanakan']),
        (5, 't49', 4, 'Audit Direktorat (jika diperlukan)', array['Dilaksanakan', 'Tidak Dilaksanakan', 'Tidak Diperlukan'], array['Tidak Dilaksanakan']),
        (5, 't49', 5, 'Tindakan perbaikan dari temuan audit', array['Selesai', 'Dalam Proses', 'Belum Ditindaklanjuti', 'Tidak Ada Temuan'], array['Belum Ditindaklanjuti']),
        (6, 't50', 2, 'Format Data', array['Memenuhi Persyaratan', 'Tidak Memenuhi Persyaratan'], array['Tidak Memenuhi Persyaratan']),
        (6, 't50', 3, 'Ketelitian Data', array['Memenuhi Persyaratan', 'Tidak Memenuhi Persyaratan'], array['Tidak Memenuhi Persyaratan']),
        (6, 't50', 4, 'Kelengkapan Data', array['Memenuhi Persyaratan', 'Tidak Memenuhi Persyaratan'], array['Tidak Memenuhi Persyaratan']),
        (6, 't50', 5, 'Kewajaran Data', array['Memenuhi Persyaratan', 'Tidak Memenuhi Persyaratan'], array['Tidak Memenuhi Persyaratan']),
        (6, 't50', 6, 'Kesesuaian dengan SMD Jalan', array['Memenuhi Persyaratan', 'Tidak Memenuhi Persyaratan'], array['Tidak Memenuhi Persyaratan']),
        (7, 't51', 2, 'Penerimaan Data', array['Diterima', 'Diterima dengan Catatan', 'Ditolak'], array['Diterima dengan Catatan', 'Ditolak']),
        (7, 't51', 3, 'Kelengkapan Volume Pekerjaan', array['Lengkap', 'Tidak Lengkap'], array['Tidak Lengkap']),
        (7, 't51', 4, 'Status Pembayaran', array['Dapat Diproses', 'Perlu Perbaikan', 'Ditunda'], array['Perlu Perbaikan'])
      ) r(b, t, n, l, o, p)
    union all select r.b, r.n, 4, 'value:' || r.t || ':r' || r.n || ':c4', 'Catatan: bagian ' || r.t || ' baris ' || (r.n - 1), 'teks', 'TIDAK', null, null, null
      from (select 5 b, 't49' t, generate_series(2, 5) n union all select 6, 't50', generate_series(2, 6) union all select 7, 't51', generate_series(2, 4)) r
    union all select 8, 0, 0, 'paragraph:p135:text', 'Catatan dan Rekomendasi', 'teks', 'TIDAK', null, null, null
  ) b $$;

-- Laporan kelengkapan untuk layar; tidak menolak simpanan draf.
create function app_private.r28_formulir_lendutan_periksa(p_jawaban jsonb)
returns jsonb language sql immutable set search_path to '' as $$
  with butir as (
    select b.*, btrim(coalesce(p_jawaban->>b.kunci, '')) isi, substring(b.kunci from 't48:r[0-9]+') ruas
    from app_private.r28_formulir_lendutan_butir() b
  ), dipakai as (select distinct ruas from butir where ruas is not null and isi <> ''),
  kosong as (
    select b.urut, b.kunci, b.label from butir b where b.isi = '' and (b.wajib = 'YA'
      or (b.wajib = 'BARIS' and b.ruas in (select d.ruas from dipakai d))
      or (b.wajib = 'BERLAKU' and p_jawaban->>'applicable:t49:r4' = 'yes'))
    union all select min(b.urut), 't48', 'Rincian data yang diterima: isi minimal satu baris ruas'
      from butir b where b.ruas is not null and not exists (select 1 from dipakai)
      having count(*) > 0
  ), catatan as (
    select b.urut, b.kunci_catatan kunci, b.label from butir b
    where b.isi = any(b.perlu_catatan) and btrim(coalesce(p_jawaban->>b.kunci_catatan, '')) = ''
      and not (b.wajib = 'BERLAKU' and coalesce(p_jawaban->>'applicable:t49:r4', '') = 'no')
  )
  select jsonb_build_object(
    'lengkap', not exists (select 1 from kosong) and not exists (select 1 from catatan),
    'belum_diisi', coalesce((select jsonb_agg(jsonb_build_object('kunci', k.kunci, 'label', k.label) order by k.urut) from kosong k), '[]'),
    'catatan_kurang', coalesce((select jsonb_agg(jsonb_build_object('kunci', c.kunci, 'label', c.label) order by c.urut) from catatan c), '[]')) $$;

create function app_private.r28_formulir_lendutan_json(f public.stage6_r28_formulir)
returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('formulir_id', f.formulir_id, 'dokumen_id', f.dokumen_id, 'sha256', f.sha256, 'versi', f.versi,
    'jawaban', f.jawaban, 'dibuat_pada', f.dibuat_pada, 'diubah_pada', f.diubah_pada,
    'terkunci', app_private.r28_paket_terkunci(f.paket_id, f.paket_id || ':form-' || f.dokumen_id))
    || app_private.r28_formulir_lendutan_periksa(f.jawaban) $$;

create function public.baca_formulir_lendutan_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return coalesce((select jsonb_agg(app_private.r28_formulir_lendutan_json(f) order by f.dibuat_pada, f.formulir_id)
    from public.stage6_r28_formulir f where f.paket_id = p_paket_id and f.dibatalkan_pada is null), '[]'::jsonb);
end $$;

create function public.simpan_formulir_lendutan_r28(p_paket_id integer, p_formulir_id uuid, p_expected_version integer,
  p_dokumen_id text, p_sha256 text, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_actor integer; v_old public.stage6_r28_formulir; v_row public.stage6_r28_formulir; v record; v_sah boolean;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic');
  if not exists (select 1 from public.paket_survei_kontrak ps join public.jenis_survei j using (jenis_survei_id)
      where ps.paket_id = p_paket_id and j.kode = 'LENDUTAN') then
    raise exception 'Paket ini tidak memuat Survei Lendutan' using errcode = '22023'; end if;
  if p_dokumen_id is distinct from '5e082f210ca6976a-acceptance'
     or p_sha256 is distinct from '744ef5182ea246e0b6b8a68865cde6e4819a433f39be5700e46e05061dd76e8f' then
    raise exception 'Versi dokumen formulir berbeda dari yang berlaku' using errcode = '22023'; end if;
  if p_formulir_id is null or p_jawaban is null or jsonb_typeof(p_jawaban) <> 'object' or pg_column_size(p_jawaban) > 65536
     or exists (select 1 from jsonb_each(p_jawaban) e where jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') > 4000) then
    raise exception 'Bentuk isian formulir tidak valid' using errcode = '22023'; end if;

  select * into v_old from public.stage6_r28_formulir f where f.formulir_id = p_formulir_id for update;
  if found and v_old.paket_id <> p_paket_id then raise exception 'Formulir tidak ditemukan' using errcode = 'P0002'; end if;
  if app_private.r28_paket_terkunci(p_paket_id, p_paket_id || ':form-' || p_dokumen_id) then
    raise exception 'Paket sudah diterima. Formulir penerimaan hanya dapat diubah lewat tindakan perbaikan.' using errcode = '55000'; end if;
  if v_old.dibatalkan_pada is not null then raise exception 'Formulir ini sudah dibatalkan' using errcode = '55000'; end if;
  if coalesce(v_old.versi, 0) is distinct from p_expected_version then
    raise exception 'Formulir telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;

  for v in select e.key, btrim(e.value) isi, b.label, b.jenis, b.opsi from jsonb_each_text(p_jawaban) e
      left join app_private.r28_formulir_lendutan_butir() b on b.kunci = e.key loop
    if v.label is null then raise exception 'Isian formulir tidak dikenal: %', left(v.key, 80) using errcode = '22023'; end if;
    continue when v.isi = '';
    v_sah := case v.jenis when 'pilihan' then v.isi = any(v.opsi)
      when 'angka' then v.isi ~ '^[0-9]{1,9}([.,][0-9]{1,6})?$' when 'bulat' then v.isi ~ '^[0-9]{1,9}$'
      when 'tanggal' then v.isi ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and pg_input_is_valid(v.isi, 'date') else true end;
    if not v_sah then raise exception 'Isian tidak sesuai formulir: %', v.label using errcode = '22023'; end if;
  end loop;

  insert into public.stage6_r28_formulir as f(formulir_id, paket_id, dokumen_id, sha256, jawaban, dibuat_oleh, diubah_oleh)
  values (p_formulir_id, p_paket_id, p_dokumen_id, p_sha256, p_jawaban, v_actor, v_actor)
  on conflict (formulir_id) do update set jawaban = excluded.jawaban, versi = f.versi + 1, diubah_oleh = excluded.diubah_oleh,
    diubah_pada = clock_timestamp()
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage6_r28_formulir', p_formulir_id::text, 'SIMPAN_FORMULIR_R28',
    case when v_old.formulir_id is not null then to_jsonb(v_old) end, to_jsonb(v_row), localtimestamp);
  return app_private.r28_formulir_lendutan_json(v_row);
end $$;

-- Formulir yang salah dibuat dapat dibatalkan; baris dan jejaknya tetap tersimpan.
create function public.batalkan_formulir_lendutan_r28(p_paket_id integer, p_formulir_id uuid, p_expected_version integer)
returns void language plpgsql security definer set search_path to '' as $$
declare v_actor integer; v_old public.stage6_r28_formulir; v_row public.stage6_r28_formulir;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic');
  select * into v_old from public.stage6_r28_formulir f
    where f.formulir_id = p_formulir_id and f.paket_id = p_paket_id and f.dibatalkan_pada is null for update;
  if not found then raise exception 'Formulir tidak ditemukan' using errcode = 'P0002'; end if;
  if app_private.r28_paket_terkunci(p_paket_id, p_paket_id || ':form-' || v_old.dokumen_id) then
    raise exception 'Paket sudah diterima. Formulir penerimaan hanya dapat diubah lewat tindakan perbaikan.' using errcode = '55000'; end if;
  if v_old.versi is distinct from p_expected_version then
    raise exception 'Formulir telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  update public.stage6_r28_formulir f set dibatalkan_pada = clock_timestamp(), versi = f.versi + 1, diubah_oleh = v_actor,
    diubah_pada = clock_timestamp() where f.formulir_id = p_formulir_id returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage6_r28_formulir', p_formulir_id::text, 'BATALKAN_FORMULIR_R28', to_jsonb(v_old), to_jsonb(v_row), localtimestamp);
end $$;

revoke all on function app_private.r28_formulir_lendutan_butir(), app_private.r28_formulir_lendutan_periksa(jsonb),
  app_private.r28_formulir_lendutan_json(public.stage6_r28_formulir) from public, anon, authenticated;
revoke all on function public.baca_formulir_lendutan_r28(integer), public.simpan_formulir_lendutan_r28(integer, uuid, integer, text, text, jsonb),
  public.batalkan_formulir_lendutan_r28(integer, uuid, integer) from public, anon;
grant execute on function public.baca_formulir_lendutan_r28(integer), public.simpan_formulir_lendutan_r28(integer, uuid, integer, text, text, jsonb),
  public.batalkan_formulir_lendutan_r28(integer, uuid, integer) to authenticated;

commit;
notify pgrst, 'reload schema';
