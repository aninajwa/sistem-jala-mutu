-- DIPASANG di Jala-Mutu 2026-12-03. Poin 2: ambang batas KAK 2026 disahkan menjadi BERLAKU.
-- Nilai Penyedia tetap diinput manual (tanpa SMD); keputusan lulus Tahap 2 tetap oleh PIC.
update public.ambang_batas set status = 'BERLAKU' where status = 'DRAFT';
alter table public.ambang_batas
  add constraint ambang_batas_status_chk check (status in ('DRAFT', 'BERLAKU', 'DICABUT'));

do $mig$
declare v_def text;
begin
  v_def := pg_get_functiondef('app_private.baca_kriteria_uji_coba'::regproc);
  if position('and ab.status = ''DRAFT''' in v_def) = 0 then raise exception 'anchor baca_kriteria not found'; end if;
  v_def := replace(v_def, 'and ab.status = ''DRAFT''', 'and ab.status = ''BERLAKU''');
  v_def := replace(v_def, '''sumber_nilai'', ''BELUM_TERSAMBUNG_SMD''', '''sumber_nilai'', ''INPUT_PENYEDIA''');
  v_def := replace(v_def, '''status_ambang'', ''DRAFT''', '''status_ambang'', ''BERLAKU''');
  v_def := replace(v_def, '''PRATINJAU_KAK_2026''', '''KAK_2026''');
  execute v_def;

  v_def := pg_get_functiondef('app_private.simpan_evaluasi_uji_coba'::regproc);
  if position('      and status = ''DRAFT'';' in v_def) = 0 then raise exception 'anchor simpan_evaluasi not found'; end if;
  v_def := replace(v_def, '      and status = ''DRAFT'';', '      and status = ''BERLAKU'';');
  execute v_def;

  v_def := pg_get_functiondef('app_private.baca_evaluasi_uji_coba'::regproc);
  if position('''status_ambang'', ''DRAFT''' in v_def) = 0 then raise exception 'anchor baca_evaluasi not found'; end if;
  v_def := replace(v_def, '''status_ambang'', ''DRAFT''', '''status_ambang'', ''BERLAKU''');
  v_def := replace(v_def, '''PRATINJAU_KAK_2026''', '''KAK_2026''');
  v_def := replace(v_def, 'backend hanya membandingkan dengan ambang DRAFT.', 'sistem membandingkan dengan ambang KAK 2026 yang berlaku; keputusan akhir tetap oleh PIC.');
  execute v_def;
end $mig$;
