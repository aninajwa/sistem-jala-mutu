import test from 'node:test';
import assert from 'node:assert/strict';
import {demoOverdueScenario,DEMO_PACKAGE,DEMO_OBLIGATION} from './demoOverdueScenario';
import {DEMO_OVERDUE_KEY} from './demoOverdueRepository';
test('explicit demo scenario requires no follow-up, persists once and never writes operational keys',async()=>{
 const values=new Map([['operational','unchanged']]);const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}};const now=new Date('2026-12-01T01:00:00Z');
 for(const state of ['unknown','started'] as const)assert.equal(await demoOverdueScenario(storage,now,state).reconcile(DEMO_PACKAGE,DEMO_OBLIGATION,now),undefined);
 assert.equal(values.has(DEMO_OVERDUE_KEY),false);
 const repo=demoOverdueScenario(storage,now,'none');assert.equal((await repo.reconcile(DEMO_PACKAGE,DEMO_OBLIGATION,now))?.disposition,'opened');assert.equal(await repo.reconcile(DEMO_PACKAGE,DEMO_OBLIGATION,now),undefined);
 assert.equal(demoOverdueScenario(storage,now,'unknown').listCases().length,1);assert.equal(values.get('operational'),'unchanged');assert.equal(values.size,2);
});
