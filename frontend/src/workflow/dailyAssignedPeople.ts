import type { CalibrationRecord, SurveyType } from './model';

/** Suggestions from package assignment snapshots, not live master rows.
 * A suggestion does not certify the person's qualification or attendance. */
export function dailyAssignedPeople(rows: readonly CalibrationRecord[], survey: SurveyType): string[] {
  return [...new Set(rows.filter(row => row.surveyType === survey)
    .map(row => row.personInCharge.trim()).filter(Boolean))];
}
