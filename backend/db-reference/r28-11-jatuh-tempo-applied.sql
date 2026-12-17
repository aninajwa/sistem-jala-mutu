-- r28-11: pengingat jatuh tempo memakai jadwal yang dipakai layar sekarang.
-- STATUS: TERPASANG di Jala-Mutu 2026-12-17, migrasi 20261217142210.
-- Sebelumnya tugas malam (cron jm-eskalasi-harian) membaca tabel lama dan dapat membuka kasus koreksi sendiri di tabel lama.
-- Sesudahnya sumbernya jadwal dan periode 3B, tenggat tindakan perbaikan, dan masa berlaku kalibrasi; tidak ada kasus yang
-- dibuka otomatis (menunggu keputusan mentor). Batas pengingat sama dengan layar: 3B H-7; kalibrasi tahunan H-30 dan H-7,
-- kalibrasi berkala H-7; tindakan perbaikan H-30 dan H-7. H-30 hanya bila jangka waktunya minimal 30 hari.
-- Mundur: update public.aturan_notifikasi set buka_kasus_otomatis = true where aturan_notif_id in (3, 6); pasang lagi
--   app_private.eskalasi_harian() dari db-reference/20261203050000-eskalasi-kunci-alat-applied.sql; drop function public.baca_jatuh_tempo_r28(), app_private.jatuh_tempo_r28(date).
begin;

create function app_private.jatuh_tempo_r28(p_hari date)
returns table(paket_id integer, jenis text, rujukan text, judul text, jatuh_tempo date, status text)
language sql stable set search_path to '' as $$
  with kewajiban as (
    select j.paket_id, 'VERVAL' jenis, n::text rujukan, 'Verifikasi dan validasi internal periode ' || n judul,
      least(j.mulai + (n - 1) * 14 + 13, j.selesai) jatuh_tempo, false awal_h30
    from public.stage3b_r28_jadwal j cross join lateral generate_series(1, (j.selesai - j.mulai) / 14 + 1) n
    where not exists (select 1 from public.stage3b_r28_periode p where p.paket_id = j.paket_id and p.periode = n and p.siklus->>'periodCompleted' = 'true')
    union all
    select k.paket_id, 'KOREKSI', k.kasus_id, 'Tindak lanjut ' || k.kasus_id, t.tenggat,
      t.tenggat - (k.created_at at time zone 'Asia/Jakarta')::date >= 30
    from public.koreksi_r28 k cross join lateral (select case when k.data->>'dueDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and pg_input_is_valid(k.data->>'dueDate', 'date') then (k.data->>'dueDate')::date end tenggat) t
    where t.tenggat is not null and k.data->>'status' not in ('Ditutup', 'Menunggu Persetujuan', 'Dilaksanakan')
      and not (k.data->>'status' = 'Verifikasi Ulang' and k.data->>'retest' is distinct from 'Gagal')
    union all
    select a.paket_id, 'KALIBRASI', a.kalibrasi_id::text, 'Masa berlaku kalibrasi ' || a.nama_alat, a.berlaku_sd,
      a.jenis is distinct from 'RELATIF' and a.berlaku_sd - a.tgl_kalibrasi >= 30
    from (select distinct on (c.paket_id, c.alat_id, c.jenis) c.*, s.nama_alat from public.kalibrasi_alat c join public.alat_survei s using (alat_id)
      where c.paket_id is not null and c.berlaku_sd is not null order by c.paket_id, c.alat_id, c.jenis, c.berlaku_sd desc) a
    where not exists (select 1 from public.stage6_r28_penerimaan t where t.paket_id = a.paket_id and t.data->>'finalAcceptance' = 'true')
  )
  select k.paket_id, k.jenis, k.rujukan, k.judul, k.jatuh_tempo,
    case when k.jatuh_tempo < p_hari then 'TERLAMBAT' when k.jatuh_tempo = p_hari then 'HARI_INI' when k.jatuh_tempo - p_hari <= 7 then 'H-7' else 'H-30' end
  from kewajiban k where k.jatuh_tempo - p_hari <= 7 or (k.awal_h30 and k.jatuh_tempo - p_hari <= 30) $$;

create function public.baca_jatuh_tempo_r28()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_user integer; v_hari date := (now() at time zone 'Asia/Jakarta')::date;
begin
  select u.pengguna_id into v_user from public.pengguna u where u.auth_user_id = auth.uid() and not coalesce(u.terkunci, false);
  if v_user is null then raise exception 'Login diperlukan' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(t) || jsonb_build_object('nama_paket', p.nama_paket, 'sisa_hari', t.jatuh_tempo - v_hari)
      order by t.jatuh_tempo, t.paket_id, t.jenis, t.rujukan)
    from app_private.jatuh_tempo_r28(v_hari) t join public.paket_kontrak p using (paket_id)
    where exists (select 1 from public.pengguna_peran pp join public.peran r using (peran_id) where pp.pengguna_id = v_user
      and (r.nama in ('direktorat', 'admin') or (r.nama = 'penyedia_jasa' and p.created_by = v_user)
        or (r.nama = 'pic_balai' and pp.scope_balai_id = p.balai_id and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))))), '[]'::jsonb);
end $$;

-- Tugas malam: hanya menghitung yang terlambat dari sumber baru. Pembukaan kasus ditambahkan setelah ada keputusan mentor.
create or replace function app_private.eskalasi_harian()
returns integer language sql security definer set search_path to '' as $$
  select count(*)::integer from app_private.jatuh_tempo_r28((now() at time zone 'Asia/Jakarta')::date) t where t.status = 'TERLAMBAT' $$;
update public.aturan_notifikasi set buka_kasus_otomatis = false where buka_kasus_otomatis;

revoke all on function app_private.jatuh_tempo_r28(date) from public, anon, authenticated;
revoke all on function public.baca_jatuh_tempo_r28() from public, anon;
grant execute on function public.baca_jatuh_tempo_r28() to authenticated;

commit;
notify pgrst, 'reload schema';
