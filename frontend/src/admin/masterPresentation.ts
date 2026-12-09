import { masterDetailSections, type MasterDetailSection, type MasterRow } from './masterRegistry';

// UI projection only: source citations, storage, evaluator values and CSV remain unchanged.
export function masterDisplaySections(row: MasterRow, surveyNames: ReadonlyMap<string, string>): MasterDetailSection[] {
  const groups = masterDetailSections(row, surveyNames);
  const sourceSurvey = row.category === 'Jenis survei' && groups.some(group => group.title === 'Acuan KAK 2026');
  const sourceParameter = row.category === 'Parameter mutu' && row.recordState === 'Referensi bawaan' && row.id.startsWith('KAK2026-PARAM-');
  if (sourceSurvey) {
    return groups.flatMap(group => {
      if (group.title === 'Metode dan referensi kegiatan') {
        // The source-backed group already contains method and reporting information.
        const attributes = group.attributes.filter(attribute => attribute.value !== 'Belum tercatat');
        return attributes.length ? [{ ...group, attributes }] : [];
      }
      if (group.title === 'Acuan KAK 2026') {
        return [{ title: 'Acuan teknis — KAK 2026', attributes: group.attributes.filter(a => a.label !== 'Bagian').map(a => ({...a,
          value: row.name === 'Lendutan' && a.label === 'Catatan' ? 'Untuk metode BB, konfirmasikan formulir pemeriksaan yang digunakan.' :
            row.name === 'Jembatan' && a.label === 'Catatan' ? a.value.replace(' Dukungan formulir rutin khusus belum terverifikasi.', '') : a.value,
        })) }];
      }
      if (group.title === 'Ambang uji produksi KAK 2026') {
        return [{title:'Ambang uji produksi', attributes:group.attributes.map(a=>({...a,value:withoutParagraph(a.value)}))}];
      }
      return [group];
    });
  }
  if (sourceParameter) {
    return groups.map(group => ({...group, attributes:[...group.attributes.map(a=>a.label==='Keterangan'?{...a,value:withoutParagraph(a.value)
      .replace('Acuan prosedur, bukan evaluator otomatis baru.', 'Acuan prosedur pemeriksaan.')
      .replace('Tidak langsung memutuskan kelulusan.', 'Kelulusan ditentukan melalui pemeriksaan.')
      .replace('Tepat 5.000 tidak ditetapkan dalam klausul, perlu konfirmasi.', 'Untuk LHRT tepat 5.000, konfirmasikan durasi survei.')}:a), {label:'Acuan', value:'KAK 2026'}]}));
  }
  if (row.category === 'Jenis survei') {
    return groups.map(group=>group.title==='Penggunaan operasional'?{...group,attributes:[{label:'Ketersediaan',value:'Formulir pemeriksaan belum tersedia untuk jenis survei ini.'}]}:group);
  }
  return groups;
}

function withoutParagraph(value: string): string {
  return value.replace(/ — KAK 2026, paragraf \d+(?:, \d+)*/g, '');
}
