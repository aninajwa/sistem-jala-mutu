-- R28 Admin "Jejak Aktivitas". Applied version: db-reference/20261204230000-admin-jejak-aktivitas-r28-applied.sql.
-- Adds the actor's username (no email, no auth id) and labels for the R28 stage tables and actions.
-- The return type changes (trail_id text, username), so the old function is dropped first.
-- `trail_id` is returned as decimal text: PostgreSQL bigint can exceed the exact
-- integer range of JavaScript Number, and PostgREST JSON numbers would lose precision.
-- `waktu` is timestamp without time zone. The API serializes it unchanged as a timezone-free local timestamp string; no UTC/browser timezone interpretation is implied.
-- The output contains only a small allowlist of event metadata/categories.
-- It never returns record_id, ip_address, auth IDs, nilai_lama, nilai_baru,
-- credentials, or raw JSON. Existing audit_trail RLS/grants are not altered.

begin;

-- Installation must run with the trusted postgres role because the definer
-- function is intentionally owned by postgres and reads through its privileges.
do $installer_check$
begin
  if current_user <> 'postgres' then
    raise exception 'Install this proposal as the trusted postgres role';
  end if;
end;
$installer_check$;

drop function if exists public.admin_daftar_jejak_aktivitas(integer, integer, text);

create or replace function public.admin_daftar_jejak_aktivitas(
  p_page integer,
  p_page_size integer,
  p_search text
)
returns table (
  trail_id text,
  waktu timestamp without time zone,
  pengguna_id integer,
  tabel text,
  aksi text,
  ringkasan text,
  username text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_search text;
  v_pattern text;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.pengguna as caller
    join public.pengguna_peran as assignment
      on assignment.pengguna_id = caller.pengguna_id
    join public.peran as role_catalog
      on role_catalog.peran_id = assignment.peran_id
    where caller.auth_user_id = auth.uid()
      and not coalesce(caller.terkunci, false)
      and role_catalog.nama = 'admin'
  ) then
    raise exception 'Hanya Admin aktif boleh membaca jejak aktivitas'
      using errcode = '42501';
  end if;

  if p_page is null or p_page < 1 or p_page > 1000000
     or p_page_size is null or p_page_size < 1 or p_page_size > 100 then
    raise exception 'Parameter halaman tidak valid' using errcode = '22023';
  end if;
  if (p_page::bigint - 1) * p_page_size::bigint > 2147483647 then
    raise exception 'Offset halaman tidak valid' using errcode = '22023';
  end if;

  v_search := nullif(btrim(p_search), '');
  if length(v_search) > 100 then
    raise exception 'Pencarian tidak valid' using errcode = '22023';
  end if;
  if v_search is not null then
    v_pattern := '%' || replace(replace(replace(v_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
  end if;

  return query
    with safe_events as (
      select
        event.trail_id::bigint as trail_id,
        event.waktu as waktu,
        event.pengguna_id::integer as pengguna_id,
        actor.username::text as username,
        case event.tabel::text
          when 'pengguna' then 'Pengguna'
          when 'pengguna_peran' then 'Penugasan peran'
          when 'paket_kontrak' then 'Paket kontrak'
          when 'penyedia_jasa' then 'Penyedia jasa'
          when 'tim_survei' then 'Tim survei'
          when 'alat_survei' then 'Alat survei'
          when 'penugasan_alat' then 'Penugasan alat'
          when 'kalibrasi_alat' then 'Kalibrasi alat'
          when 'personel' then 'Personel'
          when 'anggota_tim' then 'Keanggotaan tim'
          when 'kualifikasi_personel' then 'Kualifikasi personel'
          when 'checklist_pengisian' then 'Checklist persiapan'
          when 'dokumen' then 'Dokumen'
          when 'dokumen_versi' then 'Versi dokumen'
          when 'ruas_jalan' then 'Ruas jalan'
          when 'lokasi_pekerjaan' then 'Lokasi pekerjaan'
          when 'paket_survei_kontrak' then 'Lingkup survei paket'
          when 'stage1_r28_survei' then 'Tahap 1 kalibrasi'
          when 'stage1_r28_review' then 'Tahap 1 kalibrasi'
          when 'stage1_pic_konfirmasi' then 'Tahap 1 kalibrasi'
          when 'uji_coba' then 'Uji coba alat'
          when 'uji_coba_seksi' then 'Uji coba alat'
          when 'uji_coba_pengukuran' then 'Uji coba alat'
          when 'stage2_r28_produksi' then 'Tahap 2 validasi produksi'
          when 'stage2_r28_pengajuan' then 'Tahap 2 validasi produksi'
          when 'sesi_survei' then 'Tahap 3A survei harian'
          when 'stage3b_r28_jadwal' then 'Tahap 3B verval 14 hari'
          when 'stage3b_r28_periode' then 'Tahap 3B verval 14 hari'
          when 'validasi_lrs' then 'Tahap 4 gerbang RNI/LRS'
          when 'stage4_r28_penyerahan' then 'Tahap 4 penyerahan data'
          when 'stage5_r28_audit' then 'Tahap 5 audit'
          when 'stage6_r28_penerimaan' then 'Tahap 6 penerimaan'
          when 'catatan_konteks' then 'Catatan Direktorat'
          else 'Data aplikasi lain'
        end as tabel,
        case event.aksi::text
          when 'CREATE_PROVIDER' then 'Buat penyedia'
          when 'LINK_PROVIDER' then 'Tautkan penyedia'
          when 'CREATE_SURVEY_TEAM' then 'Buat tim survei'
          when 'CREATE_EQUIPMENT' then 'Buat alat survei'
          when 'ASSIGN_EQUIPMENT' then 'Tugaskan alat survei'
          when 'CREATE_CALIBRATION_DRAFT' then 'Buat draf kalibrasi'
          when 'UPDATE_CALIBRATION_DRAFT' then 'Ubah draf kalibrasi'
          when 'UPLOAD_CALIBRATION_CERTIFICATE' then 'Unggah sertifikat kalibrasi'
          when 'CREATE_PERSONNEL' then 'Buat data personel'
          when 'ASSIGN_PERSONNEL' then 'Tugaskan personel'
          when 'CREATE_PERSONNEL_QUALIFICATION' then 'Buat kualifikasi personel'
          when 'SAVE_DRAFT' then 'Simpan draf checklist'
          when 'SUBMIT_PREPARATION' then 'Ajukan persiapan'
          when 'REVIEW_PREPARATION' then 'Tinjau persiapan'
          when 'LINK_EVIDENCE' then 'Tautkan bukti'
          when 'UNLINK_EVIDENCE' then 'Lepaskan bukti'
          when 'VERSION_EVIDENCE' then 'Versikan bukti'
          when 'UPLOAD_DOCUMENT' then 'Unggah dokumen'
          when 'UPLOAD_DOCUMENT_VERSION' then 'Unggah versi dokumen'
          when 'CREATE_DRAFT' then 'Buat draf paket'
          when 'CREATE_DRAFT_WITH_DECLARED_SURVEY_SCOPE' then 'Buat draf paket'
          when 'UPDATE_DRAFT' then 'Ubah draf paket'
          when 'ASSIGN_PACKAGE_ROAD' then 'Tetapkan ruas paket'
          when 'CREATE_RUAS_JALAN' then 'Buat ruas jalan'
          when 'UPLOAD_QUALIFICATION_EVIDENCE' then 'Unggah bukti kualifikasi'
          when 'SAVE_STAGE1_IRI_DRAFT' then 'Simpan draf kalibrasi IRI'
          when 'CREATE_R28_ASSIGNMENT' then 'Catat kalibrasi alat'
          when 'UPDATE_R28_ASSIGNMENT' then 'Ubah kalibrasi alat'
          when 'SIMPAN_CHECKLIST_KALIBRASI_R28' then 'Simpan checklist kalibrasi'
          when 'AJUKAN_KONFIRMASI_KALIBRASI_TAHAP1' then 'Ajukan kalibrasi'
          when 'REVIEW_KONFIRMASI_KALIBRASI_TAHAP1' then 'Review kalibrasi'
          when 'SIMPAN_REVIEW_KALIBRASI_R28' then 'Simpan review kalibrasi'
          when 'TANGGAPI_REVIEW_KALIBRASI_R28' then 'Tanggapi review kalibrasi'
          when 'CREATE_UJI_COBA_DRAFT' then 'Buat draf uji coba'
          when 'CREATE_UJI_COBA_SEKSI' then 'Catat seksi uji coba'
          when 'CREATE_UJI_COBA_PENGUKURAN' then 'Catat pengukuran uji coba'
          when 'SAVE_EVALUASI_UJI_COBA' then 'Simpan evaluasi uji coba'
          when 'SUBMIT_UJI_COBA' then 'Ajukan uji coba'
          when 'REVIEW_UJI_COBA' then 'Review uji coba'
          when 'SIMPAN_PRODUKSI_R28' then 'Simpan data produksi'
          when 'CATAT_PRODUKSI_R28' then 'Catat produksi'
          when 'AJUKAN_PRODUKSI_R28' then 'Ajukan validasi produksi'
          when 'REVIEW_PRODUKSI_R28' then 'Review validasi produksi'
          when 'RESET_PRODUKSI_R28' then 'Atur ulang validasi produksi'
          when 'BUAT_HARIAN_R28' then 'Buat survei harian'
          when 'UBAH_HARIAN_R28' then 'Ubah survei harian'
          when 'JADWAL_VERVAL_R28' then 'Atur jadwal verval'
          when 'SIMPAN_VERVAL_R28' then 'Simpan verval'
          when 'AJUKAN_VERVAL_R28' then 'Ajukan verval'
          when 'BA_VERVAL_R28' then 'Catat BA verval'
          when 'CREATE' then 'Buat data'
          when 'UPDATE' then 'Ubah data'
          when 'SIMPAN_PENYERAHAN_R28' then 'Simpan penyerahan data'
          when 'REVIEW_BERTAHAP_R28' then 'Review bertahap'
          when 'SIMPAN_AUDIT_R28' then 'Simpan audit'
          when 'TANDAI_AUDIT_R28' then 'Tandai audit'
          when 'TANGGAPAN_KLARIFIKASI_R28' then 'Tanggapi klarifikasi audit'
          when 'PENERIMAAN_PENYEDIA_R28' then 'Simpan penerimaan Penyedia'
          when 'PENERIMAAN_PIC_R28' then 'Simpan penerimaan PIC'
          when 'CATATAN_TULIS' then 'Tulis catatan'
          when 'CATATAN_UBAH' then 'Ubah catatan'
          when 'CATATAN_TARIK' then 'Tarik catatan'
          when 'ASSIGN_ROLE' then 'Tetapkan peran'
          when 'CHANGE_ROLE_SCOPE' then 'Ubah cakupan peran'
          when 'REVOKE_ROLE' then 'Cabut peran'
          else 'Aktivitas lain'
        end as aksi
      from public.audit_trail as event
      left join public.pengguna as actor on actor.pengguna_id = event.pengguna_id
    )
    select
      safe_events.trail_id::text,
      safe_events.waktu,
      safe_events.pengguna_id,
      safe_events.tabel,
      safe_events.aksi,
      'Aktivitas ' || lower(safe_events.aksi) || ' pada ' || lower(safe_events.tabel),
      safe_events.username
    from safe_events
    where v_search is null
      or safe_events.pengguna_id::text ilike v_pattern escape E'\\'
      or safe_events.tabel ilike v_pattern escape E'\\'
      or safe_events.aksi ilike v_pattern escape E'\\'
      or safe_events.username ilike v_pattern escape E'\\'
    order by safe_events.waktu desc nulls last, safe_events.trail_id desc
    limit p_page_size
    offset ((p_page::bigint - 1) * p_page_size::bigint);
end;
$function$;

alter function public.admin_daftar_jejak_aktivitas(integer, integer, text) owner to postgres;
revoke all on function public.admin_daftar_jejak_aktivitas(integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.admin_daftar_jejak_aktivitas(integer, integer, text)
  to authenticated;

commit;
