-- APPLIED 2026-12-04 as migration stage2_produksi_r28 (project vnvknmwcidberkjwtqjx). Tahap 2 R28 "Validasi produksi":
--   * stage2_r28_produksi: R28's production test per package x survey (summary values, test date, failed attempts).
--   * stage2_r28_pengajuan: one submission/decision per package (provider note, PIC note, BA reference).
-- Rules mirror R28: any provider change to a test resets the decision to DRAFT and clears the BA;
-- submit needs a test for every scoped survey and a current Tahap 1 confirmation; approval needs a BA,
-- the submitted values unchanged, and the Tahap 1 confirmation it was based on still current ("efektif").
-- The PIC judges the values (as in uji_coba: SEMAKAN_MANUAL_PIC); the server does not re-run R28's evaluation.
-- The legacy uji_coba tables are untouched. Dashboard stage (baca_tahap_paket_saya) also counts this approval.
-- Tables are reachable only through the security-definer RPCs below (RLS on, no policies, no grants).

create table public.stage2_r28_produksi (
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  jenis_survei_id integer not null references public.jenis_survei(jenis_survei_id),
  hasil jsonb not null check (jsonb_typeof(hasil) = 'object' and pg_column_size(hasil) <= 65536),
  tanggal_uji date,
  kegagalan jsonb not null default '{}'::jsonb check (jsonb_typeof(kegagalan) = 'object' and pg_column_size(kegagalan) <= 65536),
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (paket_id, jenis_survei_id)
);
create index stage2_r28_produksi_jenis_idx on public.stage2_r28_produksi(jenis_survei_id);
create index stage2_r28_produksi_pengubah_idx on public.stage2_r28_produksi(diubah_oleh);

create table public.stage2_r28_pengajuan (
  paket_id integer primary key references public.paket_kontrak(paket_id) on delete cascade,
  status text not null default 'DRAFT' check (status in ('DRAFT','DIAJUKAN','PERLU_REVISI','DISETUJUI')),
  catatan_penyedia text not null default '' check (length(catatan_penyedia) <= 2000),
  catatan_pic text not null default '' check (length(catatan_pic) <= 2000),
  nomor_ba text not null default '' check (length(nomor_ba) <= 255),
  snapshot jsonb,
  konfirmasi_tahap1_versi integer,
  versi integer not null default 1 check (versi >= 1),
  diajukan_oleh integer references public.pengguna(pengguna_id),
  diajukan_pada timestamptz,
  direview_oleh integer references public.pengguna(pengguna_id),
  direview_pada timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  check (status <> 'DISETUJUI' or (length(btrim(nomor_ba)) > 0 and direview_oleh is not null and snapshot is not null)),
  check (status <> 'PERLU_REVISI' or (length(btrim(catatan_pic)) > 0 and direview_oleh is not null)),
  check (status <> 'DIAJUKAN' or (diajukan_oleh is not null and snapshot is not null))
);
create index stage2_r28_pengajuan_pengaju_idx on public.stage2_r28_pengajuan(diajukan_oleh);
create index stage2_r28_pengajuan_reviewer_idx on public.stage2_r28_pengajuan(direview_oleh);

alter table public.stage2_r28_produksi enable row level security;
alter table public.stage2_r28_pengajuan enable row level security;
revoke all on public.stage2_r28_produksi, public.stage2_r28_pengajuan from public, anon, authenticated;

