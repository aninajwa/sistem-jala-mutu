import {planOverdueCase,type FollowUpSnapshot,type OverdueCaseRequest,type OverdueScope} from './overdueCasePolicy';
import type {Obligation} from './notificationEvents';

/** Administrative record, deliberately not a technical CorrectionCase. */
export type AdministrativeCase = OverdueCaseRequest & {id:string; status:'Terbuka'; openedAt:string};
export type OverdueReceipt = {key:string; caseId:string; disposition:'opened'|'linked'};
export type OverdueTransactionState = {
  obligation:Obligation; evidence?:FollowUpSnapshot; existingOpenCaseIds:ReadonlySet<string>;
  receipts:ReadonlyMap<string,OverdueReceipt>;
};
export type OverdueMutation = {receipt:OverdueReceipt; newCase?:AdministrativeCase};
/** Server implementation must load current authoritative evidence and commit receipt + case
 * atomically under a unique idempotency constraint. No localStorage fallback. */
export interface OverdueTransactionRepository {
  transact(packageId:string, obligationId:string, decide:(state:OverdueTransactionState)=>OverdueMutation|undefined):Promise<OverdueReceipt|undefined>;
}
export async function reconcileOverdueCase(repo:OverdueTransactionRepository, packageId:string, obligationId:string, now:Date, scope:OverdueScope='operational'):Promise<OverdueReceipt|undefined> {
  return repo.transact(packageId,obligationId,state=>{
    const o=state.obligation;
    if(o.packageId!==packageId||o.id!==obligationId)return;
    const request=planOverdueCase(o,state.evidence,now,new Set(state.receipts.keys()),scope);
    if(!request)return;
    if(request.existingCaseId!==undefined){
      if(!request.existingCaseId||!state.existingOpenCaseIds.has(request.existingCaseId))return;
      return {receipt:{key:request.idempotencyKey,caseId:request.existingCaseId,disposition:'linked'}};
    }
    const id=`H0:${request.idempotencyKey}`;
    return {receipt:{key:request.idempotencyKey,caseId:id,disposition:'opened'},newCase:{...request,id,status:'Terbuka',openedAt:now.toISOString()}};
  });
}
