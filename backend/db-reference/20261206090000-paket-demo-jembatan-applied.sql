-- 2026-12-06: two equal DEMO packages for the live demo (request Peserta B): Paket A = latihan, Paket B = live demo.
-- Survey: Jembatan only. Same Balai (1), Penyedia (7), PPK and ruas (2) as the other test packages; different IDs and
-- contract numbers. Data only: no schema change, no other package touched. Starts at DRAFT (Tahap 0); every later
-- status is produced through the app by Penyedia/Balai (and Direktorat for Audit 3), never written here.
-- Safe to re-run: a package is only inserted when its contract number does not exist yet.
-- SPMK 2026-11-02 so the first 14-day Verval period (from the daily survey dates) can be complete before 2026-12-06.

begin;

with baru as (
  insert into public.paket_kontrak(nama_paket, nomor_kontrak, tahun_anggaran, balai_id, penyedia_id, nama_ppk, tgl_spmk, status, created_by)
  select v.nama, v.nomor, 2026, 1, 7, 'PPK Ujian DKI-Jabar', date '2026-11-02', 'DRAFT', 3
  from (values ('DEMO A (LATIHAN) · Survei Kondisi Jembatan · SIMULASI', 'DEMO-A-JBT-2026'),
               ('DEMO B (LIVE) · Survei Kondisi Jembatan · SIMULASI', 'DEMO-B-JBT-2026')) v(nama, nomor)
  where not exists (select 1 from public.paket_kontrak p where p.nomor_kontrak = v.nomor)
  returning paket_id, nomor_kontrak
), s as (
  insert into public.paket_survei_kontrak(paket_id, jenis_survei_id) select paket_id, 4 from baru
), v as (
  insert into public.paket_survei_kontrak_versi(paket_id, versi, diubah_oleh) select paket_id, 1, 3 from baru
), l as (
  insert into public.lokasi_pekerjaan(paket_id, ruas_id, jenis_survei_id, jenis_pemeriksaan, target_volume, semester)
  select paket_id, 2, 4, 'Rutin', 3, 2 from baru
)
select paket_id, nomor_kontrak from baru order by paket_id;

commit;

-- Check: select paket_id, nomor_kontrak, status from public.paket_kontrak where nomor_kontrak like 'DEMO-_-JBT-2026';
-- Reset Paket A only (after explicit approval): delete with the recursive helper of 20261206070000-reset-paket-uji
-- for nomor_kontrak = 'DEMO-A-JBT-2026', then re-run this file (it recreates only the missing package).
