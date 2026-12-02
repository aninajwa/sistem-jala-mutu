-- DIPASANG di Jala-Mutu 2026-12-02 (salinan di backend/db-reference/*-applied.sql).
--
-- simpan_uji_coba_pengukuran menerima rater_personel_id APA PUN, termasuk personel yang
-- bukan anggota tim paket (atau milik penyedia lain). Migrasi ini menolaknya.
-- Penilai tetap opsional (NULL boleh). Selain satu cek baru (ditandai), isi fungsi sama
-- dengan yang terpasang pada 2026-12-02.
--
-- Data hari ini: 6 bacaan, 1 dengan penilai, 0 penilai di luar tim paket.
-- Rollback: 20261202000000_uji_coba_penilai_anggota_tim.rollback.sql

create or replace function app_private.simpan_uji_coba_pengukuran(p_paket_id integer, p_uji_coba_id integer, p_seksi_id integer, p_ulangan_ke integer, p_kecepatan_kmh numeric, p_nilai_alat numeric, p_beban_kn numeric, p_rater_personel_id integer)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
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
$function$;
