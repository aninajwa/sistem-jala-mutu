-- SUDAH DIPASANG di Supabase Jala-Mutu 2026-12-16, migrasi 20261216082125. Jangan dijalankan lagi.
-- Migrasinya memakai bentuk ringkas dengan penjaga md5; isi kedua fungsi yang dihasilkan sama persis dengan berkas ini.
-- P1 INTERNAL candidate only; install BEFORE p1-manual-master-candidate.sql on a disposable DB.
-- Remove ONLY the 3 P1 administrative metadata keys; preserve every old field and ordering.
-- Exact body guard refuses live drift; do not overwrite unreviewed installed functions.
-- Existing review hashes and snapshots are NOT updated. Linked manual metadata remains locked.
-- If schema already drifted or approvals written during unpatched V2, review separately.

do $guard$
declare oid_target regprocedure := to_regprocedure('app_private.hash_stage1_r28(integer,integer)'); body text; def text;
begin
 if oid_target is null then raise exception 'P1: missing function hash_stage1_r28'; end if;
 select prosrc into body from pg_catalog.pg_proc where oid=oid_target;
 if btrim(replace(body,chr(13),'')) = btrim(replace($new$
  select md5(
    coalesce((
      select jsonb_agg(to_jsonb(k) || jsonb_build_object('alat', (to_jsonb(a) - ARRAY['master_origin','master_active','master_version']::text[]), 'pj', (
        select (to_jsonb(pe) - ARRAY['master_origin','master_active','master_version']::text[]) from public.anggota_tim m join public.personel pe on pe.personel_id = m.personel_id
        where m.anggota_id = k.penanggung_jawab_anggota_id)) order by k.kalibrasi_id)
      from public.kalibrasi_alat k join public.alat_survei a on a.alat_id = k.alat_id
      where k.paket_id = p_paket_id and a.jenis_survei_id = p_jenis_survei_id
    ), '[]'::jsonb)::text
    || coalesce((
      select jsonb_build_object('jawaban', s.jawaban_form, 'selesai', s.checklist_selesai)
      from public.stage1_r28_survei s where s.paket_id = p_paket_id and s.jenis_survei_id = p_jenis_survei_id
    ), 'null'::jsonb)::text
  );
$new$,chr(13),'')) then return; end if;
 if btrim(replace(body,chr(13),'')) is distinct from btrim(replace($old$
  select md5(
    coalesce((
      select jsonb_agg(to_jsonb(k) || jsonb_build_object('alat', to_jsonb(a), 'pj', (
        select to_jsonb(pe) from public.anggota_tim m join public.personel pe on pe.personel_id = m.personel_id
        where m.anggota_id = k.penanggung_jawab_anggota_id)) order by k.kalibrasi_id)
      from public.kalibrasi_alat k join public.alat_survei a on a.alat_id = k.alat_id
      where k.paket_id = p_paket_id and a.jenis_survei_id = p_jenis_survei_id
    ), '[]'::jsonb)::text
    || coalesce((
      select jsonb_build_object('jawaban', s.jawaban_form, 'selesai', s.checklist_selesai)
      from public.stage1_r28_survei s where s.paket_id = p_paket_id and s.jenis_survei_id = p_jenis_survei_id
    ), 'null'::jsonb)::text
  );
$old$,chr(13),'')) then
   raise exception 'P1: hash_stage1_r28 differs from reviewed baseline; stop and reconcile before installing';
 end if;
 def := pg_get_functiondef(oid_target);
 -- Replace only exact reviewed body, retaining signature, ownership and privileges.
 if strpos(def,body)=0 then raise exception 'P1: cannot locate exact function body'; end if;
 execute replace(def,body,$new$
  select md5(
    coalesce((
      select jsonb_agg(to_jsonb(k) || jsonb_build_object('alat', (to_jsonb(a) - ARRAY['master_origin','master_active','master_version']::text[]), 'pj', (
        select (to_jsonb(pe) - ARRAY['master_origin','master_active','master_version']::text[]) from public.anggota_tim m join public.personel pe on pe.personel_id = m.personel_id
        where m.anggota_id = k.penanggung_jawab_anggota_id)) order by k.kalibrasi_id)
      from public.kalibrasi_alat k join public.alat_survei a on a.alat_id = k.alat_id
      where k.paket_id = p_paket_id and a.jenis_survei_id = p_jenis_survei_id
    ), '[]'::jsonb)::text
    || coalesce((
      select jsonb_build_object('jawaban', s.jawaban_form, 'selesai', s.checklist_selesai)
      from public.stage1_r28_survei s where s.paket_id = p_paket_id and s.jenis_survei_id = p_jenis_survei_id
    ), 'null'::jsonb)::text
  );
$new$);
end $guard$;

