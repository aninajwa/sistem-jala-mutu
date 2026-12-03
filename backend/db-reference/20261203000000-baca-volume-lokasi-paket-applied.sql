-- DIPASANG di Jala-Mutu 2026-12-03 (migrasi baca_volume_lokasi_paket). Baca saja.
-- Target volume per lokasi pekerjaan untuk panel "Progres volume". Realisasi terverifikasi belum ada di DB.
create or replace function public.baca_volume_lokasi_paket(p_paket_id integer)
returns table (lokasi_id integer, jenis_kode text, semester integer,
               satuan text, target_volume numeric, lampiran text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return query
    select l.lokasi_id, js.kode::text, l.semester, js.satuan_volume::text,
           l.target_volume, l.lampiran::text
    from public.lokasi_pekerjaan l
    join public.jenis_survei js on js.jenis_survei_id = l.jenis_survei_id
    where l.paket_id = p_paket_id and l.target_volume > 0
    order by l.lokasi_id;
end $$;
revoke all on function public.baca_volume_lokasi_paket(integer) from public, anon;
grant execute on function public.baca_volume_lokasi_paket(integer) to authenticated;
