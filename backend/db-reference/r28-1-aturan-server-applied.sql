-- SUDAH DIPASANG di Supabase Jala-Mutu 2026-12-16, migrasi 20261216082021. Jangan dijalankan lagi.
-- Aturan R28 yang sebelumnya hanya dijaga layar, sekarang dijaga juga oleh database.
-- Semua aturan sama dengan aturan layar R28 (surveyStandards.ts, model.ts evaluateProductionTest, baRules.ts,
-- documentWorkflow.ts, auditSampleIntegrity.ts), jadi pengisian yang benar lewat layar tidak berubah.
-- Dipasang sebagai trigger: isi fungsi simpan_* tidak diubah dan data yang sudah ada tidak disentuh.
-- Mundur: drop trigger r28_jaga_* dan fungsi app_private.r28_*.
begin;

create function app_private.r28_angka(p_data jsonb, p_kunci text) returns numeric
language sql immutable set search_path to '' as $$
  select case when btrim(coalesce(p_data->>p_kunci, '')) ~ '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)$' then btrim(p_data->>p_kunci)::numeric end $$;

create function app_private.r28_koordinat(p_teks text) returns boolean
language sql immutable set search_path to '' as $$
  select case when p_teks ~ '^\s*[+-]?[0-9]+(\.[0-9]+)?\s*,\s*[+-]?[0-9]+(\.[0-9]+)?\s*$'
    then split_part(p_teks, ',', 1)::numeric between 94 and 141 and split_part(p_teks, ',', 2)::numeric between -11 and 6
    else false end $$;

-- 1. Survei harian (Tahap 3A). NULL berarti sah. "Survei Ulang" tidak diperiksa: itu jalan mencatat hasil yang buruk.
create function app_private.r28_galat_harian(p_kode text, p_data jsonb, p_produksi jsonb) returns text
language plpgsql immutable set search_path to '' as $$
declare
  t jsonb := coalesce(p_data->'technicalData', '{}');
  v_hujan boolean := coalesce(p_data->>'weather' = 'Hujan', false);
  v_kering boolean := coalesce((p_data->>'surfaceDry')::boolean, false);
  v_panjang numeric := coalesce(app_private.r28_angka(p_data, 'lengthKm'), 0);
  a numeric; b numeric; c numeric; v_jarak text[]; v_urut numeric[]; v_ok boolean;
