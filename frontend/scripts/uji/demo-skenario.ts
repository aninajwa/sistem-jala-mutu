/**
 * Master demo scenario (one story for both packages). Paket A = latihan (33), Paket B = live demo (32).
 * Every value here is DUMMY / SIMULASI. Only identities differ between A and B (contract, serial numbers, file names).
 * The demo scripts and the generated docs (Master Script, Excel catalog) read their values from this file.
 */
export type DemoKey = 'A' | 'B' | 'C';
export const PAKET: Record<DemoKey, { id: string; kode: string; nama: string }> = {
  A: { id: '33', kode: 'DEMO-A-JBT-2026', nama: 'UJI ALUR LENGKAP' },
  B: { id: '32', kode: 'DEMO-B-JBT-2026', nama: 'UJI SURVEI JEMBATAN B' },
  // C = package with an open Tindakan Perbaikan case left on purpose (stops after the case is opened).
  C: { id: '34', kode: 'UJI-JBT-A-2026', nama: 'UJI SURVEI JEMBATAN A' },
};
export const demoKey = (): DemoKey => (process.env.JM_DEMO === 'B' || process.env.JM_DEMO === 'C' ? process.env.JM_DEMO : 'A');

/** Bridge object used in every stage (same object in A and B: it is the same simulated job). */
export const JEMBATAN = {
  nomor: 'JBT-SIM-01', nama: 'Jembatan Sungai Simulasi (DATA DUMMY)', ruasNomor: 'TEST-QA-P3-RUAS-001', ruasNama: 'SIMULASI TEST/QA PAKET #3',
  koordinat: '-6.200100, 106.800100', panjang: '42', lebar: '9', bentang: '2', tipeAtas: 'Rangka baja', tahun: '1998',
  jenisPemeriksaan: 'Rutin',
};

export const PERSONEL = {
  ketua: 'Ir. Rina Simulasi (Ahli Teknik Jembatan, DUMMY)',
  asisten: 'Dodi Simulasi, S.T. (Asisten Tenaga Ahli Jembatan, DUMMY)',
  instansi: 'PT Penyedia Simulasi (DATA DUMMY)',
};

export const alat = (k: DemoKey) => [
  { alat: 'Total Station', seri: `DEMO-${k}-TS-01`, tahun: '2023', kondisi: 'Baik', jenis: 'Referensi tahunan', pic: PERSONEL.ketua,
    kalibrasi: '2026-10-15', berlaku: '2027-10-14', metode: 'Kalibrasi pabrikan / laboratorium terakreditasi (SIMULASI)',
    sertifikat: `SIM-CERT-${k}-TS-2026`, buktiKalibrasi: `SIM-${k}-KAL-TS`, buktiKualifikasi: `SIM-${k}-SKK-RINA` },
  { alat: 'GPS Geodetik', seri: `DEMO-${k}-GPS-01`, tahun: '2024', kondisi: 'Baik', jenis: 'Referensi tahunan', pic: PERSONEL.asisten,
    kalibrasi: '2026-10-16', berlaku: '2027-10-15', metode: 'Uji titik kontrol BM terdekat (SIMULASI)',
    sertifikat: `SIM-CERT-${k}-GPS-2026`, buktiKalibrasi: `SIM-${k}-KAL-GPS`, buktiKualifikasi: `SIM-${k}-SKK-DODI` },
];

/** Tahap 1 checklist: text answers by label suffix, "Keberlakuan" of the optional items, radio preference. */
export const KALIBRASI_CHECKLIST = {
  teks: {
    'Tanggal Pemeriksaan': '2026-11-03', 'Nama Petugas': PERSONEL.ketua, 'Jabatan': 'Ketua Tim / Ahli Teknik Jembatan',
    'Instansi': PERSONEL.instansi, 'Nomor Jembatan': JEMBATAN.nomor, 'Nama Jembatan': JEMBATAN.nama,
    'Nomor Ruas Jalan': JEMBATAN.ruasNomor, 'Nama Ruas Jalan': JEMBATAN.ruasNama, 'Koordinat Jembatan': JEMBATAN.koordinat,
    'Panjang Jembatan': JEMBATAN.panjang, 'Lebar Jembatan': JEMBATAN.lebar, 'Jumlah Bentang': JEMBATAN.bentang,
    'Tipe Bangunan Atas': JEMBATAN.tipeAtas, 'Perkiraan Tahun Pembangunan': JEMBATAN.tahun,
    // M. Hasil uji sampling validasi lapangan: same condition value from surveyor and verifier (consistent result).
    '1, Elemen yang Divalidasi': 'Lantai kendaraan bentang 1', '1, Nilai Kondisi Tim Surveyor': '2', '1, Nilai Kondisi Verifikasi': '2',
    '2, Elemen yang Divalidasi': 'Sandaran bentang 1', '2, Nilai Kondisi Tim Surveyor': '1', '2, Nilai Kondisi Verifikasi': '1',
    '3, Elemen yang Divalidasi': 'Pangkal jembatan A1', '3, Nilai Kondisi Tim Surveyor': '2', '3, Nilai Kondisi Verifikasi': '2',
  } as Record<string, string>,
  tidakBerlaku: ['C.6', 'C.15', 'C.16', 'K.12', 'L.10'],
  berlaku: ['E.7', 'K.9', 'L.9'],
  pilihan: ['Rutin', 'Ya', 'Memenuhi', 'Lengkap', 'Sesuai', 'Baik', 'Berhasil', 'Diterima'],
};

/**
 * Tahap 2 · Validasi produksi Jembatan. Pass rules in src/workflow/model.ts (evaluateProductionTest, Jembatan):
 * sample 1 ≥ 2 spans and span > 6 m; sample 2 steel truss span > 40 m; sample 3 reinforced concrete span > 15 m; 4 report chapters.
 */
