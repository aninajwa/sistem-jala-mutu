import { useEffect, useState, type FormEvent } from 'react';
import { Save, Wrench } from 'lucide-react';
import { apiRequest } from '../auth/client';
import { getSurveyToolAssignments, type SurveyTeam } from './serverStage3Data';
import {
  CHECK_ITEMS, CHECK_RESULTS, assignedTools, getDailyEquipmentChecks, recordDailyEquipmentCheck,
  type CheckItem, type CheckResult, type DailyEquipmentCheck,
} from './serverDailyEquipmentCheck';

// Local calendar date (YYYY-MM-DD); toISOString() is UTC and gives yesterday before 07:00 WIB.
const today = () => new Date().toLocaleDateString('sv-SE');
const message = (error: unknown) => error instanceof Error ? error.message : 'Permintaan ke server gagal.';

/** Tahap 3A: daily tool check before surveying. Provider records; other roles read. */
export function ServerDailyEquipmentCheckPanel({ packageId, provider, teams }: { packageId: string; provider: boolean; teams: SurveyTeam[] }) {
  const [checks, setChecks] = useState<DailyEquipmentCheck[]>([]);
  const [tools, setTools] = useState<Array<{ alat_id: number; label: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState({ alat_id: '', tanggal: today(), item: 'GPS' as CheckItem, hasil: 'OK' as CheckResult, catatan: '' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    Promise.all([
      getDailyEquipmentChecks(packageId, apiRequest, controller.signal),
      provider ? Promise.all(teams.map(team => getSurveyToolAssignments(packageId, team.tim_id, apiRequest, controller.signal))) : Promise.resolve([]),
    ]).then(([rows, assignments]) => {
      if (controller.signal.aborted) return;
      setChecks(rows);
      const options = assignedTools(assignments);
      setTools(options);
      setForm(current => current.alat_id || !options[0] ? current : { ...current, alat_id: String(options[0].alat_id) });
    }).catch(cause => { if (!controller.signal.aborted) setError(message(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [packageId, provider, teams, revision]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.alat_id) { setError('Pilih alat yang ditugaskan ke tim paket ini.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await recordDailyEquipmentCheck(packageId, { alat_id: Number(form.alat_id), tanggal: form.tanggal, item_pemeriksaan: form.item, hasil_pemeriksaan: form.hasil, catatan: form.catatan }, apiRequest);
      setNotice(`${CHECK_ITEMS[form.item]} tersimpan di server.`);
      setForm(current => ({ ...current, catatan: '' }));
      setRevision(value => value + 1);
    } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }

  const toolLabel = (id: number) => tools.find(tool => tool.alat_id === id)?.label ?? `Alat #${id}`;

  return (
    <section className="wf-panel" aria-labelledby="daily-equipment-check-title" data-testid="server-daily-equipment-check">
      <div className="wf-panel-head"><h3 id="daily-equipment-check-title"><Wrench size={14} /> Pemeriksaan harian alat</h3><span>{checks.length} catatan</span></div>
      <div className="wf-body">
        <p className="wf-note">Sebelum survei setiap hari: GPS, baterai, penyimpanan data dan bounce test kelas I.</p>
        {loading && <p role="status">Memuat pemeriksaan dari server…</p>}
        {error && <p role="alert" className="wf-callout danger">{error}</p>}
        {notice && <p role="status" className="wf-callout">{notice}</p>}
        {provider && (
          <form className="wf-fields" onSubmit={event => void submit(event)}>
            <label className="wf-field">Alat
              <select value={form.alat_id} disabled={busy || !tools.length} onChange={event => setForm({ ...form, alat_id: event.target.value })}>
                {!tools.length && <option value="">Belum ada alat ditugaskan</option>}
                {tools.map(tool => <option key={tool.alat_id} value={tool.alat_id}>{tool.label}</option>)}
              </select>
            </label>
            <label className="wf-field">Tanggal<input type="date" value={form.tanggal} disabled={busy} onChange={event => setForm({ ...form, tanggal: event.target.value })} required /></label>
            <label className="wf-field">Item
              <select value={form.item} disabled={busy} onChange={event => setForm({ ...form, item: event.target.value as CheckItem })}>
                {Object.entries(CHECK_ITEMS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>
            <label className="wf-field">Hasil
              <select value={form.hasil} disabled={busy} onChange={event => setForm({ ...form, hasil: event.target.value as CheckResult })}>
                {Object.entries(CHECK_RESULTS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>
            <label className="wf-field">Catatan<input value={form.catatan} maxLength={2000} disabled={busy} onChange={event => setForm({ ...form, catatan: event.target.value })} /></label>
            <button type="submit" className="wf-button primary" disabled={busy || !tools.length}><Save size={13} /> {busy ? 'Menyimpan…' : 'Simpan pemeriksaan'}</button>
          </form>
        )}
        {!loading && !error && checks.length === 0 && <p role="status">Belum ada pemeriksaan harian alat untuk paket ini.</p>}
        {checks.length > 0 && (
          <div className="wf-table"><table>
            <thead><tr><th>Tanggal</th><th>Alat</th><th>Item</th><th>Hasil</th><th>Catatan</th></tr></thead>
            <tbody>{checks.map(check => (
              <tr key={check.pemeriksaan_id}>
                <td>{check.tanggal}</td><td>{toolLabel(check.alat_id)}</td>
                <td>{CHECK_ITEMS[check.item_pemeriksaan] ?? check.item_pemeriksaan}</td>
                <td>{CHECK_RESULTS[check.hasil_pemeriksaan] ?? check.hasil_pemeriksaan}</td>
                <td>{check.catatan ?? '—'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </section>
  );
}
