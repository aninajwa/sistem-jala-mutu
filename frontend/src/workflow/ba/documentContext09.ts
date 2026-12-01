import {scopedEvidenceFor} from './scopedEvidence';
import type {OperationalWorkflowState} from '../model';
import {acceptanceScopes,validActivityRef,type BaIdentity} from './documentIdentity';
export function documentIdentityErrors(state:OperationalWorkflowState,id:BaIdentity){
 const periodic=['konsistensi','internal','duaMingguan'].includes(id.kind);
 const errors=[];
 if(id.activityRef!==undefined){
  if(id.kind!=='bertahap'||id.period!==0||id.acceptanceScope!==undefined||!validActivityRef(id.activityRef))errors.push('Identitas kegiatan bertahap tidak valid.');
  else if(!scopedEvidenceFor(state,id))errors.push('Rekaman sumber per kegiatan bertahap belum tersedia; arsip hanya dibaca.');
 }
 if(id.acceptanceScope!==undefined&&(id.kind!=='penerimaan'||!acceptanceScopes.includes(id.acceptanceScope)||id.period!==0))errors.push('Cakupan penerimaan BA tidak valid.');
 // Scoped drafts are introduced only after the source mapping can distinguish actual accepted volume.
 if(id.acceptanceScope!==undefined&&id.kind==='penerimaan'&&!scopedEvidenceFor(state,id))errors.push('Bukti penerimaan per cakupan belum tersedia.');
 if(!['kalibrasi','konsistensi','internal','duaMingguan','bertahap','audit','penerimaan'].includes(id.kind))errors.push('Format BA tidak tersedia.');
 if(id.packageId!==state.project.id)errors.push('Identitas BA tidak sesuai paket aktif.');
 if(!(id.kind==='penerimaan'&&id.survey==='Survei Pendahuluan'&&id.acceptanceScope===undefined)&&!state.project.surveyTypes.includes(id.survey as never))errors.push('Jenis survei BA berada di luar lingkup paket saat ini; arsip hanya dibaca.');
 if(![1,2,3].includes(id.auditLevel)||id.kind!=='audit'&&id.auditLevel!==1)errors.push('Tingkat audit BA tidak valid.');
 if(periodic&&(!Number.isSafeInteger(id.period)||id.period<1||id.period!==(state.activeCyclePeriod??1)&&!state.cycleHistory?.[String(id.period)]))errors.push('Rekaman sumber periode BA belum tersedia.');
 if(!periodic&&id.period!==0)errors.push('Format nonberkala tidak memakai nomor periode.');
 return errors;
}
export function documentReviewContext(state:OperationalWorkflowState,id:BaIdentity){
 if(!id.period)return state;
 const cycle=id.period===(state.activeCyclePeriod??1)?state.cycle:state.cycleHistory?.[String(id.period)];
 return cycle?{...state,activeCyclePeriod:id.period,cycle,cycleHistory:{}}:state;
}