export const PRODUKSI = (k: DemoKey) => ({
  teks: {
    'Sampel 1 · ID / nama jembatan': `${JEMBATAN.nomor} · ${JEMBATAN.nama}`, 'Sampel 1 · Jumlah bentang': '2', 'Sampel 1 · Panjang bentang (m)': '21',
    'Sampel 1 · Referensi inventarisasi': `SIM-${k}-UJICOBA-INV-01`,
    'Sampel 2 · Jembatan rangka baja': 'JBT-SIM-02 · Jembatan Rangka Simulasi (DATA DUMMY)', 'Sampel 2 · Panjang bentang (m)': '45',
    'Sampel 2 · Referensi pemeriksaan detail': `SIM-${k}-UJICOBA-DET-02`,
    'Sampel 3 · Jembatan beton bertulang': 'JBT-SIM-03 · Jembatan Beton Simulasi (DATA DUMMY)', 'Sampel 3 · Panjang bentang (m)': '18',
    'Sampel 3 · Referensi pemeriksaan detail': `SIM-${k}-UJICOBA-DET-03`,
    'Laporan · BAB I Pendahuluan': 'Latar belakang, tujuan dan lingkup uji coba pemeriksaan jembatan (SIMULASI).',
    'Laporan · BAB II Hasil Uji Coba': '3 jembatan diperiksa: 1 inventarisasi, 2 detail; formulir, foto dan sketsa lengkap (SIMULASI).',
    'Laporan · BAB III Pembahasan & Evaluasi': 'Penilaian elemen konsisten antar pemeriksa; tidak ada selisih nilai kondisi (SIMULASI).',
    'Laporan · BAB IV Kesimpulan & Saran': 'Tim dan metode memenuhi syarat untuk produksi pemeriksaan Rutin (SIMULASI).',
    'Lampiran formulir, foto & sketsa': `SIM-${k}-LAMPIRAN-UJICOBA`,
    'Referensi hasil uji': `SIM-${k}-LAPORAN-UJICOBA-JBT`,
  } as Record<string, string>,
  centang: ['Personel pemeriksa dinyatakan memenuhi hasil uji coba', 'Laporan uji coba Jembatan lengkap', 'Data hasil uji telah diproses',
    'Lokasi / data jembatan konsisten dengan LRS', 'Identitas, inventarisasi dan formulir sesuai jenis pemeriksaan', 'Bukti foto dan konsistensi penilaian elemen ditinjau'],
  sumber: 'Lampiran / bukti kegiatan',
  catatan: 'Uji coba pemeriksaan 3 jembatan selesai; laporan dan lampiran diunggah (SIMULASI).',
});

export const KEPUTUSAN_T2 = (k: DemoKey) => ({
  ba: `BA-SIM-${k}/T2/001`,
  catatan: 'Tiga sampel uji coba memenuhi karakteristik KAK (2 bentang >6 m, rangka baja >40 m, beton >15 m); laporan BAB I-IV dan lampiran lengkap. Alat dan metode disetujui (SIMULASI).',
});

/** Survey schedule set in Tahap 3B: two 14-day Verval periods (04-17 Nov and 18 Nov-01 Dec 2026). */
export const JADWAL = { mulai: '2026-11-04', selesai: '2026-11-17' }; // one 14-day Verval period: all Tahap 3A records fall in it

const HARIAN_ID = ['JBT-SIM-01', 'JBT-SIM-02', 'JBT-SIM-03', 'JBT-SIM-04', 'JBT-SIM-05'];
const HARIAN_NAMA = ['Jembatan Sungai Simulasi', 'Jembatan Rangka Simulasi', 'Jembatan Beton Simulasi', 'Jembatan Kali Simulasi', 'Jembatan Ciliwung Simulasi'];
const PERSEN = ['personil', 'peralatan', 'prosedur inventarisasi', 'prosedur pemeriksaan detail', 'prosedur pemeriksaan rutin', 'dokumentasi visual',
  'penilaian tingkat kerusakan', 'penilaian NK', 'penilaian SRKFP', 'pengunggahan data', 'antar inspektor', 'terhadap referensi'];
/**
 * Tahap 3B · Konsistensi (Penyedia), period 1. Bridges 1-5 of the period are evaluated; every item "Ya",
 * C.4 (replacement staff) and H.10 (drone) do not apply. The 3B finding on JBT-SIM-04 comes later from Balai's sampling,
 * not from this self-check.
 */
