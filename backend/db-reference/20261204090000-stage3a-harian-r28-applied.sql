-- APPLIED 2026-12-04 as migration stage3a_harian_r28 (project vnvknmwcidberkjwtqjx). Tahap 3A R28 "Survei harian":
--   * Every R28 daily record is a real sesi_survei row (so Dashboard 3A, verval and Tahap 4 keep reading sesi_survei),
--     plus stage3_r28_harian: the R28 fields sesi_survei has no column for (POI, disturbances, result summary,
--     daily tool check, technical data, Tercatat/Survei Ulang/Ditahan, ...), with a version for edits.
--   * simpan_harian_r28 creates or edits one record. Rules: package owner (Penyedia); the R28 Tahap 2 approval is
--     effective; survey type in scope; road in the package's lokasi_pekerjaan; date not in the future; the team and an
--     assigned tool with a valid calibration on that date come from Tahap 1 (operator/driver linked when the name is a
--     team member, otherwise kept as text only).
--   * The legacy simpan_sesi_survei (uji_coba guard) is untouched.
-- Tables are reachable only through the security-definer RPCs below (RLS on, no policies, no grants).

create table public.stage3_r28_harian (
  sesi_id integer primary key references public.sesi_survei(sesi_id) on delete cascade,
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 65536),
  status text not null check (status in ('Tercatat', 'Survei Ulang', 'Ditahan')),
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp()
);
create index stage3_r28_harian_paket_idx on public.stage3_r28_harian(paket_id);
create index stage3_r28_harian_pengubah_idx on public.stage3_r28_harian(diubah_oleh);
alter table public.stage3_r28_harian enable row level security;
revoke all on public.stage3_r28_harian from public, anon, authenticated;

create function app_private.baca_harian_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'sesi_id', s.sesi_id, 'jenis_kode', j.kode, 'ruas_id', s.ruas_id, 'tanggal', s.tanggal, 'jam_mulai', s.jam_mulai,
      'lajur', s.lajur, 'arah', s.arah, 'cuaca', s.cuaca, 'kondisi_permukaan', s.kondisi_permukaan,
      'panjang_km', s.panjang_tercapai_km, 'data', h.data, 'status', h.status, 'versi', coalesce(h.versi, 0))
      order by s.tanggal, s.jam_mulai nulls first, s.sesi_id)
    from public.sesi_survei s
    left join public.tim_survei t on t.tim_id = s.tim_id
    left join public.jenis_survei j on j.jenis_survei_id = t.jenis_survei_id
    left join public.stage3_r28_harian h on h.sesi_id = s.sesi_id
    where s.paket_id = p_paket_id), '[]'::jsonb);
end $$;

