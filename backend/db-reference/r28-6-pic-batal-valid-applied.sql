-- APPLIED 2026-12-17 to Jala-Mutu (vnvknmwcidberkjwtqjx), migration 20261217042108, approved by the user. Do not apply again.
-- Problem: when the PIC changes a staged review (or records a Tahap 3B BA again), R28 sets validationStatus to 'Draft'
-- and writes the reason in validationMessage. The server let the PIC reset the status but not the reason, so the whole
-- save was refused with 42501 and the PIC could not take VALID back.
-- Change: the PIC may also write validationMessage, only in a save whose validationStatus is 'Draft'.
-- The evidence of a recorded VALID or Error result stays the provider's.
do $$
declare
  v_def text := pg_get_functiondef('app_private.simpan_penyerahan_r28(integer,integer,jsonb,jsonb)'::regprocedure);
  c_old constant text := $q$case when coalesce(p_data->>'validationStatus', 'Draft') = 'Draft' then 'validationStatus' end], null);$q$;
  c_new constant text := $q$case when coalesce(p_data->>'validationStatus', 'Draft') = 'Draft' then 'validationStatus' end,
      case when coalesce(p_data->>'validationStatus', 'Draft') = 'Draft' then 'validationMessage' end], null);$q$;
begin
  if (length(v_def) - length(replace(v_def, c_old, ''))) <> length(c_old) then
    raise exception 'simpan_penyerahan_r28 is not the expected version; nothing changed';
  end if;
  execute replace(v_def, c_old, c_new);
end $$;
