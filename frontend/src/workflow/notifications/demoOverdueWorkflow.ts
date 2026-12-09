import type {AdministrativeCase} from './overdueCaseTransaction';
export type DemoActor='Penyedia'|'Balai';
export type DemoStatus='Terbuka'|'Menunggu Persetujuan'|'Disetujui'|'Dilaksanakan'|'Verifikasi Ulang'|'Ditutup';
export type DemoAction='submit'|'approve'|'return'|'execute'|'verify-pass'|'verify-fail'|'close';
export type DemoHistory={action:DemoAction;actor:DemoActor;note:string;at:string;reference?:string};
export type DemoCase=Omit<AdministrativeCase,'status'>&{status:DemoStatus;history?:DemoHistory[];verification?:'pass'|'fail'};
export function demoActions(c:DemoCase,actor:DemoActor):DemoAction[]{
 switch(c.status){
 case 'Terbuka':return actor==='Penyedia'?['submit']:[];
 case 'Menunggu Persetujuan':return actor==='Balai'?['approve','return']:[];
 case 'Disetujui':return actor==='Penyedia'?['execute']:[];
 case 'Dilaksanakan':return actor==='Balai'?['verify-pass','verify-fail']:[];
 case 'Verifikasi Ulang':return c.verification==='pass'&&actor==='Balai'?['close']:c.verification==='fail'&&actor==='Penyedia'?['submit']:[];
 default:return [];
 }
}
export function requiresActionReference(action:DemoAction):boolean{return action==='execute'||action==='verify-pass'||action==='verify-fail';}
/** Synthetic termin exercise only; does not infer operational reviewer authority. */
export function advanceDemoCase(c:DemoCase,actor:DemoActor,action:DemoAction,note:string,now:Date,reference?:string):DemoCase{
 if(requiresActionReference(action)&&!reference?.trim())throw new Error('Referensi bukti wajib diisi');
 if(!c.packageId.startsWith('PAKET-DEMO-')||!demoActions(c,actor).includes(action)||!note.trim()||!Number.isFinite(now.getTime())||now.getTime()<Date.parse(c.history?.at(-1)?.at??c.openedAt))throw new Error('Tindakan simulasi tidak valid');
 const status:Record<DemoAction,DemoStatus>={submit:'Menunggu Persetujuan',approve:'Disetujui',return:'Terbuka',execute:'Dilaksanakan','verify-pass':'Verifikasi Ulang','verify-fail':'Verifikasi Ulang',close:'Ditutup'};
 return {...c,status:status[action],verification:action==='verify-pass'?'pass':action==='verify-fail'?'fail':action==='close'?c.verification:undefined,history:[...(c.history??[]),{action,actor,note:note.trim(),at:now.toISOString(),...(reference?.trim()?{reference:reference.trim()}:{})}]};
}
