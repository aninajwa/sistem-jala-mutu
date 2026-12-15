import { useEffect, useRef, useState, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import baseMap from './indonesia-natural-earth.json';
import type { PackageSurveyPoint } from './packageSurveyPoints';

export function PackageSurveyMap({ points, selectLocation, describePoint, renderDetail }: {
  points: readonly PackageSurveyPoint[];
  selectLocation?: (id: number) => void;
  describePoint?: (point: PackageSurveyPoint) => string;
  renderDetail?: (point: PackageSurveyPoint) => ReactNode;
}) {
  const target = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [selected, setSelected] = useState('');
  const callback = useRef(selectLocation);
  callback.current = selectLocation;
  const labelFor = (point: PackageSurveyPoint) => describePoint?.(point) || `${point.label} · ${point.survey} · Sesi ${point.sourceId}`;
  const description = useRef(labelFor);
  description.current = labelFor;

  function fit() {
    const coordinates = points.map(item => L.latLng(item.latitude, item.longitude));
    if (coordinates.length) map.current?.fitBounds(L.latLngBounds(coordinates), {padding: [24, 24], maxZoom: 13});
  }

  useEffect(() => {
    if (!target.current) return;
    const instance = L.map(target.current, {scrollWheelZoom: false});
    map.current = instance;
    const attribution = '<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a>';
    L.geoJSON(baseMap as never, {attribution, interactive: false}).addTo(instance);
    layer.current = L.layerGroup().addTo(instance);
    instance.fitBounds([[-11.5, 94], [6, 141]]);
    const observer = new ResizeObserver(() => instance.invalidateSize({pan:false}));
    observer.observe(target.current);
    return () => {observer.disconnect(); instance.remove();};
  }, []);

  useEffect(() => {
    layer.current?.clearLayers();
    for (const point of points) {
      const label = document.createElement('span');
      label.textContent = description.current(point);
      const marker = L.marker([point.latitude, point.longitude], {
        icon: L.divIcon({className:'jala-survey-point', html:'<span aria-hidden="true">●</span>'}),
        alt: label.textContent, title: label.textContent, keyboard: true,
      });
      marker.bindTooltip(label);
      marker.on('click', () => {setSelected(point.id); callback.current?.(point.locationId);});
      if (layer.current) marker.addTo(layer.current);
    }
    if (points.length) map.current?.fitBounds(L.latLngBounds(points.map(item => L.latLng(item.latitude,item.longitude))), {padding:[24,24],maxZoom:13});
  }, [points]);

  const detail = points.find(point => point.id === selected);
  return <section aria-label="Peta titik survei">
    <p className="wf-note">Koordinat dari rekaman survei harian yang terhubung ke penugasan. Titik ini menunjukkan lokasi pengukuran.</p>
    <div ref={target} style={{height:320,position:'relative',zIndex:0}} aria-label="Peta interaktif titik pengukuran" />
    <div className="wf-toolbar">
      <button type="button" className="wf-button" disabled={!points.length} onClick={fit}>Tampilkan semua titik</button>
      <label>Titik pengukuran <select aria-label="Pilih titik pengukuran" value={detail?.id ?? ''} onChange={event => {
        const point = points.find(item => item.id === event.target.value);
        setSelected(event.target.value);
        if (!point) return;
        map.current?.setView([point.latitude, point.longitude], 13);
        callback.current?.(point.locationId);
      }}>
        <option value="">Pilih titik</option>{points.map(point => <option key={point.id} value={point.id}>{labelFor(point)}</option>)}
      </select></label>
    </div>
    {detail && (renderDetail?.(detail) ?? <p role="status">Sesi {detail.sourceId} · {detail.latitude}, {detail.longitude}</p>)}
  </section>;
}
