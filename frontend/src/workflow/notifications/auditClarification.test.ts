import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoWorkflow} from '../demoScenario';
import {activeClarification,clarificationAuditor,clarificationRespondent,requestAuditClarification,respondAuditClarification,CLARIFICATION_RESPONSE_ACTION} from '../auditClarification';
import {workflowMutationError as guard} from '../access/workflowMutationGuard';
import {workflowMutationError as workspaceGuard} from '../workflowMutationPermissions';
import {retainDecisionHistory} from '../workflowRevisions';
import {currentTasks} from './currentTasks';
import {workflowEvents,stateMatches} from './notificationRules';
import {PROVIDER,BALAI,CENTRE,projectWorkflow,emptyConfig,type Duty} from './notificationEvents';
import type {OperationalWorkflowState,WorkflowRole} from '../model';
import type {Principal} from '../repository/contracts';
const at='2026-11-29T12:00:00.000Z',later='2026-11-29T12:01:00.000Z',selection='/verification:Audit tingkat 1–3';
function fixture(level:2|3){const s=createDemoWorkflow('audit1-provider');s.project.id='PK-CLARIFICATION';s.project.balai='Balai Uji';s.submission.validationStatus='VALID';s.audits[0].status='Lulus';s.audits[0].requiresReview=false;s.audits[1].status=level===2?'Dalam Review':'Lulus';s.audits[1].requiresReview=false;s.audits[2].status=level===3?'Dalam Review':'Belum Dimulai';s.role=clarificationAuditor(level);return s;}
function requested(s:OperationalWorkflowState,level:2|3){const next=structuredClone(s);const requests=requestAuditClarification(s,level,'Jelaskan bukti','request-1',at);assert.ok(requests);Object.assign(next.audits[level-1],{status:'Klarifikasi',decisionNote:'Jelaskan bukti',clarifications:requests});return next;}
function queues(s:OperationalWorkflowState,role:WorkflowRole,level:2|3){const cfg=emptyConfig();cfg.members=[PROVIDER,BALAI,CENTRE].map((role,i)=>({id:String(i),name:role,role,active:true,assignments:[{packageId:s.project.id,balai:s.project.balai,duties:(i===0?['lead']:i===1?['review','audit']:['audit']) as Duty[]}]}));const p:Principal={id:cfg.members.find(m=>m.role===role)!.id,role,source:'server',packageIds:[s.project.id],balaiIds:[s.project.balai]};return currentTasks({[s.project.id]:s},cfg,p,[]).filter(t=>t.target.module==='workflow'&&t.target.auditLevel===level);}
for(const level of [2,3] as const)test(`Audit ${level}: request, answer and review transfer without transferring decision authority`,()=>{
 const s=fixture(level),next=requested(s,level),auditor=s.role,respondent=clarificationRespondent(level);
 assert.equal(guard(s,next,s.role),undefined);assert.equal(workspaceGuard(s,next,selection),undefined);
 const e=workflowEvents(projectWorkflow(s),next,1,at).find(e=>e.type==='audit.clarification.requested')!;
 assert.ok(e);assert.equal(e.recipientRole,respondent);assert.equal(stateMatches(e,next),true);
 assert.equal(queues(next,respondent,level).filter(t=>t.title.includes('Tanggapi klarifikasi')).length,1);
 assert.equal(queues(next,auditor,level).length,0);
 for(const role of [PROVIDER,BALAI,CENTRE,'Admin'] as WorkflowRole[])if(role!==respondent)assert.equal(respondAuditClarification({...next,role},level,'request-1','Jawaban','REF',later),undefined);
 const responseBefore={...next,role:respondent};
 assert.equal(respondAuditClarification(responseBefore,level,'request-1','Jawaban','',later),undefined);
 const answered=respondAuditClarification(responseBefore,level,'request-1','Jawaban','REF',later)!;assert.ok(answered);
 assert.equal(workspaceGuard(responseBefore,answered,selection),undefined);assert.equal(guard(responseBefore,answered,respondent),undefined);
 const journaled={...retainDecisionHistory(responseBefore,answered,later),events:[{id:'evt-response',date:responseBefore.simulationDate,actor:respondent,action:CLARIFICATION_RESPONSE_ACTION,object:`Audit tingkat ${level}`,oldValue:'',newValue:'Jawaban'},...responseBefore.events]};
 assert.equal(guard(responseBefore,journaled,respondent),undefined);
 const malicious=structuredClone(answered);malicious.audits[level-1].status='Lulus';assert.ok(guard(responseBefore,malicious,respondent));assert.ok(workspaceGuard(responseBefore,malicious,selection));
 const extra=structuredClone(answered);extra.project.packageName='Ubah';assert.ok(guard(responseBefore,extra,respondent));
 assert.equal(answered.audits[level-1].status,'Klarifikasi');assert.equal(answered.corrections.length,next.corrections.length);
 assert.equal(respondAuditClarification(answered,level,'request-1','Lain','REF',later),undefined);
 assert.equal(stateMatches(e,answered),false);
 const reply=workflowEvents(projectWorkflow(next),answered,2,later).find(e=>e.type==='audit.clarification.responded')!;assert.equal(reply.recipientRole,auditor);assert.equal(stateMatches(reply,answered),true);
 assert.equal(queues(answered,respondent,level).length,0);assert.equal(queues(answered,auditor,level).filter(t=>t.title.includes('Tinjau klarifikasi')).length,1);
 const overwrite=structuredClone(answered);overwrite.role=auditor;overwrite.audits[level-1].clarifications![0].response!.note='Palsu';assert.ok(guard({...answered,role:auditor},overwrite,auditor));
 const reset=structuredClone(answered);reset.role=auditor;reset.audits[level-1].clarifications=[];assert.ok(guard({...answered,role:auditor},reset,auditor));
 const reopened={...answered,role:auditor};const nextRequest=requestAuditClarification(reopened,level,'Penjelasan tambahan','request-2',later);assert.equal(nextRequest?.length,2);assert.deepEqual(nextRequest?.[0],answered.audits[level-1].clarifications![0]);
 const stale=structuredClone(answered);stale.audits[level-1].status='Dalam Review';assert.equal(activeClarification(stale.audits[level-1]),undefined);assert.equal(stateMatches(reply,stale),false);
});
test('clarification requires the actual audit gate and preserves legacy states without fabricating request records',()=>{const s=fixture(3);s.submission.rawFileName='';assert.equal(requestAuditClarification(s,3,'A','id',at),undefined);s.audits[2].status='Klarifikasi';assert.equal(activeClarification(s.audits[2]),undefined);assert.equal(respondAuditClarification({...s,role:BALAI},3,'id','Jawaban','REF',later),undefined);});