do $guard$
declare oid_target regprocedure := to_regprocedure('app_private.snapshot_stage1_calibration(integer)'); body text; def text;
begin
 if oid_target is null then raise exception 'P1: missing function snapshot_stage1_calibration'; end if;
 select prosrc into body from pg_catalog.pg_proc where oid=oid_target;
 if btrim(replace(body,chr(13),'')) = btrim(replace($new$
  select jsonb_build_object(
    'paket_id', p_paket_id,
    'declared_scope_version', coalesce((
      select v.versi from public.paket_survei_kontrak_versi v
      where v.paket_id = p_paket_id
    ), 0),
    'blockers', case
      when not exists (
        select 1 from public.paket_survei_kontrak ps
        where ps.paket_id = p_paket_id
      ) then jsonb_build_array('DECLARED_SCOPE_UNSET')
      when not exists (
        select 1 from public.paket_survei_kontrak_versi v
        where v.paket_id = p_paket_id and v.versi > 0
      ) then jsonb_build_array('DECLARED_SCOPE_VERSION_MISSING')
      when exists (
        select 1
        from public.paket_survei_kontrak ps
        left join public.jenis_survei s on s.jenis_survei_id = ps.jenis_survei_id
        where ps.paket_id = p_paket_id and coalesce(s.aktif, false) is not true
      ) then jsonb_build_array('DECLARED_SURVEY_INACTIVE')
      else '[]'::jsonb
    end,
    'applicable_surveys', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'jenis_survei', jsonb_build_object(
            'jenis_survei_id', s.jenis_survei_id, 'kode', s.kode, 'nama', s.nama,
            'aktif', s.aktif
          ),
          'locations', coalesce((
            select jsonb_agg(to_jsonb(l) order by l.lokasi_id)
            from public.lokasi_pekerjaan l
            where l.paket_id = p_paket_id and l.jenis_survei_id = s.jenis_survei_id
          ), '[]'::jsonb),
          'teams', coalesce((
            select jsonb_agg(to_jsonb(t) order by t.tim_id)
            from public.tim_survei t
            where t.paket_id = p_paket_id and t.jenis_survei_id = s.jenis_survei_id
          ), '[]'::jsonb)
        ) order by s.jenis_survei_id
      )
      from public.paket_survei_kontrak ps
      join public.jenis_survei s on s.jenis_survei_id = ps.jenis_survei_id
      where ps.paket_id = p_paket_id
    ), '[]'::jsonb),
    'equipment_assignments', coalesce((
      select jsonb_agg(
        jsonb_build_object('assignment', to_jsonb(pa), 'equipment', (to_jsonb(a) - ARRAY['master_origin','master_active','master_version']::text[]), 'team', to_jsonb(t))
        order by t.tim_id, pa.penugasan_id
      )
      from public.penugasan_alat pa
      join public.tim_survei t on t.tim_id = pa.tim_id and t.paket_id = p_paket_id
      join public.paket_survei_kontrak ps
        on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
      join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
      join public.alat_survei a on a.alat_id = pa.alat_id
    ), '[]'::jsonb),
    'calibration_records', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'record', to_jsonb(k),
          'equipment', (to_jsonb(a) - ARRAY['master_origin','master_active','master_version']::text[]),
          'document', case when d.dokumen_id is null then null else jsonb_build_object(
            'dokumen_id', d.dokumen_id, 'judul', d.judul, 'status', d.status,
            'versi_aktif', d.versi_aktif,
            'file_version', (
              select jsonb_build_object(
                'versi_ke', dv.versi_ke, 'hash_file', dv.hash_file,
                'ukuran_byte', dv.ukuran_byte, 'nama_file', dv.nama_file, 'mime_type', dv.mime_type
              )
              from public.dokumen_versi dv
              where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
            )
          ) end
        ) order by k.kalibrasi_id
      )
      from public.kalibrasi_alat k
      join public.alat_survei a on a.alat_id = k.alat_id
      left join public.dokumen d on d.dokumen_id = k.dokumen_id and d.paket_id = p_paket_id
      where k.paket_id = p_paket_id
        and exists (
          select 1 from public.penugasan_alat pa
          join public.tim_survei t on t.tim_id = pa.tim_id and t.paket_id = p_paket_id
          join public.paket_survei_kontrak ps
            on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
          where pa.alat_id = k.alat_id
        )
    ), '[]'::jsonb),
    'team_members_and_qualifications', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'membership', to_jsonb(m),
          'personnel', (to_jsonb(pe) - ARRAY['master_origin','master_active','master_version']::text[]),
          'qualifications', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'record', to_jsonb(q),
                'document', case when d.dokumen_id is null then null else jsonb_build_object(
                  'dokumen_id', d.dokumen_id, 'judul', d.judul, 'status', d.status,
                  'versi_aktif', d.versi_aktif,
                  'file_version', (
                    select jsonb_build_object(
                      'versi_ke', dv.versi_ke, 'hash_file', dv.hash_file,
                      'ukuran_byte', dv.ukuran_byte, 'nama_file', dv.nama_file, 'mime_type', dv.mime_type
                    )
                    from public.dokumen_versi dv
                    where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
                  )
                ) end
              ) order by q.kualifikasi_id
            )
            from public.kualifikasi_personel q
            left join public.dokumen d on d.dokumen_id = q.dokumen_id and d.paket_id = p_paket_id
            where q.personel_id = pe.personel_id
          ), '[]'::jsonb)
        ) order by t.tim_id, m.anggota_id
      )
      from public.anggota_tim m
      join public.tim_survei t on t.tim_id = m.tim_id and t.paket_id = p_paket_id
      join public.paket_survei_kontrak ps
        on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
      join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
      join public.personel pe on pe.personel_id = m.personel_id
    ), '[]'::jsonb),
    'rater_calibrations', coalesce((
      select jsonb_agg(to_jsonb(kr) order by kr.kal_rater_id)
      from public.kalibrasi_rater kr
      where exists (
        select 1
        from public.anggota_tim m
        join public.tim_survei t on t.tim_id = m.tim_id and t.paket_id = p_paket_id
        join public.paket_survei_kontrak ps
          on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
        join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
        where m.personel_id = kr.personel_id and t.jenis_survei_id = kr.jenis_survei_id
      )
    ), '[]'::jsonb),
    'calibration_checklists', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'filling', to_jsonb(q),
          'template', jsonb_build_object(
            'template_id', t.template_id, 'jenis_survei_id', t.jenis_survei_id,
            'jenis', t.jenis, 'no_dokumen', t.no_dokumen, 'revisi', t.revisi,
            'source_sha256', t.source_sha256, 'approval_state', t.approval_state
          ),
          'answers', coalesce((
            select jsonb_agg(jsonb_build_object(
              'answer', to_jsonb(j),
              'document', case when d.dokumen_id is null then null else jsonb_build_object(
                'dokumen_id', d.dokumen_id, 'versi_aktif', d.versi_aktif, 'status', d.status,
                'file_version', (
                  select jsonb_build_object('versi_ke', dv.versi_ke, 'hash_file', dv.hash_file, 'nama_file', dv.nama_file)
                  from public.dokumen_versi dv
                  where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
                )
              ) end
            ) order by i.urutan, i.item_id)
            from public.checklist_jawaban j
            join public.checklist_item i on i.item_id = j.item_id
            left join public.dokumen d on d.dokumen_id = j.bukti_dokumen_id and d.paket_id = p_paket_id
            where j.pengisian_id = q.pengisian_id
          ), '[]'::jsonb)
        ) order by q.pengisian_id
      )
      from public.checklist_pengisian q
      join public.checklist_template t on t.template_id = q.template_id
      where q.paket_id = p_paket_id
        and t.jenis_survei_id in (
          select ps.jenis_survei_id from public.paket_survei_kontrak ps
          where ps.paket_id = p_paket_id
        )
        and coalesce(t.jenis, '') ilike '%KALIBRASI%'
    ), '[]'::jsonb)
  );
