-- SUDAH DIPASANG di Supabase Jala-Mutu 2026-12-16, migrasi 20261216082258. Jangan dijalankan lagi.
-- Candidate ONLY. Review against complete isolated schema before install.
-- Keep legacy records with unknown provenance/status. No delete, no data backfill,
-- no new table grants. Unassigned, manually created records only are editable.

alter table public.alat_survei add column master_origin text,
 add column master_active boolean, add column master_version integer,
 add constraint p1_alat_manual_metadata check ((master_origin is null and master_active is null and master_version is null) or
  (master_origin is not distinct from 'manual' and master_active is not null and master_version is not null and master_version > 0));
alter table public.personel add column master_origin text,
 add column master_active boolean, add column master_version integer,
 add constraint p1_personel_manual_metadata check ((master_origin is null and master_active is null and master_version is null) or
  (master_origin is not distinct from 'manual' and master_active is not null and master_version is not null and master_version > 0));

create function app_private.p1_manual_admin_actor() returns integer
language plpgsql security definer set search_path='' as $$
declare actor integer;
begin
 if auth.uid() is null then raise exception 'Login diperlukan' using errcode='42501';end if;
 select u.pengguna_id into actor from public.pengguna u
 where u.auth_user_id=auth.uid() and not coalesce(u.terkunci,false)
 and exists(select 1 from public.pengguna_peran pp join public.peran r using(peran_id) where pp.pengguna_id=u.pengguna_id and r.nama='admin');
 if actor is null then raise exception 'Hanya Admin aktif boleh mengelola Data Master' using errcode='42501';end if;
 return actor;
end $$;
revoke all on function app_private.p1_manual_admin_actor() from public,anon,authenticated;

-- Return only safe, necessary fields; do not return NIK, contact, NPWP or addresses.
create function app_private.p1_admin_manual_master_read() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform app_private.p1_manual_admin_actor();
 return jsonb_build_object(
 'penyedia',coalesce((select jsonb_agg(jsonb_build_object('id',p.penyedia_id,'nama',p.nama) order by p.penyedia_id) from public.penyedia_jasa p),'[]'::jsonb),
 'survei',coalesce((select jsonb_agg(jsonb_build_object('id',j.jenis_survei_id,'nama',j.nama,'kode',j.kode) order by j.jenis_survei_id) from public.jenis_survei j where j.aktif is true),'[]'::jsonb),
 'alat',coalesce((select jsonb_agg(jsonb_build_object('id',a.alat_id,'version',a.master_version,'linked',exists(select 1 from public.penugasan_alat l where l.alat_id=a.alat_id) or exists(select 1 from public.kalibrasi_alat k where k.alat_id=a.alat_id),
 'data',jsonb_build_object('penyedia_id',a.penyedia_id,'jenis_survei_id',a.jenis_survei_id,'nama',a.nama_alat,'nomor_seri',a.nomor_seri,'kondisi',a.kondisi,'merek_tipe',a.merek_tipe,'kelas',a.kelas,'tahun_perolehan',a.tahun_perolehan,'milik_djbm',a.milik_djbm,'aktif',a.master_active)) order by a.alat_id) from public.alat_survei a where a.master_origin='manual'),'[]'::jsonb),
 'personel',coalesce((select jsonb_agg(jsonb_build_object('id',p.personel_id,'version',p.master_version,'linked',exists(select 1 from public.anggota_tim l where l.personel_id=p.personel_id) or exists(select 1 from public.kualifikasi_personel k where k.personel_id=p.personel_id),
 'data',jsonb_build_object('penyedia_id',p.penyedia_id,'nama',p.nama,'pendidikan',p.pendidikan,'pengalaman_tahun',p.pengalaman_tahun,'aktif',p.master_active)) order by p.personel_id) from public.personel p where p.master_origin='manual'),'[]'::jsonb));
end $$;
revoke all on function app_private.p1_admin_manual_master_read() from public,anon;
grant execute on function app_private.p1_admin_manual_master_read() to authenticated;
create function public.p1_admin_manual_master_read() returns jsonb language sql security invoker set search_path='' as $$select app_private.p1_admin_manual_master_read();$$;
revoke all on function public.p1_admin_manual_master_read() from public,anon;
grant execute on function public.p1_admin_manual_master_read() to authenticated;

create function app_private.p1_master_positive_id(value jsonb) returns integer
language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(value) is distinct from 'number' then raise exception 'ID tidak valid' using errcode='22023';end if;
 if (value::text)::numeric not between 1 and 2147483647 or trunc((value::text)::numeric)<>(value::text)::numeric then raise exception 'ID tidak valid' using errcode='22023';end if;
 return (value::text)::numeric::integer;
