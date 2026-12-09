-- R28 "Catatan Direktorat" (Tahap 0, 1, 2, 3A, 3B, 4) and "Catatan Pengawasan Lapangan" (Tahap 3A) on the server.
-- R28 keeps these notes in the browser; this stores them per package so every account of the package sees them.
-- Notes are coordination only: they never change a check result or a stage status.
--   Writer: Direktorat for every context; PIC Balai of the package only for tahap3a-lapangan.
--   Reader: Direktorat, Admin (read-only) and PIC Balai see every note of the package; the Penyedia sees notes addressed
--   to the Penyedia. Read status is per person (badge "· n"); editing a note makes it unread again (as R28).
--   Only the author edits or withdraws (withdraw needs a reason); history is kept.

create table public.catatan_konteks (
  catatan_id bigint generated always as identity primary key,
  paket_id integer not null references public.paket_kontrak(paket_id) on delete cascade,
  konteks text not null check (konteks in ('tahap0', 'tahap1', 'tahap2', 'tahap3a', 'tahap3a-lapangan', 'tahap3b', 'tahap4')),
  -- tahap2: survey type ('Semua survei' for all); tahap3b: period number; other contexts: ''.
  subkonteks text not null default '' check (length(subkonteks) <= 50),
  penulis_id integer not null references public.pengguna(pengguna_id),
  peran_penulis text not null check (peran_penulis in ('direktorat', 'pic_balai')),
  peran_penerima text not null check (peran_penerima in ('penyedia_jasa', 'pic_balai')),
  objek text not null default '' check (length(objek) <= 300),
  fase text not null check (fase in ('awal', 'hasil')),
  teks text not null check (length(btrim(teks)) between 3 and 2000),
  dibuat_pada timestamptz not null default clock_timestamp(),
  diubah_pada timestamptz,
  ditarik_pada timestamptz,
  alasan_tarik text check (alasan_tarik is null or length(btrim(alasan_tarik)) between 1 and 2000),
  riwayat jsonb not null default '[]'::jsonb check (jsonb_typeof(riwayat) = 'array'),
  check ((ditarik_pada is null) = (alasan_tarik is null))
);
create index catatan_konteks_paket_idx on public.catatan_konteks(paket_id, konteks);
create index catatan_konteks_penulis_idx on public.catatan_konteks(penulis_id);
alter table public.catatan_konteks enable row level security;
revoke all on public.catatan_konteks from public, anon, authenticated;

create table public.catatan_konteks_dibaca (
  catatan_id bigint not null references public.catatan_konteks(catatan_id) on delete cascade,
  pengguna_id integer not null references public.pengguna(pengguna_id),
  dibaca_pada timestamptz not null default clock_timestamp(),
  primary key (catatan_id, pengguna_id)
);
create index catatan_konteks_dibaca_pengguna_idx on public.catatan_konteks_dibaca(pengguna_id);
alter table public.catatan_konteks_dibaca enable row level security;
revoke all on public.catatan_konteks_dibaca from public, anon, authenticated;

-- Caller and their roles in the package (raises when the package is not readable).
create function app_private.akses_catatan_konteks(p_paket_id integer, out o_pengguna_id integer, out o_peran text[])
language plpgsql stable security definer set search_path = '' as $$
declare v_package public.paket_kontrak;
begin
  perform app_private.assert_survei_read(p_paket_id);
  select u.pengguna_id into o_pengguna_id from public.pengguna u where u.auth_user_id = auth.uid();
  select * into v_package from public.paket_kontrak p where p.paket_id = p_paket_id;
  o_peran := array(select distinct r.nama from public.pengguna_peran pp join public.peran r using (peran_id)
    where pp.pengguna_id = o_pengguna_id and (
      r.nama in ('direktorat', 'admin')
      or (r.nama = 'pic_balai' and pp.scope_balai_id = v_package.balai_id and (pp.scope_paket_id is null or pp.scope_paket_id = p_paket_id))
      or (r.nama = 'penyedia_jasa' and v_package.created_by = o_pengguna_id)));
end $$;

create function app_private.baca_catatan_konteks(p_paket_id integer)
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
    where c.paket_id = p_paket_id and (v_semua or c.peran_penerima = any(v_peran))), '[]'::jsonb));
