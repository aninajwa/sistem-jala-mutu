-- TERPASANG di Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-16, migrasi 20261216130504. Jangan dipasang lagi.
-- Masalah: semester hanya boleh dipilih bila sudah tercatat pada lokasi paket, jadi paket baru tidak pernah bisa memilih semester.
-- Perbaikan: pilihan dan penyimpanan menerima Semester 1 dan 2 (termin paket memakai Semester I dan II). "Tanpa semester" tetap boleh.
-- Mengubah definisi aktif di tempat; berhenti bila definisi berbeda dari yang ditinjau, supaya kunci paket diterima tidak tertimpa.
-- Data lama, izin, tanda tangan fungsi, dan frontend tidak berubah.
-- Mundur: kembalikan kedua potongan "lama" di bawah; md5(prosrc) harus kembali ke nilai yang diperiksa.
do $patch$
declare
  v record; v_def text;
begin
  for v in select * from (values
    ('app_private.daftar_opsi_ruas_paket(integer)', '58bac717765bccc9f010cb8108feb343',
$lama$    'semester_tersedia', coalesce((
      select jsonb_agg(x.semester order by x.semester)
      from (
        select distinct lp.semester
        from public.lokasi_pekerjaan lp
        where lp.paket_id = v_package.paket_id
          and lp.semester is not null
      ) x
    ), '[]'::jsonb),$lama$,
$baru$    'semester_tersedia', '[1, 2]'::jsonb,$baru$),
    ('app_private.tambah_lokasi_ruas_paket_berversi(integer,integer,integer,integer,integer)', 'e16a9a190047cfb54ad03596e1bf0398',
$lama$  if p_semester is not null and not exists (
    select 1 from public.lokasi_pekerjaan lp
    where lp.paket_id = p_paket_id and lp.semester = p_semester
  ) then
    raise exception 'Semester belum tersedia pada lokasi paket ini; pilih nilai yang sudah tercatat atau tanpa semester'$lama$,
$baru$  if p_semester is not null and p_semester not in (1, 2) then
    raise exception 'Semester harus 1, 2, atau tanpa semester'$baru$)
  ) t(fungsi, sidik, lama, baru) loop
    if (select md5(prosrc) from pg_catalog.pg_proc where oid = v.fungsi::regprocedure) <> v.sidik then
      raise exception '% berbeda dari versi yang ditinjau; bandingkan dulu', v.fungsi; end if;
    v_def := pg_catalog.pg_get_functiondef(v.fungsi::regprocedure);
    if strpos(v_def, v.lama) = 0 then raise exception 'Titik ubah % tidak ditemukan', v.fungsi; end if;
    execute replace(v_def, v.lama, v.baru);
  end loop;
end
$patch$;
