-- R28 Tindakan Perbaikan on the server (design docs/superpowers/specs/2026-12-05-koreksi-r28-design.md, option A).
-- One row per R28 CorrectionCase (data = the R28 JSON as is). The full technical checks stay in the R28 client
-- (correctionMutationError); this server repeats who may do what: creation, fixed finding identity, the status
-- transitions per role, closed cases read-only, stale versions (PT409). PIC Balai decides every proposal; the source
-- reviewer (Direktorat for "Audit tingkat 3", Penyedia for "Audit tingkat 1", otherwise PIC Balai) records the retest and
-- closes. Table: RLS on, no grants; RPC only.

create table public.koreksi_r28 (
  paket_id integer not null references public.paket_kontrak(paket_id),
  kasus_id text not null check (kasus_id ~ '^[A-Za-z0-9._:-]{1,80}$'),
  data jsonb not null,
  versi integer not null default 1,
  ajuan integer not null default 0,
  dibuat_oleh integer references public.pengguna(pengguna_id),
  diubah_oleh integer references public.pengguna(pengguna_id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (paket_id, kasus_id)
);
alter table public.koreksi_r28 enable row level security;
revoke all on public.koreksi_r28 from public, anon, authenticated;

create or replace function app_private.baca_koreksi_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return coalesce((select jsonb_agg(jsonb_build_object('kasus_id', k.kasus_id, 'data', k.data, 'versi', k.versi, 'ajuan', k.ajuan)
      order by k.created_at, k.kasus_id)
    from public.koreksi_r28 k where k.paket_id = p_paket_id), '[]'::jsonb);
end $$;

create or replace function app_private.simpan_koreksi_r28(p_paket_id integer, p_kasus_id text, p_expected_version integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor integer; v_role text; v_peran text[]; v_old public.koreksi_r28; v_row public.koreksi_r28; v_o jsonb; v_key text;
  v_types text[]; v_reviewer text; v_from text; v_to text; v_ok boolean := false; v_submit boolean := false;
  c_keys constant text[] := array['stagedActivityFinding','originPciMethod','calibrationFinding','cyclePeriod','originReference','id',
    'source','blockedStage','road','stationing','rejectionReason','severity','owner','dueDate','rootCause','fieldDataValid','surveyType',
    'actionType','proposedPlan','evidence','originalValue','proposedValue','approval','retest','status','returnStage','linkedRecordId',
    'executionReference','executionResult','retestReference','retestFailureReason','verification','verificationEvidence','reviewNote',
    'ruleScenario','ruleChecks','ruleNumbers','provinceUpdateBa'];
  c_identity constant text[] := array['id','source','blockedStage','road','stationing','surveyType','severity','rejectionReason',
    'cyclePeriod','returnStage','originReference','calibrationFinding','stagedActivityFinding','originPciMethod'];
begin
  perform 1 from public.paket_kontrak p where p.paket_id = p_paket_id for update;
  if not found then raise exception 'Paket tidak ditemukan' using errcode = 'P0002'; end if;
  -- Penyedia (package owner), PIC Balai of the package, or Direktorat.
  begin
    v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'provider'); v_role := 'provider';
  exception when insufficient_privilege or no_data_found then
    begin
      v_actor := app_private.assert_stage1_confirmation_access(p_paket_id, 'pic'); v_role := 'pic';
    exception when insufficient_privilege or no_data_found then
      select o_pengguna_id, o_peran into v_actor, v_peran from app_private.akses_catatan_konteks(p_paket_id);
      if v_actor is null or not ('direktorat' = any(coalesce(v_peran, '{}'))) then
        raise exception 'Tindakan perbaikan hanya untuk Penyedia, PIC Balai atau Direktorat paket' using errcode = '42501'; end if;
      v_role := 'direktorat';
    end;
  end;

  -- Shape.
  if p_kasus_id is null or p_kasus_id !~ '^[A-Za-z0-9._:-]{1,80}$' then
    raise exception 'ID kasus tidak valid' using errcode = '22023'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 262144 then
    raise exception 'Data kasus tidak valid' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_data) loop
    if not v_key = any(c_keys) then raise exception 'Isian kasus tidak dikenal: %', v_key using errcode = '22023'; end if;
  end loop;
  if p_data->>'id' is distinct from p_kasus_id
     or coalesce(p_data->>'status', '') not in ('Terbuka', 'Menunggu Persetujuan', 'Disetujui', 'Dilaksanakan', 'Verifikasi Ulang', 'Ditutup')
     or coalesce(p_data->>'approval', '') not in ('Draft', 'Diajukan', 'Perlu Revisi', 'Disetujui', 'Ditolak')
     or coalesce(p_data->>'retest', '') not in ('Belum Diuji', 'Lulus', 'Gagal')
     or coalesce(p_data->>'severity', '') not in ('Kritis', 'Mayor', 'Minor')
     or exists (select 1 from unnest(array['source','blockedStage','road','stationing','rejectionReason','owner','dueDate','surveyType',
         'actionType','evidence','originalValue','proposedValue','returnStage']) k
       where jsonb_typeof(p_data->k) is distinct from 'string' or length(p_data->>k) > 4000) then
    raise exception 'Bentuk isian kasus tidak valid' using errcode = '22023'; end if;
  v_reviewer := case when p_data->>'blockedStage' ~* '^Audit tingkat 3$' then 'direktorat'
    when p_data->>'blockedStage' ~* '^Audit tingkat 1$' then 'provider' else 'pic' end;
  v_to := p_data->>'status';

  select * into v_old from public.koreksi_r28 k where k.paket_id = p_paket_id and k.kasus_id = p_kasus_id for update;
  if not found then
    -- Create: opened by the source check (Penyedia or PIC; Direktorat only for its Audit Tingkat 3 finding).
    if coalesce(p_expected_version, -1) <> 0 then
      raise exception 'Kasus telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
    if v_role = 'direktorat' and v_reviewer <> 'direktorat' then
      raise exception 'Direktorat hanya membuka kasus Audit Tingkat 3' using errcode = '42501'; end if;
    select array_agg(j.kode) into v_types from public.paket_survei_kontrak ps join public.jenis_survei j using (jenis_survei_id)
      where ps.paket_id = p_paket_id;
    if v_to <> 'Terbuka' or p_data->>'approval' <> 'Draft' or p_data->>'retest' <> 'Belum Diuji'
       or btrim(p_data->>'rejectionReason') = ''
       or not upper(replace(p_data->>'surveyType', ' ', '_')) = any(coalesce(v_types, '{}')) then
      raise exception 'Kasus baru harus terbuka, berupa draf, berisi uraian temuan dan jenis survei paket' using errcode = '22023'; end if;
    v_ok := true;
  else
    if v_old.versi <> coalesce(p_expected_version, -1) then
      raise exception 'Kasus telah berubah. Muat ulang sebelum menyimpan' using errcode = 'PT409'; end if;
    v_o := v_old.data;
    if v_o->>'status' = 'Ditutup' then
      raise exception 'Kasus ditutup hanya dapat dibaca' using errcode = '42501'; end if;
    if exists (select 1 from unnest(c_identity) k where (v_o->k) is distinct from (p_data->k)) then
      raise exception 'Identitas temuan tidak boleh diganti dalam tindak lanjut' using errcode = '42501'; end if;
    v_from := v_o->>'status';
    -- Penyedia: drafts and submits the proposal (also after a returned proposal or a failed retest), then executes.
    if v_role = 'provider' and (v_from = 'Terbuka' or (v_from = 'Verifikasi Ulang' and v_o->>'retest' = 'Gagal')) then
      if v_to = 'Terbuka' and p_data->>'approval' in ('Draft', 'Perlu Revisi') then v_ok := true;
      elsif v_to = 'Menunggu Persetujuan' and p_data->>'approval' = 'Diajukan' then v_ok := true; v_submit := true; end if;
    end if;
    if not v_ok and v_role = 'provider' and v_from = 'Disetujui' and v_to = 'Dilaksanakan'
       and coalesce(btrim(p_data->>'executionReference'), '') <> '' then v_ok := true; end if;
    -- PIC Balai decides every proposal, whatever the source (R28 correctionMutationError: role B at Menunggu Persetujuan).
    if not v_ok and v_role = 'pic' and v_from = 'Menunggu Persetujuan' then
      if v_to = 'Menunggu Persetujuan' and p_data->>'approval' = v_o->>'approval' then v_ok := true;
      elsif coalesce(btrim(p_data->>'reviewNote'), '') <> '' and ((v_to = 'Disetujui' and p_data->>'approval' = 'Disetujui')
         or (v_to = 'Terbuka' and p_data->>'approval' = 'Perlu Revisi')) then v_ok := true; end if;
    end if;
    -- The source reviewer (correctionReviewer) records the retest and closes.
    if not v_ok and v_role = v_reviewer then
      if v_from = 'Dilaksanakan' and coalesce(btrim(p_data->>'retestReference'), '') <> '' then
        if (v_to = 'Verifikasi Ulang' and p_data->>'retest' = 'Lulus')
           or (v_to = 'Terbuka' and p_data->>'retest' = 'Gagal' and p_data->>'approval' = 'Perlu Revisi'
             and coalesce(btrim(p_data->>'retestFailureReason'), '') <> '') then v_ok := true; end if;
      elsif v_from = 'Verifikasi Ulang' and v_o->>'retest' = 'Lulus' and v_to = 'Ditutup' then v_ok := true;
      end if;
    end if;
    if not v_ok then
      raise exception 'Transisi % → % bukan kewenangan peran aktif atau belum memenuhi syarat', v_from, v_to using errcode = '42501'; end if;
  end if;

  insert into public.koreksi_r28 as k(paket_id, kasus_id, data, ajuan, dibuat_oleh, diubah_oleh)
  values (p_paket_id, p_kasus_id, p_data, case when v_submit then 1 else 0 end, v_actor, v_actor)
  on conflict (paket_id, kasus_id) do update set data = excluded.data, versi = k.versi + 1,
    ajuan = k.ajuan + case when v_submit then 1 else 0 end, diubah_oleh = excluded.diubah_oleh, updated_at = clock_timestamp()
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_actor, 'koreksi_r28', p_paket_id || ':' || p_kasus_id, 'KOREKSI_R28', to_jsonb(v_old),
    to_jsonb(v_row) || jsonb_build_object('peran', v_role), localtimestamp);
  return app_private.baca_koreksi_r28(p_paket_id);
