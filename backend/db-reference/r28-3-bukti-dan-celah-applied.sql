-- TERPASANG di Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migrasi 20261216125441. Jangan dipasang lagi.
-- 1. Riwayat bukti BA per kegiatan/penerimaan disimpan di server (hanya bertambah).
-- 2. Penyedia tidak mengubah termin, laporan akhir atau bukti Semester II setelah paket diterima,
--    kecuali lewat tindakan perbaikan yang disetujui Balai.
-- 3. Tautan lampiran mempunyai versi, sehingga simpanan yang basi dapat ditolak.
-- 4. Metode PCI pada uji produksi (Tahap 2) harus sama dengan metode kalibrasi (Tahap 1).
-- Aturan sama dengan layar R28 (scopedEvidence.ts, scopedSource.ts, scopedVolume.ts, acceptanceDocumentScope.ts,
-- pciCalibrationMethod.ts). Baris yang sudah ada tidak diubah selain kolom versi tautan yang baru (bernilai 1).
-- Mundur: drop trigger r28_jaga_termin, r28_jaga_metode_pci, r28_versi_tautan; drop fungsi baru di bawah;
-- pasang lagi baca_lampiran_r28 tanpa 'versi'; drop table public.bukti_ba_r28 hanya bila masih kosong.
begin;

