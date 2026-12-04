-- APPLIED 2026-12-04 as migration stage6_penerimaan_r28 (project vnvknmwcidberkjwtqjx). Tahap 6 R28 "Penerimaan":
--   * stage6_r28_penerimaan: one row per package with the R28 acceptance state (acceptance object without the term
--     definitions). Term definitions (percent, due date, required output) come from public.termin; a package without
--     termin rows shows the KAK T1-T4 template without dates (frontend).
--   * simpan_penerimaan_r28 saves it. Role rules:
--       Penyedia: term progress/note/completion, Semester II evidence; the resets R28 applies (revalidation, final
--         report and final acceptance back to false).
--       PIC Balai: partial acceptance BA (T1, T2), acceptance criteria, decision Ditolak with reason, review note,
--         final acceptance BA reference; the reset R28 applies (a removed BA un-completes its term).
--   * A term is complete only with its partial BA. BA T1 needs Tahap 2 effective; BA T2 needs an accepted
--     (DITERIMA) Tahap 3B period.
--   * Not wired (need VALID from the source system and Audit Tingkat 3): T3/T4, upload VALID Semester II,
--     revalidation Semester II, final report, decision Diterima / Diterima dengan Catatan, final acceptance.
-- Tables are reachable only through the security-definer RPCs below (RLS on, no policies, no grants).

create table public.stage6_r28_penerimaan (
  paket_id integer primary key references public.paket_kontrak(paket_id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 65536),
  versi integer not null default 1 check (versi >= 1),
  diubah_oleh integer not null references public.pengguna(pengguna_id),
  updated_at timestamptz not null default clock_timestamp()
);
create index stage6_r28_penerimaan_pengubah_idx on public.stage6_r28_penerimaan(diubah_oleh);
alter table public.stage6_r28_penerimaan enable row level security;
revoke all on public.stage6_r28_penerimaan from public, anon, authenticated;

create function app_private.baca_penerimaan_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_row public.stage6_r28_penerimaan;
begin
  perform app_private.assert_survei_read(p_paket_id);
  select * into v_row from public.stage6_r28_penerimaan s where s.paket_id = p_paket_id;
  return jsonb_build_object('data', coalesce(v_row.data, '{}'::jsonb), 'versi', coalesce(v_row.versi, 0),
    'termin', coalesce((select jsonb_agg(jsonb_build_object('nomor', t.nomor, 'persen_bobot', t.persen_bobot,
      'batas_waktu', t.batas_waktu, 'output_wajib', t.output_wajib) order by t.nomor)
      from public.termin t where t.paket_id = p_paket_id), '[]'::jsonb));
end $$;

