-- Notes addressed to me (R28 Notifikasi page): every catatan_konteks note whose recipient role I hold in its package,
-- across all my packages, newest first, with my read status. Penyedia: packages they created; PIC Balai: packages in
-- their balai/package scope. Direktorat and Admin receive no notes (they write or only read them).
-- Read-only; marking read stays tandai_catatan_konteks_dibaca (same per-person status as the note buttons).

create function app_private.baca_catatan_saya()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user integer;
begin
  if auth.uid() is null then raise exception 'Login diperlukan' using errcode = '42501'; end if;
  select u.pengguna_id into v_user from public.pengguna u where u.auth_user_id = auth.uid() and not coalesce(u.terkunci, false);
  if v_user is null then raise exception 'Profil tidak berwenang' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(n order by n->>'dibuat_pada' desc) from (
    select jsonb_build_object('id', c.catatan_id, 'paket_id', c.paket_id, 'nama_paket', p.nama_paket, 'konteks', c.konteks,
      'subkonteks', c.subkonteks, 'peran_penulis', c.peran_penulis, 'objek', c.objek, 'teks', c.teks,
      'dibuat_pada', c.dibuat_pada, 'diubah_pada', c.diubah_pada, 'ditarik_pada', c.ditarik_pada, 'dibaca_pada', d.dibaca_pada) n
    from public.catatan_konteks c
    join public.paket_kontrak p on p.paket_id = c.paket_id
    left join public.catatan_konteks_dibaca d on d.catatan_id = c.catatan_id and d.pengguna_id = v_user
    where (c.peran_penerima = 'penyedia_jasa' and p.created_by = v_user and exists (select 1 from public.pengguna_peran pp
            join public.peran r using (peran_id) where pp.pengguna_id = v_user and r.nama = 'penyedia_jasa'))
       or (c.peran_penerima = 'pic_balai' and exists (select 1 from public.pengguna_peran pp join public.peran r using (peran_id)
            where pp.pengguna_id = v_user and r.nama = 'pic_balai' and pp.scope_balai_id = p.balai_id
              and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id)))
    order by c.dibuat_pada desc
    limit 200) q), '[]'::jsonb);
end $$;

revoke all on function app_private.baca_catatan_saya() from public, anon;
grant execute on function app_private.baca_catatan_saya() to authenticated;

create function public.baca_catatan_saya()
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_catatan_saya(); $$;
revoke all on function public.baca_catatan_saya() from public, anon;
grant execute on function public.baca_catatan_saya() to authenticated;
