-- APPLIED 2026-12-04 as migration stage4_penyerahan_r28 (project vnvknmwcidberkjwtqjx). Tahap 4 R28 "Penyiapan data & gerbang RNI/LRS":
--   * stage4_r28_penyerahan: one row per package with the R28 submission state (SubmissionState fields) and the answers
--     of the R28 "V&V bertahap" source forms, keyed "<survey>:staged".
--   * simpan_penyerahan_r28 saves it. Role rules:
--       Penyedia: data package references, LRS/RNI gate inputs, quality documents, handover reference.
--       PIC Balai: per-survey staged review (stagedReviews) and the staged source forms.
--       Either role may write only the reset values R28 applies on the other side (PIC review clears the handover
--       reference and readiness; Penyedia edits set validationStatus back to Draft).
--   * Never from the screen: validationStatus VALID (source system only) and the internal audit fields.
--     localReadinessConfirmed stays false until Audit Tingkat 1 (Tahap 5) is on the server.
--   * Not wired here: LRS correction cases and scoped "bukti kegiatan" evidence.
-- Tables are reachable only through the security-definer RPCs below (RLS on, no policies, no grants).

create table public.stage4_r28_penyerahan (
  paket_id integer primary key references public.paket_kontrak(paket_id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 65536),
  jawaban jsonb not null default '{}' check (jsonb_typeof(jawaban) = 'object' and pg_column_size(jawaban) <= 262144),
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp()
);
create index stage4_r28_penyerahan_pengubah_idx on public.stage4_r28_penyerahan(diubah_oleh);
alter table public.stage4_r28_penyerahan enable row level security;
revoke all on public.stage4_r28_penyerahan from public, anon, authenticated;

create function app_private.baca_penyerahan_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_row public.stage4_r28_penyerahan;
begin
  perform app_private.assert_survei_read(p_paket_id);
  select * into v_row from public.stage4_r28_penyerahan s where s.paket_id = p_paket_id;
  return jsonb_build_object('data', coalesce(v_row.data, '{}'::jsonb), 'jawaban', coalesce(v_row.jawaban, '{}'::jsonb),
    'versi', coalesce(v_row.versi, 0));
end $$;

