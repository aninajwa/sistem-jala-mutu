-- r28-12: catatan wajib untuk jawaban yang jelas bermasalah, diperiksa server.
-- STATUS: TERPASANG di Jala-Mutu 2026-12-17, migrasi 20261217142214.
-- 1. Audit "Lulus": setiap jawaban seperti Tidak, Tidak Sesuai, Ditolak, Perlu Perbaikan, Belum ... wajib punya catatan butir.
-- 2. Tahap 3B: keputusan "Temuan" Balai wajib punya uraian.  3. Tahap 6: "Diterima dengan Catatan" wajib punya catatan.
-- Layar sekarang sudah meminta ketiganya, jadi kiriman layar yang sah tidak berubah. Draf audit tetap boleh disimpan.
-- Jawaban "Sesuai/Ya" TIDAK diperiksa server: menunggu keputusan mentor. Data yang sudah tersimpan tidak diubah.
-- Mundur: drop function app_private.r28_jaga_catatan_audit(), app_private.r28_jaga_uraian_temuan(),
--   app_private.r28_jaga_catatan_terima() cascade; drop function app_private.r28_catatan_kurang(text,jsonb);
begin;

-- Butir bermasalah tanpa catatan. Catatan ada di "note:<butir>" atau kolom Catatan/Keterangan baris yang sama pada formulir asli.
create function app_private.r28_catatan_kurang(p_survei text, p_jawaban jsonb)
returns text[] language sql immutable set search_path to '' as $$
  with kolom as (select '{"Drainase":{"3":[6],"4":[6],"5":[6],"6":[6],"7":[6],"8":[6],"14":[3]},
    "IRI":{"3":[6],"4":[6],"5":[6],"6":[6],"7":[6],"8":[6],"14":[3]},
    "RNI":{"3":[6],"4":[6],"5":[6],"6":[6],"7":[6],"8":[6],"14":[3]},
    "Jembatan":{"2":[5],"3":[5],"4":[5],"5":[5],"6":[5],"7":[5]},
    "PCI":{"2":[4,5],"3":[4,5],"4":[7,5],"5":[4,5],"6":[5],"7":[4,5],"8":[5],"9":[4,5],"10":[4,5],"11":[5],"12":[3,5],"13":[5],"16":[2]},
    "Lendutan":{"13":[6],"14":[6],"15":[6],"22":[4],"23":[4],"24":[4],"25":[4],"30":[4],"31":[4],"32":[4],"33":[4],"34":[7],"36":[4],"40":[4],"41":[4],"42":[4],"44":[4]},
    "Lereng":{"16":[6],"17":[6],"18":[6]},
    "Lalu Lintas":{"22":[6],"23":[6],"24":[6]}}'::jsonb->p_survei peta)
  select coalesce(array_agg(j.key order by j.key), '{}') from jsonb_each_text(p_jawaban) j
  cross join lateral (select substring(j.key from '^t([0-9]+)') tabel, substring(j.key from '^(t[0-9]+:r[0-9]+)') baris) b
  where j.key ~ '^(t[0-9]+:(r[0-9]+(:c[0-9]+)?|selection)|paragraph:[a-z0-9]+)$'
    and btrim(j.value) ~* '^(tidak(?! ada data| relevan| diperlukan)|belum|rusak|terlambat|perlu perbaikan|ditolak|ada & tidak sesuai)\M'
    -- Pengecualian sumber: kolom "Status Tindakan Perbaikan" PCI (Perlu/Tidak) bukan jawaban bermasalah.
    and not (p_survei = 'PCI' and j.key ~ '^t11:r[2-7]:c4$')
    -- Butir atau tabel yang dinyatakan tidak berlaku.
    and coalesce(p_jawaban->>('applicable:t' || b.tabel), '') <> 'no' and coalesce(p_jawaban->>('applicable:' || b.baris), '') <> 'no'
    and btrim(coalesce(p_jawaban->>('note:' || j.key), '')) = ''
    and not exists (select 1 from kolom, jsonb_array_elements_text(coalesce(kolom.peta->b.tabel, '[]')) k
      where btrim(coalesce(p_jawaban->>('value:' || b.baris || ':c' || k), '')) <> '') $$;

create function app_private.r28_jaga_catatan_audit()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_lama public.stage5_r28_audit; v_survei text; v_kurang text[];
begin
  if new.data->>'status' is distinct from 'Lulus' or coalesce((new.data->>'requiresReview')::boolean, false) then return new; end if;
  -- Dibaca dari tabel, bukan OLD: "insert ... on conflict do update" melewati trigger INSERT lebih dulu.
  select * into v_lama from public.stage5_r28_audit a where a.paket_id = new.paket_id and a.tingkat = new.tingkat;
  if v_lama.data->>'status' = 'Lulus' and not coalesce((v_lama.data->>'requiresReview')::boolean, false)
     and v_lama.jawaban is not distinct from new.jawaban then return new; end if;
  for v_survei in select split_part(k, ':', 1) from jsonb_object_keys(new.jawaban) k where split_part(k, ':', 2) = 'audit' order by 1 loop
    v_kurang := app_private.r28_catatan_kurang(v_survei, new.jawaban->(v_survei || ':audit'));
    if cardinality(v_kurang) > 0 then
      raise exception 'Checklist audit %: % jawaban bermasalah belum punya catatan (%)', v_survei, cardinality(v_kurang),
        array_to_string(v_kurang[1:5], ', ') using errcode = '22023'; end if;
  end loop;
  return new;
end $$;
create trigger r28_jaga_catatan_audit before insert or update of data, jawaban on public.stage5_r28_audit
  for each row execute function app_private.r28_jaga_catatan_audit();

create function app_private.r28_jaga_uraian_temuan()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_lama jsonb; v_survei text;
begin
  if jsonb_typeof(new.siklus->'surveyReviews') is distinct from 'object' then return new; end if;
  select p.siklus->'surveyReviews' into v_lama from public.stage3b_r28_periode p where p.paket_id = new.paket_id and p.periode = new.periode;
  select e.key into v_survei from jsonb_each(new.siklus->'surveyReviews') e where e.value->>'decision' = 'Temuan'
    and btrim(coalesce(e.value->>'note', '')) = '' and e.value is distinct from v_lama->e.key order by e.key limit 1;
  if v_survei is not null then
    raise exception 'Uraian temuan % wajib diisi', v_survei using errcode = '22023'; end if;
  return new;
end $$;
create trigger r28_jaga_uraian_temuan before insert or update of siklus on public.stage3b_r28_periode
  for each row execute function app_private.r28_jaga_uraian_temuan();

create function app_private.r28_jaga_catatan_terima()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.data->>'acceptanceDecision' = 'Diterima dengan Catatan' and btrim(coalesce(new.data->>'acceptanceReviewNote', '')) = ''
     and not exists (select 1 from public.stage6_r28_penerimaan t where t.paket_id = new.paket_id
       and t.data->>'acceptanceDecision' = 'Diterima dengan Catatan' and btrim(coalesce(t.data->>'acceptanceReviewNote', '')) = '') then
    raise exception 'Catatan penerimaan wajib diisi untuk Diterima dengan Catatan' using errcode = '22023'; end if;
  return new;
end $$;
create trigger r28_jaga_catatan_terima before insert or update of data on public.stage6_r28_penerimaan
  for each row execute function app_private.r28_jaga_catatan_terima();

revoke all on function app_private.r28_catatan_kurang(text, jsonb), app_private.r28_jaga_catatan_audit(),
  app_private.r28_jaga_uraian_temuan(), app_private.r28_jaga_catatan_terima() from public, anon, authenticated;

commit;
