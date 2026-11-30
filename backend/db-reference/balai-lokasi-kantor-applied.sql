-- APPLIED 2026-11-30 to Jala-Mutu (vnvknmwcidberkjwtqjx) as migration balai_lokasi_kantor.
-- Balai office location for the Direktorat map (2026-11-30).
-- Coordinates are the centre of the city where each Balai office sits (approximate, city level),
-- not the exact office address. Good enough to place one marker per Balai on a national map.
-- Columns are nullable: a Balai without a point is simply not drawn.

alter table public.balai
  add column if not exists lat numeric(8,5),
  add column if not exists lon numeric(8,5);

alter table public.balai
  drop constraint if exists balai_lat_range,
  drop constraint if exists balai_lon_range,
  add constraint balai_lat_range check (lat is null or lat between -11.5 and 6.5),
  add constraint balai_lon_range check (lon is null or lon between 94 and 141.5);

comment on column public.balai.lat is 'Lintang pusat kota kantor Balai (perkiraan tingkat kota) untuk peta Direktorat.';
comment on column public.balai.lon is 'Bujur pusat kota kantor Balai (perkiraan tingkat kota) untuk peta Direktorat.';

update public.balai b
set lat = v.lat, lon = v.lon
from (values
  ('BBPJN_DKI_JABAR',        -6.20000, 106.81667), -- Jakarta
  ('BBPJN_JATENG_DIY',       -6.96667, 110.41667), -- Semarang
  ('BBPJN_JATIM_BALI',       -7.25000, 112.75000), -- Surabaya
  ('BBPJN_KALTIM',           -1.26667, 116.83333), -- Balikpapan
  ('BBPJN_PAPUA_BARAT_DAYA', -0.86667, 134.08333), -- Manokwari
  ('BBPJN_PAPUA_PEGUNUNGAN', -2.53333, 140.71667), -- Jayapura
  ('BBPJN_SULSEL',           -5.13333, 119.41667), -- Makassar
  ('BBPJN_SUMSEL',           -2.98333, 104.75000), -- Palembang
  ('BBPJN_SUMUT',             3.58333,  98.66667), -- Medan
  ('BPJN_ACEH',               5.55000,  95.31667), -- Banda Aceh
  ('BPJN_BABEL',             -2.13333, 106.11667), -- Pangkalpinang
  ('BPJN_BANTEN',            -6.11667, 106.15000), -- Serang
  ('BPJN_BENGKULU',          -3.80000, 102.26667), -- Bengkulu
  ('BPJN_GORONTALO',          0.53333, 123.06667), -- Gorontalo
  ('BPJN_JAMBI',             -1.60000, 103.61667), -- Jambi
  ('BPJN_KALBAR',            -0.03333, 109.33333), -- Pontianak
  ('BPJN_KALSEL',            -3.31667, 114.58333), -- Banjarmasin
  ('BPJN_KALTENG',           -2.20000, 113.91667), -- Palangka Raya
  ('BPJN_KALTARA',            2.83333, 117.36667), -- Tanjung Selor
  ('BPJN_KEPRI',              0.91667, 104.45000), -- Tanjungpinang
  ('BPJN_LAMPUNG',           -5.43333, 105.26667), -- Bandar Lampung
  ('BPJN_MALUKU',            -3.70000, 128.18333), -- Ambon
  ('BPJN_MALUT',              0.78333, 127.36667), -- Ternate
  ('BPJN_NTB',               -8.58333, 116.11667), -- Mataram
  ('BPJN_NTT',              -10.16667, 123.58333), -- Kupang
  ('BPJN_PAPUA_SELATAN',     -8.50000, 140.40000), -- Merauke
  ('BPJN_PAPUA_TENGAH',      -3.36667, 135.50000), -- Nabire
  ('BPJN_RIAU',               0.53333, 101.45000), -- Pekanbaru
  ('BPJN_SULBAR',            -2.68333, 118.88333), -- Mamuju
  ('BPJN_SULTENG',           -0.90000, 119.86667), -- Palu
  ('BPJN_SULTRA',            -3.96667, 122.51667), -- Kendari
  ('BPJN_SULUT',              1.48333, 124.83333), -- Manado
  ('BPJN_SUMBAR',            -0.95000, 100.35000)  -- Padang
) as v(kode, lat, lon)
where b.kode = v.kode;
