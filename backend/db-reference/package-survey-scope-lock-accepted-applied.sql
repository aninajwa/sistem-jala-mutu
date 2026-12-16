-- APPLIED to Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migration 20261216020007
-- package_survey_scope_lock_accepted, approved by Afeeq.
--
-- Survey types can no longer be added to a package once the Balai has accepted it. Same rule as
-- package-road-lock-accepted-applied.sql: package status SELESAI, finalAcceptance true, or acceptanceDecision
-- "Diterima" / "Diterima dengan Catatan".
--   1. The Penyedia cannot send a new request (ajukan_pindaan_scope_survei).
--   2. The PIC cannot approve a request that was still waiting (review_pindaan_scope_survei). Rejecting it stays
--      possible, so a waiting request can be closed.
-- If the Balai withdraws the acceptance, both are possible again. Direct scope edits
-- (simpan_scope_survei_kontrak) are already refused once Tahap 0 is approved. Both functions and
-- simpan_penerimaan_r28 lock the same paket_kontrak row first. Roles, grants and existing data do not change.
--
-- Rollback: remove the two added "perform app_private.assert_paket_belum_diterima(...)" lines, then
--   drop function app_private.assert_paket_belum_diterima(integer);
-- md5(prosrc) must then be a9115eec7e5262b9bb1d5fa4456735cf (ajukan) and 7333be15250462c9445b5d8c07a9630e (review).

create function app_private.assert_paket_belum_diterima(p_paket_id integer)
returns void language plpgsql stable set search_path = '' as $fn$
begin
  if exists (select 1 from public.paket_kontrak p where p.paket_id = p_paket_id and p.status = 'SELESAI')
    or exists (
      select 1 from public.stage6_r28_penerimaan t
      where t.paket_id = p_paket_id
        and (t.data->>'finalAcceptance' = 'true'
          or t.data->>'acceptanceDecision' in ('Diterima', 'Diterima dengan Catatan'))
    ) then
    raise exception 'Paket sudah diterima. Jenis survei tidak dapat ditambah lagi.' using errcode = '55000';
  end if;
end
$fn$;
revoke all on function app_private.assert_paket_belum_diterima(integer) from public, anon, authenticated;

do $patch$
declare
  v_ajukan regprocedure := 'app_private.ajukan_pindaan_scope_survei(integer,integer,integer[])'::regprocedure;
  v_review regprocedure := 'app_private.review_pindaan_scope_survei(integer,integer,integer,text,text)'::regprocedure;
  v_titik_ajukan text := '  v_actor := app_private.assert_scope_amendment_provider(p_paket_id);';
  v_titik_review text := '    select versi into v_scope_version from public.paket_survei_kontrak_versi where paket_id = p_paket_id for update;';
  v_def_ajukan text;
  v_def_review text;
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid = v_ajukan) <> 'a9115eec7e5262b9bb1d5fa4456735cf'
    or (select md5(prosrc) from pg_catalog.pg_proc where oid = v_review) <> '7333be15250462c9445b5d8c07a9630e' then
    raise exception 'Fungsi penambahan jenis survei berbeda dari versi yang ditinjau; bandingkan dulu';
  end if;
  v_def_ajukan := pg_catalog.pg_get_functiondef(v_ajukan);
  v_def_review := pg_catalog.pg_get_functiondef(v_review);
  if strpos(v_def_ajukan, v_titik_ajukan) = 0 or strpos(v_def_review, v_titik_review) = 0 then
    raise exception 'Titik ubah penambahan jenis survei tidak ditemukan';
  end if;
  execute replace(v_def_ajukan, v_titik_ajukan,
    v_titik_ajukan || E'\n  perform app_private.assert_paket_belum_diterima(p_paket_id);');
  execute replace(v_def_review, v_titik_review,
    E'    perform app_private.assert_paket_belum_diterima(p_paket_id);\n' || v_titik_review);
end
$patch$;
