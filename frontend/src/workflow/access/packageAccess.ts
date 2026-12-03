import type {OperationalWorkflowState,WorkflowRole} from '../model';
import type {Principal} from '../repository/contracts';
import {readLocal} from '../repository/localPersistence';
const ROLE_TEST_KEY='jala-role-test-mode';
/** Demo mode is off: everyone logs in and sees server data only. The `?testRoles=1` URL toggle was
 * removed (2026-12-03); local demo screens open only in dev with VITE_ENABLE_ROLE_TESTING=true
 * (fail-closed), e.g. for Dira's old browser scripts. */
export function isRoleTestMode():boolean{
 if(typeof window!=='undefined')try{window.sessionStorage.removeItem(ROLE_TEST_KEY);}catch{/* storage blocked */}
 return Boolean(import.meta.env?.DEV)&&import.meta.env?.VITE_ENABLE_ROLE_TESTING==='true';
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