end $$;

create or replace function public.baca_koreksi_r28(p_paket_id integer)
returns jsonb language sql set search_path = '' as $$ select app_private.baca_koreksi_r28(p_paket_id); $$;
create or replace function public.simpan_koreksi_r28(p_paket_id integer, p_kasus_id text, p_expected_version integer, p_data jsonb)
returns jsonb language sql set search_path = '' as $$ select app_private.simpan_koreksi_r28(p_paket_id, p_kasus_id, p_expected_version, p_data); $$;
revoke all on function app_private.baca_koreksi_r28(integer), app_private.simpan_koreksi_r28(integer, text, integer, jsonb)
  from public, anon, authenticated;
revoke all on function public.baca_koreksi_r28(integer), public.simpan_koreksi_r28(integer, text, integer, jsonb) from public, anon;
grant execute on function public.baca_koreksi_r28(integer), public.simpan_koreksi_r28(integer, text, integer, jsonb) to authenticated;
-- The public wrappers run as the caller and call app_private, so the caller also needs execute there (applied 20261205201000).
grant execute on function app_private.baca_koreksi_r28(integer), app_private.simpan_koreksi_r28(integer, text, integer, jsonb) to authenticated;

-- Package list: "koreksi_terbuka" also counts open R28 cases. baca_tahap_paket_saya is redefined from its live body
-- with only that count line changed; the block fails if the line is not found exactly once.
do $$
declare v_def text; v_old text := '(select count(*) from public.kasus_temuan k where k.paket_id = p.paket_id and k.status <> ''Ditutup'') as koreksi_terbuka';
  v_new text := '((select count(*) from public.kasus_temuan k where k.paket_id = p.paket_id and k.status <> ''Ditutup'')
          + (select count(*) from public.koreksi_r28 r where r.paket_id = p.paket_id and r.data->>''status'' <> ''Ditutup'')) as koreksi_terbuka';
