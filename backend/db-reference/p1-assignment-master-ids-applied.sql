-- TERPASANG di Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migrasi 20261216125544. Jangan dipasang lagi.
-- Reuses existing IDs and tables; no destructive changes or extra table grants.

create function app_private.p1_assignment_actor(p_paket_id integer) returns integer
language plpgsql security definer set search_path='' as $$
declare actor integer;
begin
 if auth.uid() is null then raise exception 'Login diperlukan' using errcode='42501';end if;
 select u.pengguna_id into actor from public.pengguna u where u.auth_user_id=auth.uid() and not coalesce(u.terkunci,false)
 and exists(select 1 from public.pengguna_peran pp join public.peran r on r.peran_id=pp.peran_id where pp.pengguna_id=u.pengguna_id and r.nama='penyedia_jasa')
 and not exists(select 1 from public.pengguna_peran pp join public.peran r on r.peran_id=pp.peran_id where pp.pengguna_id=u.pengguna_id and r.nama='admin');
 if actor is null then raise exception 'Hanya Penyedia Jasa aktif boleh mengurus penugasan' using errcode='42501';end if;
 if not exists(select 1 from public.paket_kontrak p where p.paket_id=p_paket_id and p.created_by=actor and p.penyedia_id is not null
 and exists(select 1 from public.pengguna_peran pp join public.peran r on r.peran_id=pp.peran_id where pp.pengguna_id=actor and r.nama='penyedia_jasa' and (pp.scope_paket_id is null or pp.scope_paket_id=p.paket_id) and (pp.scope_balai_id is null or pp.scope_balai_id=p.balai_id))) then
 raise exception 'Paket tidak ditemukan atau organisasi belum tersedia' using errcode='P0002';end if;
 return actor;
end $$;
revoke all on function app_private.p1_assignment_actor(integer) from public,anon,authenticated;

