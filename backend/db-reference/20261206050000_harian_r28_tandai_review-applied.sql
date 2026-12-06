-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx as migration harian_r28_tandai_review.
-- 1) R28 "Tahan data periode" is the provider's action (Stage3PeriodicWorkspace holdLast14Days, canPrepareCycle), but
--    simpan_verval_r28 let only PIC change heldRecordIds. Add heldRecordIds to the provider keys.
-- 2) R28 recordDailyChange: a changed daily record marks its 3B period(s) for re-review, sends Tahap 4 back to Draft,
--    marks started audits for re-review and clears final acceptance. These marks were kept only in the browser; this
--    trigger keeps them on the server. A period is marked only once it has a BA or was handed over (periodCompleted),
--    as R28 does for the active period. Every changed row gets versi + 1 (open screens reload on PT409).

do $m$
declare d text; n text;
begin
  d := pg_get_functiondef('app_private.simpan_verval_r28(integer,integer,integer,jsonb,jsonb)'::regprocedure);
  n := replace(d, $q$'consistency','affectedTool','requiresReview','reviewReason'];$q$,
                  $q$'consistency','affectedTool','requiresReview','reviewReason','heldRecordIds'];$q$);
  if n = d then raise exception 'simpan_verval_r28: provider key list not found'; end if;
  execute n;
end $m$;

create or replace function app_private.tandai_review_setelah_harian_r28()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_mulai date; v_alasan text; v_periode int; v_periode_lama int;
begin
  if tg_op = 'UPDATE' and old.data is not distinct from new.data and old.status is not distinct from new.status then return new; end if;
  v_alasan := 'Rekaman SESI-' || new.sesi_id || ' pada ' || coalesce(new.data->>'date', '-') || ' berubah; periksa ulang periode terkait.';
  select j.mulai into v_mulai from public.stage3b_r28_jadwal j where j.paket_id = new.paket_id;
  if v_mulai is not null then
    if coalesce(new.data->>'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (new.data->>'date')::date >= v_mulai then
      v_periode := ((new.data->>'date')::date - v_mulai) / 14 + 1; end if;
    if tg_op = 'UPDATE' and coalesce(old.data->>'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (old.data->>'date')::date >= v_mulai then
      v_periode_lama := ((old.data->>'date')::date - v_mulai) / 14 + 1; end if;
    update public.stage3b_r28_periode p set
      siklus = p.siklus || jsonb_build_object(
        'requiresReview', true, 'reviewReason', v_alasan,
        'providerResubmissionRequired', coalesce((p.siklus->>'periodCompleted')::boolean, false) or coalesce((p.siklus->>'providerResubmissionRequired')::boolean, false),
        'reviewPendingTypes', (select coalesce(jsonb_agg(distinct t), '[]'::jsonb) from (
            select jsonb_array_elements_text(coalesce(p.siklus->'reviewPendingTypes', '[]'::jsonb)) t
            union select new.data->>'surveyType' where p.periode = v_periode and new.data->>'surveyType' is not null
            union select old.data->>'surveyType' where tg_op = 'UPDATE' and p.periode = v_periode_lama and old.data->>'surveyType' is not null) x)),
      versi = p.versi + 1, updated_at = clock_timestamp()
    where p.paket_id = new.paket_id and p.periode in (v_periode, v_periode_lama)
      and (btrim(coalesce(p.siklus->>'certificateId', '')) <> '' or coalesce((p.siklus->>'periodCompleted')::boolean, false));
  end if;

  update public.stage4_r28_penyerahan s set
    data = s.data || jsonb_build_object('validationStatus', 'Draft', 'validationMessage', v_alasan),
    versi = s.versi + 1, updated_at = clock_timestamp()
  where s.paket_id = new.paket_id and coalesce(s.data->>'validationStatus', 'Draft') <> 'Draft';

  update public.stage5_r28_audit a set
    data = a.data || jsonb_build_object('requiresReview', true, 'reviewReason', v_alasan),
    versi = a.versi + 1, updated_at = clock_timestamp()
  where a.paket_id = new.paket_id and coalesce(a.data->>'status', 'Belum Dimulai') <> 'Belum Dimulai'
    and coalesce((a.data->>'requiresReview')::boolean, false) is not true;

  update public.stage6_r28_penerimaan s set
    data = s.data || '{"finalAcceptance": false}'::jsonb, versi = s.versi + 1, updated_at = clock_timestamp()
  where s.paket_id = new.paket_id and coalesce((s.data->>'finalAcceptance')::boolean, false);
  return new;
end $$;

revoke all on function app_private.tandai_review_setelah_harian_r28() from public, anon, authenticated;

create trigger harian_r28_tandai_review
  after insert or update of data, status on public.stage3_r28_harian
  for each row execute function app_private.tandai_review_setelah_harian_r28();
