-- SUDAH DIPASANG di Supabase Jala-Mutu 2026-12-16, migrasi 20261216134410. Jangan dijalankan lagi.
-- AKTIVASI: setelah dipasang, setiap kegiatan harian BARU wajib memakai lokasi dan objek. Pasang bersama
-- P1_WORK_OBJECTS_ENABLED=true, lalu PIC Balai mendaftarkan objek dahulu. Bila gate tetap false, kegiatan baru ditolak.
-- P1 internal object context. CANDIDATE ONLY: requires P1 location/assignment,
-- V2 manual master (positive ID helper), V3 assignment, baseline R28 and scope.
-- No official asset code is generated. PIC records a reference from the contract/source.
-- Identity is internal; existing lokasi_pekerjaan and historical rows are not backfilled.
-- Run only in a disposable DB after reviewing actual schema and function definitions.

create table public.p1_objek_pekerjaan (
  objek_id integer generated always as identity primary key,
  lokasi_id integer not null references public.lokasi_pekerjaan(lokasi_id) on delete restrict,
  referensi_objek text not null check(length(btrim(referensi_objek)) between 1 and 255),
  referensi_sumber text not null check(length(btrim(referensi_sumber)) between 1 and 1000),
  varian text check(varian is null or length(btrim(varian)) between 1 and 100),
  aktif boolean not null default true,
  versi integer not null default 1 check(versi >= 1),
  dibuat_oleh integer not null references public.pengguna(pengguna_id),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp(),
  unique(objek_id,lokasi_id)
);
create index p1_objek_lokasi_idx on public.p1_objek_pekerjaan(lokasi_id);
create unique index p1_objek_reference_unique on public.p1_objek_pekerjaan
 (lokasi_id, lower(btrim(referensi_objek)), coalesce(varian,''));
alter table public.p1_objek_pekerjaan enable row level security;
revoke all on public.p1_objek_pekerjaan from public,anon,authenticated;
revoke all on sequence public.p1_objek_pekerjaan_objek_id_seq from public,anon,authenticated;

-- The FK pair is independent of mutable JSON and prevents a dangling or foreign
-- location/object pair. Legacy rows remain NULL; no migration of old approvals.
alter table public.stage3_r28_harian
 add column lokasi_id integer references public.lokasi_pekerjaan(lokasi_id) on delete restrict,
 add column objek_id integer,
 add constraint p1_harian_objek_lokasi_fk foreign key(objek_id,lokasi_id)
   references public.p1_objek_pekerjaan(objek_id,lokasi_id) on delete restrict,
 add constraint p1_harian_objek_pair check ((lokasi_id is null)=(objek_id is null)),
 add constraint p1_harian_objek_json check (
  (case when lokasi_id is null then not (data ? 'locationId') else data->'locationId' is not distinct from to_jsonb(lokasi_id) end) and
  (case when objek_id is null then not (data ? 'objectId') else data->'objectId' is not distinct from to_jsonb(objek_id) end));
create index p1_harian_location_idx on public.stage3_r28_harian(lokasi_id) where lokasi_id is not null;
create index p1_harian_object_idx on public.stage3_r28_harian(objek_id) where objek_id is not null;

-- Freeze linked location identity, not volume, attachments or other metadata.
create function app_private.p1_linked_location_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (new.paket_id,new.ruas_id,new.jenis_survei_id,new.semester,new.jembatan_id,new.lereng_id)
     is distinct from (old.paket_id,old.ruas_id,old.jenis_survei_id,old.semester,old.jembatan_id,old.lereng_id)
 and (exists(select 1 from public.p1_objek_pekerjaan o where o.lokasi_id=old.lokasi_id)
   or exists(select 1 from public.stage3_r28_harian h where h.lokasi_id=old.lokasi_id)) then
  raise exception 'Identitas lokasi sudah digunakan; pertahankan histori dan gunakan lokasi baru' using errcode='55000';
 end if;
 return new;
end $$;
revoke all on function app_private.p1_linked_location_guard() from public,anon,authenticated;
create trigger p1_linked_location_identity before update of paket_id,ruas_id,jenis_survei_id,semester,jembatan_id,lereng_id
 on public.lokasi_pekerjaan for each row execute function app_private.p1_linked_location_guard();

-- These are the existing internal survey/method vocabulary from the R28 forms,
-- not external codes or additional survey types. RNI has no method variant here.
create function app_private.p1_object_variants(p_kode text) returns text[]
language sql immutable set search_path='' as $$
 select case p_kode
  when 'IRI' then array['Kelas 1','Kelas 3']
  when 'PCI' then array['Manual','AI']
  when 'LENDUTAN' then array['FWD','LWD']
  when 'JEMBATAN' then array['Inventarisasi','Detail','Rutin','Khusus']
  when 'LERENG' then array['Inventarisasi baru','Inventarisasi ulang','Inventarisasi cepat','Inspeksi rutin','Inspeksi berkala','Inspeksi khusus']
  when 'DRAINASE' then array['Saluran samping jalan','Saluran tengah jalan','Gorong-gorong','Saluran terjunan lereng']
  when 'LALU_LINTAS' then array['Durasi pendek','Menerus']
  when 'RNI' then array[]::text[] else null::text[] end;
