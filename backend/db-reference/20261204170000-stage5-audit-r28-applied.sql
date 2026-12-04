-- APPLIED 2026-12-04 as migration stage5_audit_r28 (project vnvknmwcidberkjwtqjx). Tahap 5 R28 "Audit tingkat 1-3":
--   * stage5_r28_audit: one row per package and audit level with the R28 AuditLevel object (data) and the answers of the
--     R28 audit source forms of that level, keyed "<survey>:audit".
--   * simpan_audit_r28 saves one level. Role rules:
--       Tingkat 1: Penyedia (internal audit). Tingkat 2: PIC Balai. Tingkat 3 (Direktorat) is not wired yet.
--       Penyedia may also answer the open clarification of Tingkat 2 (only the response of the last request).
--       PIC may append clarification requests; existing ones never change.
--   * Not wired: status Ditolak (opens correction cases) and Tingkat 3.
--   * Start rules: Tingkat 1 needs Tahap 2 effective and the Tahap 4 raw/cleaned data references; Tingkat 2 needs
--     Tingkat 1 Lulus (not under review) and a handover reference in Tahap 4. Lulus needs samples and a BA number.
--   * A later level that has started is marked for review (requiresReview) by the server when an earlier level is
--     re-sampled or a passed decision changes, and when Tahap 4 data, handover reference or staged review change.
--   * simpan_penyerahan_r28 (Tahap 4) now allows the readiness confirmation and the handover reference once
--     Tingkat 1 is Lulus and not under review.
-- Tables are reachable only through the security-definer RPCs below (RLS on, no policies, no grants).

create table public.stage5_r28_audit (
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  tingkat smallint not null check (tingkat between 1 and 3),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 1048576),
  jawaban jsonb not null default '{}' check (jsonb_typeof(jawaban) = 'object' and pg_column_size(jawaban) <= 262144),
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (paket_id, tingkat)
);
create index stage5_r28_audit_pengubah_idx on public.stage5_r28_audit(diubah_oleh);
alter table public.stage5_r28_audit enable row level security;
revoke all on public.stage5_r28_audit from public, anon, authenticated;

create function app_private.baca_audit_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return jsonb_build_object('tingkat', coalesce((select jsonb_agg(jsonb_build_object('tingkat', a.tingkat, 'data', a.data,
    'jawaban', a.jawaban, 'versi', a.versi) order by a.tingkat) from public.stage5_r28_audit a where a.paket_id = p_paket_id), '[]'::jsonb));
end $$;