create function app_private.simpan_harian_r28(
  p_paket_id integer, p_sesi_id integer, p_expected_version integer, p_jenis_survei_kode text, p_ruas_id integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_package public.paket_kontrak; v_jenis integer; v_team public.tim_survei; v_alat integer;
  v_operator integer; v_driver integer; v_date date; v_time time; v_length numeric; v_key text;
  v_row public.stage3_r28_harian; v_session public.sesi_survei; v_old jsonb; v_status text;
begin
  select * into v_package from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider');
  if coalesce((app_private.baca_produksi_r28(p_paket_id)->'pengajuan'->>'efektif')::boolean, false) is not true then
    raise exception 'Validasi produksi (Tahap 2) belum disetujui atau perlu diperiksa ulang' using errcode = '55000'; end if;
  v_jenis := app_private.jenis_survei_paket_r28(p_paket_id, p_jenis_survei_kode);
  if not exists (select 1 from public.lokasi_pekerjaan lp where lp.paket_id = p_paket_id and lp.ruas_id = p_ruas_id) then
    raise exception 'Ruas tidak berada dalam lokasi pekerjaan paket' using errcode = '22023'; end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 65536 then
    raise exception 'Data kegiatan harian tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_data) loop
    if v_key not in ('date','time','surveyType','road','lengthKm','trafficDurationMinutes','lane','direction','weather',
      'surfaceDry','glareFree','speedAndLaneCompliant','tool','operator','driver','poi','disturbances','eventNotes',
      'dailyToolCheck','rawValue','cleanedValue','cleaningReason','state','slopeFailureType','technicalData') then
      raise exception 'Isian kegiatan tidak dikenal: %', v_key using errcode = '22023'; end if;
    if jsonb_typeof(p_data->v_key) = 'array'
       or (jsonb_typeof(p_data->v_key) = 'object' and v_key not in ('dailyToolCheck', 'technicalData')) then
      raise exception 'Bentuk isian % tidak valid', v_key using errcode = '22023'; end if;
  end loop;
  if exists (select 1 from jsonb_each(coalesce(p_data->'dailyToolCheck', '{}')) e where jsonb_typeof(e.value) <> 'boolean')
     or exists (select 1 from jsonb_each(coalesce(p_data->'technicalData', '{}')) e where jsonb_typeof(e.value) <> 'string') then
    raise exception 'Pemeriksaan alat atau data teknis tidak valid' using errcode = '22023'; end if;
  v_status := coalesce(p_data->>'state', 'Tercatat');
  if v_status not in ('Tercatat', 'Survei Ulang', 'Ditahan') then raise exception 'Status kegiatan tidak valid' using errcode = '22023'; end if;
  if v_status = 'Survei Ulang' and length(btrim(coalesce(p_data->>'eventNotes', ''))) = 0 then
    raise exception 'Isi alasan survei ulang' using errcode = '22023'; end if;
  if coalesce(p_data->>'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Tanggal kegiatan wajib diisi' using errcode = '22023'; end if;
  v_date := (p_data->>'date')::date;
  if to_char(v_date, 'YYYY-MM-DD') <> p_data->>'date' then raise exception 'Tanggal kegiatan tidak valid' using errcode = '22023'; end if;
  if v_date > (now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal kegiatan tidak boleh di masa depan' using errcode = '22023'; end if;
  if coalesce(p_data->>'time', '') <> '' then
    if p_data->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Waktu kegiatan tidak valid' using errcode = '22023'; end if;
    v_time := (p_data->>'time')::time;
  end if;
  if jsonb_typeof(p_data->'lengthKm') is distinct from 'number' then raise exception 'Panjang kegiatan wajib berupa angka' using errcode = '22023'; end if;
  v_length := (p_data->>'lengthKm')::numeric;
  if v_length < 0 or v_length > 10000 then raise exception 'Panjang kegiatan di luar rentang' using errcode = '22023'; end if;
  if length(coalesce(p_data->>'lane', '')) > 255 or coalesce(p_data->>'direction', 'Normal') not in ('Normal', 'Opposite')
     or coalesce(p_data->>'weather', 'Cerah') not in ('Cerah', 'Berawan', 'Hujan') then
    raise exception 'Lajur, arah atau cuaca tidak valid' using errcode = '22023'; end if;
  if p_expected_version is null or p_expected_version < 0 then raise exception 'Versi tidak valid' using errcode = '22023'; end if;

  -- Team and tool come from the Tahap 1 assignment of this survey type.
  select * into v_team from public.tim_survei t where t.paket_id = p_paket_id and t.jenis_survei_id = v_jenis order by t.tim_id limit 1;
  if not found then raise exception 'Belum ada penugasan alat & personel Tahap 1 untuk jenis survei ini' using errcode = '55000'; end if;
  select pa.alat_id into v_alat from public.penugasan_alat pa
    join public.alat_survei a on a.alat_id = pa.alat_id and a.jenis_survei_id = v_jenis
    where pa.tim_id = v_team.tim_id and (pa.mulai is null or pa.mulai <= v_date) and (pa.selesai is null or pa.selesai >= v_date)
      and exists (select 1 from public.kalibrasi_alat k where k.alat_id = pa.alat_id
        and (k.tgl_kalibrasi is null or k.tgl_kalibrasi <= v_date) and k.berlaku_sd >= v_date
        and coalesce(k.status, '') not in ('DITOLAK', 'DICABUT'))
    order by pa.alat_id limit 1;
  if v_alat is null then raise exception 'Alat dikunci: tidak ada alat tim dengan kalibrasi berlaku pada tanggal kegiatan' using errcode = '55000'; end if;
  select m.personel_id into v_operator from public.anggota_tim m join public.personel p on p.personel_id = m.personel_id
    where m.tim_id = v_team.tim_id and lower(btrim(p.nama)) = lower(btrim(coalesce(p_data->>'operator', '')))
      and (m.mulai is null or m.mulai <= v_date) and (m.selesai is null or m.selesai >= v_date) order by m.anggota_id limit 1;
  select m.personel_id into v_driver from public.anggota_tim m join public.personel p on p.personel_id = m.personel_id
    where m.tim_id = v_team.tim_id and lower(btrim(p.nama)) = lower(btrim(coalesce(p_data->>'driver', '')))
      and (m.mulai is null or m.mulai <= v_date) and (m.selesai is null or m.selesai >= v_date) order by m.anggota_id limit 1;

  if p_sesi_id is null then
    if p_expected_version <> 0 then raise exception 'Kegiatan baru harus versi 0' using errcode = 'PT409'; end if;
    insert into public.sesi_survei(paket_id, tim_id, ruas_id, alat_id, operator_id, pengemudi_id, tanggal, jam_mulai,
      lajur, arah, cuaca, kondisi_permukaan, panjang_tercapai_km)
    values (p_paket_id, v_team.tim_id, p_ruas_id, v_alat, v_operator, v_driver, v_date, v_time,
      nullif(btrim(coalesce(p_data->>'lane', '')), ''), p_data->>'direction', p_data->>'weather',
      case when (p_data->>'surfaceDry')::boolean is false then 'Basah' else 'Kering' end, v_length)
    returning * into v_session;
    insert into public.stage3_r28_harian(sesi_id, paket_id, data, status, diubah_oleh)
    values (v_session.sesi_id, p_paket_id, p_data, v_status, v_actor) returning * into v_row;
  else
    select * into v_row from public.stage3_r28_harian h where h.sesi_id = p_sesi_id and h.paket_id = p_paket_id for update;
    if not found then raise exception 'Kegiatan harian R28 tidak ditemukan pada paket ini' using errcode = 'P0002'; end if;
    if v_row.versi <> p_expected_version then
      raise exception 'Kegiatan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
    select to_jsonb(s) || jsonb_build_object('r28', to_jsonb(v_row)) into v_old from public.sesi_survei s where s.sesi_id = p_sesi_id;
    update public.sesi_survei set tim_id = v_team.tim_id, ruas_id = p_ruas_id, alat_id = v_alat, operator_id = v_operator,
      pengemudi_id = v_driver, tanggal = v_date, jam_mulai = v_time, lajur = nullif(btrim(coalesce(p_data->>'lane', '')), ''),
      arah = p_data->>'direction', cuaca = p_data->>'weather',
      kondisi_permukaan = case when (p_data->>'surfaceDry')::boolean is false then 'Basah' else 'Kering' end,
      panjang_tercapai_km = v_length
    where sesi_id = p_sesi_id returning * into v_session;
    update public.stage3_r28_harian set data = p_data, status = v_status, versi = versi + 1, diubah_oleh = v_actor,
      updated_at = clock_timestamp() where sesi_id = p_sesi_id returning * into v_row;
  end if;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'sesi_survei', v_session.sesi_id::text, case when p_sesi_id is null then 'BUAT_HARIAN_R28' else 'UBAH_HARIAN_R28' end,
    v_old, to_jsonb(v_session) || jsonb_build_object('r28', to_jsonb(v_row)), localtimestamp);
  return app_private.baca_harian_r28(p_paket_id);
end $$;

revoke all on function app_private.baca_harian_r28(integer),
  app_private.simpan_harian_r28(integer,integer,integer,text,integer,jsonb) from public, anon;
grant execute on function app_private.baca_harian_r28(integer),
  app_private.simpan_harian_r28(integer,integer,integer,text,integer,jsonb) to authenticated;

create function public.baca_harian_r28(p_paket_id integer)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_harian_r28(p_paket_id); $$;
create function public.simpan_harian_r28(p_paket_id integer, p_sesi_id integer, p_expected_version integer, p_jenis_survei_kode text, p_ruas_id integer, p_data jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_harian_r28(p_paket_id, p_sesi_id, p_expected_version, p_jenis_survei_kode, p_ruas_id, p_data); $$;
revoke all on function public.baca_harian_r28(integer),
  public.simpan_harian_r28(integer,integer,integer,text,integer,jsonb) from public, anon;
grant execute on function public.baca_harian_r28(integer),
  public.simpan_harian_r28(integer,integer,integer,text,integer,jsonb) to authenticated;
