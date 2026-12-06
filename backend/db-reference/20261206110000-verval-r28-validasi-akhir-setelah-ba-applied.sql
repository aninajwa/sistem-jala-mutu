-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx as migration verval_r28_validasi_akhir_setelah_ba (approved by the user).
-- Bug: R28 lets the PIC record the BA V&V 2-Mingguan before the final-period validation (lokasi uji, alat tidak berubah),
-- while the Tahap 4 gate "Tahap 3 selesai" (frontend flowRules.ts fieldReadiness) requires finalPeriodValidation,
-- finalValidationLocation and finalToolUnchanged. simpan_verval_r28 refused every PIC change to a DITERIMA period except
-- requiresReview/reviewReason, so a period with a BA but without the final validation could never pass the gate.
-- Found in the Paket A demo dry run (paket 33, periode 1).
-- Fix: on a DITERIMA period the PIC may also record the three final-period validation fields. The BA number, the reviews,
-- the status and the Penyedia rights are unchanged; the gate itself is not loosened.
-- Applied as an exact one-line replacement in the live function definition:
do $m$
declare v_def text; v_old text := $o$if v_status = 'DITERIMA' and v_changed <@ array['requiresReview','reviewReason'] then null;$o$;
  v_new text := $o$if v_status = 'DITERIMA' and v_changed <@ array['requiresReview','reviewReason',
      'finalPeriodValidation','finalValidationLocation','finalToolUnchanged'] then null;$o$;
begin
  select pg_get_functiondef('app_private.simpan_verval_r28(integer,integer,integer,jsonb,jsonb)'::regprocedure) into v_def;
  if position(v_old in v_def) = 0 then raise exception 'baris lama tidak ditemukan'; end if;
  execute replace(v_def, v_old, v_new);
end $m$;
-- Resulting PIC branch:
--   if v_pic then
--     v_allowed := c_pic_keys;
--     if v_status = 'DITERIMA' and v_changed <@ array['requiresReview','reviewReason',
--       'finalPeriodValidation','finalValidationLocation','finalToolUnchanged'] then null;
--     elsif v_status <> 'DIAJUKAN' then raise exception 'Periode belum diserahkan Penyedia atau sudah ber-BA' using errcode = '55000';
--     end if;
