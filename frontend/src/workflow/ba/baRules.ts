import type {OperationalWorkflowState,WorkflowRole} from '../model';
import {evaluateStageGate,type WorkflowStage} from '../workflowGate';
import type {BaKind} from './docxEngine';
export function baOwner(kind:BaKind,level:1|2|3):WorkflowRole{return kind==='audit'?(['Penyedia Jasa / Ketua Tim','PIC Balai / Pengguna Jasa','Direktorat / Pusat'] as const)[level-1]:['kalibrasi','konsistensi','internal'].includes(kind)?'Penyedia Jasa / Ketua Tim':'PIC Balai / Pengguna Jasa';}
export const baStage:Record<BaKind,WorkflowStage>={kalibrasi:'Tahap 2',konsistensi:'Tahap 3B',internal:'Tahap 3B',duaMingguan:'Tahap 3B',bertahap:'Tahap 4',audit:'Tahap 5',penerimaan:'Tahap 6'};
export function baDecisionErrors(state:OperationalWorkflowState,kind:BaKind,level:1|2|3,period?:number){
 if(kind==='penerimaan'){
  // Draft readiness is based on completed audits and validated submission, NOT on finalAcceptance.
  // Formal acceptance is a distinct action, outside local document review.
  const readiness=evaluateStageGate(state,'Tahap 5');
  return readiness.readyToComplete?[]:readiness.blockers;
 }
 const stage=baStage[kind];
 const gate=evaluateStageGate(state,stage,state.role,stage==='Tahap 3B'?period:undefined);
 if(kind==='audit'){
  const audit=state.audits[level-1];
  // Recording an adverse audit result is not passing the audit or closing the stage.
  if(audit.requiresReview)return ['Audit pada tingkat ini memerlukan review ulang.'];
  if(audit.status!=='Lulus'&&audit.status!=='Ditolak')return ['Keputusan audit pada tingkat ini belum tercatat.'];
  if(audit.status==='Ditolak'&&!audit.decisionNote.trim())return ['Alasan keputusan audit ditolak wajib tercatat pada tahap sumber.'];
  return [];
 }
 return gate.readyToComplete?[]:gate.blockers;
}
