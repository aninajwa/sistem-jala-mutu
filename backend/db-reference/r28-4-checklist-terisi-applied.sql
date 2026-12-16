-- TERPASANG di Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migrasi 20261216130508. Jangan dipasang lagi.
-- Masalah: audit dapat "Lulus" dan V&V bertahap dapat "Sesuai" lewat API walau formulir checklist-nya kosong. Hanya layar yang memeriksa.
-- Aturan: saat keputusan itu dicatat, formulir jenis survei terkait harus berisi jawaban. Tahap 3B sudah memeriksa hal yang sama.
-- Batas: server memeriksa ada tidaknya jawaban, bukan kelengkapan tiap butir. Daftar butir wajib hanya ada di layar (sourceFormSemantics.json).
-- Keputusan yang sudah tersimpan tidak diperiksa ulang. Tidak mengubah tabel, izin, atau frontend.
-- Mundur: drop trigger r28_jaga_checklist_audit dan r28_jaga_checklist_bertahap, lalu kedua fungsinya.
begin;

create function app_private.r28_checklist_terisi(p_jawaban jsonb, p_kode text, p_fase text) returns boolean
language sql immutable set search_path to '' as $$
  select exists (select 1 from jsonb_each(coalesce(p_jawaban, '{}')) f
    where split_part(f.key, ':', 2) = p_fase and upper(replace(split_part(f.key, ':', 1), ' ', '_')) = p_kode
      and jsonb_typeof(f.value) = 'object'
      and exists (select 1 from jsonb_each_text(f.value) j where btrim(coalesce(j.value, '')) <> ''));
$$;

create function app_private.r28_jaga_checklist() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_lama jsonb; v_kurang text;
begin
  -- Dibaca dari tabel, bukan OLD: "insert ... on conflict do update" melewati trigger INSERT lebih dulu.
  if tg_table_name = 'stage5_r28_audit' then
    if new.data->>'status' is distinct from 'Lulus' or coalesce((new.data->>'requiresReview')::boolean, false) then return new; end if;
    select a.data into v_lama from public.stage5_r28_audit a where a.paket_id = new.paket_id and a.tingkat = new.tingkat;
    if v_lama->>'status' = 'Lulus' and not coalesce((v_lama->>'requiresReview')::boolean, false) then return new; end if;
    select string_agg(j.nama, ', ' order by j.jenis_survei_id) into v_kurang
      from public.paket_survei_kontrak ps join public.jenis_survei j on j.jenis_survei_id = ps.jenis_survei_id
      where ps.paket_id = new.paket_id and not app_private.r28_checklist_terisi(new.jawaban, j.kode, 'audit');
    if v_kurang is not null then
      raise exception 'Checklist audit belum diisi: %', v_kurang using errcode = '22023'; end if;
  else
    select s.data->'stagedReviews' into v_lama from public.stage4_r28_penyerahan s where s.paket_id = new.paket_id;
    select string_agg(r.key, ', ' order by r.key) into v_kurang from jsonb_each(coalesce(new.data->'stagedReviews', '{}')) r
      where r.value->>'decision' = 'Sesuai' and v_lama->r.key->>'decision' is distinct from 'Sesuai'
        and not app_private.r28_checklist_terisi(new.jawaban, upper(replace(r.key, ' ', '_')), 'staged');
    if v_kurang is not null then
      raise exception 'Checklist verifikasi bertahap belum diisi: %', v_kurang using errcode = '22023'; end if;
  end if;
  return new;
end $$;

revoke all on function app_private.r28_checklist_terisi(jsonb, text, text), app_private.r28_jaga_checklist() from public, anon, authenticated;

create trigger r28_jaga_checklist_audit before insert or update of data on public.stage5_r28_audit
  for each row execute function app_private.r28_jaga_checklist();
create trigger r28_jaga_checklist_bertahap before insert or update of data on public.stage4_r28_penyerahan
  for each row execute function app_private.r28_jaga_checklist();

commit;
