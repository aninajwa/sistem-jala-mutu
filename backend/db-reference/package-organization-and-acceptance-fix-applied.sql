-- APPLIED to Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migration 20261216034327
-- package_organization_and_acceptance_fix, approved by Afeeq.
--
-- Dua bug yang ditemukan uji alur penuh Tahap 0-6 pada paket baru (paket 35, 2026-12-16).
--
-- 1. Paket baru tidak punya organisasi penyedia (penyedia_id kosong), sehingga Penyedia tidak bisa menambah
--    alat dan personel di Tahap 1 ("Paket belum mempunyai organisasi penyedia"). Layar R28 tidak punya isian
--    untuk itu. Perbaikan: saat paket dibuat, isi organisasi milik pembuatnya bila organisasinya tepat satu.
--    Akun tanpa organisasi tetap seperti sebelumnya (kosong). Database hanya mengizinkan satu organisasi
--    (indeks unik penyedia_jasa_satu_organisasi).
-- 2. simpan_penerimaan_r28: `v_allowed || 'terms'` dibaca Postgres sebagai array (22P02), sehingga simpanan
--    PIC Balai yang ikut mengubah termin selalu gagal. Perbaikan: 'terms'::text.
--
-- Tidak mengubah data paket yang sudah ada. Setiap fungsi hanya diubah bila isinya masih sama (md5).

do $migration$
declare
  v_item record; v_src text; v_def text;
begin
  for v_item in select * from (values
    ('app_private.buat_paket_draft_dengan_scope'::regproc, '0763157171720fa408851fbc54bb9de8', array[
      'insert into public.paket_kontrak(nama_paket,nomor_kontrak,tahun_anggaran,balai_id,status,created_by)',
      'insert into public.paket_kontrak(nama_paket,nomor_kontrak,tahun_anggaran,balai_id,status,created_by,penyedia_id)',
      '''DRAFT'',v_actor)',
      '''DRAFT'',v_actor,
    (select case when count(*)=1 then min(o.penyedia_id) end from public.penyedia_jasa o
     where app_private.penyedia_milik_pengguna(o.penyedia_id,v_actor)))']),
    ('app_private.simpan_penerimaan_r28'::regproc, '184b2957156649ef30db57f7df031add', array[
      'v_allowed := v_allowed || ''terms'';', 'v_allowed := v_allowed || ''terms''::text;'])
  ) as t(fungsi, md5_lama, ganti) loop
    select p.prosrc, pg_get_functiondef(p.oid) into v_src, v_def from pg_proc p where p.oid = v_item.fungsi;
    if md5(v_src) <> v_item.md5_lama then raise exception 'Isi % sudah berubah; periksa ulang', v_item.fungsi; end if;
    for i in 1 .. array_length(v_item.ganti, 1) by 2 loop
      if (length(v_def) - length(replace(v_def, v_item.ganti[i], ''))) <> length(v_item.ganti[i]) then
        raise exception 'Teks tidak ditemukan tepat satu kali di %: %', v_item.fungsi, v_item.ganti[i]; end if;
      v_def := replace(v_def, v_item.ganti[i], v_item.ganti[i + 1]);
    end loop;
    execute v_def;
  end loop;
end
$migration$;
