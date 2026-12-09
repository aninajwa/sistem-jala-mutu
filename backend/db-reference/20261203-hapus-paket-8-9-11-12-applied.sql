-- MANUAL: run by the user in the Supabase SQL Editor on 2026-12-03 (project Jala-Mutu). Result: only paket 3 and 13 remain.
-- Deletes test packages 8, 9, 11, 12 and all their child rows. Permanent.
-- The workflow guard triggers (e.g. guard_stage2_pic_confirmation) refuse these deletes, so this script
-- turns triggers off ONLY inside this transaction (session_replication_role = replica, SET LOCAL).
-- Because FK checks are off too, it checks for orphan rows before COMMIT and aborts if any appear,
-- or if rows of paket 3 or 13 change. Any error = nothing is deleted.
-- After running it, rename this file to ...-applied.sql.

begin;
set local session_replication_role = replica;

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

-- Rows of one package in every table that references paket_kontrak.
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

-- Rows whose FK value has no parent, per single-column FK in public and app_private.
create function pg_temp.yatim() returns jsonb language plpgsql as $$
declare fk record; n bigint; result jsonb := '{}';
begin
  for fk in
    select c.conname, c.conrelid::regclass as child, ca.attname as child_col, c.confrelid::regclass as parent, pa.attname as parent_col
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace ns on ns.oid = cl.relnamespace
    join pg_attribute ca on ca.attrelid = c.conrelid and ca.attnum = c.conkey[1]
    join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
    where c.contype = 'f' and array_length(c.conkey, 1) = 1 and ns.nspname in ('public', 'app_private')
  loop
    execute format('select count(*) from %s x where x.%I is not null and not exists (select 1 from %s p where p.%I = x.%I)',
      fk.child, fk.child_col, fk.parent, fk.parent_col, fk.child_col) into n;
    if n > 0 then result := result || jsonb_build_object(fk.conname, n); end if;
  end loop;
  return result;
end $$;

create temp table sebelum as select pg_temp.jejak(3) a, pg_temp.jejak(13) b, pg_temp.yatim() y;

select pg_temp.hapus('public.paket_kontrak'::regclass, 'paket_id in (8,9,11,12)', 0);

do $$ begin
  if (select a from sebelum) is distinct from pg_temp.jejak(3) or (select b from sebelum) is distinct from pg_temp.jejak(13) then
    raise exception 'Data paket 3 atau 13 berubah; dibatalkan';
  end if;
  if pg_temp.yatim() is distinct from (select y from sebelum) then
    raise exception 'Ada baris yatim setelah hapus: %; dibatalkan', pg_temp.yatim();
  end if;
end $$;

set local session_replication_role = origin;
commit;

-- Expected after commit: only paket 3 and 13 remain.
select paket_id, nama_paket, status from public.paket_kontrak order by paket_id;
