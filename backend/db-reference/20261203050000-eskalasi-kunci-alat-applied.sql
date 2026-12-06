-- DIPASANG di Jala-Mutu 2026-12-03. Poin 4: eskalasi notifikasi, kasus otomatis H+0, kunci alat.
-- Pemetaan "cara kita" (peran Atasan tidak ada di sistem):
--   level 1 (H-30): Penyedia + PIC Balai   level 2 (H-7): + Direktorat (Pusat)
--   level 3 (H+0) : Direktorat (danger) + kasus koreksi dibuka otomatis oleh job harian.

-- 1. Aturan eskalasi (offset_hari relatif terhadap jatuh tempo / berlaku_sd).
insert into public.aturan_notifikasi(aturan_notif_id, pemicu, offset_hari, level_eskalasi, buka_kasus_otomatis) values
  (1, 'VERVAL_JATUH_TEMPO', -30, 1, false), (2, 'VERVAL_JATUH_TEMPO', -7, 2, false), (3, 'VERVAL_JATUH_TEMPO', 0, 3, true),
  (4, 'KALIBRASI_BERAKHIR', -30, 1, false), (5, 'KALIBRASI_BERAKHIR', -7, 2, false), (6, 'KALIBRASI_BERAKHIR', 0, 3, true);

-- 2. Notifikasi Direktorat (level 2-3): verval & kalibrasi yang mendekati/lewat batas di semua paket aktif.
do $mig$
declare v_def text; v_anchor text := '      union all select pk.paket_id, ''Paket selesai''';
begin
  v_def := pg_get_functiondef('public.baca_notifikasi_saya'::regproc);
  if position(v_anchor in v_def) = 0 then raise exception 'anchor not found'; end if;
  if position('Eskalasi Pusat' in v_def) > 0 then raise exception 'already applied'; end if;
  v_def := replace(v_def, v_anchor, $new$      union all select pk.paket_id,
          case when current_date > v.jatuh_tempo then 'Eskalasi Pusat: verval terlambat' else 'Eskalasi Pusat: verval mendekati jatuh tempo' end,
          'Siklus ke-' || v.siklus_ke || ' jatuh tempo ' || to_char(v.jatuh_tempo, 'DD Mon YYYY') || '; BA Verval belum diajukan Penyedia.',
          case when current_date > v.jatuh_tempo then 'danger' else 'warning' end, '/verification:Verval 14 hari', v.jatuh_tempo, 1
        from pk join public.siklus_verval v on v.paket_id = pk.paket_id
        where v_dir and v.status in ('BERJALAN','DITAHAN')
          and v.jatuh_tempo - current_date <= coalesce((select -a.offset_hari from public.aturan_notifikasi a
            where a.pemicu = 'VERVAL_JATUH_TEMPO' and a.level_eskalasi = 2), 7)
      union all select distinct pk.paket_id,
          case when kl.berlaku_sd < current_date then 'Eskalasi Pusat: kalibrasi alat kedaluwarsa' else 'Eskalasi Pusat: kalibrasi alat segera berakhir' end,
          a.nama_alat || coalesce(' (' || a.nomor_seri || ')', '') || ': kalibrasi berlaku s.d. ' || to_char(kl.berlaku_sd, 'DD Mon YYYY') || '. Alat dikunci setelah tanggal ini.',
          case when kl.berlaku_sd <= current_date then 'danger' else 'warning' end, '/documents:Kalibrasi & personel', kl.berlaku_sd, 1
        from pk join public.tim_survei ts on ts.paket_id = pk.paket_id
          join public.penugasan_alat pa on pa.tim_id = ts.tim_id and (pa.selesai is null or pa.selesai >= current_date)
          join public.alat_survei a on a.alat_id = pa.alat_id
          join lateral (select max(k.berlaku_sd) berlaku_sd from public.kalibrasi_alat k where k.alat_id = a.alat_id) kl on kl.berlaku_sd is not null
        where v_dir and kl.berlaku_sd - current_date <= coalesce((select -r.offset_hari from public.aturan_notifikasi r
            where r.pemicu = 'KALIBRASI_BERAKHIR' and r.level_eskalasi = 2), 7)
          and not exists (select 1 from public.penerimaan_data pd where pd.paket_id = pk.paket_id and pd.jenis = 'AKHIR')
$new$ || v_anchor);
  execute v_def;
end $mig$;

