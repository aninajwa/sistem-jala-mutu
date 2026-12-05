/** Test harness only. Never import from production src or run in a normal browser profile. */
import {createDemoWorkflow} from '../src/workflow/demoScenario';
import {createInitialPackageStore,type WorkflowPackageStore} from '../src/workflow/packageStore';
import {PROVIDER,BALAI,CENTRE,emptyConfig,documentIdentityKey,type Duty} from '../src/workflow/notifications/notificationEvents';
import {sourceObligations} from '../src/workflow/notifications/notificationSchedule';
import {validateConfig} from '../src/workflow/notifications/notificationRepository';
import {addDays,jakartaDay} from '../src/workflow/operationalCalendar';
import {auditPackagePrepared} from '../src/workflow/auditReviewEligibility';
import {requestAuditClarification,clarificationAuditor} from '../src/workflow/auditClarification';
import {withProductionReferences} from '../src/workflow/testing/productionFixture';
import {CALIBRATION_REVIEW_SUBJECTS,calibrationSourceSignature} from '../src/workflow/calibrationReview';
import type {BaIdentity} from '../src/workflow/ba/documentRepository';
import type {WorkflowRole} from '../src/workflow/model';

export function notificationManualFixture(now=new Date()) {
 const today=jakartaDay(now), reference='Data uji terisolasi; bukan penugasan atau jadwal resmi';
 const prep=createDemoWorkflow('prep-review');
 prep.project={...prep.project,id:'NOTIF-UJI-PERSIAPAN',packageName:'Paket Uji Persiapan dan Jadwal',surveyTypes:['IRI'],surveyStartDate:addDays(today,-8),surveyEndDate:addDays(today,19)};
 prep.cycle.periodCompleted=false; prep.cycleHistory={}; prep.activeCyclePeriod=1;
 prep.acceptance.terms[0].dueDate=addDays(today,25); prep.acceptance.terms[0].complete=false;
 const revision=createDemoWorkflow('calibration-production');
 revision.project={...revision.project,id:'NOTIF-UJI-KALIBRASI',packageName:'Paket Uji Kalibrasi dan Dokumen',surveyTypes:['IRI']};
 revision.productionApproval='Perlu Revisi';
 const entry={result:'Perlu klarifikasi' as const,note:'Periksa kembali referensi sertifikat.',evidenceReference:'UJI-CERT-IRI',reviewedAt:today,reviewer:BALAI as 'PIC Balai / Pengguna Jasa',sourceSignature:calibrationSourceSignature(revision,'IRI')};
 revision.calibrationReviews={IRI:{...entry,subject:'Sertifikat kalibrasi',sections:{'Sertifikat kalibrasi':entry}}};
 const audit=withProductionReferences(createDemoWorkflow('audit1-provider'));
 audit.project={...audit.project,id:'NOTIF-UJI-AUDIT',packageName:'Paket Uji Audit Tingkat 3'};
 audit.submission.validationStatus='VALID';audit.audits[0].status='Lulus';audit.audits[0].requiresReview=false;
 audit.audits[1].status='Lulus';audit.audits[1].requiresReview=false;
 for(const type of audit.project.surveyTypes){
  if(!audit.calibrations.some(c=>c.surveyType===type))audit.calibrations.push({...audit.calibrations[0],id:`NOTIF-TEST-CAL-${type}`,surveyType:type});
  const evidence={result:'Sesuai' as const,note:'Bukti uji terisolasi',evidenceReference:'NOTIF-TEST-CAL',reviewedAt:audit.simulationDate,reviewer:BALAI as 'PIC Balai / Pengguna Jasa',sourceSignature:calibrationSourceSignature(audit,type)};
  audit.calibrationReviews={...audit.calibrationReviews,[type]:{...evidence,subject:'Hasil kalibrasi',sections:Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject=>[subject,evidence]))}};
 }
 if(!auditPackagePrepared(audit))throw new Error('Fixture audit tidak memenuhi gerbang kesiapan.');
 const correction=createDemoWorkflow('verval-finding');
 correction.project={...correction.project,id:'NOTIF-UJI-KOREKSI',packageName:'Paket Uji Tindakan Perbaikan'};
 const c=correction.corrections[0];c.id='KOR-UJI-01';c.status='Menunggu Persetujuan';c.approval='Belum Diajukan';
 const clarifications=([2,3] as const).map(level=>{
  const s=structuredClone(audit);s.project.id=`NOTIF-UJI-KLARIFIKASI-${level}`;s.project.packageName=`Paket Uji Klarifikasi Audit ${level}`;
  s.role=clarificationAuditor(level);s.audits[level-1].status='Dalam Review';
  if(level===2)s.audits[2].status='Belum Dimulai';
  const note='Mohon jelaskan referensi bukti pemeriksaan yang belum sesuai.';
  const requests=requestAuditClarification(s,level,note,`manual-clarification-${level}`,now.toISOString());
  if(!requests)throw new Error(`Fixture klarifikasi ${level} belum siap.`);
  Object.assign(s.audits[level-1],{status:'Klarifikasi',decisionNote:note,clarifications:requests});
  return s;
 });
 const states=[prep,revision,audit,correction,...clarifications];
 const defaultDemo=createInitialPackageStore().packages['PAKET-DEMO-001'];
 if(!defaultDemo)throw new Error('Fixture H+0 tidak tersedia.');
 const packages=Object.fromEntries([...states,defaultDemo].map(s=>[s.project.id,{...s,role:PROVIDER}]));
 const store:WorkflowPackageStore={activeRole:PROVIDER,activePackageId:prep.project.id,packages};
 const config=emptyConfig();
 const roles:WorkflowRole[]=[PROVIDER,BALAI,CENTRE,'Admin'];
 config.members=roles.map((role,i)=>({id:`manual-test-${i}`,name:['Ketua Tim Uji','PIC Balai Uji','Direktorat Uji','Admin Uji'][i],role,active:true,assignments:states.map(s=>({packageId:s.project.id,balai:s.project.balai,duties:(i===0?['lead']:i===1?['review','audit','supervise']:i===2?['audit','supervise']:['administration']) as Duty[]}))}));
 config.bindings=Object.fromEntries(config.members.map(m=>[`local:${m.role}`,m.id]));
 config.caseOwners={[`${correction.project.id}:${c.id}`]:'manual-test-0'};
 const submitted:BaIdentity={packageId:prep.project.id,kind:'duaMingguan',period:1,survey:'IRI',auditLevel:1};
 const returned:BaIdentity={...submitted,packageId:revision.project.id};
 config.documentOwners={[documentIdentityKey(submitted)]:['manual-test-0'],[documentIdentityKey(returned)]:['manual-test-0']};
 for(const o of sourceObligations(prep).filter(o=>o.id===`${prep.project.id}:cycle:1`||o.id===`${prep.project.id}:term:T1`))config.confirmedDates[o.id]={date:o.dueDate,reference,effectiveFrom:addDays(today,-10)};
 config.escalations=[{id:'manual-pic',enabled:true,obligationKind:'cycle14',afterDays:-7,level:1,recipientId:'manual-test-1',packageId:prep.project.id,reference},{id:'manual-centre',enabled:true,obligationKind:'long-term',afterDays:-30,level:3,recipientId:'manual-test-2',packageId:prep.project.id,reference}];
 config.appointments=[{id:'manual-audit',recipientId:'manual-test-2',packageId:audit.project.id,title:'Agenda pemeriksaan Audit Tingkat 3',date:addDays(today,4),role:CENTRE,duty:'audit',reference,target:{module:'workflow',packageId:audit.project.id,selection:'/verification:Audit tingkat 1–3',auditLevel:3}}];
 validateConfig(config,packages);
 // Establish real repository transitions for inbox, rather than seeding notice rows.
 const before=structuredClone(store);before.packages[prep.project.id].project.preparation.reportApproval='Draft';before.packages[revision.project.id].productionApproval='Diajukan';before.packages[audit.project.id].audits[1].status='Dalam Review';before.packages[correction.project.id].corrections[0].status='Terbuka';
 for(const s of clarifications){const a=before.packages[s.project.id].audits.find(a=>a.status==='Klarifikasi')!;a.status='Dalam Review';a.clarifications=[];a.decisionNote='';}
 const assignments=Object.fromEntries(roles.map(role=>[`local:${role}`,Object.keys(packages)]));
 return {before,store,config,assignments,submitted,returned};
}