-- Marks every started level >= p_from for review (server-side propagation; never called from the API).
create function app_private.tandai_audit_r28(p_paket_id integer, p_from smallint, p_reason text, p_actor integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old public.stage5_r28_audit; v_new public.stage5_r28_audit;
begin
  for v_old in select * from public.stage5_r28_audit a where a.paket_id = p_paket_id and a.tingkat >= p_from
      and coalesce(a.data->>'status', 'Belum Dimulai') <> 'Belum Dimulai'
      and (coalesce((a.data->>'requiresReview')::boolean, false) is not true or a.data->>'reviewReason' is distinct from p_reason)
      for update loop
    update public.stage5_r28_audit a set data = a.data || jsonb_build_object('requiresReview', true, 'reviewReason', p_reason),
      versi = a.versi + 1, diubah_oleh = p_actor, updated_at = clock_timestamp()
      where a.paket_id = v_old.paket_id and a.tingkat = v_old.tingkat returning * into v_new;
    insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
    values (p_actor, 'stage5_r28_audit', p_paket_id || ':' || v_old.tingkat, 'TANDAI_AUDIT_R28', to_jsonb(v_old), to_jsonb(v_new), localtimestamp);
  end loop;
end $$;
revoke all on function app_private.tandai_audit_r28(integer, smallint, text, integer) from public, anon, authenticated;

create function app_private.simpan_audit_r28(p_paket_id integer, p_tingkat integer, p_expected_version integer, p_data jsonb, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_pic boolean; v_row public.stage5_r28_audit; v_old public.stage5_r28_audit; v_old_data jsonb;
  v_key text; v_types text[]; v_submission jsonb; v_first jsonb; v_old_c jsonb; v_new_c jsonb; v_n integer; v_last jsonb;
  v_response boolean := false; v_status text;
  c_keys constant text[] := array['clarifications','requiresReview','reviewReason','history','level','status','sampleIds',
    'sampleUnits','samplingCoverage','samplingBasisReference','decisionNote','baNumber','bridgeTrustScore','reviewChecks','bridgeTrustReference'];
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  begin
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider'); v_pic := false;
  exception when insufficient_privilege or no_data_found then
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic'); v_pic := true;
  end;
  if p_tingkat = 3 or p_tingkat is null or p_tingkat not between 1 and 3 then
    raise exception 'Audit Tingkat 3 (Direktorat) belum tersambung ke server' using errcode = '42501'; end if;
  if coalesce((app_private.baca_produksi_r28(p_paket_id)->'pengajuan'->>'efektif')::boolean, false) is not true then
    raise exception 'Validasi produksi (Tahap 2) belum disetujui atau perlu diperiksa ulang' using errcode = '55000'; end if;

  -- Shape: whitelisted AuditLevel keys of this level; answers per surveyed type.
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 1048576
     or p_jawaban is null or jsonb_typeof(p_jawaban) <> 'object' or pg_column_size(p_jawaban) > 262144 then
    raise exception 'Data audit tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_data) loop
    if not v_key = any(c_keys) then raise exception 'Isian audit tidak dikenal: %', v_key using errcode = '22023'; end if;
  end loop;
  select array_agg(j.kode) into v_types from public.paket_survei_kontrak ps join public.jenis_survei j using (jenis_survei_id)
    where ps.paket_id = p_paket_id;
  for v_key in select jsonb_object_keys(p_jawaban) loop
    if split_part(v_key, ':', 2) <> 'audit' or not upper(replace(split_part(v_key, ':', 1), ' ', '_')) = any(coalesce(v_types, '{}'))
       or jsonb_typeof(p_jawaban->v_key) <> 'object'
       or exists (select 1 from jsonb_each(p_jawaban->v_key) e where jsonb_typeof(e.value) <> 'string') then
      raise exception 'Jawaban checklist audit tidak valid: %', v_key using errcode = '22023'; end if;
  end loop;
  v_status := coalesce(p_data->>'status', '');
  if (p_data->>'level') is distinct from p_tingkat::text
     or v_status not in ('Belum Dimulai', 'Dalam Review', 'Klarifikasi', 'Lulus', 'Ditolak')
     or jsonb_typeof(p_data->'sampleIds') is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_data->'sampleIds') e where jsonb_typeof(e) <> 'string')
     or (p_data ? 'sampleUnits' and (jsonb_typeof(p_data->'sampleUnits') <> 'array'
       or exists (select 1 from jsonb_array_elements(p_data->'sampleUnits') e where jsonb_typeof(e) <> 'object'
         or jsonb_typeof(e->'id') is distinct from 'string'
         or coalesce(e->>'reviewStatus', 'Belum Diperiksa') not in ('Belum Diperiksa', 'Valid', 'Tidak Valid'))))
     or exists (select 1 from unnest(array['decisionNote','baNumber','reviewReason','samplingBasisReference','bridgeTrustReference']) k
       where p_data ? k and (jsonb_typeof(p_data->k) <> 'string' or length(p_data->>k) > 4000))
     or jsonb_typeof(p_data->'decisionNote') is distinct from 'string' or jsonb_typeof(p_data->'baNumber') is distinct from 'string'
     or jsonb_typeof(p_data->'bridgeTrustScore') is distinct from 'number'
     or (p_data ? 'requiresReview' and jsonb_typeof(p_data->'requiresReview') <> 'boolean')
     or (p_data ? 'reviewChecks' and (jsonb_typeof(p_data->'reviewChecks') <> 'object'
       or exists (select 1 from jsonb_each(p_data->'reviewChecks') e where jsonb_typeof(e.value) <> 'boolean')))
     or (p_data ? 'samplingCoverage' and jsonb_typeof(p_data->'samplingCoverage') <> 'object')
     or (p_data ? 'history' and jsonb_typeof(p_data->'history') <> 'array')
     or (p_data ? 'clarifications' and (jsonb_typeof(p_data->'clarifications') <> 'array'
       or exists (select 1 from jsonb_array_elements(p_data->'clarifications') e where jsonb_typeof(e) <> 'object'
         or jsonb_typeof(e->'id') is distinct from 'string' or jsonb_typeof(e->'requestedAt') is distinct from 'string'
         or coalesce(btrim(e->>'note'), '') = ''))) then
    raise exception 'Bentuk isian audit tidak valid' using errcode = '22023'; end if;
  if v_status = 'Ditolak' then
    raise exception 'Penolakan audit membuka kasus koreksi dan belum tersambung ke server' using errcode = '55000'; end if;

  select * into v_old from public.stage5_r28_audit a where a.paket_id = p_paket_id and a.tingkat = p_tingkat for update;
  if coalesce(v_old.versi, 0) <> coalesce(p_expected_version, -1) then
    raise exception 'Data audit telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old_data := coalesce(v_old.data, '{}'::jsonb);
  v_old_c := coalesce(v_old_data->'clarifications', '[]'::jsonb);
  v_new_c := coalesce(p_data->'clarifications', '[]'::jsonb);
  v_n := jsonb_array_length(v_new_c);

  if p_tingkat = 2 and not v_pic then
    -- Penyedia answers the open clarification of Tingkat 2: only the response of the last request may change.
    v_last := v_new_c->(v_n - 1);
    if v_old_data->>'status' is distinct from 'Klarifikasi' or v_n = 0 or v_n <> jsonb_array_length(v_old_c)
       or (v_old_c->(v_n - 1)) ? 'response'
       or (p_data - 'clarifications') is distinct from (v_old_data - 'clarifications')
       or (v_new_c - (v_n - 1)) is distinct from (v_old_c - (v_n - 1))
       or (v_last - 'response') is distinct from (v_old_c->(v_n - 1))
       or p_jawaban is distinct from coalesce(v_old.jawaban, '{}'::jsonb)
       or jsonb_typeof(v_last->'response') is distinct from 'object'
       or exists (select 1 from jsonb_object_keys(v_last->'response') k where k not in ('note', 'reference', 'respondedAt', 'actor'))
       or coalesce(btrim(v_last->'response'->>'note'), '') = '' or coalesce(btrim(v_last->'response'->>'reference'), '') = ''
       or v_last->'response'->>'actor' is distinct from 'Penyedia Jasa / Ketua Tim'
       or jsonb_typeof(v_last->'response'->'respondedAt') is distinct from 'string'
       or v_last->'response'->>'respondedAt' < v_last->>'requestedAt' then
      raise exception 'Penyedia hanya dapat menanggapi permintaan klarifikasi Audit Tingkat 2 yang terbuka' using errcode = '42501'; end if;
    v_response := true;
  elsif (p_tingkat = 1 and v_pic) or (p_tingkat = 2 and not v_pic) then
    raise exception 'Audit Tingkat % bukan kewenangan peran aktif', p_tingkat using errcode = '42501';
  else
    -- Auditor: earlier clarification requests (and their responses) never change; new requests carry no response.
    if v_n < jsonb_array_length(v_old_c)
       or exists (select 1 from generate_series(0, jsonb_array_length(v_old_c) - 1) i where (v_new_c->i) is distinct from (v_old_c->i))
       or exists (select 1 from generate_series(jsonb_array_length(v_old_c), v_n - 1) i where (v_new_c->i) ? 'response') then
      raise exception 'Riwayat klarifikasi audit tidak dapat diubah' using errcode = '42501'; end if;
    if p_tingkat = 1 and v_n > 0 then raise exception 'Audit Tingkat 1 tidak memakai permintaan klarifikasi' using errcode = '22023'; end if;

    -- Start rules.
    v_submission := coalesce((select s.data from public.stage4_r28_penyerahan s where s.paket_id = p_paket_id), '{}'::jsonb);
    if v_status <> 'Belum Dimulai' then
      if coalesce(btrim(v_submission->>'rawFileName'), '') = '' or coalesce(btrim(v_submission->>'cleanedFileName'), '') = '' then
        raise exception 'Audit menunggu paket data Tahap 4 lengkap' using errcode = '55000'; end if;
      if p_tingkat = 2 then
        select a.data into v_first from public.stage5_r28_audit a where a.paket_id = p_paket_id and a.tingkat = 1;
        if v_first->>'status' is distinct from 'Lulus' or coalesce((v_first->>'requiresReview')::boolean, false) then
          raise exception 'Audit Tingkat 2 menunggu Audit Tingkat 1 lulus' using errcode = '55000'; end if;
        if coalesce(btrim(v_submission->>'reviewHandoverReference'), '') = '' then
          raise exception 'Audit Tingkat 2 menunggu referensi penyerahan pemeriksaan dari Tahap 4' using errcode = '55000'; end if;
      end if;
    end if;
    if v_status = 'Lulus' and (coalesce(btrim(p_data->>'baNumber'), '') = ''
       or (jsonb_array_length(p_data->'sampleIds') = 0 and coalesce(jsonb_array_length(p_data->'sampleUnits'), 0) = 0)) then
      raise exception 'Audit memerlukan sampel dan nomor BA sebelum dinyatakan lulus' using errcode = '22023'; end if;
  end if;

  insert into public.stage5_r28_audit as a(paket_id, tingkat, data, jawaban, diubah_oleh)
  values (p_paket_id, p_tingkat, p_data, p_jawaban, v_actor)
  on conflict (paket_id, tingkat) do update set data = excluded.data, jawaban = excluded.jawaban, versi = a.versi + 1,
    diubah_oleh = excluded.diubah_oleh, updated_at = clock_timestamp()
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage5_r28_audit', p_paket_id || ':' || p_tingkat,
    case when v_response then 'TANGGAPAN_KLARIFIKASI_R28' else 'SIMPAN_AUDIT_R28' end, to_jsonb(v_old), to_jsonb(v_row), localtimestamp);
  -- A re-sampled level or a changed passed decision puts the later started levels under review.
  if not v_response and (v_old_data->>'status' = 'Lulus' or (v_old_data->'sampleUnits') is distinct from (p_data->'sampleUnits')) then
    perform app_private.tandai_audit_r28(p_paket_id, (p_tingkat + 1)::smallint,
      'Audit tingkat ' || p_tingkat || ' berubah; periksa kembali keterkaitan keputusan.', v_actor);
  end if;
  return app_private.baca_audit_r28(p_paket_id);
