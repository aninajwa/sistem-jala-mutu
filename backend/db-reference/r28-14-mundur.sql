-- Mundur dari r28-14: mengembalikan r28_kurang_penerimaan ke definisi r28-13. Belum pernah dijalankan di Supabase.
-- Hanya dipakai bila r28-14 sudah dipasang dan perlu dicabut. Diuji di Postgres terpisah (PGlite) 2026-12-22.
create or replace function app_private.r28_kurang_penerimaan(p_paket_id integer, p_data jsonb)
returns text[] language sql stable set search_path to '' as $$
  select array_remove(array[
    case when coalesce(p_data->>'acceptanceDecision', '') not in ('Diterima', 'Diterima dengan Catatan') then 'keputusan penerimaan' end,
    case when btrim(coalesce(p_data->>'finalAcceptanceBa', '')) = '' then 'nomor BA penerimaan akhir' end,
    case when exists (select 1 from unnest(array['T1', 'T2', 'T3', 'T4']) w(id)
      where not coalesce(p_data->'partialReceipts', '[]'::jsonb) ? ('BA penerimaan ' || w.id)
        or not exists (select 1 from jsonb_array_elements(coalesce(p_data->'terms', '[]'::jsonb)) t
          where t->>'id' = w.id and t->>'complete' = 'true')) then 'termin T1 sampai T4 beserta BA-nya' end,
    case when p_data->>'finalReport' is distinct from 'true'
      or btrim(coalesce(p_data->'semesterTwoEvidence'->>'finalReportReference', '')) = '' then 'laporan akhir dan referensinya' end,
    case when (select count(*) filter (where e.value = 'true'::jsonb) < 6 or count(*) filter (where e.value <> 'true'::jsonb) > 0
      from jsonb_each(coalesce(p_data->'acceptanceCriteria', '{}'::jsonb)) e) then 'enam kriteria penerimaan' end,
    case when p_data->>'semesterTwoRevalidation' is distinct from 'true' and exists (
      select 1 from public.paket_survei_kontrak k join public.jenis_survei j using (jenis_survei_id)
      where k.paket_id = p_paket_id and j.kode = 'IRI') then 'revalidasi IRI Semester II' end,
    case when not exists (select 1 from public.stage3b_r28_periode v where v.paket_id = p_paket_id)
      or exists (select 1 from public.stage3b_r28_periode v where v.paket_id = p_paket_id and v.status <> 'DITERIMA')
      then 'periode Tahap 3B yang diterima Balai' end,
    -- Pengingat jadwal bukan temuan mutu (aturan yang sama dengan reset_tahap_setelah_koreksi_r28).
    case when exists (select 1 from public.koreksi_r28 c where c.paket_id = p_paket_id and c.data->>'status' is distinct from 'Ditutup'
      and coalesce(c.data->>'source', '') not like 'Notifikasi H+0%' and coalesce(c.data->>'source', '') <> 'Pengingat H+0 terlewat')
      then 'penutupan tindakan perbaikan yang masih terbuka' end
  ], null) $$;