export const KONSISTENSI = {
  teks: {
    'Periode Evaluasi Konsistensi': 'Periode 1 · 4-17 November 2026', 'Tanggal Evaluasi': '2026-11-12', 'Nama Evaluator': PERSONEL.ketua,
    'Jabatan': 'Ketua Tim / Ahli Teknik Jembatan', 'Instansi': PERSONEL.instansi,
    ...Object.fromEntries(HARIAN_ID.flatMap((id, i) => [[`${i + 1}, Nomor Jembatan`, id], [`${i + 1}, Nama Jembatan`, `${HARIAN_NAMA[i]} (DATA DUMMY)`],
      [`${i + 1}, Tipe Bangunan Atas`, i === 2 ? 'Gelagar beton bertulang' : 'Rangka baja'], [`${i + 1}, Jenis Pemeriksaan*`, 'Rutin'], [`${i + 1}, Nama Inspektor`, PERSONEL.asisten]])),
    'C.6, Keterangan': '2',
    // M. two inspectors on the same element: same condition value. N. field team against the reference value.
    ...Object.fromEntries([1, 2].flatMap(i => [[`M. HASIL UJI KONSISTENSI ANTAR INSPEKTOR, ${i}, Jembatan`, HARIAN_ID[i - 1]],
      [`M. HASIL UJI KONSISTENSI ANTAR INSPEKTOR, ${i}, Elemen yang Diuji`, i === 1 ? 'Lantai kendaraan' : 'Sandaran'],
      [`M. HASIL UJI KONSISTENSI ANTAR INSPEKTOR, ${i}, Inspektor 1`, '2'], [`M. HASIL UJI KONSISTENSI ANTAR INSPEKTOR, ${i}, Inspektor 2`, '2'],
      [`M. HASIL UJI KONSISTENSI ANTAR INSPEKTOR, ${i}, Selisih NK`, '0'], [`M. HASIL UJI KONSISTENSI ANTAR INSPEKTOR, ${i}, Status*`, 'Konsisten'],
      [`N. HASIL UJI KONSISTENSI TERHADAP REFERENSI, ${i}, Jembatan`, HARIAN_ID[i - 1]],
      [`N. HASIL UJI KONSISTENSI TERHADAP REFERENSI, ${i}, Elemen yang Diuji`, i === 1 ? 'Lantai kendaraan' : 'Sandaran'],
      [`N. HASIL UJI KONSISTENSI TERHADAP REFERENSI, ${i}, NK Tim Lapangan`, '2'], [`N. HASIL UJI KONSISTENSI TERHADAP REFERENSI, ${i}, NK Referensi`, '2'],
      [`N. HASIL UJI KONSISTENSI TERHADAP REFERENSI, ${i}, Selisih NK`, '0'], [`N. HASIL UJI KONSISTENSI TERHADAP REFERENSI, ${i}, Status*`, 'Konsisten']])),
    'Jumlah jembatan yang dievaluasi, Nilai': '5',
    ...Object.fromEntries(PERSEN.map(p => [`Persentase konsistensi ${p} (%), Nilai`, '100'])),
    'Q.2. Rekomendasi Peningkatan Konsistensi': 'Pertahankan briefing pagi dan format foto yang sama untuk semua inspektor (SIMULASI).',
    'Evaluator, Nama': PERSONEL.ketua, 'Evaluator, Tanggal': '2026-11-12',
    'Ahli Teknik Jembatan, Nama': PERSONEL.ketua, 'Ahli Teknik Jembatan, Tanggal': '2026-11-12',
  } as Record<string, string>,
  tidakBerlaku: ['C.4', 'H.10'],
  berlaku: [] as string[],
  pilihan: ['Ya', 'Konsisten'],
};

/**
 * Tahap 3B · V&V Internal (Penyedia), period 1, on the first bridge of the period. No special inspection (section H),
 * no widening, no emergency action in this simulated period.
 */
export const VV_INTERNAL = {
  teks: {
    'Periode Verifikasi Internal': 'Periode 1 · 4-17 November 2026', 'Tanggal Verifikasi': '2026-11-13', 'Nama Petugas Verifikasi': PERSONEL.ketua,
    'Jabatan': 'Ketua Tim / Ahli Teknik Jembatan', 'Tim Penyedia Jasa': PERSONEL.instansi,
    'Nomor Jembatan': JEMBATAN.nomor, 'Nama Jembatan': JEMBATAN.nama, 'Nomor Ruas Jalan': JEMBATAN.ruasNomor, 'Nama Ruas Jalan': JEMBATAN.ruasNama,
    'Koordinat Jembatan': JEMBATAN.koordinat, 'Panjang Jembatan': JEMBATAN.panjang, 'Lebar Jembatan': JEMBATAN.lebar, 'Jumlah Bentang': JEMBATAN.bentang,
    'Tipe Bangunan Atas': JEMBATAN.tipeAtas, 'Tahun Pembangunan': JEMBATAN.tahun,
    'Tim Pelaksana Survei': `${PERSONEL.ketua}; ${PERSONEL.asisten}`, 'Tanggal Pelaksanaan Survei': '2026-11-04',
    // M. at least one row: the only damage noted in the period (minor).
    'M. ANALISIS KERUSAKAN STRUKTURAL, 1, Komponen': 'Bangunan atas', 'M. ANALISIS KERUSAKAN STRUKTURAL, 1, Elemen': 'Lantai kendaraan bentang 1',
    'M. ANALISIS KERUSAKAN STRUKTURAL, 1, Jenis Kerusakan': 'Retak rambut permukaan', 'M. ANALISIS KERUSAKAN STRUKTURAL, 1, NK': '1',
    'M. ANALISIS KERUSAKAN STRUKTURAL, 1, Bukti Visual': 'Foto SIM-LANTAI-01', 'M. ANALISIS KERUSAKAN STRUKTURAL, 1, Status Validasi': 'Valid',
  } as Record<string, string>,
  tidakBerlaku: ['E.2', 'F.14', 'F.15', 'G.7', 'G.8', 'H.', 'H.5', 'H.6', 'H.7'],
  berlaku: ['D.9', 'J.4'],
  pilihan: ['Rutin', 'Ya', 'Lengkap', 'Wajar', 'Sesuai', 'Memadai', 'Konsisten', 'Berhasil', 'Disetujui untuk penyerahan ke Pengguna Jasa'],
};

/** Balai staff in the simulation (names only; the logins come from the test accounts). */
export const BALAI = { pic: 'Andi Simulasi (PIC Balai, DUMMY)', ppk: 'PPK Ujian DKI-Jabar' };

/**
 * Tindakan Perbaikan kasus 1 (main case): Balai samples JBT-SIM-04 in the Tahap 3B joint inspection and finds the
 * damage photos incomplete (right railing and abutment A2 not photographed). Balai records "Temuan"; the app opens the case.
 */