end $$;

create function app_private.tulis_catatan_konteks(p_paket_id integer, p_konteks text, p_subkonteks text,
  p_peran_penerima text, p_objek text, p_fase text, p_teks text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user integer; v_peran text[]; v_penulis text; v_pesan text; v_row public.catatan_konteks;
begin
  select o_pengguna_id, o_peran into v_user, v_peran from app_private.akses_catatan_konteks(p_paket_id);
  v_penulis := case when p_konteks = 'tahap3a-lapangan' then 'pic_balai' else 'direktorat' end;
  if not v_penulis = any(v_peran) then
    v_pesan := case when v_penulis = 'pic_balai' then 'Catatan pengawasan lapangan ditulis oleh PIC Balai paket ini'
      else 'Catatan ini ditulis oleh Direktorat' end;
    raise exception using message = v_pesan, errcode = '42501';
  end if;
  if p_konteks is null or p_konteks not in ('tahap0', 'tahap1', 'tahap2', 'tahap3a', 'tahap3a-lapangan', 'tahap3b', 'tahap4')
     or (p_konteks not in ('tahap2', 'tahap3b') and coalesce(p_subkonteks, '') <> '')
     or (p_konteks = 'tahap2' and coalesce(p_subkonteks, '') !~ '^.{1,50}$')
     or (p_konteks = 'tahap3b' and coalesce(p_subkonteks, '') !~ '^[1-9][0-9]{0,2}$')
     or p_peran_penerima is null or p_peran_penerima not in ('penyedia_jasa', 'pic_balai')
     or (p_konteks = 'tahap3a-lapangan' and p_peran_penerima <> 'penyedia_jasa')
     or length(coalesce(p_objek, '')) > 300 or p_fase is null or p_fase not in ('awal', 'hasil')
     or length(btrim(coalesce(p_teks, ''))) not between 3 and 2000 then
    raise exception 'Isi catatan 3-2.000 karakter dengan konteks yang sah' using errcode = '22023'; end if;
  insert into public.catatan_konteks(paket_id, konteks, subkonteks, penulis_id, peran_penulis, peran_penerima, objek, fase, teks)
  values (p_paket_id, p_konteks, coalesce(p_subkonteks, ''), v_user, v_penulis, p_peran_penerima, coalesce(p_objek, ''), p_fase, btrim(p_teks))
  returning * into v_row;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_user, 'catatan_konteks', v_row.catatan_id::text, 'CATATAN_TULIS', null, to_jsonb(v_row), localtimestamp);
  return app_private.baca_catatan_konteks(p_paket_id);
end $$;

