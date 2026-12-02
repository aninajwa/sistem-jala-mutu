-- DIPASANG di Jala-Mutu 2026-12-02 (salinan di backend/db-reference/*-applied.sql). Review dulu, uji di Sandbox, baru pasang di Jala-Mutu.
--
-- Antrean review (GET /api/review-queue) dalam SATU panggilan.
--
-- Sebelumnya backend/src/services/review-queue.ts membaca daftar paket, lalu untuk setiap
-- paket memanggil 3 RPC: baca_pengajuan_persiapan, baca_konfirmasi_kalibrasi_tahap1 dan
-- ambil_senarai_uji_coba. Dengan 300 paket itu ±900 request HTTP ke Supabase per buka
-- halaman, dan setiap request mengulang cek identitas dan RLS.
--
-- Fungsi ini mengembalikan baris yang sama persis, dibaca dari tabel yang sama:
--   Tahap 0  checklist_pengisian template JM-PERSIAPAN-TAHAP0 / DRAFT-01; status default 'DRAFT'
--   Tahap 1  stage1_pic_konfirmasi; status default 'BELUM_DIAJUKAN' (hanya bila p_sertakan_tahap1)
--   Tahap 2  setiap uji_coba paket, urut tanggal DESC NULLS LAST, uji_coba_id DESC
--
-- Paket yang ikut = paket yang lolos SEMUA cek akses RPC lama. Hari ini backend
-- melewati paket yang salah satu RPC-nya ditolak (Promise.allSettled), jadi hasilnya irisan:
--   direktorat / admin : semua paket
--   pic_balai          : scope_balai_id = balai paket, scope_paket_id null atau sama
--   penyedia_jasa      : pembuat paket, scope_paket_id null atau sama;
--                        bila Tahap 1 ikut, juga scope_balai_id null atau sama
--                        (aturan app_private.assert_stage1_confirmation_access)
-- Paket dibatasi 1000 terbaru, sama dengan batas lama (20 halaman x 50).
--
-- SECURITY DEFINER karena RLS bertingkat per baris adalah sumber kelambatan; akses dicek
-- sekali di sini. Hanya baca; tidak ada tabel atau indeks baru (indeks paket_id sudah ada).

create or replace function public.baca_antrean_review(p_sertakan_tahap1 boolean default true)
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare v_user integer;
begin
  if auth.uid() is null then raise exception 'Login diperlukan' using errcode = '42501'; end if;
  select pengguna_id into v_user from public.pengguna where auth_user_id = auth.uid() and not coalesce(terkunci, false);
  if v_user is null then raise exception 'Profil tidak berwenang' using errcode = '42501'; end if;

  return coalesce((
    with paket as (
      select p.paket_id, p.nama_paket, p.balai_id
      from public.paket_kontrak p
      where exists (
        select 1 from public.pengguna_peran pp join public.peran r on r.peran_id = pp.peran_id
        where pp.pengguna_id = v_user and (
          r.nama in ('direktorat', 'admin')
          or (r.nama = 'pic_balai' and pp.scope_balai_id = p.balai_id
              and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id))
          or (r.nama = 'penyedia_jasa' and p.created_by = v_user
              and (pp.scope_paket_id is null or pp.scope_paket_id = p.paket_id)
              and (not p_sertakan_tahap1 or pp.scope_balai_id is null or pp.scope_balai_id = p.balai_id))))
      order by p.paket_id desc
      limit 1000
    ),
    baris as (
      -- Tahap 0: selalu satu baris per paket.
      select k.paket_id, 0 as urut_tahap, 0 as urut, 'Tahap 0' as tahap, 'Review persiapan' as jenis,
        coalesce((select c.status from public.checklist_pengisian c
          join public.checklist_template t on t.template_id = c.template_id
          where c.paket_id = k.paket_id and t.no_dokumen = 'JM-PERSIAPAN-TAHAP0' and t.revisi = 'DRAFT-01'), 'DRAFT') as status,
        null::integer as uji_coba_id
      from paket k
      union all
      -- Tahap 1: satu baris per paket, hanya saat gate konfirmasi Tahap 1 hidup.
      select k.paket_id, 1, 0, 'Tahap 1', 'Konfirmasi kalibrasi',
        coalesce((select s.status from public.stage1_pic_konfirmasi s where s.paket_id = k.paket_id), 'BELUM_DIAJUKAN'),
        null
      from paket k where p_sertakan_tahap1
      union all
      -- Tahap 2: satu baris per uji coba.
      select u.paket_id, 2,
        row_number() over (partition by u.paket_id order by u.tanggal desc nulls last, u.uji_coba_id desc),
        'Tahap 2', 'Uji coba #' || u.uji_coba_id, u.status, u.uji_coba_id
      from public.uji_coba u join paket k on k.paket_id = u.paket_id
    )
    select jsonb_agg(
      jsonb_build_object(
        'paket_id', b.paket_id, 'nama_paket', k.nama_paket, 'balai_id', k.balai_id,
        'tahap', b.tahap, 'jenis', b.jenis, 'status', b.status)
      -- Old rows carry uji_coba_id only for Tahap 2.
      || case when b.uji_coba_id is null then '{}'::jsonb else jsonb_build_object('uji_coba_id', b.uji_coba_id) end
      order by b.paket_id desc, b.urut_tahap, b.urut)
    from baris b join paket k on k.paket_id = b.paket_id
  ), '[]'::jsonb);
end;
$function$;

revoke all on function public.baca_antrean_review(boolean) from public, anon;
grant execute on function public.baca_antrean_review(boolean) to authenticated;

-- ---------------------------------------------------------------------------------------
-- Verifikasi di Sandbox (jalankan sebagai tiap peran uji, lewat PostgREST dengan token-nya):
--   1. Dengan REVIEW_QUEUE_RPC=false, simpan respons GET /api/review-queue per peran.
--   2. Pasang migrasi ini, set REVIEW_QUEUE_RPC=true, ambil lagi. `rows` harus identik.
--   3. Penyedia tanpa penugasan paket lain: tidak boleh melihat paket penyedia lain.
--   4. Akun terkunci: 42501.
-- Rollback:
--   drop function if exists public.baca_antrean_review(boolean);
--   (backend kembali ke jalur lama dengan REVIEW_QUEUE_RPC=false)
