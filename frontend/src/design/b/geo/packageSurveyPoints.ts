import { validateMapPoint, type VerifiedMapPoint } from '../../../mapGeometryValidation';
import { workId, type WorkObjectsSnapshot } from '../../../pages/serverWorkObjects';
import type { LocationRow } from '../../../pages/serverPackageLocations';
import type { ServerDailyRow } from '../../../pages/serverStage3Daily';

export type PackageSurveyPoint = VerifiedMapPoint & { locationId: number; survey: string; road: string; objectId: number; objectSource: string; date: string };

export function packageSurveyPoints(packageId: number, values: unknown, locations: readonly LocationRow[], snapshot?: WorkObjectsSnapshot): PackageSurveyPoint[] {
  if (!Array.isArray(values)) throw new Error('Rekaman survei harian tidak dapat dibaca.');
  if (!snapshot?.enabled || snapshot.data.paket_id !== packageId) return [];
  const registered = new Map(snapshot.data.locations.map(row => [row.lokasi_id, row]));
  const matched = new Map(locations.filter(row => row.paket_id === packageId).map(row => [row.lokasi_id, row]));
  const objects = new Map(snapshot.data.objects.map(row => [row.objek_id, row]));
  const ids = new Set<number>();
  const coord = (value: unknown) => typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()) ? Number(value) : NaN;

  return values.flatMap((row: Partial<ServerDailyRow> | null) => {
    if (!row || !workId(row.sesi_id) || ids.has(row.sesi_id) || !row.data) return [];
    const { locationId, objectId, technicalData } = row.data;
    if (!workId(locationId) || !workId(objectId)) return [];
    const location = matched.get(locationId);
    const declared = registered.get(locationId);
    const object = objects.get(objectId);
    if (!location || !declared || !object || object.lokasi_id !== locationId ||
        location.ruas_id === null || location.ruas_id !== row.ruas_id || declared.ruas_id !== row.ruas_id ||
        !location.kode_survei || location.kode_survei !== row.jenis_kode || declared.kode_survei !== row.jenis_kode || declared.jenis_survei_id !== location.jenis_survei_id ||
        declared.semester !== location.semester) return [];
    const point = validateMapPoint({
      id: String(row.sesi_id), label: object.referensi_objek, latitude: coord(technicalData?.latitude), longitude: coord(technicalData?.longitude),
      sourceId: String(row.sesi_id), sourceSystem: 'Survei harian paket',
    });
    if (!point) return [];
    ids.add(row.sesi_id);
    return [{ ...point, locationId, survey: location.nama_survei || location.kode_survei,
      road: [location.nomor_ruas, location.nama_ruas].filter(Boolean).join(' ') || `ID ruas ${location.ruas_id}`,
      objectId, objectSource: object.referensi_sumber, date: typeof row.tanggal === 'string' ? row.tanggal : '',
    }];
  });
}