begin
  v_def := pg_get_functiondef('public.baca_tahap_paket_saya'::regproc);
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'baca_tahap_paket_saya: baris koreksi_terbuka tidak ditemukan tepat satu kali'; end if;
  execute replace(v_def, v_old, v_new);
end $$;

-- History (tab Riwayat): each save is already in audit_trail with the case before and after. Return the saves that changed
-- the status, decision, retest or verification evidence (not every draft save), oldest first; peran = role that saved
-- (recorded from 20261205210000; null on older rows).
create index if not exists audit_trail_koreksi_r28_idx on public.audit_trail (record_id text_pattern_ops, trail_id)
  where tabel = 'koreksi_r28';
create or replace function app_private.baca_riwayat_koreksi_r28(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return coalesce((select jsonb_agg(jsonb_build_object('kasus_id', a.nilai_baru->>'kasus_id', 'waktu', a.waktu,
        'peran', a.nilai_baru->>'peran', 'ajuan', (a.nilai_baru->>'ajuan')::integer,
        'sebelum', a.nilai_lama->'data', 'sesudah', a.nilai_baru->'data') order by a.trail_id)
    from public.audit_trail a
    where a.tabel = 'koreksi_r28' and a.aksi = 'KOREKSI_R28' and a.record_id like p_paket_id || ':%'
      and (a.nilai_lama is null or exists (select 1 from unnest(array['status', 'approval', 'retest', 'verificationEvidence']) k
        where (a.nilai_lama->'data'->k) is distinct from (a.nilai_baru->'data'->k)))), '[]'::jsonb);
end $$;
create or replace function public.baca_riwayat_koreksi_r28(p_paket_id integer)
returns jsonb language sql set search_path = '' as $$ select app_private.baca_riwayat_koreksi_r28(p_paket_id); $$;
revoke all on function app_private.baca_riwayat_koreksi_r28(integer), public.baca_riwayat_koreksi_r28(integer) from public, anon;
grant execute on function app_private.baca_riwayat_koreksi_r28(integer), public.baca_riwayat_koreksi_r28(integer) to authenticated;
