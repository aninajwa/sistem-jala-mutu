-- Remove the Playwright test packages 15–28 (created by frontend/scripts/uji/buatPaket.ts on 2026-12-05).
-- Only packages named 'UJI PLAYWRIGHT - Alur R28 %' are touched; packages 3, 13, 14 stay.
-- One transaction: if any delete fails, nothing is removed.
-- audit_trail rows stay (history log, no foreign key).
-- shortcut: the 9 small test PDFs stay in the storage bucket 'dokumen-persiapan' (orphan files, no rows point to them).
begin;

create temp table uji_paket on commit drop as
  select paket_id from public.paket_kontrak
  where paket_id between 15 and 28 and nama_paket like 'UJI PLAYWRIGHT - Alur R28 %';

-- Children of the package's checklist and documents first.
delete from public.persetujuan_dokumen
  where pengisian_id in (select pengisian_id from public.checklist_pengisian where paket_id in (select paket_id from uji_paket))
     or dokumen_id in (select dokumen_id from public.dokumen where paket_id in (select paket_id from uji_paket));
delete from public.checklist_jawaban
  where pengisian_id in (select pengisian_id from public.checklist_pengisian where paket_id in (select paket_id from uji_paket))
     or bukti_dokumen_id in (select dokumen_id from public.dokumen where paket_id in (select paket_id from uji_paket));
delete from public.dokumen_versi where dokumen_id in (select dokumen_id from public.dokumen where paket_id in (select paket_id from uji_paket));
delete from public.checklist_pengisian where paket_id in (select paket_id from uji_paket);
delete from public.dokumen where paket_id in (select paket_id from uji_paket);

-- The package itself; paket_survei_kontrak(_versi) and the r28 stage tables follow by ON DELETE CASCADE.
delete from public.paket_kontrak where paket_id in (select paket_id from uji_paket);

commit;
