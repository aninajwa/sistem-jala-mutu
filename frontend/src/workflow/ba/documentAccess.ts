import type {Principal} from '../repository/contracts';
import type {OperationalWorkflowState} from '../model';
import type {BaIdentity} from './documentIdentity';
const roles = ['Penyedia Jasa / Ketua Tim','PIC Balai / Pengguna Jasa','Direktorat / Pusat','Admin'];
/** Local UI policy only; server must independently authorize every operation. */
export function canReadDocument(principal:Principal|undefined,state:OperationalWorkflowState,identity:BaIdentity):boolean {
 return !!principal && !!principal.id.trim() && roles.includes(principal.role) && principal.role===state.role && identity.packageId===state.project.id && principal.packageIds.includes(identity.packageId);
}
export function requireDocumentAccess(principal:Principal|undefined,state:OperationalWorkflowState,identity:BaIdentity,write=false){
 if(!canReadDocument(principal,state,identity))throw new Error('Dokumen berada di luar kewenangan atau penugasan Anda.');
 if(write&&principal?.role==='Admin')throw new Error('kewenangan Admin hanya membaca dokumen dalam penugasan Anda.');
}
