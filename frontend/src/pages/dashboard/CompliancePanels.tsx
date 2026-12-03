import { WorkPanel } from "../../design/b/Patterns";
import { complianceText, type Compliance } from "../serverCompliance";

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const bulanLabel = (b: string) => { const [y, m] = b.split("-"); return `${BULAN[Number(m) - 1] ?? m} ${y?.slice(2) ?? ""}`; };

/** Dashboard Lapis 2 (per survey type) and Lapis 3 (Balai ranking) from GET /kepatuhan, KAK diagram 05 (M9a, M9c). */
export function CompliancePanels({ data }: { data: Compliance | null }) {
  if (!data) return <p className="panel-body subtle" role="status">Memuat kepatuhan…</p>;
  const s = data.ringkasan;
  const tiles = [
    { label: "Lulus validasi produksi", value: complianceText(s.lulus_validasi_persen), note: "uji coba disetujui / diajukan" },
    { label: "Uji konsisten", value: s.uji ? `${s.konsisten}/${s.uji}` : "–", note: "uji konsistensi verval" },
    { label: "Tindak lanjut selesai", value: complianceText(s.tindak_lanjut_persen), note: `${s.kasus_ditutup}/${s.kasus_total} kasus ditutup` },
    { label: "Temuan terbuka", value: String(s.kasus_terbuka), note: "kasus belum ditutup" },
  ];
  return (
    <div className="jm-compliance" data-testid="compliance-panels">
      <div className="jm-compliance-tiles" data-testid="compliance-summary">
        {tiles.map(t => (
          <div className="jm-compliance-tile" key={t.label}><span>{t.label}</span><strong>{t.value}</strong><small>{t.note}</small></div>
        ))}
      </div>
      <WorkPanel title="Kepatuhan per jenis survei">
        {data.perJenis.length ? (
          <table className="jm-compliance-table">
            <thead><tr><th>Jenis</th><th>Paket</th><th>Sesi</th><th>Km</th><th>Lulus validasi</th><th>Uji konsisten</th><th>Kasus terbuka</th><th>Kepatuhan</th></tr></thead>
            <tbody>{data.perJenis.map(r => (
              <tr key={r.kode}><td>{r.nama}</td><td>{r.paket}</td><td>{r.sesi}</td><td>{r.km.toLocaleString("id-ID")}</td>
                <td>{r.uji_coba_disetujui}/{r.uji_coba_diajukan} ({complianceText(r.lulus_validasi_persen)})</td>
                <td>{r.konsisten}/{r.uji}</td><td>{r.kasus_terbuka}</td><td><strong>{complianceText(r.kepatuhan_persen)}</strong></td></tr>
            ))}</tbody>
          </table>
        ) : <p className="panel-body subtle">Belum ada data survei dalam cakupan.</p>}
        <p className="ds-chart-note">Kepatuhan = uji konsistensi berstatus Konsisten dibagi semua uji (uji produksi vs uji konsistensi). Lulus validasi = uji coba disetujui PIC dibagi uji coba yang pernah diajukan.</p>
      </WorkPanel>
      <WorkPanel title="Tren kepatuhan bulanan">
        {data.trenBulanan.some(t => t.uji > 0) ? (
          <div className="jm-compliance-trend" data-testid="compliance-trend">
            {data.trenBulanan.map(t => (
              <div className="jm-trend-col" key={t.bulan} title={`${bulanLabel(t.bulan)}: ${t.konsisten}/${t.uji} konsisten`}>
                <span className="jm-trend-value">{complianceText(t.kepatuhan_persen)}</span>
                <span className="jm-trend-bar"><span style={{ height: `${t.kepatuhan_persen ?? 0}%` }} /></span>
                <span className="jm-trend-label">{bulanLabel(t.bulan)}</span>
              </div>
            ))}
          </div>
        ) : <p className="panel-body subtle">Belum ada uji konsistensi dalam 12 bulan terakhir.</p>}
        <p className="ds-chart-note">Persentase uji konsistensi berstatus Konsisten per bulan, 12 bulan terakhir. “–” berarti tidak ada uji di bulan itu.</p>
      </WorkPanel>
      <WorkPanel title="Peringkat kepatuhan Balai">
        {data.perBalai.length ? (
          <table className="jm-compliance-table">
            <thead><tr><th>#</th><th>Balai</th><th>Paket</th><th>Verval tepat waktu</th><th>Uji konsisten</th><th>Tindak lanjut</th><th>Kasus terbuka</th><th>Audit 3 lulus</th><th>Skor</th></tr></thead>
            <tbody>{data.perBalai.map(r => (
              <tr key={r.nama}><td>{r.peringkat}</td><td>{r.nama}</td><td>{r.paket}</td>
                <td>{r.siklus_tepat_waktu}/{r.siklus_jatuh_tempo} ({complianceText(r.kepatuhan_persen)})</td>
                <td>{complianceText(r.konsisten_persen)}</td>
                <td>{r.kasus_ditutup}/{r.kasus_total} ({complianceText(r.tindak_lanjut_persen)})</td>
                <td>{r.kasus_terbuka}</td><td>{r.audit3_lulus}</td><td><strong>{complianceText(r.skor_persen)}</strong></td></tr>
            ))}</tbody>
          </table>
        ) : <p className="panel-body subtle">Belum ada Balai dalam cakupan.</p>}
        <p className="ds-chart-note">Skor = rata-rata (bobot sama) dari verval tepat waktu, uji konsisten, dan tindak lanjut selesai; komponen tanpa data tidak dihitung. “–” berarti belum ada data.</p>
      </WorkPanel>
    </div>
  );
}
