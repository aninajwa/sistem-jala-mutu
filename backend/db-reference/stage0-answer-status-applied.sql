-- APPLIED to Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-15, migration 20261215150823 stage0_answer_status,
-- approved by Afeeq.
-- Requires 20261215133618 stage0_checklist_rules.
-- Basis and item list: docs/MATRIKS-REVISI-PESERTA-B.md, sections 1, 2 and 6 (K1).
--
-- Tahap 0 answers become: null (not filled), Ya, Tidak (requirement not met), Tidak Ada (the data does not
-- exist), Tidak Berlaku (outside the package scope).
--   1. "Tidak", "Tidak Ada" and "Tidak Berlaku" all need a note with the reason.
--   2. "Tidak Ada" is accepted on AWAL-01..04 only. "Tidak Berlaku" is accepted on AWAL-02, AWAL-04, KOOR-04,
--      DOK-04 and DOK-11 only.
--   3. "Tidak Berlaku" is refused when the contract scope says the item applies: AWAL-02 and DOK-04 with a
--      Jembatan survey, AWAL-04 with a Lereng survey. KOOR-04 cannot be checked, because special bridges are
--      not recorded yet.
--   4. K1: submitting is refused while any item is "Tidak". "Tidak Ada" and "Tidak Berlaku" may be submitted;
--      the Balai decides.
-- The 25 items, existing rows, RLS policies and grants on the tables do not change. Packages that were already
-- submitted or approved are not re-checked. The API schema (backend/src/schemas/checklist.ts) accepts the
-- two new values since the same day.
--
-- Rollback: first make sure no row uses the two new values. Then restore both function bodies from
-- backend/db-reference/stage0-checklist-rules-applied.sql, drop the helper and restore the old constraint:
--   drop function app_private.periksa_jawaban_persiapan(integer,integer[]);
--   alter table public.checklist_jawaban drop constraint checklist_jawaban_nilai_check;
--   alter table public.checklist_jawaban add constraint checklist_jawaban_nilai_check
--     check (jawaban is null or jawaban in ('Ya','Tidak'));

-- 1. Allow the two new values. The IRI calibration checklist shares this table; its own function still
--    accepts only Ya and Tidak.
alter table public.checklist_jawaban drop constraint checklist_jawaban_nilai_check;
alter table public.checklist_jawaban add constraint checklist_jawaban_nilai_check
  check (jawaban is null or jawaban in ('Ya','Tidak','Tidak Ada','Tidak Berlaku'));

-- 2. One shared check for saving (only the items in the request) and submitting (every item).
create function app_private.periksa_jawaban_persiapan(p_pengisian_id integer, p_item_ids integer[] default null)
returns void language plpgsql stable set search_path = '' as $fn$
declare v_tanpa_alasan text; v_tidak_boleh text; v_masih_berlaku text;
begin
  select string_agg(i.kode, ', ' order by i.item_id)
           filter (where a.jawaban <> 'Ya' and coalesce(a.keterangan,'') !~ '\S'),
         string_agg(i.kode || ' (' || a.jawaban || ')', ', ' order by i.item_id)
           filter (where (a.jawaban = 'Tidak Ada' and i.kode not in ('AWAL-01','AWAL-02','AWAL-03','AWAL-04'))
                      or (a.jawaban = 'Tidak Berlaku' and i.kode not in ('AWAL-02','AWAL-04','KOOR-04','DOK-04','DOK-11'))),
         string_agg(i.kode, ', ' order by i.item_id)
           filter (where a.jawaban = 'Tidak Berlaku' and exists (
             select 1 from public.paket_survei_kontrak s join public.jenis_survei j using (jenis_survei_id)
             where s.paket_id = q.paket_id
               and ((j.kode = 'JEMBATAN' and i.kode in ('AWAL-02','DOK-04')) or (j.kode = 'LERENG' and i.kode = 'AWAL-04'))))
  into v_tanpa_alasan, v_tidak_boleh, v_masih_berlaku
  from public.checklist_pengisian q
  join public.checklist_jawaban a using (pengisian_id)
  join public.checklist_item i on i.item_id = a.item_id and i.template_id = q.template_id
  where q.pengisian_id = p_pengisian_id and (p_item_ids is null or a.item_id = any(p_item_ids));

  if v_tidak_boleh is not null then
    raise exception 'Pilihan jawaban tidak tersedia untuk butir: %', v_tidak_boleh using errcode = '22023'; end if;
  if v_masih_berlaku is not null then
    raise exception 'Butir ini berlaku untuk lingkup survei paket: %', v_masih_berlaku using errcode = '22023'; end if;
  if v_tanpa_alasan is not null then
    raise exception 'Jawaban selain Ya wajib disertai catatan alasan: %', v_tanpa_alasan using errcode = '22023'; end if;
