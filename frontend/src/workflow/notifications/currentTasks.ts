import {activeClarification,clarificationRespondent} from '../auditClarification';
import {stagedDecisionProjection} from '../ba/stagedDecisionProjection';
import {sourceInspectionStatus} from '../repository/sourceChecklistRepository';
import {calibrationReviewEntries,calibrationSourceSignature,CALIBRATION_REVIEW_SUBJECTS,calibrationSubjectEvidenceReady} from '../calibrationReview';
import {stagedSurveyReviewMode} from '../stagedReviewPolicy';
import {auditPackagePrepared,auditReviewEligibility} from '../auditReviewEligibility';
import {finalAcceptanceBlockers} from '../acceptanceReadiness';
import type {OperationalWorkflowState,WorkflowRole} from '../model';
import type {Principal} from '../repository/contracts';
import type {BaIdentity,BaVersion} from '../ba/documentRepository';
import {documentActors,documentSubmitters} from '../ba/documentWorkflow';
import {BALAI,CENTRE,PROVIDER,documentIdentityAvailable,documentIdentityKey,eventId,operationalPackage,projectWorkflow,type Duty,type NotificationConfig,type Target} from './notificationEvents';
import {assigned,viewerMember,SELECTION,auditReady} from './notificationRules';
export type CurrentTask={id:string;packageId:string;title:string;status:string;category:string;target:Target};
export type CurrentDocument={identity:BaIdentity;versions:BaVersion[]};
/** Read-only current work projection. Never writes inbox events or delivery dates. */
export function currentTasks(packages:Record<string,OperationalWorkflowState>,cfg:NotificationConfig,p:Principal,documents:CurrentDocument[]):CurrentTask[]{
 const member=viewerMember(cfg,p),out=new Map<string,CurrentTask>();if(!member||p.role==='Admin')return [];
 for(const s of Object.values(packages)){
  const pkg=s.project.id;if(!operationalPackage(s)||!p.packageIds.includes(pkg))continue;
  const projection=projectWorkflow(s);
  const add=(key:string,title:string,status:string,role:WorkflowRole,duty:Duty,target:Target,category='Tahapan paket')=>{
   if(!assigned(member,s,role,duty))return;const id=eventId('current-work',pkg,key);out.set(id,{id,packageId:pkg,title,status,category,target});
  };
  for(const kind of ['preparation','production'] as const){const status=projection[kind],label=kind==='preparation'?'Persiapan':'Validasi produksi',target:Target={module:'workflow',packageId:pkg,selection:SELECTION[kind]};
   if(status==='Diajukan')add(kind,`${label} menunggu pemeriksaan`,status,BALAI,'review',target);
   if(['Perlu Revisi','Ditolak'].includes(status))add(kind,`${label} perlu perbaikan`,status,PROVIDER,'lead',target);
  }
  for(const [id,c] of Object.entries(projection.periods)){
   const period=Number(id);if(!Number.isSafeInteger(period)||period<1)continue;
   const target:Target={module:'workflow',packageId:pkg,selection:SELECTION.period,period};
   // A formal open period correction takes priority over generic period work.
   const openCase=s.corrections.some(x=>x.status!=='Ditutup'&&(x.blockedStage==='Verval 14 hari'||['Konsistensi gagal','Temuan proses verval'].includes(x.source))&&(x.cyclePeriod===undefined||x.cyclePeriod===period));
   if(c.resubmissionRequired){if(!openCase)add(`period:${id}`,`Ajukan ulang verval · periode ${id}`,c.review,PROVIDER,'lead',target);}
   else if(c.review==='Temuan'){if(!openCase)add(`period:${id}`,`Tindak lanjut verval · periode ${id}`,c.review,PROVIDER,'lead',target);}
   else if(c.submitted&&c.review!=='Sesuai'&&!openCase)add(`period:${id}`,`Pemeriksaan verval · periode ${id}`,c.review,BALAI,'review',target);
  }
  for(const survey of s.project.surveyTypes){
   const signature=calibrationSourceSignature(s,survey),entries=calibrationReviewEntries(s,survey);
   for(const subject of CALIBRATION_REVIEW_SUBJECTS){
    const entry=entries[subject];
    if(s.corrections.some(c=>c.calibrationFinding?.surveyType===survey&&c.calibrationFinding.subject===subject&&c.status!=='Ditutup'))continue;
    const target:Target={module:'workflow',packageId:pkg,selection:SELECTION.calibration,survey,calibrationSubject:subject};
    if(!entry||entry.sourceSignature!==signature){
     if(projection.preparation==='Disetujui'&&calibrationSubjectEvidenceReady(s,survey,subject))add(`calibration:${survey}:${subject}`,`Pemeriksaan kalibrasi · ${survey} · ${subject}`,entry?'Data berubah':'Belum diperiksa',BALAI,'review',target);
     continue;
    }
    if(entry.result==='Sesuai')continue;
    if(entry.response)add(`calibration:${survey}:${subject}`,`Periksa tanggapan kalibrasi · ${survey} · ${subject}`,'Menunggu pemeriksaan',BALAI,'review',target);
    else add(`calibration:${survey}:${subject}`,`Tanggapi pemeriksaan kalibrasi · ${survey} · ${subject}`,entry.result,PROVIDER,'lead',target);
   }
   if(auditPackagePrepared(s)){
    const sourceMode=stagedSurveyReviewMode(survey,s.productionTests.PCI.pciManual!==false);
    const target:Target={module:'workflow',packageId:pkg,selection:SELECTION.submission,survey};
    if(sourceMode==='source-form'){
     const status=sourceInspectionStatus(pkg,survey,'staged',s.productionTests.PCI.pciManual!==false,s.project);
     if(!status.complete)add(`staged:${survey}`,`Pemeriksaan V&V bertahap · ${survey}`,'Checklist belum lengkap',BALAI,'review',target);
     else {
      const decision=stagedDecisionProjection(s,survey);
      // Option A: the Balai "Hasil review" decides the survey; the BA review stays a separate task.
      const review=s.submission.stagedReviews?.[survey]?.decision;
      if(review==='Temuan')add(`staged:${survey}`,`Tindak lanjut V&V bertahap · ${survey}`,review,PROVIDER,'lead',target);
      else if(decision&&['Temuan','Diterima dengan catatan','Diterima bersyarat','Ditolak sebagian'].includes(decision.status))
       add(`staged:${survey}`,`Tindak lanjut V&V bertahap · ${survey}`,decision.status,PROVIDER,'lead',target);
      else if(review!=='Sesuai')add(`staged:${survey}`,`Tetapkan hasil review V&V bertahap · ${survey}`,'Menunggu hasil review',BALAI,'review',target);
      const identity:BaIdentity={packageId:pkg,kind:'bertahap',period:0,survey,auditLevel:1};
      const key=documentIdentityKey(identity),version=documents.find(d=>documentIdentityKey(d.identity)===key)?.versions.at(-1);
      // No inferred owner: only explicit document assignment. Rejected and submitted
      // versions are already handled by the document queue below.
      if(cfg.documentOwners?.[key]?.includes(member.id)){
       const documentTarget:Target={module:'document',packageId:pkg,identity};
       if(!version||version.status==='local-draft')add(key,`BA Bertahap · ${survey}`,'Belum diajukan',PROVIDER,'lead',documentTarget,'Dokumen Mutu');
       else if(version.status==='reviewed-local'&&decision?.status==='Perlu pemeriksaan ulang')add(key,`BA Bertahap · ${survey}`,'Perlu pemeriksaan ulang',PROVIDER,'lead',documentTarget,'Dokumen Mutu');
      }
     }
     continue;
    }
    const decision=s.submission.stagedReviews?.[survey]?.decision;
    if(decision==='Temuan')add(`staged:${survey}`,`Tindak lanjut V&V bertahap · ${survey}`,decision,PROVIDER,'lead',target);
    else if(decision!=='Sesuai')add(`staged:${survey}`,`Pemeriksaan V&V bertahap · ${survey}`,'Belum diperiksa',BALAI,'review',target);
   }
  }
  if(projection.submission==='Error')add('submission','Perbaiki penyerahan data','Error',PROVIDER,'lead',{module:'workflow',packageId:pkg,selection:SELECTION.submission});
  if(!s.acceptance.finalAcceptance&&projection.acceptance!=='Ditolak'&&finalAcceptanceBlockers(s).length===0)add('acceptance','Penerimaan data siap diputuskan','Menunggu keputusan',BALAI,'review',{module:'workflow',packageId:pkg,selection:SELECTION.acceptance});
  if(projection.acceptance==='Ditolak')add('acceptance','Tindak lanjut penolakan penerimaan','Ditolak',PROVIDER,'lead',{module:'workflow',packageId:pkg,selection:SELECTION.acceptance});
  for(const level of [1,2,3] as const){const target:Target={module:'workflow',packageId:pkg,selection:SELECTION.audit,auditLevel:level};
   if(projection.audits[level-1]?.status==='Klarifikasi'){
    const request=activeClarification(s.audits[level-1]);
    if(auditReviewEligibility(s,level,projection.auditPrepared===true).canStart){
     if(level!==1&&request&&!request.response){const actor=clarificationRespondent(level);add(`audit:${level}`,`Tanggapi klarifikasi audit tingkat ${level}`,'Menunggu tanggapan',actor,actor===PROVIDER?'lead':'review',target);}
     else add(`audit:${level}`,`Tinjau klarifikasi audit tingkat ${level}`,'Klarifikasi',level===1?PROVIDER:level===2?BALAI:CENTRE,level===1?'lead':'audit',target);
    }
    continue;
   }
   if(level===1&&auditPackagePrepared(s)&&(projection.audits[0]?.requiresReview||!['Lulus','Ditolak','Klarifikasi'].includes(projection.audits[0]?.status)))add('audit:1','Audit tingkat 1 siap dikerjakan','Menunggu audit',PROVIDER,'lead',target);
   else if(level>1&&auditReady(level,projection))add(`audit:${level}`,`Audit tingkat ${level} siap diperiksa`,'Menunggu pemeriksaan',level===2?BALAI:CENTRE,'audit',target);
   else if(level<3&&projection.audits[level-1]?.status==='Ditolak'&&!s.corrections.some(c=>c.source===`Penolakan audit tingkat ${level}`&&c.status!=='Ditutup'))add(`audit:${level}`,`Tindak lanjut audit tingkat ${level}`,'Ditolak',PROVIDER,'lead',target);
  }
  for(const {identity,versions} of documents){
   if(!documentIdentityAvailable(identity,s))continue;const v=versions.at(-1);if(!v)continue;
   const key=documentIdentityKey(identity),actors=documentActors(identity),target:Target={module:'document',packageId:pkg,identity};
   const duty=(role:WorkflowRole):Duty=>role===PROVIDER?'lead':role===CENTRE?'audit':'review';
   const names={kalibrasi:'Kalibrasi',konsistensi:'Konsistensi',internal:'Internal',duaMingguan:'Dua Mingguan',bertahap:'Bertahap',audit:'Audit',penerimaan:'Penerimaan'};
   const label=`BA ${names[identity.kind]} · ${identity.survey}${identity.period?` · periode ${identity.period}`:''}${identity.kind==='audit'?` · tingkat ${identity.auditLevel}`:''}${identity.activityRef?` · kegiatan ${identity.activityRef}`:''}${identity.acceptanceScope?` · ${identity.acceptanceScope==='final'?'penerimaan akhir':identity.acceptanceScope}`:''}`;
   if(v.status==='local-draft'&&cfg.documentOwners?.[key]?.includes(member.id)){
    for(const role of documentSubmitters(identity))add(key,label,'Belum diajukan',role,duty(role),target,'Dokumen Mutu');
   }else if(v.status==='submitted-local'){
    if((identity.kind==='duaMingguan'||identity.kind==='bertahap')&&v.actor===actors.reviewer)continue;
    add(key,label,'Menunggu pemeriksaan',actors.reviewer,duty(actors.reviewer),target,'Dokumen Mutu');
   }else if(['revision-requested-local','rejected-local'].includes(v.status)&&cfg.documentOwners?.[key]?.includes(member.id)){
    for(const role of documentSubmitters(identity))add(key,label,v.status==='rejected-local'?'Ditolak':'Perlu revisi',role,duty(role),target,'Dokumen Mutu');
   }
  }
 }
 return [...out.values()];
}
