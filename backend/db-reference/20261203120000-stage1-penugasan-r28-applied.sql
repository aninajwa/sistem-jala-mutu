-- APPLIED 2026-12-03 to Jala-Mutu (vnvknmwcidberkjwtqjx) as migration stage1_penugasan_r28, after user approval.
-- Tahap 1: one R28 "penugasan alat & personel" row saved in one transaction.
-- One R28 row = equipment (alat_survei + penugasan_alat in the package's team for that survey type)
--             + its calibration (kalibrasi_alat)
--             + the person in charge (personel + anggota_tim)
--             + the provider's two declarations (qualification valid, training verified).
-- The declarations and the person-in-charge link live on kalibrasi_alat because R28 keeps them per row.
-- Existing endpoints/RPCs keep working; their inputs are unchanged.

begin;

-- 1) New columns (all nullable or defaulted; existing rows stay valid).
alter table public.kalibrasi_alat
  add column penanggung_jawab_anggota_id integer references public.anggota_tim(anggota_id),
  add column kualifikasi_valid boolean not null default false,
  add column pelatihan_terverifikasi boolean not null default false,
  add column referensi_sertifikat varchar(255);
create index kalibrasi_alat_penanggung_jawab_idx on public.kalibrasi_alat(penanggung_jawab_anggota_id);

-- 2) Create or update one R28 row.
--    p_kalibrasi_id null  = create (p_expected_version must be null)
--    p_kalibrasi_id given = update a DRAFT row (p_expected_version = current versi; stale -> PT409)
--    p_data keys: jenis_survei_kode, nama_alat, nomor_seri, tahun_perolehan, kondisi, jenis (REFERENSI|RELATIF),
--                 standar, tgl_kalibrasi, berlaku_sd, referensi_sertifikat, penanggung_jawab,
--                 kualifikasi_valid, pelatihan_terverifikasi
create function app_private.simpan_penugasan_kalibrasi_r28(
  p_paket_id integer, p_kalibrasi_id integer, p_expected_version integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor integer; org integer; key text; creating boolean := p_kalibrasi_id is null;
  survey public.jenis_survei; team public.tim_survei; tool public.alat_survei; person public.personel;
  member public.anggota_tim; k public.kalibrasi_alat; old_state jsonb;
  v_tahun integer; v_tgl date; v_berlaku date; v_pj text; v_sertifikat text;
begin
  actor := app_private.assert_tahap_kalibrasi(p_paket_id);  -- provider, package owner, DRAFT, Tahap 0 approved
  select penyedia_id into org from public.paket_kontrak where paket_id = p_paket_id;
  if org is null then raise exception 'Paket belum mempunyai organisasi penyedia' using errcode = '55000'; end if;

  -- Shape: only known keys, all required keys present with the right JSON types.
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Data penugasan tidak valid' using errcode = '22023'; end if;
  for key in select jsonb_object_keys(p_data) loop
    if key not in ('jenis_survei_kode','nama_alat','nomor_seri','tahun_perolehan','kondisi','jenis','standar','tgl_kalibrasi',
                   'berlaku_sd','referensi_sertifikat','penanggung_jawab','kualifikasi_valid','pelatihan_terverifikasi') then
      raise exception 'Kolom penugasan tidak dibenarkan: %', key using errcode = '22023'; end if;
  end loop;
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

  if creating then
    if p_expected_version is not null then raise exception 'Versi hanya untuk perubahan' using errcode = '22023'; end if;
    -- Team for this survey type: reuse the package's first one, else create "Tim <kode>".
    select * into team from public.tim_survei where paket_id = p_paket_id and jenis_survei_id = survey.jenis_survei_id order by tim_id limit 1 for update;
    if not found then
      insert into public.tim_survei(paket_id, jenis_survei_id, nama_tim) values (p_paket_id, survey.jenis_survei_id, 'Tim ' || survey.kode) returning * into team;
      insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values (actor,'tim_survei',team.tim_id::text,'CREATE_SURVEY_TEAM',to_jsonb(team),localtimestamp);
    end if;
    insert into public.alat_survei(penyedia_id, jenis_survei_id, nama_alat, nomor_seri, tahun_perolehan, kondisi, milik_djbm)
    values (org, survey.jenis_survei_id, btrim(p_data->>'nama_alat'), btrim(p_data->>'nomor_seri'), v_tahun, btrim(p_data->>'kondisi'), false)
    returning * into tool;
    insert into public.penugasan_alat(tim_id, alat_id) values (team.tim_id, tool.alat_id);
    insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values (actor,'alat_survei',tool.alat_id::text,'CREATE_EQUIPMENT',to_jsonb(tool),localtimestamp);
  else
    select * into k from public.kalibrasi_alat where kalibrasi_id = p_kalibrasi_id and paket_id = p_paket_id for update;
    if not found then raise exception 'Penugasan tidak ditemukan' using errcode = 'P0002'; end if;
    if k.status <> 'DRAFT' then raise exception 'Hanya penugasan DRAFT boleh diubah' using errcode = '55000'; end if;
    if p_expected_version is null or k.versi <> p_expected_version then
      raise exception 'Penugasan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
    old_state := to_jsonb(k);
    select * into tool from public.alat_survei where alat_id = k.alat_id for update;
    if tool.jenis_survei_id <> survey.jenis_survei_id then
      raise exception 'Jenis survei tidak dapat diubah; tambahkan penugasan baru' using errcode = '22023'; end if;
    select t.* into team from public.tim_survei t join public.penugasan_alat a using (tim_id)
      where t.paket_id = p_paket_id and a.alat_id = tool.alat_id order by t.tim_id limit 1;
    update public.alat_survei set nama_alat = btrim(p_data->>'nama_alat'), nomor_seri = btrim(p_data->>'nomor_seri'),
      tahun_perolehan = v_tahun, kondisi = btrim(p_data->>'kondisi')
    where alat_id = tool.alat_id returning * into tool;
  end if;

  -- Person in charge: same name (case-insensitive) in the provider's organisation is the same person.
  select * into person from public.personel where penyedia_id = org and lower(btrim(nama)) = lower(v_pj) order by personel_id limit 1;
  if not found then
    insert into public.personel(penyedia_id, nama) values (org, v_pj) returning * into person;
    insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu) values (actor,'personel',person.personel_id::text,'CREATE_PERSONNEL',to_jsonb(person),localtimestamp);
  end if;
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

create function public.simpan_penugasan_kalibrasi_r28(
  p_paket_id integer, p_kalibrasi_id integer, p_expected_version integer, p_data jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_penugasan_kalibrasi_r28(p_paket_id, p_kalibrasi_id, p_expected_version, p_data);
$$;
revoke all on function public.simpan_penugasan_kalibrasi_r28(integer,integer,integer,jsonb) from public, anon;
grant execute on function public.simpan_penugasan_kalibrasi_r28(integer,integer,integer,jsonb) to authenticated;

commit;