create function app_private.simpan_penyerahan_r28(p_paket_id integer, p_expected_version integer, p_data jsonb, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_pic boolean; v_row public.stage4_r28_penyerahan; v_old jsonb; v_old_data jsonb; v_old_jawaban jsonb;
  v_key text; v_types text[]; v_changed text[]; v_allowed text[]; v_review record;
  c_keys constant text[] := array['routeChanged','routeLengthDeviation','geometryFormat','topologyErrors','stationingConsistent',
    'rawSeparated','cleanedSeparated','rniValidatedDate','rawFileName','cleanedFileName','videoLink','requiredDocuments',
    'targetSystems','validationStatus','validationMessage','localReadinessConfirmed','reviewHandoverReference','stagedReviews',
    'coordinatesBoundToLrs','formatGlossaryCompliant'];
  c_provider_keys constant text[] := array['routeChanged','routeLengthDeviation','geometryFormat','topologyErrors',
    'stationingConsistent','rawSeparated','cleanedSeparated','rniValidatedDate','rawFileName','cleanedFileName','videoLink',
    'requiredDocuments','targetSystems','validationStatus','validationMessage','localReadinessConfirmed',
    'reviewHandoverReference','coordinatesBoundToLrs','formatGlossaryCompliant'];
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  -- Penyedia (package owner) or PIC Balai of the package; anyone else is refused by both checks.
  begin
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider'); v_pic := false;
  exception when insufficient_privilege or no_data_found then
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic'); v_pic := true;
  end;
  if coalesce((app_private.baca_produksi_r28(p_paket_id)->'pengajuan'->>'efektif')::boolean, false) is not true then
    raise exception 'Validasi produksi (Tahap 2) belum disetujui atau perlu diperiksa ulang' using errcode = '55000'; end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 65536
     or p_jawaban is null or jsonb_typeof(p_jawaban) <> 'object' or pg_column_size(p_jawaban) > 262144 then
    raise exception 'Data penyerahan tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_data) loop
    if not v_key = any(c_keys) then raise exception 'Isian penyerahan tidak dikenal: %', v_key using errcode = '22023'; end if;
  end loop;
  select array_agg(j.kode) into v_types from public.paket_survei_kontrak ps join public.jenis_survei j using (jenis_survei_id)
    where ps.paket_id = p_paket_id;
  for v_key in select jsonb_object_keys(p_jawaban) loop
    if split_part(v_key, ':', 2) <> 'staged' or not upper(replace(split_part(v_key, ':', 1), ' ', '_')) = any(coalesce(v_types, '{}'))
       or jsonb_typeof(p_jawaban->v_key) <> 'object'
       or exists (select 1 from jsonb_each(p_jawaban->v_key) e where jsonb_typeof(e.value) <> 'string') then
      raise exception 'Jawaban V&V bertahap tidak valid: %', v_key using errcode = '22023'; end if;
  end loop;

  -- Field shapes (only the fields that are present; a missing field is the blank R28 value).
  if exists (select 1 from unnest(array['routeChanged','stationingConsistent','rawSeparated','cleanedSeparated',
        'localReadinessConfirmed','coordinatesBoundToLrs','formatGlossaryCompliant']) k
      where p_data ? k and jsonb_typeof(p_data->k) <> 'boolean')
     or exists (select 1 from unnest(array['routeLengthDeviation','topologyErrors']) k
      where p_data ? k and jsonb_typeof(p_data->k) <> 'number')
     or exists (select 1 from unnest(array['geometryFormat','rniValidatedDate','rawFileName','cleanedFileName','videoLink',
        'validationStatus','validationMessage','reviewHandoverReference']) k
      where p_data ? k and (jsonb_typeof(p_data->k) <> 'string' or length(p_data->>k) > 2000))
     or (p_data ? 'requiredDocuments' and (jsonb_typeof(p_data->'requiredDocuments') <> 'object'
       or exists (select 1 from jsonb_each(p_data->'requiredDocuments') e where jsonb_typeof(e.value) <> 'boolean')))
     or (p_data ? 'targetSystems' and (jsonb_typeof(p_data->'targetSystems') <> 'array'
       or exists (select 1 from jsonb_array_elements(p_data->'targetSystems') e where jsonb_typeof(e) <> 'string'))) then
    raise exception 'Bentuk isian penyerahan tidak valid' using errcode = '22023'; end if;
  if coalesce(p_data->>'geometryFormat', '') not in ('', 'SHP', 'GeoJSON') then
    raise exception 'Format geometri harus SHP atau GeoJSON' using errcode = '22023'; end if;
  if (p_data ? 'topologyErrors' and ((p_data->>'topologyErrors')::numeric < 0 or (p_data->>'topologyErrors')::numeric <> trunc((p_data->>'topologyErrors')::numeric)))
     or abs(coalesce((p_data->>'routeLengthDeviation')::numeric, 0)) > 1000000 then
    raise exception 'Angka gerbang RNI/LRS tidak valid' using errcode = '22023'; end if;
  if coalesce(p_data->>'rniValidatedDate', '') <> '' and (p_data->>'rniValidatedDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or (p_data->>'rniValidatedDate')::date > (now() at time zone 'Asia/Jakarta')::date) then
    raise exception 'Tanggal validasi RNI tidak valid atau di masa depan' using errcode = '22023'; end if;
  if coalesce(p_data->>'validationStatus', 'Draft') <> 'Draft' then
    raise exception 'Status VALID hanya berasal dari sistem sumber' using errcode = '42501'; end if;
  if coalesce((p_data->>'localReadinessConfirmed')::boolean, false) then
    raise exception 'Konfirmasi kesiapan menunggu Audit Tingkat 1 (Tahap 5) tersambung ke server' using errcode = '55000'; end if;
  if p_data ? 'stagedReviews' then
    if jsonb_typeof(p_data->'stagedReviews') <> 'object' then raise exception 'Review V&V bertahap tidak valid' using errcode = '22023'; end if;
    for v_review in select e.key, e.value from jsonb_each(p_data->'stagedReviews') e loop
      if not upper(replace(v_review.key, ' ', '_')) = any(coalesce(v_types, '{}')) or jsonb_typeof(v_review.value) <> 'object'
         or coalesce(v_review.value->>'decision', '') not in ('Belum Diperiksa', 'Sesuai', 'Temuan')
         or jsonb_typeof(v_review.value->'note') is distinct from 'string' or jsonb_typeof(v_review.value->'reviewedAt') is distinct from 'string'
         or (v_review.value->>'decision' = 'Temuan' and btrim(v_review.value->>'note') = '') then
        raise exception 'Review V&V bertahap % tidak valid', v_review.key using errcode = '22023'; end if;
    end loop;
  end if;

  select * into v_row from public.stage4_r28_penyerahan s where s.paket_id = p_paket_id for update;
  if coalesce(v_row.versi, 0) <> coalesce(p_expected_version, -1) then
    raise exception 'Data penyerahan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  v_old_data := coalesce(v_row.data, '{}'::jsonb);
  v_old_jawaban := coalesce(v_row.jawaban, '{}'::jsonb);
  select coalesce(array_agg(k), '{}') into v_changed from unnest(c_keys) k where (v_old_data->k) is distinct from (p_data->k);
  if v_pic then
    -- PIC: the staged review, plus the resets R28 applies when it changes (readiness and handover reference cleared).
    v_allowed := array['stagedReviews'] || array_remove(array[
      case when coalesce(p_data->>'reviewHandoverReference', '') = '' then 'reviewHandoverReference' end,
      case when not coalesce((p_data->>'localReadinessConfirmed')::boolean, false) then 'localReadinessConfirmed' end], null);
  else
    if p_jawaban is distinct from v_old_jawaban then
      raise exception 'Form V&V bertahap diisi oleh PIC Balai' using errcode = '42501'; end if;
    v_allowed := c_provider_keys;
  end if;
  if not v_changed <@ v_allowed then
    raise exception 'Peran aktif tidak berwenang mengubah: %', array_to_string(array(select unnest(v_changed) except select unnest(v_allowed)), ', ')
      using errcode = '42501'; end if;

  insert into public.stage4_r28_penyerahan as s(paket_id, data, jawaban, diubah_oleh)
  values (p_paket_id, p_data, p_jawaban, v_actor)
  on conflict (paket_id) do update set data = excluded.data, jawaban = excluded.jawaban, versi = s.versi + 1,
    diubah_oleh = excluded.diubah_oleh, updated_at = clock_timestamp()
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage4_r28_penyerahan', p_paket_id::text, case when v_pic then 'REVIEW_BERTAHAP_R28' else 'SIMPAN_PENYERAHAN_R28' end,
    v_old, to_jsonb(v_row), localtimestamp);
  return app_private.baca_penyerahan_r28(p_paket_id);
end $$;

revoke all on function app_private.baca_penyerahan_r28(integer), app_private.simpan_penyerahan_r28(integer,integer,jsonb,jsonb) from public, anon;
grant execute on function app_private.baca_penyerahan_r28(integer), app_private.simpan_penyerahan_r28(integer,integer,jsonb,jsonb) to authenticated;

create function public.baca_penyerahan_r28(p_paket_id integer)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_penyerahan_r28(p_paket_id); $$;
create function public.simpan_penyerahan_r28(p_paket_id integer, p_expected_version integer, p_data jsonb, p_jawaban jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_penyerahan_r28(p_paket_id, p_expected_version, p_data, p_jawaban); $$;
revoke all on function public.baca_penyerahan_r28(integer), public.simpan_penyerahan_r28(integer,integer,jsonb,jsonb) from public, anon;
grant execute on function public.baca_penyerahan_r28(integer), public.simpan_penyerahan_r28(integer,integer,jsonb,jsonb) to authenticated;
