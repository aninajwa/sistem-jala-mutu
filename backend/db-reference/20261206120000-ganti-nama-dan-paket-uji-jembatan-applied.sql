-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx (approved by the user in chat: "Ya, jalankan"). Data only, no schema change.
-- Result: paket 33 renamed to UJI ALUR LENGKAP, paket 32 to UJI SURVEI JEMBATAN B (contract numbers kept, the demo
-- scripts use them); paket 29, 30, 31 (IRI test packages, master rows only: 4 + 4 + 3 + 3 rows) deleted;
-- new empty paket 34 UJI SURVEI JEMBATAN A (UJI-JBT-A-2026) with the same master data as paket 32.

begin;
update public.paket_kontrak set nama_paket = 'UJI ALUR LENGKAP'      where paket_id = 33 and nomor_kontrak = 'DEMO-A-JBT-2026';
update public.paket_kontrak set nama_paket = 'UJI SURVEI JEMBATAN B' where paket_id = 32 and nomor_kontrak = 'DEMO-B-JBT-2026';

delete from public.lokasi_pekerjaan           where paket_id in (29,30,31);
delete from public.paket_survei_kontrak       where paket_id in (29,30,31);
delete from public.paket_survei_kontrak_versi where paket_id in (29,30,31);
delete from public.paket_kontrak              where paket_id in (29,30,31);

with baru as (
  insert into public.paket_kontrak(nama_paket, nomor_kontrak, tahun_anggaran, balai_id, penyedia_id, nama_ppk, tgl_spmk, status, created_by)
  values ('UJI SURVEI JEMBATAN A', 'UJI-JBT-A-2026', 2026, 1, 7, 'PPK Ujian DKI-Jabar', date '2026-11-02', 'DRAFT', 3)
  returning paket_id
), s as (insert into public.paket_survei_kontrak(paket_id, jenis_survei_id) select paket_id, 4 from baru
), v as (insert into public.paket_survei_kontrak_versi(paket_id, versi, diubah_oleh) select paket_id, 1, 3 from baru
), l as (insert into public.lokasi_pekerjaan(paket_id, ruas_id, jenis_survei_id, jenis_pemeriksaan, target_volume, semester)
         select paket_id, 2, 4, 'Rutin', 3, 2 from baru)
select paket_id from baru;
commit;