-- 3. Job harian: buka kasus koreksi otomatis (H+0). Idempoten lewat sumber_tipe + sumber_id.
--    tahap_tertahan 'Verval terlambat' sengaja beda dari 'Verval 14 hari' supaya Penyedia tetap boleh mengajukan BA.
create or replace function app_private.eskalasi_harian()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_koreksi integer; v_kasus integer; n integer := 0;
begin
  for r in
    select v.siklus_id, v.paket_id, v.siklus_ke, v.jatuh_tempo
    from public.siklus_verval v
    join public.aturan_notifikasi a on a.pemicu = 'VERVAL_JATUH_TEMPO' and a.buka_kasus_otomatis
    where v.status in ('BERJALAN', 'DITAHAN') and current_date > v.jatuh_tempo + a.offset_hari
      and not exists (select 1 from public.kasus_temuan k where k.sumber_tipe = 'Eskalasi verval' and k.sumber_id = v.siklus_id)
  loop
    v_koreksi := app_private.koreksi_buka_otomatis(r.paket_id, 'Verval terlambat',
      'Siklus ke-' || r.siklus_ke || ' lewat jatuh tempo ' || to_char(r.jatuh_tempo, 'DD Mon YYYY') || ' tanpa BA Verval (eskalasi otomatis H+0).', null);
    select kasus_id into v_kasus from public.koreksi_data where koreksi_id = v_koreksi;
    update public.kasus_temuan set sumber_tipe = 'Eskalasi verval', sumber_id = r.siklus_id,
      detail = detail || jsonb_build_object('source', 'Eskalasi H+0 verval') where kasus_id = v_kasus;
    n := n + 1;
  end loop;

  for r in
    select distinct ts.paket_id, a.alat_id, a.nama_alat, kl.berlaku_sd
    from public.tim_survei ts
    join public.penugasan_alat pa on pa.tim_id = ts.tim_id and (pa.selesai is null or pa.selesai >= current_date)
    join public.alat_survei a on a.alat_id = pa.alat_id
    join lateral (select max(k.berlaku_sd) berlaku_sd from public.kalibrasi_alat k where k.alat_id = a.alat_id) kl on kl.berlaku_sd is not null
    join public.aturan_notifikasi an on an.pemicu = 'KALIBRASI_BERAKHIR' and an.buka_kasus_otomatis
    where current_date > kl.berlaku_sd + an.offset_hari
      and not exists (select 1 from public.penerimaan_data pd where pd.paket_id = ts.paket_id and pd.jenis = 'AKHIR')
      and not exists (select 1 from public.kasus_temuan k where k.paket_id = ts.paket_id and k.sumber_tipe = 'Eskalasi kalibrasi'
        and k.sumber_id = a.alat_id and k.status <> 'Ditutup')
  loop
    v_koreksi := app_private.koreksi_buka_otomatis(r.paket_id, 'Kalibrasi alat',
      r.nama_alat || ': kalibrasi kedaluwarsa sejak ' || to_char(r.berlaku_sd, 'DD Mon YYYY') || '. Alat dikunci sampai dikalibrasi ulang (eskalasi otomatis H+0).', null);
    select kasus_id into v_kasus from public.koreksi_data where koreksi_id = v_koreksi;
    update public.kasus_temuan set sumber_tipe = 'Eskalasi kalibrasi', sumber_id = r.alat_id,
      detail = detail || jsonb_build_object('source', 'Eskalasi H+0 kalibrasi') where kasus_id = v_kasus;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app_private.eskalasi_harian() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('jm-eskalasi-harian', '0 18 * * *', $$select app_private.eskalasi_harian()$$); -- 01:00 WIB

-- 4. Kunci alat: sesi survei ditolak bila alat tidak punya kalibrasi berlaku pada tanggal sesi.
do $mig$
declare v_def text; v_anchor text := '  perform 1 from public.ruas_jalan r where r.ruas_id = v_ruas_id';
begin
  v_def := pg_get_functiondef('app_private.simpan_sesi_survei'::regproc);
  if position(v_anchor in v_def) = 0 then raise exception 'anchor not found'; end if;
  if position('Alat dikunci' in v_def) > 0 then raise exception 'already applied'; end if;
  v_def := replace(v_def, v_anchor, $new$  perform 1 from public.kalibrasi_alat k where k.alat_id = v_alat_id
    and (k.tgl_kalibrasi is null or k.tgl_kalibrasi <= v_date) and k.berlaku_sd >= v_date
    and coalesce(k.status, '') not in ('DITOLAK', 'DICABUT');
  if not found then
    raise exception 'Alat dikunci: tidak ada kalibrasi yang berlaku pada tanggal sesi. Kalibrasi ulang alat dahulu.' using errcode = '55000';
  end if;
$new$ || v_anchor);
  execute v_def;
end $mig$;
