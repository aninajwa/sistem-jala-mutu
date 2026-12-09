-- APPLIED 2026-12-04 as migration stage3b_verval_r28 (project vnvknmwcidberkjwtqjx). Tahap 3B R28 "Verifikasi dan Validasi Berkala" (Verval 14 hari):
--   * stage3b_r28_jadwal: the package survey schedule the R28 period selector needs (period N = start + (N-1)*14 days,
--     14 days long, cut at the schedule end).
--   * stage3b_r28_periode: one row per package period with the R28 cycle (VervalCycle) and the answers of the R28
--     source forms of that period, keyed "<survey>:<phase>" (consistency and internal = Penyedia, periodic14 = PIC).
--   * simpan_verval_r28 saves one period. Role rules:
--       Penyedia: technical fields (protocols, IRI CV / PCI values, re-rating, affected tool, scope) and the
--         consistency/internal forms while the period is BERJALAN or PERLU_PERBAIKAN. "Serahkan hasil periode"
--         (periodCompleted -> true) needs the schedule, a selected scope inside the package, re-rating Sesuai,
--         IRI CV 0-5 and PCI within limit, and the forms of each selected survey: status DIAJUKAN.
--       PIC Balai: review fields (per-survey review, final validation, bridge validation) and the periodic14 form while
--         DIAJUKAN. "Minta pengajuan ulang" (providerResubmissionRequired -> true): PERLU_PERBAIKAN. "Catat BA"
--         (certificateId set): every selected survey reviewed Sesuai, overall review Sesuai, unique BA number: DITERIMA.
--   * The legacy siklus_verval row of the same period follows (DIAJUKAN / PERLU_PERBAIKAN / DITERIMA + berita_acara),
--     so Dashboard progress and the Tahap 4 gate (tahap4_blockers) keep working unchanged.
--   * Not wired here: holding daily records ("Tahan data 14 hari") and findings that open correction cases.
-- Tables are reachable only through the security-definer RPCs below (RLS on, no policies, no grants).

create table public.stage3b_r28_jadwal (
  paket_id integer primary key references public.paket_kontrak(paket_id) on delete cascade,
  mulai date not null,
  selesai date not null check (selesai >= mulai),
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp()
);
create index stage3b_r28_jadwal_pengubah_idx on public.stage3b_r28_jadwal(diubah_oleh);

create table public.stage3b_r28_periode (
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  periode integer not null check (periode between 1 and 500),
  siklus jsonb not null check (jsonb_typeof(siklus) = 'object' and pg_column_size(siklus) <= 131072),
  jawaban jsonb not null default '{}' check (jsonb_typeof(jawaban) = 'object' and pg_column_size(jawaban) <= 262144),
  status text not null default 'BERJALAN' check (status in ('BERJALAN', 'DIAJUKAN', 'PERLU_PERBAIKAN', 'DITERIMA')),
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (paket_id, periode)
);
create index stage3b_r28_periode_pengubah_idx on public.stage3b_r28_periode(diubah_oleh);
alter table public.stage3b_r28_jadwal enable row level security;
alter table public.stage3b_r28_periode enable row level security;
revoke all on public.stage3b_r28_jadwal, public.stage3b_r28_periode from public, anon, authenticated;

create function app_private.baca_verval_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_jadwal public.stage3b_r28_jadwal;
begin
  perform app_private.assert_survei_read(p_paket_id);
  select * into v_jadwal from public.stage3b_r28_jadwal j where j.paket_id = p_paket_id;
  return jsonb_build_object(
    'jadwal', case when v_jadwal.paket_id is null then null
      else jsonb_build_object('mulai', v_jadwal.mulai, 'selesai', v_jadwal.selesai, 'versi', v_jadwal.versi) end,
    'periode', coalesce((select jsonb_agg(jsonb_build_object('periode', p.periode, 'siklus', p.siklus, 'jawaban', p.jawaban,
        'status', p.status, 'versi', p.versi) order by p.periode)
      from public.stage3b_r28_periode p where p.paket_id = p_paket_id), '[]'::jsonb));
end $$;

