-- APPLIED to Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-15, migration 20261215133618 stage0_checklist_rules,
-- approved by Afeeq.
-- Server rules for the Tahap 0 checklist (mentor review 7 December 2026, point 2):
--   1. Saving: an answer "Tidak" needs a note with the reason.
--   2. Submitting to the Balai: every item must have an answer, and every "Tidak" must have a note.
--      "Tidak" with a reason may be submitted; the PIC Balai decides.
-- Unticking an item sends null (not answered), so the current screen keeps working.
-- Not included: attachments per item. The mentor has not confirmed which items need one; the existing
-- Laporan Pendahuluan requirement is unchanged.
--
-- Only these two function bodies change. No table, grant, RLS policy or row is touched, and packages that
-- were already submitted or approved are not re-checked.
-- Each block adds one check at a fixed place and stops if the installed body is not the reviewed one.
-- Errors use 22023, which the API already returns as HTTP 400 with the message.
--
-- Rollback: run the two blocks with the md5 removed and the arguments of replace() swapped
-- (replace(v_def, v_rule || v_anchor, v_anchor)).

-- 1. Saving answers
do $patch$
declare
  v_oid regprocedure := 'app_private.simpan_checklist_persiapan(integer,integer,jsonb)'::regprocedure;
  v_anchor text := ' select count(*),count(j.jawaban) into total,answered';
  v_rule text := $rule$ -- "Tidak" needs a reason. Checked after the upsert, so a note saved earlier still counts.
 select string_agg(i.kode, ', ' order by i.item_id) into item_key
 from public.checklist_jawaban a join public.checklist_item i using(item_id)
 where a.pengisian_id=filled.pengisian_id and a.jawaban='Tidak' and coalesce(a.keterangan,'') !~ '\S'
 and a.item_id in (select (e->>'item_id')::numeric::integer from jsonb_array_elements(p_jawaban) e);
 if item_key is not null then raise exception 'Jawaban Tidak wajib disertai catatan alasan: %',item_key using errcode='22023';end if;
$rule$;
  v_body text;
  v_def text;
begin
  select prosrc into v_body from pg_catalog.pg_proc where oid = v_oid;
  if md5(v_body) <> 'a5c1918c3ad26385629ff6879bd94a57' then
    raise exception 'simpan_checklist_persiapan berbeda dari versi yang ditinjau; bandingkan dulu';
  end if;
  v_def := pg_catalog.pg_get_functiondef(v_oid);
  if (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1 then
    raise exception 'Titik sisip simpan_checklist_persiapan tidak ditemukan tepat satu kali';
  end if;
  execute replace(v_def, v_anchor, v_rule || v_anchor);
end
$patch$;

-- 2. Submitting to the Balai
do $patch$
declare
  v_oid regprocedure := 'app_private.ajukan_persiapan(integer,integer)'::regprocedure;
  v_anchor text := ' -- Validate every selected attachment, including the report';
  v_rule text := $rule$ -- Every item answered, and every "Tidak" explained.
 declare v_kosong text; v_tanpa_alasan text;
 begin
  select string_agg(i.kode, ', ' order by i.item_id) filter (where a.jawaban is null),
         string_agg(i.kode, ', ' order by i.item_id) filter (where a.jawaban='Tidak' and coalesce(a.keterangan,'') !~ '\S')
  into v_kosong, v_tanpa_alasan
  from public.checklist_item i
  left join public.checklist_jawaban a on a.item_id=i.item_id and a.pengisian_id=q.pengisian_id
  where i.template_id=q.template_id;
  if v_kosong is not null then raise exception 'Checklist persiapan belum lengkap: %',v_kosong using errcode='22023';end if;
  if v_tanpa_alasan is not null then raise exception 'Jawaban Tidak wajib disertai catatan alasan: %',v_tanpa_alasan using errcode='22023';end if;
 end;
$rule$;
  v_body text;
  v_def text;
begin
  select prosrc into v_body from pg_catalog.pg_proc where oid = v_oid;
  if md5(v_body) <> '2744cb6f6ee6edac7ad4c0900fede34a' then
    raise exception 'ajukan_persiapan berbeda dari versi yang ditinjau; bandingkan dulu';
  end if;
  v_def := pg_catalog.pg_get_functiondef(v_oid);
  if (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1 then
    raise exception 'Titik sisip ajukan_persiapan tidak ditemukan tepat satu kali';
  end if;
  execute replace(v_def, v_anchor, v_rule || v_anchor);
end
$patch$;
