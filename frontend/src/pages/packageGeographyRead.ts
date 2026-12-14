import { ApiError, apiRequest } from "../auth/client";
import { parseLocationRows, type LocationRow, type RoadChoice } from "./serverPackageLocations";

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

export async function readPackageGeography(packageId: string, signal: AbortSignal, request: Request = apiRequest) {
  if (!/^[1-9]\d*$/.test(packageId)) throw new Error("Paket lokasi tidak sah.");
  const base = `/paket/${packageId}`;
  try {
    const result = await request<{data: unknown}>(`${base}/lokasi-pekerjaan`, {signal});
    return {locations: parseLocationRows(result.data, Number(packageId)), roadOnly: undefined};
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiError) || error.status !== 503) throw error;
    // The deployed road reader is independently package-scoped. It cannot stand in for survey/asset assignments.
    const {data} = await request<{data: RoadChoice[]}>(`${base}/ruas-jalan`, {signal});
    if (!Array.isArray(data) || data.some(row => !row || !Number.isSafeInteger(row.ruas_id) || row.ruas_id < 1 ||
      ![row.nomor_ruas, row.nama_ruas].every(value => value === null || typeof value === "string")) ||
      new Set(data.map(row => row.ruas_id)).size !== data.length) throw new Error("Daftar ruas paket tidak dapat dibaca.");
    return {locations: undefined as LocationRow[] | undefined, roadOnly: data};
  }
}
