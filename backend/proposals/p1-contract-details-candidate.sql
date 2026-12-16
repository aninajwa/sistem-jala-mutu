-- SUDAH DIPASANG di Supabase Jala-Mutu 2026-12-16, migrasi 20261216082129. Jangan dijalankan lagi.
-- Candidate only. Do not execute on production. Requires applied owner-scoped
-- assert_persiapan_editable (20261201010000) and existing ubah_paket_draft wrapper.
-- Explicit contract facts, no inferred dates or termin formula. Existing rows stay NULL.

alter table public.paket_kontrak add column durasi_hari_kalender integer check (durasi_hari_kalender > 0);
create or replace function app_private.ubah_paket_draft(p_paket_id integer, p_patch jsonb)
returns public.paket_kontrak language plpgsql security definer set search_path = '' as $$
declare actor_id integer; old_paket public.paket_kontrak; new_paket public.paket_kontrak; item_key text;
begin
 perform app_private.assert_persiapan_editable(p_paket_id);
 if auth.uid() is null then raise exception 'Login diperlukan' using errcode='42501'; end if;
 select p.pengguna_id into actor_id from public.pengguna p
 where p.auth_user_id=auth.uid() and not coalesce(p.terkunci,false)
 and exists (select 1 from public.pengguna_peran pp join public.peran r on r.peran_id=pp.peran_id where pp.pengguna_id=p.pengguna_id and r.nama='penyedia_jasa');
 if actor_id is null then raise exception 'Hanya Penyedia Jasa boleh mengubah draft' using errcode='42501'; end if;
 if p_patch is null or jsonb_typeof(p_patch)<>'object' or p_patch='{}'::jsonb then
  raise exception 'Perubahan paket tidak valid atau kosong' using errcode='22023'; end if;
 for item_key in select jsonb_object_keys(p_patch) loop
  if item_key not in ('nama_paket','nomor_kontrak','tahun_anggaran','nama_ppk','tgl_spmk','tgl_selesai','durasi_hari_kalender','expected_contract') then
   raise exception 'Kolum perubahan tidak dibenarkan' using errcode='22023'; end if;
 end loop;
 select * into old_paket from public.paket_kontrak where paket_id=p_paket_id for update;
 if not found then raise exception 'Paket tidak ditemukan' using errcode='P0002'; end if;
 if old_paket.status is distinct from 'DRAFT' then
  raise exception 'Hanya paket berstatus DRAFT boleh diubah' using errcode='55000'; end if;
 -- Direct RPC must also forbid Admin workflow writes (including multi-role accounts).
 if exists(select 1 from public.pengguna_peran pp join public.peran r using(peran_id) where pp.pengguna_id=actor_id and r.nama='admin') then
  raise exception 'Admin hanya boleh membaca workflow' using errcode='42501'; end if;
 if p_patch ? 'expected_contract' then
  if p_patch->'expected_contract' is distinct from jsonb_build_object('tgl_spmk',old_paket.tgl_spmk,'tgl_selesai',old_paket.tgl_selesai,'durasi_hari_kalender',old_paket.durasi_hari_kalender) then
   raise exception 'Informasi kontrak berubah. Muat ulang.' using errcode='PT409'; end if;
 elsif p_patch ? 'tgl_selesai' or p_patch ? 'durasi_hari_kalender' or (p_patch ? 'tgl_spmk' and (old_paket.tgl_selesai is not null or old_paket.durasi_hari_kalender is not null) and p_patch->'tgl_spmk' is distinct from coalesce(to_jsonb(old_paket.tgl_spmk),'null'::jsonb)) then
  raise exception 'Informasi kontrak memerlukan pembacaan ulang' using errcode='PT409'; end if;
 if p_patch - 'expected_contract' = '{}'::jsonb then raise exception 'Perubahan kosong' using errcode='22023'; end if;
 new_paket:=old_paket;
 if p_patch ? 'nama_paket' then
  if jsonb_typeof(p_patch->'nama_paket')<>'string' or length(btrim(p_patch->>'nama_paket')) not between 1 and 255 then
   raise exception 'Nama paket tidak valid' using errcode='22023'; end if;
  new_paket.nama_paket:=btrim(p_patch->>'nama_paket');
 end if;
 if p_patch ? 'nomor_kontrak' then
  if jsonb_typeof(p_patch->'nomor_kontrak')<>'string' or length(btrim(p_patch->>'nomor_kontrak')) not between 1 and 100 then
   raise exception 'Nomor kontrak tidak valid' using errcode='22023'; end if;
  new_paket.nomor_kontrak:=btrim(p_patch->>'nomor_kontrak');
 end if;
 if p_patch ? 'tahun_anggaran' then
  if jsonb_typeof(p_patch->'tahun_anggaran')<>'number' then raise exception 'Tahun tidak valid' using errcode='22023';end if;
  if (p_patch->>'tahun_anggaran')::numeric not between 2000 and 2100 or trunc((p_patch->>'tahun_anggaran')::numeric)<>(p_patch->>'tahun_anggaran')::numeric then
   raise exception 'Tahun tidak valid' using errcode='22023';end if;
  new_paket.tahun_anggaran:=(p_patch->>'tahun_anggaran')::numeric::integer;
 end if;
 if p_patch ? 'nama_ppk' then
  if jsonb_typeof(p_patch->'nama_ppk') not in ('string','null') or length(btrim(p_patch->>'nama_ppk'))>255 then
   raise exception 'Nama PPK tidak valid' using errcode='22023'; end if;
  new_paket.nama_ppk:=nullif(btrim(p_patch->>'nama_ppk'),'');
 end if;
 if p_patch ? 'tgl_spmk' then
  if p_patch->'tgl_spmk'='null'::jsonb then new_paket.tgl_spmk:=null;
  else
   if jsonb_typeof(p_patch->'tgl_spmk')<>'string' or (p_patch->>'tgl_spmk') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Tarikh SPMK mesti YYYY-MM-DD atau null' using errcode='22023';end if;
   begin new_paket.tgl_spmk:=(p_patch->>'tgl_spmk')::date;
   exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Tarikh SPMK tidak valid' using errcode='22023';end;
  end if;
 end if;
 if p_patch ? 'tgl_selesai' then
  if p_patch->'tgl_selesai'='null'::jsonb then new_paket.tgl_selesai:=null;
  else
   if jsonb_typeof(p_patch->'tgl_selesai')<>'string' or (p_patch->>'tgl_selesai') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Tanggal selesai tidak valid' using errcode='22023'; end if;
   begin new_paket.tgl_selesai:=(p_patch->>'tgl_selesai')::date;
   exception when invalid_datetime_format or datetime_field_overflow then raise exception 'Tanggal selesai tidak valid' using errcode='22023'; end;
  end if;
 end if;
 if p_patch ? 'durasi_hari_kalender' then
  if p_patch->'durasi_hari_kalender'='null'::jsonb then new_paket.durasi_hari_kalender:=null;
  else
   if jsonb_typeof(p_patch->'durasi_hari_kalender')<>'number' then raise exception 'Durasi harus bilangan bulat positif' using errcode='22023'; end if;
   if (p_patch->>'durasi_hari_kalender')::numeric not between 1 and 2147483647 or trunc((p_patch->>'durasi_hari_kalender')::numeric)<>(p_patch->>'durasi_hari_kalender')::numeric then raise exception 'Durasi harus bilangan bulat positif' using errcode='22023'; end if;
   new_paket.durasi_hari_kalender:=(p_patch->>'durasi_hari_kalender')::integer;
  end if;
 end if;
 if (p_patch ? 'tgl_spmk' or p_patch ? 'tgl_selesai' or p_patch ? 'durasi_hari_kalender') and new_paket.tgl_selesai is not null and (new_paket.tgl_spmk is null or new_paket.tgl_selesai<new_paket.tgl_spmk) then
  raise exception 'Tanggal selesai memerlukan SPMK yang tidak lebih akhir' using errcode='22023'; end if;
 if (p_patch ? 'tgl_spmk' or p_patch ? 'durasi_hari_kalender') and new_paket.durasi_hari_kalender is not null and new_paket.tgl_spmk is null then
  raise exception 'Durasi memerlukan tanggal SPMK' using errcode='22023'; end if;
 if to_jsonb(new_paket)=to_jsonb(old_paket) then return old_paket;end if;
 update public.paket_kontrak set nama_paket=new_paket.nama_paket,nomor_kontrak=new_paket.nomor_kontrak,
 tahun_anggaran=new_paket.tahun_anggaran,nama_ppk=new_paket.nama_ppk,tgl_spmk=new_paket.tgl_spmk, tgl_selesai=new_paket.tgl_selesai, durasi_hari_kalender=new_paket.durasi_hari_kalender
 where paket_id=p_paket_id returning * into new_paket;
 insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_lama,nilai_baru,waktu)
 values (actor_id,'paket_kontrak',p_paket_id::text,'UPDATE_DRAFT',to_jsonb(old_paket),to_jsonb(new_paket),localtimestamp);
 return new_paket;
end $$;
revoke all on function app_private.ubah_paket_draft(integer,jsonb) from public,anon;
grant execute on function app_private.ubah_paket_draft(integer,jsonb) to authenticated;
