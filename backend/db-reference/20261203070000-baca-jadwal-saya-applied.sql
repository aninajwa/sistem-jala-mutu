-- DIPASANG di Jala-Mutu 2026-12-03. Jadwal & Pengingat: semua tanggal penting per paket, termasuk yang sudah selesai.
-- Baca saja; cakupan sama dengan baca_kepatuhan_dashboard (Penyedia pemilik, PIC sesuai Balai/paket, Direktorat & Admin semua).
create or replace function public.baca_jadwal_saya()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user integer;
begin
  if auth.uid() is null then raise exception 'Login diperlukan' using errcode = '42501'; end if;
  select pengguna_id into v_user from public.pengguna where auth_user_id = auth.uid() and not coalesce(terkunci, false);
  if v_user is null then raise exception 'Profil tidak berwenang' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(j) order by j.tanggal, j.paket_id) from (
    with pk as (
      select p.paket_id, p.nama_paket from public.paket_kontrak p
      where exists (select 1 from public.pengguna_peran pp join public.peran r on r.peran_id = pp.peran_id
        where pp.pengguna_id = v_user and (
          (r.nama = 'penyedia_jasa' and p.created_by = v_user) or r.nama in ('direktorat', 'admin')
          or (r.nama = 'pic_balai' and pp.scope_balai_id = p.balai_id and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))))
    )
    select pk.paket_id, pk.nama_paket, 'verval' jenis, 'Jatuh tempo Verval siklus ke-' || v.siklus_ke judul,
        v.jatuh_tempo tanggal, v.status = 'DITERIMA' selesai, '/verification:Verval 14 hari' tautan
      from pk join public.siklus_verval v using (paket_id)
    union all select pk.paket_id, pk.nama_paket, 'termin', 'Batas termin T' || t.nomor || ' (' || t.persen_bobot || '%)',
        t.batas_waktu, t.status = 'Selesai', '/reports:Penerimaan & termin'
      from pk join public.termin t using (paket_id) where t.batas_waktu is not null
    union all select pk.paket_id, pk.nama_paket, 'koreksi', 'Tenggat kasus #' || k.kasus_id || ' (' || coalesce(k.tahap_tertahan, '-') || ')',
        k.tenggat, k.status = 'Ditutup', '/actions:Koreksi berbukti'
      from pk join public.kasus_temuan k using (paket_id) where k.tenggat is not null
    union all select distinct pk.paket_id, pk.nama_paket, 'kalibrasi', 'Kalibrasi berakhir: ' || a.nama_alat,
        kl.berlaku_sd, exists (select 1 from public.penerimaan_data pd where pd.paket_id = pk.paket_id and pd.jenis = 'AKHIR'),
        '/documents:Kalibrasi & personel'
      from pk join public.tim_survei ts using (paket_id)
        join public.penugasan_alat pa on pa.tim_id = ts.tim_id
        join public.alat_survei a on a.alat_id = pa.alat_id
        join lateral (select max(k.berlaku_sd) berlaku_sd from public.kalibrasi_alat k where k.alat_id = a.alat_id) kl on kl.berlaku_sd is not null
    union all select pk.paket_id, pk.nama_paket, 'penerimaan', 'Penerimaan akhir data', pd.tanggal, true, '/reports:Penerimaan & termin'
      from pk join public.penerimaan_data pd using (paket_id) where pd.jenis = 'AKHIR' and pd.tanggal is not null
  ) j), '[]'::jsonb);
end $$;
revoke all on function public.baca_jadwal_saya() from public, anon;
grant execute on function public.baca_jadwal_saya() to authenticated;
