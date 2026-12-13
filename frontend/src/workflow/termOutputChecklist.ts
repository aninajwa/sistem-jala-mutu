import type { AcceptanceTerm, OperationalWorkflowState } from './model';
import { semesterTwoApplies } from './flowRules';
import { effectiveProductionApproval, surveyCalibrationDone } from './productionReadiness';
import { evaluateProductionTest } from './model';
import { auditLevelPassed, uniqueAuditLevel } from './auditCompletion';

export type TermOutput = { id: string; label: string; status: 'Tercatat' | 'Belum tercatat' | 'Perlu konfirmasi' | 'Tidak berlaku'; reference?: string };
/** KAK 2026, tabel Tahapan/Persentase/Output Pekerjaan. Read model only:
 * no new acceptance decisions, payment status, contract dates or fabricated document IDs. */
export function termOutputChecklist(state: OperationalWorkflowState, id: AcceptanceTerm['id']): TermOutput[] {
  const row = (key: string, label: string, ready?: boolean, reference?: string): TermOutput => ({id: key, label, status: ready === undefined ? 'Perlu konfirmasi' : ready ? 'Tercatat' : 'Belum tercatat', ...(reference?.trim() ? {reference} : {})});
  const na = (key: string, label: string): TermOutput => ({id:key,label,status:'Tidak berlaku'});
  const e = state.acceptance.semesterTwoEvidence;
  const scope = state.project.surveyTypes;
  const smkk = () => row('smkk','Laporan SMKK');
  // A recorded BA must belong to the current, unambiguous passing audit.
  // Do not reuse historical or duplicate references as current evidence.
  const verval = (level:2|3,key:string,label:string) => {
    const audit=uniqueAuditLevel(state.audits,level);
    const reference=auditLevelPassed(state.audits,level)?audit?.baNumber?.trim():undefined;
    return row(key,label,!!reference,reference);
  };
  // Daily records indicate availability, not completed contract quantities or processing.
  const collectionReference = (survey: typeof scope[number]) => {
    const records=state.dailyRecords.filter(r=>r.surveyType===survey&&r.state==='Tercatat'&&state.project.routes.includes(r.road)&&(survey!=='IRI'||r.date.slice(5,10)<='06-30'));
    const count=new Set(records.map(r=>r.id)).size;
    return count?`${count} rekaman tercatat; periode kontrak dan cakupan perlu diperiksa`:undefined;
  };
  switch(id) {
    case 'T1': return [
      row('mobilisasi','Mobilisasi'),
      row('kalibrasi','Kalibrasi dan validasi alat',scope.length > 0 && scope.every(type => surveyCalibrationDone(state,type)) && effectiveProductionApproval(state),state.productionApprovalBa),
      row('survei-pendahuluan','Survei pendahuluan'),
      row('laporan-pendahuluan','Laporan pendahuluan',state.project.preparation.reportApproval==='Disetujui'), smkk()];
    case 'T2': return [
      ...scope.flatMap(survey => [row(`kumpul-${survey}`,`Pengumpulan data ${survey}${survey==='IRI'?' Semester I':''}`,undefined,collectionReference(survey)),row(`olah-${survey}`,`Pengolahan data ${survey}${survey==='IRI'?' Semester I':''}`)]),
      row('ba-validasi','BA hasil validasi data Semester I'),
      verval(2,'ba-balai','BA verifikasi dan validasi Pengguna Jasa'),
      scope.includes('Jembatan') ? row('jembatan-khusus','Laporan geometrik dan pengujian dinamik Jembatan Khusus (bila ada)') : na('jembatan-khusus','Laporan Jembatan Khusus'), smkk()];
    case 'T3': return [
      row('upload','Unggah ke sistem masukan data DJBM hingga VALID',state.submission.validationStatus==='VALID' && state.submission.validationMessage.trim().length>=5,state.submission.validationStatus==='VALID'?state.submission.validationMessage:undefined),
      row('laporan-survei','Laporan hasil survei Semester I'),
      verval(3,'ba-direktorat','BA verifikasi dan validasi Direktorat')];
    case 'T4': {
      const iri = semesterTwoApplies(state);
      // Each output has its own evidence; a later upload or objection cannot erase
      // evidence of earlier calibration. These are indications, not acceptance decisions.
      const inPeriod = (date?: string) => !!date && date >= `${state.simulationDate.slice(0,4)}-07-01` && date <= state.simulationDate;
      const calibrated = !!e && inPeriod(e.calibrationDate) && !!e.calibrationReference.trim() && state.calibrations.some(c => c.surveyType==='IRI' && inPeriod(c.lastCalibrated) && c.lastCalibrated>=e.calibrationDate && c.dueDate>=state.simulationDate && c.condition==='Baik');
      const validated = calibrated && !!e && inPeriod(e.validationDate) && e.validationDate>=e.calibrationDate && !!e.validationReference.trim() && inPeriod(state.productionTestDates?.IRI) && (state.productionTestDates?.IRI||'')>=e.calibrationDate && evaluateProductionTest('IRI',state.productionTests.IRI).passed && effectiveProductionApproval(state);
      const collected = validated && !!e ? state.dailyRecords.filter(r=>r.surveyType==='IRI' && r.state==='Tercatat' && inPeriod(r.date) && r.date>=e.validationDate && state.project.routes.includes(r.road)) : [];
      const uploaded = validated && !!e && inPeriod(e.uploadDate) && e.uploadDate>=e.validationDate && e.uploadValid;
      const iriRow = (key:string,label:string,ok?:boolean,ref?:string) => iri ? row(key,label,ok,ref) : na(key,label);
      return [iriRow('kalibrasi-ii','Kalibrasi dan validasi alat IRI Semester II',validated,e?.calibrationReference),iriRow('kumpul-ii','Pengumpulan data IRI Semester II',undefined,collected.length ? `${collected.length} rekaman tercatat; cakupan perlu diperiksa` : undefined),iriRow('olah-ii','Pengolahan data IRI Semester II'),iriRow('ba-ii','BA hasil validasi IRI Semester II',validated,e?.validationReference),iriRow('upload-ii','Unggah IRI Semester II hingga VALID',uploaded),smkk(),row('laporan-akhir','Laporan akhir',state.acceptance.finalReport && !!e?.finalReportReference?.trim(),e?.finalReportReference)];
    }
  }
}
