-- APPLIED 2026-12-03 to Jala-Mutu (vnvknmwcidberkjwtqjx) as migration stage1_review_r28, after user approval. Tahap 1 R28 langkah 2: per-survey checklist + source-form answers, PIC review per
-- survey x subject (Alat dan personel, Sertifikat kalibrasi, Hasil kalibrasi, Dokumen pendukung) with the
-- provider's response, and automatic package confirmation (stage1_pic_konfirmasi) derived from them:
--   * Provider saves the checklist and every scoped survey is done  -> konfirmasi DIAJUKAN (current snapshot)
--   * PIC review: every survey x subject current and "Sesuai"       -> DISETUJUI (opens Tahap 2 server guard)
--   * PIC review: a current review is not "Sesuai"                  -> PERLU_REVISI (catatan = the findings)
-- "Current" = the review was made on the survey's present data (server hash of its calibration rows + form).
-- Tables are reachable only through the security-definer RPCs below (RLS on, no policies, no grants).

create table public.stage1_r28_survei (
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  jenis_survei_id integer not null references public.jenis_survei(jenis_survei_id),
  jawaban_form jsonb not null default '{}'::jsonb
    check (jsonb_typeof(jawaban_form) = 'object' and pg_column_size(jawaban_form) <= 262144),
  checklist_selesai boolean not null default false,
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (paket_id, jenis_survei_id)
);
create index stage1_r28_survei_jenis_idx on public.stage1_r28_survei(jenis_survei_id);

create table public.stage1_r28_review (
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  jenis_survei_id integer not null references public.jenis_survei(jenis_survei_id),
  subjek text not null check (subjek in ('Alat dan personel','Sertifikat kalibrasi','Hasil kalibrasi','Dokumen pendukung')),
  hasil text not null check (hasil in ('Sesuai','Perlu klarifikasi','Ada ketidaksesuaian')),
  catatan text not null check (length(btrim(catatan)) between 1 and 2000),
  referensi_bukti text not null default '' check (length(referensi_bukti) <= 255),
  tanda_sumber text not null check (length(tanda_sumber) between 1 and 64),
  hash_server text not null,
  diperiksa_oleh integer not null references public.pengguna(pengguna_id),
  diperiksa_pada date not null,
  tanggapan jsonb check (tanggapan is null or jsonb_typeof(tanggapan) = 'object'),
  riwayat jsonb not null default '[]'::jsonb check (jsonb_typeof(riwayat) = 'array'),
  versi integer not null default 1 check (versi >= 1),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (paket_id, jenis_survei_id, subjek),
  check (hasil <> 'Ada ketidaksesuaian' or length(btrim(referensi_bukti)) > 0)
);
create index stage1_r28_review_jenis_idx on public.stage1_r28_review(jenis_survei_id);
create index stage1_r28_review_pemeriksa_idx on public.stage1_r28_review(diperiksa_oleh);
create index stage1_r28_survei_pengubah_idx on public.stage1_r28_survei(diubah_oleh);

alter table public.stage1_r28_survei enable row level security;
alter table public.stage1_r28_review enable row level security;
revoke all on public.stage1_r28_survei, public.stage1_r28_review from public, anon, authenticated;

-- Server fingerprint of one survey's Tahap 1 data: its calibration rows (with equipment and person in charge)
-- and its saved form/checklist. Any change makes earlier PIC reviews of that survey stale.
create function app_private.hash_stage1_r28(p_paket_id integer, p_jenis_survei_id integer)
returns text language sql stable security definer set search_path = '' as $$
  select md5(
    coalesce((
      select jsonb_agg(to_jsonb(k) || jsonb_build_object('alat', to_jsonb(a), 'pj', (
        select to_jsonb(pe) from public.anggota_tim m join public.personel pe on pe.personel_id = m.personel_id
        where m.anggota_id = k.penanggung_jawab_anggota_id)) order by k.kalibrasi_id)
      from public.kalibrasi_alat k join public.alat_survei a on a.alat_id = k.alat_id
      where k.paket_id = p_paket_id and a.jenis_survei_id = p_jenis_survei_id
    ), '[]'::jsonb)::text
    || coalesce((
      select jsonb_build_object('jawaban', s.jawaban_form, 'selesai', s.checklist_selesai)
      from public.stage1_r28_survei s where s.paket_id = p_paket_id and s.jenis_survei_id = p_jenis_survei_id
    ), 'null'::jsonb)::text
  );
