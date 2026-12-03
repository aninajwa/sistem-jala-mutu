import type {Principal} from '../repository/contracts';
import {demoOverdueScenario,DEMO_PACKAGE,DEMO_OBLIGATION} from './demoOverdueScenario';
import {demoActions,type DemoActor,type DemoCase,type DemoAction} from './demoOverdueWorkflow';
export type OverduePageStorage=Pick<Storage,'getItem'|'setItem'>;
export function overduePageActor(p:Principal,enabled:boolean):DemoActor|undefined {
 if(!enabled||p.source!=='local-test'||!p.packageIds.includes(DEMO_PACKAGE))return;
 return p.role==='Penyedia Jasa / Ketua Tim'?'Penyedia':p.role==='PIC Balai / Pengguna Jasa'?'Balai':undefined;
}
export function overduePageTab(c:DemoCase,actor:DemoActor):string {
 if(c.status==='Ditutup')return 'Riwayat';
 if(actor==='Penyedia')return demoActions(c,actor).length?'Tugas Saya':'Menunggu Verifikasi';
 return c.status==='Menunggu Persetujuan'?'Antrian Verifikasi':demoActions(c,actor).length?'Verifikasi Ulang':'Tindak Lanjut Paket';
}
export function overduePageCases(storage:OverduePageStorage,p:Principal,enabled:boolean,now:Date):DemoCase[]{
 if(!overduePageActor(p,enabled))return [];
 return demoOverdueScenario(storage,now,'unknown').listCases().filter(c=>c.packageId===DEMO_PACKAGE&&c.obligationId===DEMO_OBLIGATION);
}
export async function seedOverduePage(storage:OverduePageStorage,p:Principal,enabled:boolean,now:Date){
 if(!overduePageActor(p,enabled)||overduePageCases(storage,p,enabled,now).length)return;
 // One isolated fixture per browser ledger, not a recurring operational schedule.
 await demoOverdueScenario(storage,now,'none').reconcile(DEMO_PACKAGE,DEMO_OBLIGATION,now);
}
export function advanceOverduePage(storage:OverduePageStorage,p:Principal,enabled:boolean,id:string,action:DemoAction,note:string,now:Date,reference?:string){
 const actor=overduePageActor(p,enabled);
 if(!actor||!overduePageCases(storage,p,enabled,now).some(c=>c.id===id))throw new Error('Kasus tidak tersedia untuk akun ini.');
 return demoOverdueScenario(storage,now,'unknown').advance(id,actor,action,note,now,reference);
}
