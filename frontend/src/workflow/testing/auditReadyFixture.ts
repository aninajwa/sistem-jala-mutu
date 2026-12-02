import {createDemoWorkflow} from '../demoScenario';
import {CALIBRATION_REVIEW_SUBJECTS,calibrationSourceSignature} from '../calibrationReview';
import {withProductionReferences} from './productionFixture';
import {auditPackagePrepared} from '../auditReviewEligibility';
/** Isolated positive audit fixture, never an operational seed. */
export function auditReadyFixture(_checkpoint: 'audit1-provider' = 'audit1-provider') {
 const s=withProductionReferences(createDemoWorkflow('audit1-provider'));
 s.project.surveyTypes=['IRI'];
 const entry={result:'Sesuai' as const,note:'Bukti uji terisolasi',evidenceReference:'TEST-CAL',reviewedAt:s.simulationDate,reviewer:'PIC Balai / Pengguna Jasa' as const,sourceSignature:calibrationSourceSignature(s,'IRI')};
 s.calibrationReviews={IRI:{...entry,subject:'Hasil kalibrasi',sections:Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject=>[subject,entry]))}};
 if(!auditPackagePrepared(s))throw Error('Audit fixture does not satisfy readiness');
 return s;
}