export const KASUS1 = {
  sampel: 'JBT-SIM-04',
  temuan: 'Foto kerusakan JBT-SIM-04 tidak lengkap: sandaran kanan dan pangkal A2 tidak terfoto, sehingga nilai kondisi kedua elemen tidak dapat diverifikasi (SIMULASI).',
  dampak: 'NK sandaran dan pangkal A2 JBT-SIM-04 belum dapat diterima',
  tindakan: 'Lengkapi foto kerusakan kedua elemen dan unggah ulang formulir A3 JBT-SIM-04',
  target: '2026-11-20',
  // Penyedia proposal (Rencana tindakan). Validitas "Tidak": the NK of both elements cannot be accepted until re-photographed
  // (correctionActionPolicy: re-taking photos is offered only when the affected data is not valid).
  pj: PERSONEL.ketua, akar: 'Personel', validitas: 'Tidak', aksi: 'Ambil ulang foto/video',
  rencana: 'Tim kembali ke JBT-SIM-04 pada 19 November 2026, memotret sandaran kanan dan pangkal A2 sesuai format foto kerusakan (tampak dekat + tampak jauh + penanda lokasi), lalu mengunggah ulang formulir A3 JBT-SIM-04 beserta foto. Bukti: berkas foto dan formulir A3 revisi (SIMULASI).',
  bukti: 'Rencana pengambilan ulang foto JBT-SIM-04 terlampir; foto akan diunggah setelah pelaksanaan (SIMULASI).',
};

/**
 * Tahap 3B · V&V Bersama (Balai, "Pemeriksaan Bersama"), period 1. fase 'temuan': first review, D.5 photo evidence "Tidak"
 * on JBT-SIM-04 → overall "Perlu perbaikan". fase 'tutup': after the corrective action is closed, the same form is updated.
 */
