import type { WorkObjectsSnapshot } from '../../pages/serverWorkObjects';
import type { LocationRow } from '../../pages/serverPackageLocations';

export const maxSurveyCsvBytes = 2 * 1024 * 1024;
const maxRows = 10_001;
const maxColumns = 128;

export const surveyCsvFields = [
  ['package', 'ID paket', 'paket_id'],
  ['balai', 'ID Balai', 'balai_id'],
  ['road', 'ID ruas', 'ruas_id'],
  ['survey', 'ID jenis survei', 'jenis_survei_id'],
  ['semester', 'Semester (jika dicantumkan)', 'semester'],
  ['object', 'ID objek (jika dicantumkan)', 'objek_id'],
] as const;

type Field = typeof surveyCsvFields[number][0];
export type ColumnMapping = Record<Field, number>;
export type CsvRecord = { line: number; cells: string[] };
export type SurveyCsv = { headers: string[]; records: CsvRecord[] };
export type SurveyScope = { packageId: number; balaiId: number; locations: readonly LocationRow[]; objects?: WorkObjectsSnapshot };
export type CsvCheck = CsvRecord & { issues: string[] };

export function parseSurveyCsv(input: string): SurveyCsv {
  if (input.includes('\0')) throw new Error('Berkas bukan CSV teks UTF-8.');
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const delimiters = new Map([[';', 0], [',', 0], ['\t', 0]]);
  let quoted = false;
  for (const character of text) {
    if (character === '"') quoted = !quoted;
    if (quoted) continue;
    if (character === '\n') break;
    if (delimiters.has(character)) delimiters.set(character, delimiters.get(character)! + 1);
  }
  const delimiter = [...delimiters].sort((a, b) => b[1] - a[1])[0][0];
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = '';
  let state: 'plain' | 'quoted' | 'closed' = 'plain';
  let line = 1;
  let start = 1;

  const finishCell = () => {
    cells.push(cell);
    if (cells.length > maxColumns) throw new Error('CSV melebihi 128 kolom.');
    cell = '';
    state = 'plain';
  };
  const finishRecord = () => {
    finishCell();
    if (cells.length > 1 || cells.some(value => value.trim() !== '')) records.push({ line: start, cells });
    if (records.length > maxRows) throw new Error('CSV melebihi 10.000 baris data.');
    cells = [];
    start = line + 1;
  };

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (state === 'quoted') {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (character === '"') {
        state = 'closed';
      } else {
        cell += character;
      }
    } else if (character === delimiter) {
      finishCell();
    } else if (character === '\n') {
      finishRecord();
    } else if (state === 'closed') {
      throw new Error(`Pemisah kolom tidak sah pada baris ${line}.`);
    } else if (character === '"') {
      if (cell) throw new Error(`Tanda kutip tidak sah pada baris ${line}.`);
      state = 'quoted';
    } else {
      cell += character;
    }
    if (character === '\n') line++;
  }
  if (state === 'quoted') throw new Error(`Tanda kutip belum ditutup pada baris ${start}.`);
  finishRecord();
  const headers = records.shift()?.cells.map(value => value.trim());
  if (!headers || !records.length) throw new Error('CSV harus memuat judul kolom dan sedikitnya satu baris data.');
  return { headers, records };
}

export function defaultColumnMapping(headers: readonly string[]): ColumnMapping {
  return Object.fromEntries(surveyCsvFields.map(([field, , name]) => {
    const choices = headers.flatMap((header, index) => header.toLowerCase() === name ? [index] : []);
    return [field, choices.length === 1 ? choices[0] : -1];
  })) as ColumnMapping;
}

export function mappingProblem(mapping: ColumnMapping, headerCount: number): string {
  const required = [mapping.package, mapping.balai, mapping.road, mapping.survey];
  if (required.some(index => index < 0 || index >= headerCount)) return 'Pilih kolom paket, Balai, ruas dan jenis survei.';
  const used = Object.values(mapping).filter(index => index >= 0);
  if (used.some(index => !Number.isInteger(index) || index >= headerCount) || new Set(used).size !== used.length) {
    return 'Gunakan kolom berbeda untuk setiap identitas.';
  }
  return '';
}

const id = (text?: string) => {
  const value = text?.trim() ?? '';
  return /^[0-9]+$/.test(value) && Number(value) > 0 && Number(value) <= 2147483647 ? Number(value) : null;
};

export function validateSurveyCsv(csv: SurveyCsv, mapping: ColumnMapping, scope: SurveyScope): CsvCheck[] {
  const problem = mappingProblem(mapping, csv.headers.length);
  if (problem) throw new Error(problem);
  const locations = new Map<string, Set<number | null>>();
  for (const row of scope.locations) {
    if (row.paket_id !== scope.packageId || row.ruas_id === null || row.jenis_survei_id === null) continue;
    const key = `${row.ruas_id}:${row.jenis_survei_id}`;
    const semesters = locations.get(key) ?? new Set<number | null>();
    semesters.add(row.semester);
    locations.set(key, semesters);
  }
  const objectData = scope.objects?.enabled && scope.objects.data.paket_id === scope.packageId ? scope.objects.data : undefined;
  const locationById = new Map(scope.locations.map(location => [location.lokasi_id, location]));
  const objects = new Map(objectData?.objects.map(object => [object.objek_id, object]));
  const seen = new Map<string, number>();
  return csv.records.map(record => {
    const { cells } = record;
    const issues: string[] = [];
    if (cells.length !== csv.headers.length) issues.push('Jumlah kolom berbeda dari judul.');
    if (id(cells[mapping.package]) !== scope.packageId) issues.push('ID paket tidak cocok dengan paket yang dibuka.');
    if (id(cells[mapping.balai]) !== scope.balaiId) issues.push('ID Balai tidak cocok dengan penugasan paket.');
    const semesters = locations.get(`${id(cells[mapping.road])}:${id(cells[mapping.survey])}`);
    if (!semesters) issues.push('Pasangan ruas dan jenis survei belum tercatat untuk paket ini.');
    const semester = mapping.semester >= 0 ? cells[mapping.semester]?.trim() : '';
    if (semester && semesters && (id(semester) === null || !semesters.has(id(semester)))) issues.push('Semester tidak cocok dengan penugasan lokasi.');
    if (mapping.object >= 0) {
      const objectId = id(cells[mapping.object]);
      const object = objectId === null ? undefined : objects.get(objectId);
      const location = object && locationById.get(object.lokasi_id);
      if (!objectData) issues.push('Daftar objek paket belum tersedia untuk validasi.');
      else if (!object || !object.aktif || !location || location.paket_id !== scope.packageId ||
          location.ruas_id !== id(cells[mapping.road]) || location.jenis_survei_id !== id(cells[mapping.survey]) ||
          semester && location.semester !== id(semester)) {
        issues.push('Objek tidak aktif atau tidak sesuai penugasan ruas, survei, dan semester.');
      }
    }
    const key = JSON.stringify(cells);
    const first = seen.get(key);
    if (first === undefined) seen.set(key, record.line);
    else issues.push(`Isi baris sama dengan baris ${first}.`);
    return { ...record, issues };
  });
}

export const surveyCsvAdapter = { parse: parseSurveyCsv, validate: validateSurveyCsv };

export function surveyCsvIssues(rows: readonly CsvCheck[]): string[][] {
  return [
    ['Baris CSV', 'Masalah identitas atau format'],
    ...rows.flatMap(row => row.issues.map(issue => [String(row.line), issue])),
  ];
}
