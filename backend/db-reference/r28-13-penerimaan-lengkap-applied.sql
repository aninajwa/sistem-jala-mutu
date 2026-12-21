-- r28-13: "Diterima" di Tahap 6 hanya sah bila seluruh syaratnya sudah ada di server.
-- STATUS: TERPASANG di Jala-Mutu 2026-12-22, migrasi 20261221170517.
-- Sebelumnya server hanya memeriksa status VALID dan Audit Tingkat 3. Lewat API, PIC Balai dapat menerima paket tanpa
-- termin, laporan akhir, nomor BA, atau periode 3B yang diterima (terbukti pada paket uji 49, 22 Desember 2026).
-- Layar sudah meminta semua syarat ini, jadi penerimaan sah lewat layar tidak berubah. Paket yang sudah diterima tidak diubah.
-- Bagian 2: setelah paket diterima, isian audit (tiga peran) serta keputusan PIC Balai di Tahap 3B dan Tahap 4 terkunci.
-- Sebelumnya hanya isian Penyedia di Tahap 1, 3 dan 4 yang terkunci; isian audit paket uji 46 masih dapat diubah setelah "Diterima".
-- Pembukaan tetap lewat tindakan perbaikan yang disetujui, dan penolakan audit (wajib punya kasus terbuka) tetap dapat dicatat.
-- Mundur: drop function app_private.r28_jaga_isian_diterima() cascade; drop function app_private.r28_jaga_penerimaan() cascade; drop function app_private.r28_kurang_penerimaan(integer, jsonb);
begin;

create function app_private.r28_kurang_penerimaan(p_paket_id integer, p_data jsonb)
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

create function app_private.r28_jaga_penerimaan()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_kurang text[];
begin
  if new.data->>'finalAcceptance' is distinct from 'true' then return new; end if;
  -- Dibaca dari tabel, bukan OLD: "insert ... on conflict do update" melewati trigger INSERT lebih dulu.
  if exists (select 1 from public.stage6_r28_penerimaan t where t.paket_id = new.paket_id
    and t.data->>'finalAcceptance' = 'true' and t.data is not distinct from new.data) then return new; end if;
  v_kurang := app_private.r28_kurang_penerimaan(new.paket_id, new.data);
  if cardinality(v_kurang) > 0 then
    raise exception 'Penerimaan akhir belum dapat dicatat. Lengkapi: %', array_to_string(v_kurang, '; ') using errcode = '55000'; end if;
  return new;
end $$;
create trigger r28_jaga_penerimaan before insert or update of data on public.stage6_r28_penerimaan
  for each row execute function app_private.r28_jaga_penerimaan();

create function app_private.r28_jaga_isian_diterima()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  -- Kedalaman > 1: penandaan otomatis (kasus ditutup, rekaman berubah), bukan isian pengguna.
  if pg_trigger_depth() > 1 then return new; end if;
  if tg_table_name = 'stage5_r28_audit' and to_jsonb(new)->'data'->>'status' = 'Ditolak' then return new; end if;
  perform app_private.assert_isian_penyedia_terbuka(new.paket_id);
  return new;
end $$;
create trigger r28_jaga_isian_diterima before insert or update on public.stage3b_r28_periode
  for each row execute function app_private.r28_jaga_isian_diterima();
create trigger r28_jaga_isian_diterima before insert or update on public.stage4_r28_penyerahan
  for each row execute function app_private.r28_jaga_isian_diterima();
create trigger r28_jaga_isian_diterima before insert or update on public.stage5_r28_audit
  for each row execute function app_private.r28_jaga_isian_diterima();

revoke all on function app_private.r28_kurang_penerimaan(integer, jsonb), app_private.r28_jaga_penerimaan(),
  app_private.r28_jaga_isian_diterima()
  from public, anon, authenticated;

commit;