export const BERSAMA = (fase: 'temuan' | 'tutup') => {
  const ok = fase === 'tutup';
  const progres: [string, string, string, string][] = [
    ['Jumlah jembatan inventarisasi s.d. periode sebelumnya', '0', '0', '0'], ['Jumlah jembatan inventarisasi periode ini', '0', '0', '0'],
    ['Jumlah jembatan detail s.d. periode sebelumnya', '0', '0', '0'], ['Jumlah jembatan detail periode ini', '0', '0', '0'],
    ['Jumlah jembatan rutin s.d. periode sebelumnya', '0', '0', '0'], ['Jumlah jembatan rutin periode ini', '6', '6', '100'],
    ['Jumlah jembatan khusus s.d. periode sebelumnya', '0', '0', '0'], ['Jumlah jembatan khusus periode ini', '0', '0', '0'],
    ['Total jembatan terperiksa s.d. saat ini', '6', '6', '100'], ['Total jembatan target keseluruhan', '12', '6', '50'],
    ['Sisa jembatan yang belum diperiksa', '6', '6', '50'],
  ];
  const nk: [string, string, string][] = [['NK 0 (Tidak ada kerusakan)', '0', '0'], ['NK 1 (Rusak ringan)', '4', '67'], ['NK 2 (Rusak sedang)', '2', '33'],
    ['NK 3 (Rusak berat)', '0', '0'], ['NK 4 (Runtuh)', '0', '0'], ['yang perlu tindakan darurat', '0', '0'], ['yang perlu pemeriksaan khusus', '0', '0']];
  return {
    teks: {
      'Tanggal Verifikasi': ok ? '2026-11-21' : '2026-11-18', 'Petugas Verifikasi': BALAI.pic,
      'Perwakilan Penyedia Jasa': PERSONEL.ketua, 'Perwakilan Pengguna Jasa': BALAI.pic,
      ...Object.fromEntries(HARIAN_ID.flatMap((id, i) => {
        const b = `B. JEMBATAN YANG DIPERIKSA DALAM PERIODE 2 MINGGUAN, ${i + 1}`;
        return [[`${b}, Nomor Jembatan`, id], [`${b}, Nama Jembatan`, `${HARIAN_NAMA[i]} (DATA DUMMY)`], [`${b}, Ruas Jalan`, JEMBATAN.ruasNomor],
          [`${b}, Jenis Pemeriksaan*`, 'Rutin'], [`${b}, Tanggal Pemeriksaan`, ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-09', '2026-11-10'][i]],
          [`${b}, Tim Pemeriksa`, PERSONEL.asisten]];
      })),
      'I. HASIL SAMPLING VERIFIKASI, 1, Jembatan': KASUS1.sampel, 'I. HASIL SAMPLING VERIFIKASI, 1, Elemen': 'Sandaran kanan',
      'I. HASIL SAMPLING VERIFIKASI, 1, NK Pemeriksaan': '2', 'I. HASIL SAMPLING VERIFIKASI, 1, NK Verifikasi': '2', 'I. HASIL SAMPLING VERIFIKASI, 1, Selisih': '0',
      'I. HASIL SAMPLING VERIFIKASI, 1, Status*': ok ? 'Sesuai (foto lengkap setelah perbaikan)' : 'Belum dapat diverifikasi (foto tidak ada)',
      'L. TEMUAN DAN TINDAKAN PERBAIKAN, 1, Temuan': KASUS1.temuan, 'L. TEMUAN DAN TINDAKAN PERBAIKAN, 1, Jembatan Terkait': KASUS1.sampel,
      'L. TEMUAN DAN TINDAKAN PERBAIKAN, 1, Dampak': KASUS1.dampak, 'L. TEMUAN DAN TINDAKAN PERBAIKAN, 1, Tindakan Perbaikan': KASUS1.tindakan,
      'L. TEMUAN DAN TINDAKAN PERBAIKAN, 1, PIC': PERSONEL.ketua, 'L. TEMUAN DAN TINDAKAN PERBAIKAN, 1, Target Penyelesaian': ok ? `${KASUS1.target} (selesai)` : KASUS1.target,
      ...Object.fromEntries(progres.flatMap(([p, t, r, s]) => [[`${p}, Target`, t], [`${p}, Realisasi`, r], [`${p}, Persentase`, s]])),
      ...Object.fromEntries(nk.flatMap(([p, j, s]) => { const row = p.startsWith('NK') ? `Jembatan dengan ${p}` : `Jembatan ${p}`; return [[`${row}, Jumlah`, j], [`${row}, Persentase`, s]]; })),
      'O.2. Rekomendasi': ok ? 'Periode 1 diterima setelah foto JBT-SIM-04 dilengkapi (SIMULASI).' : 'Lengkapi foto kerusakan JBT-SIM-04 sebelum periode diterima (SIMULASI).',
      'P. RENCANA KERJA PERIODE BERIKUTNYA, 1, Kegiatan': 'Pemeriksaan Rutin periode 2', 'P. RENCANA KERJA PERIODE BERIKUTNYA, 1, Jumlah Jembatan': '6',
      'P. RENCANA KERJA PERIODE BERIKUTNYA, 1, Lokasi': JEMBATAN.ruasNomor, 'P. RENCANA KERJA PERIODE BERIKUTNYA, 1, Target Selesai': JADWAL.selesai,
      'P. RENCANA KERJA PERIODE BERIKUTNYA, 1, PIC': PERSONEL.ketua,
      'Perwakilan Penyedia Jasa, Nama': PERSONEL.ketua, 'Perwakilan Penyedia Jasa, Tanggal': ok ? '2026-11-21' : '2026-11-18',
      'Perwakilan Pengguna Jasa, Nama': BALAI.pic, 'Perwakilan Pengguna Jasa, Tanggal': ok ? '2026-11-21' : '2026-11-18',
    } as Record<string, string>,
    tidakBerlaku: ['D.8', 'D.10', 'G.7', 'G.8', 'G.9', 'H.8', 'J.5'],
    berlaku: [] as string[],
    pilihan: ['Ya', 'Lengkap', 'Baik', 'Sesuai', 'Sesuai Target', 'Diterima'],
    khusus: ok ? {} : { 'D.5': 'Tidak', 'Kelengkapan Dokumentasi': 'Perlu Perbaikan', 'Status Keseluruhan': 'Perlu perbaikan' } as Record<string, string>,
  };
};

/**
 * Tahap 3A · daily records: 6 routine inspections (Pemeriksaan Rutin) on 6 simulated bridges in the first 14-day
 * Verval period. Record 1 is the one typed live in the demo; records 2-6 are prepared beforehand through the same form.
 * JBT-SIM-04 is the record Balai later samples and finds incomplete photo evidence on (Tindakan Perbaikan kasus 1).
 */
export const HARIAN = (k: DemoKey) => [
  ['2026-11-04', 'JBT-SIM-01', 'Jembatan Sungai Simulasi', '106.800100', '-6.200100'],
  ['2026-11-05', 'JBT-SIM-02', 'Jembatan Rangka Simulasi', '106.812300', '-6.204500'],
  ['2026-11-06', 'JBT-SIM-03', 'Jembatan Beton Simulasi', '106.824600', '-6.209800'],
  ['2026-11-09', 'JBT-SIM-04', 'Jembatan Kali Simulasi', '106.836900', '-6.213200'],
  ['2026-11-10', 'JBT-SIM-05', 'Jembatan Ciliwung Simulasi', '106.849100', '-6.218700'],
  ['2026-11-11', 'JBT-SIM-06', 'Jembatan Pasar Simulasi', '106.861400', '-6.222900'],
].map(([tanggal, id, nama, lon, lat], i) => ({
  tanggal, waktu: '08:30', jalur: `${id} · ${nama} (DATA DUMMY)`, panjangKm: '0', operator: PERSONEL.ketua, pengemudi: 'Agus Simulasi (DUMMY)',
  poi: `${nama} (DATA DUMMY)`, alat: 'Total Station', cuaca: 'Cerah', arah: 'Normal',
  teknis: {
    assetId: `${id} · ${nama}`, roadNumber: JEMBATAN.ruasNomor, stationing: `STA 1+${String(200 + i * 350).padStart(3, '0')}`, longitude: lon, latitude: lat,
    evidence: `SIM-${k}-HARIAN-${id}`, inspection: 'Rutin', routineForm: `SIM-${k}-A3-${id}`,
    routineAdministration: `Nomor ${id}, ruas ${JEMBATAN.ruasNomor}, Balai uji (SIMULASI).`,
    routineSecurity: 'Tidak ada gerusan atau penurunan pangkal yang mengancam (SIMULASI).',
    routineSafety: 'Sandaran dan rambu lengkap, lantai kendaraan tidak licin (SIMULASI).',
    routineComfort: 'Sambungan siar muai rata, tidak ada lubang di lantai (SIMULASI).',
    routineOngoingWorks: 'Tidak ada penanganan berjalan.', routineSocial: 'Tidak ada aktivitas masyarakat yang membebani jembatan (SIMULASI).',
    routineInventoryUpdate: 'Tidak ada.', routineDetailUpdate: 'Tidak ada.', routineEmergency: 'Tidak', routineSpecial: 'Tidak',
  } as Record<string, string>,
  ringkasan: `Pemeriksaan rutin ${id}: kondisi baik, foto 12 lembar (SIMULASI).`, pengganggu: 'Tidak ada', kejadian: 'Tidak ada kejadian khusus',
}));

/**
 * Tahap 4 · Penyiapan data & gerbang RNI/LRS (Penyedia). Thresholds from evaluateLrsGate (model.ts): length deviation ≤30 m,
 * SHP/GeoJSON, 0 topology errors, RNI validated ≥7 days before upload, raw and cleaned kept apart.
 */
export const TAHAP4 = (k: DemoKey) => ({
  raw: `DEMO-${k}-JBT-RAW-P1.zip (DATA DUMMY)`, tervalidasi: `DEMO-${k}-JBT-CLEAN-P1.zip (DATA DUMMY)`, visual: `DEMO-${k}-JBT-FOTO-P1 (SIMULASI)`,
  deviasi: '0', format: 'GeoJSON', topologi: '0', tanggalRni: '2026-11-20',
  bukti: `Unggah SMD Jembatan simulasi DEMO-${k} · 2026-12-04 · status VALID (SIMULASI, bukan unggahan resmi)`,
  serah: `SRH-SIM-${k}/T4/001 · serah berkas data Jembatan untuk Audit Tingkat 2 (SIMULASI)`,
});

/**
 * Tahap 4 · V&V Bertahap (PIC Balai) on the whole simulated survey: 6 routine inspections, no inventory or detail
 * inspection (sections E and F: N/A), sample JBT-SIM-04 verified after Tindakan Perbaikan kasus 1.
 */
const BT = 'B. RINGKASAN PEMERIKSAAN JEMBATAN', NP = 'N. EVALUASI PROGRESS PEKERJAAN', KN = 'K. ANALISIS KESESUAIAN NILAI KONDISI (NK)', OR = 'O. PENILAIAN RISIKO KONDISI JEMBATAN';
export const VV_BERTAHAP = {
  teks: {
    'Periode Verifikasi': 'Tahap penyerahan data · 4-17 November 2026', 'Tanggal Verifikasi': '2026-12-02',
    'Perwakilan Penyedia Jasa': PERSONEL.ketua, 'Perwakilan Pengguna Jasa': BALAI.pic, 'Perwakilan PPK Fisik': BALAI.ppk,
    ...Object.fromEntries(['Inventarisasi', 'Detail', 'Rutin', 'Khusus', 'Total'].flatMap(j => {
      const n = j === 'Rutin' || j === 'Total' ? '6' : '0';
      return [[`${BT}, ${j}, Target (unit)`, n], [`${BT}, ${j}, Realisasi (unit)`, n], [`${BT}, ${j}, Persentase`, n === '6' ? '100' : '0'], [`${BT}, ${j}, Keterangan`, n === '6' ? 'Pemeriksaan Rutin selesai' : 'Tidak dalam lingkup']];
    })),
    'C. SAMPLING JEMBATAN YANG DIVERIFIKASI, 1, Nomor Jembatan': KASUS1.sampel, 'C. SAMPLING JEMBATAN YANG DIVERIFIKASI, 1, Nama Jembatan': 'Jembatan Kali Simulasi (DATA DUMMY)',
    'C. SAMPLING JEMBATAN YANG DIVERIFIKASI, 1, Ruas Jalan': JEMBATAN.ruasNomor, 'C. SAMPLING JEMBATAN YANG DIVERIFIKASI, 1, Jenis Pemeriksaan*': 'Rutin',
    'C. SAMPLING JEMBATAN YANG DIVERIFIKASI, 1, NK': '2', 'C. SAMPLING JEMBATAN YANG DIVERIFIKASI, 1, Nama Inspektor': PERSONEL.asisten,
    'C. SAMPLING JEMBATAN YANG DIVERIFIKASI, 1, Metode Verifikasi**': 'Pemeriksaan lapangan bersama',
    'J. HASIL SAMPLING VERIFIKASI LAPANGAN, 1, Jembatan': KASUS1.sampel, 'J. HASIL SAMPLING VERIFIKASI LAPANGAN, 1, Elemen': 'Sandaran kanan',
    'J. HASIL SAMPLING VERIFIKASI LAPANGAN, 1, NK Penyedia Jasa': '2', 'J. HASIL SAMPLING VERIFIKASI LAPANGAN, 1, NK Verifikasi': '2',
    'J. HASIL SAMPLING VERIFIKASI LAPANGAN, 1, Selisih': '0', 'J. HASIL SAMPLING VERIFIKASI LAPANGAN, 1, Status*': 'Sesuai',
    [`${KN}, Total elemen yang diverifikasi, Jumlah`]: '2', [`${KN}, Total elemen yang diverifikasi, Persentase`]: '100', [`${KN}, Total elemen yang diverifikasi, Keterangan`]: 'Sandaran kanan dan pangkal A2',
    [`${KN}, Elemen dengan NK sesuai, Jumlah`]: '2', [`${KN}, Elemen dengan NK sesuai, Persentase`]: '100',
    [`${KN}, Elemen dengan selisih NK minor, Jumlah`]: '0', [`${KN}, Elemen dengan selisih NK minor, Persentase`]: '0',
    [`${KN}, Elemen dengan selisih NK major, Jumlah`]: '0', [`${KN}, Elemen dengan selisih NK major, Persentase`]: '0',
    [`${KN}, Akurasi penilaian NK (%), Jumlah`]: '100', [`${KN}, Akurasi penilaian NK (%), Persentase`]: '100',
    [`${KN}, Jembatan yang memerlukan survei ulang, Jumlah`]: '0', [`${KN}, Jembatan yang memerlukan survei ulang, Persentase`]: '0',
    // L. seven trust aspects, each at level 3 (Tinggi), matching the "Tinggi" conclusion.
    ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`L. HASIL PENILAIAN TINGKAT KEPERCAYAAN DATA, ${i + 1}, Skor`, '3'])),
    [`${OR}, Risiko Tinggi (NK ≥ 3), Tindakan yang Direkomendasikan`]: 'Tidak ada',
    [`${OR}, Risiko Sedang (NK 2), Tindakan yang Direkomendasikan`]: 'Pemeliharaan rutin sandaran dan pangkal (SIMULASI)',
    [`${OR}, Risiko Rendah (NK ≤ 1), Tindakan yang Direkomendasikan`]: 'Pemeliharaan rutin',
    [`${OR}, Memerlukan Tindakan Darurat, Tindakan yang Direkomendasikan`]: 'Tidak ada',
    [`${OR}, Memerlukan Pemeriksaan Khusus, Tindakan yang Direkomendasikan`]: 'Tidak ada',
    ...Object.fromEntries([['inventarisasi', '0'], ['detail', '0'], ['rutin', '6'], ['khusus', '0']].flatMap(([j, n]) => {
      const r = `${NP}, Jumlah jembatan ${j} s.d. tahap ini`; return [[`${r}, Target`, n], [`${r}, Realisasi`, n], [`${r}, Persentase`, n === '6' ? '100' : '0']];
    })),
    [`${NP}, Total jembatan terperiksa s.d. tahap ini, Target`]: '6', [`${NP}, Total jembatan terperiksa s.d. tahap ini, Realisasi`]: '6', [`${NP}, Total jembatan terperiksa s.d. tahap ini, Persentase`]: '100',
    [`${NP}, Total jembatan target keseluruhan, Target`]: '6', [`${NP}, Total jembatan target keseluruhan, Realisasi`]: '6', [`${NP}, Total jembatan target keseluruhan, Persentase`]: '100',
    [`${NP}, Sisa jembatan yang belum diperiksa, Target`]: '0', [`${NP}, Sisa jembatan yang belum diperiksa, Realisasi`]: '0', [`${NP}, Sisa jembatan yang belum diperiksa, Persentase`]: '0',
    [`${NP}, Kemajuan pekerjaan secara keseluruhan (%), Target`]: '100', [`${NP}, Kemajuan pekerjaan secara keseluruhan (%), Realisasi`]: '100', [`${NP}, Kemajuan pekerjaan secara keseluruhan (%), Persentase`]: '100',
    [`${OR}, Risiko Tinggi (NK ≥ 3), Jumlah Jembatan`]: '0', [`${OR}, Risiko Tinggi (NK ≥ 3), Persentase`]: '0',
    [`${OR}, Risiko Sedang (NK 2), Jumlah Jembatan`]: '2', [`${OR}, Risiko Sedang (NK 2), Persentase`]: '33',
    [`${OR}, Risiko Rendah (NK ≤ 1), Jumlah Jembatan`]: '4', [`${OR}, Risiko Rendah (NK ≤ 1), Persentase`]: '67',
    [`${OR}, Memerlukan Tindakan Darurat, Jumlah Jembatan`]: '0', [`${OR}, Memerlukan Tindakan Darurat, Persentase`]: '0',
    [`${OR}, Memerlukan Pemeriksaan Khusus, Jumlah Jembatan`]: '0', [`${OR}, Memerlukan Pemeriksaan Khusus, Persentase`]: '0',
    'P.2. Rekomendasi Tindak Lanjut': 'Data Jembatan siap diaudit (Audit Tingkat 1). Pertahankan format foto kerusakan hasil Tindakan Perbaikan kasus 1 (SIMULASI).',
    'Q. RENCANA TINDAK LANJUT, 1, Kegiatan': 'Audit Tingkat 1 oleh Penyedia Jasa', 'Q. RENCANA TINDAK LANJUT, 1, Jembatan Terkait': 'JBT-SIM-01 s.d. JBT-SIM-06',
    'Q. RENCANA TINDAK LANJUT, 1, Penanggung Jawab': PERSONEL.ketua, 'Q. RENCANA TINDAK LANJUT, 1, Target Penyelesaian': '2026-12-09', 'Q. RENCANA TINDAK LANJUT, 1, Status': 'Direncanakan',
    'R. PERSETUJUAN, Perwakilan Penyedia Jasa, Nama': PERSONEL.ketua, 'R. PERSETUJUAN, Perwakilan Penyedia Jasa, Tanggal': '2026-12-02',
    'R. PERSETUJUAN, Perwakilan Pengguna Jasa, Nama': BALAI.pic, 'R. PERSETUJUAN, Perwakilan Pengguna Jasa, Tanggal': '2026-12-02',
    'R. PERSETUJUAN, Perwakilan PPK Fisik, Nama': BALAI.ppk, 'R. PERSETUJUAN, Perwakilan PPK Fisik, Tanggal': '2026-12-02',
    'R. PERSETUJUAN, Quality Control, Nama': 'QC Simulasi (DUMMY)', 'R. PERSETUJUAN, Quality Control, Tanggal': '2026-12-02',
    'R. PERSETUJUAN, Pejabat Pembuat Komitmen, Nama': BALAI.ppk, 'R. PERSETUJUAN, Pejabat Pembuat Komitmen, Tanggal': '2026-12-02',
  } as Record<string, string>,
  tidakBerlaku: ['D.7'],
  berlaku: [] as string[],
  pilihan: ['Ya', 'Sesuai', 'Lengkap', 'Memadai', 'Berhasil', 'Sesuai Target', 'Tinggi', 'Tahap 3 (100%)', 'Diterima'],
  // Only routine inspections in this package: inventory (E) and detail (F) checks do not apply.
  khusus: Object.fromEntries([...Array.from({ length: 10 }, (_, i) => `E.${i + 1}`), ...Array.from({ length: 15 }, (_, i) => `F.${i + 1}`)].map(n => [n, 'N/A'])) as Record<string, string>,
};