end
$fn$;
revoke all on function app_private.periksa_jawaban_persiapan(integer,integer[]) from public, anon, authenticated;

-- 3. Saving: accept the new values and use the shared check.
do $patch$
declare
  v_oid regprocedure := 'app_private.simpan_checklist_persiapan(integer,integer,jsonb)'::regprocedure;
  v_nilai_lama text := $t$not in ('Ya','Tidak')) then raise exception 'Jawapan mesti Ya, Tidak atau null'$t$;
  v_nilai_baru text := $t$not in ('Ya','Tidak','Tidak Ada','Tidak Berlaku')) then raise exception 'Jawaban harus Ya, Tidak, Tidak Ada, Tidak Berlaku, atau kosong'$t$;
  v_awal text := $t$ -- "Tidak" needs a reason.$t$;
  v_akhir text := ' select count(*),count(j.jawaban) into total,answered';
  v_rule text := $rule$ perform app_private.periksa_jawaban_persiapan(filled.pengisian_id,
  array(select (e->>'item_id')::numeric::integer from jsonb_array_elements(p_jawaban) e));
$rule$;
  v_def text;
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid = v_oid) <> 'e33615d46c3c337ce822dad11a8040c6' then
    raise exception 'simpan_checklist_persiapan berbeda dari versi yang ditinjau; bandingkan dulu';
  end if;
  v_def := pg_catalog.pg_get_functiondef(v_oid);
  if strpos(v_def, v_nilai_lama) = 0 or strpos(v_def, v_awal) = 0 or strpos(v_def, v_akhir) <= strpos(v_def, v_awal) then
    raise exception 'Titik ubah simpan_checklist_persiapan tidak ditemukan';
  end if;
  v_def := left(v_def, strpos(v_def, v_awal) - 1) || v_rule || substr(v_def, strpos(v_def, v_akhir));
  execute replace(v_def, v_nilai_lama, v_nilai_baru);
end
$patch$;

-- 4. Submitting: every item answered, every answer valid, and no requirement left unmet.
do $patch$
declare
  v_oid regprocedure := 'app_private.ajukan_persiapan(integer,integer)'::regprocedure;
  v_awal text := $t$ -- Every item answered, and every "Tidak" explained.$t$;
  v_akhir text := ' -- Validate every selected attachment, including the report';
  v_rule text := $rule$ -- Every item answered with a valid status, and no requirement left unmet.
 declare v_kosong text; v_belum_terpenuhi text;
 begin
  select string_agg(i.kode, ', ' order by i.item_id) filter (where a.jawaban is null),
         string_agg(i.kode, ', ' order by i.item_id) filter (where a.jawaban='Tidak')
  into v_kosong, v_belum_terpenuhi
  from public.checklist_item i
  left join public.checklist_jawaban a on a.item_id=i.item_id and a.pengisian_id=q.pengisian_id
  where i.template_id=q.template_id;
  if v_kosong is not null then raise exception 'Checklist persiapan belum lengkap: %',v_kosong using errcode='22023';end if;
  perform app_private.periksa_jawaban_persiapan(q.pengisian_id);
  if v_belum_terpenuhi is not null then raise exception 'Persyaratan persiapan belum terpenuhi: %',v_belum_terpenuhi using errcode='22023';end if;
 end;
$rule$;
  v_def text;
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid = v_oid) <> 'a0d87ed51cb5e18dc1aaa3aaf3031d53' then
    raise exception 'ajukan_persiapan berbeda dari versi yang ditinjau; bandingkan dulu';
  end if;
  v_def := pg_catalog.pg_get_functiondef(v_oid);
  if strpos(v_def, v_awal) = 0 or strpos(v_def, v_akhir) <= strpos(v_def, v_awal) then
    raise exception 'Titik ubah ajukan_persiapan tidak ditemukan';
  end if;
  execute left(v_def, strpos(v_def, v_awal) - 1) || v_rule || substr(v_def, strpos(v_def, v_akhir));
end
$patch$;