begin
  if (app_private.r28_angka(t, 'longitude') between 94 and 141 and app_private.r28_angka(t, 'latitude') between -11 and 6) is not true then
    return 'Koordinat harus longitude/latitude Indonesia dalam WGS84.'; end if;
  if btrim(coalesce(t->>'assetId', '')) = '' or btrim(coalesce(t->>'evidence', '')) = '' then
    return 'ID objek dan referensi bukti wajib diisi.'; end if;
  if btrim(coalesce(p_data->>'operator', '')) = '' or btrim(coalesce(p_data->>'rawValue', '')) = ''
     or btrim(coalesce(p_data->>'lane', '')) = '' or coalesce(p_data->>'time', '') = '' then
    return 'Waktu, lajur, operator dan data mentah wajib lengkap.'; end if;
  if p_kode not in ('JEMBATAN', 'LERENG', 'LENDUTAN', 'LALU_LINTAS') and v_panjang <= 0 then
    return 'Survei linier memerlukan panjang lebih dari 0.'; end if;

  if p_kode = 'IRI' then
    if coalesce(t->>'iriClass', '') not in ('Kelas 1', 'Kelas 3')
       or (t->>'iriClass' = 'Kelas 3') <> (coalesce(p_data->>'tool', '') = 'IRI Tipe Respon') then
      return 'Kelas IRI harus sesuai alat yang digunakan.'; end if;
    if t->>'iriClass' = 'Kelas 1' and (v_hujan or not v_kering) then
      return 'Profilometer optik tidak boleh digunakan saat hujan atau permukaan basah. Jadwalkan survei ulang.'; end if;
    if (app_private.r28_angka(t, 'crew') >= 3) is not true or btrim(coalesce(p_data->>'driver', '')) = '' then
      return 'IRI memerlukan minimal 3 personel: pengemudi, operator dan pencatat.'; end if;
    a := app_private.r28_angka(t, 'targetSpeed'); b := app_private.r28_angka(t, 'actualSpeed');
    if (a > 0 and abs(b - a) <= a * 0.05) is not true or coalesce((p_data->>'speedAndLaneCompliant')::boolean, false) is not true then
      return 'IRI: kecepatan harus dalam ±5% target dan jejak roda sesuai.'; end if;
    if (app_private.r28_angka(t, 'warmup') >= case when t->>'longWarmup' = 'Ya' then 15 else 5 end) is not true then
      return 'Pemanasan IRI minimal 5 menit; kondisi dingin, basah atau IRI >8 minimal 15 menit.'; end if;
    if (v_hujan or not v_kering) and t->>'longWarmup' is distinct from 'Ya' then
      return 'Kondisi basah memerlukan kategori pemanasan lebih lama.'; end if;

  elsif p_kode = 'PCI' then
    if v_hujan or not v_kering then return 'Survei PCI memerlukan cuaca mendukung dan permukaan kering.'; end if;
    if (app_private.r28_angka(t, 'pci') between 0 and 100) is not true then return 'PCI harus 0–100.'; end if;
    if coalesce(t->>'pciMethod', '') not in ('Manual', 'AI') then return 'Metode PCI wajib dipilih.'; end if;
    if t->>'pciMethod' = 'AI' and coalesce((p_data->>'glareFree')::boolean, false) is not true then
      return 'Citra PCI AI memerlukan pencahayaan yang memadai.'; end if;
    if p_produksi is not null and (t->>'pciMethod' = 'AI') = coalesce((p_produksi->>'pciManual')::boolean, true) then
      return 'Metode PCI harus sesuai uji produksi Tahap 2.'; end if;

  elsif p_kode = 'LENDUTAN' then
    if coalesce(t->>'method', '') not in ('FWD', 'LWD')
       or btrim(coalesce(p_data->>'tool', '')) !~* ('^' || coalesce(t->>'method', 'x') || '($|[^a-z0-9_])') then
      return 'Metode lendutan harus sesuai alat yang digunakan.'; end if;
    if p_produksi is not null and t->>'method' is distinct from coalesce(p_produksi->>'deflectionMethod', 'FWD') then
      return 'Metode lendutan harus sesuai uji produksi Tahap 2.'; end if;
    v_jarak := regexp_split_to_array(btrim(coalesce(t->>'geophones', '')), '[,;\s]+');
    v_ok := not exists (select 1 from unnest(v_jarak) j where j !~ '^[0-9]+(\.[0-9]+)?$');
    if v_ok then
      v_urut := v_jarak::numeric[];
      v_ok := v_urut[1] = 0 and not exists (select 1 from generate_series(2, cardinality(v_urut)) i where v_urut[i] <= v_urut[i - 1])
        and case when t->>'method' = 'LWD' then cardinality(v_urut) >= 3
          else coalesce(t->>'sensors', '') in ('7', '9') and cardinality(v_urut)::text = t->>'sensors' end;
    end if;
    if v_ok is not true then
      return 'Konfigurasi sensor: jarak berurutan mulai 0 mm, minimal 3 sensor LWD atau sesuai 7/9 sensor FWD.'; end if;
    a := app_private.r28_angka(t, 'drops'); b := app_private.r28_angka(t, 'slope');
    if (app_private.r28_angka(t, 'load') > 0 and b >= 0) is not true then return 'Beban harus positif dan kemiringan tidak negatif.'; end if;
    if t->>'method' = 'LWD' then
      if (a >= 5 and a = trunc(a) and b <= 4) is not true then return 'LWD: minimal 5 drop (2 seating + 3 pengukuran) dan kemiringan ≤4%.'; end if;
      a := app_private.r28_angka(t, 'repeatDifferenceMicrons'); b := app_private.r28_angka(t, 'repeatDifferencePercent');
      if (a >= 0 and b >= 0 and (a < 20 or b < 10)) is not true then return 'LWD: selisih ulangan harus <20 µm atau <10%.'; end if;
    elsif (a >= 2 and a = trunc(a) and b <= 10) is not true then return 'FWD: minimal 2 drop dan kelandaian tidak lebih dari 10%.'; end if;

  elsif p_kode = 'JEMBATAN' then
    if coalesce(t->>'inspection', '') not in ('Inventarisasi', 'Detail', 'Rutin', 'Khusus') then return 'Jenis pemeriksaan jembatan wajib dipilih.'; end if;
    a := app_private.r28_angka(t, 'condition');
    if t->>'inspection' <> 'Rutin' and (a between 0 and 5 and a = trunc(a)) is not true then
      return 'Nilai kondisi jembatan harus bilangan bulat 0–5.'; end if;

  elsif p_kode = 'LERENG' then
    if btrim(coalesce(p_data->>'slopeFailureType', '')) = '' then return 'Jenis/potensi keruntuhan lereng wajib dicatat.'; end if;
    a := app_private.r28_angka(t, 'kmStart');
    if (a >= 0 and app_private.r28_angka(t, 'kmEnd') > a) is not true then return 'Lereng: KM akhir harus lebih besar dari KM awal.'; end if;
    if app_private.r28_koordinat(t->>'middleCoordinate') is not true or app_private.r28_koordinat(t->>'endCoordinate') is not true then
      return 'Koordinat tengah dan akhir harus longitude,latitude WGS84 Indonesia.'; end if;

  elsif p_kode = 'LALU_LINTAS' then
    a := app_private.r28_angka(t, 'plannedMinutes'); b := app_private.r28_angka(p_data, 'trafficDurationMinutes'); c := app_private.r28_angka(t, 'maxGap');
    if (a > 0 and b > 0 and b <= a and a - b <= a * 0.15) is not true then
      return 'Lalu lintas: data tersedia harus positif, tidak melebihi rancangan, kehilangan ≤15%.'; end if;
    if (c >= 0 and c < case when t->>'trafficMethod' = 'Menerus' then 5760 else 120 end and c <= a - b + 0.01) is not true then
      return 'Lalu lintas: data hilang menerus melebihi batas atau melebihi total data hilang.'; end if;

  elsif p_kode = 'RNI' then
    a := app_private.r28_angka(t, 'fromSta'); b := app_private.r28_angka(t, 'toSta');
    if (a >= 0 and b > a and abs((b - a) / 100 - v_panjang) <= 0.00001) is not true then
      return 'RNI: panjang km harus sama dengan (to_sta − from_sta)/100.'; end if;
    a := app_private.r28_angka(t, 'laneWidth');
    if coalesce(t->>'laneCode', '') !~ '^[LR][1-3]$' or (a > 0 and app_private.r28_angka(t, 'surfaceWidth') >= a) is not true then
      return 'RNI: kode lajur L1–L3/R1–R3 dan lebar permukaan ≥ lebar lajur.'; end if;
    c := app_private.r28_angka(t, 'surfaceYear');
    if (c = trunc(c) and c between 1900 and left(p_data->>'date', 4)::int) is not true then return 'Tahun permukaan RNI tidak valid.'; end if;
  end if;
  return null;
