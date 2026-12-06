-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx as migration koreksi_r28_tutup_reset_tahap.
-- Option B (closure cascade on the server): when an R28 case becomes Ditutup, reopen the stages R28 reopens
-- (frontend flowRules.applyClosedCorrection): the 3B period for review, Tahap 4 back to Draft, audits marked for
-- re-review, Tahap 6 terms/final acceptance cleared. Every changed row gets versi + 1 so open screens reload (PT409).
-- shortcut: R28's Tahap 0 (Persiapan) and Tahap 2 (Kalibrasi/Validasi produksi) resets are not done here.

create or replace function app_private.reset_tahap_setelah_koreksi_r28()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c jsonb := new.data; v_alasan text; v_level int; v_audit_only boolean; v_periode int; v_tanggal date; v_mulai date;
  v_terms text[];
begin
  if c->>'status' <> 'Ditutup' or coalesce(old.data->>'status', '') = 'Ditutup' then return new; end if;
  if c->>'source' like 'Notifikasi H+0%' or c->>'source' = 'Pengingat H+0 terlewat' then return new; end if;
  v_alasan := 'Tindak lanjut ' || new.kasus_id || ' selesai; tinjau ulang data terkait.';
  v_level := (regexp_match(c->>'blockedStage', '^Audit tingkat ([123])$', 'i'))[1]::int;
  v_audit_only := v_level is not null and c->>'fieldDataValid' = 'Tidak Berlaku'
    and coalesce(c->>'linkedRecordId', '') = '' and coalesce(c->>'actionType', '') <> 'Koreksi pemrosesan dengan bukti';

  -- Tahap 3B: the case's period goes back to review (and to the provider when it was handed over).
  if c->>'blockedStage' = 'Verval 14 hari' then
    v_periode := nullif(c->>'cyclePeriod', '')::int;
    if v_periode is null and coalesce(c->>'linkedRecordId', '') ~ '^SESI-[0-9]+$' then
      select (h.data->>'date')::date into v_tanggal from public.stage3_r28_harian h
        where h.paket_id = new.paket_id and h.sesi_id = substr(c->>'linkedRecordId', 6)::int;
      select j.mulai into v_mulai from public.stage3b_r28_jadwal j where j.paket_id = new.paket_id;
      if v_tanggal is not null and v_mulai is not null and v_tanggal >= v_mulai then v_periode := (v_tanggal - v_mulai) / 14 + 1; end if;
    end if;
    if v_periode is not null then
      update public.stage3b_r28_periode p set
        siklus = p.siklus || jsonb_build_object(
          'requiresReview', true,
          'providerResubmissionRequired', coalesce((p.siklus->>'periodCompleted')::boolean, false) or coalesce((p.siklus->>'providerResubmissionRequired')::boolean, false),
          'reviewReason', 'Tindak lanjut ' || new.kasus_id || ' selesai; periksa ulang periode ' || v_periode || '.',
          'reviewPendingTypes', (select coalesce(jsonb_agg(distinct t), '[]'::jsonb) from (
              select jsonb_array_elements_text(coalesce(p.siklus->'reviewPendingTypes', '[]'::jsonb)) t union select c->>'surveyType') x)),
        versi = p.versi + 1, updated_at = clock_timestamp()
      where p.paket_id = new.paket_id and p.periode = v_periode;
    end if;
  end if;

  -- Tahap 4: data changed, so the source upload must be validated again.
  if not v_audit_only then
    update public.stage4_r28_penyerahan s set
      data = s.data || jsonb_build_object('validationStatus', 'Draft', 'validationMessage', 'Koreksi selesai; penyerahan dan audit wajib diulang.'),
      versi = s.versi + 1, updated_at = clock_timestamp()
    where s.paket_id = new.paket_id;
  end if;

  -- Tahap 5: every started audit is re-reviewed (an audit-only finding keeps the levels below it).
  update public.stage5_r28_audit a set
    data = a.data || jsonb_build_object('requiresReview', true, 'reviewReason', v_alasan),
    versi = a.versi + 1, updated_at = clock_timestamp()
  where a.paket_id = new.paket_id and coalesce(a.data->>'status', 'Belum Dimulai') <> 'Belum Dimulai'
    and not (v_audit_only and a.tingkat < v_level);

  -- Tahap 6: affected terms, final report and final acceptance are cleared.
  v_terms := case when v_audit_only then array['T3', 'T4'] else array['T2', 'T3', 'T4'] end;
  update public.stage6_r28_penerimaan s set
    data = s.data || jsonb_build_object('finalReport', false, 'finalAcceptance', false,
      'terms', coalesce((select jsonb_agg(case when t->>'id' = any(v_terms) then t || '{"complete": false}'::jsonb else t end)
        from jsonb_array_elements(coalesce(s.data->'terms', '[]'::jsonb)) t), '[]'::jsonb)),
    versi = s.versi + 1, updated_at = clock_timestamp()
  where s.paket_id = new.paket_id;

  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (new.diubah_oleh, 'koreksi_r28', new.paket_id || ':' || new.kasus_id, 'KOREKSI_R28_RESET_TAHAP', null,
    jsonb_build_object('periode', v_periode, 'audit_saja', v_audit_only), localtimestamp);
  return new;
end $$;

revoke all on function app_private.reset_tahap_setelah_koreksi_r28() from public, anon, authenticated;

create trigger koreksi_r28_tutup_reset_tahap
  after update of data on public.koreksi_r28
  for each row execute function app_private.reset_tahap_setelah_koreksi_r28();
