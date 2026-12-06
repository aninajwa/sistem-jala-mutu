import type {OperationalWorkflowState} from '../model';
import {termReadiness} from '../flowRules';
import {finalAcceptanceBlockers} from '../acceptanceReadiness';
import type {AcceptanceScope} from './documentIdentity';
/** Existing Stage 6 record is evidence, not an automatic approval or payment. */
export function acceptanceScopeErrors(state:OperationalWorkflowState,scope:AcceptanceScope):string[]{
 if(scope==='final')return finalAcceptanceBlockers(state);
 if(!state.acceptance.terms.some(term=>term.id===scope))return ['Termin penerimaan tidak tersedia.'];
 const errors=termReadiness(state,scope);
 if(!state.acceptance.partialReceipts.includes(`BA penerimaan ${scope}`))errors.push('Referensi penerimaan parsial belum tercatat pada Tahap 6.');
 return errors;
}
