import { validDate } from '../operationalCalendar';
import type { DailySurveyRecord, OperationalWorkflowState, SurveyType } from '../model';

export function acceptanceRecordCandidates(state: OperationalWorkflowState, survey: SurveyType) {
  const counts = new Map<string, number>();
  for (const record of state.dailyRecords) counts.set(record.id, (counts.get(record.id) ?? 0) + 1);
  if (!state.project.surveyTypes.includes(survey)) return [];
  return state.dailyRecords.filter(record => counts.get(record.id) === 1 && record.surveyType === survey
    && validDate(record.date) && record.state === 'Tercatat' && state.project.routes.includes(record.road));
}

export function filterAcceptanceRecords(records: DailySurveyRecord[], filter: {
  road: string; object: string; from: string; to: string;
}) {
  return records.filter(record => (!filter.road || record.road === filter.road)
    && (!filter.object || String(record.objectId) === filter.object)
    && (!filter.from || record.date >= filter.from)
    && (!filter.to || record.date <= filter.to));
}

export function describeAcceptanceRecord(record: DailySurveyRecord) {
  return [
    record.road, record.date,
    record.locationId !== undefined ? `Lokasi #${record.locationId}` : '',
    record.objectId !== undefined ? `Objek #${record.objectId}` : 'ID objek belum tercatat',
    record.lane, record.direction, record.id,
  ].filter(Boolean).join(' · ');
}
