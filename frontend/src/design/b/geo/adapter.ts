import {
  validateMapPoint,
  type VerifiedMapPoint,
} from "../../../mapGeometryValidation";
export type BalaiLocation = VerifiedMapPoint & { balai: string };
export interface BalaiGeographyAdapter {
  readonly available: boolean;
  load(signal: AbortSignal): Promise<readonly unknown[]>;
}
/** No endpoint is invented. A backend integration must supply scoped, sourced geography. */
export const unavailableGeography: BalaiGeographyAdapter = {
  available: false,
  async load() {
    return [];
  },
};
/**
 * GET /balai rows (balai_id, kode, nama, lat, lon) as map points. The point is the
 * city of the Balai office (approximate); rows without lat/lon are not drawn.
 */
export function balaiRowsToLocations(rows: unknown): unknown[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const r = row as { balai_id?: unknown; kode?: unknown; nama?: unknown; lat?: unknown; lon?: unknown } | null;
    const name = typeof r?.nama === "string" ? r.nama.trim() : "";
    if (!r || !name || r.lat == null || r.lon == null) return [];
    const latitude = Number(r.lat), longitude = Number(r.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    return [{
      id: `balai-${String(r.balai_id)}`,
      label: name,
      latitude,
      longitude,
      sourceId: typeof r.kode === "string" && r.kode ? r.kode : `balai-${String(r.balai_id)}`,
      sourceSystem: "jala-mutu.balai",
      balai: name,
    }];
  });
}
/** `allowed = null` keeps every balai (national view). */
export function scopedBalaiLocations(
  values: readonly unknown[],
  allowed: ReadonlySet<string> | null,
): BalaiLocation[] {
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const point = validateMapPoint(value),
      balai = (value as { balai?: unknown })?.balai;
    if (
      !point ||
      typeof balai !== "string" ||
      (allowed !== null && !allowed.has(balai)) ||
      seen.has(point.id)
    )
      return [];
    seen.add(point.id);
    return [{ ...point, balai }];
  });
}
