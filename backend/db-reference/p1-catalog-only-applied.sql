-- APPLIED to Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-15, migration 20261215125407 p1_admin_infrastructure_catalog,
-- approved by Afeeq. Applied without the BEGIN/COMMIT lines (the migration tool handles the transaction).
-- Read-only catalog for Admin Data Master (ruas, jembatan, lereng, titik).
-- Same two functions as p1-catalog-organization-candidate.sql, WITHOUT its changes to buat_paket_draft*.
-- Those changes read personel.master_active, a column that only p1-manual-master-candidate.sql adds; without it
-- every new package fails with 42703. This file adds no table or column and changes no existing function or row.
-- Rollback: drop function public.p1_admin_infrastructure_catalog(text,integer,text);
--           drop function app_private.p1_admin_infrastructure_catalog(text,integer,text);
BEGIN;
DO $guard$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_proc WHERE proname='p1_admin_infrastructure_catalog') THEN RAISE EXCEPTION 'Katalog P1 sudah terpasang; bandingkan dulu'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION app_private.p1_admin_infrastructure_catalog(p_kind text,p_page integer,p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE rows_data jsonb; skip_rows integer;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.pengguna u JOIN public.pengguna_peran pp USING(pengguna_id) JOIN public.peran r USING(peran_id) WHERE u.auth_user_id=auth.uid() AND NOT coalesce(u.terkunci,false) AND r.nama='admin') THEN
  RAISE EXCEPTION 'Hanya Admin aktif boleh membaca katalog' USING ERRCODE='42501';
 END IF;
 IF p_page IS NULL OR p_page NOT BETWEEN 1 AND 100000 OR p_query IS NULL OR length(p_query)>100 THEN RAISE EXCEPTION 'Filter tidak valid' USING ERRCODE='22023'; END IF;
 skip_rows := (p_page-1)*50;
 CASE p_kind
 WHEN 'ruas' THEN SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'cells',cells) ORDER BY id),'[]'::jsonb) INTO rows_data FROM (SELECT r.ruas_id AS id,jsonb_build_array(r.nomor_ruas,r.nama_ruas,b.nama,r.panjang_km) AS cells FROM public.ruas_jalan r LEFT JOIN public.balai b ON b.balai_id=r.balai_id WHERE p_query='' OR strpos(lower(concat_ws(' ',r.nomor_ruas,r.nama_ruas,b.nama)),lower(p_query))>0 ORDER BY r.ruas_id LIMIT 51 OFFSET skip_rows) s;
 WHEN 'jembatan' THEN SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'cells',cells) ORDER BY id),'[]'::jsonb) INTO rows_data FROM (SELECT j.jembatan_id AS id,jsonb_build_array(j.nomor_jembatan,j.nama,r.nomor_ruas,j.panjang_m) AS cells FROM public.jembatan j LEFT JOIN public.ruas_jalan r ON r.ruas_id=j.ruas_id WHERE p_query='' OR strpos(lower(concat_ws(' ',j.nomor_jembatan,j.nama,r.nomor_ruas)),lower(p_query))>0 ORDER BY j.jembatan_id LIMIT 51 OFFSET skip_rows) s;
 WHEN 'lereng' THEN SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'cells',cells) ORDER BY id),'[]'::jsonb) INTO rows_data FROM (SELECT l.lereng_id AS id,jsonb_build_array(l.kode_lereng,r.nomor_ruas,l.sta_awal,l.sta_akhir) AS cells FROM public.lereng l LEFT JOIN public.ruas_jalan r ON r.ruas_id=l.ruas_id WHERE p_query='' OR strpos(lower(concat_ws(' ',l.kode_lereng,r.nomor_ruas)),lower(p_query))>0 ORDER BY l.lereng_id LIMIT 51 OFFSET skip_rows) s;
 WHEN 'titik' THEN SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'cells',cells) ORDER BY id),'[]'::jsonb) INTO rows_data FROM (SELECT t.lrp_id AS id,jsonb_build_array(t.jenis,r.nomor_ruas,t.chainage,t.tingkat) AS cells FROM public.lrp_titik_referensi t LEFT JOIN public.ruas_jalan r ON r.ruas_id=t.ruas_id WHERE p_query='' OR strpos(lower(concat_ws(' ',t.jenis,r.nomor_ruas,t.tingkat,t.chainage)),lower(p_query))>0 ORDER BY t.lrp_id LIMIT 51 OFFSET skip_rows) s;
 ELSE RAISE EXCEPTION 'Jenis katalog tidak valid' USING ERRCODE='22023'; END CASE;
 RETURN jsonb_build_object('rows',CASE WHEN jsonb_array_length(rows_data)>50 THEN rows_data-50 ELSE rows_data END,'has_more',jsonb_array_length(rows_data)>50);
END;$fn$;
REVOKE ALL ON FUNCTION app_private.p1_admin_infrastructure_catalog(text,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.p1_admin_infrastructure_catalog(text,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.p1_admin_infrastructure_catalog(p_kind text,p_page integer,p_query text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $fn$ SELECT app_private.p1_admin_infrastructure_catalog($1,$2,$3); $fn$;
REVOKE ALL ON FUNCTION public.p1_admin_infrastructure_catalog(text,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.p1_admin_infrastructure_catalog(text,integer,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
