import type { OperationalWorkflowState, SurveyType } from './model';
/** A package-level LRS failure is not evidence that the first road or RNI survey failed. */
export function lrsFindingScope(state: OperationalWorkflowState, selectedSurvey: string, selectedRoad: string) {
  const surveys = [...new Set(state.project.surveyTypes)];
  const roads = [...new Set(state.project.routes.filter(r => r.trim()))];
  const surveyType = surveys.length === 1 ? surveys[0] : surveys.find(t => t === selectedSurvey);
  const road = roads.length === 1 ? roads[0] : roads.find(r => r === selectedRoad);
  if (!surveyType || !road) return undefined;
  const existing = state.corrections.find(c => c.source === 'Validasi sistem LRS' && c.status !== 'Ditutup' && c.surveyType === surveyType && c.road === road);
  return { surveyType: surveyType as SurveyType, road, existing };
}