-- The values a decision covers: every scoped survey's test and test date (failed attempts are history, not values).
create function app_private.snapshot_produksi_r28(p_paket_id integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kode', j.kode, 'hasil', s.hasil, 'tanggal_uji', s.tanggal_uji) order by j.jenis_survei_id), '[]'::jsonb)
  from public.paket_survei_kontrak ps
  join public.jenis_survei j on j.jenis_survei_id = ps.jenis_survei_id
  left join public.stage2_r28_produksi s on s.paket_id = ps.paket_id and s.jenis_survei_id = ps.jenis_survei_id
  where ps.paket_id = p_paket_id;
$$;

create function app_private.baca_produksi_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_row public.stage2_r28_pengajuan; v_konfirmasi public.stage1_pic_konfirmasi; v_efektif boolean := false;
begin
  perform app_private.assert_stage1_confirmation_access(p_paket_id, 'read');
  select * into v_row from public.stage2_r28_pengajuan where paket_id = p_paket_id;
  if v_row.status = 'DISETUJUI' then
    select * into v_konfirmasi from public.stage1_pic_konfirmasi where paket_id = p_paket_id;
    v_efektif := v_konfirmasi.status = 'DISETUJUI' and v_konfirmasi.versi = v_row.konfirmasi_tahap1_versi
      and v_konfirmasi.snapshot_pengajuan = app_private.snapshot_stage1_calibration(p_paket_id)
      and v_row.snapshot = app_private.snapshot_produksi_r28(p_paket_id);
  end if;
  return jsonb_build_object(
    'paket_id', p_paket_id,
    'produksi', coalesce((select jsonb_agg(jsonb_build_object('kode', j.kode, 'hasil', s.hasil, 'tanggal_uji', s.tanggal_uji,
        'kegagalan', s.kegagalan, 'versi', s.versi) order by j.jenis_survei_id)
      from public.stage2_r28_produksi s join public.jenis_survei j on j.jenis_survei_id = s.jenis_survei_id
      where s.paket_id = p_paket_id), '[]'::jsonb),
    'pengajuan', jsonb_build_object('status', coalesce(v_row.status, 'DRAFT'), 'versi', coalesce(v_row.versi, 0),
      'catatan_penyedia', coalesce(v_row.catatan_penyedia, ''), 'catatan_pic', coalesce(v_row.catatan_pic, ''),
      'nomor_ba', coalesce(v_row.nomor_ba, ''), 'diajukan_pada', v_row.diajukan_pada, 'direview_pada', v_row.direview_pada,
      'efektif', v_efektif)
  );
end $$;

-- Provider: save one survey's R28 production test. Any change resets an existing decision to DRAFT.
create function app_private.simpan_produksi_r28(
  p_paket_id integer, p_jenis_survei_kode text, p_expected_version integer, p_hasil jsonb, p_tanggal_uji date, p_kegagalan jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor integer; v_jenis integer; v_row public.stage2_r28_produksi; v_old jsonb; v_key text; v_sub public.stage2_r28_pengajuan;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_tahap_kalibrasi(p_paket_id);
  v_jenis := app_private.jenis_survei_paket_r28(p_paket_id, p_jenis_survei_kode);
  if p_hasil is null or jsonb_typeof(p_hasil) <> 'object' or pg_column_size(p_hasil) > 65536 then
    raise exception 'Hasil uji tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_hasil) loop
    if v_key not in ('trialKm','sections','sectionLengthKm','repeats','speedTrials40','speedTrials50','speedTrialsAbove60',
      'coefficientA','coefficientB','rSquared','coefficientVariation','f1Before','f1After','meanAveragePrecision',
      'segmentsWithinFive','segmentsAtLeastFifteen','standardDeviation','fwdLoad','deflectionBowlOrdered','locations',
      'trafficHours','bridgePersonnelPassed','ratersAgree','stationingConsistent','pciManual','pciBenchmarkBalanced',
      'bridgeTrialReportComplete','referenceChecks','productionDetails','evidenceReference','deflectionMethod','sensorCount',
      'lwdCorrelationPoints','lwdRepeats','lwdDifferenceMicrons','lwdDifferencePercent','sourceMode') then
      raise exception 'Isian uji tidak dikenal: %', v_key using errcode = '22023'; end if;
    if jsonb_typeof(p_hasil->v_key) = 'array'
       or (jsonb_typeof(p_hasil->v_key) = 'object' and v_key not in ('referenceChecks','productionDetails')) then
      raise exception 'Bentuk isian % tidak valid', v_key using errcode = '22023'; end if;
  end loop;
  if p_kegagalan is null or jsonb_typeof(p_kegagalan) <> 'object' or pg_column_size(p_kegagalan) > 65536
     or exists (select 1 from jsonb_each(p_kegagalan) e where jsonb_typeof(e.value) <> 'array' or length(e.key) > 50
       or exists (select 1 from jsonb_array_elements(e.value) f where jsonb_typeof(f) <> 'object'
         or jsonb_typeof(f->'reference') <> 'string' or jsonb_typeof(f->'methodReview') <> 'string' or jsonb_typeof(f->'date') <> 'string')) then
    raise exception 'Catatan uji gagal tidak valid' using errcode = '22023'; end if;
  if p_expected_version is null or p_expected_version < 0 then raise exception 'Versi tidak valid' using errcode = '22023'; end if;
  select * into v_row from public.stage2_r28_produksi where paket_id = p_paket_id and jenis_survei_id = v_jenis for update;
  if coalesce(v_row.versi, 0) <> p_expected_version then
    raise exception 'Hasil uji telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  insert into public.stage2_r28_produksi(paket_id, jenis_survei_id, hasil, tanggal_uji, kegagalan, versi, diubah_oleh, updated_at)
  values (p_paket_id, v_jenis, p_hasil, p_tanggal_uji, p_kegagalan, 1, v_actor, clock_timestamp())
  on conflict (paket_id, jenis_survei_id) do update set hasil = excluded.hasil, tanggal_uji = excluded.tanggal_uji,
    kegagalan = excluded.kegagalan, versi = public.stage2_r28_produksi.versi + 1, diubah_oleh = excluded.diubah_oleh,
    updated_at = excluded.updated_at
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage2_r28_produksi', p_paket_id || ':' || v_jenis, 'SIMPAN_PRODUKSI_R28', v_old, to_jsonb(v_row), localtimestamp);

  select * into v_sub from public.stage2_r28_pengajuan where paket_id = p_paket_id for update;
  if found and v_sub.status <> 'DRAFT'
     and (v_old is null or v_old->'hasil' is distinct from v_row.hasil or v_old->'tanggal_uji' is distinct from to_jsonb(v_row.tanggal_uji)) then
    update public.stage2_r28_pengajuan set status = 'DRAFT', nomor_ba = '', snapshot = null, konfirmasi_tahap1_versi = null,
      versi = versi + 1, updated_at = clock_timestamp()
    where paket_id = p_paket_id;
    insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
    values (v_actor, 'stage2_r28_pengajuan', p_paket_id::text, 'RESET_PRODUKSI_R28', to_jsonb(v_sub),
            jsonb_build_object('status', 'DRAFT', 'alasan', 'Hasil uji ' || p_jenis_survei_kode || ' berubah'), localtimestamp);
  end if;
  return app_private.baca_produksi_r28(p_paket_id);
end $$;

-- Provider: "Ajukan hasil validasi produksi".
create function app_private.ajukan_produksi_r28(p_paket_id integer, p_expected_version integer, p_catatan text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor integer; v_sub public.stage2_r28_pengajuan; v_exists boolean; v_konfirmasi public.stage1_pic_konfirmasi; v_now timestamptz := clock_timestamp();
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_tahap_kalibrasi(p_paket_id);
  if p_expected_version is null or p_expected_version < 0 or length(coalesce(p_catatan, '')) > 2000 then
    raise exception 'Pengajuan tidak valid' using errcode = '22023'; end if;
  perform app_private.assert_stage1_pic_confirmation_current(p_paket_id);
  if exists (select 1 from public.paket_survei_kontrak ps where ps.paket_id = p_paket_id and not exists (
      select 1 from public.stage2_r28_produksi s where s.paket_id = p_paket_id and s.jenis_survei_id = ps.jenis_survei_id)) then
    raise exception 'Hasil uji produksi belum dicatat untuk semua jenis survei paket' using errcode = '55000'; end if;
  select * into v_sub from public.stage2_r28_pengajuan where paket_id = p_paket_id for update;
  v_exists := found;
  if coalesce(v_sub.versi, 0) <> p_expected_version then
    raise exception 'Pengajuan telah berubah. Muat ulang sebelum mengajukan' using errcode = 'PT409'; end if;
  if v_exists and v_sub.status not in ('DRAFT', 'PERLU_REVISI') then
    raise exception 'Pengajuan sudah % ', v_sub.status using errcode = '55000'; end if;
  select * into v_konfirmasi from public.stage1_pic_konfirmasi where paket_id = p_paket_id;
  insert into public.stage2_r28_pengajuan(paket_id, status, catatan_penyedia, snapshot, konfirmasi_tahap1_versi, versi,
    diajukan_oleh, diajukan_pada, updated_at)
  values (p_paket_id, 'DIAJUKAN', btrim(coalesce(p_catatan, '')), app_private.snapshot_produksi_r28(p_paket_id), v_konfirmasi.versi, 1,
    v_actor, v_now, v_now)
  on conflict (paket_id) do update set status = 'DIAJUKAN', catatan_penyedia = excluded.catatan_penyedia,
    snapshot = excluded.snapshot, konfirmasi_tahap1_versi = excluded.konfirmasi_tahap1_versi, nomor_ba = '',
    versi = public.stage2_r28_pengajuan.versi + 1, diajukan_oleh = excluded.diajukan_oleh, diajukan_pada = excluded.diajukan_pada,
    direview_oleh = null, direview_pada = null, updated_at = excluded.updated_at;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage2_r28_pengajuan', p_paket_id::text, 'AJUKAN_PRODUKSI_R28', to_jsonb(v_sub),
          (select to_jsonb(s) from public.stage2_r28_pengajuan s where s.paket_id = p_paket_id), localtimestamp);
  return app_private.baca_produksi_r28(p_paket_id);
end $$;

-- PIC: decide on the submission (Disetujui needs a BA reference, Perlu Revisi a reason).
create function app_private.review_produksi_r28(
  p_paket_id integer, p_expected_version integer, p_keputusan text, p_catatan text, p_nomor_ba text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor integer; v_sub public.stage2_r28_pengajuan; v_konfirmasi public.stage1_pic_konfirmasi;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic');
  if p_expected_version is null or p_keputusan not in ('DISETUJUI', 'PERLU_REVISI')
     or length(coalesce(p_catatan, '')) > 2000 or length(coalesce(p_nomor_ba, '')) > 255
     or (p_keputusan = 'PERLU_REVISI' and length(btrim(coalesce(p_catatan, ''))) = 0)
     or (p_keputusan = 'DISETUJUI' and length(btrim(coalesce(p_nomor_ba, ''))) = 0) then
    raise exception 'Keputusan tidak valid: Disetujui butuh nomor BA, Perlu Revisi butuh alasan' using errcode = '22023'; end if;
  select * into v_sub from public.stage2_r28_pengajuan where paket_id = p_paket_id for update;
  if not found or v_sub.status <> 'DIAJUKAN' then
    raise exception 'Tidak ada pengajuan validasi produksi yang menunggu keputusan' using errcode = '55000'; end if;
  if v_sub.versi <> p_expected_version then
    raise exception 'Pengajuan telah berubah. Muat ulang sebelum memberi keputusan' using errcode = 'PT409'; end if;
  if v_sub.diajukan_oleh = v_actor then
    raise exception 'Pengaju tidak boleh memutuskan pengajuannya sendiri' using errcode = '42501'; end if;
  if v_sub.snapshot is distinct from app_private.snapshot_produksi_r28(p_paket_id) then
    raise exception 'Hasil uji berubah setelah diajukan. Penyedia perlu mengajukan ulang' using errcode = 'PT409'; end if;
  if p_keputusan = 'DISETUJUI' then
    perform app_private.assert_stage1_pic_confirmation_current(p_paket_id);
    select * into v_konfirmasi from public.stage1_pic_konfirmasi where paket_id = p_paket_id;
  end if;
  update public.stage2_r28_pengajuan set status = p_keputusan,
    catatan_pic = case when length(btrim(coalesce(p_catatan, ''))) > 0 or p_keputusan = 'DISETUJUI' then btrim(coalesce(p_catatan, '')) else catatan_pic end,
    nomor_ba = case when p_keputusan = 'DISETUJUI' then btrim(p_nomor_ba) else nomor_ba end,
    konfirmasi_tahap1_versi = case when p_keputusan = 'DISETUJUI' then v_konfirmasi.versi else konfirmasi_tahap1_versi end,
    versi = versi + 1, direview_oleh = v_actor, direview_pada = clock_timestamp(), updated_at = clock_timestamp()
  where paket_id = p_paket_id;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage2_r28_pengajuan', p_paket_id::text, 'REVIEW_PRODUKSI_R28', to_jsonb(v_sub),
          (select to_jsonb(s) from public.stage2_r28_pengajuan s where s.paket_id = p_paket_id), localtimestamp);
  return app_private.baca_produksi_r28(p_paket_id);
end $$;

-- PIC: "Simpan catatan" without changing the decision.
create function app_private.catat_produksi_r28(p_paket_id integer, p_expected_version integer, p_catatan text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor integer; v_sub public.stage2_r28_pengajuan;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic');
  if p_expected_version is null or length(coalesce(p_catatan, '')) > 2000 then raise exception 'Catatan tidak valid' using errcode = '22023'; end if;
  select * into v_sub from public.stage2_r28_pengajuan where paket_id = p_paket_id for update;
  if coalesce(v_sub.versi, 0) <> p_expected_version then
    raise exception 'Pengajuan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  if v_sub.status = 'PERLU_REVISI' and length(btrim(coalesce(p_catatan, ''))) = 0 then
    raise exception 'Alasan perbaikan tidak boleh dikosongkan' using errcode = '22023'; end if;
  insert into public.stage2_r28_pengajuan(paket_id, catatan_pic) values (p_paket_id, btrim(coalesce(p_catatan, '')))
  on conflict (paket_id) do update set catatan_pic = excluded.catatan_pic, versi = public.stage2_r28_pengajuan.versi + 1,
    updated_at = clock_timestamp();
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage2_r28_pengajuan', p_paket_id::text, 'CATAT_PRODUKSI_R28', to_jsonb(v_sub),
          (select to_jsonb(s) from public.stage2_r28_pengajuan s where s.paket_id = p_paket_id), localtimestamp);
  return app_private.baca_produksi_r28(p_paket_id);
end $$;

revoke all on function app_private.snapshot_produksi_r28(integer) from public, anon, authenticated;
revoke all on function app_private.baca_produksi_r28(integer),
  app_private.simpan_produksi_r28(integer,text,integer,jsonb,date,jsonb),
  app_private.ajukan_produksi_r28(integer,integer,text),
  app_private.review_produksi_r28(integer,integer,text,text,text),
  app_private.catat_produksi_r28(integer,integer,text) from public, anon;
grant execute on function app_private.baca_produksi_r28(integer),
  app_private.simpan_produksi_r28(integer,text,integer,jsonb,date,jsonb),
  app_private.ajukan_produksi_r28(integer,integer,text),
  app_private.review_produksi_r28(integer,integer,text,text,text),
  app_private.catat_produksi_r28(integer,integer,text) to authenticated;

create function public.baca_produksi_r28(p_paket_id integer)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_produksi_r28(p_paket_id); $$;
create function public.simpan_produksi_r28(p_paket_id integer, p_jenis_survei_kode text, p_expected_version integer, p_hasil jsonb, p_tanggal_uji date, p_kegagalan jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_produksi_r28(p_paket_id, p_jenis_survei_kode, p_expected_version, p_hasil, p_tanggal_uji, p_kegagalan); $$;
create function public.ajukan_produksi_r28(p_paket_id integer, p_expected_version integer, p_catatan text)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.ajukan_produksi_r28(p_paket_id, p_expected_version, p_catatan); $$;
create function public.review_produksi_r28(p_paket_id integer, p_expected_version integer, p_keputusan text, p_catatan text, p_nomor_ba text)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.review_produksi_r28(p_paket_id, p_expected_version, p_keputusan, p_catatan, p_nomor_ba); $$;
create function public.catat_produksi_r28(p_paket_id integer, p_expected_version integer, p_catatan text)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.catat_produksi_r28(p_paket_id, p_expected_version, p_catatan); $$;
revoke all on function public.baca_produksi_r28(integer),
  public.simpan_produksi_r28(integer,text,integer,jsonb,date,jsonb),
  public.ajukan_produksi_r28(integer,integer,text),
  public.review_produksi_r28(integer,integer,text,text,text),
  public.catat_produksi_r28(integer,integer,text) from public, anon;
grant execute on function public.baca_produksi_r28(integer),
  public.simpan_produksi_r28(integer,text,integer,jsonb,date,jsonb),
  public.ajukan_produksi_r28(integer,integer,text),
  public.review_produksi_r28(integer,integer,text,text,text),
  public.catat_produksi_r28(integer,integer,text) to authenticated;

-- Dashboard stage: Tahap 2 is also done when the R28 production decision is approved.
-- Only the t2 expression changes; the rest is the installed definition verbatim.
CREATE OR REPLACE FUNCTION public.baca_tahap_paket_saya()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user integer;
begin
  if auth.uid() is null then raise exception 'Login diperlukan' using errcode = '42501'; end if;
  select pengguna_id into v_user from public.pengguna where auth_user_id = auth.uid() and not coalesce(terkunci, false);
  if v_user is null then raise exception 'Profil tidak berwenang' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('paket_id', x.paket_id, 'status_paket', x.status, 'tahap', x.tahap, 'keterangan', x.keterangan,
      'tahap4', x.tahap4, 'audit', x.audit, 'alasan_audit3', x.alasan_audit3, 'koreksi_terbuka', x.koreksi_terbuka, 'jumlah_sesi', x.jumlah_sesi, 'sesi', x.sesi) order by x.paket_id)
    from (
      select p.paket_id, p.status,
        case
          when f.akhir then 'Selesai'
          when not f.t0 then 'Tahap 0' when not f.t1 then 'Tahap 1' when not f.t2 then 'Tahap 2'
          when not f.t3a then 'Tahap 3A' when not f.t3b and not f.t4 then 'Tahap 3B'
          when not f.t4 then 'Tahap 4' when not f.t5 then 'Tahap 5' else 'Tahap 6' end as tahap,
        case
          when f.akhir then 'Penerimaan akhir tercatat'
          when not f.t0 then 'Persiapan & SPMK' when not f.t1 then 'Kalibrasi & personel' when not f.t2 then 'Validasi produksi'
          when not f.t3a then 'Survei harian' when not f.t3b and not f.t4 then 'Verval 14 hari'
          when not f.t4 then 'Gerbang RNI/LRS' when not f.t5 then 'Audit tingkat 1–3' else 'Penerimaan & termin' end as keterangan,
        coalesce((select w.status from public.tahap4_pengajuan w where w.paket_id = p.paket_id), 'DRAFT') as tahap4,
        coalesce((select jsonb_object_agg(a.tingkat::text, a.status) from public.audit a where a.paket_id = p.paket_id and a.jenis_survei_id is null), '{}'::jsonb) as audit,
        (select a.alasan_penolakan from public.audit a where a.paket_id = p.paket_id and a.tingkat = 3 and a.jenis_survei_id is null) as alasan_audit3,
        (select count(*) from public.kasus_temuan k where k.paket_id = p.paket_id and k.status <> 'Ditutup') as koreksi_terbuka,
        (select count(*) from public.sesi_survei s where s.paket_id = p.paket_id) as jumlah_sesi,
        coalesce((select jsonb_agg(jsonb_build_object('sesi_id', s.sesi_id, 'tanggal', s.tanggal, 'jam_mulai', s.jam_mulai, 'jenis_kode', j.kode,
          'ruas', coalesce(r.nomor_ruas || ' ', '') || coalesce(r.nama_ruas, ''), 'panjang_km', s.panjang_tercapai_km, 'lajur', s.lajur, 'arah', s.arah, 'cuaca', s.cuaca) order by s.tanggal desc)
          from public.sesi_survei s left join public.tim_survei t on t.tim_id = s.tim_id left join public.jenis_survei j on j.jenis_survei_id = t.jenis_survei_id
          left join public.ruas_jalan r on r.ruas_id = s.ruas_id where s.paket_id = p.paket_id), '[]'::jsonb) as sesi
      from public.paket_kontrak p
      cross join lateral (select
        exists (select 1 from public.checklist_pengisian c join public.checklist_template t using (template_id)
          where c.paket_id = p.paket_id and t.no_dokumen = 'JM-PERSIAPAN-TAHAP0' and c.status = 'DISETUJUI') as t0,
        exists (select 1 from public.stage1_pic_konfirmasi k where k.paket_id = p.paket_id and k.status = 'DISETUJUI') as t1,
        (exists (select 1 from public.paket_survei_kontrak ps where ps.paket_id = p.paket_id)
          and not exists (select 1 from public.paket_survei_kontrak ps where ps.paket_id = p.paket_id
            and not exists (select 1 from public.uji_coba u where u.paket_id = p.paket_id and u.jenis_survei_id = ps.jenis_survei_id and u.status = 'DISETUJUI')))
          or exists (select 1 from public.stage2_r28_pengajuan g where g.paket_id = p.paket_id and g.status = 'DISETUJUI') as t2,
        exists (select 1 from public.sesi_survei s where s.paket_id = p.paket_id) as t3a,
        exists (select 1 from public.siklus_verval v where v.paket_id = p.paket_id and v.status = 'DITERIMA')
          and not exists (select 1 from public.siklus_verval v where v.paket_id = p.paket_id and v.status <> 'DITERIMA') as t3b,
        exists (select 1 from public.tahap4_pengajuan w where w.paket_id = p.paket_id and w.status = 'DISETUJUI') as t4,
        exists (select 1 from public.audit a where a.paket_id = p.paket_id and a.tingkat = 3 and a.jenis_survei_id is null and a.status = 'Lulus') as t5,
        exists (select 1 from public.penerimaan_data pd where pd.paket_id = p.paket_id and pd.jenis = 'AKHIR') as akhir
      ) f
      where exists (
        select 1 from public.pengguna_peran pp join public.peran r on r.peran_id = pp.peran_id
        where pp.pengguna_id = v_user and (
          (r.nama = 'penyedia_jasa' and p.created_by = v_user) or r.nama in ('direktorat', 'admin')
          or (r.nama = 'pic_balai' and pp.scope_balai_id = p.balai_id and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))))
    ) x), '[]'::jsonb);
end;
$function$;
