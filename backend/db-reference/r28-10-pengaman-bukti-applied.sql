-- r28-10: pengaman bukti setelah paket "Diterima" dan riwayat berkas yang diganti.
-- STATUS: TERPASANG di Jala-Mutu 2026-12-17, migrasi 20261217142206.
-- 1. Tindakan perbaikan yang disetujui hanya membuka bukti yang terkait kasusnya, bukan seluruh paket. Setelah kasus DITUTUP,
--    penerimaan akhir batal seperti sebelumnya dan pengajuan ulang berjalan normal.
-- 2. PIC Balai dan Direktorat tidak dapat lagi mengubah atau menghapus keterangan bukti setelah paket diterima; menambah masih boleh.
-- 3. Berkas yang diganti atau dihapus dapat dibaca sebagai riwayat oleh pembaca paket.
-- Yang tidak berubah: isian data (bukan berkas) tetap terbuka selama ada tindakan perbaikan yang disetujui.
-- Mundur: pasang lagi r28_paket_terkunci dan r28_jaga_tautan dari db-reference/r28-3-bukti-dan-celah-applied.sql, lalu
--   drop function public.riwayat_lampiran_r28(integer,text), public.berkas_riwayat_lampiran_r28(integer,bigint),
--   app_private.r28_bukti_terkait(text,text,jsonb);
begin;

-- Apakah kunci berkas/keterangan ini bagian dari kasus? Kunci atau tahap yang tidak dikenal dianggap tidak terkait:
-- bukti pelaksanaannya selalu dapat diunggah pada lingkup kasus itu sendiri.
create function app_private.r28_bukti_terkait(p_kunci text, p_kasus_id text, p_kasus jsonb)
returns boolean language plpgsql immutable set search_path to '' as $$
declare
  v_sisa text := substr(p_kunci, strpos(p_kunci, ':') + 1); v_tahap text := coalesce(p_kasus->>'blockedStage', '');
  v_survei_kasus text := coalesce(p_kasus->>'surveyType', ''); v_rekaman text := coalesce(p_kasus->>'linkedRecordId', '');
  v_kunci_rekaman text := substring(v_sisa from 'SESI-[0-9]+'); v_dok text; v_kode text; v_survei text;
  -- Dokumen formulir: jenis survei dan tahap (K kalibrasi, V verval 14 hari, G gerbang, A audit, P penerimaan).
  c_dokumen constant jsonb := '{"70b6ba7aedbb4e10":"Lalu Lintas|G","4012cd3e899722d8":"Lalu Lintas|K","e44f65b98716f656":"Lalu Lintas|V","bf5f69f73c590c99":"Lalu Lintas|V",
    "bb15280317d77d2c":"Lalu Lintas|V","2df92dd0d499c598":"Drainase|A","688f81b130b19d11":"Drainase|V","c0373e9fbdbcd58f":"Drainase|K",
    "7e3a7fcdcb780a6e":"Drainase|V","b685b0ad7196aefe":"Drainase|V","fecc9c901d37f3d0":"Drainase|G","5e082f210ca6976a":"Lendutan|K",
    "f69354a32e76ae8e":"IRI|V","4bf20a41e4db5e3c":"IRI|G","bd492d0bf8d7f96d":"IRI|K","25d94206136f9881":"IRI|A",
    "f5d636d530a507d7":"IRI|V","2fe9c6f09c5304d2":"Lereng|K","bcc2b76ed6b7293a":"Lereng|V","e9da17fcbe791f04":"Lereng|V",
    "2ebef0343273cb5e":"Lereng|V","f992c5a1b3dfd5c2":"Lereng|G","9b870467a26e2b8a":"RNI|G","d365d74b06494499":"RNI|V",
    "196c4354dbc13ebe":"RNI|K","5b3515182e477df4":"RNI|A","44e8e820776134be":"RNI|V","25335db7e851b08e":"RNI|V",
    "5c3d9dab26b1eef3":"Jembatan|V","635ff09af0b05d17":"Jembatan|G","f44a9cd28e501485":"Jembatan|K","4be5f6719eed76a1":"Jembatan|V",
    "8b0578aeb2926138":"Jembatan|V","a5b8cce89e05d300":"Jembatan|A","624bbf69f2da7dbf":"PCI|V","739bf29784baf231":"PCI|G",
    "bfe4deeb08930567":"PCI|V","df3481c79197b876":"PCI|K","fcc0301a672c83fe":"PCI|A","92189075e1079af9":"PCI|V",
    "ad4bf0a35d4bcb1c":"PCI|K","c95d9b5787a25074":"PCI|V","11a21a92763df302":"PCI|V","da509e2bc14972be":"PCI|V",
    "1714faa514bacfb4":"PCI|A","c9001994803ff66a":"PCI|G","ba-audit-lendutan":"Lendutan|A","ba-audit-lereng":"Lereng|A",
    "ba-audit-lalu-lintas":"Lalu Lintas|A","bd492d0bf8d7f96d-consistency":"IRI|V","5e082f210ca6976a-ongoing":"Lendutan|V","5e082f210ca6976a-audit-internal":"Lendutan|A",
    "5e082f210ca6976a-audit-balai":"Lendutan|A","5e082f210ca6976a-audit-directorate":"Lendutan|A","5e082f210ca6976a-acceptance":"Lendutan|P"}';
