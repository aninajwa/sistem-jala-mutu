-- APPLIED 2026-12-17 to Jala-Mutu (vnvknmwcidberkjwtqjx), migration 20261217042113, approved by the user. Do not apply again.
-- Problem: the R28 source catalog has no staged (V&V Bertahap) form for Lendutan, so the screen can never send one.
-- The trigger r28_jaga_checklist still required it, and "Sesuai" for Lendutan was always refused with 22023.
-- Every package that contains Lendutan was therefore stuck in Tahap 4.
-- Change: the staged check skips Lendutan. The other seven surveys, and the audit checklist of all eight, stay required.
-- The decision itself is still made by the PIC Balai.
do $$
declare
  v_def text := pg_get_functiondef('app_private.r28_jaga_checklist()'::regprocedure);
  c_old constant text := $q$and not app_private.r28_checklist_terisi(new.jawaban, upper(replace(r.key, ' ', '_')), 'staged');$q$;
  c_new constant text := $q$and upper(r.key) <> 'LENDUTAN' -- no staged form exists for Lendutan in the R28 source catalog
        and not app_private.r28_checklist_terisi(new.jawaban, upper(replace(r.key, ' ', '_')), 'staged');$q$;
begin
  if (length(v_def) - length(replace(v_def, c_old, ''))) <> length(c_old) then
    raise exception 'r28_jaga_checklist is not the expected version; nothing changed';
  end if;
  execute replace(v_def, c_old, c_new);
end $$;
