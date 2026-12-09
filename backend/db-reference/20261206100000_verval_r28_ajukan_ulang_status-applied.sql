-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx as migration verval_r28_ajukan_ulang_status.
-- Bug: when an R28 case from Tahap 3B is closed, app_private.reset_tahap_setelah_koreksi_r28 sets the period's
-- siklus.providerResubmissionRequired = true but leaves status = 'DIAJUKAN'. simpan_verval_r28 then refuses every
-- Penyedia save on that period ("Periode sudah diserahkan; tunggu keputusan Balai"), while Balai's screen waits for the
-- Penyedia to resubmit: the period is stuck. Found in the Paket A demo dry run (paket 33, periode 1, KOR-6999276).
-- Fix: a period whose resubmission flag turns on while it is DIAJUKAN goes to PERLU_PERBAIKAN, the same status
-- simpan_verval_r28 gives when Balai itself asks for a resubmission (v_resubmit). The RPC never writes DIAJUKAN together
-- with a new resubmission flag, so its own paths are unchanged.

create or replace function app_private.verval_r28_status_ajukan_ulang()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'DIAJUKAN'
     and coalesce((new.siklus->>'providerResubmissionRequired')::boolean, false)
     and not coalesce((old.siklus->>'providerResubmissionRequired')::boolean, false) then
    new.status := 'PERLU_PERBAIKAN';
  end if;
  return new;
end $$;

revoke all on function app_private.verval_r28_status_ajukan_ulang() from public, anon, authenticated;

create trigger stage3b_r28_periode_status_ajukan_ulang
  before update of siklus on public.stage3b_r28_periode
  for each row execute function app_private.verval_r28_status_ajukan_ulang();

-- Repair the rows already stuck by the bug (today: paket 33 periode 1 only). Status only; versi + 1 so open screens reload.
update public.stage3b_r28_periode p
   set status = 'PERLU_PERBAIKAN', versi = p.versi + 1, updated_at = clock_timestamp()
 where p.status = 'DIAJUKAN' and coalesce((p.siklus->>'providerResubmissionRequired')::boolean, false);
