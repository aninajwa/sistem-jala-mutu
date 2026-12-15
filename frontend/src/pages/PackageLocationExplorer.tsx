import { useEffect, useMemo, useState, type ReactNode } from "react";
import { PackageSurveyMap } from "../design/b/geo/PackageSurveyMap";
import { packageSurveyPoints } from "../design/b/geo/packageSurveyPoints";
import { apiRequest } from "../auth/client";
import { WorkLink } from "../design/b/Patterns";
import { type LocationRow, type RoadChoice } from "./serverPackageLocations";
import { parseWorkObjects, type WorkObjectsSnapshot } from "./serverWorkObjects";
import { readPackageGeography } from "./packageGeographyRead";
import { mapLocationRows } from "./monitoringP6aModel";

function Table({ headers, children }: { headers: readonly string[]; children: ReactNode }) {
  return <div className="bi-table-scroll"><table className="ds-inspection-table">
    <thead><tr>{headers.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

export function PackageLocationExplorer({ packageId, stage, openPackage }: { packageId: string; stage: string; openPackage: () => void }) {
  const [locations, setLocations] = useState<LocationRow[]>();
  const [roadOnly, setRoadOnly] = useState<RoadChoice[]>();
  const [objects, setObjects] = useState<WorkObjectsSnapshot>();
  const [locationError, setLocationError] = useState(false);
  const [objectError, setObjectError] = useState(false);
  const [road, setRoad] = useState("");
  const [survey, setSurvey] = useState("");
  const [selectedLocation, setSelectedLocation] = useState<number>();
  const [mapOpen, setMapOpen] = useState(false);
  const [records, setRecords] = useState<unknown[]>();
  const [mapError, setMapError] = useState(false);
  useEffect(() => {
    if (!mapOpen) return;
    const controller = new AbortController();
    const { signal } = controller;
    setMapError(false);
    setRecords(undefined);
    void apiRequest<{data: unknown}>(`/paket/${encodeURIComponent(packageId)}/tahap3a-r28`, {signal})
      .then(response => {
        if (!Array.isArray(response.data)) throw new Error("Rekaman survei harian tidak dapat dibaca.");
        if (!signal.aborted) setRecords(response.data);
      }).catch(() => { if (!signal.aborted) setMapError(true); });
    return () => controller.abort();
  }, [mapOpen, packageId]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const base = `/paket/${encodeURIComponent(packageId)}`;
    void readPackageGeography(packageId, signal)
      .then(result => { if (!signal.aborted) { setLocations(result.locations); setRoadOnly(result.roadOnly); } })
      .catch(() => { if (!signal.aborted) setLocationError(true); });
    void apiRequest<unknown>(`${base}/objek-pekerjaan`, {signal})
      .then(result => { if (!signal.aborted) setObjects(parseWorkObjects(result, Number(packageId))); })
      .catch(() => { if (!signal.aborted) setObjectError(true); });
    return () => controller.abort();
  }, [packageId]);
  const rows = mapLocationRows(locations ?? [], objects);
  const label = (row: LocationRow) => [row.nomor_ruas, row.nama_ruas].filter(Boolean).join(" ") || "Ruas belum bernama";
  const surveyLabel = (row: LocationRow) => row.nama_survei || row.kode_survei || "Survei belum tercatat";
  const roads = new Map(rows.filter(row => row.ruas_id !== null).map(row => [String(row.ruas_id), label(row)]));
  const surveys = new Map(rows.filter(row => row.jenis_survei_id !== null).map(row => [String(row.jenis_survei_id), surveyLabel(row)]));
  const visible = rows.filter(row => (!road || String(row.ruas_id) === road) && (!survey || String(row.jenis_survei_id) === survey));
  const allPoints = useMemo(() => packageSurveyPoints(Number(packageId), records ?? [], locations ?? [], objects), [packageId, records, locations, objects]);
  const points = useMemo(() => allPoints.filter(point => locations?.some(row => row.lokasi_id === point.locationId &&
    (!road || String(row.ruas_id) === road) && (!survey || String(row.jenis_survei_id) === survey))),
    [allPoints, locations, road, survey]);
  const detail = visible.find(row => row.lokasi_id === selectedLocation);
  return <>
    <p className="wf-note">Sumber: penugasan lokasi paket. Referensi provinsi dan geometri resmi belum tersedia dari layanan lokasi paket.</p>
    {locationError && <p role="status" className="wf-note">Daftar lokasi paket tidak tersedia.</p>}
    {!locations && !roadOnly && !locationError && <p role="status">Memuat lokasi…</p>}
    {(objects?.enabled === false || objectError) && <p role="status" className="wf-note">Daftar objek pekerjaan belum dapat dibaca.</p>}
    {roadOnly && <><p className="wf-note">Daftar berikut mencakup ruas paket. Hubungan ke survei dan objek belum dapat dipastikan.</p>
      {roadOnly.length ? <Table headers={["Nomor ruas", "Nama ruas"]}>{roadOnly.map(item =>
        <tr key={item.ruas_id}><td>{item.nomor_ruas || "—"}</td><td>{item.nama_ruas || "—"}</td></tr>
      )}</Table> : <p className="wf-note">Belum ada ruas tercatat.</p>}</>}
    {!!rows.length && <>
      <div className="b-filter-strip">
        <label>Ruas lokasi<select aria-label="Ruas lokasi" value={road} onChange={event => { setRoad(event.target.value); setSelectedLocation(undefined); }}>
          <option value="">Semua ruas</option>{[...roads].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Jenis survei lokasi<select aria-label="Jenis survei lokasi" value={survey} onChange={event => { setSurvey(event.target.value); setSelectedLocation(undefined); }}>
          <option value="">Semua jenis survei</option>{[...surveys].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
      </div>
      <button type="button" className="wf-button" aria-expanded={mapOpen} onClick={() => setMapOpen(value => !value)}>
        {mapOpen ? "Tutup peta titik survei" : "Buka peta titik survei"}
      </button>
      {mapOpen && (mapError ? <p role="status">Titik belum dapat dimuat dari rekaman survei harian.</p> : !records
        ? <p role="status">Memuat titik survei…</p> : points.length
          ? <PackageSurveyMap key={packageId} points={points} selectLocation={setSelectedLocation} />
          : <p role="status">Belum ada titik dengan koordinat dan penugasan yang sesuai filter.</p>)}
      {visible.length ? <Table headers={["Ruas", "Survei", "Semester", "Aksi"]}>{visible.map(row => <tr key={row.lokasi_id}>
        <td>{label(row)}</td><td>{surveyLabel(row)}</td><td>{row.semester ?? "—"}</td>
        <td><button type="button" className="btn sm" aria-pressed={selectedLocation === row.lokasi_id} onClick={() => setSelectedLocation(row.lokasi_id)}>Lihat rincian lokasi {row.lokasi_id}</button></td>
      </tr>)}</Table> : <p role="status">Tidak ada lokasi yang cocok dengan filter.</p>}
    </>}
    {locations && !rows.length && <p className="wf-note">Belum ada lokasi tercatat untuk paket ini.</p>}
    {detail && <section aria-label="Rincian lokasi pekerjaan">
      <h4>{label(detail)} · {surveyLabel(detail)}</h4>
      <p>Tahap paket: {stage}</p>
      {(detail.jembatan_id !== null || detail.lereng_id !== null) && <p>{detail.jembatan_id !== null ? `Referensi jembatan ${detail.jembatan_id}` : `Referensi lereng ${detail.lereng_id}`}</p>}
      {detail.objects.length > 0 && <Table headers={["Objek", "Varian", "Referensi sumber", "Status"]}>{detail.objects.map(object =>
        <tr key={object.objek_id}><td>{object.referensi_objek}</td><td>{object.varian || "—"}</td><td>{object.referensi_sumber}</td><td>{object.aktif ? "Aktif" : "Nonaktif"}</td></tr>
      )}</Table>}
      {objects?.enabled && !detail.objects.length && <p>Belum ada objek tercatat untuk lokasi ini.</p>}
      <WorkLink onClick={openPackage}>Buka paket sumber</WorkLink>
    </section>}
  </>;
}
