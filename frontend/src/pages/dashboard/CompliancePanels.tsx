import { WorkPanel } from "../../design/b/Patterns";
import { complianceText, type Compliance } from "../serverCompliance";

/** Dashboard Lapis 2 (per survey type) and Lapis 3 (Balai ranking) from GET /kepatuhan. */
export function CompliancePanels({ data }: { data: Compliance | null }) {
  if (!data) return <p className="panel-body subtle" role="status">Memuat kepatuhan…</p>;
  return (
    <div className="jm-compliance" data-testid="compliance-panels">
      <WorkPanel title="Kepatuhan per jenis survei">
        {data.perJenis.length ? (
          <table className="jm-compliance-table">
            <thead><tr><th>Jenis</th><th>Paket</th><th>Sesi</th><th>Km</th><th>Uji konsisten</th><th>Kasus terbuka</th><th>Kepatuhan</th></tr></thead>
            <tbody>{data.perJenis.map(r => (
              <tr key={r.kode}><td>{r.nama}</td><td>{r.paket}</td><td>{r.sesi}</td><td>{r.km.toLocaleString("id-ID")}</td>
                <td>{r.konsisten}/{r.uji}</td><td>{r.kasus_terbuka}</td><td><strong>{complianceText(r.kepatuhan_persen)}</strong></td></tr>
            ))}</tbody>
          </table>
        ) : <p className="panel-body subtle">Belum ada data survei dalam cakupan.</p>}
        <p className="ds-chart-note">Kepatuhan = uji konsistensi berstatus Konsisten dibagi semua uji.</p>
      </WorkPanel>
      <WorkPanel title="Peringkat kepatuhan Balai">
        {data.perBalai.length ? (
          <table className="jm-compliance-table">
            <thead><tr><th>#</th><th>Balai</th><th>Paket</th><th>Verval tepat waktu</th><th>Diterima</th><th>Kasus terbuka</th><th>Audit 3 lulus</th><th>Kepatuhan</th></tr></thead>
            <tbody>{data.perBalai.map(r => (
              <tr key={r.nama}><td>{r.peringkat}</td><td>{r.nama}</td><td>{r.paket}</td><td>{r.siklus_tepat_waktu}/{r.siklus_jatuh_tempo}</td>
                <td>{r.siklus_diterima}</td><td>{r.kasus_terbuka}</td><td>{r.audit3_lulus}</td><td><strong>{complianceText(r.kepatuhan_persen)}</strong></td></tr>
            ))}</tbody>
          </table>
        ) : <p className="panel-body subtle">Belum ada Balai dalam cakupan.</p>}
        <p className="ds-chart-note">Kepatuhan = siklus verval yang diajukan tepat waktu dibagi siklus yang sudah jatuh tempo. “–” berarti belum ada siklus jatuh tempo.</p>
      </WorkPanel>
    </div>
  );
}
