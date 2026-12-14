import { useState } from "react";
import { summarizeCriteria, type Criterion } from "./criteriaMonitoring";

export const criterionSelection = (row: Pick<Criterion, "stage">) =>
  row.stage === "Tahap 1" ? "/documents:Kalibrasi & personel"
  : row.stage === "Tahap 3B" ? "/verification:Verval 14 hari"
  : row.stage === "Tahap 4" ? "/entry:Gerbang RNI/LRS" : "/verification:Audit tingkat 1–3";

export function CriteriaTable({ rows, openSource }: { rows: Criterion[]; openSource: (row: Criterion) => void }) {
  const [limit, setLimit] = useState(15);
  const [showAll, setShowAll] = useState(false);
  const groups = [
    { label: "Balai", key: "balai" }, { label: "Penyedia", key: "provider" },
  ] as const;
  const counts = summarizeCriteria(rows);
  const visible = showAll ? rows : rows.filter(row => row.status === "Tidak terpenuhi" || row.status === "Belum dinilai");
  return <>
    <p className="wf-note">Sumber indikator: butir pilihan pada checklist yang tersedia. Penyebut adalah butir yang dapat dinilai, yaitu terpenuhi ditambah tidak terpenuhi. Butir tidak berlaku dan belum dinilai tetap ditampilkan terpisah. Tidak ada bobot atau peringkat.</p>
    {!rows.length ? <p className="wf-note">Belum ada checklist yang dapat diringkas pada cakupan ini.</p> : <>
      <p>{counts.assessed} butir dinilai · {counts.pending} belum dinilai · {counts.excluded} tidak berlaku</p>
      {groups.map(group => {
        const byName = new Map<string, Criterion[]>();
        for (const row of rows) {
          const key = row[group.key];
          const current = byName.get(key);
          if (current) current.push(row);
          else byName.set(key, [row]);
        }
        return <div className="bi-table-scroll" key={group.key}>
          <table className="ds-inspection-table">
            <thead><tr>{[group.label, "Terpenuhi / dinilai", "Tidak terpenuhi", "Tidak berlaku", "Belum dinilai"].map(label =>
              <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{[...byName].sort(([a], [b]) => a.localeCompare(b, "id")).map(([name, entries]) => {
              const summary = summarizeCriteria(entries);
              return <tr key={name}><th scope="row">{name}</th><td>{summary.assessed ? `${summary.met} / ${summary.assessed}` : "Belum dapat dihitung"}</td>
                <td>{summary.failed}</td><td>{summary.excluded}</td><td>{summary.pending}</td></tr>;
            })}</tbody>
          </table>
        </div>;
      })}
      <label><input type="checkbox" checked={showAll} onChange={event => {setShowAll(event.target.checked); setLimit(15);}} /> Tampilkan semua status butir</label>
      {visible.length ? <div className="bi-table-scroll"><table className="ds-inspection-table">
        <thead><tr><th scope="col">Survei / tahap</th><th scope="col">Butir sumber</th><th scope="col">Hasil</th><th scope="col">Rincian</th></tr></thead>
        <tbody>{visible.slice(0, limit).map(row => <tr key={row.id}>
          <td>{row.survey}<small>{row.stage}{row.period ? ` · periode ${row.period}` : ""}{row.auditLevel ? ` · tingkat ${row.auditLevel}` : ""}</small></td>
          <td>{row.label}<small>{row.source}</small></td><td>{row.status}<small>{row.answer}</small></td>
          <td><button className="btn sm" onClick={() => openSource(row)}>Lihat checklist</button></td>
        </tr>)}</tbody>
      </table></div> : <p className="wf-note">Tidak ada butir untuk status yang dipilih.</p>}
      {visible.length > limit && <button className="btn sm" onClick={() => setLimit(limit + 15)}>Tampilkan 15 lainnya</button>}
    </>}
  </>;
}
