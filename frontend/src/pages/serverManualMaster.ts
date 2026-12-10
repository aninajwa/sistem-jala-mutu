export type ManualKind = 'alat' | 'personel';
export type MasterChoice = { id: number; nama: string; kode?: string | null };
export type ManualValues = { penyedia_id: number; nama: string; aktif: boolean } & ({ jenis_survei_id: number; nomor_seri: string; kondisi: string; merek_tipe: string | null; kelas: string | null; tahun_perolehan: number | null; milik_djbm: boolean } | { pendidikan: string | null; pengalaman_tahun: number | null });
export type ManualRecord = { id: number; version: number; linked: boolean; data: ManualValues };
export type ManualCatalog = { penyedia: MasterChoice[]; survei: MasterChoice[]; alat: ManualRecord[]; personel: ManualRecord[] };
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const id = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 2147483647;
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 255;
const optionalText = (v: unknown) => v === null || typeof v === 'string' && v.length <= 255;
const numberOrNull = (v: unknown, min: number, max: number) => v === null || typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const validData = (v: unknown, kind: ManualKind) => obj(v) && id(v.penyedia_id) && text(v.nama) && typeof v.aktif === 'boolean' && (kind === 'alat' ? id(v.jenis_survei_id) && text(v.nomor_seri) && text(v.kondisi) && optionalText(v.merek_tipe) && optionalText(v.kelas) && numberOrNull(v.tahun_perolehan,1900,2100) && typeof v.milik_djbm === 'boolean' : optionalText(v.pendidikan) && numberOrNull(v.pengalaman_tahun,0,2147483647));
export function parseManualCatalog(response: unknown): ManualCatalog {
  if (!obj(response) || !obj(response.data)) throw new Error('Respons pengelolaan manual tidak sesuai.');
  const d = response.data;
  for (const k of ['penyedia','survei'] as const) {
    const values = d[k];
    if (!Array.isArray(values) || !values.every(v => obj(v) && id(v.id) && text(v.nama)) || new Set(values.map(v => v.id)).size !== values.length) throw new Error('Referensi organisasi atau survei tidak sesuai.');
  }
  for (const k of ['alat','personel'] as const) {
    const values = d[k];
    if (!Array.isArray(values) || !values.every(v => obj(v) && id(v.id) && id(v.version) && typeof v.linked === 'boolean' && validData(v.data,k)) || new Set(values.map(v => v.id)).size !== values.length) throw new Error('Referensi manual tidak sesuai.');
  }
  return d as unknown as ManualCatalog;
}
export type ManualForm = Record<string,string>;
export const blankManualForm = (): ManualForm => ({ penyedia_id:'', jenis_survei_id:'', nama:'', nomor_seri:'', kondisi:'', merek_tipe:'', kelas:'', tahun_perolehan:'', milik_djbm:'', pendidikan:'', pengalaman_tahun:'', aktif:'true' });
export function manualForm(record: ManualRecord): ManualForm { return {...blankManualForm(),...Object.fromEntries(Object.entries(record.data).map(([k,v])=>[k,v===null?'':String(v)]))}; }
export function manualPayload(kind: ManualKind, form: ManualForm, catalog: ManualCatalog, record: ManualRecord | null) {
  if (record?.linked) throw new Error('Referensi sudah digunakan dalam pekerjaan.');
  const penyedia_id = Number(form.penyedia_id);
  if (!catalog.penyedia.some(v=>v.id===penyedia_id)) throw new Error('Pilih organisasi yang tersedia.');
  const str = (key:string) => (form[key]??'').trim();
  const numeric = (key:string) => str(key)==='' ? null : /^\d+$/.test(str(key)) ? Number(str(key)) : NaN;
  if (!['true','false'].includes(form.aktif)) throw new Error('Pilih status referensi.');
  const common={penyedia_id,nama:str('nama'),aktif:form.aktif==='true'};
  let data:ManualValues;
  if(kind==='alat') {
    const jenis_survei_id=Number(form.jenis_survei_id);
    if (!catalog.survei.some(v=>v.id===jenis_survei_id)) throw new Error('Pilih jenis survei aktif.');
    if (!['true','false'].includes(form.milik_djbm)) throw new Error('Pilih kepemilikan alat.');
    data={...common,jenis_survei_id,nomor_seri:str('nomor_seri'),kondisi:str('kondisi'),merek_tipe:str('merek_tipe')||null,kelas:str('kelas')||null,tahun_perolehan:numeric('tahun_perolehan'),milik_djbm:form.milik_djbm==='true'};
  } else data={...common,pendidikan:str('pendidikan')||null,pengalaman_tahun:numeric('pengalaman_tahun')};
  if (!validData(data,kind)) throw new Error('Lengkapi isian wajib dan periksa tipe data.');
  if (record && (data.penyedia_id!==record.data.penyedia_id || ('jenis_survei_id' in data && (!('jenis_survei_id' in record.data) || record.data.jenis_survei_id!==data.jenis_survei_id)))) throw new Error('Identitas organisasi dan survei tidak boleh diubah.');
  return {kind,data,...(record?{id:record.id,expected_version:record.version}:{})};
}
export function verifyManualReceipt(response:unknown,kind:ManualKind,record:ManualRecord|null) {
  if (!obj(response)||!obj(response.data)||response.data.kind!==kind||!id(response.data.id)||!id(response.data.version)||(record ? response.data.id!==record.id||response.data.version!==record.version+1 : response.data.version!==1)) throw new Error('Respons penyimpanan referensi tidak sesuai.');
  return {id:response.data.id,version:response.data.version};
}
export function sameManualValues(a:ManualValues,b:ManualValues):boolean {
  return Object.keys(a).length===Object.keys(b).length && Object.entries(a).every(([k,v])=>Object.hasOwn(b,k)&&(b as Record<string,unknown>)[k]===v);
}