$$;
revoke all on function app_private.p1_object_variants(text) from public,anon,authenticated;

-- The read scope includes historical out-of-scope locations and objects for
-- traceability, but selectable=false prevents their use in new work.
create function app_private.p1_read_work_objects(p_paket_id integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform app_private.baca_scope_survei_kontrak(array[p_paket_id]);
 return jsonb_build_object('paket_id',p_paket_id,
  'scope_version',(select v.versi from public.paket_survei_kontrak_versi v where v.paket_id=p_paket_id),
  'locations',coalesce((select jsonb_agg(jsonb_build_object(
    'lokasi_id',l.lokasi_id,'paket_id',l.paket_id,'ruas_id',l.ruas_id,'jenis_survei_id',l.jenis_survei_id,
    'semester',l.semester,'jembatan_id',l.jembatan_id,'lereng_id',l.lereng_id,'nomor_ruas',r.nomor_ruas,'nama_ruas',r.nama_ruas,
    'kode_survei',j.kode,'nama_survei',j.nama,
    'selectable',coalesce(r.ruas_id is not null and j.aktif is true and app_private.p1_object_variants(j.kode) is not null
       and (l.jembatan_id is null or j.kode='JEMBATAN') and (l.lereng_id is null or j.kode='LERENG')
       and exists(select 1 from public.paket_survei_kontrak_versi v where v.paket_id=p_paket_id and v.versi>0)
       and exists(select 1 from public.paket_survei_kontrak s where s.paket_id=p_paket_id and s.jenis_survei_id=l.jenis_survei_id),false))
    order by l.lokasi_id) from public.lokasi_pekerjaan l join public.paket_kontrak p on p.paket_id=l.paket_id
    left join public.ruas_jalan r on r.ruas_id=l.ruas_id and r.balai_id=p.balai_id
    left join public.jenis_survei j on j.jenis_survei_id=l.jenis_survei_id where l.paket_id=p_paket_id),'[]'::jsonb),
  'objects',coalesce((select jsonb_agg(jsonb_build_object(
    'objek_id',o.objek_id,'lokasi_id',o.lokasi_id,'referensi_objek',o.referensi_objek,'referensi_sumber',o.referensi_sumber,
    'varian',o.varian,'aktif',o.aktif,'versi',o.versi,'linked',exists(select 1 from public.stage3_r28_harian h where h.objek_id=o.objek_id))
    order by o.objek_id) from public.p1_objek_pekerjaan o join public.lokasi_pekerjaan l on l.lokasi_id=o.lokasi_id
    where l.paket_id=p_paket_id),'[]'::jsonb));
end $$;
revoke all on function app_private.p1_read_work_objects(integer) from public,anon;
grant execute on function app_private.p1_read_work_objects(integer) to authenticated;
create function public.p1_read_work_objects(p_paket_id integer) returns jsonb
language sql stable security invoker set search_path='' as $$select app_private.p1_read_work_objects(p_paket_id);$$;
revoke all on function public.p1_read_work_objects(integer) from public,anon;
grant execute on function public.p1_read_work_objects(integer) to authenticated;

-- Shared authoritative location resolver. Never trust a road name, survey name,
-- object code or package ID supplied by the UI. The caller holds the package lock.
create function app_private.p1_resolve_work_location(p_paket_id integer,p_lokasi_id integer,p_jenis_id integer default null,p_ruas_id integer default null)
returns public.lokasi_pekerjaan language plpgsql security definer set search_path='' as $$
declare loc public.lokasi_pekerjaan;
begin
 select l.* into loc from public.lokasi_pekerjaan l join public.paket_kontrak p on p.paket_id=l.paket_id
 join public.ruas_jalan r on r.ruas_id=l.ruas_id and r.balai_id=p.balai_id
 join public.jenis_survei j on j.jenis_survei_id=l.jenis_survei_id and j.aktif is true
 join public.paket_survei_kontrak s on s.paket_id=l.paket_id and s.jenis_survei_id=l.jenis_survei_id
 join public.paket_survei_kontrak_versi v on v.paket_id=l.paket_id and v.versi>0
 where l.paket_id=p_paket_id and l.lokasi_id=p_lokasi_id
 and (p_jenis_id is null or l.jenis_survei_id=p_jenis_id) and (p_ruas_id is null or l.ruas_id=p_ruas_id)
 and app_private.p1_object_variants(j.kode) is not null
 and (l.jembatan_id is null or j.kode='JEMBATAN') and (l.lereng_id is null or j.kode='LERENG') for share of l,r,j,s,v;
 if not found then raise exception 'Lokasi tidak sesuai paket, ruas, Balai atau lingkup survei' using errcode='22023';end if;
 return loc;
end $$;
revoke all on function app_private.p1_resolve_work_location(integer,integer,integer,integer) from public,anon,authenticated;

create function app_private.p1_save_work_object(p_paket_id integer,p_id integer,p_expected_version integer,p_scope_version integer,p_lokasi_id integer,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor integer; pkg public.paket_kontrak; loc public.lokasi_pekerjaan; o public.p1_objek_pekerjaan;
 prior jsonb; k text; code text; variants text[]; v_scope integer; label text; source_ref text; variant text; active boolean;
begin
 if auth.uid() is null then raise exception 'Login diperlukan' using errcode='42501';end if;
 select u.pengguna_id into actor from public.pengguna u where u.auth_user_id=auth.uid() and not coalesce(u.terkunci,false);
 select * into pkg from public.paket_kontrak where paket_id=p_paket_id for update;
 if not found then raise exception 'Paket tidak ditemukan' using errcode='P0002';end if;
 perform app_private.assert_pic_package_road_scope(actor,p_paket_id,pkg.balai_id);
 select versi into v_scope from public.paket_survei_kontrak_versi where paket_id=p_paket_id;
 if v_scope is null or p_scope_version is distinct from v_scope then raise exception 'Lingkup berubah; muat ulang' using errcode='PT409';end if;
 if (p_id is null)<>(p_expected_version is null) or coalesce(p_id,1)<1 or coalesce(p_expected_version,1)<1 then
  raise exception 'ID atau versi tidak valid' using errcode='22023';end if;
 loc:=app_private.p1_resolve_work_location(p_paket_id,p_lokasi_id);
 select kode into code from public.jenis_survei where jenis_survei_id=loc.jenis_survei_id;
 variants:=app_private.p1_object_variants(code);
 if p_data is null or jsonb_typeof(p_data) is distinct from 'object' or not (p_data ?& array['referensi_objek','referensi_sumber','varian','aktif']) then
  raise exception 'Isian objek tidak lengkap' using errcode='22023';end if;
 for k in select jsonb_object_keys(p_data) loop
  if k not in ('referensi_objek','referensi_sumber','varian','aktif') then raise exception 'Kolom objek tidak dikenal' using errcode='22023';end if;
 end loop;
 if jsonb_typeof(p_data->'referensi_objek') is distinct from 'string' or length(btrim(p_data->>'referensi_objek')) not between 1 and 255
 or jsonb_typeof(p_data->'referensi_sumber') is distinct from 'string' or length(btrim(p_data->>'referensi_sumber')) not between 1 and 1000
 or jsonb_typeof(p_data->'aktif') is distinct from 'boolean' or jsonb_typeof(p_data->'varian') not in ('string','null') then
  raise exception 'Referensi objek/sumber atau status tidak valid' using errcode='22023';end if;
 label:=btrim(p_data->>'referensi_objek'); source_ref:=btrim(p_data->>'referensi_sumber'); variant:=p_data->>'varian'; active:=(p_data->>'aktif')::boolean;
 if variants is null or (cardinality(variants)=0 and variant is not null) or (cardinality(variants)>0 and (variant is null or not variant=any(variants))) then
  raise exception 'Varian tidak sesuai jenis survei' using errcode='22023';end if;
 if p_id is not null then
  select * into o from public.p1_objek_pekerjaan where objek_id=p_id and lokasi_id=p_lokasi_id for update;
  if not found then raise exception 'Objek tidak ditemukan dalam lokasi' using errcode='P0002';end if;
  if o.versi is distinct from p_expected_version then raise exception 'Objek berubah; muat ulang' using errcode='PT409';end if;
  if (o.referensi_objek,o.referensi_sumber,o.varian) is distinct from (label,source_ref,variant)
     and exists(select 1 from public.stage3_r28_harian h where h.objek_id=o.objek_id) then
    raise exception 'Objek sudah digunakan; identitas dan referensi historis dikunci' using errcode='55000';end if;
  prior:=to_jsonb(o);
  update public.p1_objek_pekerjaan set referensi_objek=label,referensi_sumber=source_ref,varian=variant,aktif=active,
   versi=versi+1,diubah_oleh=actor,updated_at=clock_timestamp() where objek_id=p_id returning * into o;
 else
  insert into public.p1_objek_pekerjaan(lokasi_id,referensi_objek,referensi_sumber,varian,aktif,dibuat_oleh,diubah_oleh)
   values(p_lokasi_id,label,source_ref,variant,active,actor,actor) returning * into o;
 end if;
 insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_lama,nilai_baru,waktu)
 values(actor,'p1_objek_pekerjaan',o.objek_id::text,case when p_id is null then 'CREATE_WORK_OBJECT' else 'UPDATE_WORK_OBJECT' end,prior,to_jsonb(o),localtimestamp);
 return jsonb_build_object('objek_id',o.objek_id,'lokasi_id',o.lokasi_id,'versi',o.versi,'scope_version',v_scope);
end $$;
revoke all on function app_private.p1_save_work_object(integer,integer,integer,integer,integer,jsonb) from public,anon;
grant execute on function app_private.p1_save_work_object(integer,integer,integer,integer,integer,jsonb) to authenticated;
create function public.p1_save_work_object(p_paket_id integer,p_id integer,p_expected_version integer,p_scope_version integer,p_lokasi_id integer,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$select app_private.p1_save_work_object($1,$2,$3,$4,$5,$6);$$;
revoke all on function public.p1_save_work_object(integer,integer,integer,integer,integer,jsonb) from public,anon;
grant execute on function public.p1_save_work_object(integer,integer,integer,integer,integer,jsonb) to authenticated;

-- Patch only the reviewed installed R28 save body. Preserve wrapper, privileges,
-- version check, Tahap 2 gate, raw data and existing 3B–6 re-review trigger.
-- New records require context after this patch; install FE/BE and enable gate together.
do $patch$
declare target regprocedure:=to_regprocedure('app_private.simpan_harian_r28(integer,integer,integer,text,integer,jsonb)'); body text; def text;
begin
 if target is null then raise exception 'P1: missing R28 daily save function';end if;
 select prosrc into body from pg_catalog.pg_proc where oid=target;
 if btrim(replace(body,chr(13),'')) is distinct from btrim(replace($old$
declare
  v_actor integer; v_package public.paket_kontrak; v_jenis integer; v_team public.tim_survei; v_alat integer;
  v_operator integer; v_driver integer; v_date date; v_time time; v_length numeric; v_key text;
  v_row public.stage3_r28_harian; v_session public.sesi_survei; v_old jsonb; v_status text;
begin
  select * into v_package from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider');
  perform app_private.assert_isian_penyedia_terbuka(p_paket_id);
  if coalesce((app_private.baca_produksi_r28(p_paket_id)->'pengajuan'->>'efektif')::boolean, false) is not true then
    raise exception 'Validasi produksi (Tahap 2) belum disetujui atau perlu diperiksa ulang' using errcode = '55000'; end if;
  v_jenis := app_private.jenis_survei_paket_r28(p_paket_id, p_jenis_survei_kode);
  if not exists (select 1 from public.lokasi_pekerjaan lp where lp.paket_id = p_paket_id and lp.ruas_id = p_ruas_id) then
    raise exception 'Ruas tidak berada dalam lokasi pekerjaan paket' using errcode = '22023'; end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 65536 then
    raise exception 'Data kegiatan harian tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_data) loop
    if v_key not in ('date','time','surveyType','road','lengthKm','trafficDurationMinutes','lane','direction','weather',
      'surfaceDry','glareFree','speedAndLaneCompliant','tool','operator','driver','poi','disturbances','eventNotes',
      'dailyToolCheck','rawValue','cleanedValue','cleaningReason','state','slopeFailureType','technicalData') then
      raise exception 'Isian kegiatan tidak dikenal: %', v_key using errcode = '22023'; end if;
    if jsonb_typeof(p_data->v_key) = 'array'
       or (jsonb_typeof(p_data->v_key) = 'object' and v_key not in ('dailyToolCheck', 'technicalData')) then
      raise exception 'Bentuk isian % tidak valid', v_key using errcode = '22023'; end if;
  end loop;
  if exists (select 1 from jsonb_each(coalesce(p_data->'dailyToolCheck', '{}')) e where jsonb_typeof(e.value) <> 'boolean')
     or exists (select 1 from jsonb_each(coalesce(p_data->'technicalData', '{}')) e where jsonb_typeof(e.value) <> 'string') then
    raise exception 'Pemeriksaan alat atau data teknis tidak valid' using errcode = '22023'; end if;
  v_status := coalesce(p_data->>'state', 'Tercatat');
  if v_status not in ('Tercatat', 'Survei Ulang', 'Ditahan') then raise exception 'Status kegiatan tidak valid' using errcode = '22023'; end if;
  if v_status = 'Survei Ulang' and length(btrim(coalesce(p_data->>'eventNotes', ''))) = 0 then
    raise exception 'Isi alasan survei ulang' using errcode = '22023'; end if;
  if coalesce(p_data->>'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Tanggal kegiatan wajib diisi' using errcode = '22023'; end if;
  v_date := (p_data->>'date')::date;
  if to_char(v_date, 'YYYY-MM-DD') <> p_data->>'date' then raise exception 'Tanggal kegiatan tidak valid' using errcode = '22023'; end if;
  if v_date > (now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal kegiatan tidak boleh di masa depan' using errcode = '22023'; end if;
  if coalesce(p_data->>'time', '') <> '' then
    if p_data->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Waktu kegiatan tidak valid' using errcode = '22023'; end if;
    v_time := (p_data->>'time')::time;
  end if;
  if jsonb_typeof(p_data->'lengthKm') is distinct from 'number' then raise exception 'Panjang kegiatan wajib berupa angka' using errcode = '22023'; end if;
  v_length := (p_data->>'lengthKm')::numeric;
  if v_length < 0 or v_length > 10000 then raise exception 'Panjang kegiatan di luar rentang' using errcode = '22023'; end if;
  if length(coalesce(p_data->>'lane', '')) > 255 or coalesce(p_data->>'direction', 'Normal') not in ('Normal', 'Opposite')
     or coalesce(p_data->>'weather', 'Cerah') not in ('Cerah', 'Berawan', 'Hujan') then
    raise exception 'Lajur, arah atau cuaca tidak valid' using errcode = '22023'; end if;
  if p_expected_version is null or p_expected_version < 0 then raise exception 'Versi tidak valid' using errcode = '22023'; end if;

  select * into v_team from public.tim_survei t where t.paket_id = p_paket_id and t.jenis_survei_id = v_jenis order by t.tim_id limit 1;
  if not found then raise exception 'Belum ada penugasan alat & personel Tahap 1 untuk jenis survei ini' using errcode = '55000'; end if;
  select pa.alat_id into v_alat from public.penugasan_alat pa
    join public.alat_survei a on a.alat_id = pa.alat_id and a.jenis_survei_id = v_jenis
    where pa.tim_id = v_team.tim_id and (pa.mulai is null or pa.mulai <= v_date) and (pa.selesai is null or pa.selesai >= v_date)
      and exists (select 1 from public.kalibrasi_alat k where k.alat_id = pa.alat_id
        and (k.tgl_kalibrasi is null or k.tgl_kalibrasi <= v_date) and k.berlaku_sd >= v_date
        and coalesce(k.status, '') not in ('DITOLAK', 'DICABUT'))
    order by pa.alat_id limit 1;
  if v_alat is null then raise exception 'Alat dikunci: tidak ada alat tim dengan kalibrasi berlaku pada tanggal kegiatan' using errcode = '55000'; end if;
  select m.personel_id into v_operator from public.anggota_tim m join public.personel p on p.personel_id = m.personel_id
    where m.tim_id = v_team.tim_id and lower(btrim(p.nama)) = lower(btrim(coalesce(p_data->>'operator', '')))
      and (m.mulai is null or m.mulai <= v_date) and (m.selesai is null or m.selesai >= v_date) order by m.anggota_id limit 1;
  select m.personel_id into v_driver from public.anggota_tim m join public.personel p on p.personel_id = m.personel_id
    where m.tim_id = v_team.tim_id and lower(btrim(p.nama)) = lower(btrim(coalesce(p_data->>'driver', '')))
      and (m.mulai is null or m.mulai <= v_date) and (m.selesai is null or m.selesai >= v_date) order by m.anggota_id limit 1;

  if p_sesi_id is null then
    if p_expected_version <> 0 then raise exception 'Kegiatan baru harus versi 0' using errcode = 'PT409'; end if;
    insert into public.sesi_survei(paket_id, tim_id, ruas_id, alat_id, operator_id, pengemudi_id, tanggal, jam_mulai,
      lajur, arah, cuaca, kondisi_permukaan, panjang_tercapai_km)
    values (p_paket_id, v_team.tim_id, p_ruas_id, v_alat, v_operator, v_driver, v_date, v_time,
      nullif(btrim(coalesce(p_data->>'lane', '')), ''), p_data->>'direction', p_data->>'weather',
      case when (p_data->>'surfaceDry')::boolean is false then 'Basah' else 'Kering' end, v_length)
    returning * into v_session;
    insert into public.stage3_r28_harian(sesi_id, paket_id, data, status, diubah_oleh)
    values (v_session.sesi_id, p_paket_id, p_data, v_status, v_actor) returning * into v_row;
  else
    select * into v_row from public.stage3_r28_harian h where h.sesi_id = p_sesi_id and h.paket_id = p_paket_id for update;
    if not found then raise exception 'Kegiatan harian R28 tidak ditemukan pada paket ini' using errcode = 'P0002'; end if;
    if v_row.versi <> p_expected_version then
      raise exception 'Kegiatan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
    select to_jsonb(s) || jsonb_build_object('r28', to_jsonb(v_row)) into v_old from public.sesi_survei s where s.sesi_id = p_sesi_id;
    update public.sesi_survei set tim_id = v_team.tim_id, ruas_id = p_ruas_id, alat_id = v_alat, operator_id = v_operator,
      pengemudi_id = v_driver, tanggal = v_date, jam_mulai = v_time, lajur = nullif(btrim(coalesce(p_data->>'lane', '')), ''),
      arah = p_data->>'direction', cuaca = p_data->>'weather',
      kondisi_permukaan = case when (p_data->>'surfaceDry')::boolean is false then 'Basah' else 'Kering' end,
      panjang_tercapai_km = v_length
    where sesi_id = p_sesi_id returning * into v_session;
    update public.stage3_r28_harian set data = p_data, status = v_status, versi = versi + 1, diubah_oleh = v_actor,
      updated_at = clock_timestamp() where sesi_id = p_sesi_id returning * into v_row;
  end if;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'sesi_survei', v_session.sesi_id::text, case when p_sesi_id is null then 'BUAT_HARIAN_R28' else 'UBAH_HARIAN_R28' end,
    v_old, to_jsonb(v_session) || jsonb_build_object('r28', to_jsonb(v_row)), localtimestamp);
  return app_private.baca_harian_r28(p_paket_id);
end $old$,chr(13),'')) then raise exception 'P1: daily save definition drift; review before install';end if;
 def:=pg_get_functiondef(target);
 if strpos(def,body)=0 then raise exception 'P1: cannot locate exact daily save body';end if;
 execute replace(def,body,$new$
declare
  v_actor integer; v_package public.paket_kontrak; v_jenis integer; v_team public.tim_survei; v_alat integer;
  v_operator integer; v_driver integer; v_date date; v_time time; v_length numeric; v_key text;
  v_row public.stage3_r28_harian; v_session public.sesi_survei; v_old jsonb; v_status text;
  v_location_id integer; v_object_id integer; v_old_location integer; v_old_object integer;
  v_old_road integer; v_old_survey integer; v_loc public.lokasi_pekerjaan; v_obj public.p1_objek_pekerjaan;
  v_variant_key text; v_expected_survey text;
begin
  select * into v_package from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.p1_assignment_actor(p_paket_id);
  perform app_private.assert_stage1_confirmation_access(p_paket_id, 'provider');
  perform app_private.assert_isian_penyedia_terbuka(p_paket_id);
  if coalesce((app_private.baca_produksi_r28(p_paket_id)->'pengajuan'->>'efektif')::boolean, false) is not true then
    raise exception 'Validasi produksi (Tahap 2) belum disetujui atau perlu diperiksa ulang' using errcode = '55000'; end if;
  v_jenis := app_private.jenis_survei_paket_r28(p_paket_id, p_jenis_survei_kode);
  if not exists (select 1 from public.lokasi_pekerjaan lp where lp.paket_id = p_paket_id and lp.ruas_id = p_ruas_id) then
    raise exception 'Ruas tidak berada dalam lokasi pekerjaan paket' using errcode = '22023'; end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 65536 then
    raise exception 'Data kegiatan harian tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_data) loop
    if v_key not in ('date','time','surveyType','road','lengthKm','trafficDurationMinutes','lane','direction','weather',
      'surfaceDry','glareFree','speedAndLaneCompliant','tool','operator','driver','poi','disturbances','eventNotes',
      'dailyToolCheck','rawValue','cleanedValue','cleaningReason','state','slopeFailureType','technicalData','locationId','objectId') then
      raise exception 'Isian kegiatan tidak dikenal: %', v_key using errcode = '22023'; end if;
    if jsonb_typeof(p_data->v_key) = 'array'
       or (jsonb_typeof(p_data->v_key) = 'object' and v_key not in ('dailyToolCheck', 'technicalData')) then
      raise exception 'Bentuk isian % tidak valid', v_key using errcode = '22023'; end if;
  end loop;
  if exists (select 1 from jsonb_each(coalesce(p_data->'dailyToolCheck', '{}')) e where jsonb_typeof(e.value) <> 'boolean')
     or exists (select 1 from jsonb_each(coalesce(p_data->'technicalData', '{}')) e where jsonb_typeof(e.value) <> 'string') then
    raise exception 'Pemeriksaan alat atau data teknis tidak valid' using errcode = '22023'; end if;
  -- New sessions need explicit work context. Legacy edits may keep unresolved
  -- identity only on the original road/survey; never guess an object for history.
  if p_sesi_id is not null then
    select h.lokasi_id,h.objek_id,s.ruas_id,t.jenis_survei_id
      into v_old_location,v_old_object,v_old_road,v_old_survey
    from public.stage3_r28_harian h join public.sesi_survei s on s.sesi_id=h.sesi_id and s.paket_id=h.paket_id
    join public.tim_survei t on t.tim_id=s.tim_id and t.paket_id=s.paket_id
    where h.paket_id=p_paket_id and h.sesi_id=p_sesi_id for update of h;
    if not found then raise exception 'Kegiatan harian R28 tidak ditemukan' using errcode='P0002';end if;
  end if;
  if (p_data ? 'locationId') <> (p_data ? 'objectId') then
    raise exception 'ID lokasi dan objek harus dipilih bersama' using errcode='22023';end if;
  if p_data ? 'locationId' then
    v_location_id:=app_private.p1_master_positive_id(p_data->'locationId');
    v_object_id:=app_private.p1_master_positive_id(p_data->'objectId');
  elsif v_old_location is not null then
    v_location_id:=v_old_location;v_object_id:=v_old_object;
    p_data:=p_data||jsonb_build_object('locationId',v_location_id,'objectId',v_object_id);
  elsif p_sesi_id is null or v_old_road is distinct from p_ruas_id or v_old_survey is distinct from v_jenis then
    raise exception 'Pilih lokasi dan objek pekerjaan yang sesuai' using errcode='22023';
  end if;
  if v_location_id is not null then
    v_loc:=app_private.p1_resolve_work_location(p_paket_id,v_location_id,v_jenis,p_ruas_id);
    select * into v_obj from public.p1_objek_pekerjaan where objek_id=v_object_id and lokasi_id=v_location_id for share;
    if not found or (not v_obj.aktif and v_object_id is distinct from v_old_object) then
      raise exception 'Objek tidak tersedia pada lokasi yang dipilih' using errcode='22023';end if;
    v_variant_key:=case p_jenis_survei_kode when 'IRI' then 'iriClass' when 'PCI' then 'pciMethod'
      when 'LENDUTAN' then 'method' when 'JEMBATAN' then 'inspection' when 'LERENG' then 'activity'
      when 'DRAINASE' then 'drainageObject' when 'LALU_LINTAS' then 'trafficMethod' else null end;
    v_expected_survey:=case p_jenis_survei_kode when 'IRI' then 'IRI' when 'PCI' then 'PCI'
      when 'LENDUTAN' then 'Lendutan' when 'JEMBATAN' then 'Jembatan' when 'LERENG' then 'Lereng'
      when 'DRAINASE' then 'Drainase' when 'LALU_LINTAS' then 'Lalu Lintas' when 'RNI' then 'RNI' else null end;
    if p_data->>'surveyType' is distinct from v_expected_survey or p_data->'technicalData'->>'assetId' is distinct from v_obj.referensi_objek
      or (v_variant_key is not null and p_data->'technicalData'->>v_variant_key is distinct from v_obj.varian) then
      raise exception 'Identitas atau varian data teknis tidak sesuai objek pekerjaan' using errcode='22023';end if;
  end if;
  v_status := coalesce(p_data->>'state', 'Tercatat');
  if v_status not in ('Tercatat', 'Survei Ulang', 'Ditahan') then raise exception 'Status kegiatan tidak valid' using errcode = '22023'; end if;
  if v_status = 'Survei Ulang' and length(btrim(coalesce(p_data->>'eventNotes', ''))) = 0 then
    raise exception 'Isi alasan survei ulang' using errcode = '22023'; end if;
  if coalesce(p_data->>'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Tanggal kegiatan wajib diisi' using errcode = '22023'; end if;
  v_date := (p_data->>'date')::date;
  if to_char(v_date, 'YYYY-MM-DD') <> p_data->>'date' then raise exception 'Tanggal kegiatan tidak valid' using errcode = '22023'; end if;
  if v_date > (now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal kegiatan tidak boleh di masa depan' using errcode = '22023'; end if;
  if coalesce(p_data->>'time', '') <> '' then
    if p_data->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Waktu kegiatan tidak valid' using errcode = '22023'; end if;
    v_time := (p_data->>'time')::time;
  end if;
  if jsonb_typeof(p_data->'lengthKm') is distinct from 'number' then raise exception 'Panjang kegiatan wajib berupa angka' using errcode = '22023'; end if;
  v_length := (p_data->>'lengthKm')::numeric;
  if v_length < 0 or v_length > 10000 then raise exception 'Panjang kegiatan di luar rentang' using errcode = '22023'; end if;
  if length(coalesce(p_data->>'lane', '')) > 255 or coalesce(p_data->>'direction', 'Normal') not in ('Normal', 'Opposite')
     or coalesce(p_data->>'weather', 'Cerah') not in ('Cerah', 'Berawan', 'Hujan') then
    raise exception 'Lajur, arah atau cuaca tidak valid' using errcode = '22023'; end if;
  if p_expected_version is null or p_expected_version < 0 then raise exception 'Versi tidak valid' using errcode = '22023'; end if;

  -- Team and tool come from the Tahap 1 assignment of this survey type.
  select * into v_team from public.tim_survei t where t.paket_id = p_paket_id and t.jenis_survei_id = v_jenis order by t.tim_id limit 1;
  if not found then raise exception 'Belum ada penugasan alat & personel Tahap 1 untuk jenis survei ini' using errcode = '55000'; end if;
  select pa.alat_id into v_alat from public.penugasan_alat pa
    join public.alat_survei a on a.alat_id = pa.alat_id and a.jenis_survei_id = v_jenis
    where pa.tim_id = v_team.tim_id and (pa.mulai is null or pa.mulai <= v_date) and (pa.selesai is null or pa.selesai >= v_date)
      and exists (select 1 from public.kalibrasi_alat k where k.alat_id = pa.alat_id
        and (k.tgl_kalibrasi is null or k.tgl_kalibrasi <= v_date) and k.berlaku_sd >= v_date
        and coalesce(k.status, '') not in ('DITOLAK', 'DICABUT'))
    order by pa.alat_id limit 1;
  if v_alat is null then raise exception 'Alat dikunci: tidak ada alat tim dengan kalibrasi berlaku pada tanggal kegiatan' using errcode = '55000'; end if;
  select m.personel_id into v_operator from public.anggota_tim m join public.personel p on p.personel_id = m.personel_id
    where m.tim_id = v_team.tim_id and lower(btrim(p.nama)) = lower(btrim(coalesce(p_data->>'operator', '')))
      and (m.mulai is null or m.mulai <= v_date) and (m.selesai is null or m.selesai >= v_date) order by m.anggota_id limit 1;
  select m.personel_id into v_driver from public.anggota_tim m join public.personel p on p.personel_id = m.personel_id
    where m.tim_id = v_team.tim_id and lower(btrim(p.nama)) = lower(btrim(coalesce(p_data->>'driver', '')))
      and (m.mulai is null or m.mulai <= v_date) and (m.selesai is null or m.selesai >= v_date) order by m.anggota_id limit 1;

  if p_sesi_id is null then
    if p_expected_version <> 0 then raise exception 'Kegiatan baru harus versi 0' using errcode = 'PT409'; end if;
    insert into public.sesi_survei(paket_id, tim_id, ruas_id, alat_id, operator_id, pengemudi_id, tanggal, jam_mulai,
      lajur, arah, cuaca, kondisi_permukaan, panjang_tercapai_km)
    values (p_paket_id, v_team.tim_id, p_ruas_id, v_alat, v_operator, v_driver, v_date, v_time,
      nullif(btrim(coalesce(p_data->>'lane', '')), ''), p_data->>'direction', p_data->>'weather',
      case when (p_data->>'surfaceDry')::boolean is false then 'Basah' else 'Kering' end, v_length)
    returning * into v_session;
    insert into public.stage3_r28_harian(sesi_id, paket_id, data, status, diubah_oleh, lokasi_id, objek_id)
    values (v_session.sesi_id, p_paket_id, p_data, v_status, v_actor, v_location_id, v_object_id) returning * into v_row;
  else
    select * into v_row from public.stage3_r28_harian h where h.sesi_id = p_sesi_id and h.paket_id = p_paket_id for update;
    if not found then raise exception 'Kegiatan harian R28 tidak ditemukan pada paket ini' using errcode = 'P0002'; end if;
    if v_row.versi <> p_expected_version then
      raise exception 'Kegiatan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
    select to_jsonb(s) || jsonb_build_object('r28', to_jsonb(v_row)) into v_old from public.sesi_survei s where s.sesi_id = p_sesi_id;
    update public.sesi_survei set tim_id = v_team.tim_id, ruas_id = p_ruas_id, alat_id = v_alat, operator_id = v_operator,
      pengemudi_id = v_driver, tanggal = v_date, jam_mulai = v_time, lajur = nullif(btrim(coalesce(p_data->>'lane', '')), ''),
      arah = p_data->>'direction', cuaca = p_data->>'weather',
      kondisi_permukaan = case when (p_data->>'surfaceDry')::boolean is false then 'Basah' else 'Kering' end,
      panjang_tercapai_km = v_length
    where sesi_id = p_sesi_id returning * into v_session;
    update public.stage3_r28_harian set data = p_data, status = v_status, versi = versi + 1, diubah_oleh = v_actor, lokasi_id=v_location_id, objek_id=v_object_id,
      updated_at = clock_timestamp() where sesi_id = p_sesi_id returning * into v_row;
  end if;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'sesi_survei', v_session.sesi_id::text, case when p_sesi_id is null then 'BUAT_HARIAN_R28' else 'UBAH_HARIAN_R28' end,
    v_old, to_jsonb(v_session) || jsonb_build_object('r28', to_jsonb(v_row)), localtimestamp);
  return app_private.baca_harian_r28(p_paket_id);
end $new$);
end $patch$;