/**
 * Tahap 5 · Audit Mutu per level. Level 1 = Penyedia (audit internal), 2 = PIC Balai, 3 = Direktorat.
 * Kasus 2: Balai rejects Audit tingkat 2 for the first sampled bridge (element dimensions not measured on the form);
 * the Penyedia proposal is first returned for revision, then approved (demo-kasus2.ts).
 */
export const AUDIT = (k: DemoKey, level: 1 | 2 | 3) => ({
  ba: level === 1 ? `AUD1-SIM-${k}/INT/001` : `BA-SIM-${k}/AUD${level}/001`,
  catatan: level === 1 ? 'Audit internal Penyedia: 5 rekaman Jembatan diperiksa, checklist audit lengkap (SIMULASI).'
    : level === 2 ? 'Audit tingkat 2 Balai: sampel Jembatan valid, checklist audit lengkap (SIMULASI).'
    : 'Audit tingkat 3 Direktorat: sampel Jembatan valid, tingkat kepercayaan data memadai (SIMULASI).',
  buktiSampel: `SIM-${k}-AUD${level}-FOTO`,
  catatanTolak: 'Sampel pertama: dimensi kerusakan pada formulir A3 tidak diukur, nilai kondisi tidak dapat diverifikasi (SIMULASI).',
  alasanTolak: 'Dimensi kerusakan elemen pada formulir A3 sampel pertama tidak diukur; NK elemen tidak dapat diverifikasi. Lengkapi pengukuran dan unggah ulang formulir (SIMULASI).',
  frm01: `FRM-01-SIM-${k}-001`,
  skor: '85',
});

