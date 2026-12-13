import { useState } from 'react';
import type { DailySurveyRecord } from '../model';
import { describeAcceptanceRecord, filterAcceptanceRecords } from './acceptanceRecordSelection';

export function AcceptanceRecordPicker({ records, selected, onSelect }: {
  records: DailySurveyRecord[];
  selected: string[];
  onSelect: (id: string, checked: boolean) => void;
}) {
  const [filter, setFilter] = useState({ road: '', object: '', from: '', to: '' });
  const roads = [...new Set(records.map(record => record.road))].sort();
  const objects = [...new Set(records.filter(record => !filter.road || record.road === filter.road)
    .flatMap(record => record.objectId === undefined ? [] : [record.objectId]))].sort((a, b) => a - b);
  const invalidPeriod = !!filter.from && !!filter.to && filter.to < filter.from;
  const matches = invalidPeriod ? [] : filterAcceptanceRecords(records, filter);
  const selectedRecords = records.filter(record => selected.includes(record.id));
  const hidden = selectedRecords.filter(record => !matches.includes(record));
  return <>
    <div className="wf-fields">
      <label className="wf-field">Filter ruas
        <select value={filter.road} onChange={event => setFilter({ ...filter, road: event.target.value, object: '' })}>
          <option value="">Semua ruas</option>{roads.map(road => <option key={road}>{road}</option>)}
        </select>
      </label>
      <label className="wf-field">Filter ID objek
        <select value={filter.object} onChange={event => setFilter({ ...filter, object: event.target.value })}>
          <option value="">Semua rekaman</option>{objects.map(id => <option key={id} value={id}>Objek #{id}</option>)}
        </select>
      </label>
      <label className="wf-field">Tanggal survei mulai<input type="date" value={filter.from} onChange={event => setFilter({ ...filter, from: event.target.value })}/></label>
      <label className="wf-field">Tanggal survei akhir<input type="date" value={filter.to} onChange={event => setFilter({ ...filter, to: event.target.value })}/></label>
    </div>
    {invalidPeriod && <p role="alert">Tanggal akhir mendahului tanggal mulai.</p>}
    <p>{selectedRecords.length} rekaman dipilih. Masukkan volume dari rincian hasil survei.</p>
    {selectedRecords.length !== selected.length && <p role="alert">Sebagian pilihan sudah tidak tersedia. Pilih kembali rekaman.</p>}
    {selected.filter(id => !records.some(record => record.id === id)).map(id =>
      <button className="wf-button" type="button" key={id} onClick={() => onSelect(id, false)}>Lepas {id}</button>)}
    {!matches.length && !invalidPeriod && <p>Tidak ada rekaman sesuai filter.</p>}
    {matches.map(record => <label key={record.id} className="wf-row">
      <input type="checkbox" checked={selected.includes(record.id)} onChange={event => onSelect(record.id, event.target.checked)}/>
      {describeAcceptanceRecord(record)}
    </label>)}
    {!!hidden.length && <details><summary>{hidden.length} pilihan di luar filter</summary>{hidden.map(record => <label key={record.id} className="wf-row">
      <input type="checkbox" checked onChange={() => onSelect(record.id, false)}/>{describeAcceptanceRecord(record)}
    </label>)}</details>}
  </>;
}
