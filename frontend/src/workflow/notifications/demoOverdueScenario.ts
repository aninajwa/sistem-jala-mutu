import {jakartaDay} from '../operationalCalendar';
import {createDemoOverdueRepository} from './demoOverdueRepository';
import type {Obligation} from './notificationEvents';
export const DEMO_PACKAGE='PAKET-DEMO-001';
export const DEMO_OBLIGATION='demo-termin-1';
/** Explicit synthetic scenario; never consumes actual package or user data. */
export function demoOverdueScenario(storage:Pick<Storage,'getItem'|'setItem'>, now:Date, state:'none'|'started'|'unknown') {
 const dueDate=jakartaDay(now);
 const obligation:Obligation={id:DEMO_OBLIGATION,packageId:DEMO_PACKAGE,title:'Keterlambatan termin',kind:'long-term',dueDate,completed:false,cancelled:false,role:'Penyedia Jasa / Ketua Tim',duty:'lead',target:{module:'workflow',packageId:DEMO_PACKAGE,selection:'acceptance'},subject:{kind:'submission',id:'1'},reference:'Referensi jadwal termin — data uji'};
 return createDemoOverdueRepository(storage,(packageId,id)=>packageId===DEMO_PACKAGE&&id===DEMO_OBLIGATION?{obligation,evidence:{packageId,obligationId:id,dueDate,observedAt:now.toISOString(),state,reference:'Referensi tindak lanjut — data uji'},existingOpenCaseIds:new Set<string>()}:undefined);
}