end $$;

create function app_private.r28_jaga_harian() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_kode text; v_jenis integer; v_galat text;
begin
  if new.status <> 'Tercatat' or (tg_op = 'UPDATE' and new.data is not distinct from old.data and new.status = old.status) then return new; end if;
  select j.kode, j.jenis_survei_id into v_kode, v_jenis from public.sesi_survei s
    join public.tim_survei t on t.tim_id = s.tim_id
    join public.jenis_survei j on j.jenis_survei_id = t.jenis_survei_id
    where s.sesi_id = new.sesi_id;
  v_galat := app_private.r28_galat_harian(v_kode, new.data,
    (select p.hasil from public.stage2_r28_produksi p where p.paket_id = new.paket_id and p.jenis_survei_id = v_jenis));
  if v_galat is null and v_kode = 'LERENG' and new.data->'technicalData'->>'activity' = 'Inventarisasi baru' and exists (
      select 1 from public.stage3_r28_harian h where h.paket_id = new.paket_id and h.sesi_id <> new.sesi_id
        and h.data->>'surveyType' = 'Lereng' and h.data->'technicalData'->>'assetId' = new.data->'technicalData'->>'assetId') then
    v_galat := 'Nomor lereng sudah ada: gunakan inventarisasi ulang atau inspeksi.'; end if;
  if v_galat is not null then raise exception '%', v_galat using errcode = '22023'; end if;
  return new;