create function app_private.simpan_penerimaan_r28(p_paket_id integer, p_expected_version integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_pic boolean; v_row public.stage6_r28_penerimaan; v_old jsonb; v_old_data jsonb;
  v_key text; v_changed text[]; v_allowed text[]; v_term jsonb; v_old_term jsonb; v_receipts text[]; v_old_receipts text[];
  c_keys constant text[] := array['partialReceipts','terms','semesterTwoRevalidation','finalReport','finalAcceptance',
    'finalAcceptanceBa','acceptanceCriteria','acceptanceDecision','acceptanceReviewNote','acceptanceRejectionReason','semesterTwoEvidence'];
  c_evidence_keys constant text[] := array['calibrationDate','calibrationReference','validationDate','validationReference',
    'uploadDate','uploadValid','objectionsClosed','finalReportReference'];
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  begin
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider'); v_pic := false;
  exception when insufficient_privilege or no_data_found then
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic'); v_pic := true;
  end;

  -- Shape.
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 65536 then
    raise exception 'Data penerimaan tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_data) loop
    if not v_key = any(c_keys) then raise exception 'Isian penerimaan tidak dikenal: %', v_key using errcode = '22023'; end if;
  end loop;
  if jsonb_typeof(p_data->'partialReceipts') is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_data->'partialReceipts') e
       where jsonb_typeof(e) <> 'string' or e #>> '{}' not in ('BA penerimaan T1', 'BA penerimaan T2', 'BA penerimaan T3', 'BA penerimaan T4'))
     or jsonb_typeof(p_data->'terms') is distinct from 'array' or jsonb_array_length(p_data->'terms') > 4
     or exists (select 1 from jsonb_array_elements(p_data->'terms') e where jsonb_typeof(e) <> 'object'
       or coalesce(e->>'id', '') not in ('T1', 'T2', 'T3', 'T4')
       or exists (select 1 from jsonb_object_keys(e) k where k not in ('id', 'complete', 'note', 'progress'))
       or jsonb_typeof(e->'complete') is distinct from 'boolean' or jsonb_typeof(e->'note') is distinct from 'string'
       or length(e->>'note') > 2000
       or (e ? 'progress' and (jsonb_typeof(e->'progress') <> 'number' or (e->>'progress')::numeric not between 0 and 100)))
     or (select count(distinct e->>'id') from jsonb_array_elements(p_data->'terms') e) <> jsonb_array_length(p_data->'terms')
     or exists (select 1 from unnest(array['semesterTwoRevalidation','finalReport','finalAcceptance']) k
       where jsonb_typeof(p_data->k) is distinct from 'boolean')
     or exists (select 1 from unnest(array['finalAcceptanceBa','acceptanceReviewNote','acceptanceRejectionReason']) k
       where p_data ? k and (jsonb_typeof(p_data->k) <> 'string' or length(p_data->>k) > 2000))
     or (p_data ? 'acceptanceCriteria' and (jsonb_typeof(p_data->'acceptanceCriteria') <> 'object'
       or (select count(*) from jsonb_object_keys(p_data->'acceptanceCriteria')) > 30
       or exists (select 1 from jsonb_each(p_data->'acceptanceCriteria') e where jsonb_typeof(e.value) <> 'boolean' or length(e.key) > 300)))
     or coalesce(p_data->>'acceptanceDecision', 'Belum Diperiksa') not in ('Belum Diperiksa', 'Diterima', 'Diterima dengan Catatan', 'Ditolak')
     or (p_data ? 'semesterTwoEvidence' and (jsonb_typeof(p_data->'semesterTwoEvidence') <> 'object'
       or exists (select 1 from jsonb_object_keys(p_data->'semesterTwoEvidence') k where not k = any(c_evidence_keys))
       or exists (select 1 from unnest(array['uploadValid','objectionsClosed']) k
         where (p_data->'semesterTwoEvidence') ? k and jsonb_typeof(p_data->'semesterTwoEvidence'->k) <> 'boolean')
       or exists (select 1 from unnest(array['calibrationDate','calibrationReference','validationDate','validationReference','uploadDate','finalReportReference']) k
         where (p_data->'semesterTwoEvidence') ? k and (jsonb_typeof(p_data->'semesterTwoEvidence'->k) <> 'string'
           or length(p_data->'semesterTwoEvidence'->>k) > 2000))
       or exists (select 1 from unnest(array['calibrationDate','validationDate','uploadDate']) k
         where coalesce(p_data->'semesterTwoEvidence'->>k, '') <> '' and p_data->'semesterTwoEvidence'->>k !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))) then
    raise exception 'Bentuk isian penerimaan tidak valid' using errcode = '22023'; end if;

  -- Needs VALID from the source system and Audit Tingkat 3 (not on the server yet).
  select array(select jsonb_array_elements_text(p_data->'partialReceipts')) into v_receipts;
  if (p_data->>'finalAcceptance')::boolean or (p_data->>'finalReport')::boolean or (p_data->>'semesterTwoRevalidation')::boolean
     or coalesce(p_data->>'acceptanceDecision', '') in ('Diterima', 'Diterima dengan Catatan')
     or v_receipts && array['BA penerimaan T3', 'BA penerimaan T4']
     or exists (select 1 from jsonb_array_elements(p_data->'terms') e where e->>'id' in ('T3', 'T4') and (e->>'complete')::boolean)
     or coalesce((p_data->'semesterTwoEvidence'->>'uploadValid')::boolean, false) then
    raise exception 'Termin T3/T4, laporan akhir, revalidasi Semester II dan penerimaan akhir menunggu status VALID dan Audit Tingkat 3'
      using errcode = '55000'; end if;
  if exists (select 1 from jsonb_array_elements(p_data->'terms') e
      where (e->>'complete')::boolean and not ('BA penerimaan ' || (e->>'id')) = any(v_receipts)) then
    raise exception 'Termin hanya selesai setelah BA penerimaan parsialnya dicatat' using errcode = '22023'; end if;
  if p_data->>'acceptanceDecision' = 'Ditolak' and coalesce(btrim(p_data->>'acceptanceRejectionReason'), '') = '' then
    raise exception 'Alasan penolakan wajib diisi' using errcode = '22023'; end if;

  select * into v_row from public.stage6_r28_penerimaan s where s.paket_id = p_paket_id for update;
  if coalesce(v_row.versi, 0) <> coalesce(p_expected_version, -1) then
    raise exception 'Data penerimaan telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
  v_old := to_jsonb(v_row);
  v_old_data := coalesce(v_row.data, '{}'::jsonb);
  select array(select jsonb_array_elements_text(coalesce(v_old_data->'partialReceipts', '[]'))) into v_old_receipts;
  select coalesce(array_agg(k), '{}') into v_changed from unnest(c_keys) k
    where coalesce(v_old_data->k, case when k in ('semesterTwoRevalidation','finalReport','finalAcceptance') then 'false'::jsonb
      when k in ('partialReceipts','terms') then '[]'::jsonb end) is distinct from (p_data->k);

  if v_pic then
    v_allowed := array['partialReceipts','acceptanceCriteria','acceptanceDecision','acceptanceRejectionReason','acceptanceReviewNote',
      'finalAcceptanceBa','semesterTwoRevalidation','finalAcceptance'];
    -- R28 un-completes a term whose BA the PIC removes; nothing else of a term may change.
    if 'terms' = any(v_changed) then
      if exists (select 1 from jsonb_array_elements(p_data->'terms') e
          left join lateral (select o from jsonb_array_elements(coalesce(v_old_data->'terms', '[]')) o where o->>'id' = e->>'id') old on true
          where (old.o is null and (e->>'complete')::boolean)
             or (old.o is not null and (e - 'complete') is distinct from (old.o - 'complete'))
             or (old.o is not null and (e->>'complete')::boolean and not (old.o->>'complete')::boolean)
             or (old.o is not null and not (e->>'complete')::boolean and (old.o->>'complete')::boolean
                 and ('BA penerimaan ' || (e->>'id')) = any(v_receipts)))
         or jsonb_array_length(p_data->'terms') < jsonb_array_length(coalesce(v_old_data->'terms', '[]')) then
        raise exception 'Termin diisi oleh Penyedia' using errcode = '42501'; end if;
      v_allowed := v_allowed || 'terms';
    end if;
    -- New partial BA: T1 needs Tahap 2 effective; T2 needs an accepted Tahap 3B period.
    if 'BA penerimaan T1' = any(v_receipts) and not 'BA penerimaan T1' = any(v_old_receipts)
       and coalesce((app_private.baca_produksi_r28(p_paket_id)->'pengajuan'->>'efektif')::boolean, false) is not true then
      raise exception 'BA penerimaan T1 menunggu validasi produksi (Tahap 2) disetujui' using errcode = '55000'; end if;
    if 'BA penerimaan T2' = any(v_receipts) and not 'BA penerimaan T2' = any(v_old_receipts)
       and not exists (select 1 from public.stage3b_r28_periode v where v.paket_id = p_paket_id and v.status = 'DITERIMA') then
      raise exception 'BA penerimaan T2 menunggu periode verval Tahap 3B yang diterima' using errcode = '55000'; end if;
  else
    v_allowed := array['terms','semesterTwoEvidence','semesterTwoRevalidation','finalReport','finalAcceptance'];
    -- The Penyedia never records a decision or a BA of the PIC.
    if (p_data->'partialReceipts') is distinct from coalesce(v_old_data->'partialReceipts', '[]'::jsonb) then
      raise exception 'BA penerimaan parsial dicatat oleh PIC Balai' using errcode = '42501'; end if;
  end if;
  if not v_changed <@ v_allowed then
    raise exception 'Peran aktif tidak berwenang mengubah: %', array_to_string(array(select unnest(v_changed) except select unnest(v_allowed)), ', ')
      using errcode = '42501'; end if;

  insert into public.stage6_r28_penerimaan as s(paket_id, data, diubah_oleh)
  values (p_paket_id, p_data, v_actor)
  on conflict (paket_id) do update set data = excluded.data, versi = s.versi + 1, diubah_oleh = excluded.diubah_oleh, updated_at = clock_timestamp()
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'stage6_r28_penerimaan', p_paket_id::text, case when v_pic then 'PENERIMAAN_PIC_R28' else 'PENERIMAAN_PENYEDIA_R28' end,
    v_old, to_jsonb(v_row), localtimestamp);
  return app_private.baca_penerimaan_r28(p_paket_id);
end $$;

revoke all on function app_private.baca_penerimaan_r28(integer), app_private.simpan_penerimaan_r28(integer,integer,jsonb) from public, anon;
grant execute on function app_private.baca_penerimaan_r28(integer), app_private.simpan_penerimaan_r28(integer,integer,jsonb) to authenticated;

create function public.baca_penerimaan_r28(p_paket_id integer)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_penerimaan_r28(p_paket_id); $$;
create function public.simpan_penerimaan_r28(p_paket_id integer, p_expected_version integer, p_data jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.simpan_penerimaan_r28(p_paket_id, p_expected_version, p_data); $$;
revoke all on function public.baca_penerimaan_r28(integer), public.simpan_penerimaan_r28(integer,integer,jsonb) from public, anon;
grant execute on function public.baca_penerimaan_r28(integer), public.simpan_penerimaan_r28(integer,integer,jsonb) to authenticated;
