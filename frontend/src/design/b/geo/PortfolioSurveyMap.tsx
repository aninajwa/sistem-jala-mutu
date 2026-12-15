import { useEffect, useMemo, useState } from 'react';
import type { Principal } from '../../../workflow/repository/contracts';
import type { OperationalWorkflowState } from '../../../workflow/model';
import { PackageSurveyMap } from './PackageSurveyMap';
import { assignedMapPackages, readPortfolioSurveyPoints, type PortfolioReply, type PortfolioSurveyPoint } from './portfolioSurveyPoints';

type Props = {
  principal: Principal;
  packages: Record<string, OperationalWorkflowState>;
  selected: string;
  onSelect: (area: string) => void;
  openPackage: (id: string) => void;
};

export function PortfolioSurveyMap({ principal, packages, selected, onSelect, openPackage }: Props) {
  const packageKey = assignedMapPackages(principal, packages).join(',');
  const scopeKey = JSON.stringify([principal.id, principal.role, packageKey]);
  const [reload, setReload] = useState(0);
  const [snapshot, setSnapshot] = useState<{key: string; result: PortfolioReply}>();
  useEffect(() => {
    if (!packageKey) return;
    const controller = new AbortController();
    const {signal} = controller;
    setSnapshot(undefined);
    void readPortfolioSurveyPoints(packageKey.split(','), signal).then(result => {
      if (!signal.aborted) setSnapshot({key:scopeKey, result});
    });
    return () => controller.abort();
  }, [packageKey, scopeKey, reload]);

  const allowed = packageKey ? packageKey.split(',') : [];
  const areas = [...new Set(allowed.map(id => packages[id].project.balai).filter(Boolean))].sort();
  const region = areas.includes(selected) ? selected : 'Semua Balai';
  const result = snapshot?.key === scopeKey ? snapshot.result : undefined;
  const visiblePoints = useMemo(() => (result?.points ?? []).filter(point =>
    region === 'Semua Balai' || packages[point.packageId]?.project.balai === region), [result, packages, region]);
  const pointById = new Map(visiblePoints.map(point => [point.id, point]));
  const unavailable = result?.unavailable.filter(id => region === 'Semua Balai' || packages[id].project.balai === region) ?? [];
  const isNational = principal.role === 'Direktorat / Pusat';
  return <div className="panel-body">
    {isNational ? <label>Cakupan peta
      <select aria-label="Cakupan titik survei" value={region} onChange={event => onSelect(event.target.value)}>
        <option>Semua Balai</option>{areas.map(area => <option key={area}>{area}</option>)}
      </select>
    </label> : <p>Cakupan penugasan Balai: {areas.join(', ') || 'belum tersedia'}</p>}
    {allowed.length > 0 && !result && <p role="status">Memuat rekaman survei paket dalam cakupan…</p>}
    {result && <p role="status">{visiblePoints.length} titik survei terhubung dalam cakupan pilihan.</p>}
    {unavailable.length > 0 && <details>
      <summary>{unavailable.length} paket belum dapat dipetakan</summary>
      <ul>{unavailable.map(id => <li key={id}>{packages[id].project.packageName || `Paket ${id}`}</li>)}</ul>
      <button type="button" className="wf-button" onClick={() => setReload(count => count + 1)}>Muat ulang titik</button>
    </details>}
    {!allowed.length && <p>Belum ada paket dalam penugasan.</p>}
    <PackageSurveyMap key={scopeKey} points={visiblePoints} describePoint={point => {
      const item = pointById.get(point.id);
      return item ? `${point.label} · ${packages[item.packageId].project.packageName} · ${point.survey} · Sesi ${point.sourceId}` : point.label;
    }} renderDetail={point => {
      const item: PortfolioSurveyPoint | undefined = pointById.get(point.id);
      if (!item) return null;
      const project = packages[item.packageId].project;
      return <section aria-label="Detail titik survei">
        <p><strong>{point.label}</strong> · {point.survey} · Sesi {point.sourceId}{point.date ? ` · ${point.date}` : ''}</p>
        <p>{project.packageName} · {project.balai || 'Balai belum tercatat'}</p>
        <p>Ruas: {point.road} · Objek #{point.objectId} · Sumber objek: {point.objectSource}</p>
        <p>Koordinat: {point.latitude}, {point.longitude}</p>
        <button type="button" className="wf-button" onClick={() => openPackage(item.packageId)}>Buka paket sumber</button>
      </section>;
    }} />
  </div>;
}