end $$;
create trigger r28_jaga_harian before insert or update of data, status on public.stage3_r28_harian
  for each row execute function app_private.r28_jaga_harian();

-- 2. Uji produksi (Tahap 2): ambang KAK 2026 diperiksa saat PIC menyetujui.
create function app_private.r28_galat_produksi(p_kode text, h jsonb) returns text
language plpgsql immutable set search_path to '' as $$
declare d jsonb := coalesce(h->'productionDetails', '{}');
begin
  if h is null then return 'hasil uji belum dicatat'; end if;
  if p_kode <> 'DRAINASE' and btrim(coalesce(h->>'evidenceReference', '')) = '' then return 'referensi bukti uji belum dicatat'; end if;
  if p_kode <> 'IRI' and coalesce((d->>'dataProcessed')::boolean, false) is not true then return 'data hasil uji belum diproses'; end if;
  if p_kode = 'IRI' and (app_private.r28_angka(h, 'trialKm') >= 10 and app_private.r28_angka(h, 'sections') >= 5
      and app_private.r28_angka(h, 'sectionLengthKm') = 0.5 and app_private.r28_angka(h, 'repeats') >= 5
      and app_private.r28_angka(h, 'speedTrials40') >= 5 and app_private.r28_angka(h, 'speedTrials50') >= 5
      and app_private.r28_angka(h, 'speedTrialsAbove60') >= 5
      and app_private.r28_angka(h, 'coefficientA') between 0.95 and 1.05 and app_private.r28_angka(h, 'coefficientB') between -0.25 and 0.25
      and app_private.r28_angka(h, 'rSquared') between 0.95 and 1 and app_private.r28_angka(h, 'coefficientVariation') between 0 and 5) is not true then
    return 'uji IRI belum memenuhi KAK (≥10 km, 5 seksi × 0,5 km, 5 ulangan, A 0,95–1,05, B ±0,25, R² ≥0,95, CV ≤5%)'; end if;
  if p_kode = 'PCI' then
    if (app_private.r28_angka(h, 'trialKm') >= 5) is not true then return 'uji coba PCI minimal 5 km'; end if;
    if coalesce((h->>'pciManual')::boolean, true) then
      if coalesce((h->>'ratersAgree')::boolean, false) is not true then return 'penilaian visual PCI belum diperiksa penilai lain'; end if;
    elsif (app_private.r28_angka(h, 'segmentsWithinFive') > 50 and app_private.r28_angka(h, 'segmentsAtLeastFifteen') between 0 and 12
        and app_private.r28_angka(h, 'sections') >= 6 and (h->>'pciBenchmarkBalanced')::boolean and app_private.r28_angka(h, 'repeats') >= 5
        and app_private.r28_angka(h, 'standardDeviation') between 0 and 8 and app_private.r28_angka(h, 'f1Before') between 0.8 and 1
        and app_private.r28_angka(h, 'f1After') between 0.9 and 1) is not true then
      return 'uji PCI AI belum memenuhi KAK (selisih ≤5 pada >50% segmen, ≥15 pada ≤12%, 6 seksi, 5 ulangan, SD ≤8, F1 ≥0,8 lalu ≥0,9)'; end if;
  end if;
  if p_kode = 'LENDUTAN' then
    if (app_private.r28_angka(h, 'locations') >= 1) is not true then return 'minimal 1 lokasi uji lendutan'; end if;
    if h->>'deflectionMethod' = 'LWD' then
      if (app_private.r28_angka(h, 'lwdCorrelationPoints') >= 3 and app_private.r28_angka(h, 'lwdRepeats') >= 3
          and (app_private.r28_angka(h, 'lwdDifferenceMicrons') < 20 or app_private.r28_angka(h, 'lwdDifferencePercent') < 10)) is not true then
        return 'uji LWD belum memenuhi (3 titik korelasi, 3 pengukuran, selisih <20 µm atau <10%)'; end if;
    elsif (app_private.r28_angka(h, 'fwdLoad') between 36 and 44 and app_private.r28_angka(h, 'sensorCount') in (7, 9)
        and (h->>'deflectionBowlOrdered')::boolean) is not true then
      return 'uji FWD belum memenuhi (beban 40 ±4 kN, 7/9 sensor, urutan deflection bowl)'; end if;
  end if;
  if p_kode = 'JEMBATAN' then
    if (app_private.r28_angka(d, 'bridgeSample1Spans') >= 2 and app_private.r28_angka(d, 'bridgeSample1SpanLength') > 6
        and app_private.r28_angka(d, 'bridgeSample2SpanLength') > 40 and app_private.r28_angka(d, 'bridgeSample3SpanLength') > 15) is not true then
      return 'sampel jembatan belum memenuhi (≥2 bentang >6 m, rangka baja >40 m, beton bertulang >15 m)'; end if;
    if (select count(distinct lower(btrim(d->>k))) from unnest(array['bridgeSample1Id', 'bridgeSample2Id', 'bridgeSample3Id']) k
        where btrim(coalesce(d->>k, '')) <> '') <> 3 then return 'tiga sampel harus jembatan yang berbeda'; end if;
    if ((h->>'bridgeTrialReportComplete')::boolean and (h->>'bridgePersonnelPassed')::boolean) is not true then
      return 'laporan uji coba atau kelulusan personel jembatan belum lengkap'; end if;
  end if;
  if p_kode = 'LERENG' and (app_private.r28_angka(h, 'locations') >= 1) is not true then return 'minimal 1 lokasi uji lereng'; end if;
  if p_kode in ('DRAINASE', 'RNI') and (app_private.r28_angka(h, 'trialKm') >= 5) is not true then return 'uji coba minimal 5 km'; end if;
  if p_kode = 'LALU_LINTAS' and (app_private.r28_angka(h, 'locations') >= 1 and app_private.r28_angka(h, 'trafficHours') >= 24) is not true then
    return 'uji lalu lintas minimal 1 lokasi selama 24 jam'; end if;
  return null;