$new$,chr(13),'')) then return; end if;
 if btrim(replace(body,chr(13),'')) is distinct from btrim(replace($old$
  select jsonb_build_object(
    'paket_id', p_paket_id,
    'declared_scope_version', coalesce((
      select v.versi from public.paket_survei_kontrak_versi v
      where v.paket_id = p_paket_id
    ), 0),
    'blockers', case
      when not exists (
        select 1 from public.paket_survei_kontrak ps
        where ps.paket_id = p_paket_id
      ) then jsonb_build_array('DECLARED_SCOPE_UNSET')
      when not exists (
        select 1 from public.paket_survei_kontrak_versi v
        where v.paket_id = p_paket_id and v.versi > 0
      ) then jsonb_build_array('DECLARED_SCOPE_VERSION_MISSING')
      when exists (
        select 1
        from public.paket_survei_kontrak ps
        left join public.jenis_survei s on s.jenis_survei_id = ps.jenis_survei_id
        where ps.paket_id = p_paket_id and coalesce(s.aktif, false) is not true
      ) then jsonb_build_array('DECLARED_SURVEY_INACTIVE')
      else '[]'::jsonb
    end,
    'applicable_surveys', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'jenis_survei', jsonb_build_object(
            'jenis_survei_id', s.jenis_survei_id, 'kode', s.kode, 'nama', s.nama,
            'aktif', s.aktif
          ),
          'locations', coalesce((
            select jsonb_agg(to_jsonb(l) order by l.lokasi_id)
            from public.lokasi_pekerjaan l
            where l.paket_id = p_paket_id and l.jenis_survei_id = s.jenis_survei_id
          ), '[]'::jsonb),
          'teams', coalesce((
            select jsonb_agg(to_jsonb(t) order by t.tim_id)
            from public.tim_survei t
            where t.paket_id = p_paket_id and t.jenis_survei_id = s.jenis_survei_id
          ), '[]'::jsonb)
        ) order by s.jenis_survei_id
      )
      from public.paket_survei_kontrak ps
      join public.jenis_survei s on s.jenis_survei_id = ps.jenis_survei_id
      where ps.paket_id = p_paket_id
    ), '[]'::jsonb),
    'equipment_assignments', coalesce((
      select jsonb_agg(
        jsonb_build_object('assignment', to_jsonb(pa), 'equipment', to_jsonb(a), 'team', to_jsonb(t))
        order by t.tim_id, pa.penugasan_id
      )
      from public.penugasan_alat pa
      join public.tim_survei t on t.tim_id = pa.tim_id and t.paket_id = p_paket_id
      join public.paket_survei_kontrak ps
        on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
      join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
      join public.alat_survei a on a.alat_id = pa.alat_id
    ), '[]'::jsonb),
    'calibration_records', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'record', to_jsonb(k),
          'equipment', to_jsonb(a),
          'document', case when d.dokumen_id is null then null else jsonb_build_object(
            'dokumen_id', d.dokumen_id, 'judul', d.judul, 'status', d.status,
            'versi_aktif', d.versi_aktif,
            'file_version', (
              select jsonb_build_object(
                'versi_ke', dv.versi_ke, 'hash_file', dv.hash_file,
                'ukuran_byte', dv.ukuran_byte, 'nama_file', dv.nama_file, 'mime_type', dv.mime_type
              )
              from public.dokumen_versi dv
              where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
            )
          ) end
        ) order by k.kalibrasi_id
      )
      from public.kalibrasi_alat k
      join public.alat_survei a on a.alat_id = k.alat_id
      left join public.dokumen d on d.dokumen_id = k.dokumen_id and d.paket_id = p_paket_id
      where k.paket_id = p_paket_id
        and exists (
          select 1 from public.penugasan_alat pa
          join public.tim_survei t on t.tim_id = pa.tim_id and t.paket_id = p_paket_id
          join public.paket_survei_kontrak ps
            on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
          where pa.alat_id = k.alat_id
        )
    ), '[]'::jsonb),
    'team_members_and_qualifications', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'membership', to_jsonb(m),
          'personnel', to_jsonb(pe),
          'qualifications', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'record', to_jsonb(q),
                'document', case when d.dokumen_id is null then null else jsonb_build_object(
                  'dokumen_id', d.dokumen_id, 'judul', d.judul, 'status', d.status,
                  'versi_aktif', d.versi_aktif,
                  'file_version', (
                    select jsonb_build_object(
                      'versi_ke', dv.versi_ke, 'hash_file', dv.hash_file,
                      'ukuran_byte', dv.ukuran_byte, 'nama_file', dv.nama_file, 'mime_type', dv.mime_type
                    )
                    from public.dokumen_versi dv
                    where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
                  )
                ) end
              ) order by q.kualifikasi_id
            )
            from public.kualifikasi_personel q
            left join public.dokumen d on d.dokumen_id = q.dokumen_id and d.paket_id = p_paket_id
            where q.personel_id = pe.personel_id
          ), '[]'::jsonb)
        ) order by t.tim_id, m.anggota_id
      )
      from public.anggota_tim m
      join public.tim_survei t on t.tim_id = m.tim_id and t.paket_id = p_paket_id
      join public.paket_survei_kontrak ps
        on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
      join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
      join public.personel pe on pe.personel_id = m.personel_id
    ), '[]'::jsonb),
    'rater_calibrations', coalesce((
      select jsonb_agg(to_jsonb(kr) order by kr.kal_rater_id)
      from public.kalibrasi_rater kr
      where exists (
        select 1
        from public.anggota_tim m
        join public.tim_survei t on t.tim_id = m.tim_id and t.paket_id = p_paket_id
        join public.paket_survei_kontrak ps
          on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
        join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
        where m.personel_id = kr.personel_id and t.jenis_survei_id = kr.jenis_survei_id
      )
    ), '[]'::jsonb),
    'calibration_checklists', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'filling', to_jsonb(q),
          'template', jsonb_build_object(
            'template_id', t.template_id, 'jenis_survei_id', t.jenis_survei_id,
            'jenis', t.jenis, 'no_dokumen', t.no_dokumen, 'revisi', t.revisi,
            'source_sha256', t.source_sha256, 'approval_state', t.approval_state
          ),
          'answers', coalesce((
            select jsonb_agg(jsonb_build_object(
              'answer', to_jsonb(j),
              'document', case when d.dokumen_id is null then null else jsonb_build_object(
                'dokumen_id', d.dokumen_id, 'versi_aktif', d.versi_aktif, 'status', d.status,
                'file_version', (
                  select jsonb_build_object('versi_ke', dv.versi_ke, 'hash_file', dv.hash_file, 'nama_file', dv.nama_file)
                  from public.dokumen_versi dv
                  where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
                )
              ) end
            ) order by i.urutan, i.item_id)
            from public.checklist_jawaban j
            join public.checklist_item i on i.item_id = j.item_id
            left join public.dokumen d on d.dokumen_id = j.bukti_dokumen_id and d.paket_id = p_paket_id
            where j.pengisian_id = q.pengisian_id
          ), '[]'::jsonb)
        ) order by q.pengisian_id
      )
      from public.checklist_pengisian q
      join public.checklist_template t on t.template_id = q.template_id
      where q.paket_id = p_paket_id
        and t.jenis_survei_id in (
          select ps.jenis_survei_id from public.paket_survei_kontrak ps
          where ps.paket_id = p_paket_id
        )
        and coalesce(t.jenis, '') ilike '%KALIBRASI%'
    ), '[]'::jsonb)
  );
