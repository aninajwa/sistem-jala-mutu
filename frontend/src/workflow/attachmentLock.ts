import {createContext,useContext} from 'react';
import type {CorrectionCase,OperationalWorkflowState} from './model';
import {sourceDocument} from './sourceDocumentModel';

export const AttachmentLockContext=createContext<OperationalWorkflowState|undefined>(undefined);
const types=['IRI','PCI','Lendutan','Jembatan','Lereng','Drainase','Lalu Lintas','RNI'];
const phases=[['calibration','K'],['consistency','V'],['internal','V'],['periodic14','V'],['staged','G'],['audit','A'],['acceptance','P']] as const;
const formScope=new Map<string,{stage:string;survey:string}>();
for(const survey of types)for(const [phase,stage] of phases)for(const manual of survey==='PCI'?[true,false]:[true])
 for(const level of phase==='audit'?[1,2,3]:[1]){
  const doc=sourceDocument(survey,phase,manual,level);
  if(doc)formScope.set(doc.id,{stage,survey});
 }

export function evidenceMatchesCase(scope:string,item:CorrectionCase){
 if(scope.includes('::correction::'))return `${scope}:`.includes(`::correction::${item.id}:`);
 const part=scope.slice(scope.indexOf(':')+1), session=part.match(/SESI-\d+/)?.[0];
 if(session&&/^SESI-\d+$/.test(item.linkedRecordId??''))return session===item.linkedRecordId;
 let stage='',survey='';
 const periodic=part.match(/^stage3b-(\d+)(?::|$)/);
 const ba=part.match(/^ba-([A-Za-z0-9]+)-p\d+-(.+)-audit([123])/);
 const form=part.match(/^(?::audit-([123]):)?form-([a-z0-9-]+)/);
 if(/^stage0(?::|$)/.test(part))stage='S';
 else if(part.startsWith('calibration-'))stage='K';
 else if(/^stage2-approval(?::|$)/.test(part))stage='U';
 else if(part.startsWith('production-')){stage='U';survey=part.slice(11).split(':')[0];}
 else if(/^harian(?::|$)/.test(part)||part.startsWith('stage3a-session-'))stage='H';
 else if(part.startsWith('stage3a-')){stage='H';survey=part.slice(8).split(':')[0];}
 else if(periodic){if(item.cyclePeriod!==undefined&&item.cyclePeriod!==Number(periodic[1]))return false;stage='V';}
 else if(part.startsWith('lendutan-')){stage='V';survey='Lendutan';}
 else if(/^stage4(?::|$)/.test(part))stage='G';
 else if(part.startsWith('stage6-'))stage='P';
 else if(ba){
  stage=({kalibrasi:'K',konsistensi:'V',internal:'V',duaMingguan:'V',bertahap:'G',penerimaan:'P',audit:`A${ba[3]}`} as Record<string,string>)[ba[1]]??'';
  survey=ba[2];
 }else if(form){
  const source=formScope.get(form[2]);stage=form[1]?`A${form[1]}`:source?.stage??'';survey=source?.survey??'';
 }
 const stages:Record<string,string[]>={
  S:['Persiapan','Persiapan & SPMK'],K:['Kalibrasi'],U:['Kalibrasi','Validasi produksi'],
  H:['Survei harian','Verval 14 hari'],V:['Verval 14 hari'],G:['Gerbang RNI/LRS'],P:['Penerimaan','Penerimaan & termin'],
  A1:['Audit tingkat 1'],A2:['Audit tingkat 2'],A3:['Audit tingkat 3'],
 };
 return !!stages[stage]?.some(value=>value.toLowerCase()===item.blockedStage.toLowerCase())&&
  (!survey||!item.surveyType||survey===item.surveyType);
}
export function attachmentLocked(state:OperationalWorkflowState|undefined,scope:string){
 return !!state?.acceptance.finalAcceptance&&scope.split(':')[0]===state.project.id&&
  !state.corrections.some(item=>item.status!=='Ditutup'&&(
   `${scope}:`.includes(`::correction::${item.id}:`)||
   ['Disetujui','Dilaksanakan'].includes(item.status)&&evidenceMatchesCase(scope,item)
  ));
}
export function useAttachmentLockReason(scope:string) {
 const state=useContext(AttachmentLockContext);
 return attachmentLocked(state,scope)?'Paket sudah diterima. Bukti hanya dapat diubah untuk lingkup kasus yang berwenang.':'';
}
export function useCanAppendAcceptedBa(scope:string){
 const state=useContext(AttachmentLockContext);
 return state?.role==='PIC Balai / Pengguna Jasa'&&/^[^:]+:(?:ba-|stage6-acceptance(?::|$))/.test(scope);
}
