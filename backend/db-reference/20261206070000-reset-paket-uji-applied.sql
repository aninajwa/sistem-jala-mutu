-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx (approved by the user in chat). Result: paket 3, 13, 14 deleted (57 tables);
-- new paket 29 UJI-ALUR-IRI-20261206, 30 UJI-KOREKSI-IRI-20261206, 31 UJI-MULTI-IRI-PCI-20261206. Guard triggers re-enabled (verified).
-- 2026-12-06: delete all test packages (3, 13, 14) with every child row, then create 3 clean DRAFT packages
-- for the R28 flow test. Data only (no schema change). One transaction: any error rolls everything back.
--
-- Kept: audit_trail rows (activity log, no FK), master data (balai, ruas, personel, alat, pengguna), and the files in
-- the storage buckets (rows that point to them are removed; files become orphans).
-- shortcut: the 4 guard triggers stage1_confirmation_gate_* are disabled inside this transaction only, because they
-- refuse deleting paket 3's old uji_coba rows (its Tahap 1 confirmation is stale). They are re-enabled before commit.

begin;

create temp table terhapus(tabel text primary key, n bigint) on commit drop;
create function pg_temp.hapus(tbl regclass, cond text, depth int) returns void language plpgsql as $$
declare fk record; k bigint;
begin
  if depth > 8 then raise exception 'Rantai FK terlalu dalam di %', tbl; end if;
  for fk in
    select c.conrelid::regclass as child, ca.attname as child_col, pa.attname as parent_col
    from pg_constraint c
    join pg_attribute ca on ca.attrelid = c.conrelid and ca.attnum = c.conkey[1]
    join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
    where c.contype = 'f' and c.confrelid = tbl and c.conrelid <> tbl
  loop
    perform pg_temp.hapus(fk.child, format('%I in (select %I from %s where %s)', fk.child_col, fk.parent_col, tbl, cond), depth + 1);
  end loop;
  execute format('delete from %s where %s', tbl, cond);
  get diagnostics k = row_count;
  if k > 0 then
    insert into pg_temp.terhapus as t values (tbl::text, k) on conflict (tabel) do update set n = t.n + excluded.n;
  end if;
end $$;

alter table public.uji_coba disable trigger stage1_confirmation_gate_uji_coba;
alter table public.uji_coba_seksi disable trigger stage1_confirmation_gate_uji_coba_seksi;
alter table public.uji_coba_pengukuran disable trigger stage1_confirmation_gate_uji_coba_pengukuran;
alter table public.hasil_parameter disable trigger stage1_confirmation_gate_hasil_parameter;

-- hasil_parameter points to uji_coba by (konteks, konteks_id) without a FK.
delete from public.hasil_parameter
where konteks = 'UJI_COBA' and konteks_id in (select uji_coba_id from public.uji_coba where paket_id in (3, 13, 14));
select pg_temp.hapus('public.paket_kontrak'::regclass, 'paket_id in (3, 13, 14)', 0);

alter table public.uji_coba enable trigger stage1_confirmation_gate_uji_coba;
alter table public.uji_coba_seksi enable trigger stage1_confirmation_gate_uji_coba_seksi;
alter table public.uji_coba_pengukuran enable trigger stage1_confirmation_gate_uji_coba_pengukuran;
alter table public.hasil_parameter enable trigger stage1_confirmation_gate_hasil_parameter;

select * from pg_temp.terhapus order by tabel;

-- New packages: same Balai (1), Penyedia (7), PPK and ruas (2) as the old test packages. Survey IDs: IRI = 1, PCI = 2.
with baru as (
  insert into public.paket_kontrak(nama_paket, nomor_kontrak, tahun_anggaran, balai_id, penyedia_id, nama_ppk, tgl_spmk, status, created_by)
  values ('UJI ALUR 1-6 · IRI', 'UJI-ALUR-IRI-20261206', 2026, 1, 7, 'PPK Ujian DKI-Jabar', date '2026-12-06', 'DRAFT', 3),
         ('UJI TINDAKAN PERBAIKAN · IRI', 'UJI-KOREKSI-IRI-20261206', 2026, 1, 7, 'PPK Ujian DKI-Jabar', date '2026-12-06', 'DRAFT', 3),
         ('UJI MULTI SURVEI · IRI + PCI', 'UJI-MULTI-IRI-PCI-20261206', 2026, 1, 7, 'PPK Ujian DKI-Jabar', date '2026-12-06', 'DRAFT', 3)
  returning paket_id, nomor_kontrak
), lingkup as (
  select b.paket_id, j.id as jenis_survei_id
  from baru b cross join lateral unnest(case when b.nomor_kontrak like 'UJI-MULTI-%' then array[1, 2] else array[1] end) as j(id)
), s as (
  insert into public.paket_survei_kontrak(paket_id, jenis_survei_id) select paket_id, jenis_survei_id from lingkup
), v as (
  insert into public.paket_survei_kontrak_versi(paket_id, versi, diubah_oleh) select paket_id, 1, 3 from baru
), l as (
  insert into public.lokasi_pekerjaan(paket_id, ruas_id, jenis_survei_id) select paket_id, 2, jenis_survei_id from lingkup
)
select paket_id, nomor_kontrak from baru order by paket_id;

commit;