$old$,chr(13),'')) then
   raise exception 'P1: snapshot_stage1_calibration differs from reviewed baseline; stop and reconcile before installing';
 end if;
 def := pg_get_functiondef(oid_target);
 -- Replace only exact reviewed body, retaining signature, ownership and privileges.
 if strpos(def,body)=0 then raise exception 'P1: cannot locate exact function body'; end if;
 execute replace(def,body,$new$
  select jsonb_build_object(
    'paket_id', p_paket_id,
    'declared_scope_version', coalesce((
      select v.versi from public.paket_survei_kontrak_versi v
      where v.paket_id = p_paket_id
    ), 0),
    'blockers', case
      when not exists (
        select 1 from public.paket_survei_kontrak ps
        where ps.paket_id = p_paket_id
      ) then jsonb_build_array('DECLARED_SCOPE_UNSET')
      when not exists (
        select 1 from public.paket_survei_kontrak_versi v
        where v.paket_id = p_paket_id and v.versi > 0
      ) then jsonb_build_array('DECLARED_SCOPE_VERSION_MISSING')
      when exists (
        select 1
        from public.paket_survei_kontrak ps
        left join public.jenis_survei s on s.jenis_survei_id = ps.jenis_survei_id
        where ps.paket_id = p_paket_id and coalesce(s.aktif, false) is not true
      ) then jsonb_build_array('DECLARED_SURVEY_INACTIVE')
      else '[]'::jsonb
    end,
    'applicable_surveys', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'jenis_survei', jsonb_build_object(
            'jenis_survei_id', s.jenis_survei_id, 'kode', s.kode, 'nama', s.nama,
            'aktif', s.aktif
          ),
          'locations', coalesce((
            select jsonb_agg(to_jsonb(l) order by l.lokasi_id)
            from public.lokasi_pekerjaan l
            where l.paket_id = p_paket_id and l.jenis_survei_id = s.jenis_survei_id
          ), '[]'::jsonb),
          'teams', coalesce((
            select jsonb_agg(to_jsonb(t) order by t.tim_id)
            from public.tim_survei t
            where t.paket_id = p_paket_id and t.jenis_survei_id = s.jenis_survei_id
          ), '[]'::jsonb)
        ) order by s.jenis_survei_id
      )
      from public.paket_survei_kontrak ps
      join public.jenis_survei s on s.jenis_survei_id = ps.jenis_survei_id
      where ps.paket_id = p_paket_id
    ), '[]'::jsonb),
    'equipment_assignments', coalesce((
      select jsonb_agg(
        jsonb_build_object('assignment', to_jsonb(pa), 'equipment', (to_jsonb(a) - ARRAY['master_origin','master_active','master_version']::text[]), 'team', to_jsonb(t))
        order by t.tim_id, pa.penugasan_id
      )
      from public.penugasan_alat pa
      join public.tim_survei t on t.tim_id = pa.tim_id and t.paket_id = p_paket_id
      join public.paket_survei_kontrak ps
        on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
      join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
      join public.alat_survei a on a.alat_id = pa.alat_id
    ), '[]'::jsonb),
    'calibration_records', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'record', to_jsonb(k),
          'equipment', (to_jsonb(a) - ARRAY['master_origin','master_active','master_version']::text[]),
          'document', case when d.dokumen_id is null then null else jsonb_build_object(
            'dokumen_id', d.dokumen_id, 'judul', d.judul, 'status', d.status,
            'versi_aktif', d.versi_aktif,
            'file_version', (
              select jsonb_build_object(
                'versi_ke', dv.versi_ke, 'hash_file', dv.hash_file,
                'ukuran_byte', dv.ukuran_byte, 'nama_file', dv.nama_file, 'mime_type', dv.mime_type
              )
              from public.dokumen_versi dv
              where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
            )
          ) end
        ) order by k.kalibrasi_id
      )
      from public.kalibrasi_alat k
      join public.alat_survei a on a.alat_id = k.alat_id
      left join public.dokumen d on d.dokumen_id = k.dokumen_id and d.paket_id = p_paket_id
      where k.paket_id = p_paket_id
        and exists (
          select 1 from public.penugasan_alat pa
          join public.tim_survei t on t.tim_id = pa.tim_id and t.paket_id = p_paket_id
          join public.paket_survei_kontrak ps
            on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
          where pa.alat_id = k.alat_id
        )
    ), '[]'::jsonb),
    'team_members_and_qualifications', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'membership', to_jsonb(m),
          'personnel', (to_jsonb(pe) - ARRAY['master_origin','master_active','master_version']::text[]),
          'qualifications', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'record', to_jsonb(q),
                'document', case when d.dokumen_id is null then null else jsonb_build_object(
                  'dokumen_id', d.dokumen_id, 'judul', d.judul, 'status', d.status,
                  'versi_aktif', d.versi_aktif,
                  'file_version', (
                    select jsonb_build_object(
                      'versi_ke', dv.versi_ke, 'hash_file', dv.hash_file,
                      'ukuran_byte', dv.ukuran_byte, 'nama_file', dv.nama_file, 'mime_type', dv.mime_type
                    )
                    from public.dokumen_versi dv
                    where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
                  )
                ) end
              ) order by q.kualifikasi_id
            )
            from public.kualifikasi_personel q
            left join public.dokumen d on d.dokumen_id = q.dokumen_id and d.paket_id = p_paket_id
            where q.personel_id = pe.personel_id
          ), '[]'::jsonb)
        ) order by t.tim_id, m.anggota_id
      )
      from public.anggota_tim m
      join public.tim_survei t on t.tim_id = m.tim_id and t.paket_id = p_paket_id
      join public.paket_survei_kontrak ps
        on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
      join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
      join public.personel pe on pe.personel_id = m.personel_id
    ), '[]'::jsonb),
    'rater_calibrations', coalesce((
      select jsonb_agg(to_jsonb(kr) order by kr.kal_rater_id)
      from public.kalibrasi_rater kr
      where exists (
        select 1
        from public.anggota_tim m
        join public.tim_survei t on t.tim_id = m.tim_id and t.paket_id = p_paket_id
        join public.paket_survei_kontrak ps
          on ps.paket_id = p_paket_id and ps.jenis_survei_id = t.jenis_survei_id
        join public.jenis_survei s on s.jenis_survei_id = t.jenis_survei_id and s.aktif is true
        where m.personel_id = kr.personel_id and t.jenis_survei_id = kr.jenis_survei_id
      )
    ), '[]'::jsonb),
    'calibration_checklists', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'filling', to_jsonb(q),
          'template', jsonb_build_object(
            'template_id', t.template_id, 'jenis_survei_id', t.jenis_survei_id,
            'jenis', t.jenis, 'no_dokumen', t.no_dokumen, 'revisi', t.revisi,
            'source_sha256', t.source_sha256, 'approval_state', t.approval_state
          ),
          'answers', coalesce((
            select jsonb_agg(jsonb_build_object(
              'answer', to_jsonb(j),
              'document', case when d.dokumen_id is null then null else jsonb_build_object(
                'dokumen_id', d.dokumen_id, 'versi_aktif', d.versi_aktif, 'status', d.status,
                'file_version', (
                  select jsonb_build_object('versi_ke', dv.versi_ke, 'hash_file', dv.hash_file, 'nama_file', dv.nama_file)
                  from public.dokumen_versi dv
                  where dv.dokumen_id = d.dokumen_id and dv.versi_ke = d.versi_aktif
                )
              ) end
            ) order by i.urutan, i.item_id)
            from public.checklist_jawaban j
            join public.checklist_item i on i.item_id = j.item_id
            left join public.dokumen d on d.dokumen_id = j.bukti_dokumen_id and d.paket_id = p_paket_id
            where j.pengisian_id = q.pengisian_id
          ), '[]'::jsonb)
        ) order by q.pengisian_id
      )
      from public.checklist_pengisian q
      join public.checklist_template t on t.template_id = q.template_id
      where q.paket_id = p_paket_id
        and t.jenis_survei_id in (
          select ps.jenis_survei_id from public.paket_survei_kontrak ps
          where ps.paket_id = p_paket_id
        )
        and coalesce(t.jenis, '') ilike '%KALIBRASI%'
    ), '[]'::jsonb)
  );
$new$);
end $guard$;