/** Tahap 5 audit checklist (Checklist Audit Data untuk Survei Jembatan): header, audited bridges and all items "Ya". */
export const AUDIT_FORM = (level: 1 | 2 | 3) => ({
  teks: {
    'Lokasi': `${JEMBATAN.ruasNomor} · ${JEMBATAN.ruasNama}`, 'Pelaksana Survei': PERSONEL.instansi, 'Periode Audit': '2026-11-25 s.d. 2026-11-27',
    '2. Data Jembatan yang Diaudit, 1, No.': '1', '2. Data Jembatan yang Diaudit, 1, Nama Jembatan': JEMBATAN.nama,
    '2. Data Jembatan yang Diaudit, 1, Nomor Jembatan': JEMBATAN.nomor, '2. Data Jembatan yang Diaudit, 1, Lokasi (Ruas Jalan)': JEMBATAN.ruasNama,
    '2. Data Jembatan yang Diaudit, 1, Jenis Pemeriksaan (Inventarisasi/Detail/Rutin/Khusus)': 'Rutin',
    '10. Persetujuan, Auditor, Nama': level === 1 ? PERSONEL.ketua : level === 2 ? BALAI.pic : 'Auditor Direktorat Simulasi (DUMMY)',
    '10. Persetujuan, Auditor, Tanggal': '2026-11-27',
  } as Record<string, string>,
  tidakBerlaku: [] as string[], berlaku: [] as string[], pilihan: ['Ya'],
});

