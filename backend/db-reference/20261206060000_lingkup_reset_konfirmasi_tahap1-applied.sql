-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx as migration lingkup_reset_konfirmasi_tahap1.
-- Scope change (approved amendment) -> Tahap 1 package confirmation no longer covers the package.
-- Bug: paket 14 went from IRI to 8 survey types, but stage1_pic_konfirmasi stayed DISETUJUI from the IRI-only review,
-- so the server treated Tahap 1 as done (Tahap 2 writes allowed, Dashboard T1 green) while R28 needs all 8 surveys.
-- Fix: when the scope version changes, the confirmation row is removed (old row kept in audit_trail). The existing
-- sinkron_konfirmasi_r28 re-creates it: DIAJUKAN when every scoped survey's checklist is done, DISETUJUI after the PIC
-- marks every survey x subject Sesuai. Teams, checklists and reviews are not touched.

create or replace function app_private.reset_konfirmasi_tahap1_lingkup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_old public.stage1_pic_konfirmasi;
begin
  delete from public.stage1_pic_konfirmasi k where k.paket_id = new.paket_id returning * into v_old;
  if found then
    insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
    values (new.diubah_oleh, 'stage1_pic_konfirmasi', new.paket_id::text, 'RESET_KONFIRMASI_TAHAP1_LINGKUP', to_jsonb(v_old),
            jsonb_build_object('status', 'BELUM_DIAJUKAN', 'alasan', 'Lingkup survei berubah ke versi ' || new.versi
              || '; Tahap 1 wajib lengkap untuk semua jenis survei.'), localtimestamp);
  end if;
  return new;
end $$;

revoke all on function app_private.reset_konfirmasi_tahap1_lingkup() from public, anon, authenticated;

create trigger lingkup_reset_konfirmasi_tahap1
after update of versi on public.paket_survei_kontrak_versi
for each row when (new.versi is distinct from old.versi)
execute function app_private.reset_konfirmasi_tahap1_lingkup();

-- One-off data fix: paket 14 scope grew before this trigger existed (IRI -> 8 types).
with old as (delete from public.stage1_pic_konfirmasi k where k.paket_id = 14 returning *)
insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
select null, 'stage1_pic_konfirmasi', '14', 'RESET_KONFIRMASI_TAHAP1_LINGKUP', to_jsonb(old),
       jsonb_build_object('status', 'BELUM_DIAJUKAN', 'alasan', 'Perbaikan data: lingkup bertambah ke 8 jenis survei sebelum trigger ada.'),
       localtimestamp
from old;