end $$;

create function app_private.r28_jaga_produksi() returns trigger
language plpgsql security definer set search_path to '' as $$
declare r record; v_galat text;
begin
  if new.status <> 'DISETUJUI' or old.status = 'DISETUJUI' then return new; end if;
  for r in select j.kode, p.hasil from public.paket_survei_kontrak ps
      join public.jenis_survei j on j.jenis_survei_id = ps.jenis_survei_id
      left join public.stage2_r28_produksi p on p.paket_id = ps.paket_id and p.jenis_survei_id = ps.jenis_survei_id
      where ps.paket_id = new.paket_id order by j.jenis_survei_id loop
    v_galat := app_private.r28_galat_produksi(r.kode, r.hasil);
    if v_galat is not null then raise exception 'Belum dapat disetujui. %: %.', r.kode, v_galat using errcode = '55000'; end if;
  end loop;
  return new;
end $$;
create trigger r28_jaga_produksi before update of status on public.stage2_r28_pengajuan
  for each row execute function app_private.r28_jaga_produksi();

-- 3. Audit (Tahap 5): sampel diperiksa saat tingkat dinyatakan Lulus.
create function app_private.r28_jaga_audit() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_unit jsonb := coalesce(new.data->'sampleUnits', '[]'); v_id jsonb := coalesce(new.data->'sampleIds', '[]'); v_lama jsonb; v_galat text;
begin
  if new.data->>'status' is distinct from 'Lulus' or coalesce((new.data->>'requiresReview')::boolean, false) then return new; end if;
  -- Dibaca dari tabel, bukan OLD: "insert ... on conflict do update" melewati trigger INSERT lebih dulu.
  select a.data into v_lama from public.stage5_r28_audit a where a.paket_id = new.paket_id and a.tingkat = new.tingkat;
  if v_lama->>'status' = 'Lulus' and not coalesce((v_lama->>'requiresReview')::boolean, false)
     and v_lama->'sampleUnits' is not distinct from new.data->'sampleUnits'
     and v_lama->'sampleIds' is not distinct from new.data->'sampleIds' then return new; end if;
  if exists (select 1 from jsonb_array_elements_text(v_id) i group by i having count(*) > 1)
     or exists (select 1 from jsonb_array_elements(v_unit) u group by u->>'id' having count(*) > 1) then
    v_galat := 'Sampel audit tercatat ganda.';
  elsif exists (select 1 from jsonb_array_elements_text(v_id) i where not exists (
      select 1 from public.stage3_r28_harian h where h.paket_id = new.paket_id and 'SESI-' || h.sesi_id = i and h.status = 'Tercatat')) then
    v_galat := 'Sampel audit tidak ada pada rekaman Tercatat paket ini.';
  elsif jsonb_array_length(v_unit) > 0 and (
      exists (select u->>'sourceRecordId' from jsonb_array_elements(v_unit) u except select i from jsonb_array_elements_text(v_id) i)
      or exists (select i from jsonb_array_elements_text(v_id) i except select u->>'sourceRecordId' from jsonb_array_elements(v_unit) u)) then
    v_galat := 'Daftar unit dan rekaman sampel tidak cocok. Buat ulang sampel.';
  elsif exists (select 1 from jsonb_array_elements(v_unit) u join public.stage3_r28_harian h
      on h.paket_id = new.paket_id and 'SESI-' || h.sesi_id = u->>'sourceRecordId'
      where h.data->>'road' is distinct from u->>'road' or h.data->>'surveyType' is distinct from u->>'surveyType') then
    v_galat := 'Ruas atau jenis survei sampel tidak sesuai rekaman sumber.';
  elsif new.tingkat > 1 and exists (select 1 from jsonb_array_elements(v_unit) u
      where u->>'reviewStatus' is distinct from 'Valid' or btrim(coalesce(u->>'evidenceReference', '')) = '') then
    v_galat := 'Setiap sampel harus diperiksa Valid dan memiliki referensi bukti sebelum audit lulus.';
  elsif new.tingkat = 1 and exists (select 1 from public.stage3_r28_harian h where h.paket_id = new.paket_id and h.status = 'Tercatat'
      and not v_id ? ('SESI-' || h.sesi_id)) then
    v_galat := 'Audit internal harus mencakup semua rekaman Tercatat.';
  elsif exists (select 1 from public.paket_survei_kontrak ps join public.jenis_survei j on j.jenis_survei_id = ps.jenis_survei_id
      where ps.paket_id = new.paket_id and not exists (select 1 from public.stage3_r28_harian h
        where h.paket_id = new.paket_id and v_id ? ('SESI-' || h.sesi_id)
          and upper(replace(h.data->>'surveyType', ' ', '_')) = j.kode)) then
    v_galat := 'Sampel belum tersedia untuk semua jenis survei paket.';
  end if;
  if v_galat is not null then raise exception '%', v_galat using errcode = '22023'; end if;
  return new;
