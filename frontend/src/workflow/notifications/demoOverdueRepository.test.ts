import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoOverdueRepository,DEMO_OVERDUE_KEY} from './demoOverdueRepository';
import type {Obligation} from './notificationEvents';
import type {FollowUpSnapshot} from './overdueCasePolicy';
const now=new Date('2026-12-01T01:00:00Z');
function fixture(){
 const values=new Map<string,string>([['operational','unchanged']]);
 const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}};
 const obligation:Obligation={id:'term:1',packageId:'PAKET-DEMO-H0',title:'Termin simulasi',kind:'long-term',dueDate:'2026-12-01',completed:false,cancelled:false,role:'Penyedia Jasa / Ketua Tim',duty:'lead',target:{module:'workflow',packageId:'PAKET-DEMO-H0',selection:'acceptance'},subject:{kind:'submission',id:'1'},reference:'Simulasi jadwal'};
 const evidence:FollowUpSnapshot={packageId:obligation.packageId,obligationId:obligation.id,dueDate:obligation.dueDate,observedAt:now.toISOString(),state:'none',reference:'Simulasi status'};
 const load=()=>({obligation,evidence,existingOpenCaseIds:new Set<string>()});
 const create=()=>createDemoOverdueRepository(storage,load);
 return {values,storage,obligation,evidence,create,load};
}
test('demo ledger survives repository recreation and deduplicates',async()=>{const f=fixture();const a=f.create();assert.equal((await a.reconcile(f.obligation.packageId,f.obligation.id,now))?.disposition,'opened');const b=f.create();assert.equal(b.listCases().length,1);assert.equal(await b.reconcile(f.obligation.packageId,f.obligation.id,now),undefined);assert.equal(b.listReceipts().length,1);assert.equal(f.values.get('operational'),'unchanged');});
test('demo repository rejects operational package and fresh started evidence',async()=>{const f=fixture();const a=f.create();assert.equal(await a.reconcile('REAL',f.obligation.id,now),undefined);f.evidence.state='started';assert.equal(await a.reconcile(f.obligation.packageId,f.obligation.id,now),undefined);assert.equal(f.values.has(DEMO_OVERDUE_KEY),false);});
test('storage failure propagates without success',async()=>{const f=fixture();const a=createDemoOverdueRepository({...f.storage,setItem(){throw new Error('quota');}},f.load);await assert.rejects(a.reconcile(f.obligation.packageId,f.obligation.id,now),/quota/);assert.equal(a.listCases().length,0);});
test('corrupt ledger fails closed rather than overwriting data',async()=>{const f=fixture();f.values.set(DEMO_OVERDUE_KEY,'broken');await assert.rejects(f.create().reconcile(f.obligation.packageId,f.obligation.id,now));assert.equal(f.values.get(DEMO_OVERDUE_KEY),'broken');});
