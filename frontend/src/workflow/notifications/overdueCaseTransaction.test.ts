import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileOverdueCase,type OverdueTransactionRepository,type OverdueTransactionState,type AdministrativeCase,type OverdueReceipt} from './overdueCaseTransaction';
import type {Obligation} from './notificationEvents';
const now=new Date('2026-12-01T01:00:00Z');
function fixture(){
 const obligation:Obligation={id:'term:1',packageId:'FIXTURE-A',title:'Termin 1',kind:'long-term',dueDate:'2026-12-01',completed:false,cancelled:false,role:'Penyedia Jasa / Ketua Tim',duty:'lead',target:{module:'workflow',packageId:'FIXTURE-A',selection:'acceptance'},subject:{kind:'submission',id:'1'},reference:'Fixture jadwal'};
 const receipts=new Map<string,OverdueReceipt>(),cases=new Map<string,AdministrativeCase>(), open=new Set<string>();
 const state:OverdueTransactionState={obligation,evidence:{packageId:obligation.packageId,obligationId:obligation.id,dueDate:obligation.dueDate,observedAt:now.toISOString(),state:'none',reference:'Fixture status'},existingOpenCaseIds:open,receipts};
 // In-memory transaction fixture only; synchronous decision and commit; no browser data.
 const repo:OverdueTransactionRepository={async transact(_p,_o,decide){const mutation=decide(state);if(!mutation)return;if(mutation.newCase)cases.set(mutation.newCase.id,mutation.newCase);receipts.set(mutation.receipt.key,mutation.receipt);return mutation.receipt;}};
 return {state,repo,cases,receipts,open,run:()=>reconcileOverdueCase(repo,obligation.packageId,obligation.id,now)};
}
test('transaction persists administrative case and receipt without technical attributes',async()=>{const f=fixture();const r=await f.run();assert.equal(r?.disposition,'opened');assert.equal(f.cases.size,1);assert.equal(f.receipts.size,1);const c=f.cases.get(r!.caseId)!;assert.equal(c.status,'Terbuka');assert.equal(c.openedAt,now.toISOString());assert.equal('severity' in c,false);});
test('repeated and concurrent reconciliation in fixture produces one case',async()=>{const f=fixture();await Promise.all([f.run(),f.run(),f.run()]);assert.equal(f.cases.size,1);assert.equal(f.receipts.size,1);assert.equal(await f.run(),undefined);});
test('current status is checked inside transaction',async()=>{const f=fixture();f.state.obligation.completed=true;assert.equal(await f.run(),undefined);f.state.obligation.completed=false;f.state.evidence!.state='started';assert.equal(await f.run(),undefined);assert.equal(f.cases.size,0);});
test('existing correction must still be open and is linked without new case',async()=>{const f=fixture();f.state.obligation.kind='correction';f.state.obligation.target={module:'correction',packageId:'FIXTURE-A',caseId:'C1'};assert.equal(await f.run(),undefined);f.open.add('C1');const r=await f.run();assert.equal(r?.disposition,'linked');assert.equal(r?.caseId,'C1');assert.equal(f.cases.size,0);assert.equal(f.receipts.size,1);});
test('repository returning another obligation cannot create case',async()=>{const f=fixture();assert.equal(await reconcileOverdueCase(f.repo,'OTHER','term:1',now),undefined);assert.equal(f.cases.size,0);});
test('transaction failure propagates without reported success',async()=>{const repo:OverdueTransactionRepository={async transact(){throw new Error('commit failed');}};await assert.rejects(reconcileOverdueCase(repo,'FIXTURE-A','term:1',now),/commit failed/);});