end $$;
create trigger r28_jaga_audit before insert or update of data on public.stage5_r28_audit
  for each row execute function app_private.r28_jaga_audit();

-- 4. Berita Acara: kunci resmi, kewenangan per jenis, dan riwayat versi yang hanya bertambah.
create function app_private.r28_jaga_ba() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  m text[]; v_kind text; v_pemilik text; v_bersama boolean; v_peran text[]; v_lama jsonb := '[]'; v_baru jsonb; v jsonb; i integer;
  v_n integer; v_sebelum text; v_status text; v_memutus boolean; v_pelaku text;
begin
  m := regexp_match(new.kunci,
    '^([0-9]+):(kalibrasi|konsistensi|internal|duaMingguan|bertahap|audit|penerimaan):([0-9]+):([^:]+):([123])(?::(?:receipt-(?:T[1-4]|final)|activity-[A-Za-z0-9_]{1,64}))?$');
  if m is null or m[1] <> new.paket_id::text or (m[2] <> 'audit' and m[5] <> '1') then
    raise exception 'Kunci berita acara tidak dikenal' using errcode = '22023'; end if;
  v_kind := m[2]; v_bersama := v_kind in ('duaMingguan', 'bertahap');
  v_pemilik := case when v_kind = 'audit' then (array['penyedia_jasa', 'pic_balai', 'direktorat'])[m[5]::int]
    when v_kind in ('kalibrasi', 'konsistensi', 'internal') then 'penyedia_jasa' else 'pic_balai' end;
  select a.o_peran into v_peran from app_private.akses_catatan_konteks(new.paket_id) a;
  if (v_pemilik = any(v_peran) or (v_bersama and 'penyedia_jasa' = any(v_peran))) is not true then
    raise exception 'Berita acara ini bukan kewenangan peran Anda' using errcode = '42501'; end if;

  v_baru := coalesce(new.data->'versions', '[]');
  if jsonb_typeof(v_baru) <> 'array' or jsonb_typeof(new.data->'draft') is distinct from 'object' then
    raise exception 'Isi berita acara tidak valid' using errcode = '22023'; end if;
  if tg_op = 'UPDATE' then v_lama := coalesce(old.data->'versions', '[]'); end if;
  v_n := jsonb_array_length(v_lama);
  if jsonb_array_length(v_baru) < v_n
     or exists (select 1 from generate_series(0, v_n - 1) k where v_lama->k is distinct from v_baru->k) then
    raise exception 'Versi berita acara yang sudah tersimpan tidak dapat diubah atau dihapus' using errcode = '42501'; end if;

  v_sebelum := case when v_n > 0 then v_lama->(v_n - 1)->>'status' else '' end;
  if tg_op = 'UPDATE' then
    if jsonb_array_length(v_baru) = v_n and new.data->'draft' is distinct from old.data->'draft'
       and v_sebelum in ('submitted-local', 'reviewed-local') then
      raise exception 'Revisi ini terkunci. Buka revisi baru setelah pemeriksaan' using errcode = '55000'; end if;
  end if;
  v_pelaku := case when 'pic_balai' = any(v_peran) then 'PIC Balai / Pengguna Jasa'
    when 'direktorat' = any(v_peran) then 'Direktorat / Pusat' else 'Penyedia Jasa / Ketua Tim' end;
  for i in v_n..jsonb_array_length(v_baru) - 1 loop
    v := v_baru->i; v_status := coalesce(v->>'status', '');
    v_memutus := v_status in ('revision-requested-local', 'rejected-local', 'reviewed-local');
    if v->>'version' is distinct from (i + 1)::text or v->'officiallySigned' is distinct from 'false'::jsonb
       or not (v_memutus or v_status in ('local-draft', 'submitted-local')) then
      raise exception 'Versi berita acara tidak valid' using errcode = '22023'; end if;
    if v->>'actor' is distinct from v_pelaku then
      raise exception 'Pelaku pada versi berita acara tidak sesuai akun' using errcode = '42501'; end if;
    if v_bersama and ((v_memutus and not 'pic_balai' = any(v_peran)) or (v_status = 'submitted-local' and not 'penyedia_jasa' = any(v_peran))) then
      raise exception 'BA ini diajukan Penyedia dan diperiksa PIC Balai' using errcode = '42501'; end if;
    if v_memutus <> (v_sebelum = 'submitted-local') then
      raise exception '%', case when v_memutus then 'Hanya revisi yang telah diajukan yang dapat diperiksa'
        else 'Dokumen sedang diperiksa; tunggu keputusan pemeriksa' end using errcode = '55000'; end if;
    if v_status in ('revision-requested-local', 'rejected-local') and btrim(coalesce(v->>'reviewNote', '')) = '' then
      raise exception 'Catatan perbaikan atau alasan penolakan wajib diisi' using errcode = '22023'; end if;
    v_sebelum := v_status;
  end loop;
  return new;
