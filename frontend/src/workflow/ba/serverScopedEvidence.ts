import { ApiError, apiRequest } from '../../auth/client';
import type { ApiRequest } from '../../pages/serverPreparation';
import { documentIdentityKey } from './documentIdentity';
import type { ScopedEvidence, ScopedEvidenceInput } from './scopedEvidence';

type EvidenceRow = { kunci:string; revisi:number; data:ScopedEvidence };
const path = (id:string) => `/paket/${id}/bukti-ba`;

export function scopedEvidenceGateOff(error:unknown) {
  return error instanceof ApiError && error.status===503 && error.message==='Riwayat bukti berita acara belum diaktifkan';
}

function parseRow(row:EvidenceRow, id:string): ScopedEvidence {
  const item=row?.data, identity=item?.identity;
  const key=identity && `${id}:${identity.kind}:0:${identity.survey}:1:${identity.acceptanceScope?`receipt-${identity.acceptanceScope}`:`activity-${identity.activityRef}`}`;
  if (!identity || identity.packageId!==id || !['bertahap','penerimaan'].includes(identity.kind) ||
      key!==row.kunci || identity.period!==0 || identity.auditLevel!==1 || !Number.isInteger(row.revisi) || row.revisi<1 ||
      (item.supersedesRevision??0)+1!==row.revisi || !Array.isArray(item.records) || !Array.isArray(item.recordIds))
    throw new Error('Riwayat bukti dari server tidak sesuai dengan paket atau versinya.');
  return item;
}

export async function readScopedEvidence(id:string, signal?:AbortSignal, request:ApiRequest=apiRequest) {
  const {data}=await request<{data:EvidenceRow[]}>(path(id),{signal});
  if(!Array.isArray(data))throw new Error('Riwayat bukti dari server gagal dibaca.');
  return data.map(row=>parseRow(row,id));
}

export async function saveScopedEvidence(input:ScopedEvidenceInput, request:ApiRequest=apiRequest) {
  const {identity, supersedesRevision, correctionReason, reference, recordIds, note, decision, volume, unit, bridgeLength}=input;
  if(identity.kind!=='bertahap'&&identity.kind!=='penerimaan')throw new Error('Jenis bukti kegiatan tidak didukung.');
  const data={kind:identity.kind,survey:identity.survey,reference,recordIds,note,
    ...(identity.kind==='bertahap'?{activityRef:identity.activityRef,...(decision?{decision}:{})}
      :{acceptanceScope:identity.acceptanceScope,volume,unit,...(bridgeLength?{bridgeLength}:{})}),
    ...(correctionReason?.trim()?{correctionReason:correctionReason.trim()}:{})};
  const saved=await request<{data:EvidenceRow}>(path(identity.packageId),{method:'POST',body:JSON.stringify({versi:supersedesRevision??0,data})});
  const row=parseRow(saved.data,identity.packageId);
  if(documentIdentityKey(row.identity)!==documentIdentityKey(identity)||saved.data.revisi!==(supersedesRevision??0)+1)
    throw new Error('Versi bukti belum terkonfirmasi. Periksa riwayat sebelum mencoba lagi.');
  return row;
}
