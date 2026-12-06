-- DIPASANG di Jala-Mutu 2026-12-03 (migrasi baca_kepatuhan_dashboard). Baca saja.
-- Dashboard Lapis 2 (kepatuhan per jenis survei: uji Konsisten / semua uji) dan Lapis 3
-- (peringkat Balai: siklus verval diajukan tepat waktu / siklus jatuh tempo). Cakupan sama dengan baca_tahap_paket_saya.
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
    jenis as (
      select js.kode, js.nama, s.paket, s.sesi, s.km, u.uji, u.konsisten,
        (select count(*) from public.kasus_temuan k join pk using (paket_id)
          where k.jenis_survei_id = js.jenis_survei_id and k.status <> 'Ditutup') kasus_terbuka,
        round(100.0 * u.konsisten / nullif(u.uji, 0)) kepatuhan_persen
      from public.jenis_survei js
      cross join lateral (select count(distinct ts.paket_id) paket, count(ss.sesi_id) sesi,
          coalesce(sum(ss.panjang_tercapai_km), 0) km
        from public.tim_survei ts join pk using (paket_id)
        left join public.sesi_survei ss on ss.tim_id = ts.tim_id
        where ts.jenis_survei_id = js.jenis_survei_id) s
      cross join lateral (select count(*) uji, count(*) filter (where uk.status = 'Konsisten') konsisten
        from public.uji_konsistensi uk join public.siklus_verval v using (siklus_id) join pk on pk.paket_id = v.paket_id
        where uk.jenis_survei_id = js.jenis_survei_id) u
      where js.aktif and (s.paket > 0 or u.uji > 0)
    ),
    balai as (
      select b.nama, count(*) paket, sum(v.jatuh) siklus_jatuh_tempo, sum(v.tepat) siklus_tepat_waktu,
        sum(v.diterima) siklus_diterima, sum(k.terbuka) kasus_terbuka, sum(a.lulus) audit3_lulus
      from pk join public.balai b on b.balai_id = pk.balai_id
      cross join lateral (select
          count(*) filter (where sv.diajukan_pada is not null or sv.jatuh_tempo < current_date) jatuh,
          count(*) filter (where sv.diajukan_pada::date <= sv.jatuh_tempo) tepat,
          count(*) filter (where sv.status = 'DITERIMA') diterima
        from public.siklus_verval sv where sv.paket_id = pk.paket_id) v
      cross join lateral (select count(*) terbuka from public.kasus_temuan kt
        where kt.paket_id = pk.paket_id and kt.status <> 'Ditutup') k
      cross join lateral (select count(*) lulus from public.audit au where au.paket_id = pk.paket_id
        and au.tingkat = 3 and au.jenis_survei_id is null and au.status = 'Lulus') a
      group by b.balai_id, b.nama
    ),
    ranked as (
      select *, round(100.0 * siklus_tepat_waktu / nullif(siklus_jatuh_tempo, 0)) kepatuhan_persen
      from balai
    )
    select jsonb_build_object(
      'per_jenis', coalesce((select jsonb_agg(to_jsonb(j) order by j.kode) from jenis j), '[]'),
      'per_balai', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('peringkat', r.rn)
          order by r.rn) from (select ranked.*, row_number() over (
            order by kepatuhan_persen desc nulls last, kasus_terbuka, nama) rn from ranked) r), '[]'))
  );
end $$;
revoke all on function public.baca_kepatuhan_dashboard() from public, anon;
grant execute on function public.baca_kepatuhan_dashboard() to authenticated;