$$;

-- Derives stage1_pic_konfirmasi from the R28 data. Caller holds the paket_kontrak row lock.
-- Provider writes can only (re)submit; PIC writes can only decide. Every change is audit-trailed.
create function app_private.sinkron_konfirmasi_r28(p_paket_id integer, p_actor integer, p_pic boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_state public.stage1_pic_konfirmasi; v_exists boolean; v_snapshot jsonb; v_all_done boolean;
  v_all_ok boolean; v_findings text; v_trail bigint; v_now timestamptz := clock_timestamp();
begin
  select coalesce(bool_and(coalesce(s.checklist_selesai, false)), false) and count(*) > 0 into v_all_done
  from public.paket_survei_kontrak ps
  left join public.stage1_r28_survei s on s.paket_id = ps.paket_id and s.jenis_survei_id = ps.jenis_survei_id
  where ps.paket_id = p_paket_id;
  if not v_all_done then return; end if;

  with expected as (
    select ps.jenis_survei_id, j.kode, subj.subjek, app_private.hash_stage1_r28(p_paket_id, ps.jenis_survei_id) as hash
    from public.paket_survei_kontrak ps
    join public.jenis_survei j on j.jenis_survei_id = ps.jenis_survei_id
    cross join unnest(array['Alat dan personel','Sertifikat kalibrasi','Hasil kalibrasi','Dokumen pendukung']) as subj(subjek)
    where ps.paket_id = p_paket_id
  )
  select coalesce(bool_and(r.hash_server = e.hash and r.hasil = 'Sesuai'), false),
         string_agg(case when r.hash_server = e.hash and r.hasil <> 'Sesuai'
                         then e.kode || ' · ' || e.subjek || ' (' || r.hasil || '): ' || r.catatan end, E'\n' order by e.kode, e.subjek)
  into v_all_ok, v_findings
  from expected e
  left join public.stage1_r28_review r
    on r.paket_id = p_paket_id and r.jenis_survei_id = e.jenis_survei_id and r.subjek = e.subjek;

  select * into v_state from public.stage1_pic_konfirmasi c where c.paket_id = p_paket_id for update;
  v_exists := found;
  v_snapshot := app_private.snapshot_stage1_calibration(p_paket_id);

  if p_pic then
    if not v_exists then return; end if;
    if v_all_ok and not (v_state.status = 'DISETUJUI' and v_state.snapshot_pengajuan = v_snapshot) then
      insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
      values (p_actor, 'stage1_pic_konfirmasi', p_paket_id::text, 'REVIEW_KONFIRMASI_KALIBRASI_TAHAP1', to_jsonb(v_state),
              jsonb_build_object('status', 'DISETUJUI', 'sumber', 'R28 semua bagian Sesuai', 'snapshot', v_snapshot), localtimestamp)
      returning trail_id into v_trail;
      update public.stage1_pic_konfirmasi set status = 'DISETUJUI', versi = versi + 1, snapshot_pengajuan = v_snapshot,
        review_trail_id = v_trail, direview_oleh = p_actor, direview_pada = v_now,
        catatan_review = null, updated_at = v_now
      where paket_id = p_paket_id;
    elsif v_findings is not null and not (v_state.status = 'PERLU_REVISI' and v_state.catatan_review = left(v_findings, 2000)) then
      insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
      values (p_actor, 'stage1_pic_konfirmasi', p_paket_id::text, 'REVIEW_KONFIRMASI_KALIBRASI_TAHAP1', to_jsonb(v_state),
              jsonb_build_object('status', 'PERLU_REVISI', 'sumber', 'R28 temuan pemeriksaan', 'catatan', left(v_findings, 2000)), localtimestamp)
      returning trail_id into v_trail;
      update public.stage1_pic_konfirmasi set status = 'PERLU_REVISI', versi = versi + 1,
        review_trail_id = v_trail, direview_oleh = p_actor, direview_pada = v_now,
        catatan_review = left(v_findings, 2000), updated_at = v_now
      where paket_id = p_paket_id;
    end if;
    return;
  end if;

  -- Provider: nothing to resubmit when the current decision still covers the present data.
  if v_exists and v_state.snapshot_pengajuan = v_snapshot and (
       v_state.status = 'DIAJUKAN'
       or (v_state.status = 'DISETUJUI' and v_all_ok)
       or (v_state.status = 'PERLU_REVISI' and v_findings is not null)) then
    return;
  end if;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (p_actor, 'stage1_pic_konfirmasi', p_paket_id::text, 'AJUKAN_KONFIRMASI_KALIBRASI_TAHAP1',
          case when v_exists then to_jsonb(v_state) else jsonb_build_object('paket_id', p_paket_id, 'status', 'BELUM_DIAJUKAN', 'versi', 0) end,
          jsonb_build_object('status', 'DIAJUKAN', 'sumber', 'R28 checklist semua survei', 'snapshot', v_snapshot), localtimestamp)
  returning trail_id into v_trail;
  insert into public.stage1_pic_konfirmasi(paket_id, status, versi, snapshot_pengajuan, pengajuan_trail_id,
    diajukan_oleh, diajukan_pada, review_trail_id, direview_oleh, direview_pada, catatan_review, updated_at)
  values (p_paket_id, 'DIAJUKAN', 1, v_snapshot, v_trail, p_actor, v_now, null, null, null, null, v_now)
  on conflict (paket_id) do update set status = 'DIAJUKAN', versi = public.stage1_pic_konfirmasi.versi + 1,
    snapshot_pengajuan = excluded.snapshot_pengajuan, pengajuan_trail_id = excluded.pengajuan_trail_id,
    diajukan_oleh = excluded.diajukan_oleh, diajukan_pada = excluded.diajukan_pada, review_trail_id = null,
    direview_oleh = null, direview_pada = null, catatan_review = null, updated_at = excluded.updated_at;
end $$;

create function app_private.jenis_survei_paket_r28(p_paket_id integer, p_kode text)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare v_id integer;
begin
  select j.jenis_survei_id into v_id from public.jenis_survei j
  join public.paket_survei_kontrak ps on ps.jenis_survei_id = j.jenis_survei_id and ps.paket_id = p_paket_id
  where j.kode = p_kode and j.aktif is true;
  if v_id is null then raise exception 'Jenis survei tidak berada dalam lingkup paket' using errcode = '22023'; end if;
  return v_id;
end $$;

create function app_private.baca_tahap1_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_konfirmasi jsonb;
begin
  perform app_private.assert_stage1_confirmation_access(p_paket_id, 'read');
  v_konfirmasi := app_private.baca_konfirmasi_kalibrasi_tahap1(p_paket_id);
  return jsonb_build_object(
    'paket_id', p_paket_id,
    'survei', coalesce((select jsonb_agg(jsonb_build_object('kode', j.kode, 'jawaban_form', s.jawaban_form,
        'checklist_selesai', s.checklist_selesai, 'versi', s.versi, 'updated_at', s.updated_at) order by j.jenis_survei_id)
      from public.stage1_r28_survei s join public.jenis_survei j on j.jenis_survei_id = s.jenis_survei_id
      where s.paket_id = p_paket_id), '[]'::jsonb),
    'review', coalesce((select jsonb_agg(jsonb_build_object('kode', j.kode, 'subjek', r.subjek, 'hasil', r.hasil,
        'catatan', r.catatan, 'referensi_bukti', r.referensi_bukti, 'tanda_sumber', r.tanda_sumber,
        'diperiksa_pada', r.diperiksa_pada, 'tanggapan', r.tanggapan, 'riwayat', r.riwayat, 'versi', r.versi,
        'terkini', r.hash_server = app_private.hash_stage1_r28(p_paket_id, r.jenis_survei_id)) order by j.jenis_survei_id, r.subjek)
      from public.stage1_r28_review r join public.jenis_survei j on j.jenis_survei_id = r.jenis_survei_id
      where r.paket_id = p_paket_id), '[]'::jsonb),
    'konfirmasi', jsonb_build_object('status', v_konfirmasi->'status', 'versi', v_konfirmasi->'versi',
      'catatan', v_konfirmasi->'review'->'catatan', 'snapshot_sesuai', v_konfirmasi->'snapshot_sesuai',
      'stage2_allowed', v_konfirmasi->'stage2_allowed')
  );
end $$;

-- Provider: "Simpan hasil checklist <survei>" with the source-form answers.
create function app_private.simpan_checklist_kalibrasi_r28(
  p_paket_id integer, p_jenis_survei_kode text, p_expected_version integer, p_jawaban jsonb, p_selesai boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor integer; v_jenis integer; v_row public.stage1_r28_survei; v_old jsonb;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_tahap_kalibrasi(p_paket_id);
  v_jenis := app_private.jenis_survei_paket_r28(p_paket_id, p_jenis_survei_kode);
  if p_jawaban is null or jsonb_typeof(p_jawaban) <> 'object' or pg_column_size(p_jawaban) > 262144
     or exists (select 1 from jsonb_each(p_jawaban) e where jsonb_typeof(e.value) <> 'string' or length(e.key) > 200) then
    raise exception 'Jawaban formulir tidak valid' using errcode = '22023'; end if;
  if p_selesai is null or p_expected_version is null or p_expected_version < 0 then
    raise exception 'Data checklist tidak valid' using errcode = '22023'; end if;
  select * into v_row from public.stage1_r28_survei where paket_id = p_paket_id and jenis_survei_id = v_jenis for update;
  if coalesce(v_row.versi, 0) <> p_expected_version then
    raise exception 'Checklist telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  insert into public.stage1_r28_survei(paket_id, jenis_survei_id, jawaban_form, checklist_selesai, versi, diubah_oleh, updated_at)
  values (p_paket_id, v_jenis, p_jawaban, p_selesai, 1, v_actor, clock_timestamp())
  on conflict (paket_id, jenis_survei_id) do update set jawaban_form = excluded.jawaban_form,
    checklist_selesai = excluded.checklist_selesai, versi = public.stage1_r28_survei.versi + 1,
    diubah_oleh = excluded.diubah_oleh, updated_at = excluded.updated_at
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage1_r28_survei', p_paket_id || ':' || v_jenis, 'SIMPAN_CHECKLIST_KALIBRASI_R28', v_old, to_jsonb(v_row), localtimestamp);
  perform app_private.sinkron_konfirmasi_r28(p_paket_id, v_actor, false);
  return app_private.baca_tahap1_r28(p_paket_id);
end $$;

-- PIC: record or update the review of one survey x subject.
create function app_private.simpan_review_kalibrasi_r28(
  p_paket_id integer, p_jenis_survei_kode text, p_subjek text, p_expected_version integer,
  p_hasil text, p_catatan text, p_referensi_bukti text, p_tanda_sumber text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor integer; v_jenis integer; v_row public.stage1_r28_review; v_exists boolean; v_old jsonb;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic');
  v_jenis := app_private.jenis_survei_paket_r28(p_paket_id, p_jenis_survei_kode);
  if p_subjek not in ('Alat dan personel','Sertifikat kalibrasi','Hasil kalibrasi','Dokumen pendukung')
     or p_hasil not in ('Sesuai','Perlu klarifikasi','Ada ketidaksesuaian')
     or length(btrim(coalesce(p_catatan, ''))) not between 1 and 2000
     or length(coalesce(p_referensi_bukti, '')) > 255
     or (p_hasil = 'Ada ketidaksesuaian' and length(btrim(coalesce(p_referensi_bukti, ''))) = 0)
     or length(coalesce(p_tanda_sumber, '')) not between 1 and 64
     or p_expected_version is null or p_expected_version < 0 then
    raise exception 'Hasil pemeriksaan tidak valid' using errcode = '22023'; end if;
  select * into v_row from public.stage1_r28_review
  where paket_id = p_paket_id and jenis_survei_id = v_jenis and subjek = p_subjek for update;
  v_exists := found;
  if coalesce(v_row.versi, 0) <> p_expected_version then
    raise exception 'Pemeriksaan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  if v_exists then
    update public.stage1_r28_review set
      riwayat = riwayat || jsonb_build_array(jsonb_build_object('result', hasil, 'note', catatan,
        'evidenceReference', referensi_bukti, 'reviewedAt', diperiksa_pada, 'sourceSignature', tanda_sumber, 'response', tanggapan)),
      hasil = p_hasil, catatan = btrim(p_catatan), referensi_bukti = btrim(coalesce(p_referensi_bukti, '')),
      tanda_sumber = p_tanda_sumber, hash_server = app_private.hash_stage1_r28(p_paket_id, v_jenis),
      diperiksa_oleh = v_actor, diperiksa_pada = current_date, tanggapan = null, versi = versi + 1, updated_at = clock_timestamp()
    where paket_id = p_paket_id and jenis_survei_id = v_jenis and subjek = p_subjek
    returning * into v_row;
  else
    insert into public.stage1_r28_review(paket_id, jenis_survei_id, subjek, hasil, catatan, referensi_bukti, tanda_sumber,
      hash_server, diperiksa_oleh, diperiksa_pada)
    values (p_paket_id, v_jenis, p_subjek, p_hasil, btrim(p_catatan), btrim(coalesce(p_referensi_bukti, '')), p_tanda_sumber,
      app_private.hash_stage1_r28(p_paket_id, v_jenis), v_actor, current_date)
    returning * into v_row;
  end if;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage1_r28_review', p_paket_id || ':' || v_jenis || ':' || p_subjek, 'SIMPAN_REVIEW_KALIBRASI_R28', v_old, to_jsonb(v_row), localtimestamp);
  perform app_private.sinkron_konfirmasi_r28(p_paket_id, v_actor, true);
  return app_private.baca_tahap1_r28(p_paket_id);
end $$;

-- Provider: one response to a review that is not "Sesuai"; PIC then reviews again.
create function app_private.tanggapi_review_kalibrasi_r28(
  p_paket_id integer, p_jenis_survei_kode text, p_subjek text, p_expected_version integer, p_catatan text, p_referensi text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor integer; v_jenis integer; v_row public.stage1_r28_review; v_old jsonb;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider');
  v_jenis := app_private.jenis_survei_paket_r28(p_paket_id, p_jenis_survei_kode);
  if length(btrim(coalesce(p_catatan, ''))) not between 1 and 2000 or length(coalesce(p_referensi, '')) > 255 then
    raise exception 'Tanggapan tidak valid' using errcode = '22023'; end if;
  select * into v_row from public.stage1_r28_review
  where paket_id = p_paket_id and jenis_survei_id = v_jenis and subjek = p_subjek for update;
  if not found then raise exception 'Pemeriksaan tidak ditemukan' using errcode = 'P0002'; end if;
  if v_row.versi <> p_expected_version then
    raise exception 'Pemeriksaan telah berubah. Muat ulang sebelum menanggapi' using errcode = 'PT409'; end if;
  if v_row.hasil = 'Sesuai' or v_row.tanggapan is not null then
    raise exception 'Pemeriksaan ini tidak menunggu tanggapan' using errcode = '55000'; end if;
  v_old := to_jsonb(v_row);
  update public.stage1_r28_review set tanggapan = jsonb_build_object('note', btrim(p_catatan),
      'reference', btrim(coalesce(p_referensi, '')), 'respondedAt', current_date),
    versi = versi + 1, updated_at = clock_timestamp()
  where paket_id = p_paket_id and jenis_survei_id = v_jenis and subjek = p_subjek
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage1_r28_review', p_paket_id || ':' || v_jenis || ':' || p_subjek, 'TANGGAPI_REVIEW_KALIBRASI_R28', v_old, to_jsonb(v_row), localtimestamp);
  return app_private.baca_tahap1_r28(p_paket_id);
end $$;

revoke all on function app_private.hash_stage1_r28(integer,integer), app_private.sinkron_konfirmasi_r28(integer,integer,boolean),
  app_private.jenis_survei_paket_r28(integer,text) from public, anon, authenticated;
revoke all on function app_private.baca_tahap1_r28(integer),
  app_private.simpan_checklist_kalibrasi_r28(integer,text,integer,jsonb,boolean),
  app_private.simpan_review_kalibrasi_r28(integer,text,text,integer,text,text,text,text),
  app_private.tanggapi_review_kalibrasi_r28(integer,text,text,integer,text,text) from public, anon;
grant execute on function app_private.baca_tahap1_r28(integer),
  app_private.simpan_checklist_kalibrasi_r28(integer,text,integer,jsonb,boolean),
  app_private.simpan_review_kalibrasi_r28(integer,text,text,integer,text,text,text,text),
  app_private.tanggapi_review_kalibrasi_r28(integer,text,text,integer,text,text) to authenticated;

create function public.baca_tahap1_r28(p_paket_id integer)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_tahap1_r28(p_paket_id); $$;
create function public.simpan_checklist_kalibrasi_r28(p_paket_id integer, p_jenis_survei_kode text, p_expected_version integer, p_jawaban jsonb, p_selesai boolean)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_checklist_kalibrasi_r28(p_paket_id, p_jenis_survei_kode, p_expected_version, p_jawaban, p_selesai); $$;
create function public.simpan_review_kalibrasi_r28(p_paket_id integer, p_jenis_survei_kode text, p_subjek text, p_expected_version integer,
  p_hasil text, p_catatan text, p_referensi_bukti text, p_tanda_sumber text)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_review_kalibrasi_r28(p_paket_id, p_jenis_survei_kode, p_subjek, p_expected_version, p_hasil, p_catatan, p_referensi_bukti, p_tanda_sumber); $$;
create function public.tanggapi_review_kalibrasi_r28(p_paket_id integer, p_jenis_survei_kode text, p_subjek text, p_expected_version integer, p_catatan text, p_referensi text)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.tanggapi_review_kalibrasi_r28(p_paket_id, p_jenis_survei_kode, p_subjek, p_expected_version, p_catatan, p_referensi); $$;
revoke all on function public.baca_tahap1_r28(integer),
  public.simpan_checklist_kalibrasi_r28(integer,text,integer,jsonb,boolean),
  public.simpan_review_kalibrasi_r28(integer,text,text,integer,text,text,text,text),
  public.tanggapi_review_kalibrasi_r28(integer,text,text,integer,text,text) from public, anon;
grant execute on function public.baca_tahap1_r28(integer),
  public.simpan_checklist_kalibrasi_r28(integer,text,integer,jsonb,boolean),
  public.simpan_review_kalibrasi_r28(integer,text,text,integer,text,text,text,text),
  public.tanggapi_review_kalibrasi_r28(integer,text,text,integer,text,text) to authenticated;