end $$;
revoke all on function app_private.p1_master_positive_id(jsonb) from public,anon,authenticated;

create function app_private.p1_admin_manual_master_save(p_kind text,p_id integer,p_expected_version integer,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor integer; org integer; survey integer; key text; allowed text[]; prior jsonb; after_value jsonb; row_id integer; v integer;
 alat public.alat_survei; person public.personel; yr integer; exp integer; active boolean;
begin
 actor:=app_private.p1_manual_admin_actor();
 if p_kind is null or p_kind not in ('alat','personel') or p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'Data master tidak valid' using errcode='22023';end if;
 if (p_id is null) <> (p_expected_version is null) or coalesce(p_id,1)<1 or coalesce(p_expected_version,1)<1 then raise exception 'ID atau versi tidak valid' using errcode='22023';end if;
 allowed:=case when p_kind='alat' then array['penyedia_id','jenis_survei_id','nama','nomor_seri','kondisi','merek_tipe','kelas','tahun_perolehan','milik_djbm','aktif'] else array['penyedia_id','nama','pendidikan','pengalaman_tahun','aktif'] end;
 if not (p_data ?& allowed) or exists(select 1 from jsonb_object_keys(p_data) as keys(key_name) where not (key_name=any(allowed))) then raise exception 'Kolom master tidak valid' using errcode='22023';end if;
 org:=app_private.p1_master_positive_id(p_data->'penyedia_id');
 if jsonb_typeof(p_data->'nama') is distinct from 'string' or length(btrim(p_data->>'nama')) not between 1 and 255 or jsonb_typeof(p_data->'aktif') is distinct from 'boolean' then raise exception 'Nama atau status tidak valid' using errcode='22023';end if;
 active:=(p_data->>'aktif')::boolean;
 -- Master writes in an organisation serialize against each other. This is not a global uniqueness claim.
 perform 1 from public.penyedia_jasa where penyedia_id=org for update;
 if not found then raise exception 'Organisasi penyedia tidak ditemukan' using errcode='22023';end if;
 if p_kind='alat' then
  survey:=app_private.p1_master_positive_id(p_data->'jenis_survei_id');
  if not exists(select 1 from public.jenis_survei where jenis_survei_id=survey and aktif is true) then raise exception 'Jenis survei tidak aktif atau tidak ditemukan' using errcode='22023';end if;
  foreach key in array array['nomor_seri','kondisi'] loop
   if jsonb_typeof(p_data->key) is distinct from 'string' or length(btrim(p_data->>key)) not between 1 and 255 then raise exception 'Nomor seri dan kondisi wajib diisi' using errcode='22023';end if;
  end loop;
  foreach key in array array['merek_tipe','kelas'] loop
   if jsonb_typeof(p_data->key) not in ('string','null') or length(btrim(p_data->>key))>255 then raise exception 'Metadata alat tidak valid' using errcode='22023';end if;
  end loop;
  if jsonb_typeof(p_data->'milik_djbm') is distinct from 'boolean' then raise exception 'Kepemilikan alat tidak valid' using errcode='22023';end if;
  if p_data->'tahun_perolehan'<>'null'::jsonb then
   yr:=app_private.p1_master_positive_id(p_data->'tahun_perolehan');
   if yr not between 1900 and 2100 then raise exception 'Tahun perolehan tidak valid' using errcode='22023';end if;
  end if;
  if p_id is not null then
   select * into alat from public.alat_survei where alat_id=p_id and master_origin='manual' for update;
   if not found then raise exception 'Referensi manual tidak ditemukan' using errcode='P0002';end if;
   if alat.master_version is distinct from p_expected_version then raise exception 'Versi master berubah' using errcode='PT409';end if;
   if alat.penyedia_id is distinct from org or alat.jenis_survei_id is distinct from survey then raise exception 'Organisasi dan jenis survei merupakan identitas tetap' using errcode='22023';end if;
   if exists(select 1 from public.penugasan_alat where alat_id=p_id) or exists(select 1 from public.kalibrasi_alat where alat_id=p_id) then raise exception 'Alat sudah digunakan; metadata master dikunci' using errcode='55000';end if;
   prior:=to_jsonb(alat);
  end if;
  if exists(select 1 from public.alat_survei a where a.penyedia_id=org and a.jenis_survei_id=survey and lower(btrim(a.nomor_seri))=lower(btrim(p_data->>'nomor_seri')) and a.alat_id is distinct from p_id) then raise exception 'Nomor seri sudah tercatat dalam organisasi dan jenis survei ini' using errcode='23505';end if;
  if p_id is null then
   insert into public.alat_survei(penyedia_id,jenis_survei_id,nama_alat,nomor_seri,kondisi,merek_tipe,kelas,tahun_perolehan,milik_djbm,master_origin,master_active,master_version)
   values(org,survey,btrim(p_data->>'nama'),btrim(p_data->>'nomor_seri'),btrim(p_data->>'kondisi'),nullif(btrim(p_data->>'merek_tipe'),''),nullif(btrim(p_data->>'kelas'),''),yr,(p_data->>'milik_djbm')::boolean,'manual',active,1) returning * into alat;
  else
   update public.alat_survei set nama_alat=btrim(p_data->>'nama'),nomor_seri=btrim(p_data->>'nomor_seri'),kondisi=btrim(p_data->>'kondisi'),merek_tipe=nullif(btrim(p_data->>'merek_tipe'),''),kelas=nullif(btrim(p_data->>'kelas'),''),tahun_perolehan=yr,milik_djbm=(p_data->>'milik_djbm')::boolean,master_active=active,master_version=master_version+1 where alat_id=p_id returning * into alat;
  end if;
  row_id:=alat.alat_id;v:=alat.master_version;after_value:=to_jsonb(alat);
 else
  if jsonb_typeof(p_data->'pendidikan') not in ('string','null') or length(btrim(p_data->>'pendidikan'))>255 then raise exception 'Pendidikan tidak valid' using errcode='22023';end if;
  if p_data->'pengalaman_tahun'<>'null'::jsonb then
   if jsonb_typeof(p_data->'pengalaman_tahun') is distinct from 'number' then raise exception 'Pengalaman tidak valid' using errcode='22023';end if;
   if (p_data->>'pengalaman_tahun')::numeric not between 0 and 2147483647 or trunc((p_data->>'pengalaman_tahun')::numeric)<>(p_data->>'pengalaman_tahun')::numeric then raise exception 'Pengalaman tidak valid' using errcode='22023';end if;
   exp:=(p_data->>'pengalaman_tahun')::numeric::integer;
  end if;
  if p_id is null then
   insert into public.personel(penyedia_id,nama,pendidikan,pengalaman_tahun,master_origin,master_active,master_version)
   values(org,btrim(p_data->>'nama'),nullif(btrim(p_data->>'pendidikan'),''),exp,'manual',active,1) returning * into person;
  else
   select * into person from public.personel where personel_id=p_id and master_origin='manual' for update;
   if not found then raise exception 'Referensi manual tidak ditemukan' using errcode='P0002';end if;
   if person.master_version is distinct from p_expected_version then raise exception 'Versi master berubah' using errcode='PT409';end if;
   if person.penyedia_id is distinct from org then raise exception 'Organisasi merupakan identitas tetap' using errcode='22023';end if;
   if exists(select 1 from public.anggota_tim where personel_id=p_id) or exists(select 1 from public.kualifikasi_personel where personel_id=p_id) then raise exception 'Personel sudah digunakan; metadata master dikunci' using errcode='55000';end if;
   prior:=to_jsonb(person)-'nik_internal';
   update public.personel set nama=btrim(p_data->>'nama'),pendidikan=nullif(btrim(p_data->>'pendidikan'),''),pengalaman_tahun=exp,master_active=active,master_version=master_version+1 where personel_id=p_id returning * into person;
  end if;
  row_id:=person.personel_id;v:=person.master_version;after_value:=to_jsonb(person)-'nik_internal';
 end if;
 insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_lama,nilai_baru,waktu)
 values(actor,case when p_kind='alat' then 'alat_survei' else 'personel' end,row_id::text,case when p_id is null then 'CREATE_MASTER_MANUAL' else 'UPDATE_MASTER_MANUAL' end,prior,after_value,localtimestamp);
 return jsonb_build_object('id',row_id,'version',v,'kind',p_kind);
