-- APPLIED 2026-12-04 as migration stage3b_verval_r28_reset (project vnvknmwcidberkjwtqjx). Tahap 3B R28 fix: the Penyedia may reset the Balai review.
-- R28 applyCycleEdit clears the Balai review whenever the Penyedia changes technical data (userReview -> 'Belum Diperiksa',
-- reviewPendingTypes -> affected surveys, bridge/final validation -> false, certificateId -> ''). The first version only
-- allowed that on submission, so the first protocol save was refused (403). The Penyedia may now write exactly these
-- reset values while the period is BERJALAN or PERLU_PERBAIKAN; any other Balai value stays PIC-only.
-- Only simpan_verval_r28 changes (create or replace, same signature; grants are kept).

create or replace function app_private.simpan_verval_r28(
  p_paket_id integer, p_periode integer, p_expected_version integer, p_siklus jsonb, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_pic boolean; v_jadwal public.stage3b_r28_jadwal; v_row public.stage3b_r28_periode;
  v_old jsonb; v_old_siklus jsonb; v_old_jawaban jsonb; v_status text; v_key text; v_changed text[]; v_allowed text[];
  v_start date; v_end date; v_types text[]; v_type text; v_submit boolean; v_resubmit boolean; v_ba boolean; v_aksi text;
  v_pci numeric; v_pci_limit numeric;
  c_cycle_keys constant text[] := array['submittedRecordIds','providerResubmissionRequired','reviewPendingTypes','surveyReviews',
    'requiresReview','reviewReason','lastCompletedDate','selectedTypes','periodCompleted','heldRecordIds','checkedProtocols',
    'iriCoefficientVariation','pciAiStandardDeviation','pciManualMaxDifferencePercent','reRatingStatus','consistency',
    'bridgeFieldValidation','finalPeriodValidation','certificateId','userReview','userReviewNote','bridgeValidatedPercent',
    'bridgeValidatedSampleIds','bridgeValidationReport','finalValidationLocation','finalToolUnchanged','affectedTool'];
  c_provider_keys constant text[] := array['selectedTypes','periodCompleted','submittedRecordIds','providerResubmissionRequired',
    'checkedProtocols','iriCoefficientVariation','pciAiStandardDeviation','pciManualMaxDifferencePercent','reRatingStatus',
    'consistency','affectedTool','requiresReview','reviewReason'];
  c_pic_keys constant text[] := array['surveyReviews','userReview','userReviewNote','reviewPendingTypes','bridgeFieldValidation',
    'bridgeValidatedPercent','bridgeValidatedSampleIds','bridgeValidationReport','finalPeriodValidation','finalValidationLocation',
    'finalToolUnchanged','certificateId','providerResubmissionRequired','requiresReview','reviewReason','lastCompletedDate',
    'consistency','heldRecordIds'];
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
  select * into v_jadwal from public.stage3b_r28_jadwal j where j.paket_id = p_paket_id;
  if not found then raise exception 'Jadwal survei paket belum dilengkapi Penyedia' using errcode = '55000'; end if;
  v_start := v_jadwal.mulai + (p_periode - 1) * 14;
  v_end := least(v_start + 13, v_jadwal.selesai);
  if p_periode is null or p_periode < 1 or v_start > v_jadwal.selesai then
    raise exception 'Periode di luar jadwal survei paket' using errcode = '22023'; end if;

  if p_siklus is null or jsonb_typeof(p_siklus) <> 'object' or pg_column_size(p_siklus) > 131072
     or p_jawaban is null or jsonb_typeof(p_jawaban) <> 'object' or pg_column_size(p_jawaban) > 262144 then
    raise exception 'Data periode tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_siklus) loop
    if not v_key = any(c_cycle_keys) then raise exception 'Isian periode tidak dikenal: %', v_key using errcode = '22023'; end if;
  end loop;
  select array_agg(j.kode) into v_types from public.paket_survei_kontrak ps join public.jenis_survei j using (jenis_survei_id)
    where ps.paket_id = p_paket_id;
  for v_key in select jsonb_object_keys(p_jawaban) loop
    if split_part(v_key, ':', 2) not in ('consistency', 'internal', 'periodic14')
       or not upper(replace(split_part(v_key, ':', 1), ' ', '_')) = any(coalesce(v_types, '{}'))
       or jsonb_typeof(p_jawaban->v_key) <> 'object'
       or exists (select 1 from jsonb_each(p_jawaban->v_key) e where jsonb_typeof(e.value) <> 'string') then
      raise exception 'Jawaban pemeriksaan tidak valid: %', v_key using errcode = '22023'; end if;
  end loop;

  select * into v_row from public.stage3b_r28_periode p where p.paket_id = p_paket_id and p.periode = p_periode for update;
  if coalesce(v_row.versi, 0) <> coalesce(p_expected_version, -1) then
    raise exception 'Periode telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  v_old_siklus := coalesce(v_row.siklus, '{}'::jsonb);
  v_old_jawaban := coalesce(v_row.jawaban, '{}'::jsonb);
  v_status := coalesce(v_row.status, 'BERJALAN');

  select coalesce(array_agg(k), '{}') into v_changed from unnest(c_cycle_keys) k
    where (v_old_siklus->k) is distinct from (p_siklus->k);
  -- Form answers: each role may only change its own phase.
  if exists (select 1 from (select jsonb_object_keys(v_old_jawaban) k union select jsonb_object_keys(p_jawaban)) a
      where (v_old_jawaban->a.k) is distinct from (p_jawaban->a.k)
        and (split_part(a.k, ':', 2) = 'periodic14') is distinct from v_pic) then
    raise exception 'Peran aktif tidak berwenang mengubah isian pemeriksaan ini' using errcode = '42501'; end if;

  v_submit := not v_pic and coalesce((p_siklus->>'periodCompleted')::boolean, false)
    and (not coalesce((v_old_siklus->>'periodCompleted')::boolean, false) or v_status = 'PERLU_PERBAIKAN')
    and not coalesce((p_siklus->>'providerResubmissionRequired')::boolean, false);
  v_resubmit := v_pic and coalesce((p_siklus->>'providerResubmissionRequired')::boolean, false)
    and not coalesce((v_old_siklus->>'providerResubmissionRequired')::boolean, false);
  v_ba := v_pic and btrim(coalesce(p_siklus->>'certificateId', '')) <> ''
    and btrim(coalesce(p_siklus->>'certificateId', '')) is distinct from btrim(coalesce(v_old_siklus->>'certificateId', ''));

  if v_pic then
    v_allowed := c_pic_keys;
    if v_status = 'DITERIMA' and v_changed <@ array['requiresReview','reviewReason'] then null;
    elsif v_status <> 'DIAJUKAN' then raise exception 'Periode belum diserahkan Penyedia atau sudah ber-BA' using errcode = '55000';
    end if;
  else
    -- A technical change by the Penyedia resets the Balai review (R28 applyCycleEdit); only the reset values are allowed.
    v_allowed := c_provider_keys || array_remove(array[
      case when coalesce(p_siklus->>'userReview', 'Belum Diperiksa') = 'Belum Diperiksa' then 'userReview' end,
      case when coalesce(p_siklus->>'certificateId', '') = '' then 'certificateId' end,
      case when coalesce(p_siklus->>'bridgeFieldValidation', 'false') = 'false' then 'bridgeFieldValidation' end,
      case when coalesce(p_siklus->>'finalPeriodValidation', 'false') = 'false' then 'finalPeriodValidation' end,
      case when p_siklus->'bridgeValidatedSampleIds' is null then 'bridgeValidatedSampleIds' end,
      case when p_siklus->'reviewPendingTypes' is null or (jsonb_typeof(p_siklus->'reviewPendingTypes') = 'array'
        and not exists (select 1 from jsonb_array_elements_text(p_siklus->'reviewPendingTypes') t
          where not upper(replace(t, ' ', '_')) = any(coalesce(v_types, '{}')))) then 'reviewPendingTypes' end], null);
    if v_status in ('DIAJUKAN', 'DITERIMA') and not (v_changed <@ array['requiresReview','reviewReason'] and p_jawaban = v_old_jawaban) then
      raise exception 'Periode sudah diserahkan; tunggu keputusan Balai' using errcode = '55000'; end if;
    if v_submit and p_siklus->>'userReview' is distinct from 'Belum Diperiksa' then
      raise exception 'Penyerahan harus mengosongkan review Balai' using errcode = '22023'; end if;
    if (p_siklus->>'providerResubmissionRequired')::boolean is true and not (v_old_siklus->>'providerResubmissionRequired')::boolean is true then
      raise exception 'Hanya Balai yang meminta pengajuan ulang' using errcode = '42501'; end if;
  end if;
  if not v_changed <@ v_allowed then
    raise exception 'Peran aktif tidak berwenang mengubah: %', array_to_string(array(select unnest(v_changed) except select unnest(v_allowed)), ', ')
      using errcode = '42501'; end if;

  if v_submit then
    if jsonb_typeof(p_siklus->'selectedTypes') <> 'array' or jsonb_array_length(p_siklus->'selectedTypes') = 0
       or exists (select 1 from jsonb_array_elements_text(p_siklus->'selectedTypes') t
         where not upper(replace(t, ' ', '_')) = any(coalesce(v_types, '{}'))) then
      raise exception 'Lingkup jenis survei periode tidak valid' using errcode = '22023'; end if;
    if p_siklus->>'reRatingStatus' is distinct from 'Sesuai' then raise exception 'Tuntaskan pemeriksaan konsistensi' using errcode = '55000'; end if;
    if p_siklus->'selectedTypes' ? 'IRI' and not coalesce(jsonb_typeof(p_siklus->'iriCoefficientVariation') = 'number'
       and (p_siklus->>'iriCoefficientVariation')::numeric between 0 and 5, false) then
      raise exception 'IRI CV periode harus 0–5%%' using errcode = '55000'; end if;
    if p_siklus->'selectedTypes' ? 'PCI' then
      v_pci := coalesce(case when jsonb_typeof(p_siklus->'pciAiStandardDeviation') = 'number' then (p_siklus->>'pciAiStandardDeviation')::numeric end,
        case when jsonb_typeof(p_siklus->'pciManualMaxDifferencePercent') = 'number' then (p_siklus->>'pciManualMaxDifferencePercent')::numeric end);
      v_pci_limit := case when jsonb_typeof(p_siklus->'pciAiStandardDeviation') = 'number' then 8 else 10 end;
      if v_pci is null or v_pci < 0 or v_pci > v_pci_limit then raise exception 'Konsistensi PCI periode belum memenuhi' using errcode = '55000'; end if;
    end if;
    for v_type in select jsonb_array_elements_text(p_siklus->'selectedTypes') loop
      if coalesce(p_jawaban->(v_type || ':consistency'), '{}') = '{}' or coalesce(p_jawaban->(v_type || ':internal'), '{}') = '{}' then
        raise exception '%: lengkapi Konsistensi dan V&V Internal', v_type using errcode = '55000'; end if;
    end loop;
    v_status := 'DIAJUKAN'; v_aksi := 'AJUKAN_VERVAL_R28';
  elsif v_resubmit then
    if btrim(coalesce(p_siklus->>'certificateId', '')) <> '' then raise exception 'BA sudah tercatat' using errcode = '55000'; end if;
    v_status := 'PERLU_PERBAIKAN'; v_aksi := 'MINTA_ULANG_VERVAL_R28';
  elsif v_ba then
    if p_siklus->>'userReview' is distinct from 'Sesuai' or jsonb_array_length(coalesce(p_siklus->'reviewPendingTypes', '[]')) > 0
       or exists (select 1 from jsonb_array_elements_text(v_old_siklus->'selectedTypes') t
         where p_siklus->'surveyReviews'->t->>'decision' is distinct from 'Sesuai') then
      raise exception 'Review Balai setiap jenis survei harus Sesuai sebelum BA' using errcode = '55000'; end if;
    if exists (select 1 from public.berita_acara b where b.nomor = btrim(p_siklus->>'certificateId')) then
      raise exception 'Nomor BA sudah dipakai' using errcode = '22023'; end if;
    v_status := 'DITERIMA'; v_aksi := 'BA_VERVAL_R28';
  else
    v_aksi := 'SIMPAN_VERVAL_R28';
  end if;

  insert into public.stage3b_r28_periode as p(paket_id, periode, siklus, jawaban, status, diubah_oleh)
  values (p_paket_id, p_periode, p_siklus, p_jawaban, v_status, v_actor)
  on conflict (paket_id, periode) do update set siklus = excluded.siklus, jawaban = excluded.jawaban, status = excluded.status,
    versi = p.versi + 1, diubah_oleh = excluded.diubah_oleh, updated_at = clock_timestamp()
  returning * into v_row;

  -- Keep the legacy verval cycle of this period in step (Dashboard progress, Tahap 4 gate).
  if v_submit or v_resubmit or v_ba then
    insert into public.siklus_verval as s(paket_id, siklus_ke, periode_mulai, periode_selesai, jatuh_tempo, status, versi,
      nomor_ba, diajukan_oleh, diajukan_pada, direview_oleh, direview_pada)
    values (p_paket_id, p_periode, v_start, v_end, v_end, v_status, 1,
      case when v_ba then btrim(p_siklus->>'certificateId') end,
      case when v_submit then v_actor end, case when v_submit then now() end,
      case when v_pic then v_actor end, case when v_pic then now() end)
    on conflict (paket_id, siklus_ke) do update set status = excluded.status, versi = s.versi + 1,
      periode_mulai = excluded.periode_mulai, periode_selesai = excluded.periode_selesai, jatuh_tempo = excluded.jatuh_tempo,
      nomor_ba = coalesce(excluded.nomor_ba, s.nomor_ba),
      diajukan_oleh = coalesce(excluded.diajukan_oleh, s.diajukan_oleh), diajukan_pada = coalesce(excluded.diajukan_pada, s.diajukan_pada),
      direview_oleh = coalesce(excluded.direview_oleh, s.direview_oleh), direview_pada = coalesce(excluded.direview_pada, s.direview_pada);
    if v_ba then
      insert into public.berita_acara(paket_id, jenis, nomor, tanggal, sumber_tipe, sumber_id, status)
      select p_paket_id, 'VERVAL_2_MINGGUAN', btrim(p_siklus->>'certificateId'), current_date, 'SIKLUS_VERVAL', s.siklus_id, 'SAH'
      from public.siklus_verval s where s.paket_id = p_paket_id and s.siklus_ke = p_periode;
    end if;
  end if;

  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage3b_r28_periode', p_paket_id || ':' || p_periode, v_aksi, v_old, to_jsonb(v_row), localtimestamp);
  return app_private.baca_verval_r28(p_paket_id);
end $$;
