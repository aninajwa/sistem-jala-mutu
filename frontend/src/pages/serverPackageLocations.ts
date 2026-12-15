/** P1 package-location contract. No local registry or guessed identities. */
export type LocationRow = {
  lokasi_id: number; paket_id: number; ruas_id: number | null;
  jenis_survei_id: number | null; semester: number | null;
  jembatan_id: number | null; lereng_id: number | null;
  nomor_ruas: string | null; nama_ruas: string | null;
  kode_survei: string | null; nama_survei: string | null;
};
export type RoadChoice = { ruas_id: number; nomor_ruas: string | null; nama_ruas: string | null };
export type SurveyChoice = { jenis_survei_id: number; kode: string | null; nama: string | null };
export type AssignmentOptions = {
  paket_id: number; balai_id: number; scope_version: number | null;
  survei: SurveyChoice[]; ruas_tersedia: RoadChoice[]; semester_tersedia: number[];
};
export type AssignmentPayload = {
  ruas_id: number; jenis_survei_id: number; semester: number | null; expected_scope_version: number;
};
export type AssignmentSelection = { road: string; survey: string; semester: string };
export const emptyAssignment = (): AssignmentSelection => ({ road: '', survey: '', semester: '' });
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const positiveId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
const int = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= -2147483648 && value <= 2147483647;
const nullableId = (value: unknown) => value === null || positiveId(value);
const nullableText = (value: unknown) => value === null || typeof value === 'string';
const distinct = (values: number[]) => new Set(values).size === values.length;

export function parseLocationRows(value: unknown, packageId: number): LocationRow[] {
  if (!positiveId(packageId) || !Array.isArray(value) || !value.every(row => isObject(row) &&
      positiveId(row.lokasi_id) && row.paket_id === packageId &&
      ['ruas_id', 'jenis_survei_id', 'jembatan_id', 'lereng_id'].every(key => nullableId(row[key])) &&
      (row.semester === null || int(row.semester)) &&
      ['nomor_ruas', 'nama_ruas', 'kode_survei', 'nama_survei'].every(key => nullableText(row[key]))) ||
      !distinct(value.map(row => row.lokasi_id))) {
    throw new Error('Respons lokasi pekerjaan tidak sesuai. Muat ulang atau hubungi pengelola.');
  }
  return value as LocationRow[];
}

export function parseAssignmentOptions(value: unknown, packageId: number): AssignmentOptions {
  if (!positiveId(packageId) || !isObject(value) || value.paket_id !== packageId || !positiveId(value.balai_id) ||
      !nullableId(value.scope_version) || !Array.isArray(value.survei) || !Array.isArray(value.ruas_tersedia) ||
      !Array.isArray(value.semester_tersedia) || !value.semester_tersedia.every(int) ||
      !value.survei.every(item => isObject(item) && positiveId(item.jenis_survei_id) && nullableText(item.kode) && nullableText(item.nama)) ||
      !value.ruas_tersedia.every(item => isObject(item) && positiveId(item.ruas_id) && nullableText(item.nomor_ruas) && nullableText(item.nama_ruas)) ||
      !distinct(value.survei.map(item => item.jenis_survei_id)) || !distinct(value.ruas_tersedia.map(item => item.ruas_id)) ||
      !distinct(value.semester_tersedia) || (value.scope_version === null && value.survei.length !== 0)) {
    throw new Error('Respons pilihan lokasi belum sesuai kontrak P1.');
  }
  return value as AssignmentOptions;
}

/** Validate against the most recent server snapshot before POST; RPC still revalidates. */
export function assignmentPayload(options: AssignmentOptions, selection: AssignmentSelection): AssignmentPayload {
  const road = options.ruas_tersedia.find(item => String(item.ruas_id) === selection.road);
  const survey = options.survei.find(item => String(item.jenis_survei_id) === selection.survey);
  const semester = selection.semester === 'none' ? null : options.semester_tersedia.find(item => String(item) === selection.semester);
  if (options.scope_version === null) throw new Error('Lingkup kontrak belum ditetapkan.');
  if (!road || !survey || semester === undefined) throw new Error('Pilih ruas, jenis survei dan semester dari pilihan yang tersedia.');
  return { ruas_id: road.ruas_id, jenis_survei_id: survey.jenis_survei_id, semester, expected_scope_version: options.scope_version };
}

export function hasAssignment(rows: readonly LocationRow[], payload: AssignmentPayload) {
  return rows.some(row => row.ruas_id === payload.ruas_id && row.jenis_survei_id === payload.jenis_survei_id && row.semester === payload.semester);
}

export function verifyAssignmentReceipt(value: unknown, packageId: number, payload: AssignmentPayload): number {
  if (!isObject(value) || value.scope_version !== payload.expected_scope_version || !isObject(value.lokasi) ||
      !positiveId(value.lokasi.lokasi_id) || value.lokasi.paket_id !== packageId || value.lokasi.ruas_id !== payload.ruas_id ||
      value.lokasi.jenis_survei_id !== payload.jenis_survei_id || value.lokasi.semester !== payload.semester) {
    throw new Error('Respons penyimpanan lokasi belum dapat dikonfirmasi. Muat ulang sebelum mencoba lagi.');
  }
  return value.lokasi.lokasi_id;
}
export const roadChoiceLabel = (road: RoadChoice) => [road.nomor_ruas, road.nama_ruas].filter(Boolean).join(' ').trim() || `Ruas #${road.ruas_id}`;
export const surveyChoiceLabel = (survey: SurveyChoice) => [survey.kode, survey.nama].filter(Boolean).join(' · ') || `Jenis survei #${survey.jenis_survei_id}`;

/** Legacy stage adapters use a display label as a key. Make collisions distinct
 * without changing the stored server IDs or guessing a different road. */
export function roadIdentityIndex(roads: readonly RoadChoice[]): Record<string, number> {
  const ids = new Set<number>();
  const counts = new Map<string, number>();
  for (const road of roads) {
    if (!positiveId(road.ruas_id) || ids.has(road.ruas_id)) throw new Error('Respons identitas ruas paket tidak sesuai.');
    ids.add(road.ruas_id);
    const label = roadChoiceLabel(road);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const result: Record<string, number> = Object.create(null);
  for (const road of roads) {
    const base = roadChoiceLabel(road);
    let label = counts.get(base)! > 1 ? `${base} [#${road.ruas_id}]` : base;
    while (Object.hasOwn(result, label)) label += ` [#${road.ruas_id}]`;
    result[label] = road.ruas_id;
  }
  return { ...result };
}

export function requireKnownSurveyCode<T>(catalog: Readonly<Record<string, T>>, code: string | null, sessionId: number): T {
  if (!code || !Object.hasOwn(catalog, code)) throw new Error(`Jenis survei sesi #${sessionId} belum dikenali. Periksa referensi jenis survei.`);
  return catalog[code];
}
