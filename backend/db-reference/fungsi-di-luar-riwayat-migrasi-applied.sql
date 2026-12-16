-- ARSIP, bukan migrasi baru. Fungsi ini aktif di Supabase Jala-Mutu tetapi tidak tercatat di riwayat migrasi.
-- Disalin dari database 2026-12-16 supaya database dapat dibangun ulang dari repo. Jangan dijalankan di Jala-Mutu.

CREATE OR REPLACE FUNCTION app_private.ambil_detail_uji_coba(p_paket_id integer, p_uji_coba_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_actor integer;
    v_result jsonb;
BEGIN
    -- Semak pengguna aktif
    SELECT u.pengguna_id
    INTO v_actor
    FROM public.pengguna u
    WHERE u.auth_user_id = auth.uid()
      AND NOT COALESCE(u.terkunci, false);

    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Akses ditolak'
            USING ERRCODE = '42501';
    END IF;

    -- Semak kebenaran membaca paket
    IF NOT EXISTS (
        SELECT 1
        FROM public.paket_kontrak pk
        WHERE pk.paket_id = p_paket_id
          AND EXISTS (
              SELECT 1
              FROM public.pengguna_peran pp
              JOIN public.peran r
                ON r.peran_id = pp.peran_id
              WHERE pp.pengguna_id = v_actor
                AND (
                    -- Admin dan Direktorat
                    r.nama IN ('admin', 'direktorat')

                    OR

                    -- Penyedia Jasa pencipta paket
                    (
                        r.nama = 'penyedia_jasa'
                        AND pk.created_by = v_actor
                        AND (
                            pp.scope_paket_id IS NULL
                            OR pp.scope_paket_id = pk.paket_id
                        )
                    )

                    OR

                    -- PIC Balai mengikut skop
                    (
                        r.nama = 'pic_balai'
                        AND pp.scope_balai_id = pk.balai_id
                        AND (
                            pp.scope_paket_id IS NULL
                            OR pp.scope_paket_id = pk.paket_id
                        )
                    )
                )
          )
    ) THEN
        RAISE EXCEPTION 'Akses ditolak'
            USING ERRCODE = '42501';
    END IF;

    -- Ambil data Uji Coba, Seksi dan Pengukuran
    SELECT jsonb_build_object(
        'uji_coba', to_jsonb(uc),
        'seksi', COALESCE((
            SELECT jsonb_agg(
                to_jsonb(s) || jsonb_build_object(
                    'pengukuran', COALESCE((
                        SELECT jsonb_agg(
                            to_jsonb(p)
                            ORDER BY p.ulangan_ke, p.pengukuran_id
                        )
                        FROM public.uji_coba_pengukuran p
                        WHERE p.seksi_id = s.seksi_id
                    ), '[]'::jsonb)
                )
                ORDER BY s.seksi_id
            )
            FROM public.uji_coba_seksi s
            WHERE s.uji_coba_id = uc.uji_coba_id
        ), '[]'::jsonb)
    )
    INTO v_result
    FROM public.uji_coba uc
    WHERE uc.uji_coba_id = p_uji_coba_id
      AND uc.paket_id = p_paket_id;

    IF v_result IS NULL THEN
        RAISE EXCEPTION 'Uji coba tidak ditemukan'
            USING ERRCODE = 'P0002';
    END IF;

    RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION app_private.ambil_senarai_uji_coba(p_paket_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_actor integer;
    v_result jsonb;
BEGIN
    -- Semak pengguna yang sedang login
    SELECT u.pengguna_id
    INTO v_actor
    FROM public.pengguna u
    WHERE u.auth_user_id = auth.uid()
      AND NOT COALESCE(u.terkunci, false);

    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Akses ditolak'
            USING ERRCODE = '42501';
    END IF;

    -- Semak hak akses kepada paket
    IF NOT EXISTS (
        SELECT 1
        FROM public.paket_kontrak pk
        WHERE pk.paket_id = p_paket_id
          AND EXISTS (
              SELECT 1
              FROM public.pengguna_peran pp
              JOIN public.peran r
                ON r.peran_id = pp.peran_id
              WHERE pp.pengguna_id = v_actor
                AND (
                    -- Direktorat dan Admin
                    r.nama IN ('direktorat', 'admin')

                    OR

                    -- Penyedia Jasa pencipta paket
                    (
                        r.nama = 'penyedia_jasa'
                        AND pk.created_by = v_actor
                        AND (
                            pp.scope_paket_id IS NULL
                            OR pp.scope_paket_id = pk.paket_id
                        )
                    )

                    OR

                    -- PIC Balai mengikut skop
                    (
                        r.nama = 'pic_balai'
                        AND pp.scope_balai_id = pk.balai_id
                        AND (
                            pp.scope_paket_id IS NULL
                            OR pp.scope_paket_id = pk.paket_id
                        )
                    )
                )
          )
    ) THEN
        RAISE EXCEPTION 'Akses ditolak'
            USING ERRCODE = '42501';
    END IF;

    -- Ambil senarai uji coba bagi paket tersebut
    SELECT COALESCE(
        jsonb_agg(
            to_jsonb(uc)
            ORDER BY uc.tanggal DESC NULLS LAST,
                     uc.uji_coba_id DESC
        ),
        '[]'::jsonb
    )
    INTO v_result
    FROM public.uji_coba uc
    WHERE uc.paket_id = p_paket_id;

    RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION app_private.assert_tahap_kalibrasi(p_paket_id integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor integer;
  package_status text;
  package_owner integer;
begin
  select u.pengguna_id
    into actor
  from public.pengguna u
  where u.auth_user_id = auth.uid()
    and not coalesce(u.terkunci, false)
    and exists (
      select 1
      from public.pengguna_peran pp
      join public.peran r using (peran_id)
      where pp.pengguna_id = u.pengguna_id
        and r.nama = 'penyedia_jasa'
    );

  if actor is null then
    raise exception 'Hanya Penyedia Jasa aktif boleh mengurus tim dan alat'
      using errcode = '42501';
  end if;

  select status, created_by
    into package_status, package_owner
  from public.paket_kontrak
  where paket_id = p_paket_id
  for update;

  if not found then
    raise exception 'Paket tidak ditemukan' using errcode = 'P0002';
  end if;

  if package_owner is distinct from actor then
    raise exception 'Akses ke paket ini ditolak' using errcode = '42501';
  end if;

  if package_status is distinct from 'DRAFT' then
    raise exception 'Status paket belum disokong untuk pendaftaran tahap ini'
      using errcode = '55000';
  end if;

  if not exists (
    select 1
    from public.checklist_pengisian q
    join public.checklist_template t using (template_id)
    where q.paket_id = p_paket_id
      and t.no_dokumen = 'JM-PERSIAPAN-TAHAP0'
      and t.revisi = 'DRAFT-01'
      and q.status = 'DISETUJUI'
  ) then
    raise exception 'Persiapan perlu disetujui sebelum pendaftaran tim dan alat tahap kalibrasi'
      using errcode = '55000';
  end if;

  perform app_private.assert_isian_penyedia_terbuka(p_paket_id);
  return actor;
end $function$
;

CREATE OR REPLACE FUNCTION app_private.simpan_uji_coba(p_paket_id integer, p_tim_id integer, p_jenis_survei_id integer, p_alat_id integer, p_ruas_id integer, p_tanggal date, p_panjang_km numeric, p_percobaan_ke integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_actor integer;
    v_rekod public.uji_coba;
BEGIN
    -- 1. Pastikan pengguna aktif, paket DRAFT,
    -- dan persiapan sudah DISETUJUI.
    v_actor := app_private.assert_tahap_kalibrasi(p_paket_id);

    -- 2. Semak data wajib.
    IF p_tim_id IS NULL
       OR p_jenis_survei_id IS NULL
       OR p_alat_id IS NULL
       OR p_tanggal IS NULL
       OR p_panjang_km IS NULL
       OR p_panjang_km <= 0
       OR p_percobaan_ke IS NULL
       OR p_percobaan_ke < 1
    THEN
        RAISE EXCEPTION 'Data uji coba tidak lengkap atau tidak valid'
            USING ERRCODE = '22023';
    END IF;

    -- 3. Tim mesti sesuai dengan paket dan jenis survei.
    IF NOT EXISTS (
        SELECT 1
        FROM public.tim_survei t
        WHERE t.tim_id = p_tim_id
          AND t.paket_id = p_paket_id
          AND t.jenis_survei_id = p_jenis_survei_id
    ) THEN
        RAISE EXCEPTION 'Tim tidak sesuai dengan paket atau jenis survei'
            USING ERRCODE = '22023';
    END IF;

    -- 4. Alat mesti ditugaskan kepada tim yang betul.
    IF NOT EXISTS (
        SELECT 1
        FROM public.penugasan_alat pa
        JOIN public.alat_survei a
          ON a.alat_id = pa.alat_id
        JOIN public.paket_kontrak pk
          ON pk.paket_id = p_paket_id
        WHERE pa.tim_id = p_tim_id
          AND pa.alat_id = p_alat_id
          AND a.jenis_survei_id = p_jenis_survei_id
          AND a.penyedia_id = pk.penyedia_id
    ) THEN
        RAISE EXCEPTION 'Alat tidak sesuai atau belum ditugaskan'
            USING ERRCODE = '22023';
    END IF;

    -- 5. Ruas boleh kosong untuk DRAFT.
    -- Jika diisi, mesti sepadan dengan balai paket.
    IF p_ruas_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM public.ruas_jalan r
        JOIN public.paket_kontrak pk
          ON pk.balai_id = r.balai_id
        WHERE r.ruas_id = p_ruas_id
          AND pk.paket_id = p_paket_id
    ) THEN
        RAISE EXCEPTION 'Ruas jalan tidak sesuai dengan balai paket'
            USING ERRCODE = '22023';
    END IF;

    -- 6. Simpan sebagai DRAFT sahaja.
    INSERT INTO public.uji_coba (
        paket_id,
        tim_id,
        jenis_survei_id,
        alat_id,
        ruas_id,
        tanggal,
        panjang_km,
        percobaan_ke,
        status
    )
    VALUES (
        p_paket_id,
        p_tim_id,
        p_jenis_survei_id,
        p_alat_id,
        p_ruas_id,
        p_tanggal,
        p_panjang_km,
        p_percobaan_ke,
        'DRAFT'
    )
    RETURNING * INTO v_rekod;

    -- 7. Rekod audit trail.
    INSERT INTO public.audit_trail (
        pengguna_id,
        tabel,
        record_id,
        aksi,
        nilai_baru,
        waktu
    )
    VALUES (
        v_actor,
        'uji_coba',
        v_rekod.uji_coba_id::text,
        'CREATE_UJI_COBA_DRAFT',
        to_jsonb(v_rekod),
        localtimestamp
    );

    RETURN to_jsonb(v_rekod);
END;
$function$
;

CREATE OR REPLACE FUNCTION app_private.simpan_uji_coba_pengukuran(p_paket_id integer, p_uji_coba_id integer, p_seksi_id integer, p_ulangan_ke integer, p_kecepatan_kmh numeric, p_nilai_alat numeric, p_beban_kn numeric, p_rater_personel_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_actor integer;
    v_pengukuran public.uji_coba_pengukuran%ROWTYPE;
BEGIN
    v_actor := app_private.assert_tahap_kalibrasi(p_paket_id);

    PERFORM 1
    FROM public.uji_coba_seksi s
    JOIN public.uji_coba u ON u.uji_coba_id = s.uji_coba_id
    WHERE s.seksi_id = p_seksi_id
      AND u.uji_coba_id = p_uji_coba_id
      AND u.paket_id = p_paket_id
      AND u.status = 'DRAFT'
    FOR UPDATE OF u;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Seksi atau uji coba tidak ditemukan dalam paket, atau bukan DRAFT';
    END IF;

    IF p_ulangan_ke IS NULL OR p_ulangan_ke < 1 THEN
        RAISE EXCEPTION 'Nomor ulangan mesti lebih besar daripada 0';
    END IF;

    IF p_nilai_alat IS NULL THEN
        RAISE EXCEPTION 'Nilai alat wajib diisi';
    END IF;

    IF p_kecepatan_kmh IS NOT NULL AND p_kecepatan_kmh < 0 THEN
        RAISE EXCEPTION 'Kecepatan tidak boleh negatif';
    END IF;

    IF p_beban_kn IS NOT NULL AND p_beban_kn < 0 THEN
        RAISE EXCEPTION 'Beban tidak boleh negatif';
    END IF;

    -- Baru: penilai harus anggota tim survei paket ini.
    IF p_rater_personel_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM public.anggota_tim a
        JOIN public.tim_survei t ON t.tim_id = a.tim_id
        WHERE t.paket_id = p_paket_id
          AND a.personel_id = p_rater_personel_id
    ) THEN
        RAISE EXCEPTION 'Penilai bukan anggota tim survei paket ini' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.uji_coba_pengukuran (
        seksi_id, ulangan_ke, kecepatan_kmh, nilai_alat, beban_kn, rater_personel_id
    )
    VALUES (
        p_seksi_id, p_ulangan_ke, p_kecepatan_kmh, p_nilai_alat, p_beban_kn, p_rater_personel_id
    )
    RETURNING * INTO v_pengukuran;

    INSERT INTO public.audit_trail (
        pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru
    )
    VALUES (
        v_actor, 'uji_coba_pengukuran', v_pengukuran.pengukuran_id::text,
        'CREATE_UJI_COBA_PENGUKURAN', NULL, to_jsonb(v_pengukuran)
    );

    RETURN to_jsonb(v_pengukuran);
END;
$function$
;

CREATE OR REPLACE FUNCTION app_private.simpan_uji_coba_seksi(p_paket_id integer, p_uji_coba_id integer, p_nama_seksi text, p_sta_awal numeric, p_sta_akhir numeric, p_nilai_referensi numeric, p_kategori_kondisi text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_actor integer;
    v_seksi public.uji_coba_seksi%ROWTYPE;
BEGIN
    -- Semak pengguna, role dan akses paket
    v_actor := app_private.assert_tahap_kalibrasi(p_paket_id);

    -- Pastikan uji coba milik paket yang betul
    -- dan masih berstatus DRAFT
    PERFORM 1
    FROM public.uji_coba
    WHERE uji_coba_id = p_uji_coba_id
      AND paket_id = p_paket_id
      AND status = 'DRAFT'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Uji coba tidak ditemukan dalam paket atau bukan DRAFT';
    END IF;

    IF NULLIF(btrim(p_nama_seksi), '') IS NULL THEN
        RAISE EXCEPTION 'Nama seksi wajib diisi';
    END IF;

    IF p_sta_awal IS NULL
       OR p_sta_akhir IS NULL
       OR p_sta_awal < 0
       OR p_sta_akhir <= p_sta_awal THEN
        RAISE EXCEPTION 'Rentang STA tidak valid';
    END IF;

    INSERT INTO public.uji_coba_seksi (
        uji_coba_id,
        nama_seksi,
        sta_awal,
        sta_akhir,
        nilai_referensi,
        kategori_kondisi
    )
    VALUES (
        p_uji_coba_id,
        btrim(p_nama_seksi),
        p_sta_awal,
        p_sta_akhir,
        p_nilai_referensi,
        NULLIF(btrim(p_kategori_kondisi), '')
    )
    RETURNING * INTO v_seksi;

    -- Catat audit trail
    INSERT INTO public.audit_trail (
        pengguna_id,
        tabel,
        record_id,
        aksi,
        nilai_lama,
        nilai_baru
    )
    VALUES (
        v_actor,
        'uji_coba_seksi',
        v_seksi.seksi_id::text,
        'CREATE_UJI_COBA_SEKSI',
        NULL,
        to_jsonb(v_seksi)
    );

    RETURN to_jsonb(v_seksi);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.ambil_detail_uji_coba(p_paket_id integer, p_uji_coba_id integer)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    SELECT app_private.ambil_detail_uji_coba(
        p_paket_id,
        p_uji_coba_id
    );
$function$
;

CREATE OR REPLACE FUNCTION public.ambil_senarai_uji_coba(p_paket_id integer)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    SELECT app_private.ambil_senarai_uji_coba(p_paket_id);
$function$
;

CREATE OR REPLACE FUNCTION public.baca_koreksi(p_paket_id integer, p_koreksi_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if auth.uid() is null then
 raise exception 'Login diperlukan' using errcode='42501';
end if;
select jsonb_build_object(
 'kasus_temuan',to_jsonb(k),
 'tindakan_perbaikan',coalesce((
   select jsonb_agg(jsonb_build_object(
     'tindakan_perbaikan',to_jsonb(t),
     'uji_ulang',coalesce((
       select jsonb_agg(to_jsonb(uu) order by uu.uji_ulang_id)
       from public.uji_ulang uu where uu.tindakan_id=t.tindakan_id
     ),'[]'::jsonb)
   ) order by t.tindakan_id)
   from public.tindakan_perbaikan t where t.kasus_id=k.kasus_id
 ),'[]'::jsonb),
 'koreksi_data',coalesce((
   select jsonb_agg(jsonb_build_object(
     'koreksi_data',to_jsonb(kd),
     'verifikasi_koreksi',coalesce((
       select jsonb_agg(to_jsonb(vk) order by vk.verif_id)
       from public.verifikasi_koreksi vk where vk.koreksi_id=kd.koreksi_id
     ),'[]'::jsonb)
   ) order by kd.koreksi_id)
   from public.koreksi_data kd
   where kd.kasus_id=k.kasus_id and kd.koreksi_id=p_koreksi_id
 ),'[]'::jsonb),
 'riwayat_status_kasus',coalesce((
   select jsonb_agg(to_jsonb(rs) order by rs.riwayat_id)
   from public.riwayat_status_kasus rs where rs.kasus_id=k.kasus_id
 ),'[]'::jsonb)
) into result
from public.koreksi_data target
join public.kasus_temuan k on k.kasus_id=target.kasus_id
join public.paket_kontrak p on p.paket_id=k.paket_id
where target.koreksi_id=p_koreksi_id and k.paket_id=p_paket_id
and exists(
 select 1 from public.pengguna u
 join public.pengguna_peran pp on pp.pengguna_id=u.pengguna_id
 join public.peran r on r.peran_id=pp.peran_id
 where u.auth_user_id=auth.uid() and not coalesce(u.terkunci,false)
 and ((r.nama='penyedia_jasa' and p.created_by=u.pengguna_id)
 or r.nama in ('direktorat','admin')
 or (r.nama='pic_balai' and pp.scope_balai_id=p.balai_id
 and (pp.scope_paket_id is null or pp.scope_paket_id=p.paket_id)))
);
if result is null then
 raise exception 'Kasus koreksi tidak ditemukan atau tidak boleh diakses' using errcode='P0002';
end if;
return result;
end
$function$
;

CREATE OR REPLACE FUNCTION public.baca_senarai_koreksi(p_paket_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if auth.uid() is null then
 raise exception 'Login diperlukan' using errcode='42501';
end if;
if not exists (
 select 1 from public.paket_kontrak p
 join public.pengguna u on u.auth_user_id=auth.uid()
 join public.pengguna_peran pp on pp.pengguna_id=u.pengguna_id
 join public.peran r on r.peran_id=pp.peran_id
 where p.paket_id=p_paket_id and not coalesce(u.terkunci,false)
 and ((r.nama='penyedia_jasa' and p.created_by=u.pengguna_id)
 or r.nama in ('direktorat','admin')
 or (r.nama='pic_balai' and pp.scope_balai_id=p.balai_id
 and (pp.scope_paket_id is null or pp.scope_paket_id=p.paket_id)))
) then
 raise exception 'Paket tidak ditemukan atau tidak boleh diakses' using errcode='P0002';
end if;
select coalesce(jsonb_agg(jsonb_build_object(
 'kasus_temuan',to_jsonb(k),
 'tindakan_perbaikan',coalesce((
   select jsonb_agg(jsonb_build_object(
     'tindakan_perbaikan',to_jsonb(t),
     'uji_ulang',coalesce((
       select jsonb_agg(to_jsonb(uu) order by uu.uji_ulang_id)
       from public.uji_ulang uu where uu.tindakan_id=t.tindakan_id
     ),'[]'::jsonb)
   ) order by t.tindakan_id)
   from public.tindakan_perbaikan t where t.kasus_id=k.kasus_id
 ),'[]'::jsonb),
 'koreksi_data',coalesce((
   select jsonb_agg(jsonb_build_object(
     'koreksi_data',to_jsonb(kd),
     'verifikasi_koreksi',coalesce((
       select jsonb_agg(to_jsonb(vk) order by vk.verif_id)
       from public.verifikasi_koreksi vk where vk.koreksi_id=kd.koreksi_id
     ),'[]'::jsonb)
   ) order by kd.koreksi_id)
   from public.koreksi_data kd
   where kd.kasus_id=k.kasus_id 
 ),'[]'::jsonb),
 'riwayat_status_kasus',coalesce((
   select jsonb_agg(to_jsonb(rs) order by rs.riwayat_id)
   from public.riwayat_status_kasus rs where rs.kasus_id=k.kasus_id
 ),'[]'::jsonb)
) order by k.kasus_id),'[]'::jsonb) into result
from public.kasus_temuan k
where k.paket_id=p_paket_id and exists(select 1 from public.koreksi_data kd where kd.kasus_id=k.kasus_id);
return result;
end
$function$
;

CREATE OR REPLACE FUNCTION public.simpan_uji_coba(p_paket_id integer, p_tim_id integer, p_jenis_survei_id integer, p_alat_id integer, p_ruas_id integer, p_tanggal date, p_panjang_km numeric, p_percobaan_ke integer)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    SELECT app_private.simpan_uji_coba(
        p_paket_id,
        p_tim_id,
        p_jenis_survei_id,
        p_alat_id,
        p_ruas_id,
        p_tanggal,
        p_panjang_km,
        p_percobaan_ke
    );
$function$
;

CREATE OR REPLACE FUNCTION public.simpan_uji_coba_pengukuran(p_paket_id integer, p_uji_coba_id integer, p_seksi_id integer, p_ulangan_ke integer, p_kecepatan_kmh numeric, p_nilai_alat numeric, p_beban_kn numeric, p_rater_personel_id integer)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    SELECT app_private.simpan_uji_coba_pengukuran(
        p_paket_id,
        p_uji_coba_id,
        p_seksi_id,
        p_ulangan_ke,
        p_kecepatan_kmh,
        p_nilai_alat,
        p_beban_kn,
        p_rater_personel_id
    );
$function$
;

CREATE OR REPLACE FUNCTION public.simpan_uji_coba_seksi(p_paket_id integer, p_uji_coba_id integer, p_nama_seksi text, p_sta_awal numeric, p_sta_akhir numeric, p_nilai_referensi numeric, p_kategori_kondisi text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    SELECT app_private.simpan_uji_coba_seksi(
        p_paket_id,
        p_uji_coba_id,
        p_nama_seksi,
        p_sta_awal,
        p_sta_akhir,
        p_nilai_referensi,
        p_kategori_kondisi
    );
$function$
;