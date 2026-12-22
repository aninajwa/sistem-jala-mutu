-- STATUS: USULAN. Belum diterapkan di Supabase Jala-Mutu. Pasang hanya setelah persetujuan Anin.
-- r28-14: penerimaan akhir juga mensyaratkan pemeriksaan bertahap Balai (Tahap 4) "Sesuai" untuk setiap survei kontrak.
-- Dasar: formulir "Verifikasi dan Validasi Bertahap" per jenis survei dan docs/alur-qaqc/02. Diagram 03 hanya memuat
-- pemeriksaan Pengguna Jasa dan BA Verval sebelum BA Penerimaan, tanpa menyebut syarat per survei.
-- Ini penjaga konsistensi: simpan_penyerahan_r28 sudah mewajibkan semua survei "Sesuai" sebelum VALID, tetapi PIC masih
-- dapat mengubah keputusan setelah VALID lewat API tanpa menarik VALID. Layar R28 sudah menahan ini.
-- Paket yang sudah diterima tidak berubah: trigger hanya menilai perubahan penerimaan berikutnya.
-- Penyerahan per survei Tahap 6 (lampiran-tautan "<paket>:stage6-handover") TIDAK ikut: kode R28 menyebutnya
-- prototipe di luar BA resmi, dan sumber resmi tidak memuatnya. Itu pertanyaan mentor, bukan aturan server.
--
-- Identitas survei: kunci stagedReviews dicocokkan dengan aturan yang sama dengan simpan_penyerahan_r28
-- (upper(replace(kunci, ' ', '_')) = jenis_survei.kode), jadi "Lalu Lintas" = LALU_LINTAS.
-- Batas yang sama dengan layar: setelah Tindakan Perbaikan, keputusan Sesuai lama tetap ada; yang diulang adalah
-- validasi VALID dan audit (sudah dijaga r28-13).
-- Cadangan: definisi lama ada utuh di r28-13-penerimaan-lengkap-applied.sql.
-- Mundur: jalankan r28-14-mundur.sql.
-- Diuji di Postgres terpisah (PGlite) 2026-12-22: 3 kasus diterima, 5 kasus ditolak, mundur, dan pasang ulang lulus.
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
    case when exists (select 1 from public.paket_survei_kontrak k join public.jenis_survei j using (jenis_survei_id)
      where k.paket_id = p_paket_id and not exists (select 1 from public.stage4_r28_penyerahan s where s.paket_id = p_paket_id
        and exists (select 1 from jsonb_each(coalesce(s.data->'stagedReviews', '{}'::jsonb)) r
          where upper(replace(r.key, ' ', '_')) = j.kode and r.value->>'decision' = 'Sesuai')))
      then 'pemeriksaan bertahap Balai Tahap 4 "Sesuai" untuk setiap survei' end,
    -- Pengingat jadwal bukan temuan mutu (aturan yang sama dengan reset_tahap_setelah_koreksi_r28).
    case when exists (select 1 from public.koreksi_r28 c where c.paket_id = p_paket_id and c.data->>'status' is distinct from 'Ditutup'
      and coalesce(c.data->>'source', '') not like 'Notifikasi H+0%' and coalesce(c.data->>'source', '') <> 'Pengingat H+0 terlewat')
      then 'penutupan tindakan perbaikan yang masih terbuka' end
  ], null) $$;
