-- Applied 2026-12-06 to vnvknmwcidberkjwtqjx as migration tahap_paket_baca_r28.
-- Package stage also reads the R28 Tahap 4-6 tables (stage4/5/6_r28_*), not only the old tahap4_pengajuan/audit/penerimaan_data.
-- Only t4, t5 and akhir change; the rest is the live function as of 2026-12-06.
CREATE OR REPLACE FUNCTION public.baca_tahap_paket_saya()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user integer;
begin
  if auth.uid() is null then raise exception 'Login diperlukan' using errcode = '42501'; end if;
  select pengguna_id into v_user from public.pengguna where auth_user_id = auth.uid() and not coalesce(terkunci, false);
  if v_user is null then raise exception 'Profil tidak berwenang' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('paket_id', x.paket_id, 'status_paket', x.status, 'tahap', x.tahap, 'keterangan', x.keterangan,
      'tahap4', x.tahap4, 'audit', x.audit, 'alasan_audit3', x.alasan_audit3, 'koreksi_terbuka', x.koreksi_terbuka, 'jumlah_sesi', x.jumlah_sesi, 'sesi', x.sesi) order by x.paket_id)
    from (
      select p.paket_id, p.status,
        case
          when f.akhir then 'Selesai'
          when not f.t0 then 'Tahap 0' when not f.t1 then 'Tahap 1' when not f.t2 then 'Tahap 2'
          when not f.t3a then 'Tahap 3A' when not f.t3b and not f.t4 then 'Tahap 3B'
          when not f.t4 then 'Tahap 4' when not f.t5 then 'Tahap 5' else 'Tahap 6' end as tahap,
        case
          when f.akhir then 'Penerimaan akhir tercatat'
          when not f.t0 then 'Persiapan & SPMK' when not f.t1 then 'Kalibrasi & personel' when not f.t2 then 'Validasi produksi'
          when not f.t3a then 'Survei harian' when not f.t3b and not f.t4 then 'Verval 14 hari'
          when not f.t4 then 'Gerbang RNI/LRS' when not f.t5 then 'Audit tingkat 1–3' else 'Penerimaan & termin' end as keterangan,
        coalesce((select w.status from public.tahap4_pengajuan w where w.paket_id = p.paket_id), 'DRAFT') as tahap4,
        coalesce((select jsonb_object_agg(a.tingkat::text, a.status) from public.audit a where a.paket_id = p.paket_id and a.jenis_survei_id is null), '{}'::jsonb) as audit,
        (select a.alasan_penolakan from public.audit a where a.paket_id = p.paket_id and a.tingkat = 3 and a.jenis_survei_id is null) as alasan_audit3,
        ((select count(*) from public.kasus_temuan k where k.paket_id = p.paket_id and k.status <> 'Ditutup')
          + (select count(*) from public.koreksi_r28 r where r.paket_id = p.paket_id and r.data->>'status' <> 'Ditutup')) as koreksi_terbuka,
        (select count(*) from public.sesi_survei s where s.paket_id = p.paket_id) as jumlah_sesi,
        coalesce((select jsonb_agg(jsonb_build_object('sesi_id', s.sesi_id, 'tanggal', s.tanggal, 'jam_mulai', s.jam_mulai, 'jenis_kode', j.kode,
          'ruas', coalesce(r.nomor_ruas || ' ', '') || coalesce(r.nama_ruas, ''), 'panjang_km', s.panjang_tercapai_km, 'lajur', s.lajur, 'arah', s.arah, 'cuaca', s.cuaca) order by s.tanggal desc)
          from public.sesi_survei s left join public.tim_survei t on t.tim_id = s.tim_id left join public.jenis_survei j on j.jenis_survei_id = t.jenis_survei_id
          left join public.ruas_jalan r on r.ruas_id = s.ruas_id where s.paket_id = p.paket_id), '[]'::jsonb) as sesi
      from public.paket_kontrak p
      cross join lateral (select
        exists (select 1 from public.checklist_pengisian c join public.checklist_template t using (template_id)
          where c.paket_id = p.paket_id and t.no_dokumen = 'JM-PERSIAPAN-TAHAP0' and c.status = 'DISETUJUI') as t0,
        exists (select 1 from public.stage1_pic_konfirmasi k where k.paket_id = p.paket_id and k.status = 'DISETUJUI') as t1,
        (exists (select 1 from public.paket_survei_kontrak ps where ps.paket_id = p.paket_id)
          and not exists (select 1 from public.paket_survei_kontrak ps where ps.paket_id = p.paket_id
            and not exists (select 1 from public.uji_coba u where u.paket_id = p.paket_id and u.jenis_survei_id = ps.jenis_survei_id and u.status = 'DISETUJUI')))
          or exists (select 1 from public.stage2_r28_pengajuan g where g.paket_id = p.paket_id and g.status = 'DISETUJUI') as t2,
        exists (select 1 from public.sesi_survei s where s.paket_id = p.paket_id) as t3a,
        exists (select 1 from public.siklus_verval v where v.paket_id = p.paket_id and v.status = 'DITERIMA')
          and not exists (select 1 from public.siklus_verval v where v.paket_id = p.paket_id and v.status <> 'DITERIMA') as t3b,
        -- R28: Tahap 4 is done when the source upload is VALID and no R28 case is open.
        exists (select 1 from public.tahap4_pengajuan w where w.paket_id = p.paket_id and w.status = 'DISETUJUI')
          or (exists (select 1 from public.stage4_r28_penyerahan s4 where s4.paket_id = p.paket_id and s4.data->>'validationStatus' = 'VALID')
            and not exists (select 1 from public.koreksi_r28 r where r.paket_id = p.paket_id and r.data->>'status' <> 'Ditutup')) as t4,
        -- R28: Tahap 5 is done when Audit Tingkat 3 is Lulus and not marked for re-review.
        exists (select 1 from public.audit a where a.paket_id = p.paket_id and a.tingkat = 3 and a.jenis_survei_id is null and a.status = 'Lulus')
          or exists (select 1 from public.stage5_r28_audit a5 where a5.paket_id = p.paket_id and a5.tingkat = 3
            and a5.data->>'status' = 'Lulus' and coalesce(a5.data->>'requiresReview', 'false') <> 'true') as t5,
        -- R28: final acceptance recorded on Tahap 6, and only after Audit Tingkat 3 still holds.
        exists (select 1 from public.penerimaan_data pd where pd.paket_id = p.paket_id and pd.jenis = 'AKHIR')
          or (exists (select 1 from public.stage6_r28_penerimaan s6 where s6.paket_id = p.paket_id
              and s6.data->>'finalAcceptance' = 'true' and s6.data->>'acceptanceDecision' in ('Diterima', 'Diterima dengan Catatan'))
            and exists (select 1 from public.stage5_r28_audit a5 where a5.paket_id = p.paket_id and a5.tingkat = 3
              and a5.data->>'status' = 'Lulus' and coalesce(a5.data->>'requiresReview', 'false') <> 'true')) as akhir
      ) f
      where exists (
        select 1 from public.pengguna_peran pp join public.peran r on r.peran_id = pp.peran_id
        where pp.pengguna_id = v_user and (
          (r.nama = 'penyedia_jasa' and p.created_by = v_user) or r.nama in ('direktorat', 'admin')
          or (r.nama = 'pic_balai' and pp.scope_balai_id = p.balai_id and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))))
    ) x), '[]'::jsonb);
end;
$function$;