begin
  if strpos(p_kunci || ':', '::correction::') > 0 then return strpos(p_kunci || ':', '::correction::' || p_kasus_id || ':') > 0; end if;
  if v_kunci_rekaman is not null and v_rekaman ~ '^SESI-[0-9]+$' then return v_kunci_rekaman = v_rekaman; end if;

  if v_sisa ~ '^stage0(:|$)' then v_kode := 'S';
  elsif v_sisa like 'calibration-%' then v_kode := 'K';
  elsif v_sisa ~ '^stage2-approval(:|$)' then v_kode := 'U';
  elsif v_sisa like 'production-%' then v_kode := 'U'; v_survei := split_part(substr(v_sisa, 12), ':', 1);
  elsif v_sisa ~ '^harian(:|$)' or v_sisa like 'stage3a-session-%' then v_kode := 'H';
  elsif v_sisa like 'stage3a-%' then v_kode := 'H'; v_survei := split_part(substr(v_sisa, 9), ':', 1);
  elsif v_sisa ~ '^stage3b-[0-9]+(:|$)' then v_kode := 'V';
    if coalesce(p_kasus->>'cyclePeriod', '') not in ('', substring(v_sisa from '^stage3b-([0-9]+)')) then return false; end if;
  elsif v_sisa like 'lendutan-%' then v_kode := 'V'; v_survei := 'Lendutan';
  elsif v_sisa ~ '^stage4(:|$)' then v_kode := 'G';
  elsif v_sisa like 'stage6-%' then v_kode := 'P';
  elsif v_sisa like 'ba-%' then
    v_kode := case substring(v_sisa from '^ba-([A-Za-z0-9]+)-p') when 'kalibrasi' then 'K' when 'konsistensi' then 'V' when 'internal' then 'V'
      when 'duaMingguan' then 'V' when 'bertahap' then 'G' when 'penerimaan' then 'P'
      when 'audit' then 'A' || substring(v_sisa from '-audit([123])') end;
    v_survei := substring(v_sisa from '^ba-[A-Za-z0-9]+-p[0-9]+-(.+)-audit[123]');
  elsif v_sisa ~ '^(:audit-[123]:)?form-' then
    v_dok := c_dokumen->>substring(v_sisa from 'form-([a-z0-9-]+)');
    v_survei := split_part(v_dok, '|', 1); v_kode := split_part(v_dok, '|', 2);
    if v_sisa like ':audit-%' then v_kode := 'A' || substr(v_sisa, 8, 1); end if;
  end if;

  return coalesce(case v_kode when 'S' then v_tahap in ('Persiapan', 'Persiapan & SPMK') when 'K' then v_tahap = 'Kalibrasi'
      when 'U' then v_tahap in ('Kalibrasi', 'Validasi produksi') when 'H' then v_tahap in ('Survei harian', 'Verval 14 hari')
      when 'V' then v_tahap = 'Verval 14 hari' when 'G' then v_tahap = 'Gerbang RNI/LRS'
      when 'P' then v_tahap in ('Penerimaan', 'Penerimaan & termin')
      when 'A1' then lower(v_tahap) = 'audit tingkat 1' when 'A2' then lower(v_tahap) = 'audit tingkat 2'
      when 'A3' then lower(v_tahap) = 'audit tingkat 3' else false end, false)
    and (v_survei is null or v_survei_kasus = '' or v_survei = v_survei_kasus);
end $$;

