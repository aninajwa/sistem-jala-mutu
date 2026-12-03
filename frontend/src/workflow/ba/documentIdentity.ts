import type {BaKind} from './baTemplateModel';
export type AcceptanceScope='T1'|'T2'|'T3'|'T4'|'final';
export type BaIdentity={packageId:string;kind:BaKind;period:number;survey:string;auditLevel:number;acceptanceScope?:AcceptanceScope;activityRef?:string};
export const acceptanceScopes=['T1','T2','T3','T4','final'] as const;
export const validActivityRef=(ref:string)=>/^[A-Za-z0-9_]{1,64}$/.test(ref);
export const baKey=(id:BaIdentity)=>`jala-ba-source-v1:${id.packageId}:${id.kind}:${id.period}:${id.survey}:${id.auditLevel}${id.acceptanceScope?`:receipt-${id.acceptanceScope}`:id.activityRef!==undefined?`:activity-${id.activityRef}`:''}`;
export const baAttachmentScope=(id:BaIdentity)=>`${id.packageId}:ba-${id.kind}-p${id.period}-${id.survey}-audit${id.auditLevel}${id.acceptanceScope?`-receipt-${id.acceptanceScope}`:id.activityRef!==undefined?`-activity-${id.activityRef}`:''}`;
export function parseBaKey(key:string):BaIdentity|undefined{
 const match=/^jala-ba-source-v1:(.+):([^:]+):(\d+):([^:]+):([123])(?::(?:receipt-(T[1-4]|final)|activity-([A-Za-z0-9_]{1,64})))?$/.exec(key);
 if(!match||!['kalibrasi','konsistensi','internal','duaMingguan','bertahap','audit','penerimaan'].includes(match[2]))return;
 const [,packageId,kind,period,survey,level,scope,activityRef]=match;
 if(activityRef&&(kind!=='bertahap'||Number(period)!==0))return;
 if(!Number.isSafeInteger(Number(period))||(kind!=='audit'&&level!=='1')||(scope&&(kind!=='penerimaan'||Number(period)!==0)))return;
 return {packageId,kind:kind as BaKind,period:Number(period),survey,auditLevel:Number(level),...(scope?{acceptanceScope:scope as AcceptanceScope}:{}),...(activityRef?{activityRef}:{})};
}
export function documentIdentityKey(id:BaIdentity){return JSON.stringify({packageId:id.packageId,kind:id.kind,period:id.period,survey:id.survey,auditLevel:id.auditLevel,...(id.acceptanceScope?{acceptanceScope:id.acceptanceScope}:{}),...(id.activityRef!==undefined?{activityRef:id.activityRef}:{})});}

/** Archive links must preserve the exact document scope, including older keys. */
export function parseBaAttachmentScope(packageId:string,key:string):BaIdentity|undefined{
 if(!key.startsWith(`${packageId}:ba-`))return;
 const match=/^:ba-([^-:]+)-p(\d+)-(.+?)-audit([123])(?:-(receipt-(?:T[1-4]|final)|activity-[A-Za-z0-9_]{1,64}))?:documents:/.exec(key.slice(packageId.length));
 if(!match)return;
 return parseBaKey(`jala-ba-source-v1:${packageId}:${match[1]}:${match[2]}:${match[3]}:${match[4]}${match[5]?`:${match[5]}`:''}`);
}

/** Downloads are distinguishable across audit levels, acceptance scopes and activities. */
export function baDownloadFilename(identity:BaIdentity,version:number){
 const parts=[identity.kind,identity.packageId,`p${identity.period}`,identity.survey,`audit${identity.auditLevel}`,identity.acceptanceScope?`receipt-${identity.acceptanceScope}`:identity.activityRef?`activity-${identity.activityRef}`:'',`r${version}`,'DRAFT'];
 return parts.filter(Boolean).map(part=>part.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')).join('-')+'.docx';
}
