-- APPLIED to Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migration 20261216022414
-- package_provider_input_lock_accepted, approved by Afeeq.
--
-- Found 2026-12-16: package 33 was finally accepted on 2026-12-06, then the Penyedia saved its Tahap 1 checklist on
-- 2026-12-07 and 2026-12-11. The calibration went back to the Balai and the Tahap 2 approval stopped being valid,
-- while the package still read "Diterima".
--
-- While the final acceptance is active (stage6_r28_penerimaan finalAcceptance true, or package status SELESAI) the
-- Penyedia can no longer change Tahap 1-4:
--   Tahap 1-2  every writer behind assert_tahap_kalibrasi (team, tools, certificates, checklist, production tests)
--              and the answer to a Balai calibration review (tanggapi_review_kalibrasi_r28)
--   Tahap 3A   simpan_harian_r28
--   Tahap 3B   simpan_jadwal_verval_r28, and simpan_verval_r28 as Penyedia
--   Tahap 4    simpan_penyerahan_r28 as Penyedia
-- The formal correction path stays open: the lock is lifted while a correction case is approved or being carried out
-- (status Disetujui / Dilaksanakan), and closing a case already sets finalAcceptance to false
-- (reset_tahap_setelah_koreksi_r28). That is why this lock reads finalAcceptance and not acceptanceDecision, which
-- keeps "Diterima" after a correction. The lock is also lifted when the Balai withdraws the final acceptance.
--
-- simpan_penerimaan_r28: the Penyedia can no longer switch finalAcceptance on or off. Otherwise the Penyedia could lift
-- the lock alone. R28 already says the final acceptance is recorded by the PIC Balai (workflowMutationGuard.ts).
--
-- Not covered: attachments (lampiran_r28), Balai and Direktorat writes, and the older RPCs the R28 screens do not use
-- (simpan_sesi_survei, simpan_data_segmen, simpan_validasi_lrs, ajukan_verval, simpan_uji_konsistensi_verval).
-- Existing data, grants and roles do not change. Package 33 is not repaired by this file.
--
-- Rollback: remove the added statements, then drop function app_private.assert_isian_penyedia_terbuka(integer);
-- md5(prosrc) must then be the values listed in v_daftar below.

create function app_private.assert_isian_penyedia_terbuka(p_paket_id integer)
returns void language plpgsql stable set search_path = '' as $fn$
begin
  if (exists (select 1 from public.paket_kontrak p where p.paket_id = p_paket_id and p.status = 'SELESAI')
      or exists (select 1 from public.stage6_r28_penerimaan t
        where t.paket_id = p_paket_id and t.data->>'finalAcceptance' = 'true'))
    and not exists (select 1 from public.koreksi_r28 k
      where k.paket_id = p_paket_id and k.data->>'status' in ('Disetujui', 'Dilaksanakan')) then
    raise exception 'Paket sudah diterima. Isian hanya dapat diubah lewat tindakan perbaikan yang disetujui Balai.'
      using errcode = '55000';
  end if;
end
$fn$;
revoke all on function app_private.assert_isian_penyedia_terbuka(integer) from public, anon, authenticated;

do $patch$
declare
  c_cek constant text := 'perform app_private.assert_isian_penyedia_terbuka(p_paket_id);';
  c_penyedia constant text := 'v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, ''provider'');';
  c_izin constant text := '    v_allowed := array[''terms'',''semesterTwoEvidence'',''semesterTwoRevalidation'',''finalReport'',''finalAcceptance''];';
  v_daftar constant text[] := array[
    -- function, md5(prosrc) reviewed, text to find, replacement
    array['assert_tahap_kalibrasi(integer)', 'd8a27e39e2e8e7d78406d7521ee006f5',
      '  return actor;', '  ' || c_cek || E'\n  return actor;'],
    array['tanggapi_review_kalibrasi_r28(integer,text,text,integer,text,text)', 'd7d1c400452915fc9ff2e4e016aa56eb',
      '  ' || c_penyedia, '  ' || c_penyedia || E'\n  ' || c_cek],
    array['simpan_harian_r28(integer,integer,integer,text,integer,jsonb)', 'ed3ef963498ecd53e506bc33af9ac979',
      '  ' || c_penyedia, '  ' || c_penyedia || E'\n  ' || c_cek],
    array['simpan_jadwal_verval_r28(integer,integer,date,date)', '77caf2ae30617188917fe7374e9d18ee',
      '  ' || c_penyedia, '  ' || c_penyedia || E'\n  ' || c_cek],
    array['simpan_verval_r28(integer,integer,integer,jsonb,jsonb)', 'c58a4340246ceaeb851f7ac80853220b',
      c_penyedia || ' v_pic := false;', c_penyedia || E' v_pic := false;\n    ' || c_cek],
    array['simpan_penyerahan_r28(integer,integer,jsonb,jsonb)', '194cac69e9e841197657ac423be1b8a6',
      c_penyedia || ' v_pic := false;', c_penyedia || E' v_pic := false;\n    ' || c_cek],
    array['simpan_penerimaan_r28(integer,integer,jsonb)', '9fe501a504b01b40b7cdeae95cf7d8c3',
      c_izin, c_izin || $ganti$
    if 'finalAcceptance' = any(v_changed) then
      raise exception '%', case when (v_old_data->>'finalAcceptance')::boolean
        then 'Paket sudah diterima. Penerimaan akhir hanya dapat dibatalkan oleh PIC Balai.'
        else 'Penerimaan akhir dicatat oleh PIC Balai.' end using errcode = '55000'; end if;$ganti$]
  ];
  v_baris text[];
  v_oid regprocedure;
  v_def text;
begin
  foreach v_baris slice 1 in array v_daftar loop
    v_oid := ('app_private.' || v_baris[1])::regprocedure;
    if (select md5(prosrc) from pg_catalog.pg_proc where oid = v_oid) <> v_baris[2] then
      raise exception '% berbeda dari versi yang ditinjau; bandingkan dulu', v_baris[1];
    end if;
    v_def := pg_catalog.pg_get_functiondef(v_oid);
    if (length(v_def) - length(replace(v_def, v_baris[3], ''))) / length(v_baris[3]) <> 1 then
      raise exception 'Titik ubah % tidak tepat satu', v_baris[1];
    end if;
    execute replace(v_def, v_baris[3], v_baris[4]);
  end loop;
end
$patch$;
