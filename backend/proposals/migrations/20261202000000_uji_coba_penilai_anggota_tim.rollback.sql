-- Rollback 20261202000000_uji_coba_penilai_anggota_tim: definisi terpasang sebelum migrasi
-- (disalin dari pg_get_functiondef pada 2026-12-02).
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
    -- Semak akses Penyedia Jasa terhadap paket
    v_actor := app_private.assert_tahap_kalibrasi(p_paket_id);

    -- Pastikan seksi berada dalam uji coba dan paket yang betul
    PERFORM 1
    FROM public.uji_coba_seksi s
    JOIN public.uji_coba u
      ON u.uji_coba_id = s.uji_coba_id
    WHERE s.seksi_id = p_seksi_id
      AND u.uji_coba_id = p_uji_coba_id
      AND u.paket_id = p_paket_id
      AND u.status = 'DRAFT'
    FOR UPDATE OF u;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Seksi atau uji coba tidak ditemukan dalam paket, atau bukan DRAFT';
    END IF;

    -- Validasi input asas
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

    -- Simpan bacaan
    INSERT INTO public.uji_coba_pengukuran (
        seksi_id,
        ulangan_ke,
        kecepatan_kmh,
        nilai_alat,
        beban_kn,
        rater_personel_id
    )
    VALUES (
        p_seksi_id,
        p_ulangan_ke,
        p_kecepatan_kmh,
        p_nilai_alat,
        p_beban_kn,
        p_rater_personel_id
    )
    RETURNING * INTO v_pengukuran;

    -- Rekod audit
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
        'uji_coba_pengukuran',
        v_pengukuran.pengukuran_id::text,
        'CREATE_UJI_COBA_PENGUKURAN',
        NULL,
        to_jsonb(v_pengukuran)
    );

    RETURN to_jsonb(v_pengukuran);
END;
$function$;
