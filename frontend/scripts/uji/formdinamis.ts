/**
 * Master Checklist sheet "Form dinamis" (T-001..T-118): for each item, the fields R28 builds for that condition must equal
 * the fields the checklist expects (productionFields, dailyFields, resolveCorrectionForm). Production forms are also saved
 * on the real backend (paket JM_FORM_PAKET, default 14) as Penyedia and read back. Writes docs/bukti/form-dinamis/.
 *   node --import tsx scripts/uji/formdinamis.ts <path to checklist dump.txt>
 * The dump is the sheet as "A:T-001 | B:... | C:type | D:conditions | E:fields; ... | ..." lines.
 */
import fs from 'node:fs';
import path from 'node:path';
import { productionFields, dailyFields } from '../../src/workflow/surveyStandards';
import { resolveCorrectionForm } from '../../src/workflow/correctionFormEngine';
import { blankPackageState } from '../../src/workflow/packageStore';
import type { CorrectionCase, ProductionTest, SurveyType } from '../../src/workflow/model';
import { apiAs } from './lib';

const dump = process.argv[2];
if (!dump) throw new Error('Beri path dump checklist.');
const OUT = path.resolve('..', 'docs', 'bukti', 'form-dinamis');
fs.mkdirSync(OUT, { recursive: true });
// Needs a package whose scope has all 8 survey types (none since 2026-12-06); production types outside the scope are refused.
const PAKET = process.env.JM_FORM_PAKET;
if (!PAKET && process.env.JM_FORM_SERVER !== '0') throw new Error('Set JM_FORM_PAKET (paket 8 jenis survei) atau JM_FORM_SERVER=0.');
// Keys accepted by app_private.simpan_produksi_r28 (copied 2026-12-06); a form key outside it would be refused on save.
const SERVER_PRODUCTION_KEYS = new Set(['trialKm','sections','sectionLengthKm','repeats','speedTrials40','speedTrials50','speedTrialsAbove60',
  'coefficientA','coefficientB','rSquared','coefficientVariation','f1Before','f1After','meanAveragePrecision','segmentsWithinFive',
  'segmentsAtLeastFifteen','standardDeviation','fwdLoad','deflectionBowlOrdered','locations','trafficHours','bridgePersonnelPassed',
  'ratersAgree','stationingConsistent','pciManual','pciBenchmarkBalanced','bridgeTrialReportComplete','referenceChecks',
  'productionDetails','evidenceReference','deflectionMethod','sensorCount','lwdCorrelationPoints','lwdRepeats','lwdDifferenceMicrons',
  'lwdDifferencePercent','sourceMode']);

type Item = { id: string; group: string; type: SurveyType; cond: string; expected: string[] };
const items: Item[] = fs.readFileSync(dump, 'utf8').split(/\r?\n/).filter(l => /^A:T-\d{3}/.test(l)).map(line => {
  const col = (k: string) => (line.split(' | ').find(c => c.startsWith(k + ':')) ?? '').slice(2).trim();
  return { id: col('A'), group: col('B'), type: col('C') as SurveyType, cond: col('D'), expected: col('E').split(';').map(s => s.trim()).filter(Boolean) };
});
const state = blankPackageState();
const json = (s: string) => { try { return s ? JSON.parse(s) as Record<string, unknown> : {}; } catch { return {}; } };

