import {readLocal,writeLocal} from './localPersistence';
import {serverAttachments,serverAttachmentsOn} from './serverAttachments';
import type {EvidenceLink} from './evidenceLinks';
import type {WorkflowRole} from '../model';
/** Draft PP C.4.b/c and C.5.b/c require recorded sampling, without a periodic percentage. */
export const INTERNAL_PARAMETERS=['Pemeriksaan format dan kelengkapan data','Pemeriksaan kesesuaian hasil dengan metode yang ditetapkan','Identifikasi data yang perlu perbaikan','Validasi koordinat dan kesesuaian dengan sistem referensi lokasi','Cross-check antara personel penilai'];
export const JOINT_PARAMETERS=['Sampling data','Pemeriksaan peralatan','Peninjauan format data'];
export type LendutanPeriodRecord={values:Record<string,string>;history:{at:string;actor:WorkflowRole;field:string;before:string;after:string}[]};
export const lendutanPeriodKey=(scope:string,phase:string)=>`jala-lendutan-period-v1:${scope}:${phase}`;
/** Logged in: kept on the server in the package links store (scope "<paket_id>:lendutan-period:<phase>"); demo mode: this browser. */
const serverScope=(scope:string,phase:string)=>`${scope}:lendutan-period:${phase}`;
const onServer=(scope:string)=>serverAttachmentsOn()&&/^[1-9]\d{0,9}(?:::period-[1-9]\d*)?$/.test(scope);
const validateScope=(scope:string)=>{if(serverAttachmentsOn()&&!onServer(scope))throw new Error('Periode pemeriksaan tidak terkait paket.');};
const pending=new Map<string,{record:LendutanPeriodRecord;sending:boolean;dirty:boolean;waiters:Array<(error?:unknown)=>void>}>();
export function readLendutanPeriod(scope:string,phase:string):LendutanPeriodRecord{
 if(serverAttachmentsOn()&&!onServer(scope))return {values:{},history:[]};
 if(!onServer(scope))return readLocal<LendutanPeriodRecord>(lendutanPeriodKey(scope,phase),{values:{},history:[]});
 const queued=pending.get(serverScope(scope,phase));if(queued)return queued.record;
 const data=serverAttachments.links(serverScope(scope,phase)) as unknown as Partial<LendutanPeriodRecord>;
 return {values:data.values??{},history:Array.isArray(data.history)?data.history:[]};
}
/** Quick edits are merged: one save at a time, then the newest record. Resolves when the record is on the server. */
function writeServer(scope:string,phase:string,record:LendutanPeriodRecord):Promise<void>{
 const key=serverScope(scope,phase),entry=pending.get(key)??{record,sending:false,dirty:false,waiters:[]};
 entry.record=record;pending.set(key,entry);
 const done=new Promise<void>((resolve,reject)=>entry.waiters.push(error=>error?reject(error):resolve()));
 if(entry.sending){entry.dirty=true;return done;}
 entry.sending=true;
 void (async()=>{let failure:unknown;try{do{entry.dirty=false;await serverAttachments.writeLinks(key,entry.record as unknown as Record<string,EvidenceLink>);}while(entry.dirty);}catch(error){failure=error;}
  pending.delete(key);for(const settle of entry.waiters.splice(0))settle(failure);})();
 return done;
}
/** Returns a promise only when the record goes to the server. */
export function saveLendutanPeriod(scope:string,phase:string,role:WorkflowRole,field:string,value:string):Promise<void>|undefined{
 validateScope(scope);
 const owner=phase==='internal'?'Penyedia Jasa / Ketua Tim':'PIC Balai / Pengguna Jasa';
 if(!['internal','periodic14'].includes(phase)||role!==owner)throw new Error('Isian ini menjadi kewenangan '+owner+'.');
 const allowed=[...(phase==='internal'?INTERNAL_PARAMETERS:JOINT_PARAMETERS),'Kesimpulan','Rekomendasi','Data valid','Data tidak valid','Tindakan perbaikan','total','sample','sampleReference'];
 if(!allowed.includes(field))throw new Error('Isian pemeriksaan tidak dikenal.');
 const before=readLendutanPeriod(scope,phase);if(before.values[field]===value)return undefined;
 const next={values:{...before.values,[field]:value},history:[...before.history,{at:new Date().toISOString(),actor:role,field,before:before.values[field]??'',after:value}]};
 if(onServer(scope))return writeServer(scope,phase,next);
 writeLocal(lendutanPeriodKey(scope,phase),next);
 return undefined;
}
export function lendutanSampling(total:string,sample:string,reference:string){
 const count=(s:string)=>/^\d+$/.test(s.trim())?Number(s):NaN;
 const n=count(total),k=count(sample);
 if(!Number.isSafeInteger(n)||!Number.isSafeInteger(k)||n<=0||k<0||k>n)return {valid:false,complete:false,label:'Belum dapat dinilai',reason:'Isi total titik > 0 dan jumlah sampel bilangan bulat, tidak melebihi total.'};
 const valid=k>0,complete=valid&&!!reference.trim();
 return {valid:complete,complete,label:complete?'Cakupan tercatat':'Belum lengkap',reason:`${k}/${n} titik (${(k/n*100).toFixed(2)}%). Draft PP C.5 tidak menetapkan persentase minimum untuk pemeriksaan berkala.${reference.trim()?'':' Lengkapi daftar/referensi titik sampel.'}`};
}
export function lendutanPeriodStatus(scope:string,phase:string){
 const {values}=readLendutanPeriod(scope,phase),parameters=phase==='internal'?INTERNAL_PARAMETERS:JOINT_PARAMETERS;
 const required=[...parameters,'Kesimpulan','Rekomendasi',...(phase==='internal'?['Data valid','Data tidak valid','Tindakan perbaikan']:[])];
 if(phase==='internal'&&/^(0|tidak ada|nihil)$/i.test(values['Data tidak valid']?.trim()??''))required.splice(required.indexOf('Tindakan perbaikan'),1);
 const missing=required.filter(key=>!values[key]?.trim());
 const sample=phase==='periodic14'?lendutanSampling(values.total??'',values.sample??'',values.sampleReference??''):undefined;
 const concerns=sample&&!sample.valid?[sample.reason]:[];
 const complete=!missing.length&&(!sample||sample.complete);
 return {complete,concerns,reason:missing.length?'Lengkapi hasil pemeriksaan manual: '+missing.join(', '):sample&&!sample.complete?sample.reason:'',sourceHash:'DraftPP-C4-C5-p553-588'};
}
