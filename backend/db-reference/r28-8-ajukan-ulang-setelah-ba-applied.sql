-- APPLIED 2026-12-17 to Jala-Mutu (vnvknmwcidberkjwtqjx), migration 20261217043538, approved by the user. Do not apply again.
-- Problem: a Tahap 3B period that already has its BA is DITERIMA. When a daily record of that period is added or changed,
-- tandai_review_setelah_harian_r28 sets siklus.providerResubmissionRequired = true. The screen then asks the Penyedia to
-- resubmit, but simpan_verval_r28 refuses every Penyedia save on a DITERIMA period, and the PIC cannot act either.
-- The package is stuck. The fix of 2026-12-06 (verval_r28_ajukan_ulang_status) covered only DIAJUKAN.
-- Change: DITERIMA goes to PERLU_PERBAIKAN in the same case. The old BA stays in berita_acara as history; the new
-- decision needs a new BA number, as simpan_verval_r28 already requires.
-- Roll back: create the function again from 20261206100000_verval_r28_ajukan_ulang_status-applied.sql.
begin;

create or replace function app_private.verval_r28_status_ajukan_ulang()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status in ('DIAJUKAN', 'DITERIMA')
     and coalesce((new.siklus->>'providerResubmissionRequired')::boolean, false)
     and not coalesce((old.siklus->>'providerResubmissionRequired')::boolean, false) then
    new.status := 'PERLU_PERBAIKAN';
  end if;
  return new;
end $$;

-- Repair the periods already stuck by this problem. Status only; versi + 1 so open screens reload.
update public.stage3b_r28_periode p
   set status = 'PERLU_PERBAIKAN', versi = p.versi + 1, updated_at = clock_timestamp()
 where p.status = 'DITERIMA' and coalesce((p.siklus->>'providerResubmissionRequired')::boolean, false);

commit;