end $$;

revoke all on function app_private.baca_audit_r28(integer), app_private.simpan_audit_r28(integer,integer,integer,jsonb,jsonb) from public, anon;
grant execute on function app_private.baca_audit_r28(integer), app_private.simpan_audit_r28(integer,integer,integer,jsonb,jsonb) to authenticated;

create function public.baca_audit_r28(p_paket_id integer)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_audit_r28(p_paket_id); $$;
create function public.simpan_audit_r28(p_paket_id integer, p_tingkat integer, p_expected_version integer, p_data jsonb, p_jawaban jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_audit_r28(p_paket_id, p_tingkat, p_expected_version, p_data, p_jawaban); $$;
revoke all on function public.baca_audit_r28(integer), public.simpan_audit_r28(integer,integer,integer,jsonb,jsonb) from public, anon;
grant execute on function public.baca_audit_r28(integer), public.simpan_audit_r28(integer,integer,integer,jsonb,jsonb) to authenticated;

-- Tahap 4: readiness confirmation and handover reference need Tingkat 1 Lulus; Tahap 4 changes mark audits for review.
create or replace function app_private.simpan_penyerahan_r28(p_paket_id integer, p_expected_version integer, p_data jsonb, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_pic boolean; v_row public.stage4_r28_penyerahan; v_old jsonb; v_old_data jsonb; v_old_jawaban jsonb;
  v_key text; v_types text[]; v_changed text[]; v_allowed text[]; v_review record; v_first jsonb; v_audit1_passed boolean;
  c_keys constant text[] := array['routeChanged','routeLengthDeviation','geometryFormat','topologyErrors','stationingConsistent',
    'rawSeparated','cleanedSeparated','rniValidatedDate','rawFileName','cleanedFileName','videoLink','requiredDocuments',
    'targetSystems','validationStatus','validationMessage','localReadinessConfirmed','reviewHandoverReference','stagedReviews',
    'coordinatesBoundToLrs','formatGlossaryCompliant'];
  c_provider_keys constant text[] := array['routeChanged','routeLengthDeviation','geometryFormat','topologyErrors',
    'stationingConsistent','rawSeparated','cleanedSeparated','rniValidatedDate','rawFileName','cleanedFileName','videoLink',
    'requiredDocuments','targetSystems','validationStatus','validationMessage','localReadinessConfirmed',
    'reviewHandoverReference','coordinatesBoundToLrs','formatGlossaryCompliant'];
  c_technical_keys constant text[] := array['rawFileName','cleanedFileName','geometryFormat','topologyErrors','stationingConsistent',
    'coordinatesBoundToLrs','routeChanged','routeLengthDeviation'];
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

  -- Readiness confirmation and a (new) handover reference need Audit Tingkat 1 passed and not under review.
  select a.data into v_first from public.stage5_r28_audit a where a.paket_id = p_paket_id and a.tingkat = 1;
  v_audit1_passed := v_first->>'status' = 'Lulus' and not coalesce((v_first->>'requiresReview')::boolean, false);
  if ('localReadinessConfirmed' = any(v_changed) and coalesce((p_data->>'localReadinessConfirmed')::boolean, false))
     or ('reviewHandoverReference' = any(v_changed) and coalesce(btrim(p_data->>'reviewHandoverReference'), '') <> '') then
    if not coalesce(v_audit1_passed, false) then
      raise exception 'Kesiapan dan referensi penyerahan menunggu Audit Tingkat 1 lulus' using errcode = '55000'; end if;
  end if;

  insert into public.stage4_r28_penyerahan as s(paket_id, data, jawaban, diubah_oleh)
  values (p_paket_id, p_data, p_jawaban, v_actor)
  on conflict (paket_id) do update set data = excluded.data, jawaban = excluded.jawaban, versi = s.versi + 1,
    diubah_oleh = excluded.diubah_oleh, updated_at = clock_timestamp()
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage4_r28_penyerahan', p_paket_id::text, case when v_pic then 'REVIEW_BERTAHAP_R28' else 'SIMPAN_PENYERAHAN_R28' end,
    v_old, to_jsonb(v_row), localtimestamp);
  -- Same invalidation as R28 applySubmissionEdit: technical data -> every started audit; staged review or handover -> Tingkat 2-3.
  if v_changed && c_technical_keys then
    perform app_private.tandai_audit_r28(p_paket_id, 1::smallint, 'Data teknis Tahap 4 berubah; tinjau cakupan audit terkait.', v_actor);
  elsif 'stagedReviews' = any(v_changed) then
    perform app_private.tandai_audit_r28(p_paket_id, 2::smallint, 'V&V bertahap berubah; tinjau ulang audit.', v_actor);
  elsif 'reviewHandoverReference' = any(v_changed) then
    perform app_private.tandai_audit_r28(p_paket_id, 2::smallint, 'Referensi penyerahan pemeriksaan berubah; tinjau ulang audit.', v_actor);
  end if;
  return app_private.baca_penyerahan_r28(p_paket_id);
end $$;
