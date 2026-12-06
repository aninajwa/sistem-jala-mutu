-- DIPASANG di Jala-Mutu 2026-12-03. Poin 3: rumus kepatuhan mengikuti diagram KAK 05 (M9a, M9c).
-- Menambah ke baca_kepatuhan_dashboard (field lama tetap ada):
--  per_jenis : uji_coba_diajukan, uji_coba_disetujui, lulus_validasi_persen (= disetujui / pernah diajukan)
--  per_balai : uji, konsisten, kasus_total, kasus_ditutup, skor_persen
--              skor_persen = rata-rata (bobot sama) dari komponen yang ada:
--              verval tepat waktu %, uji konsisten %, tindak lanjut selesai %. Peringkat diurutkan dengan skor.
--  ringkasan : kasus_total, kasus_ditutup, kasus_terbuka, tindak_lanjut_persen, uji, konsisten, lulus_validasi_persen
--  tren_bulanan: 12 bulan terakhir, uji konsistensi Konsisten / total per bulan (dibuat_pada).
create or replace function public.baca_kepatuhan_dashboard()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user integer;
begin
  if auth.uid() is null then raise exception 'Login diperlukan' using errcode = '42501'; end if;
  select pengguna_id into v_user from public.pengguna where auth_user_id = auth.uid() and not coalesce(terkunci, false);
  if v_user is null then raise exception 'Profil tidak berwenang' using errcode = '42501'; end if;
  return (
    with pk as (
      select p.paket_id, p.balai_id from public.paket_kontrak p
      where exists (select 1 from public.pengguna_peran pp join public.peran r on r.peran_id = pp.peran_id
        where pp.pengguna_id = v_user and (
          (r.nama = 'penyedia_jasa' and p.created_by = v_user) or r.nama in ('direktorat', 'admin')
          or (r.nama = 'pic_balai' and pp.scope_balai_id = p.balai_id and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))))
    ),
    uk as (
      select x.*, v.paket_id from public.uji_konsistensi x join public.siklus_verval v using (siklus_id) join pk on pk.paket_id = v.paket_id
    ),
    uc as (
      select u.* from public.uji_coba u join pk using (paket_id) where u.diajukan_pada is not null
    ),
    ks as (
      select k.* from public.kasus_temuan k join pk using (paket_id)
    ),
    jenis as (
      select js.kode, js.nama, s.paket, s.sesi, s.km, u.uji, u.konsisten,
        (select count(*) from ks where ks.jenis_survei_id = js.jenis_survei_id and ks.status <> 'Ditutup') kasus_terbuka,
        round(100.0 * u.konsisten / nullif(u.uji, 0)) kepatuhan_persen,
        c.diajukan uji_coba_diajukan, c.disetujui uji_coba_disetujui,
        round(100.0 * c.disetujui / nullif(c.diajukan, 0)) lulus_validasi_persen
      from public.jenis_survei js
      cross join lateral (select count(distinct ts.paket_id) paket, count(ss.sesi_id) sesi,
          coalesce(sum(ss.panjang_tercapai_km), 0) km
        from public.tim_survei ts join pk using (paket_id)
        left join public.sesi_survei ss on ss.tim_id = ts.tim_id
        where ts.jenis_survei_id = js.jenis_survei_id) s
      cross join lateral (select count(*) uji, count(*) filter (where uk.status = 'Konsisten') konsisten
        from uk where uk.jenis_survei_id = js.jenis_survei_id) u
      cross join lateral (select count(*) diajukan, count(*) filter (where uc.status = 'DISETUJUI') disetujui
        from uc where uc.jenis_survei_id = js.jenis_survei_id) c
      where js.aktif and (s.paket > 0 or u.uji > 0 or c.diajukan > 0)
    ),
    balai as (
      select b.nama, count(*) paket, sum(v.jatuh) siklus_jatuh_tempo, sum(v.tepat) siklus_tepat_waktu,
        sum(v.diterima) siklus_diterima, sum(k.terbuka) kasus_terbuka, sum(k.total) kasus_total, sum(k.ditutup) kasus_ditutup,
        sum(u.uji) uji, sum(u.konsisten) konsisten, sum(a.lulus) audit3_lulus
      from pk join public.balai b on b.balai_id = pk.balai_id
      cross join lateral (select
          count(*) filter (where sv.diajukan_pada is not null or sv.jatuh_tempo < current_date) jatuh,
          count(*) filter (where sv.diajukan_pada::date <= sv.jatuh_tempo) tepat,
          count(*) filter (where sv.status = 'DITERIMA') diterima
        from public.siklus_verval sv where sv.paket_id = pk.paket_id) v
      cross join lateral (select count(*) total, count(*) filter (where ks.status = 'Ditutup') ditutup,
          count(*) filter (where ks.status <> 'Ditutup') terbuka
        from ks where ks.paket_id = pk.paket_id) k
      cross join lateral (select count(*) uji, count(*) filter (where uk.status = 'Konsisten') konsisten
        from uk where uk.paket_id = pk.paket_id) u
      cross join lateral (select count(*) lulus from public.audit au where au.paket_id = pk.paket_id
        and au.tingkat = 3 and au.jenis_survei_id is null and au.status = 'Lulus') a
      group by b.balai_id, b.nama
    ),
    ranked as (
      select r.*, round((select avg(x) from unnest(array[r.kepatuhan_persen, r.konsisten_persen, r.tindak_lanjut_persen]) x)) skor_persen
      from (select balai.*,
          round(100.0 * siklus_tepat_waktu / nullif(siklus_jatuh_tempo, 0)) kepatuhan_persen,
          round(100.0 * konsisten / nullif(uji, 0)) konsisten_persen,
          round(100.0 * kasus_ditutup / nullif(kasus_total, 0)) tindak_lanjut_persen
        from balai) r
    ),
    tren as (
      select to_char(m, 'YYYY-MM') bulan,
        (select count(*) from uk where date_trunc('month', uk.dibuat_pada) = m) uji,
        (select count(*) from uk where date_trunc('month', uk.dibuat_pada) = m and uk.status = 'Konsisten') konsisten
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m
    )
    select jsonb_build_object(
      'per_jenis', coalesce((select jsonb_agg(to_jsonb(j) order by j.kode) from jenis j), '[]'),
      'per_balai', coalesce((select jsonb_agg((to_jsonb(r) - 'rn') || jsonb_build_object('peringkat', r.rn)
          order by r.rn) from (select ranked.*, row_number() over (
            order by skor_persen desc nulls last, kasus_terbuka, nama) rn from ranked) r), '[]'),
      'ringkasan', (select jsonb_build_object(
          'kasus_total', (select count(*) from ks),
          'kasus_ditutup', (select count(*) from ks where status = 'Ditutup'),
          'kasus_terbuka', (select count(*) from ks where status <> 'Ditutup'),
          'tindak_lanjut_persen', (select round(100.0 * count(*) filter (where status = 'Ditutup') / nullif(count(*), 0)) from ks),
          'uji', (select count(*) from uk),
          'konsisten', (select count(*) from uk where status = 'Konsisten'),
          'lulus_validasi_persen', (select round(100.0 * count(*) filter (where status = 'DISETUJUI') / nullif(count(*), 0)) from uc))),
      'tren_bulanan', coalesce((select jsonb_agg(jsonb_build_object('bulan', t.bulan, 'uji', t.uji, 'konsisten', t.konsisten,
          'kepatuhan_persen', round(100.0 * t.konsisten / nullif(t.uji, 0))) order by t.bulan) from tren t), '[]'))
  );
end $$;
revoke all on function public.baca_kepatuhan_dashboard() from public, anon;
grant execute on function public.baca_kepatuhan_dashboard() to authenticated;
