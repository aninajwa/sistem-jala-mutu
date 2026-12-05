-- Audit Ditolak opens its correction case (Task 5, plan 2026-12-05-koreksi-r28).
-- simpan_audit_r28 accepts status Ditolak from the level's auditor when a decision note is given and koreksi_r28 holds a
-- case of this package with blockedStage = 'Audit tingkat N' that is not Ditutup. Everything else is unchanged.
-- shortcut: Tahap 6 acceptance already saved is not reset here (R28 resets finalReport/finalAcceptance/T3/T4);
-- simpan_penerimaan_r28 already refuses new acceptance until Audit 3 is Lulus and not under review.

create or replace function app_private.simpan_audit_r28(p_paket_id integer, p_tingkat integer, p_expected_version integer, p_data jsonb, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_pic boolean; v_row public.stage5_r28_audit; v_old public.stage5_r28_audit; v_old_data jsonb;
  v_key text; v_types text[]; v_submission jsonb; v_first jsonb; v_old_c jsonb; v_new_c jsonb; v_n integer; v_last jsonb;
  v_response boolean := false; v_status text; v_role text; v_peran text[];
  c_keys constant text[] := array['clarifications','requiresReview','reviewReason','history','level','status','sampleIds',
    'sampleUnits','samplingCoverage','samplingBasisReference','decisionNote','baNumber','bridgeTrustScore','reviewChecks','bridgeTrustReference'];
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  -- Penyedia (package owner), PIC Balai of the package, or Direktorat (Tingkat 3).
  begin
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider'); v_role := 'provider';
  exception when insufficient_privilege or no_data_found then
    begin
      v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic'); v_role := 'pic';
    exception when insufficient_privilege or no_data_found then
      select o_pengguna_id, o_peran into v_actor, v_peran from app_private.akses_catatan_konteks(p_paket_id);
      if v_actor is null or not ('direktorat' = any(coalesce(v_peran, '{}'))) then
        raise exception 'Audit hanya untuk Penyedia, PIC Balai atau Direktorat paket' using errcode = '42501'; end if;
      v_role := 'direktorat';
    end;
  end;
  v_pic := v_role = 'pic';
  if p_tingkat is null or p_tingkat not between 1 and 3 then
    raise exception 'Tingkat audit tidak valid' using errcode = '22023'; end if;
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
  -- A rejection is saved after the correction case it opens (R28 applyAuditRejection): it needs the decision note and
  -- an open koreksi_r28 case blocked at this level. Who may reject is the level's auditor (role rules below).
  if v_status = 'Ditolak' and (coalesce(btrim(p_data->>'decisionNote'), '') = ''
     or not exists (select 1 from public.koreksi_r28 k where k.paket_id = p_paket_id
       and k.data->>'blockedStage' = 'Audit tingkat ' || p_tingkat and k.data->>'status' is distinct from 'Ditutup')) then
    raise exception 'Penolakan Audit Tingkat % memerlukan catatan keputusan dan kasus koreksi terbuka', p_tingkat using errcode = '55000'; end if;

  select * into v_old from public.stage5_r28_audit a where a.paket_id = p_paket_id and a.tingkat = p_tingkat for update;
  if coalesce(v_old.versi, 0) <> coalesce(p_expected_version, -1) then
    raise exception 'Data audit telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old_data := coalesce(v_old.data, '{}'::jsonb);
  v_old_c := coalesce(v_old_data->'clarifications', '[]'::jsonb);
  v_new_c := coalesce(p_data->'clarifications', '[]'::jsonb);
  v_n := jsonb_array_length(v_new_c);

  if p_tingkat in (2, 3) and v_role = 'provider' then
    -- Penyedia answers the open clarification of Tingkat 2 or 3: only the response of the last request may change.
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
      raise exception 'Penyedia hanya dapat menanggapi permintaan klarifikasi Audit Tingkat % yang terbuka', p_tingkat using errcode = '42501'; end if;
    v_response := true;
  elsif (p_tingkat = 1 and v_role <> 'provider') or (p_tingkat = 2 and v_role <> 'pic') or (p_tingkat = 3 and v_role <> 'direktorat') then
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
      if p_tingkat = 3 then
        select a.data into v_first from public.stage5_r28_audit a where a.paket_id = p_paket_id and a.tingkat = 2;
        if v_first->>'status' is distinct from 'Lulus' or coalesce((v_first->>'requiresReview')::boolean, false) then
          raise exception 'Audit Tingkat 3 menunggu Audit Tingkat 2 lulus' using errcode = '55000'; end if;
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
