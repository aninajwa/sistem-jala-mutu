import type { SurveyType } from '../workflow/model';

/** KAK 2026 reporting/inspection references, not new automatic pass/fail rules.
 * Paragraph indices are zero-based body paragraphs including table paragraphs.
 * Codes below are internal frontend keys, not official parameter codes. */
export type MasterAdditionalParameter = {
  survey: SurveyType; code: string; name: string; unit: string;
  note: string; paragraphs: readonly number[];
};
export const MASTER_ADDITIONAL_PARAMETERS: readonly MasterAdditionalParameter[] = [
  {survey:'Lendutan',code:'BEBAN',name:'Beban pengujian',unit:'',note:'Catat beban yang digunakan pada setiap lokasi pengujian.',paragraphs:[931]},
  {survey:'Lendutan',code:'LENDUTAN-SENSOR',name:'Lendutan sensor',unit:'',note:'Catat lendutan masing-masing sensor dan jarak antara sensor sesuai metode yang digunakan.',paragraphs:[932,933]},
  {survey:'Lendutan',code:'TEMPERATUR',name:'Temperatur perkerasan',unit:'',note:'Catat temperatur perkerasan pada lokasi pengujian.',paragraphs:[935]},
  {survey:'Lendutan',code:'TEBAL',name:'Tebal perkerasan',unit:'',note:'Utamakan data As-Built Drawing atau DED penanganan terakhir untuk perhitungan lendutan.',paragraphs:[942]},
  {survey:'Jembatan',code:'NK-DETAIL',name:'Nilai kondisi pemeriksaan detail',unit:'tingkat kondisi',note:'Penilaian objektif komponen, elemen utama dan elemen jembatan; kondisi objek bukan keputusan kelulusan mutu survei.',paragraphs:[1127,1130,1131]},
  {survey:'Jembatan',code:'KONDISI-RUTIN',name:'Kondisi pemeriksaan rutin',unit:'',note:'Keamanan, keselamatan, kenyamanan, penanganan berjalan dan kondisi sosial sekitar jembatan; bukan pengganti nilai kondisi detail.',paragraphs:[1137,1139,1143]},
  {survey:'Lereng',code:'RISIKO',name:'Tingkat risiko lereng',unit:'kategori',note:'Sangat tinggi, tinggi, sedang, rendah; penilaian berdasarkan pedoman dan hasil In-Slope, bukan status kelulusan survei.',paragraphs:[1221,1222]},
  {survey:'Drainase',code:'KONDISI',name:'Kondisi drainase',unit:'kategori',note:'Sangat baik, baik, sedang, rusak ringan, rusak berat; mengikuti pedoman penilaian kondisi, bukan status kelulusan survei.',paragraphs:[1253]},
  {survey:'Lalu Lintas',code:'LHR',name:'Lalu lintas harian rata-rata (LHR)',unit:'kendaraan/hari',note:'Data LHR digunakan untuk menghitung LHRT.',paragraphs:[1277]},
  {survey:'Lalu Lintas',code:'LHRT',name:'Lalu lintas harian rata-rata tahunan (LHRT)',unit:'kendaraan/hari',note:'Di bawah 5.000: pencacahan 3 × 24 jam; di atas 5.000: 7 × 24 jam. Tepat 5.000 tidak ditetapkan dalam klausul, perlu konfirmasi.',paragraphs:[1272,1277]},
  {survey:'RNI',code:'GPS-AKURASI',name:'Ketelitian koordinat GPS',unit:'m',note:'Ketelitian 6 m pada 90% waktu pengukuran; maksimal 10% waktu pengukuran dengan ketelitian >6 m. Acuan prosedur, bukan evaluator otomatis baru.',paragraphs:[1390]},
  {survey:'RNI',code:'JARAK-TOLERANSI',name:'Toleransi pengukuran jarak ruas',unit:'m',note:'Toleransi 30 m per ruas; jika terdapat perbedaan, ikuti prosedur skenario KAK. Tidak langsung memutuskan kelulusan.',paragraphs:[1398]},
  {survey:'RNI',code:'LRP-JARAK',name:'Ketelitian jarak antar LRP',unit:'%',note:'Ketelitian 0,1% panjang pengukuran; koordinat tiap lokasi LRP diukur dengan GPS.',paragraphs:[1402]},
];