type Row = Item & { actual: string[]; status: 'Sesuai' | 'Tidak sesuai'; catatan: string; server?: string };
const rows: Row[] = items.map(item => {
  let actual: string[] = [];
  const notes: string[] = [];
  if (item.group.startsWith('Produksi')) {
    const test = { ...state.productionTests[item.type], ...json(item.cond) } as ProductionTest;
    actual = productionFields(item.type, test) as string[];
    const refused = actual.filter(k => !SERVER_PRODUCTION_KEYS.has(k));
    if (refused.length) notes.push(`ditolak server: ${refused.join(', ')}`);
  } else if (item.group.startsWith('Survei harian')) {
    actual = dailyFields({ surveyType: item.type, technicalData: json(item.cond) as Record<string, string> }).map(f => f.key);
  } else {
    // "Survei ulang sebagian ruas / Manual": the PCI method of the finding's origin decides the extra field.
    const [actionType, pciMethod] = item.cond.split(' / ');
    const c = { ...state.corrections[0], surveyType: item.type, actionType, ...(pciMethod ? { originPciMethod: pciMethod } : {}) } as CorrectionCase;
    actual = resolveCorrectionForm(c).fields.map(f => f.id);
  }
  const same = actual.length === item.expected.length && item.expected.every(k => actual.includes(k));
  if (!same) notes.push(`kurang: ${item.expected.filter(k => !actual.includes(k)).join(', ') || '-'}; lebih: ${actual.filter(k => !item.expected.includes(k)).join(', ') || '-'}`);
  return { ...item, actual, status: same && !notes.length ? 'Sesuai' : 'Tidak sesuai', catatan: notes.join(' / ') };
});

// Real backend: save each production variant as Penyedia and read it back (one row per survey type; variants overwrite).
const provider = process.env.JM_FORM_SERVER === '0' ? null : await apiAs('PROVIDER');
const KODE: Record<SurveyType, string> = { IRI: 'IRI', PCI: 'PCI', Lendutan: 'LENDUTAN', Jembatan: 'JEMBATAN', Lereng: 'LERENG', Drainase: 'DRAINASE', 'Lalu Lintas': 'LALU_LINTAS', RNI: 'RNI' };
for (const row of provider ? rows.filter(r => r.group.startsWith('Produksi')) : []) {
  const read = await provider<any>(`/paket/${PAKET}/tahap2-r28`);
  const current = (read.body.data?.produksi ?? []).find((p: any) => p.kode === KODE[row.type]);
  const hasil: Record<string, unknown> = { ...json(row.cond), evidenceReference: `UJI-${row.id}` };
  row.actual.forEach((k, i) => { hasil[k] = i + 2; });
  const saved = await provider<any>(`/paket/${PAKET}/tahap2-r28/produksi/${KODE[row.type]}`, { method: 'PUT',
    body: JSON.stringify({ expected_version: current?.versi ?? 0, hasil, tanggal_uji: null, kegagalan: {} }) });
  if (saved.status >= 400) { row.server = `simpan ${saved.status}: ${JSON.stringify(saved.body).slice(0, 160)}`; row.status = 'Tidak sesuai'; continue; }
  const again = await provider<any>(`/paket/${PAKET}/tahap2-r28`);
  const back = (again.body.data?.produksi ?? []).find((p: any) => p.kode === KODE[row.type])?.hasil ?? {};
  const lost = Object.keys(hasil).filter(k => JSON.stringify(back[k]) !== JSON.stringify(hasil[k]));
  row.server = lost.length ? `hilang setelah dibaca ulang: ${lost.join(', ')}` : `tersimpan & terbaca ulang (paket ${PAKET})`;
  if (lost.length) row.status = 'Tidak sesuai';
}

fs.writeFileSync(path.join(OUT, 'hasil.json'), JSON.stringify(rows, null, 2));
const md = ['| ID | Kelompok | Survei | Kondisi | Status | Field R28 | Backend nyata | Catatan |', '|---|---|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.id} | ${r.group} | ${r.type} | ${r.cond.replace(/\|/g, '/')} | ${r.status} | ${r.actual.join(', ')} | ${r.server ?? 'tidak diuji (sumber)'} | ${r.catatan} |`)];
fs.writeFileSync(path.join(OUT, 'hasil.md'), md.join('\n') + '\n');
const bad = rows.filter(r => r.status !== 'Sesuai');
for (const r of bad) console.log(`✘ ${r.id} ${r.type} ${r.cond} — ${r.catatan} ${r.server ?? ''}`);
console.log(`Total ${rows.length}: sesuai ${rows.length - bad.length}, tidak sesuai ${bad.length}; backend nyata ${rows.filter(r => r.server).length} → docs/bukti/form-dinamis/`);
