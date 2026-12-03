-- DIPASANG di Jala-Mutu 2026-12-03 (migrasi notifikasi_tenggat_kalibrasi_verval).
-- Menambah 2 jenis notifikasi ke baca_notifikasi_saya (di atas notifikasi-saya-applied.sql):
--  1. Kalibrasi alat yang ditugaskan pada paket belum selesai: <=30 hari action, <=7 hari warning, hari H/lewat danger
--     (Penyedia pemilik paket + PIC dalam cakupan).
--  2. PIC: siklus Verval Penyedia lewat jatuh tempo tanpa BA diajukan (danger).
-- Disisipkan sebelum cabang "Paket selesai"; sisa fungsi tidak berubah.
do $mig$
declare v_def text; v_anchor text := '      union all select pk.paket_id, ''Paket selesai''';
begin
  v_def := pg_get_functiondef('public.baca_notifikasi_saya'::regproc);
  if position(v_anchor in v_def) = 0 then raise exception 'anchor not found'; end if;
  if position('Kalibrasi alat segera berakhir' in v_def) > 0 then raise exception 'already applied'; end if;
  v_def := replace(v_def, v_anchor, $new$      union all select distinct pk.paket_id,
          case when kl.berlaku_sd < current_date then 'Kalibrasi alat kedaluwarsa'
               when kl.berlaku_sd = current_date then 'Kalibrasi alat berakhir hari ini'
               else 'Kalibrasi alat segera berakhir' end,
          a.nama_alat || coalesce(' (' || a.nomor_seri || ')', '') || ': kalibrasi berlaku s.d. '
            || to_char(kl.berlaku_sd, 'DD Mon YYYY') || '. Perbarui sebelum survei berikutnya.',
          case when kl.berlaku_sd <= current_date then 'danger'
               when kl.berlaku_sd - current_date <= 7 then 'warning' else 'action' end,
          '/documents:Kalibrasi & personel', kl.berlaku_sd, 1
        from pk join public.tim_survei ts on ts.paket_id = pk.paket_id
          join public.penugasan_alat pa on pa.tim_id = ts.tim_id and (pa.selesai is null or pa.selesai >= current_date)
          join public.alat_survei a on a.alat_id = pa.alat_id
          join lateral (select max(k.berlaku_sd) berlaku_sd from public.kalibrasi_alat k where k.alat_id = a.alat_id) kl on kl.berlaku_sd is not null
        where (pk.mine or pk.scoped) and kl.berlaku_sd - current_date <= 30
          and not exists (select 1 from public.penerimaan_data pd where pd.paket_id = pk.paket_id and pd.jenis = 'AKHIR')
      union all select pk.paket_id, 'Verval Penyedia terlambat',
          'Siklus ke-' || v.siklus_ke || ' lewat jatuh tempo ' || to_char(v.jatuh_tempo, 'DD Mon YYYY') || '; BA Verval belum diajukan.',
          'danger', '/verification:Verval 14 hari', v.jatuh_tempo, 1
        from pk join public.siklus_verval v on v.paket_id = pk.paket_id
        where pk.scoped and v.status in ('BERJALAN','DITAHAN') and current_date > v.jatuh_tempo
$new$ || v_anchor);
  execute v_def;
end $mig$;
