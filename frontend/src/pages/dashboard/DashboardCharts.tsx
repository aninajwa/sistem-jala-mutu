import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ShieldCheck } from "lucide-react";
import type { PageProps } from "../../types";
import { aggregateDashboard } from "../dashboardMetrics";
import { ReviewEvidenceLocalStatus } from "../ReviewEvidenceLocalStatus";
import { isReviewPackageInScope } from "../reviewEvidenceAccess";

export const empty = (
  <div className="panel-body subtle">
    Belum ada data tercatat pada cakupan dan filter ini.
  </div>
);
export type ChartRow = { name: string; value: number };
export function ChartDetail({
  name,
  value,
  unit,
  onClose,
}: {
  name: string;
  value: number;
  unit: string;
  onClose: () => void;
}) {
  return (
    <div className="ds-chart-detail" role="status">
      <div>
        <strong>{name}</strong>
        <span>
          {value.toLocaleString("id-ID")} {unit} dalam cakupan pilihan.
        </span>
      </div>
      <button type="button" onClick={onClose} aria-label="Tutup rincian grafik">
        Tutup
      </button>
    </div>
  );
}
export function Columns({
  rows,
  unit = "rekaman",
  detail,
}: {
  rows: ChartRow[];
  unit?: string;
  detail?: (name: string) => ReactNode;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  if (!rows.length) return empty;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const active = rows.find((r) => r.name === selected);
  return (
    <div className="panel-body ds-columns">
      <div className="ds-column-plot" aria-label={`Grafik kolom ${unit}`}>
        {rows.map((r) => (
          <button
            type="button"
            className={`ds-column-item ds-chart-control ${selected === r.name ? "is-selected" : ""}`}
            key={r.name}
            onClick={() => setSelected(selected === r.name ? null : r.name)}
            title={`${r.name}: ${r.value} ${unit}. Klik untuk rincian`}
            aria-pressed={selected === r.name}
            aria-label={`${r.name}, ${r.value} ${unit}; tampilkan rincian`}
          >
            <strong>{r.value.toLocaleString("id-ID")}</strong>
            <span className="ds-column-track">
              <span
                className="ds-column-fill"
                style={{ height: `${(r.value / max) * 100}%` }}
              />
            </span>
            <span className="ds-column-name">{r.name}</span>
          </button>
        ))}
      </div>
      {active && (
        <ChartDetail
          name={active.name}
          value={active.value}
          unit={unit}
          onClose={() => setSelected(null)}
        />
      )}
      {active && detail && <div className="bi-record-detail">{detail(active.name)}</div>}
      <p className="ds-chart-note">
        Pilih kolom untuk melihat rincian jumlah {unit}.
      </p>
    </div>
  );
}
export function Bars({ rows, unit = "rekaman", detail }: { rows: ChartRow[]; unit?: string; detail?: (name: string) => ReactNode }) {
  const [selected, setSelected] = useState<string | null>(null);
  if (!rows.length) return empty;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const active = rows.find((r) => r.name === selected);
  return (
    <div className="panel-body ds-bars">
      {rows.map((r) => (
        <button
          type="button"
          key={r.name}
          className={`ds-bar ds-chart-control ${selected === r.name ? "is-selected" : ""}`}
          onClick={() => setSelected(selected === r.name ? null : r.name)}
          title={`${r.name}: ${r.value} ${unit}`}
          aria-pressed={selected === r.name}
        >
          <span className="ds-bar-label">{r.name}</span>
          <span className="ds-bar-track">
            <span
              className="ds-bar-fill"
              style={{ width: `${(r.value / max) * 100}%` }}
            />
          </span>
          <strong className="ds-bar-value">
            {r.value.toLocaleString("id-ID")}
          </strong>
        </button>
      ))}
      {active && (
        <ChartDetail
          name={active.name}
          value={active.value}
          unit={unit}
          onClose={() => setSelected(null)}
        />
      )}
      {active && detail && <div className="bi-record-detail">{detail(active.name)}</div>}
      <p className="ds-chart-note">Pilih kategori untuk melihat rincian.</p>
    </div>
  );
}
export function Trend({ rows, detail, label = "Rekaman survei" }: { rows: { label: string; records: number }[]; detail?: (month: string) => ReactNode; label?: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  if (!rows.length) return empty;
  const max = Math.max(1, ...rows.map((r) => r.records));
  const width = 640,
    height = 180,
    left = 43,
    right = 22,
    top = 20,
    bottom = 39;
  const x = (i: number) =>
    left +
    (rows.length === 1
      ? (width - left - right) / 2
      : (i * (width - left - right)) / (rows.length - 1));
  const y = (v: number) =>
    height - bottom - (v / max) * (height - top - bottom);
  const points = rows.map((r, i) => `${x(i)},${y(r.records)}`).join(" ");
  const active = rows.find((r) => r.label === selected);
  return (
    <div className="panel-body ds-trend">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${label} per bulan`}
      >
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line
              x1={left}
              x2={width - right}
              y1={y(max * t)}
              y2={y(max * t)}
              stroke="#e1e9f0"
              strokeDasharray="4 5"
            />
            <text
              x={left - 9}
              y={y(max * t) + 4}
              textAnchor="end"
              fill="#60768a"
              fontSize="11"
            >
              {Math.round(max * t)}
            </text>
          </g>
        ))}
        {rows.length > 1 && (
          <polyline
            points={points}
            fill="none"
            stroke="#438B96"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {rows.map((r, i) => (
          <g key={r.label}>
            <circle
              cx={x(i)}
              cy={y(r.records)}
              r="5"
              fill={selected === r.label ? "#C49A59" : "#438B96"}
              stroke="white"
              strokeWidth="2"
            >
              <title>
                {r.label}: {r.records}
              </title>
            </circle>
            <text
              x={x(i)}
              y={Math.max(12, y(r.records) - 12)}
              textAnchor="middle"
              fontSize="11"
              fill="#164b70"
            >
              {r.records}
            </text>
            <text
              x={x(i)}
              y={height - 12}
              textAnchor="middle"
              fontSize="10"
              fill="#60768a"
            >
              {r.label}
            </text>
          </g>
        ))}
      </svg>
      <div className="ds-trend-points" aria-label="Pilih bulan untuk rincian">
        {rows.map((r) => (
          <button
            type="button"
            key={r.label}
            aria-pressed={selected === r.label}
            className={selected === r.label ? "is-selected" : ""}
            onClick={() => setSelected(selected === r.label ? null : r.label)}
          >
            {r.label}
          </button>
        ))}
      </div>
      {active && (
        <ChartDetail
          name={`Bulan ${active.label}`}
          value={active.records}
          unit="rekaman"
          onClose={() => setSelected(null)}
        />
      )}
      {active && detail && <div className="bi-record-detail">{detail(active.label)}</div>}
      <p className="ds-chart-note">
        Rekaman tercatat per bulan. Pilih bulan
        untuk rincian.
      </p>
    </div>
  );
}
export function Donut({ open, closed, detail }: { open: number; closed: number; detail?: (status: "Terbuka" | "Ditutup") => ReactNode }) {
  const [selected, setSelected] = useState<"Terbuka" | "Ditutup" | null>(null);
  const total = open + closed;
  if (!total) return empty;
  const pct = (closed / total) * 100;
  return (
    <div className="panel-body ds-donut-layout">
      <div
        className="ds-donut"
        role="img"
        aria-label={`${closed} ditutup dari ${total} kasus`}
        style={{
          background: `conic-gradient(#398D85 0 ${pct}%,#C49A59 ${pct}% 100%)`,
        }}
      >
        <div className="ds-donut-hole">
          <strong>{total}</strong>
          <span>Total kasus</span>
        </div>
      </div>
      <div className="ds-donut-legend">
        {(
          [
            { name: "Terbuka", value: open, color: "#C49A59" },
            { name: "Ditutup", value: closed, color: "#398D85" },
          ] as const
        ).map((r) => (
          <button
            key={r.name}
            type="button"
            className={`ds-legend-choice ds-chart-control ${selected === r.name ? "is-selected" : ""}`}
            onClick={() => setSelected(selected === r.name ? null : r.name)}
            aria-pressed={selected === r.name}
          >
            <i style={{ background: r.color }} />
            {r.name}
            <strong>{r.value}</strong>
          </button>
        ))}
        <p className="ds-chart-note">
          Pilih status untuk melihat jumlah dan proporsinya.
        </p>
      </div>
      {selected && (
        <div className="ds-donut-detail">
          <ChartDetail
            name={`${selected} (${Math.round(((selected === "Terbuka" ? open : closed) / total) * 100)}%)`}
            value={selected === "Terbuka" ? open : closed}
            unit="kasus"
            onClose={() => setSelected(null)}
          />
          {detail && <div className="bi-record-detail">{detail(selected)}</div>}
        </div>
      )}
    </div>
  );
}
export function StatusStack({
  rows,
  unit = "kasus",
}: {
  rows: ChartRow[];
  unit?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const total = rows.reduce((n, r) => n + r.value, 0);
  if (!total) return empty;
  const palette = ["#C49A59", "#398D85", "#438B96", "#708C9C"];
  const active = rows.find((r) => r.name === selected);
  return (
    <div className="panel-body ds-stack">
      <div
        className="ds-stack-track"
        role="group"
        aria-label={`Komposisi ${unit}`}
      >
        {rows
          .filter((r) => r.value > 0)
          .map((r, i) => (
            <button
              key={r.name}
              type="button"
              title={`${r.name}: ${r.value} ${unit}`}
              aria-pressed={selected === r.name}
              aria-label={`${r.name}: ${r.value} ${unit}, ${Math.round((r.value / total) * 100)} persen`}
              onClick={() => setSelected(selected === r.name ? null : r.name)}
              style={{
                width: `${(r.value / total) * 100}%`,
                background: palette[rows.indexOf(r) % palette.length],
              }}
              className="ds-stack-segment"
            />
          ))}
      </div>
      <div className="ds-stack-legend">
        {rows.map((r, i) => (
          <button
            key={r.name}
            type="button"
            aria-pressed={selected === r.name}
            onClick={() => setSelected(selected === r.name ? null : r.name)}
          >
            <i style={{ background: palette[i % palette.length] }} />
            <span>{r.name}</span>
            <strong>{r.value}</strong>
            <small>{total ? Math.round((r.value / total) * 100) : 0}%</small>
          </button>
        ))}
      </div>
      {active && (
        <ChartDetail
          name={`${active.name} · ${Math.round((active.value / total) * 100)}%`}
          value={active.value}
          unit={unit}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
export function BalaiRanking({
  rows,
  limit,
  onLimitChange,
}: {
  rows: { name: string; packages: number }[];
  limit: string;
  onLimitChange: (v: string) => void;
}) {
  const visible = limit === "Semua" ? rows : rows.slice(0, Number(limit));
  return (
    <div className="ds-ranking">
      <div className="ds-ranking-toolbar">
        <label>
          Jumlah Balai{" "}
          <select value={limit} onChange={(e) => onLimitChange(e.target.value)}>
            <option value="5">Top 5</option>
            <option value="10">Top 10</option>
            <option value="Semua">Semua</option>
          </select>
        </label>
        <small>
          Diurutkan berdasarkan jumlah paket · {visible.length} dari{" "}
          {rows.length} Balai
        </small>
      </div>
      <Bars
        rows={visible.map((x) => ({ name: x.name, value: x.packages }))}
        unit="paket"
      />
    </div>
  );
}
export function ProgressSummary({
  metrics,
  role,
}: {
  metrics: ReturnType<typeof aggregateDashboard>;
  role: string;
}) {
  const total = metrics.correctionsOpen + metrics.correctionsClosed;
  const closureRate = total
    ? Math.round((metrics.correctionsClosed / total) * 100)
    : null;
  const acceptanceRate = metrics.packages
    ? Math.round((metrics.accepted / metrics.packages) * 100)
    : null;
  return (
    <div className="panel-body ds-progress-summary">
      <div className="ds-progress-top">
        <div>
          <span>Paket dalam cakupan</span>
          <strong>{metrics.packages}</strong>
        </div>
        <div>
          <span>Audit perlu review</span>
          <strong>{metrics.auditPending}</strong>
        </div>
        <div>
          <span>Penerimaan akhir</span>
          <strong>{metrics.accepted}</strong>
        </div>
      </div>
      <div className="ds-progress-meter">
        <div>
          <span>Kasus koreksi ditutup</span>
          <strong>{closureRate === null ? "—" : `${closureRate}%`}</strong>
        </div>
        <div className="ds-progress-track">
          <span style={{ width: `${closureRate ?? 0}%` }} />
        </div>
        <small>
          {metrics.correctionsClosed} dari {total} kasus
        </small>
      </div>
      <div className="ds-progress-meter">
        <div>
          <span>Paket dengan penerimaan akhir</span>
          <strong>
            {acceptanceRate === null ? "—" : `${acceptanceRate}%`}
          </strong>
        </div>
        <div className="ds-progress-track is-green">
          <span style={{ width: `${acceptanceRate ?? 0}%` }} />
        </div>
        <small>
          {metrics.accepted} dari {metrics.packages} paket
        </small>
      </div>
      <Link
        href={role === "Penyedia Jasa / Ketua Tim" ? "/packages" : "/packages"}
        className="btn sm"
      >
        Lihat paket
      </Link>
    </div>
  );
}
export function SurveyInspectionPanel({
  surveyTypes,
  records,
  role,
  surveyFilter,
  reviews,
  onOpenReview,
  allowedPackageIds,
}: {
  surveyTypes: string[];
  records: { name: string; records: number }[];
  role: string;
  surveyFilter: string;
  reviews: ReturnType<typeof aggregateDashboard>["surveyReviews"];
  onOpenReview: PageProps["openPackageReview"];
  allowedPackageIds: ReadonlySet<string>;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const names = [
    ...new Set([
      ...surveyTypes,
      ...records.map((r) => r.name),
      ...reviews.map((r) => r.surveyType),
    ]),
  ].sort();
  const shown = names.filter(
    (n) =>
      (surveyFilter === "Semua" || n === surveyFilter),
  );
  return (
    <div className="panel-body ds-inspection">
      {shown.length === 0 ? (
        <div className="ds-inspection-empty">
          Belum ada jenis survei dalam cakupan akses.
        </div>
      ) : (
        <div className="ds-inspection-table-wrap">
          <table className="ds-inspection-table">
            <thead>
              <tr>
                <th>Jenis survei</th>
                <th>Rekaman</th>
                <th>Keputusan review</th>
                <th>Rincian pemeriksaan</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((n) => {
                const items = reviews.filter(
                  (r) =>
                    r.surveyType === n &&
                    isReviewPackageInScope(r.packageId, allowedPackageIds),
                );
                const sesuai = items.filter(
                  (r) => r.decision === "Sesuai",
                ).length;
                const temuan = items.filter(
                  (r) => r.decision === "Temuan",
                ).length;
                return (
                  <tr key={n}>
                    <th scope="row">{n}</th>
                    <td>
                      {records.find((r) => r.name === n)?.records ?? 0}
                      <small>aktivitas tercatat</small>
                    </td>
                    <td>
                      {items.length ? (
                        <>
                          <strong>
                            {sesuai} sesuai · {temuan} temuan
                          </strong>
                          <small>
                            {items.length} keputusan, bukan paket lulus
                          </small>
                        </>
                      ) : (
                        <span className="ds-pending">Belum ada keputusan</span>
                      )}
                    </td>
                    <td>
                      {items.length ? (
                        <>
                          <button
                            type="button"
                            className="btn sm"
                            aria-expanded={expanded === n}
                            onClick={() =>
                              setExpanded(expanded === n ? null : n)
                            }
                          >
                            {expanded === n
                              ? "Tutup rincian"
                              : `Lihat ${items.length} keputusan`}
                          </button>
                          {expanded === n && (
                            <div className="ds-review-details">
                              {items.map((r, i) => (
                                <div
                                  className="ds-review-item"
                                  key={`${r.packageId}-${r.stage}-${i}`}
                                >
                                  <strong>
                                    {r.decision} · {r.packageName}
                                  </strong>
                                  <small>
                                    {r.stage}{r.period ? ` · Periode ${r.period}` : ""} · {r.reviewedAt}
                                  </small>
                                  <small>
                                    {r.note || "Catatan tidak diisi"}
                                  </small>
                                  <small>
                                    {r.evidenceReferences.length
                                      ? `${r.evidenceReferences.length} referensi bukti`
                                      : "Belum ada referensi bukti"}
                                  </small>
                                  {r.evidenceReferences.map((ref) => (
                                    <ReviewEvidenceLocalStatus
                                      key={ref}
                                      packageId={r.packageId}
                                      reference={ref}
                                    />
                                  ))}
                                  <button
                                    type="button"
                                    className="btn sm"
                                    onClick={() => onOpenReview(r.packageId,
                                      r.stage === "Review berkala" ? "/verification:Verval 14 hari" : "/entry:Gerbang RNI/LRS",
                                      { period: r.period })}
                                    aria-label={`Buka paket ${r.packageName} untuk memeriksa bukti`}
                                  >
                                    Buka tahap pemeriksaan
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="ds-pending">Belum tersedia</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="ds-inspection-foot">
        <span>
          <strong>
            {reviews.filter((r) => shown.includes(r.surveyType)).length}{" "}
            keputusan review
          </strong>{" "}
          tercatat. Belum dapat dinyatakan sebagai persentase kepatuhan atau
          penerimaan akhir.
        </span>
        <Link
          className="btn sm"
          href={
            role === "Penyedia Jasa / Ketua Tim" ? "/packages" : "/verification"
          }
        >
          Buka pemeriksaan
        </Link>
      </div>
    </div>
  );
}
export function TrendQualityNotice({
  reviews,
}: {
  reviews: ReturnType<typeof aggregateDashboard>["surveyReviews"];
}) {
  const monthly = new Map<string, { sesuai: number; temuan: number }>();
  for (const r of reviews) {
    const month = r.reviewedAt.slice(0, 7);
    const v = monthly.get(month) ?? { sesuai: 0, temuan: 0 };
    v[r.decision === "Sesuai" ? "sesuai" : "temuan"]++;
    monthly.set(month, v);
  }
  return (
    <div className="panel-body ds-quality-notice">
      <div className="ds-quality-icon">
        <ShieldCheck size={24} />
      </div>
      <div>
        <strong>Riwayat keputusan review yang tercatat</strong>
        {monthly.size ? (
          <div className="ds-review-months">
            {[...monthly]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([month, v]) => (
                <div key={month}>
                  <strong>{month}</strong>
                  <span>
                    {v.sesuai} sesuai · {v.temuan} temuan
                  </span>
                </div>
              ))}
          </div>
        ) : (
          <p>Belum ada keputusan review bertanggal dalam cakupan akses.</p>
        )}
        <p className="ds-chart-note">
          Ini tren jumlah keputusan review, bukan tren persentase kepatuhan,
          bukan hasil audit final. Review berkala dan V&amp;V bertahap dihitung
          sebagai peristiwa berbeda.
        </p>
      </div>
    </div>
  );
}
export function AttentionList({
  items,
  onOpen,
}: {
  items: ReturnType<typeof aggregateDashboard>["attention"];
  onOpen: (id: string) => void;
}) {
  if (!items.length) return empty;
  return (
    <div className="panel-body ds-attention-list">
      {items.map((item) => (
        <div key={item.id} className="ds-attention-row">
          <div>
            <strong>{item.name}</strong>
            <span>{item.balai}</span>
            <small>
              {item.open} koreksi terbuka · {item.pending} dalam proses tindak
              lanjut/review
            </small>
          </div>
          <button
            type="button"
            className="btn sm"
            onClick={() => onOpen(item.id)}
          >
            Lihat paket
          </button>
        </div>
      ))}
    </div>
  );
}