end $$;
revoke all on function app_private.p1_admin_manual_master_save(text,integer,integer,jsonb) from public,anon;
grant execute on function app_private.p1_admin_manual_master_save(text,integer,integer,jsonb) to authenticated;
create function public.p1_admin_manual_master_save(p_kind text,p_id integer,p_expected_version integer,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select app_private.p1_admin_manual_master_save(p_kind,p_id,p_expected_version,p_data);$$;
revoke all on function public.p1_admin_manual_master_save(text,integer,integer,jsonb) from public,anon;
grant execute on function public.p1_admin_manual_master_save(text,integer,integer,jsonb) to authenticated;

-- New links must never use inactive manual records. Lock the target row to serialize
-- with Admin updates. Existing historical links remain readable. No direct table grants.
create function app_private.p1_manual_assignment_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare enabled boolean;
begin
 if tg_table_name='penugasan_alat' then
  select master_active into enabled from public.alat_survei where alat_id=new.alat_id for update;
 elsif tg_table_name='anggota_tim' then
  select master_active into enabled from public.personel where personel_id=new.personel_id for update;
 else raise exception 'Tabel tidak didukung' using errcode='22023';end if;
 if enabled is false then raise exception 'Referensi manual nonaktif tidak dapat ditugaskan' using errcode='55000';end if;
 return new;
end $$;
revoke all on function app_private.p1_manual_assignment_guard() from public,anon,authenticated;
create trigger p1_alat_assignment_active before insert or update of alat_id on public.penugasan_alat for each row execute function app_private.p1_manual_assignment_guard();
create trigger p1_personel_assignment_active before insert or update of personel_id on public.anggota_tim for each row execute function app_private.p1_manual_assignment_guard();

-- A manual record may only be edited by the versioned Admin RPC before use.
-- Other legacy RPCs cannot overwrite identity/metadata silently. An unchanged
-- row update remains compatible with the existing workflow.
create function app_private.p1_manual_record_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.master_origin='manual' and to_jsonb(new) is distinct from to_jsonb(old) then
  if new.master_origin is distinct from old.master_origin or new.master_version is distinct from old.master_version+1 then raise exception 'Referensi manual memerlukan mutasi master berversi' using errcode='55000';end if;
  perform app_private.p1_manual_admin_actor();
 end if;
 return new;
end $$;
revoke all on function app_private.p1_manual_record_guard() from public,anon,authenticated;
create trigger p1_alat_manual_guard before update on public.alat_survei for each row execute function app_private.p1_manual_record_guard();
create trigger p1_personel_manual_guard before update on public.personel for each row execute function app_private.p1_manual_record_guard();
-- Retain old shape, add provenance/status for manual records only.
create or replace function public.admin_baca_data_master()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.pengguna as caller
    join public.pengguna_peran as assignment on assignment.pengguna_id = caller.pengguna_id
    join public.peran as role_catalog on role_catalog.peran_id = assignment.peran_id
    where caller.auth_user_id = auth.uid()
      and not coalesce(caller.terkunci, false)
      and role_catalog.nama = 'admin'
  ) then
    raise exception 'Hanya Admin aktif boleh membaca Data Master' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'balai', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.balai_id, 'kode', b.kode, 'nama', b.nama, 'provinsi', b.provinsi,
        'wilayah_kerja', b.wilayah_kerja, 'aktif', coalesce(b.aktif, false)
      ) order by b.nama)
      from public.balai as b), '[]'::jsonb),
    'jenis_survei', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', j.jenis_survei_id, 'kode', j.kode, 'nama', j.nama, 'metode_uji', j.metode_uji,
        'satuan_volume', j.satuan_volume, 'aktif', coalesce(j.aktif, false)
      ) order by j.kode)
      from public.jenis_survei as j), '[]'::jsonb),
    'alat', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.alat_id, 'nama', a.nama_alat, 'jenis_survei_id', a.jenis_survei_id, 'merek_tipe', a.merek_tipe,
        'nomor_seri', a.nomor_seri, 'kelas', a.kelas, 'tahun_perolehan', a.tahun_perolehan, 'kondisi', a.kondisi,
        'milik_djbm', a.milik_djbm, 'penyedia', p.nama, 'master_origin', a.master_origin, 'master_active', a.master_active
      ) order by a.nama_alat, a.alat_id)
      from public.alat_survei as a
      left join public.penyedia_jasa as p on p.penyedia_id = a.penyedia_id), '[]'::jsonb),
    'personel', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.personel_id, 'nama', s.nama, 'penyedia', p.nama,
        'pendidikan', s.pendidikan, 'pengalaman_tahun', s.pengalaman_tahun, 'master_origin', s.master_origin, 'master_active', s.master_active
      ) order by s.nama, s.personel_id)
      from public.personel as s
      left join public.penyedia_jasa as p on p.penyedia_id = s.penyedia_id), '[]'::jsonb)
  );
end;
$function$;

alter function public.admin_baca_data_master() owner to postgres;
revoke all on function public.admin_baca_data_master() from public, anon, authenticated;
grant execute on function public.admin_baca_data_master() to authenticated;