end $$;
create trigger r28_jaga_ba before insert or update of data on public.ba_dokumen_r28
  for each row execute function app_private.r28_jaga_ba();

-- 5. Setelah paket diterima: bukti lama tidak dapat dihapus atau diganti, dan Penyedia tidak menambah bukti,
--    kecuali lewat tindakan perbaikan yang masih terbuka.
create function app_private.r28_paket_terkunci(p_paket_id integer, p_kunci text) returns boolean
language sql stable security definer set search_path to '' as $$
  select (exists (select 1 from public.paket_kontrak p where p.paket_id = p_paket_id and p.status = 'SELESAI')
      or exists (select 1 from public.stage6_r28_penerimaan t where t.paket_id = p_paket_id and t.data->>'finalAcceptance' = 'true'))
    and not exists (select 1 from public.koreksi_r28 k where k.paket_id = p_paket_id and k.data->>'status' <> 'Ditutup'
      and (k.data->>'status' in ('Disetujui', 'Dilaksanakan') or strpos(p_kunci || ':', '::correction::' || k.kasus_id || ':') > 0)) $$;

create function app_private.r28_jaga_lampiran() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.dihapus_pada is null and new.dihapus_pada is not null and app_private.r28_paket_terkunci(new.paket_id, new.kunci) then
      raise exception 'Paket sudah diterima. Bukti hanya dapat diganti lewat tindakan perbaikan.' using errcode = '55000'; end if;
  elsif app_private.r28_paket_terkunci(new.paket_id, new.kunci)
      and exists (select 1 from public.paket_kontrak p where p.paket_id = new.paket_id and p.created_by = new.diunggah_oleh) then
    raise exception 'Paket sudah diterima. Bukti baru hanya lewat tindakan perbaikan.' using errcode = '55000'; end if;
  return new;
