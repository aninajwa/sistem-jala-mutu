import {useEffect,useState} from 'react';
import {calibrationEvidenceTargets} from './calibrationItemEvidence';
import type {SourceDocument} from './sourceDocumentModel';
import {itemEvidenceFiles} from './repository/itemEvidence';
import {ATTACHMENT_CHANGED} from './repository/attachmentRepository';
import {EVIDENCE_LINK_CHANGED} from './repository/evidenceLinks';
import {InlineItemEvidence} from './InlineItemEvidence';
export function CalibrationEvidenceReview({packageId,document}:{packageId:string;document:SourceDocument}){
 const scope=`${packageId}:form-${document.id}`, [,refresh]=useState(0);
 useEffect(()=>{const update=()=>refresh(v=>v+1);window.addEventListener(ATTACHMENT_CHANGED,update);window.addEventListener(EVIDENCE_LINK_CHANGED,update);return()=>{window.removeEventListener(ATTACHMENT_CHANGED,update);window.removeEventListener(EVIDENCE_LINK_CHANGED,update);};},[]);
 const targets=calibrationEvidenceTargets(document).filter(target=>itemEvidenceFiles(scope,target.id).length>0);
 return <div className="calibration-evidence-review"><h4>Lampiran per butir</h4>{targets.length?targets.map(target=><div className="calibration-evidence-review-row" key={target.id}><strong>{target.label}</strong><InlineItemEvidence scope={scope} target={target} editable={false}/></div>):<p className="wf-note">Belum ada lampiran per butir.</p>}</div>;
}
