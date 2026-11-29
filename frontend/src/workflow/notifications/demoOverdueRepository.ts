import {advanceDemoCase,type DemoCase,type DemoActor,type DemoAction} from './demoOverdueWorkflow';
import {reconcileOverdueCase,type OverdueReceipt,type OverdueTransactionRepository,type OverdueTransactionState} from './overdueCaseTransaction';
export const DEMO_OVERDUE_KEY='jala-mutu:demo:overdue:v1';
type StoragePort=Pick<Storage,'getItem'|'setItem'>;
type Ledger={version:1;cases:DemoCase[];receipts:OverdueReceipt[]};
const isDemo=(id:string)=>/^PAKET-DEMO-/.test(id);
/** Explicit simulation only. Never reads or writes operational storage. Single-tab synchronous commit. */
export function createDemoOverdueRepository(storage:StoragePort, load:(packageId:string,obligationId:string)=>Omit<OverdueTransactionState,'receipts'>|undefined){
 function read():Ledger {
  const raw=storage.getItem(DEMO_OVERDUE_KEY);
  if(raw===null)return {version:1,cases:[],receipts:[]};
  const data=JSON.parse(raw) as Ledger;
  if(data.version!==1||!Array.isArray(data.cases)||!Array.isArray(data.receipts)||data.cases.some(c=>!isDemo(c.packageId)||!c.id||!['Terbuka','Menunggu Persetujuan','Disetujui','Dilaksanakan','Verifikasi Ulang','Ditutup'].includes(c.status))||data.receipts.some(r=>!r.key||!r.caseId||!['opened','linked'].includes(r.disposition)))throw new Error('Data simulasi kasus tidak valid');
  return data;
 }
 const repo:OverdueTransactionRepository={async transact(packageId,obligationId,decide){
  if(!isDemo(packageId))return;
  const state=load(packageId,obligationId);
  if(!state||state.obligation.packageId!==packageId||state.obligation.id!==obligationId)return;
  const ledger=read();
  const mutation=decide({...state,receipts:new Map(ledger.receipts.map(r=>[r.key,r]))});
  if(!mutation||ledger.receipts.some(r=>r.key===mutation.receipt.key))return;
  if(mutation.newCase){if(mutation.newCase.packageId!==packageId||ledger.cases.some(c=>c.id===mutation.newCase!.id))return;ledger.cases.push(mutation.newCase);}
  ledger.receipts.push(mutation.receipt);
  storage.setItem(DEMO_OVERDUE_KEY,JSON.stringify(ledger));
  return mutation.receipt;
 }};
 return {reconcile:(packageId:string,obligationId:string,now:Date)=>reconcileOverdueCase(repo,packageId,obligationId,now,'demo'),advance:(id:string,actor:DemoActor,action:DemoAction,note:string,now:Date,reference?:string)=>{const ledger=read();const index=ledger.cases.findIndex(c=>c.id===id);if(index<0)throw new Error('Kasus simulasi tidak ditemukan');const next=advanceDemoCase(ledger.cases[index],actor,action,note,now,reference);ledger.cases[index]=next;storage.setItem(DEMO_OVERDUE_KEY,JSON.stringify(ledger));return next;},listCases:()=>read().cases,listReceipts:()=>read().receipts};
}
