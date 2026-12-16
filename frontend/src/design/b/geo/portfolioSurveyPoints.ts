import { apiRequest } from '../../../auth/client';
import type { Principal } from '../../../workflow/repository/contracts';
import type { OperationalWorkflowState } from '../../../workflow/model';
import { parseLocationRows } from '../../../pages/serverPackageLocations';
import { parseWorkObjects } from '../../../pages/serverWorkObjects';
import { packageSurveyPoints, type PackageSurveyPoint } from './packageSurveyPoints';

export function assignedMapPackages(principal: Principal, packages: Record<string, OperationalWorkflowState>) {
  if (principal.source !== 'server' || !['Direktorat / Pusat', 'PIC Balai / Pengguna Jasa'].includes(principal.role)) return [];
  return [...new Set(principal.packageIds)].filter(id =>
    /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2147483647 && packages[id]?.project.id === id).sort();
}

export type PortfolioSurveyPoint = PackageSurveyPoint & { packageId: string };
export type PortfolioReply = { points: PortfolioSurveyPoint[]; unavailable: string[] };

export async function readPortfolioSurveyPoints(
  packageIds: readonly string[],
  signal: AbortSignal,
  request = apiRequest,
): Promise<PortfolioReply> {
  const points: PortfolioSurveyPoint[] = [];
  const unavailable: string[] = [];
  for (let index = 0; index < packageIds.length; index += 2) {
    if (signal.aborted) break;
    const results = await Promise.all(packageIds.slice(index, index + 2).map(async packageId => {
      const base = `/paket/${encodeURIComponent(packageId)}`;
      try {
        const [daily, locations, objects] = await Promise.allSettled([
          request<{ data: unknown }>(`${base}/tahap3a-r28`, {signal}),
          request<{ data: unknown }>(`${base}/lokasi-pekerjaan`, {signal}),
          request<unknown>(`${base}/objek-pekerjaan`, {signal}),
        ]);
        if (daily.status !== 'fulfilled' || locations.status !== 'fulfilled' || objects.status !== 'fulfilled') return {packageId};
        const scope = parseWorkObjects(objects.value, Number(packageId));
        if (!scope.enabled) return {packageId};
        const verified = packageSurveyPoints(Number(packageId), daily.value.data, parseLocationRows(locations.value.data, Number(packageId)), scope);
        return {packageId, points: verified.map(point => ({...point, id:`${packageId}:${point.id}`, packageId}))};
      } catch {
        return {packageId};
      }
    }));
    for (const result of results) {
      if (result.points) points.push(...result.points);
      else unavailable.push(result.packageId);
    }
  }
  return {points, unavailable};
}
