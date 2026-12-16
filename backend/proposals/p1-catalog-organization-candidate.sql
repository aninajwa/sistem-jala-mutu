-- JANGAN DIPASANG (2026-12-16). Katalog sudah terpasang (20261215125407) dan buat_paket_draft sudah berubah (20261216034327),
-- jadi berkas ini berhenti pada pengecekan baseline. Aturan organisasinya juga memerlukan pengguna.personel_id,
-- yang masih kosong pada semua akun: Penyedia tidak akan bisa membuat paket. Tetapkan organisasi akun lebih dahulu.
-- P1 closure candidate: read-only catalog; not an external API integration.
BEGIN;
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

DO $guard$ BEGIN
IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('app_private.buat_paket_draft_dengan_scope(text,text,integer,integer,integer[])') AND md5(replace(prosrc,chr(13),'')) IN ('0763157171720fa408851fbc54bb9de8','9d53fe42ca625fe8574a98db57510fff')) THEN RAISE EXCEPTION 'P1 closure: buat_paket_draft_dengan_scope baseline berbeda'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('app_private.buat_paket_draft(text,text,integer,integer)') AND md5(replace(prosrc,chr(13),'')) IN ('6c1a3f7b809e1dfce9a50b32039e58bb','fbb0bc72f7ef63691911cd081d67f89f')) THEN RAISE EXCEPTION 'P1 closure: buat_paket_draft baseline berbeda'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION app_private.buat_paket_draft_dengan_scope(p_nama_paket text, p_nomor_kontrak text, p_tahun_anggaran integer, p_balai_id integer, p_jenis_survei_ids integer[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor integer; v_org integer; v_paket public.paket_kontrak; v_ids integer[]; v_surveys jsonb;
begin
  if auth.uid() is null then raise exception 'Login diperlukan' using errcode='42501'; end if;
  select u.pengguna_id into v_actor from public.pengguna u
  where u.auth_user_id=auth.uid() and coalesce(u.terkunci,false)=false
    and exists(select 1 from public.pengguna_peran pp join public.peran r using(peran_id)
               where pp.pengguna_id=u.pengguna_id and r.nama='penyedia_jasa');
  if v_actor is null then raise exception 'Hanya Penyedia Jasa boleh mencipta draft' using errcode='42501'; end if;
  if p_nama_paket is null or length(btrim(p_nama_paket)) not between 1 and 255
     or p_nomor_kontrak is null or length(btrim(p_nomor_kontrak)) not between 1 and 100
     or p_tahun_anggaran is null or p_tahun_anggaran not between 2000 and 2100
     or p_jenis_survei_ids is null or cardinality(p_jenis_survei_ids)=0
     or array_position(p_jenis_survei_ids,null) is not null
     or exists(select 1 from unnest(p_jenis_survei_ids) x where x<1) then
    raise exception 'Data paket atau pilihan jenis survei tidak valid' using errcode='22023';
  end if;
  select array_agg(distinct x order by x) into v_ids from unnest(p_jenis_survei_ids) x;
  if exists(select 1 from unnest(v_ids) x left join public.jenis_survei s on s.jenis_survei_id=x
            where s.jenis_survei_id is null or s.aktif is distinct from true) then
    raise exception 'Jenis survei tidak ditemukan atau tidak aktif' using errcode='22023';
  end if;
  if not exists(select 1 from public.balai b where b.balai_id=p_balai_id and b.aktif is true) then
    raise exception 'Balai tidak ditemukan atau tidak aktif' using errcode='22023';
  end if;
  if not exists(
    select 1 from public.pengguna_peran pp join public.peran r using(peran_id)
    where pp.pengguna_id=v_actor and r.nama='penyedia_jasa'
      and pp.scope_paket_id is null
      and (pp.scope_balai_id is null or pp.scope_balai_id=p_balai_id)
  ) then
    raise exception 'Penugasan Penyedia Jasa tidak mengizinkan pembuatan paket baru pada Balai ini' using errcode='42501';
  end if;
  select p.penyedia_id into v_org from public.pengguna u join public.personel p on p.personel_id=u.personel_id
    where u.pengguna_id=v_actor and p.penyedia_id is not null and p.master_active is distinct from false;
  if v_org is null then raise exception 'Organisasi Penyedia belum ditetapkan pada identitas akun' using errcode='42501'; end if;
  insert into public.paket_kontrak(nama_paket,nomor_kontrak,tahun_anggaran,balai_id,status,created_by,penyedia_id)
  values(btrim(p_nama_paket),btrim(p_nomor_kontrak),p_tahun_anggaran,p_balai_id,'DRAFT',v_actor,v_org)
  returning * into v_paket;
  insert into public.paket_survei_kontrak_versi(paket_id,versi,diubah_oleh)
  values(v_paket.paket_id,1,v_actor);
  insert into public.paket_survei_kontrak(paket_id,jenis_survei_id)
  select v_paket.paket_id,x from unnest(v_ids) x;
  select coalesce(jsonb_agg(jsonb_build_object('jenis_survei_id',s.jenis_survei_id,
      'kode',s.kode,'nama',s.nama,'aktif',s.aktif) order by s.jenis_survei_id),'[]'::jsonb)
    into v_surveys from public.jenis_survei s where s.jenis_survei_id=any(v_ids);
  insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu)
  values(v_actor,'paket_kontrak',v_paket.paket_id::text,'CREATE_DRAFT_WITH_DECLARED_SURVEY_SCOPE',
    jsonb_build_object('paket',to_jsonb(v_paket),'versi_scope',1,'surveys',v_surveys),localtimestamp);
  return jsonb_build_object('paket_id',v_paket.paket_id,'nama_paket',v_paket.nama_paket,
    'status',v_paket.status,'declared_survey_scope',
    jsonb_build_object('paket_id',v_paket.paket_id,'state','defined','version',1,'surveys',v_surveys));
end;
$function$;

CREATE OR REPLACE FUNCTION app_private.buat_paket_draft(p_nama_paket text, p_nomor_kontrak text, p_tahun_anggaran integer, p_balai_id integer)
 RETURNS paket_kontrak
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor_id integer; v_org integer; paket public.paket_kontrak;
begin
 if auth.uid() is null then raise exception 'Login diperlukan' using errcode='42501'; end if;
 select p.pengguna_id into actor_id from public.pengguna p where p.auth_user_id=auth.uid() and not coalesce(p.terkunci,false)
 and exists (select 1 from public.pengguna_peran pp join public.peran r on r.peran_id=pp.peran_id where pp.pengguna_id=p.pengguna_id and r.nama='penyedia_jasa');
 if actor_id is null then raise exception 'Hanya Penyedia Jasa boleh mencipta draft' using errcode='42501'; end if;
 if p_nama_paket is null or length(btrim(p_nama_paket)) not between 1 and 255
 or p_nomor_kontrak is null or length(btrim(p_nomor_kontrak)) not between 1 and 100
 or p_tahun_anggaran is null or p_tahun_anggaran not between 2000 and 2100 then
 raise exception 'Nama, nomor kontrak dan tahun anggaran tidak valid' using errcode='22023'; end if;
 if not exists (select 1 from public.balai b where b.balai_id=p_balai_id and b.aktif is true) then
 raise exception 'Balai tidak ditemukan atau tidak aktif' using errcode='22023'; end if;
 if not exists(select 1 from public.pengguna_peran pp join public.peran r using(peran_id) where pp.pengguna_id=actor_id and r.nama='penyedia_jasa' and pp.scope_paket_id is null and (pp.scope_balai_id is null or pp.scope_balai_id=p_balai_id)) then raise exception 'Penugasan Penyedia tidak mengizinkan pembuatan paket' using errcode='42501'; end if;
 select p.penyedia_id into v_org from public.pengguna u join public.personel p on p.personel_id=u.personel_id where u.pengguna_id=actor_id and p.penyedia_id is not null and p.master_active is distinct from false;
 if v_org is null then raise exception 'Organisasi Penyedia belum ditetapkan pada identitas akun' using errcode='42501'; end if;
 insert into public.paket_kontrak(nama_paket,nomor_kontrak,tahun_anggaran,balai_id,status,created_by,penyedia_id)
 values (btrim(p_nama_paket),btrim(p_nomor_kontrak),p_tahun_anggaran,p_balai_id,'DRAFT',actor_id,v_org) returning * into paket;
 insert into public.audit_trail(pengguna_id,tabel,record_id,aksi,nilai_baru,waktu)
 values (actor_id,'paket_kontrak',paket.paket_id::text,'CREATE_DRAFT',to_jsonb(paket),localtimestamp);
 return paket;
end $function$;
COMMIT;