/**
 * Tindakan Perbaikan kasus 2 (return mechanism): from Balai's Audit tingkat 2 rejection (first sampled bridge).
 * The first proposal does not say how the dimensions are measured; Balai returns it for revision. The revised proposal
 * names the method and the evidence, and Balai approves it. Action "Penilaian ulang (re-rating)", data validity "Tidak".
 */
export const KASUS2 = {
  pj: PERSONEL.ketua, akar: 'Personel', validitas: 'Tidak', aksi: 'Penilaian ulang (re-rating)', target: '2026-11-30',
  rencana1: 'Tim melengkapi dimensi kerusakan pada formulir A3 jembatan sampel (SIMULASI).',
  bukti1: 'Formulir A3 akan diperbarui (SIMULASI).',
  alasanKembali: 'Usulan dikembalikan: cara pengukuran dimensi kerusakan, alat ukur, dan bukti pembanding (NK awal vs NK hasil penilaian ulang) belum dijelaskan (SIMULASI).',
  rencana2: 'Tim kembali ke jembatan sampel pada 28 November 2026, mengukur dimensi kerusakan setiap elemen dengan meteran dan kaliper (panjang, lebar, kedalaman), memotret dengan penanda ukur, lalu menilai ulang NK elemen. Bukti: formulir A3 revisi, foto berpenanda ukur, dan tabel NK awal vs NK hasil penilaian ulang (SIMULASI).',
  bukti2: 'Rencana pengukuran ulang dan format tabel pembanding NK terlampir (SIMULASI).',
  setuju: 'Revisi usulan menjelaskan metode ukur, alat, dan pembanding NK; disetujui untuk dilaksanakan (SIMULASI).',
  pelaksanaan: 'Dimensi kerusakan elemen diukur ulang pada 28 November 2026 (meteran dan kaliper), foto berpenanda ukur diambil, formulir A3 diperbarui. NK elemen dinilai ulang; tidak ada perubahan NK keseluruhan (SIMULASI).',
};

/** Tahap 6 · Penerimaan: handover per survey, terms T1–T4 (contract weights), final report, Balai's final acceptance. */
export const TAHAP6 = (k: DemoKey) => ({
  cakupan: `${JEMBATAN.ruasNomor} · 6 jembatan (JBT-SIM-01 s.d. JBT-SIM-06) · periode 4-17 November 2026 (SIMULASI)`,
  buktiQa: `BA-SIM-${k}/T3B/P1/001; AUD1-SIM-${k}/INT/001; BA-SIM-${k}/AUD2/001; BA-SIM-${k}/AUD3/001; SRH-SIM-${k}/T4/001 (SIMULASI)`,
  laporan: `LAP-AKHIR-SIM-${k}-2026 · Laporan Akhir Survei Kondisi Jembatan (SIMULASI)`,
  termin: {
    T1: ['Mobilisasi, kalibrasi alat, uji produksi, laporan pendahuluan selesai (SIMULASI)', '2026-11-03'],
    T2: ['Survei 6 jembatan dan BA verval periode 1 selesai (SIMULASI)', '2026-11-18'],
    T3: ['Status VALID dan audit tingkat 1-3 lulus (SIMULASI)', '2026-12-04'],
    T4: ['Laporan akhir diserahkan (SIMULASI)', '2026-12-06'],
  } as Record<'T1' | 'T2' | 'T3' | 'T4', [string, string]>,
  baAkhir: `BA-SIM-${k}/T6/PENERIMAAN/001`,
});
