-- TERPASANG di Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migrasi 20261216132547. Jangan dipasang lagi.
-- Masalah: setelah audit Lulus atau V&V bertahap Sesuai, checklist-nya masih dapat dikosongkan lewat API.
-- Aturan: isi checklist yang berubah diperiksa lagi. Keputusan lama yang checklist-nya tidak berubah tetap sah.
-- Mundur: pasang kembali r28_jaga_checklist dari r28-4-checklist-terisi-applied.sql.
begin;

create or replace function app_private.r28_jaga_checklist() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_lama jsonb; v_isi jsonb; v_kurang text;
begin
  -- Dibaca dari tabel, bukan OLD: "insert ... on conflict do update" melewati trigger INSERT lebih dulu.
  if tg_table_name = 'stage5_r28_audit' then
    if new.data->>'status' is distinct from 'Lulus' or coalesce((new.data->>'requiresReview')::boolean, false) then return new; end if;
    select a.data, a.jawaban into v_lama, v_isi from public.stage5_r28_audit a where a.paket_id = new.paket_id and a.tingkat = new.tingkat;
    if v_lama->>'status' = 'Lulus' and not coalesce((v_lama->>'requiresReview')::boolean, false)
       and v_isi is not distinct from new.jawaban then return new; end if;
    select string_agg(j.nama, ', ' order by j.jenis_survei_id) into v_kurang
      from public.paket_survei_kontrak ps join public.jenis_survei j on j.jenis_survei_id = ps.jenis_survei_id
      where ps.paket_id = new.paket_id and not app_private.r28_checklist_terisi(new.jawaban, j.kode, 'audit');
    if v_kurang is not null then
      raise exception 'Checklist audit belum diisi: %', v_kurang using errcode = '22023'; end if;
  else
    select s.data->'stagedReviews', s.jawaban into v_lama, v_isi from public.stage4_r28_penyerahan s where s.paket_id = new.paket_id;
    select string_agg(r.key, ', ' order by r.key) into v_kurang from jsonb_each(coalesce(new.data->'stagedReviews', '{}')) r
      where r.value->>'decision' = 'Sesuai' and (v_lama->r.key->>'decision' is distinct from 'Sesuai' or v_isi is distinct from new.jawaban)
        and not app_private.r28_checklist_terisi(new.jawaban, upper(replace(r.key, ' ', '_')), 'staged');
    if v_kurang is not null then
      raise exception 'Checklist verifikasi bertahap belum diisi: %', v_kurang using errcode = '22023'; end if;
  end if;
  return new;
end $$;


commit;