-- p_alasan null: edit the text; otherwise withdraw with that reason. Author only, never after withdrawal.
create function app_private.ubah_catatan_konteks(p_catatan_id bigint, p_teks text, p_alasan text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user integer; v_peran text[]; v_old public.catatan_konteks; v_row public.catatan_konteks; v_now timestamptz := clock_timestamp();
begin
  select * into v_old from public.catatan_konteks c where c.catatan_id = p_catatan_id for update;
  if not found then raise exception 'Catatan tidak ditemukan' using errcode = 'P0002'; end if;
  select o_pengguna_id, o_peran into v_user, v_peran from app_private.akses_catatan_konteks(v_old.paket_id);
  if v_old.penulis_id <> v_user or not v_old.peran_penulis = any(v_peran) then
    raise exception 'Hanya penulis yang boleh mengubah atau menarik catatan' using errcode = '42501'; end if;
  if v_old.ditarik_pada is not null then raise exception 'Catatan sudah ditarik' using errcode = '55000'; end if;
  if p_alasan is not null then
    if length(btrim(p_alasan)) not between 1 and 2000 then raise exception 'Alasan penarikan wajib diisi' using errcode = '22023'; end if;
    update public.catatan_konteks c set ditarik_pada = v_now, alasan_tarik = btrim(p_alasan),
      riwayat = c.riwayat || jsonb_build_object('action', 'withdraw', 'at', v_now, 'priorText', c.teks, 'reason', btrim(p_alasan))
    where c.catatan_id = p_catatan_id returning * into v_row;
  else
    if length(btrim(coalesce(p_teks, ''))) not between 3 and 2000 then raise exception 'Isi catatan 3-2.000 karakter' using errcode = '22023'; end if;
    if btrim(p_teks) = v_old.teks then return app_private.baca_catatan_konteks(v_old.paket_id); end if;
    update public.catatan_konteks c set teks = btrim(p_teks), diubah_pada = v_now,
      riwayat = c.riwayat || jsonb_build_object('action', 'edit', 'at', v_now, 'priorText', c.teks)
    where c.catatan_id = p_catatan_id returning * into v_row;
    delete from public.catatan_konteks_dibaca d where d.catatan_id = p_catatan_id; -- R28: an edited note is unread again
  end if;
  insert into public.audit_trail(pengguna_id, tabel, record_id, aksi, nilai_lama, nilai_baru, waktu)
  values (v_user, 'catatan_konteks', p_catatan_id::text, case when p_alasan is null then 'CATATAN_UBAH' else 'CATATAN_TARIK' end,
    to_jsonb(v_old), to_jsonb(v_row), localtimestamp);
  return app_private.baca_catatan_konteks(v_old.paket_id);
end $$;

create function app_private.tandai_catatan_konteks_dibaca(p_catatan_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user integer; v_peran text[]; v_note public.catatan_konteks;
begin
  select * into v_note from public.catatan_konteks c where c.catatan_id = p_catatan_id;
  if not found then raise exception 'Catatan tidak ditemukan' using errcode = 'P0002'; end if;
  select o_pengguna_id, o_peran into v_user, v_peran from app_private.akses_catatan_konteks(v_note.paket_id);
  if not v_note.peran_penerima = any(v_peran) then
    raise exception 'Hanya penerima yang menandai catatan dibaca' using errcode = '42501'; end if;
  insert into public.catatan_konteks_dibaca(catatan_id, pengguna_id) values (p_catatan_id, v_user) on conflict do nothing;
  return app_private.baca_catatan_konteks(v_note.paket_id);
end $$;

revoke all on function app_private.akses_catatan_konteks(integer), app_private.baca_catatan_konteks(integer),
  app_private.tulis_catatan_konteks(integer, text, text, text, text, text, text), app_private.ubah_catatan_konteks(bigint, text, text),
  app_private.tandai_catatan_konteks_dibaca(bigint) from public, anon;
grant execute on function app_private.akses_catatan_konteks(integer), app_private.baca_catatan_konteks(integer),
  app_private.tulis_catatan_konteks(integer, text, text, text, text, text, text), app_private.ubah_catatan_konteks(bigint, text, text),
  app_private.tandai_catatan_konteks_dibaca(bigint) to authenticated;

create function public.baca_catatan_konteks(p_paket_id integer)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.baca_catatan_konteks(p_paket_id); $$;
create function public.tulis_catatan_konteks(p_paket_id integer, p_konteks text, p_subkonteks text,
  p_peran_penerima text, p_objek text, p_fase text, p_teks text)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.tulis_catatan_konteks(p_paket_id, p_konteks, p_subkonteks, p_peran_penerima, p_objek, p_fase, p_teks); $$;
create function public.ubah_catatan_konteks(p_catatan_id bigint, p_teks text, p_alasan text)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.ubah_catatan_konteks(p_catatan_id, p_teks, p_alasan); $$;
create function public.tandai_catatan_konteks_dibaca(p_catatan_id bigint)
returns jsonb language sql security invoker set search_path = '' as $$ select app_private.tandai_catatan_konteks_dibaca(p_catatan_id); $$;
revoke all on function public.baca_catatan_konteks(integer), public.tulis_catatan_konteks(integer, text, text, text, text, text, text),
  public.ubah_catatan_konteks(bigint, text, text), public.tandai_catatan_konteks_dibaca(bigint) from public, anon;
grant execute on function public.baca_catatan_konteks(integer), public.tulis_catatan_konteks(integer, text, text, text, text, text, text),
  public.ubah_catatan_konteks(bigint, text, text), public.tandai_catatan_konteks_dibaca(bigint) to authenticated;
