import {scopedVolumeErrors} from './scopedVolume';
import type {OperationalWorkflowState,DailySurveyRecord} from '../model';
import {documentIdentityKey,validActivityRef,acceptanceScopes,type BaIdentity} from './documentIdentity';
import {scopedSourceRecords} from './scopedSource';
import {matchesJournaledTransition} from '../access/providerChecklistCascade';
import {acceptanceScopeErrors} from './acceptanceDocumentScope';
export type ScopedEvidenceInput={identity:BaIdentity;reference:string;recordIds:string[];volume:string;unit:string;note:string;bridgeLength?:string;decision?:'Sesuai'|'Temuan';supersedesRevision?:number;correctionReason?:string};
export type ScopedEvidence=ScopedEvidenceInput & {records:DailySurveyRecord[];recordedAt:string;actor:string};
export function scopedEvidenceHistory(state:OperationalWorkflowState,id:BaIdentity){return (state.baScopedEvidence??[]).filter(x=>documentIdentityKey(x.identity)===documentIdentityKey(id));}
/** Old evidence has implicit revision 1. A valid correction chain is append-only. */
export function scopedEvidenceFor(state:OperationalWorkflowState,id:BaIdentity){
 const matches=scopedEvidenceHistory(state,id);
 if(!matches.length||matches.some((e,i)=>i===0?e.supersedesRevision!==undefined||e.correctionReason!==undefined:e.supersedesRevision!==i||!e.correctionReason?.trim()))return undefined;
 return matches.at(-1);
}
export function appendScopedEvidence(state:OperationalWorkflowState,input:ScopedEvidenceInput):OperationalWorkflowState{
 const id=input.identity;
 if(state.role!=='PIC Balai / Pengguna Jasa')throw new Error('Pencatatan bukti kegiatan hanya untuk Balai.');
 if(id.period!==0||id.auditLevel!==1||!(id.kind==='bertahap'&&id.activityRef&&validActivityRef(id.activityRef)&&!id.acceptanceScope||id.kind==='penerimaan'&&id.acceptanceScope&&acceptanceScopes.includes(id.acceptanceScope)&&!id.activityRef))throw new Error('Identitas bukti tidak valid.');
 const history=scopedEvidenceHistory(state,id);
 if(history.length){
  if(!scopedEvidenceFor(state,id)||input.supersedesRevision!==history.length||!input.correctionReason?.trim())throw new Error('Koreksi bukti wajib merujuk versi terakhir yang sah dan mencantumkan alasan.');
 }else if(input.supersedesRevision!==undefined||input.correctionReason!==undefined)throw new Error('Belum ada bukti untuk dikoreksi.');
 const selected=scopedSourceRecords(state,id,{reference:input.reference,recordIds:input.recordIds});
 if(selected.errors.length)throw new Error(selected.errors.join(' '));
 if(!input.note.trim())throw new Error('Catatan cakupan dan hasil pemeriksaan wajib diisi.');
 if(id.kind==='bertahap'&&input.decision!==undefined&&!['Sesuai','Temuan'].includes(input.decision))throw new Error('Keputusan kegiatan tidak valid.');
 if(id.kind==='penerimaan'){
  const errors=acceptanceScopeErrors(state,id.acceptanceScope!);if(errors.length)throw new Error(errors.join(' '));
  const volumeErrors=scopedVolumeErrors(input);if(volumeErrors.length)throw new Error(volumeErrors.join(' '));
 }
 const evidence:ScopedEvidence={identity:structuredClone(id),reference:input.reference,recordIds:[...input.recordIds],volume:input.volume,unit:input.unit,note:input.note,...(input.decision!==undefined?{decision:input.decision}:{}),...(input.bridgeLength!==undefined?{bridgeLength:input.bridgeLength}:{}),...(history.length?{supersedesRevision:history.length,correctionReason:input.correctionReason!.trim()}:{}),records:structuredClone(selected.records),recordedAt:new Date().toISOString(),actor:state.role};
 return {...state,baScopedEvidence:[...(state.baScopedEvidence??[]),evidence]};
}
/** Mutation guard: append only, no simultaneous stage decision or source change. */
export function scopedEvidenceMutationError(before:OperationalWorkflowState,after:OperationalWorkflowState,selection?:string):string|undefined{
 const old=before.baScopedEvidence??[],next=after.baScopedEvidence??[];
 if(JSON.stringify(old)===JSON.stringify(next))return;
 const item=next.at(-1);
 if(!item||next.length!==old.length+1||JSON.stringify(old)!==JSON.stringify(next.slice(0,-1)))return 'Riwayat bukti kegiatan tidak boleh diubah atau dihapus.';
 if(selection!==undefined&&selection!==(item.identity.kind==='bertahap'?'/entry:Gerbang RNI/LRS':'/reports:Penerimaan & termin'))return 'Bukti harus dicatat pada tahap sumber.';
 try{
  const expected=appendScopedEvidence(before,item);
  const {recordedAt,...actual}=item;const {recordedAt:_time,...generated}=expected.baScopedEvidence!.at(-1)!;
  if(!recordedAt||!Number.isFinite(Date.parse(recordedAt))||JSON.stringify(actual)!==JSON.stringify(generated))return 'Isi bukti tidak sesuai rekaman sumber.';
  expected.baScopedEvidence![expected.baScopedEvidence!.length-1]=item;
  if(!matchesJournaledTransition(before,expected,after,['Catat bukti kegiatan'],item.reference))return 'Pencatatan bukti tidak boleh mengubah keputusan tahap.';
 }catch(error){return error instanceof Error?error.message:'Bukti tidak valid.';}
 return undefined;
}
