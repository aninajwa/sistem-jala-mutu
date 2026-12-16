import { parseSurveyCsv, type CsvRecord } from './surveyCsv';

const headers = ['Distance (m)', 'Elevation (mm)', 'IRI (mm/m)', 'Latitude', 'Longitude'];
const number = (value: string) => /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) && Number.isFinite(Number(value));

export const gapmanCsvAdapter = {
  matches(input: string) {
    return /^Device:\s*GAPMAN(?:\s|,|$)/i.test(input.replace(/^\uFEFF/, ''));
  },
  parse(input: string) {
    const lines = input.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    const start = lines.findIndex(line => line.startsWith(headers.join(',')));
    if (start < 0) throw new Error('Judul kolom pengukuran GAPMAN tidak ditemukan.');
    const table = parseSurveyCsv(lines.slice(start).join('\n'));
    if (table.headers.length < headers.length || !headers.every((header, i) => table.headers[i] === header) ||
        table.headers.slice(headers.length).some(Boolean)) {
      throw new Error('Kolom pengukuran GAPMAN tidak sesuai.');
    }
    return table.records.map((record): CsvRecord => ({ line: record.line + start, cells: record.cells }));
  },
  validate(records: readonly CsvRecord[]) {
    const seen = new Map<string, number>();
    return records.filter(row => row.cells.some(cell => cell.trim())).map(row => {
      const issues: string[] = [];
      const values = row.cells.slice(0, 5).map(cell => cell.trim());
      if (values.length !== 5 || values.slice(0, 3).some(value => !number(value))) {
        issues.push('Jarak, elevasi, dan IRI harus berisi angka.');
      } else if (values.slice(3).some(value => !number(value))) {
        issues.push('Lintang atau bujur tidak tercatat sebagai angka.');
      } else if (row.cells.slice(5).some(value => value.trim())) {
        issues.push('Ada nilai pada kolom tanpa judul. Cocokkan dengan ekspor alat sebelum melanjutkan.');
      } else {
        const [distance, , iri, latitude, longitude] = values.map(Number);
        if (distance < 0 || iri < 0) issues.push('Jarak dan IRI harus bernilai nol atau positif.');
        if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) issues.push('Koordinat di luar rentang lintang dan bujur.');
        const key = JSON.stringify(values.map(Number));
        const first = seen.get(key);
        if (first === undefined) seen.set(key, row.line);
        else issues.push(`Pengukuran sama dengan baris ${first}.`);
      }
      return { ...row, issues };
    });
  },
};
