-- 2026-12-03, approved by the user in chat: delete test packages except paket 3
-- (UJIAN - Survei Jalan DKI Jakarta-Jawa Barat) and create one fresh DRAFT package for the R28 flow test.
-- Data only (no schema change). Storage files of deleted packages are left in the bucket.
--
-- Result: paket 13 created; paket 4, 5, 6, 7 deleted.
-- Paket 8, 9, 11, 12 NOT deleted: trigger app_private.guard_stage2_pic_confirmation refuses the delete
-- ("Tahap 2 terkunci: konfirmasi PIC belum berlaku untuk rekod Stage 1 terkini"). Triggers were not disabled.

-- 1) New test package (copies balai, penyedia, PPK, ruas and survey type of paket 3).
with baru as (
  insert into public.paket_kontrak(nama_paket, nomor_kontrak, tahun_anggaran, balai_id, penyedia_id, nama_ppk, tgl_spmk, status, created_by)
  values ('UJI ALUR R28 - Survei Jalan DKI Jakarta-Jawa Barat', 'UJI-R28-20261203', 2026, 1, 7, 'PPK Ujian DKI-Jabar', date '2026-12-03', 'DRAFT', 3)
  returning paket_id
), s as (
  insert into public.paket_survei_kontrak(paket_id, jenis_survei_id) select paket_id, 1 from baru
), v as (
  insert into public.paket_survei_kontrak_versi(paket_id, versi, diubah_oleh) select paket_id, 1, 3 from baru
), l as (
  insert into public.lokasi_pekerjaan(paket_id, ruas_id, jenis_survei_id) select paket_id, 2, 1 from baru
)
select paket_id from baru;

-- 2) Delete each package with its child rows (children first, following FKs), one savepoint per package.
--    Aborts everything if rows of paket 3 or 13 change.
begin;
create function pg_temp.hapus(tbl regclass, cond text, depth int) returns void language plpgsql as $$
declare fk record;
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
end $$;
create function pg_temp.jejak(p int) returns jsonb language plpgsql as $$
declare fk record; n bigint; result jsonb := '{}';
begin
  for fk in
    select c.conrelid::regclass as t, a.attname as col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.paket_kontrak'::regclass
  loop
    execute format('select count(*) from %s where %I = %s', fk.t, fk.col, p) into n;
    result := result || jsonb_build_object(fk.t::text, n);
  end loop;
  return result;
end $$;
create temp table hasil(paket_id int, ok boolean, pesan text);
create temp table sebelum as select pg_temp.jejak(3) a, pg_temp.jejak(13) b;
do $$
declare id int;
begin
  foreach id in array array[4,5,6,7,8,9,11,12] loop
    begin
      perform pg_temp.hapus('public.paket_kontrak'::regclass, format('paket_id = %s', id), 0);
      insert into hasil values (id, true, null);
    exception when others then
      insert into hasil values (id, false, sqlerrm);
    end;
  end loop;
  if (select a from sebelum) is distinct from pg_temp.jejak(3) or (select b from sebelum) is distinct from pg_temp.jejak(13) then
    raise exception 'Data paket 3 atau 13 berubah; semua dibatalkan';
  end if;
end $$;
select * from hasil order by paket_id;
commit;
