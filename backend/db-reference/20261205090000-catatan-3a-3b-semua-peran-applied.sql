-- R28 Tahap 3A and 3B: every role of the package sees every Catatan Direktorat and Catatan Pengawasan Lapangan,
-- including notes addressed to another role (user decision 2026-12-05). Other contexts are unchanged: Penyedia
-- still sees only notes addressed to Penyedia there. Marking read and notifications stay with the recipient role.
create or replace function app_private.baca_catatan_konteks(p_paket_id integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user integer; v_peran text[]; v_semua boolean;
begin
  select o_pengguna_id, o_peran into v_user, v_peran from app_private.akses_catatan_konteks(p_paket_id);
  v_semua := v_peran && array['direktorat', 'admin', 'pic_balai'];
  return jsonb_build_object('pengguna_id', v_user, 'peran', to_jsonb(v_peran), 'catatan', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.catatan_id, 'konteks', c.konteks, 'subkonteks', c.subkonteks, 'peran_penulis', c.peran_penulis,
      'peran_penerima', c.peran_penerima, 'milik_saya', c.penulis_id = v_user, 'objek', c.objek, 'fase', c.fase,
      'teks', c.teks, 'dibuat_pada', c.dibuat_pada, 'diubah_pada', c.diubah_pada, 'ditarik_pada', c.ditarik_pada,
      'alasan_tarik', c.alasan_tarik, 'riwayat', c.riwayat,
      'untuk_saya', c.peran_penerima = any(v_peran), 'dibaca_pada', d.dibaca_pada) order by c.dibuat_pada, c.catatan_id)
    from public.catatan_konteks c
    left join public.catatan_konteks_dibaca d on d.catatan_id = c.catatan_id and d.pengguna_id = v_user
    where c.paket_id = p_paket_id
      and (v_semua or c.peran_penerima = any(v_peran)
           or (cardinality(v_peran) > 0 and c.konteks in ('tahap3a', 'tahap3a-lapangan', 'tahap3b')))), '[]'::jsonb));
end $$;
