/** Contract dates are explicit facts from the contract, not derived survey dates or T1–T4. */
export type ContractValues = { tgl_spmk: string | null; tgl_selesai: string | null; durasi_hari_kalender: number | null };
export type ContractDetails = ContractValues & { paket_id: number; nama_ppk: string | null; status: string; editableCapability: boolean };
export type ContractForm = { start: string; end: string; days: string };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function validContractDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith('0000')) return false;
  const date = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === v;
}
const validDuration = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 2147483647;
const nullableDate = (v: unknown): v is string | null => v === null || validContractDate(v);
export function parseContractDetails(response: unknown, packageId: number): ContractDetails {
  if (!object(response) || !object(response.data)) throw new Error('Respons informasi kontrak tidak sesuai.');
  const d = response.data;
  const enabled = object(response.capabilities) && response.capabilities.contract_details === true;
  if (!Number.isSafeInteger(packageId) || packageId <= 0 || d.paket_id !== packageId ||
      !nullableDate(d.tgl_spmk) || !nullableDate(d.tgl_selesai) || typeof d.status !== 'string' ||
      !(d.nama_ppk === null || typeof d.nama_ppk === 'string') ||
      (enabled && !(d.durasi_hari_kalender === null || validDuration(d.durasi_hari_kalender)))) throw new Error('Respons informasi kontrak tidak sesuai.');
  return { paket_id: packageId, tgl_spmk: d.tgl_spmk, tgl_selesai: d.tgl_selesai,
    nama_ppk: d.nama_ppk, status: d.status, durasi_hari_kalender: validDuration(d.durasi_hari_kalender) ? d.durasi_hari_kalender : null,
    editableCapability: enabled };
}
export const contractValues = (d: ContractValues): ContractValues => ({ tgl_spmk: d.tgl_spmk, tgl_selesai: d.tgl_selesai, durasi_hari_kalender: d.durasi_hari_kalender });
export const contractForm = (d: ContractValues): ContractForm => ({ start: d.tgl_spmk ?? '', end: d.tgl_selesai ?? '', days: d.durasi_hari_kalender === null ? '' : String(d.durasi_hari_kalender) });
export function contractPayload(snapshot: ContractDetails, form: ContractForm) {
  if (!snapshot.editableCapability || snapshot.status !== 'DRAFT') throw new Error('Informasi kontrak tidak dapat diubah.');
  if ((form.start && !validContractDate(form.start)) || (form.end && !validContractDate(form.end))) throw new Error('Tanggal kontrak tidak valid.');
  if (form.end && (!form.start || form.end < form.start)) throw new Error('Tanggal selesai tidak boleh sebelum SPMK.');
  if (form.days && (!/^\d+$/.test(form.days) || !validDuration(Number(form.days)) || !form.start)) throw new Error('Durasi harus bilangan hari kalender positif dan memerlukan SPMK.');
  const next: ContractValues = { tgl_spmk: form.start || null, tgl_selesai: form.end || null, durasi_hari_kalender: form.days ? Number(form.days) : null };
  const expected_contract = contractValues(snapshot);
  return { ...next, expected_contract };
}
export const sameContractValues = (a: ContractValues, b: ContractValues) => a.tgl_spmk === b.tgl_spmk && a.tgl_selesai === b.tgl_selesai && a.durasi_hari_kalender === b.durasi_hari_kalender;
