-- APPLIED 2026-12-05 to Jala-Mutu (vnvknmwcidberkjwtqjx) as migration baca_cepat_kalibrasi_checklist.
-- Why: both reads go through row-level security on many tables (kalibrasi_alat -> alat_survei -> penugasan_alat,
-- anggota_tim -> tim_survei, personel, dokumen; checklist_item/checklist_jawaban). Each read alone is ~50 ms, but
-- planning plus RLS makes them the slowest calls when a package opens (2 s idle, 7-15 s or 503 under load).
-- Fix: one SECURITY DEFINER read each, with the same access check the other R28 reads use
-- (app_private.assert_stage1_confirmation_access 'read': own Penyedia, PIC of the Balai, Direktorat, Admin).

-- 1. Tahap 1 penugasan kalibrasi: same JSON shape as the PostgREST select in backend/src/routes/kalibrasi.ts.
create or replace function app_private.baca_kalibrasi_alat_r28(p_paket_id integer, p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.assert_stage1_confirmation_access(p_paket_id, 'read');
  if p_page is null or p_page < 1 then raise exception 'page tidak valid' using errcode = '22023'; end if;
  return coalesce((
    select jsonb_agg(row order by (row->>'kalibrasi_id')::bigint desc)
    from (
      select jsonb_build_object(
        'kalibrasi_id', k.kalibrasi_id, 'paket_id', k.paket_id, 'alat_id', k.alat_id, 'jenis', k.jenis, 'standar', k.standar,
        'komponen', k.komponen, 'tgl_kalibrasi', k.tgl_kalibrasi, 'berlaku_sd', k.berlaku_sd, 'pelaksana', k.pelaksana,
        'dokumen_id', k.dokumen_id, 'status', k.status, 'created_by', k.created_by, 'versi', k.versi, 'updated_at', k.updated_at,
        'dokumen', (select jsonb_build_object('dokumen_id', d.dokumen_id, 'judul', d.judul, 'versi_aktif', d.versi_aktif)
                    from public.dokumen d where d.dokumen_id = k.dokumen_id and d.status = 'TERSEDIA'),
        'penanggung_jawab_anggota_id', k.penanggung_jawab_anggota_id, 'kualifikasi_valid', k.kualifikasi_valid,
        'pelatihan_terverifikasi', k.pelatihan_terverifikasi, 'referensi_sertifikat', k.referensi_sertifikat,
        'alat_survei', (select jsonb_build_object('alat_id', a.alat_id, 'nama_alat', a.nama_alat, 'nomor_seri', a.nomor_seri,
                          'tahun_perolehan', a.tahun_perolehan, 'kondisi', a.kondisi,
                          'jenis_survei', (select jsonb_build_object('kode', j.kode) from public.jenis_survei j where j.jenis_survei_id = a.jenis_survei_id))
                        from public.alat_survei a where a.alat_id = k.alat_id),
        'anggota_tim', (select jsonb_build_object('anggota_id', t.anggota_id,
                          'personel', (select jsonb_build_object('personel_id', p.personel_id, 'nama', p.nama) from public.personel p where p.personel_id = t.personel_id))
                        from public.anggota_tim t where t.anggota_id = k.penanggung_jawab_anggota_id)
      ) as row
      from public.kalibrasi_alat k
      where k.paket_id = p_paket_id
      order by k.kalibrasi_id desc
      limit 50 offset (p_page - 1) * 50
    ) rows
  ), '[]'::jsonb);
end $$;

create or replace function public.baca_kalibrasi_alat_r28(p_paket_id integer, p_page integer default 1)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select app_private.baca_kalibrasi_alat_r28(p_paket_id, p_page);
$$;

-- 2. Tahap 0 checklist: same body and result as today; only the access check moves from RLS to the shared check.
create or replace function public.baca_checklist_persiapan(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare tpl public.checklist_template; filled public.checklist_pengisian; items jsonb; total integer; answered integer;
begin
 perform app_private.assert_stage1_confirmation_access(p_paket_id, 'read');
 select * into tpl from public.checklist_template t where t.no_dokumen='JM-PERSIAPAN-TAHAP0' and t.revisi='DRAFT-01';
 if not found then raise exception 'Template persiapan belum tersedia' using errcode='55000';end if;
 select * into filled from public.checklist_pengisian q where q.paket_id=p_paket_id and q.template_id=tpl.template_id;
 select count(*),count(j.jawaban),coalesce(jsonb_agg(jsonb_build_object(
 'item_id',i.item_id,'kode',i.kode,'bagian',i.bagian,'uraian',i.uraian,'wajib',i.wajib,'urutan',i.urutan,
 'jenis_bukti_kode',i.jenis_bukti_kode,'jawaban',j.jawaban,'keterangan',j.keterangan,'bukti_dokumen_id',j.bukti_dokumen_id) order by i.urutan),'[]'::jsonb)
 into total,answered,items from public.checklist_item i left join public.checklist_jawaban j on j.item_id=i.item_id and j.pengisian_id=filled.pengisian_id where i.template_id=tpl.template_id;
 return jsonb_build_object('paket_id',p_paket_id,'template',to_jsonb(tpl),'pengisian',
 jsonb_build_object('pengisian_id',filled.pengisian_id,'status',coalesce(filled.status,'DRAFT'),'versi',coalesce(filled.versi,0),'tanggal',filled.tanggal,'diisi_oleh',filled.diisi_oleh,'updated_at',filled.updated_at),
 'ringkasan',jsonb_build_object('jumlah_item',total,'jumlah_terjawab',answered,'persen_terisi',case when total=0 then 0 else round(answered*100.0/total,2) end,'syarat_submit_aktif',false),
 'items',items);
end $$;

revoke all on function app_private.baca_kalibrasi_alat_r28(integer, integer) from public, anon;
revoke all on function public.baca_kalibrasi_alat_r28(integer, integer) from public, anon;
revoke all on function public.baca_checklist_persiapan(integer) from public, anon;
grant execute on function app_private.baca_kalibrasi_alat_r28(integer, integer) to authenticated;
grant execute on function public.baca_kalibrasi_alat_r28(integer, integer) to authenticated;
grant execute on function public.baca_checklist_persiapan(integer) to authenticated;