create or replace function app_private.r28_paket_terkunci(p_paket_id integer, p_kunci text)
returns boolean language sql stable security definer set search_path to '' as $$
  select (exists (select 1 from public.paket_kontrak p where p.paket_id = p_paket_id and p.status = 'SELESAI')
      or exists (select 1 from public.stage6_r28_penerimaan t where t.paket_id = p_paket_id and t.data->>'finalAcceptance' = 'true'))
    and not exists (select 1 from public.koreksi_r28 k where k.paket_id = p_paket_id and k.data->>'status' <> 'Ditutup'
      and (strpos(p_kunci || ':', '::correction::' || k.kasus_id || ':') > 0
        or (k.data->>'status' in ('Disetujui', 'Dilaksanakan') and app_private.r28_bukti_terkait(p_kunci, k.kasus_id, k.data)))) $$;

create or replace function app_private.r28_jaga_tautan()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if not app_private.r28_paket_terkunci(new.paket_id, new.lingkup) then return new; end if;
  if exists (select 1 from public.paket_kontrak p where p.paket_id = new.paket_id and p.created_by = new.diubah_oleh)
     -- Dibaca dari tabel, bukan OLD: "insert ... on conflict do update" melewati trigger INSERT lebih dulu.
     or exists (select 1 from public.tautan_lampiran_r28 t, jsonb_each(t.data) e where t.paket_id = new.paket_id and t.lingkup = new.lingkup
       and (new.data->e.key) is distinct from e.value) then
    raise exception 'Paket sudah diterima. Keterangan bukti hanya dapat diubah lewat tindakan perbaikan.' using errcode = '55000'; end if;
  return new;
end $$;

create function public.riwayat_lampiran_r28(p_paket_id integer, p_kunci text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return coalesce((select jsonb_agg(jsonb_build_object('lampiran_id', l.lampiran_id, 'kunci', l.kunci, 'nama_file', l.nama_file,
      'mime', l.mime, 'ukuran', l.ukuran, 'sha256', l.sha256, 'diunggah_pada', l.diunggah_pada, 'dihapus_pada', l.dihapus_pada,
      'diunggah_oleh_peran', (select coalesce(jsonb_agg(distinct r.nama), '[]') from public.pengguna_peran pp
        join public.peran r using (peran_id) where pp.pengguna_id = l.diunggah_oleh),
      'dihapus_oleh_peran', (select coalesce(jsonb_agg(distinct r.nama), '[]') from public.pengguna_peran pp
        join public.peran r using (peran_id) where pp.pengguna_id = l.dihapus_oleh),
      'alasan', case when g.lampiran_id is null then 'DIHAPUS' else 'DIGANTI' end,
      'pengganti', case when g.lampiran_id is not null then jsonb_build_object('lampiran_id', g.lampiran_id, 'nama_file', g.nama_file,
        'sha256', g.sha256, 'diunggah_pada', g.diunggah_pada) end) order by l.dihapus_pada desc, l.lampiran_id desc)
    from public.lampiran_r28 l
    left join lateral (select n.* from public.lampiran_r28 n where n.paket_id = l.paket_id and n.kunci = l.kunci
      and n.lampiran_id > l.lampiran_id and n.diunggah_pada = l.dihapus_pada order by n.lampiran_id limit 1) g on true
    where l.paket_id = p_paket_id and l.dihapus_pada is not null and (p_kunci is null or l.kunci = p_kunci)), '[]'::jsonb);
end $$;

create function public.berkas_riwayat_lampiran_r28(p_paket_id integer, p_lampiran_id bigint)
returns table(bucket_id text, object_path text, nama_file text, mime text, ukuran integer, sha256 text)
language plpgsql stable security definer set search_path to '' as $$
begin
  perform app_private.assert_survei_read(p_paket_id);
  return query select 'lampiran-r28'::text, l.object_path, l.nama_file, l.mime, l.ukuran, l.sha256
    from public.lampiran_r28 l where l.paket_id = p_paket_id and l.lampiran_id = p_lampiran_id and l.dihapus_pada is not null;
  if not found then raise exception 'Riwayat berkas tidak ditemukan' using errcode = 'P0002'; end if;
end $$;

revoke all on function app_private.r28_bukti_terkait(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.riwayat_lampiran_r28(integer, text), public.berkas_riwayat_lampiran_r28(integer, bigint) from public, anon;
grant execute on function public.riwayat_lampiran_r28(integer, text), public.berkas_riwayat_lampiran_r28(integer, bigint) to authenticated;

commit;
notify pgrst, 'reload schema';
