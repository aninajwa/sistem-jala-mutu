import { useEffect, useState } from 'react';
import { apiRequest } from '../auth/client';
import type { VolumeRow } from './volumeProgress';

type ServerVolumeTarget = { lokasi_id: number; jenis_kode: string; semester: number | null; satuan: string | null; target_volume: number | string; lampiran: string | null };

/** GET /paket/:id/volume rows as Dirah volume rows. The server has targets only, so realization stays null (unverified). */
export function toVolumeRows(packageId: string, rows: readonly ServerVolumeTarget[] | null | undefined): VolumeRow[] {
  return (rows ?? []).flatMap(r => {
    const target = Number(r.target_volume);
    if (!r.satuan || !Number.isFinite(target) || target <= 0) return [];
    return [{ packageId, locationId: String(r.lokasi_id), surveyType: r.jenis_kode, semester: r.semester ? `Semester ${r.semester}` : 'Tanpa semester',
      unit: r.satuan, target, realized: null, sourceId: `lokasi_pekerjaan:${r.lokasi_id}`, verified: false }];
  });
}

/** Logged-in dashboard: volume targets for the given packages. Failures leave the panel empty. */
export function useServerVolumes(packageIds: string): VolumeRow[] {
  const [rows, setRows] = useState<VolumeRow[]>([]);
  useEffect(() => {
    if (!packageIds) { setRows([]); return; }
    const controller = new AbortController();
    Promise.allSettled(packageIds.split(',').map(id =>
      apiRequest<{ data: ServerVolumeTarget[] }>(`/paket/${id}/volume`, { signal: controller.signal }).then(result => toVolumeRows(id, result?.data))))
      .then(results => { if (!controller.signal.aborted) setRows(results.flatMap(r => r.status === 'fulfilled' ? r.value : [])); });
    return () => controller.abort();
  }, [packageIds]);
  return rows;
}
