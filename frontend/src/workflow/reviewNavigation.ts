/** One-shot navigation context; not an operational record or a decision. */
type NavigationStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const prefixes = ['jala-notification-period', 'jala-notification-audit', 'jala-stage4-review-survey', 'jala-notification-calibration'] as const;
export function clearReviewNavigation(storage: NavigationStorage, packageId: string) {
  for (const prefix of prefixes) storage.removeItem(`${prefix}:${packageId}`);
}
export function prepareReviewNavigation(storage: NavigationStorage, packageId: string, selection: string, context: {period?:number; auditLevel?:number; survey?:string; calibrationSubject?:string} = {}, surveyTypes: readonly string[] = []) {
  clearReviewNavigation(storage, packageId);
  if (selection === '/verification:Verval 14 hari' && Number.isSafeInteger(context.period) && Number(context.period)>0) storage.setItem(`jala-notification-period:${packageId}`,String(context.period));
  if (selection === '/verification:Audit tingkat 1–3' && [1,2,3].includes(Number(context.auditLevel))) storage.setItem(`jala-notification-audit:${packageId}`,String(context.auditLevel));
  if (context.survey && surveyTypes.includes(context.survey)) {
    if (selection === '/entry:Gerbang RNI/LRS') storage.setItem(`jala-stage4-review-survey:${packageId}`,context.survey);
    if (selection === '/documents:Kalibrasi & personel') storage.setItem(`jala-notification-calibration:${packageId}`,JSON.stringify({survey:context.survey,subject:context.calibrationSubject}));
  }
}
export function consumeReviewPeriod(storage: NavigationStorage, packageId:string): number | undefined {
  const key=`jala-notification-period:${packageId}`;
  const value=Number(storage.getItem(key));
  storage.removeItem(key);
  return Number.isSafeInteger(value)&&value>0 ? value : undefined;
}
