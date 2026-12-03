import type {Principal} from '../repository/contracts';
import {overduePageActor,overduePageCases,type OverduePageStorage} from './overduePageAdapter';
import type {DemoAction,DemoCase} from './demoOverdueWorkflow';
const KEY='jala-mutu:demo:overdue-inbox:v1';
const titles:Record<DemoAction,string>={submit:'Usulan tindakan diajukan',approve:'Usulan tindakan disetujui',return:'Usulan tindakan dikembalikan',execute:'Hasil tindakan diserahkan','verify-pass':'Verifikasi ulang lulus','verify-fail':'Verifikasi ulang gagal',close:'Kasus keterlambatan ditutup'};
export type OverdueInboxItem={id:string;caseId:string;packageId:string;title:string;at:string;read:boolean;resolved:boolean};
function readKeys(storage:OverduePageStorage,p:Principal):Set<string>{const raw=storage.getItem(`${KEY}:${encodeURIComponent(p.id)}:${encodeURIComponent(p.role)}`);if(!raw)return new Set();const data:unknown=JSON.parse(raw);if(!Array.isArray(data)||!data.every(x=>typeof x==='string'))throw new Error('Status baca tidak valid');return new Set(data);}
export function overdueInbox(storage:OverduePageStorage,p:Principal,enabled:boolean,cases:DemoCase[]):OverdueInboxItem[]{
 const actor=overduePageActor(p,enabled);if(!actor)return [];
 const keys=readKeys(storage,p);
 return cases.filter(c=>c.packageId.startsWith('PAKET-DEMO-')&&p.packageIds.includes(c.packageId)).flatMap(c=>{
 const event=(suffix:string,title:string,at:string):OverdueInboxItem=>{const id=`${c.id}:${suffix}`;return {id,caseId:c.id,packageId:c.packageId,title,at,read:keys.has(id),resolved:c.status==='Ditutup'};};
 return [event('opened','Kasus keterlambatan dibuka',c.openedAt),...(c.history??[]).flatMap((h,i)=>h.actor!==actor?[event(`action:${i}`,titles[h.action],h.at)]:[])];
 }).sort((a,b)=>b.at.localeCompare(a.at)||b.id.localeCompare(a.id));
}
export function markOverdueInboxRead(storage:OverduePageStorage,p:Principal,enabled:boolean,ids:string[],now:Date){
 if(!overduePageActor(p,enabled))return;
 const allowed=new Set(overdueInbox(storage,p,enabled,overduePageCases(storage,p,enabled,now)).map(n=>n.id));
 const keys=readKeys(storage,p);for(const id of ids)if(allowed.has(id))keys.add(id);
 storage.setItem(`${KEY}:${encodeURIComponent(p.id)}:${encodeURIComponent(p.role)}`,JSON.stringify([...keys]));
}