create function app_private.simpan_jadwal_verval_r28(p_paket_id integer, p_expected_version integer, p_mulai date, p_selesai date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor integer; v_row public.stage3b_r28_jadwal; v_old jsonb;
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider');
  if p_mulai is null or p_selesai is null or p_selesai < p_mulai or p_selesai - p_mulai > 3660 then
    raise exception 'Jadwal survei tidak valid' using errcode = '22023'; end if;
  select * into v_row from public.stage3b_r28_jadwal j where j.paket_id = p_paket_id for update;
  if coalesce(v_row.versi, 0) <> coalesce(p_expected_version, -1) then
    raise exception 'Jadwal telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  insert into public.stage3b_r28_jadwal as j(paket_id, mulai, selesai, diubah_oleh) values (p_paket_id, p_mulai, p_selesai, v_actor)
  on conflict (paket_id) do update set mulai = excluded.mulai, selesai = excluded.selesai, versi = j.versi + 1,
    diubah_oleh = excluded.diubah_oleh, updated_at = clock_timestamp()
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage3b_r28_jadwal', p_paket_id::text, 'JADWAL_VERVAL_R28', v_old, to_jsonb(v_row), localtimestamp);
  return app_private.baca_verval_r28(p_paket_id);
end $$;

create function app_private.simpan_verval_r28(
  p_paket_id integer, p_periode integer, p_expected_version integer, p_siklus jsonb, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_pic boolean; v_jadwal public.stage3b_r28_jadwal; v_row public.stage3b_r28_periode;
  v_old jsonb; v_old_siklus jsonb; v_old_jawaban jsonb; v_status text; v_key text; v_changed text[]; v_allowed text[];
  v_start date; v_end date; v_types text[]; v_type text; v_submit boolean; v_resubmit boolean; v_ba boolean; v_aksi text;
  v_pci numeric; v_pci_limit numeric;
  c_cycle_keys constant text[] := array['submittedRecordIds','providerResubmissionRequired','reviewPendingTypes','surveyReviews',
    'requiresReview','reviewReason','lastCompletedDate','selectedTypes','periodCompleted','heldRecordIds','checkedProtocols',
    'iriCoefficientVariation','pciAiStandardDeviation','pciManualMaxDifferencePercent','reRatingStatus','consistency',
    'bridgeFieldValidation','finalPeriodValidation','certificateId','userReview','userReviewNote','bridgeValidatedPercent',
    'bridgeValidatedSampleIds','bridgeValidationReport','finalValidationLocation','finalToolUnchanged','affectedTool'];
  c_provider_keys constant text[] := array['selectedTypes','periodCompleted','submittedRecordIds','providerResubmissionRequired',
    'checkedProtocols','iriCoefficientVariation','pciAiStandardDeviation','pciManualMaxDifferencePercent','reRatingStatus',
    'consistency','affectedTool','requiresReview','reviewReason'];
  c_pic_keys constant text[] := array['surveyReviews','userReview','userReviewNote','reviewPendingTypes','bridgeFieldValidation',
    'bridgeValidatedPercent','bridgeValidatedSampleIds','bridgeValidationReport','finalPeriodValidation','finalValidationLocation',
    'finalToolUnchanged','certificateId','providerResubmissionRequired','requiresReview','reviewReason','lastCompletedDate',
    'consistency','heldRecordIds'];
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  -- Penyedia (package owner) or PIC Balai of the package; anyone else is refused by both checks.
  begin
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider'); v_pic := false;
  exception when insufficient_privilege or no_data_found then
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic'); v_pic := true;
  end;
  if coalesce((app_private.baca_produksi_r28(p_paket_id)->'pengajuan'->>'efektif')::boolean, false) is not true then
    raise exception 'Validasi produksi (Tahap 2) belum disetujui atau perlu diperiksa ulang' using errcode = '55000'; end if;
  select * into v_jadwal from public.stage3b_r28_jadwal j where j.paket_id = p_paket_id;
  if not found then raise exception 'Jadwal survei paket belum dilengkapi Penyedia' using errcode = '55000'; end if;
  v_start := v_jadwal.mulai + (p_periode - 1) * 14;
  v_end := least(v_start + 13, v_jadwal.selesai);
  if p_periode is null or p_periode < 1 or v_start > v_jadwal.selesai then
    raise exception 'Periode di luar jadwal survei paket' using errcode = '22023'; end if;

  if p_siklus is null or jsonb_typeof(p_siklus) <> 'object' or pg_column_size(p_siklus) > 131072
     or p_jawaban is null or jsonb_typeof(p_jawaban) <> 'object' or pg_column_size(p_jawaban) > 262144 then
    raise exception 'Data periode tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_siklus) loop
    if not v_key = any(c_cycle_keys) then raise exception 'Isian periode tidak dikenal: %', v_key using errcode = '22023'; end if;
  end loop;
  select array_agg(j.kode) into v_types from public.paket_survei_kontrak ps join public.jenis_survei j using (jenis_survei_id)
    where ps.paket_id = p_paket_id;
  for v_key in select jsonb_object_keys(p_jawaban) loop
    if split_part(v_key, ':', 2) not in ('consistency', 'internal', 'periodic14')
       or not upper(replace(split_part(v_key, ':', 1), ' ', '_')) = any(coalesce(v_types, '{}'))
       or jsonb_typeof(p_jawaban->v_key) <> 'object'
       or exists (select 1 from jsonb_each(p_jawaban->v_key) e where jsonb_typeof(e.value) <> 'string') then
      raise exception 'Jawaban pemeriksaan tidak valid: %', v_key using errcode = '22023'; end if;
  end loop;

  select * into v_row from public.stage3b_r28_periode p where p.paket_id = p_paket_id and p.periode = p_periode for update;
  if coalesce(v_row.versi, 0) <> coalesce(p_expected_version, -1) then
    raise exception 'Periode telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  v_old_siklus := coalesce(v_row.siklus, '{}'::jsonb);
  v_old_jawaban := coalesce(v_row.jawaban, '{}'::jsonb);
  v_status := coalesce(v_row.status, 'BERJALAN');

  select coalesce(array_agg(k), '{}') into v_changed from unnest(c_cycle_keys) k
    where (v_old_siklus->k) is distinct from (p_siklus->k);
  -- Form answers: each role may only change its own phase.
  if exists (select 1 from (select jsonb_object_keys(v_old_jawaban) k union select jsonb_object_keys(p_jawaban)) a
      where (v_old_jawaban->a.k) is distinct from (p_jawaban->a.k)
        and (split_part(a.k, ':', 2) = 'periodic14') is distinct from v_pic) then
    raise exception 'Peran aktif tidak berwenang mengubah isian pemeriksaan ini' using errcode = '42501'; end if;

  v_submit := not v_pic and coalesce((p_siklus->>'periodCompleted')::boolean, false)
    and (not coalesce((v_old_siklus->>'periodCompleted')::boolean, false) or v_status = 'PERLU_PERBAIKAN')
    and not coalesce((p_siklus->>'providerResubmissionRequired')::boolean, false);
  v_resubmit := v_pic and coalesce((p_siklus->>'providerResubmissionRequired')::boolean, false)
    and not coalesce((v_old_siklus->>'providerResubmissionRequired')::boolean, false);
  v_ba := v_pic and btrim(coalesce(p_siklus->>'certificateId', '')) <> ''
    and btrim(coalesce(p_siklus->>'certificateId', '')) is distinct from btrim(coalesce(v_old_siklus->>'certificateId', ''));

  if v_pic then
    v_allowed := c_pic_keys;
    if v_status = 'DITERIMA' and v_changed <@ array['requiresReview','reviewReason'] then null;
    elsif v_status <> 'DIAJUKAN' then raise exception 'Periode belum diserahkan Penyedia atau sudah ber-BA' using errcode = '55000';
    end if;
  else
    v_allowed := c_provider_keys || case when v_submit
      then array['userReview','reviewPendingTypes','bridgeFieldValidation','bridgeValidatedSampleIds'] else '{}'::text[] end;
    if v_status in ('DIAJUKAN', 'DITERIMA') and not (v_changed <@ array['requiresReview','reviewReason'] and p_jawaban = v_old_jawaban) then
      raise exception 'Periode sudah diserahkan; tunggu keputusan Balai' using errcode = '55000'; end if;
    if v_submit and p_siklus->>'userReview' is distinct from 'Belum Diperiksa' then
      raise exception 'Penyerahan harus mengosongkan review Balai' using errcode = '22023'; end if;
    if (p_siklus->>'providerResubmissionRequired')::boolean is true and not (v_old_siklus->>'providerResubmissionRequired')::boolean is true then
      raise exception 'Hanya Balai yang meminta pengajuan ulang' using errcode = '42501'; end if;
  end if;
  if not v_changed <@ v_allowed then
    raise exception 'Peran aktif tidak berwenang mengubah: %', array_to_string(array(select unnest(v_changed) except select unnest(v_allowed)), ', ')
      using errcode = '42501'; end if;

  if v_submit then
    if jsonb_typeof(p_siklus->'selectedTypes') <> 'array' or jsonb_array_length(p_siklus->'selectedTypes') = 0
       or exists (select 1 from jsonb_array_elements_text(p_siklus->'selectedTypes') t
         where not upper(replace(t, ' ', '_')) = any(coalesce(v_types, '{}'))) then
      raise exception 'Lingkup jenis survei periode tidak valid' using errcode = '22023'; end if;
    if p_siklus->>'reRatingStatus' is distinct from 'Sesuai' then raise exception 'Tuntaskan pemeriksaan konsistensi' using errcode = '55000'; end if;
    if p_siklus->'selectedTypes' ? 'IRI' and not coalesce(jsonb_typeof(p_siklus->'iriCoefficientVariation') = 'number'
       and (p_siklus->>'iriCoefficientVariation')::numeric between 0 and 5, false) then
      raise exception 'IRI CV periode harus 0–5%%' using errcode = '55000'; end if;
    if p_siklus->'selectedTypes' ? 'PCI' then
      v_pci := coalesce(case when jsonb_typeof(p_siklus->'pciAiStandardDeviation') = 'number' then (p_siklus->>'pciAiStandardDeviation')::numeric end,
        case when jsonb_typeof(p_siklus->'pciManualMaxDifferencePercent') = 'number' then (p_siklus->>'pciManualMaxDifferencePercent')::numeric end);
      v_pci_limit := case when jsonb_typeof(p_siklus->'pciAiStandardDeviation') = 'number' then 8 else 10 end;
      if v_pci is null or v_pci < 0 or v_pci > v_pci_limit then raise exception 'Konsistensi PCI periode belum memenuhi' using errcode = '55000'; end if;
    end if;
    for v_type in select jsonb_array_elements_text(p_siklus->'selectedTypes') loop
      if coalesce(p_jawaban->(v_type || ':consistency'), '{}') = '{}' or coalesce(p_jawaban->(v_type || ':internal'), '{}') = '{}' then
        raise exception '%: lengkapi Konsistensi dan V&V Internal', v_type using errcode = '55000'; end if;
    end loop;
    v_status := 'DIAJUKAN'; v_aksi := 'AJUKAN_VERVAL_R28';
  elsif v_resubmit then
    if btrim(coalesce(p_siklus->>'certificateId', '')) <> '' then raise exception 'BA sudah tercatat' using errcode = '55000'; end if;
    v_status := 'PERLU_PERBAIKAN'; v_aksi := 'MINTA_ULANG_VERVAL_R28';
  elsif v_ba then
    if p_siklus->>'userReview' is distinct from 'Sesuai' or jsonb_array_length(coalesce(p_siklus->'reviewPendingTypes', '[]')) > 0
       or exists (select 1 from jsonb_array_elements_text(v_old_siklus->'selectedTypes') t
         where p_siklus->'surveyReviews'->t->>'decision' is distinct from 'Sesuai') then
      raise exception 'Review Balai setiap jenis survei harus Sesuai sebelum BA' using errcode = '55000'; end if;
    if exists (select 1 from public.berita_acara b where b.nomor = btrim(p_siklus->>'certificateId')) then
      raise exception 'Nomor BA sudah dipakai' using errcode = '22023'; end if;
    v_status := 'DITERIMA'; v_aksi := 'BA_VERVAL_R28';
  else
    v_aksi := 'SIMPAN_VERVAL_R28';
  end if;

  insert into public.stage3b_r28_periode as p(paket_id, periode, siklus, jawaban, status, diubah_oleh)
  values (p_paket_id, p_periode, p_siklus, p_jawaban, v_status, v_actor)
  on conflict (paket_id, periode) do update set siklus = excluded.siklus, jawaban = excluded.jawaban, status = excluded.status,
    versi = p.versi + 1, diubah_oleh = excluded.diubah_oleh, updated_at = clock_timestamp()
  returning * into v_row;

  -- Keep the legacy verval cycle of this period in step (Dashboard progress, Tahap 4 gate).
  if v_submit or v_resubmit or v_ba then
    insert into public.siklus_verval as s(paket_id, siklus_ke, periode_mulai, periode_selesai, jatuh_tempo, status, versi,
      nomor_ba, diajukan_oleh, diajukan_pada, direview_oleh, direview_pada)
    values (p_paket_id, p_periode, v_start, v_end, v_end, v_status, 1,
      case when v_ba then btrim(p_siklus->>'certificateId') end,
      case when v_submit then v_actor end, case when v_submit then now() end,
      case when v_pic then v_actor end, case when v_pic then now() end)
    on conflict (paket_id, siklus_ke) do update set status = excluded.status, versi = s.versi + 1,
      periode_mulai = excluded.periode_mulai, periode_selesai = excluded.periode_selesai, jatuh_tempo = excluded.jatuh_tempo,
      nomor_ba = coalesce(excluded.nomor_ba, s.nomor_ba),
      diajukan_oleh = coalesce(excluded.diajukan_oleh, s.diajukan_oleh), diajukan_pada = coalesce(excluded.diajukan_pada, s.diajukan_pada),
      direview_oleh = coalesce(excluded.direview_oleh, s.direview_oleh), direview_pada = coalesce(excluded.direview_pada, s.direview_pada);
    if v_ba then
      insert into public.berita_acara(paket_id, jenis, nomor, tanggal, sumber_tipe, sumber_id, status)
      select p_paket_id, 'VERVAL_2_MINGGUAN', btrim(p_siklus->>'certificateId'), current_date, 'SIKLUS_VERVAL', s.siklus_id, 'SAH'
      from public.siklus_verval s where s.paket_id = p_paket_id and s.siklus_ke = p_periode;
    end if;
  end if;

  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage3b_r28_periode', p_paket_id || ':' || p_periode, v_aksi, v_old, to_jsonb(v_row), localtimestamp);
  return app_private.baca_verval_r28(p_paket_id);
end $$;

revoke all on function app_private.baca_verval_r28(integer), app_private.simpan_jadwal_verval_r28(integer,integer,date,date),
  app_private.simpan_verval_r28(integer,integer,integer,jsonb,jsonb) from public, anon;
grant execute on function app_private.baca_verval_r28(integer), app_private.simpan_jadwal_verval_r28(integer,integer,date,date),
  app_private.simpan_verval_r28(integer,integer,integer,jsonb,jsonb) to authenticated;

create function public.baca_verval_r28(p_paket_id integer)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_verval_r28(p_paket_id); $$;
create function public.simpan_jadwal_verval_r28(p_paket_id integer, p_expected_version integer, p_mulai date, p_selesai date)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_jadwal_verval_r28(p_paket_id, p_expected_version, p_mulai, p_selesai); $$;
create function public.simpan_verval_r28(p_paket_id integer, p_periode integer, p_expected_version integer, p_siklus jsonb, p_jawaban jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_verval_r28(p_paket_id, p_periode, p_expected_version, p_siklus, p_jawaban); $$;
revoke all on function public.baca_verval_r28(integer), public.simpan_jadwal_verval_r28(integer,integer,date,date),
  public.simpan_verval_r28(integer,integer,integer,jsonb,jsonb) from public, anon;
grant execute on function public.baca_verval_r28(integer), public.simpan_jadwal_verval_r28(integer,integer,date,date),
  public.simpan_verval_r28(integer,integer,integer,jsonb,jsonb) to authenticated;
