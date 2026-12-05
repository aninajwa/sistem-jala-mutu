import type { OperationalWorkflowState } from '../model';
import type { Principal } from '../repository/contracts';
import { correctionNextStep } from '../checkpoint09Corrections';
import { operationalPackage, eventId, PROVIDER, CENTRE, type NotificationConfig, type Target } from './notificationEvents';
import { assigned, caseOwnerAllows, viewerMember } from './notificationRules';

/** Current work, not a reconstructed delivery or a read receipt. */
export type CorrectionTask = { id:string; packageId:string; caseId:string; title:string; status:string; target:Target };
export function correctionTasks(packages:Record<string,OperationalWorkflowState>,config:NotificationConfig,p:Principal):CorrectionTask[] {
 const member=viewerMember(config,p);if(!member||p.role==='Admin')return [];
 const tasks=new Map<string,CorrectionTask>();
 for(const s of Object.values(packages)){
  if(!operationalPackage(s)||!p.packageIds.includes(s.project.id))continue;
  for(const c of s.corrections){
   if(c.status==='Ditutup')continue;
   const step=correctionNextStep(c),duty=step.actor===PROVIDER?'lead':step.actor===CENTRE?'audit':'review';
   if(!assigned(member,s,step.actor,duty))continue;
   if(step.actor===PROVIDER&&!caseOwnerAllows(config,s.project.id,c.id,member.id))continue;
   const id=eventId('current-correction',s.project.id,c.id);
   tasks.set(id,{id,packageId:s.project.id,caseId:c.id,title:`${c.id} · ${step.label}`,status:c.status,target:{module:'correction',packageId:s.project.id,caseId:c.id}});
  }
 }
 return [...tasks.values()];
}