-- 1. Bukti kegiatan ---------------------------------------------------------------------------------
create table public.bukti_ba_r28 (
  bukti_id bigint generated always as identity primary key,
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  kunci text not null check (length(kunci) <= 300),
  revisi integer not null check (revisi > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  dicatat_oleh integer not null references public.pengguna(pengguna_id),
  dicatat_pada timestamptz not null default clock_timestamp(),
  unique (paket_id, kunci, revisi)
);
create index bukti_ba_r28_dicatat_oleh_idx on public.bukti_ba_r28 (dicatat_oleh);
alter table public.bukti_ba_r28 enable row level security;
revoke all on public.bukti_ba_r28 from public, anon, authenticated;

create function public.baca_bukti_ba_r28(p_paket_id integer) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return coalesce((select jsonb_agg(jsonb_build_object('kunci', b.kunci, 'revisi', b.revisi, 'data', b.data) order by b.bukti_id)
    from public.bukti_ba_r28 b where b.paket_id = p_paket_id), '[]'::jsonb);
end $$;

-- p_versi = revisi terakhir yang dibaca (0 bila belum ada). Rekaman sumber, waktu dan pelaku diisi server.
create function public.simpan_bukti_ba_r28(p_paket_id integer, p_versi integer, p_data jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_actor integer; v_survei text; v_kode text; v_lingkup text; v_kegiatan text; v_kunci text; v_n integer; v_ids integer[];
  v_rekaman jsonb; v_sumber jsonb; v_satuan text; v_bulat boolean; v_volume numeric; v_terima jsonb; v_row public.bukti_ba_r28; v_waktu timestamptz := clock_timestamp();
  c_angka constant text := '^[0-9]{1,12}([.,][0-9]{1,9})?$';
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic');
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 65536
     or exists (select 1 from jsonb_each(p_data) e where e.key not in ('kind','survey','activityRef','acceptanceScope','reference',
         'recordIds','volume','unit','note','bridgeLength','decision','correctionReason')
       or (e.key = 'recordIds' and jsonb_typeof(e.value) <> 'array')
       or (e.key <> 'recordIds' and (jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') > 2000)))
     or jsonb_typeof(p_data->'recordIds') is distinct from 'array' then
    raise exception 'Bentuk bukti kegiatan tidak valid' using errcode = '22023'; end if;

  v_survei := p_data->>'survey'; v_kegiatan := p_data->>'activityRef'; v_lingkup := p_data->>'acceptanceScope';
  if ((p_data->>'kind' = 'bertahap' and v_kegiatan ~ '^[A-Za-z0-9_]{1,64}$' and v_lingkup is null)
      or (p_data->>'kind' = 'penerimaan' and v_lingkup in ('T1','T2','T3','T4','final') and v_kegiatan is null)) is not true then
    raise exception 'Identitas bukti tidak valid' using errcode = '22023'; end if;
  select j.kode into v_kode from public.paket_survei_kontrak ps join public.jenis_survei j using (jenis_survei_id)
    where ps.paket_id = p_paket_id and v_survei = case j.kode when 'IRI' then 'IRI' when 'PCI' then 'PCI' when 'RNI' then 'RNI'
      when 'LENDUTAN' then 'Lendutan' when 'JEMBATAN' then 'Jembatan' when 'LERENG' then 'Lereng' when 'DRAINASE' then 'Drainase'
      when 'LALU_LINTAS' then 'Lalu Lintas' end;
  if v_kode is null then raise exception 'Jenis survei tidak termasuk paket ini' using errcode = '22023'; end if;
  if btrim(coalesce(p_data->>'reference', '')) = '' or btrim(coalesce(p_data->>'note', '')) = '' then
    raise exception 'Referensi dan catatan hasil pemeriksaan wajib diisi' using errcode = '22023'; end if;
  if coalesce(p_data->>'decision', 'Sesuai') not in ('Sesuai', 'Temuan') then
    raise exception 'Keputusan kegiatan tidak valid' using errcode = '22023'; end if;

  -- Rekaman sumber: milik paket, jenis survei sama, dan berstatus Tercatat.
  if jsonb_array_length(p_data->'recordIds') not between 1 and 1000
     or exists (select 1 from jsonb_array_elements(p_data->'recordIds') e where jsonb_typeof(e) <> 'string' or e #>> '{}' !~ '^SESI-[1-9][0-9]{0,8}$')
     or (select count(distinct e) from jsonb_array_elements(p_data->'recordIds') e) <> jsonb_array_length(p_data->'recordIds') then
    raise exception 'Daftar rekaman sumber kosong, ganda, atau tidak valid' using errcode = '22023'; end if;
  select array_agg(substr(e, 6)::integer order by n) into v_ids from jsonb_array_elements_text(p_data->'recordIds') with ordinality x(e, n);
  select jsonb_agg(h.data || jsonb_build_object('id', 'SESI-' || s.sesi_id, 'surveyType', v_survei, 'state', h.status) order by x.n),
      jsonb_agg(jsonb_build_object('sesi_id', s.sesi_id, 'versi', h.versi) order by x.n), count(*)
    into v_rekaman, v_sumber, v_n
    from unnest(v_ids) with ordinality x(id, n)
    join public.sesi_survei s on s.sesi_id = x.id and s.paket_id = p_paket_id
    join public.stage3_r28_harian h on h.sesi_id = s.sesi_id and h.status = 'Tercatat'
    join public.tim_survei t on t.tim_id = s.tim_id
    join public.jenis_survei j on j.jenis_survei_id = t.jenis_survei_id and j.kode = v_kode;
  if v_n <> cardinality(v_ids) then
    raise exception 'Ada rekaman sumber yang tidak tersedia, bukan milik paket ini, atau belum Tercatat' using errcode = '22023'; end if;

  if v_lingkup is not null then
    v_satuan := case v_kode when 'IRI' then 'lajur-km' when 'LENDUTAN' then 'titik' when 'JEMBATAN' then 'jembatan'
      when 'LERENG' then 'lokasi' when 'LALU_LINTAS' then 'lokasi' else 'km' end;
    v_bulat := v_kode in ('LENDUTAN', 'JEMBATAN', 'LERENG', 'LALU_LINTAS');
    if btrim(coalesce(p_data->>'volume', '')) ~ c_angka then v_volume := replace(btrim(p_data->>'volume'), ',', '.')::numeric; end if;
    if (v_volume > 0 and (not v_bulat or v_volume = trunc(v_volume)) and lower(btrim(p_data->>'unit')) = v_satuan) is not true then
      raise exception 'Volume dan satuan penerimaan tidak sesuai jenis survei (satuan: %)', v_satuan using errcode = '22023'; end if;
    if v_kode = 'JEMBATAN' then
      v_volume := null;
      if btrim(coalesce(p_data->>'bridgeLength', '')) ~ c_angka then v_volume := replace(btrim(p_data->>'bridgeLength'), ',', '.')::numeric; end if;
      if (v_volume > 0) is not true then raise exception 'Total panjang jembatan diterima (m) wajib dicatat' using errcode = '22023'; end if;
    end if;
    select t.data into v_terima from public.stage6_r28_penerimaan t where t.paket_id = p_paket_id;
    if exists (select 1 from unnest(case when v_lingkup = 'final' then array['T1','T2','T3','T4'] else array[v_lingkup] end) k
        where (coalesce(v_terima->'partialReceipts', '[]') ? ('BA penerimaan ' || k)) is not true) then
      raise exception 'Referensi penerimaan parsial belum tercatat pada Tahap 6' using errcode = '55000'; end if;
    if v_lingkup <> 'T1' and exists (select 1 from public.koreksi_r28 k where k.paket_id = p_paket_id and k.data->>'status' <> 'Ditutup') then
      raise exception 'Kasus tindakan perbaikan masih terbuka' using errcode = '55000'; end if;
    if v_lingkup in ('T3', 'T4', 'final') and (
        (select s.data->>'validationStatus' from public.stage4_r28_penyerahan s where s.paket_id = p_paket_id) is distinct from 'VALID'
        or (select count(*) from public.stage5_r28_audit a where a.paket_id = p_paket_id and a.data->>'status' = 'Lulus'
              and coalesce(a.data->>'requiresReview', 'false') <> 'true') <> 3) then
      raise exception 'Penyerahan belum VALID atau Audit Tingkat 1-3 belum berlaku' using errcode = '55000'; end if;
    if v_lingkup in ('T4', 'final') and coalesce(v_terima->>'finalReport', 'false') <> 'true' then
      raise exception 'Laporan akhir belum dicatat' using errcode = '55000'; end if;
  end if;

  v_kunci := p_paket_id || ':' || (p_data->>'kind') || ':0:' || v_survei || ':1:' || coalesce('receipt-' || v_lingkup, 'activity-' || v_kegiatan);
  select coalesce(max(b.revisi), 0) into v_n from public.bukti_ba_r28 b where b.paket_id = p_paket_id and b.kunci = v_kunci;
  if p_versi is distinct from v_n then
    raise exception 'Bukti kegiatan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  if (v_n > 0) <> (btrim(coalesce(p_data->>'correctionReason', '')) <> '') then
    raise exception '%', case when v_n > 0 then 'Koreksi bukti wajib mencantumkan alasan' else 'Belum ada bukti untuk dikoreksi' end using errcode = '22023'; end if;

  insert into public.bukti_ba_r28(paket_id, kunci, revisi, data, dicatat_oleh, dicatat_pada)
  values (p_paket_id, v_kunci, v_n + 1,
    (p_data - 'kind' - 'survey' - 'activityRef' - 'acceptanceScope' - 'correctionReason')
      || jsonb_build_object(
        'identity', jsonb_strip_nulls(jsonb_build_object('packageId', p_paket_id::text, 'kind', p_data->>'kind', 'period', 0,
          'survey', v_survei, 'auditLevel', 1, 'acceptanceScope', v_lingkup, 'activityRef', v_kegiatan)),
        'volume', coalesce(p_data->>'volume', ''), 'unit', coalesce(p_data->>'unit', ''),
        'records', v_rekaman, 'sumber', v_sumber, 'actor', 'PIC Balai / Pengguna Jasa',
        'recordedAt', to_char(v_waktu at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      || case when v_n > 0 then jsonb_build_object('supersedesRevision', v_n, 'correctionReason', btrim(p_data->>'correctionReason')) else '{}'::jsonb end,
    v_actor, v_waktu)
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'bukti_ba_r28', v_row.bukti_id::text, 'CATAT_BUKTI_BA_R28', null, to_jsonb(v_row), localtimestamp);
  return jsonb_build_object('kunci', v_row.kunci, 'revisi', v_row.revisi, 'data', v_row.data);
end $$;

-- 2. Termin dan laporan akhir setelah diterima ----------------------------------------------------------
create function app_private.r28_jaga_termin() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  -- Kedalaman > 1: pengosongan otomatis saat kasus ditutup (reset_tahap_setelah_koreksi_r28), bukan isian pengguna.
  if pg_trigger_depth() = 1 and new.data is distinct from old.data
     and exists (select 1 from public.paket_kontrak p where p.paket_id = new.paket_id and p.created_by = new.diubah_oleh) then
    perform app_private.assert_isian_penyedia_terbuka(new.paket_id); end if;
  return new;
end $$;
create trigger r28_jaga_termin before update of data on public.stage6_r28_penerimaan
  for each row execute function app_private.r28_jaga_termin();

-- 3. Versi tautan lampiran ------------------------------------------------------------------------------
alter table public.tautan_lampiran_r28 add column versi integer not null default 1;
create function app_private.r28_versi_tautan() returns trigger
language plpgsql set search_path to '' as $$ begin new.versi := old.versi + 1; return new; end $$;
create trigger r28_versi_tautan before update on public.tautan_lampiran_r28
  for each row execute function app_private.r28_versi_tautan();

-- Bentuk lama (tanpa versi) tetap ada untuk layar sekarang. Bentuk ini menolak versi basi; 0 = tautan baru.
create function public.simpan_tautan_lampiran_r28(p_paket_id integer, p_lingkup text, p_data jsonb, p_versi integer) returns integer
language plpgsql security definer set search_path to '' as $$
declare v_versi integer;
begin
  perform app_private.penulis_lampiran_r28(p_paket_id);
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  select t.versi into v_versi from public.tautan_lampiran_r28 t where t.paket_id = p_paket_id and t.lingkup = p_lingkup for update;
  if coalesce(v_versi, 0) is distinct from p_versi then
    raise exception 'Keterangan lampiran telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  perform public.simpan_tautan_lampiran_r28(p_paket_id, p_lingkup, p_data);
  return coalesce(v_versi, 0) + 1;
end $$;

create or replace function public.baca_lampiran_r28(p_paket_id integer) returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
declare v_user integer;
begin
  perform app_private.assert_survei_read(p_paket_id);
  select u.pengguna_id into v_user from public.pengguna u where u.auth_user_id = auth.uid();
  return jsonb_build_object(
    'lampiran', coalesce((select jsonb_agg(jsonb_build_object(
        'kunci', l.kunci, 'nama_file', l.nama_file, 'mime', l.mime, 'ukuran', l.ukuran, 'sha256', l.sha256,
        'diunggah_pada', l.diunggah_pada, 'milik_saya', l.diunggah_oleh = v_user) order by l.diunggah_pada)
      from public.lampiran_r28 l where l.paket_id = p_paket_id and l.dihapus_pada is null), '[]'::jsonb),
    'tautan', coalesce((select jsonb_agg(jsonb_build_object('lingkup', t.lingkup, 'data', t.data, 'versi', t.versi) order by t.lingkup)
      from public.tautan_lampiran_r28 t where t.paket_id = p_paket_id), '[]'::jsonb));
end $function$;

-- 4. Metode PCI ---------------------------------------------------------------------------------------
-- Diperiksa saat Penyedia mengajukan dan saat PIC menyetujui. Paket lama tanpa catatan metode tidak ditolak.
create function app_private.r28_jaga_metode_pci() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_kalibrasi text; v_uji text;
begin
  if new.status not in ('DIAJUKAN', 'DISETUJUI') then return new; end if;
  select s.jawaban_form->>'__jala_pci_calibration_method_v1', case when p.hasil->>'pciManual' = 'false' then 'ai' else 'manual' end
    into v_kalibrasi, v_uji
    from public.jenis_survei j
    join public.stage1_r28_survei s on s.jenis_survei_id = j.jenis_survei_id and s.paket_id = new.paket_id
    join public.stage2_r28_produksi p on p.jenis_survei_id = j.jenis_survei_id and p.paket_id = new.paket_id
    where j.kode = 'PCI';
  if v_kalibrasi in ('manual', 'ai') and v_kalibrasi <> v_uji then
    raise exception 'Metode PCI pada uji produksi (%) berbeda dengan metode kalibrasi Tahap 1 (%)', v_uji, v_kalibrasi using errcode = '55000'; end if;
  return new;
end $$;
create trigger r28_jaga_metode_pci before insert or update of status on public.stage2_r28_pengajuan
  for each row execute function app_private.r28_jaga_metode_pci();

revoke all on function public.baca_bukti_ba_r28(integer), public.simpan_bukti_ba_r28(integer, integer, jsonb),
  public.simpan_tautan_lampiran_r28(integer, text, jsonb, integer), app_private.r28_jaga_termin(), app_private.r28_versi_tautan(),
  app_private.r28_jaga_metode_pci() from public, anon, authenticated;
grant execute on function public.baca_bukti_ba_r28(integer), public.simpan_bukti_ba_r28(integer, integer, jsonb),
  public.simpan_tautan_lampiran_r28(integer, text, jsonb, integer) to authenticated;
commit;
notify pgrst, 'reload schema';
