-- DIPASANG di Jala-Mutu 2026-12-03. Siklus verval wajib punya jatuh tempo.
-- Penyebab: prototipe buat_siklus_verval_testqa membuat siklus dengan jatuh_tempo null (paket 9),
-- halaman Verval crash dan notifikasi tidak pernah menjadi "terlambat".
update public.siklus_verval set jatuh_tempo = periode_selesai where jatuh_tempo is null;
do $mig$
declare v_def text; v_anchor text := 'p_paket_id, 1, v_tanggal_awal, v_tanggal_awal + 13,
    null, null, null';
begin
  v_def := pg_get_functiondef('app_private.buat_siklus_verval_testqa'::regproc);
  if position(v_anchor in v_def) = 0 then raise exception 'anchor not found'; end if;
  v_def := replace(v_def, v_anchor, 'p_paket_id, 1, v_tanggal_awal, v_tanggal_awal + 13,
    v_tanggal_awal + 13, null, ''BERJALAN''');
  execute v_def;
end $mig$;
alter table public.siklus_verval alter column jatuh_tempo set not null;
