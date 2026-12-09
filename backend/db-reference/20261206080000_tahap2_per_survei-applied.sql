-- Tahap 2 form per survey (design 2026-12-06, idea Peserta B, approved small version).
-- A survey may save its Tahap 2 production results only when its own Tahap 1 is finished:
--   * stage1_r28_survei.checklist_selesai = true, and
--   * all 4 PIC subjects in stage1_r28_review are 'Sesuai' with hash_server = current hash_stage1_r28 (not stale).
-- Submission, PIC decision and BA of Tahap 2 stay per package (ajukan/review still need the package confirmation).
-- shortcut: equipment validity dates are checked in the frontend only (surveyCalibrationDone); the server has no
-- simple per-survey due-date rule. A changed equipment row changes hash_stage1_r28, so the review goes stale anyway.

create or replace function app_private.tahap1_survei_selesai_r28(p_paket_id integer, p_jenis_survei_id integer)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.checklist_selesai from public.stage1_r28_survei s
                   where s.paket_id = p_paket_id and s.jenis_survei_id = p_jenis_survei_id), false)
     and (select count(*) = 4 from public.stage1_r28_review r
          where r.paket_id = p_paket_id and r.jenis_survei_id = p_jenis_survei_id
            and r.subjek in ('Alat dan personel','Sertifikat kalibrasi','Hasil kalibrasi','Dokumen pendukung')
            and r.hasil = 'Sesuai' and r.hash_server = app_private.hash_stage1_r28(p_paket_id, p_jenis_survei_id));
$$;
revoke all on function app_private.tahap1_survei_selesai_r28(integer, integer) from public, anon, authenticated;

-- Same body as before; only the marked lines are new.
create or replace function app_private.simpan_produksi_r28(p_paket_id integer, p_jenis_survei_kode text, p_expected_version integer, p_hasil jsonb, p_tanggal_uji date, p_kegagalan jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_actor integer; v_jenis integer; v_row public.stage2_r28_produksi; v_old jsonb; v_key text; v_sub public.stage2_r28_pengajuan;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_tahap_kalibrasi(p_paket_id);
  v_jenis := app_private.jenis_survei_paket_r28(p_paket_id, p_jenis_survei_kode);
  -- NEW: Tahap 2 per survey.
  if not app_private.tahap1_survei_selesai_r28(p_paket_id, v_jenis) then
    raise exception 'Tahap 1 % belum selesai', p_jenis_survei_kode using errcode = '55000'; end if;
  if p_hasil is null or jsonb_typeof(p_hasil) <> 'object' or pg_column_size(p_hasil) > 65536 then
    raise exception 'Hasil uji tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_hasil) loop
    if v_key not in ('trialKm','sections','sectionLengthKm','repeats','speedTrials40','speedTrials50','speedTrialsAbove60',
      'coefficientA','coefficientB','rSquared','coefficientVariation','f1Before','f1After','meanAveragePrecision',
      'segmentsWithinFive','segmentsAtLeastFifteen','standardDeviation','fwdLoad','deflectionBowlOrdered','locations',
      'trafficHours','bridgePersonnelPassed','ratersAgree','stationingConsistent','pciManual','pciBenchmarkBalanced',
      'bridgeTrialReportComplete','referenceChecks','productionDetails','evidenceReference','deflectionMethod','sensorCount',
      'lwdCorrelationPoints','lwdRepeats','lwdDifferenceMicrons','lwdDifferencePercent','sourceMode') then
      raise exception 'Isian uji tidak dikenal: %', v_key using errcode = '22023'; end if;
    if jsonb_typeof(p_hasil->v_key) = 'array'
       or (jsonb_typeof(p_hasil->v_key) = 'object' and v_key not in ('referenceChecks','productionDetails')) then
      raise exception 'Bentuk isian % tidak valid', v_key using errcode = '22023'; end if;
  end loop;
  if p_kegagalan is null or jsonb_typeof(p_kegagalan) <> 'object' or pg_column_size(p_kegagalan) > 65536
     or exists (select 1 from jsonb_each(p_kegagalan) e where jsonb_typeof(e.value) <> 'array' or length(e.key) > 50
       or exists (select 1 from jsonb_array_elements(e.value) f where jsonb_typeof(f) <> 'object'
         or jsonb_typeof(f->'reference') <> 'string' or jsonb_typeof(f->'methodReview') <> 'string' or jsonb_typeof(f->'date') <> 'string')) then
    raise exception 'Catatan uji gagal tidak valid' using errcode = '22023'; end if;
  if p_expected_version is null or p_expected_version < 0 then raise exception 'Versi tidak valid' using errcode = '22023'; end if;
  select * into v_row from public.stage2_r28_produksi where paket_id = p_paket_id and jenis_survei_id = v_jenis for update;
  if coalesce(v_row.versi, 0) <> p_expected_version then
    raise exception 'Hasil uji telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  insert into public.stage2_r28_produksi(paket_id, jenis_survei_id, hasil, tanggal_uji, kegagalan, versi, diubah_oleh, updated_at)
  values (p_paket_id, v_jenis, p_hasil, p_tanggal_uji, p_kegagalan, 1, v_actor, clock_timestamp())
  on conflict (paket_id, jenis_survei_id) do update set hasil = excluded.hasil, tanggal_uji = excluded.tanggal_uji,
    kegagalan = excluded.kegagalan, versi = public.stage2_r28_produksi.versi + 1, diubah_oleh = excluded.diubah_oleh,
    updated_at = excluded.updated_at
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage2_r28_produksi', p_paket_id || ':' || v_jenis, 'SIMPAN_PRODUKSI_R28', v_old, to_jsonb(v_row), localtimestamp);

  select * into v_sub from public.stage2_r28_pengajuan where paket_id = p_paket_id for update;
  if found and v_sub.status <> 'DRAFT'
     and (v_old is null or v_old->'hasil' is distinct from v_row.hasil or v_old->'tanggal_uji' is distinct from to_jsonb(v_row.tanggal_uji)) then
    update public.stage2_r28_pengajuan set status = 'DRAFT', nomor_ba = '', snapshot = null, konfirmasi_tahap1_versi = null,
      versi = versi + 1, updated_at = clock_timestamp()
    where paket_id = p_paket_id;
    insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
    values (v_actor, 'stage2_r28_pengajuan', p_paket_id::text, 'RESET_PRODUKSI_R28', to_jsonb(v_sub),
            jsonb_build_object('status', 'DRAFT', 'alasan', 'Hasil uji ' || p_jenis_survei_kode || ' berubah'), localtimestamp);
  end if;
  return app_private.baca_produksi_r28(p_paket_id);
end $function$;
