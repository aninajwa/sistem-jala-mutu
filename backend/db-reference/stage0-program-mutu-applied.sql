-- APPLIED to Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migration 20261216014200
-- stage0_program_mutu_required, approved by Afeeq.
-- Requires 20261215150823 stage0_answer_status.
-- Basis: KAK 2026 11.10.1 (Penyedia Jasa harus menyiapkan Program Mutu) and K2 in docs/MATRIKS-REVISI-PESERTA-B.md.
--
-- Submitting Tahap 0 also requires the Program Mutu PDF on DOK-09. The screen already keeps DOK-09 unticked
-- until that PDF is linked; before this migration only the screen checked it. The existing attachment check still validates
-- the file itself (package, type, Storage metadata). Submitted and approved packages are not re-checked.
--
-- Rollback: remove the added "if not exists(... DOK-09 ...)" statement from app_private.ajukan_persiapan;
-- md5(prosrc) must then be 66255351a3d7d2de0fd9550784262c1c again.
do $patch$
declare
  v_oid regprocedure := 'app_private.ajukan_persiapan(integer,integer)'::regprocedure;
  v_titik text := ' -- Every item answered with a valid status, and no requirement left unmet.';
  v_rule text := $rule$ if not exists(select 1 from public.checklist_jawaban a join public.checklist_item i using(item_id) where a.pengisian_id=q.pengisian_id and i.template_id=q.template_id and i.kode='DOK-09' and i.jenis_bukti_kode='PROGRAM_MUTU' and a.bukti_dokumen_id is not null) then raise exception 'Tautkan PDF Program Mutu sebelum mengajukan' using errcode='22023';end if;
$rule$;
  v_def text;
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid = v_oid) <> '66255351a3d7d2de0fd9550784262c1c' then
    raise exception 'ajukan_persiapan berbeda dari versi yang ditinjau; bandingkan dulu';
  end if;
  v_def := pg_catalog.pg_get_functiondef(v_oid);
  if strpos(v_def, v_titik) = 0 then raise exception 'Titik ubah ajukan_persiapan tidak ditemukan'; end if;
  execute replace(v_def, v_titik, v_rule || v_titik);
end
$patch$;