create function app_private.p1_assignment_options(p_paket_id integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare org integer;
begin
 perform app_private.p1_assignment_actor(p_paket_id);
 select penyedia_id into org from public.paket_kontrak where paket_id=p_paket_id;
 return jsonb_build_object('paket_id',p_paket_id,'alat',coalesce((select jsonb_agg(jsonb_build_object(
  'id',a.alat_id,'kode_survei',j.kode,'nama',a.nama_alat,'nomor_seri',a.nomor_seri,'tahun_perolehan',a.tahun_perolehan,'kondisi',a.kondisi,'aktif',a.master_active) order by a.alat_id)
  from public.alat_survei a join public.jenis_survei j using(jenis_survei_id)
  where a.penyedia_id=org and a.master_active is distinct from false and j.aktif is true
  and exists(select 1 from public.paket_survei_kontrak s where s.paket_id=p_paket_id and s.jenis_survei_id=a.jenis_survei_id)),'[]'::jsonb),
  'personel',coalesce((select jsonb_agg(jsonb_build_object('id',p.personel_id,'nama',p.nama,'aktif',p.master_active) order by p.personel_id)
  from public.personel p where p.penyedia_id=org and p.master_active is distinct from false),'[]'::jsonb));
end $$;
revoke all on function app_private.p1_assignment_options(integer) from public,anon;
grant execute on function app_private.p1_assignment_options(integer) to authenticated;
create function public.p1_assignment_options(p_paket_id integer) returns jsonb
language sql security invoker set search_path='' as $$select app_private.p1_assignment_options(p_paket_id);$$;
revoke all on function public.p1_assignment_options(integer) from public,anon;
grant execute on function public.p1_assignment_options(integer) to authenticated;

create or replace function app_private.simpan_penugasan_kalibrasi_r28(
  p_paket_id integer, p_kalibrasi_id integer, p_expected_version integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor integer; org integer; key text; creating boolean := p_kalibrasi_id is null;
  survey public.jenis_survei; team public.tim_survei; tool public.alat_survei; person public.personel;
  member public.anggota_tim; assignment public.penugasan_alat; k public.kalibrasi_alat; old_state jsonb;
  v_alat_id integer; v_personel_id integer; v_matches integer; v_tahun integer; v_tgl date; v_berlaku date; v_pj text; v_sertifikat text;
begin
  actor := app_private.p1_assignment_actor(p_paket_id);
  perform app_private.assert_tahap_kalibrasi(p_paket_id); -- existing readiness and package row lock
  -- Check again after acquiring the package lock; preserve existing scope/version rules.
  perform app_private.p1_assignment_actor(p_paket_id);
  select penyedia_id into org from public.paket_kontrak where paket_id = p_paket_id;
  if org is null then raise exception 'Paket belum mempunyai organisasi penyedia' using errcode = '55000'; end if;

  -- Shape: only known keys, all required keys present with the right JSON types.
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Data penugasan tidak valid' using errcode = '22023'; end if;
  for key in select jsonb_object_keys(p_data) loop
    if key not in ('jenis_survei_kode','nama_alat','nomor_seri','tahun_perolehan','kondisi','jenis','standar','tgl_kalibrasi',
                   'berlaku_sd','referensi_sertifikat','penanggung_jawab','kualifikasi_valid','pelatihan_terverifikasi','alat_id','personel_id') then
      raise exception 'Kolom penugasan tidak dibenarkan: %', key using errcode = '22023'; end if;
  end loop;
  if (p_data ? 'alat_id') <> (p_data ? 'personel_id') then
    raise exception 'Identitas alat dan personel harus dikirim bersama' using errcode='22023'; end if;
  if p_data ? 'alat_id' then
    v_alat_id:=app_private.p1_master_positive_id(p_data->'alat_id');
    v_personel_id:=app_private.p1_master_positive_id(p_data->'personel_id');
  end if;
  foreach key in array array['jenis_survei_kode','nama_alat','nomor_seri','kondisi','jenis','standar','penanggung_jawab'] loop
    if jsonb_typeof(p_data->key) is distinct from 'string' or length(btrim(p_data->>key)) not between 1 and 255 then
      raise exception 'Isian % wajib (1-255 karakter)', key using errcode = '22023'; end if;
  end loop;
  foreach key in array array['kualifikasi_valid','pelatihan_terverifikasi'] loop
    if jsonb_typeof(p_data->key) is distinct from 'boolean' then raise exception 'Isian % mesti true/false', key using errcode = '22023'; end if;
  end loop;
  if p_data->>'jenis' not in ('REFERENSI','RELATIF') then raise exception 'Jenis kalibrasi mesti REFERENSI atau RELATIF' using errcode = '22023'; end if;
  if jsonb_typeof(p_data->'tahun_perolehan') is distinct from 'number'
     or (p_data->>'tahun_perolehan')::numeric not between 1900 and 2100
     or trunc((p_data->>'tahun_perolehan')::numeric) <> (p_data->>'tahun_perolehan')::numeric then
    raise exception 'Tahun alat tidak valid' using errcode = '22023'; end if;
  v_tahun := (p_data->>'tahun_perolehan')::numeric::integer;
  foreach key in array array['tgl_kalibrasi','berlaku_sd'] loop
    if jsonb_typeof(p_data->key) is distinct from 'string' or p_data->>key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Tanggal % mesti YYYY-MM-DD', key using errcode = '22023'; end if;
  end loop;
  begin
    v_tgl := (p_data->>'tgl_kalibrasi')::date; v_berlaku := (p_data->>'berlaku_sd')::date;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Tanggal tidak valid' using errcode = '22023';
  end;
  if v_berlaku < v_tgl then raise exception 'Masa berlaku tidak boleh lebih awal dari tanggal kalibrasi' using errcode = '22023'; end if;
  if p_data ? 'referensi_sertifikat' and p_data->'referensi_sertifikat' <> 'null'::jsonb
     and (jsonb_typeof(p_data->'referensi_sertifikat') <> 'string' or length(btrim(p_data->>'referensi_sertifikat')) > 255) then
    raise exception 'Referensi sertifikat tidak valid' using errcode = '22023'; end if;
  v_sertifikat := nullif(btrim(p_data->>'referensi_sertifikat'), '');
  v_pj := btrim(p_data->>'penanggung_jawab');

  select * into survey from public.jenis_survei where kode = btrim(p_data->>'jenis_survei_kode') and aktif is true;
  if not found then raise exception 'Jenis survei tidak aktif atau tidak ditemukan' using errcode = '22023'; end if;
  if not exists (select 1 from public.paket_survei_kontrak where paket_id = p_paket_id and jenis_survei_id = survey.jenis_survei_id) then
    raise exception 'Jenis survei tidak berada dalam lingkup paket' using errcode = '22023'; end if;

  -- Serialize master creation/selection with the versioned manual master RPC.
  perform 1 from public.penyedia_jasa where penyedia_id=org for update;
  if not found then raise exception 'Organisasi penyedia tidak ditemukan' using errcode='22023';end if;
  if creating then
    if p_expected_version is not null then raise exception 'Versi hanya untuk perubahan' using errcode = '22023'; end if;
    -- Team for this survey type: reuse the package's first one, else create "Tim <kode>".
    select * into team from public.tim_survei where paket_id = p_paket_id and jenis_survei_id = survey.jenis_survei_id order by tim_id limit 1 for update;
    if not found then
      insert into public.tim_survei(paket_id, jenis_survei_id, nama_tim) values (p_paket_id, survey.jenis_survei_id, 'Tim ' || survey.kode) returning * into team;
      insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values (actor,'tim_survei',team.tim_id::text,'CREATE_SURVEY_TEAM',to_jsonb(team),localtimestamp);
    end if;
    if v_alat_id is not null then
      select * into tool from public.alat_survei where alat_id=v_alat_id and penyedia_id=org
        and jenis_survei_id=survey.jenis_survei_id and master_active is distinct from false for update;
      if not found then raise exception 'Referensi alat tidak sesuai atau tidak tersedia' using errcode='22023';end if;
      if tool.nama_alat is distinct from btrim(p_data->>'nama_alat') or tool.nomor_seri is distinct from btrim(p_data->>'nomor_seri')
        or tool.tahun_perolehan is distinct from v_tahun or tool.kondisi is distinct from btrim(p_data->>'kondisi') then
        raise exception 'Metadata alat berubah; pilih ulang referensi' using errcode='PT409';end if;
    else
      -- Legacy clients may create a genuinely new tool, but must not duplicate a known identity.
      if exists(select 1 from public.alat_survei a where a.penyedia_id=org and a.jenis_survei_id=survey.jenis_survei_id
         and lower(btrim(a.nomor_seri))=lower(btrim(p_data->>'nomor_seri'))) then
        raise exception 'Nomor seri sudah tercatat; gunakan ID referensi alat' using errcode='PT409';end if;
      insert into public.alat_survei(penyedia_id, jenis_survei_id, nama_alat, nomor_seri, tahun_perolehan, kondisi, milik_djbm)
      values (org, survey.jenis_survei_id, btrim(p_data->>'nama_alat'), btrim(p_data->>'nomor_seri'), v_tahun, btrim(p_data->>'kondisi'), false)
      returning * into tool;
      insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values (actor,'alat_survei',tool.alat_id::text,'CREATE_EQUIPMENT',to_jsonb(tool),localtimestamp);
    end if;
    if not exists(select 1 from public.penugasan_alat where tim_id=team.tim_id and alat_id=tool.alat_id) then
      insert into public.penugasan_alat(tim_id, alat_id) values (team.tim_id, tool.alat_id) returning * into assignment;
      insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values (actor,'penugasan_alat',assignment.penugasan_id::text,'ASSIGN_EQUIPMENT',to_jsonb(assignment),localtimestamp);
    end if;
  else
    select * into k from public.kalibrasi_alat where kalibrasi_id = p_kalibrasi_id and paket_id = p_paket_id for update;
    if not found then raise exception 'Penugasan tidak ditemukan' using errcode = 'P0002'; end if;
    if k.status <> 'DRAFT' then raise exception 'Hanya penugasan DRAFT boleh diubah' using errcode = '55000'; end if;
    if p_expected_version is null or k.versi <> p_expected_version then
      raise exception 'Penugasan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
    old_state := to_jsonb(k);
    select * into tool from public.alat_survei where alat_id = k.alat_id and penyedia_id=org for update;
    if not found then raise exception 'Referensi alat tidak sesuai' using errcode='22023';end if;
    if v_alat_id is not null and v_alat_id is distinct from tool.alat_id then
      raise exception 'Identitas alat tidak dapat diganti pada kalibrasi yang sudah ada' using errcode='22023';end if;
    if tool.jenis_survei_id <> survey.jenis_survei_id then
      raise exception 'Jenis survei tidak dapat diubah; tambahkan penugasan baru' using errcode = '22023'; end if;
    select t.* into team from public.tim_survei t join public.penugasan_alat a using (tim_id)
      join public.anggota_tim m on m.tim_id=t.tim_id and m.anggota_id=k.penanggung_jawab_anggota_id
      where t.paket_id = p_paket_id and t.jenis_survei_id=survey.jenis_survei_id and a.alat_id = tool.alat_id;
    if not found then
      select count(distinct t.tim_id) into v_matches from public.tim_survei t join public.penugasan_alat a using (tim_id)
        where t.paket_id=p_paket_id and t.jenis_survei_id=survey.jenis_survei_id and a.alat_id=tool.alat_id;
      if v_matches<>1 then raise exception 'Tim penugasan tidak ditemukan atau ambigu' using errcode='55000';end if;
      select t.* into team from public.tim_survei t join public.penugasan_alat a using (tim_id)
        where t.paket_id=p_paket_id and t.jenis_survei_id=survey.jenis_survei_id and a.alat_id=tool.alat_id;
    end if;
    -- Editing a calibration must never overwrite a shared/manual master identity.
    if tool.nama_alat is distinct from btrim(p_data->>'nama_alat') or tool.nomor_seri is distinct from btrim(p_data->>'nomor_seri')
      or tool.tahun_perolehan is distinct from v_tahun or tool.kondisi is distinct from btrim(p_data->>'kondisi') then
      if v_alat_id is not null or tool.master_origin='manual' or
        exists(select 1 from public.kalibrasi_alat other where other.alat_id=tool.alat_id and other.kalibrasi_id<>k.kalibrasi_id) or
        exists(select 1 from public.penugasan_alat a where a.alat_id=tool.alat_id and a.tim_id<>team.tim_id) then
        raise exception 'Metadata alat merupakan referensi tetap; periksa Data Master' using errcode='PT409';end if;
      if exists(select 1 from public.alat_survei a where a.penyedia_id=org and a.jenis_survei_id=survey.jenis_survei_id and a.alat_id<>tool.alat_id and lower(btrim(a.nomor_seri))=lower(btrim(p_data->>'nomor_seri'))) then
        raise exception 'Nomor seri sudah tercatat; gunakan referensi yang sesuai' using errcode='PT409';end if;
      update public.alat_survei set nama_alat = btrim(p_data->>'nama_alat'), nomor_seri = btrim(p_data->>'nomor_seri'),
        tahun_perolehan = v_tahun, kondisi = btrim(p_data->>'kondisi')
      where alat_id = tool.alat_id returning * into tool;
    end if;
  end if;

  -- Explicit IDs disambiguate equal names. On legacy edits, retain the linked
  -- person when the name did not change; never pick an arbitrary first match.
  if v_personel_id is not null then
    select * into person from public.personel where personel_id=v_personel_id and penyedia_id=org for update;
    if not found then raise exception 'Referensi personel tidak sesuai atau tidak tersedia' using errcode='22023';end if;
    if btrim(person.nama) is distinct from v_pj then raise exception 'Nama personel berubah; pilih ulang' using errcode='PT409';end if;
  elsif not creating and k.penanggung_jawab_anggota_id is not null then
    select p.* into person from public.personel p join public.anggota_tim a on a.personel_id=p.personel_id
      where a.anggota_id=k.penanggung_jawab_anggota_id and p.penyedia_id=org and lower(btrim(p.nama))=lower(v_pj) for update of p;
  end if;
  if person.personel_id is null then
    select count(*) into v_matches from public.personel p where p.penyedia_id=org and lower(btrim(p.nama))=lower(v_pj);
    if v_matches>1 then raise exception 'Nama personel tidak unik; pilih ID personel' using errcode='PT409';end if;
    if v_matches=1 then
      select * into person from public.personel p where p.penyedia_id=org and lower(btrim(p.nama))=lower(v_pj) for update;
      if person.master_origin='manual' then raise exception 'Pilih ID personel Data Master' using errcode='PT409';end if;
    else
      insert into public.personel(penyedia_id, nama) values (org, v_pj) returning * into person;
      insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values (actor,'personel',person.personel_id::text,'CREATE_PERSONNEL',to_jsonb(person),localtimestamp);
    end if;
  end if;
  if person.master_active is false and (creating or not exists(select 1 from public.anggota_tim a where a.anggota_id=k.penanggung_jawab_anggota_id and a.personel_id=person.personel_id)) then
    raise exception 'Personel nonaktif tidak dapat ditugaskan' using errcode='55000';end if;
  select * into member from public.anggota_tim where tim_id = team.tim_id and personel_id = person.personel_id order by anggota_id limit 1;
  if not found then
    insert into public.anggota_tim(tim_id, personel_id, peran) values (team.tim_id, person.personel_id, 'Penanggung jawab alat') returning * into member;
    insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values (actor,'anggota_tim',member.anggota_id::text,'ASSIGN_PERSONNEL',to_jsonb(member),localtimestamp);
  end if;

  if creating then
    insert into public.kalibrasi_alat(paket_id, alat_id, jenis, standar, tgl_kalibrasi, berlaku_sd, status, created_by,
      penanggung_jawab_anggota_id, kualifikasi_valid, pelatihan_terverifikasi, referensi_sertifikat)
    values (p_paket_id, tool.alat_id, p_data->>'jenis', btrim(p_data->>'standar'), v_tgl, v_berlaku, 'DRAFT', actor,
      member.anggota_id, (p_data->>'kualifikasi_valid')::boolean, (p_data->>'pelatihan_terverifikasi')::boolean, v_sertifikat)
    returning * into k;
  else
    update public.kalibrasi_alat set jenis = p_data->>'jenis', standar = btrim(p_data->>'standar'), tgl_kalibrasi = v_tgl,
      berlaku_sd = v_berlaku, penanggung_jawab_anggota_id = member.anggota_id,
      kualifikasi_valid = (p_data->>'kualifikasi_valid')::boolean, pelatihan_terverifikasi = (p_data->>'pelatihan_terverifikasi')::boolean,
      referensi_sertifikat = v_sertifikat, versi = versi + 1, updated_at = clock_timestamp()
    where kalibrasi_id = k.kalibrasi_id returning * into k;
  end if;
  insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_lama,nilai_baru,waktu)
  values (actor,'kalibrasi_alat',k.kalibrasi_id::text, case when creating then 'CREATE_R28_ASSIGNMENT' else 'UPDATE_R28_ASSIGNMENT' end,
          old_state, to_jsonb(k) || jsonb_build_object('alat', to_jsonb(tool), 'penanggung_jawab', to_jsonb(person)), localtimestamp);
  return to_jsonb(k) || jsonb_build_object('alat', to_jsonb(tool), 'tim', to_jsonb(team), 'penanggung_jawab', to_jsonb(person));
end $$;
revoke all on function app_private.simpan_penugasan_kalibrasi_r28(integer,integer,integer,jsonb) from public, anon;
grant execute on function app_private.simpan_penugasan_kalibrasi_r28(integer,integer,integer,jsonb) to authenticated;
