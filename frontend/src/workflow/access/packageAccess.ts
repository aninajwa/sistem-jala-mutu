import type {OperationalWorkflowState,WorkflowRole} from '../model';
import type {Principal} from '../repository/contracts';
import {readLocal} from '../repository/localPersistence';
const ROLE_TEST_KEY='jala-role-test-mode';
/** Demo mode (dev only). `?testRoles=1` turns it on for this tab and `?testRoles=0` turns it off;
 * the choice is kept in sessionStorage because in-app navigation drops the query string. */
export function isRoleTestMode():boolean{
 if(!import.meta.env?.DEV)return false;
 if(import.meta.env?.VITE_ENABLE_ROLE_TESTING==='true')return true;
 if(typeof window==='undefined')return false;
 const flag=new URLSearchParams(window.location.search).get('testRoles');
 try{
  if(flag==='1')window.sessionStorage.setItem(ROLE_TEST_KEY,'1');
  if(flag==='0')window.sessionStorage.removeItem(ROLE_TEST_KEY);
  return window.sessionStorage.getItem(ROLE_TEST_KEY)==='1';
 }catch{return flag==='1';}
}
export function localPrincipal(role:WorkflowRole,packages:Record<string,OperationalWorkflowState>):Principal{
 const ids=Object.keys(packages);const primary=ids.includes('PAKET-DEMO-001')?'PAKET-DEMO-001':ids.find(id=>!id.includes('DEMO-002'))??ids[0];
 const assignments=readLocal<Record<string,string[]>>('jala-local-assignments-v1',{});
 const id=`local:${role}`;
 const assignedIds =
  assignments[id] ??
  (role === "Admin" || role === "Direktorat / Pusat"
    ? ids
    : primary
      ? [primary]
      : []);

const testDemoIds = isRoleTestMode()
  ? ids.filter((packageId) =>
      /^PAKET-DEMO-00[1-4]$/.test(packageId)
    )
  : [];

const packageIds = [
  ...new Set([...assignedIds, ...testDemoIds]),
];
 return {id,role,packageIds,balaiIds:[],source:'local-test'};
}
export function canViewPackage(principal:Principal,state:OperationalWorkflowState){return principal.packageIds.includes(state.project.id);}
export function visiblePackages(packages:Record<string,OperationalWorkflowState>,principal:Principal){return Object.fromEntries(Object.entries(packages).filter(([,state])=>canViewPackage(principal,state)));}
export function isLegacyExample(state:OperationalWorkflowState){return /^PAKET-(DEMO-|QA-)/.test(state.project.id)&&state.project.id!=='PAKET-DEMO-001';}
