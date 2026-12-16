-- APPLIED to Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migration 20261216014422
-- package_road_lock_accepted, approved by Afeeq.
-- Requires 20261215131109 (package road location, backend/db-reference/p1-package-road-location-applied.sql).
--
-- A road can no longer be added to a package once the Balai has accepted it. "Accepted" means, in
-- stage6_r28_penerimaan: finalAcceptance is true, or acceptanceDecision is "Diterima" / "Diterima dengan Catatan".
-- paket_kontrak.status cannot be used: it stays DRAFT after the R28 acceptance. The older flow's SELESAI
-- status is locked too.
-- If the Balai withdraws the acceptance, adding is possible again. Existing roads, reads, role checks and
-- grants do not change. simpan_penerimaan_r28 locks the same paket_kontrak row first, so an acceptance and a
-- road addition cannot pass each other.
--
-- Rollback: remove the added "if v_package.status ..." statement; md5(prosrc) must then be
-- a107d6790031dc2ade5a99ef6aaef31f again.
do $patch$
declare
  v_oid regprocedure := 'app_private.tambah_lokasi_ruas_paket_berversi(integer,integer,integer,integer,integer)'::regprocedure;
  v_titik text := '  -- Scope writers and amendment reviewers lock the same package before changing scope.';
  v_rule text := $rule$  -- An accepted package keeps the roads it was accepted with.
  if v_package.status is not distinct from 'SELESAI' or exists (
    select 1 from public.stage6_r28_penerimaan t
    where t.paket_id = p_paket_id
      and (t.data->>'finalAcceptance' = 'true'
        or t.data->>'acceptanceDecision' in ('Diterima', 'Diterima dengan Catatan'))
  ) then
    raise exception 'Paket sudah diterima. Ruas tidak dapat ditambah lagi.' using errcode = '55000';
  end if;

$rule$;
  v_def text;
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid = v_oid) <> 'a107d6790031dc2ade5a99ef6aaef31f' then
    raise exception 'tambah_lokasi_ruas_paket_berversi berbeda dari versi yang ditinjau; bandingkan dulu';
  end if;
  v_def := pg_catalog.pg_get_functiondef(v_oid);
  if strpos(v_def, v_titik) = 0 then raise exception 'Titik ubah penetapan ruas tidak ditemukan'; end if;
  execute replace(v_def, v_titik, v_rule || v_titik);
end
$patch$;
