import * as service from '../ba/documentService';
import type {OperationalWorkflowState} from '../model';
import type {Principal} from '../repository/contracts';
function fixturePrincipal(state:OperationalWorkflowState):Principal{return {id:'test-fixture',role:state.role,packageIds:[state.project.id],balaiIds:[],source:'local-test'};}
type WithoutLast<T extends unknown[]> = T extends [...infer R,unknown] ? R : never;
export function transitionDocument(...args:WithoutLast<Parameters<typeof service.transitionDocument>>){return service.transitionDocument(...args,fixturePrincipal(args[0]));}
export function saveDocumentDraft(...args:WithoutLast<Parameters<typeof service.saveDocumentDraft>>){return service.saveDocumentDraft(...args,fixturePrincipal(args[0]));}
export function saveDraftVersion(...args:WithoutLast<Parameters<typeof service.saveDraftVersion>>){return service.saveDraftVersion(...args,fixturePrincipal(args[0]));}