end $$;
create trigger r28_jaga_lampiran before insert or update of dihapus_pada on public.lampiran_r28
  for each row execute function app_private.r28_jaga_lampiran();

create function app_private.r28_jaga_tautan() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if app_private.r28_paket_terkunci(new.paket_id, new.lingkup)
     and exists (select 1 from public.paket_kontrak p where p.paket_id = new.paket_id and p.created_by = new.diubah_oleh) then
    raise exception 'Paket sudah diterima. Keterangan bukti hanya dapat diubah lewat tindakan perbaikan.' using errcode = '55000'; end if;
  return new;
end $$;
create trigger r28_jaga_tautan before insert or update of data on public.tautan_lampiran_r28
  for each row execute function app_private.r28_jaga_tautan();

-- 6. Tindakan perbaikan: temuan yang sama tidak dibuka dua kali selama masih terbuka.
create function app_private.r28_jaga_koreksi() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_sama text;
begin
  -- "insert ... on conflict do update" juga melewati trigger ini saat menyimpan kasus lama.
  if exists (select 1 from public.koreksi_r28 k where k.paket_id = new.paket_id and k.kasus_id = new.kasus_id) then return new; end if;
  select k.kasus_id into v_sama from public.koreksi_r28 k
    where k.paket_id = new.paket_id and k.data->>'status' <> 'Ditutup'
      and not exists (select 1 from unnest(array['source', 'blockedStage', 'surveyType', 'road', 'stationing', 'cyclePeriod', 'linkedRecordId', 'rejectionReason']) f
        where lower(btrim(coalesce(k.data->>f, ''))) <> lower(btrim(coalesce(new.data->>f, ''))))
      and not exists (select 1 from unnest(array['calibrationFinding', 'stagedActivityFinding']) f where (k.data->f) is distinct from (new.data->f))
    limit 1;
  if v_sama is not null then raise exception 'Temuan yang sama masih terbuka pada kasus %', v_sama using errcode = '55000'; end if;
  return new;
end $$;
create trigger r28_jaga_koreksi before insert on public.koreksi_r28
  for each row execute function app_private.r28_jaga_koreksi();

do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app_private' and p.proname in ('r28_angka', 'r28_koordinat', 'r28_galat_harian', 'r28_galat_produksi', 'r28_paket_terkunci',
        'r28_jaga_harian', 'r28_jaga_produksi', 'r28_jaga_audit', 'r28_jaga_ba', 'r28_jaga_lampiran', 'r28_jaga_tautan', 'r28_jaga_koreksi') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.s); end loop;
end $$;
commit;
