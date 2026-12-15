import assert from 'node:assert/strict';
import test from 'node:test';

const memory = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return memory.size; }, key: (i: number) => [...memory.keys()][i] ?? null, clear: () => memory.clear(),
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, String(v)), removeItem: (k: string) => void memory.delete(k),
};
const { blankPackageState } = await import('../workflow/packageStore');
const { sourceDocument, sourceDocumentKey } = await import('../workflow/sourceDocumentModel');
const { readLocal, writeLocal } = await import('../workflow/repository/localPersistence');
const { respondAuditClarification } = await import('../workflow/auditClarification');
const { applyServerAudit, auditActions, auditFormActions, blankAudits } = await import('./serverStage5Audit');
type ServerAudit = import('./serverStage5Audit').ServerAudit;
type AuditLevel = import('../workflow/model').AuditLevel;

const PROVIDER = 'Penyedia Jasa / Ketua Tim' as const, PIC = 'PIC Balai / Pengguna Jasa' as const, DIR = 'Direktorat / Pusat' as const;
const base = (role: typeof PROVIDER | typeof PIC | typeof DIR = PROVIDER) => {
  const s = blankPackageState();
  return { ...s, role, project: { ...s.project, id: '14', surveyTypes: ['IRI' as const] } };
};
const formKey = (level: number) => sourceDocumentKey(`14::audit-${level}`, sourceDocument('IRI', 'audit')!.id);
const level = (n: 1 | 2 | 3, patch: Partial<AuditLevel> = {}): AuditLevel =>
  ({ level: n, status: 'Belum Dimulai', sampleIds: [], decisionNote: '', baNumber: '', bridgeTrustScore: 0, ...patch });
const server: ServerAudit = { tingkat: [
  { tingkat: 1, data: level(1, { status: 'Lulus', sampleIds: ['S1'], baNumber: 'BA-1' }), jawaban: { 'IRI:audit': { q: 'Ya' } }, versi: 4 },
  { tingkat: 2, data: level(2, { status: 'Klarifikasi', decisionNote: 'cek', clarifications: [{ id: 'K1', requestedAt: '2026-12-04T01:00:00.000Z', note: 'cek' }] }), jawaban: {}, versi: 2 },
] };

test('server levels replace the demo audits and fill the audit forms', () => {
  memory.clear();
  const state = applyServerAudit(base(), server);
  assert.equal(state.audits[0].status, 'Lulus');
  assert.equal(state.audits[1].clarifications?.[0].id, 'K1');
  assert.deepEqual(state.audits[2], blankAudits()[2]);
  assert.deepEqual(readLocal(formKey(1), {}), { q: 'Ya' });
  assert.deepEqual(state.serverAudit?.versions, { 1: 4, 2: 2 });
  assert.deepEqual(applyServerAudit(base(), { tingkat: [] }).audits, blankAudits());
});

test('the provider saves Tingkat 1 with its form; later-level flags are left to the server', () => {
  memory.clear();
  const prev = applyServerAudit(base(), server);
  writeLocal(formKey(1), { q: 'Tidak' });
  const next = { ...prev, audits: [{ ...prev.audits[0], decisionNote: 'ubah' }, { ...prev.audits[1], requiresReview: true, reviewReason: 'x' }, prev.audits[2]] as typeof prev.audits };
  const actions = auditActions(prev, next)!;
  assert.equal(actions.length, 1);
  assert.equal(actions[0].tingkat, 1);
  assert.equal(actions[0].expected_version, 4);
  assert.equal(actions[0].data.decisionNote, 'ubah');
  assert.deepEqual(actions[0].jawaban, { 'IRI:audit': { q: 'Tidak' } });
  assert.equal(auditActions(prev, { ...prev }), null);
});

test('a rejection saves the level after its new case (the server needs the open case)', async () => {
  memory.clear();
  const { serverActions } = await import('./serverWorkflow');
  const { applyServerCorrections } = await import('./serverCorrections');
  const { defaultCase } = await import('../workflow/correctionDefaults');
  const prev = applyServerCorrections(applyServerAudit(base(PIC), server), []);
  const kasus = { ...defaultCase(prev, 'KOR-A2'), source: 'Penolakan audit tingkat 2', blockedStage: 'Audit tingkat 2', returnStage: 'Audit tingkat 2' };
  const next = { ...prev, corrections: [kasus], audits: [prev.audits[0], { ...prev.audits[1], status: 'Ditolak' as const, decisionNote: 'Sampel tidak valid' }, prev.audits[2]] as typeof prev.audits };
  const actions = serverActions(prev, next)!;
  assert.equal(actions.stage, 'audit');
  assert.deepEqual(actions.corrections?.creates.map(c => [c.kasus_id, c.data.blockedStage]), [['KOR-A2', 'Audit tingkat 2']]);
  const [audit] = actions.actions as Array<{ tingkat: number; expected_version: number; data: AuditLevel }>;
  assert.deepEqual([audit.tingkat, audit.expected_version, audit.data.status, audit.data.decisionNote], [2, 2, 'Ditolak', 'Sampel tidak valid']);
});

test('the provider answers a Tingkat 2 clarification; Tingkat 3 is refused', () => {
  memory.clear();
  const prev = applyServerAudit(base(), server);
  const ready = { ...prev, submission: { ...prev.submission, rawFileName: 'r', cleanedFileName: 'c', reviewHandoverReference: 'H' } };
  const answered = respondAuditClarification(ready, 2, 'K1', 'jawab', 'REF', '2026-12-04T02:00:00.000Z');
  // R28 also checks package readiness; build the answer directly when the demo package is not ready.
  const next = answered ?? { ...prev, audits: [prev.audits[0], { ...prev.audits[1], clarifications: [{ ...prev.audits[1].clarifications![0], response: { note: 'jawab', reference: 'REF', respondedAt: '2026-12-04T02:00:00.000Z', actor: PROVIDER } }] }, prev.audits[2]] as typeof prev.audits };
  const [action] = auditActions(prev, { ...next, submission: prev.submission })!;
  assert.equal(action.tingkat, 2);
  assert.equal(action.expected_version, 2);
  assert.equal(action.data.clarifications?.[0].response?.note, 'jawab');
  assert.deepEqual(action.jawaban, {});
  const pic = applyServerAudit(base(PIC), server);
  assert.throws(() => auditActions(pic, { ...pic, audits: [pic.audits[0], pic.audits[1], { ...pic.audits[2], status: 'Lulus' }] as typeof pic.audits }), /Tingkat 3/);
});

test('Direktorat saves Tingkat 3; the provider answers a Tingkat 3 clarification', () => {
  memory.clear();
  const three: ServerAudit = { tingkat: [...server.tingkat, { tingkat: 3, data: level(3, { status: 'Klarifikasi', clarifications: [{ id: 'K3', requestedAt: '2026-12-05T01:00:00.000Z', note: 'cek 3' }] }), jawaban: {}, versi: 5 }] };
  const dir = applyServerAudit(base(DIR), three);
  const [save] = auditActions(dir, { ...dir, audits: [dir.audits[0], dir.audits[1], { ...dir.audits[2], decisionNote: 'ok' }] as typeof dir.audits })!;
  assert.equal(save.tingkat, 3);
  assert.equal(save.expected_version, 5);
  const prov = applyServerAudit(base(), three);
  const response = { note: 'jawab', reference: 'REF', respondedAt: '2026-12-05T02:00:00.000Z', actor: PROVIDER };
  const answered = { ...prov, audits: [prov.audits[0], prov.audits[1], { ...prov.audits[2], clarifications: [{ ...prov.audits[2].clarifications![0], response }] }] as typeof prov.audits };
  const [answer] = auditActions(prov, answered)!;
  assert.equal(answer.tingkat, 3);
  assert.equal(answer.data.clarifications?.[0].response?.note, 'jawab');
});

test('an audit form change alone is saved for the auditor of that level', () => {
  memory.clear();
  const pic = applyServerAudit(base(PIC), server);
  assert.equal(auditFormActions(pic), null);
  writeLocal(formKey(2), { q: 'Sesuai' });
  const [action] = auditFormActions(pic)!;
  assert.equal(action.tingkat, 2);
  assert.deepEqual(action.data, server.tingkat[1].data);
  assert.deepEqual(action.jawaban, { 'IRI:audit': { q: 'Sesuai' } });
  writeLocal(formKey(2), {});
  assert.equal(auditFormActions(applyServerAudit(base(), server)), null, 'provider form for Tingkat 1 unchanged');
});

 test('Lendutan uses distinct source forms for each audit level', () => {
  memory.clear();
  const s = base(PIC);
  const input = { ...s, project: { ...s.project, surveyTypes: ['Lendutan' as const] } };
  const rows: ServerAudit = { tingkat: ([1,2,3] as const).map(n => ({ tingkat:n, data:level(n), jawaban:{ 'Lendutan:audit': { q: String(n) } }, versi:1 })) };
  const result = applyServerAudit(input, rows);
  for (const n of [1,2,3] as const) {
    const key = sourceDocumentKey(`14::audit-${n}`, sourceDocument('Lendutan','audit',true,n)!.id);
    assert.deepEqual(readLocal(key, {}), {q:String(n)});
  }
  const key = sourceDocumentKey('14::audit-2', sourceDocument('Lendutan','audit',true,2)!.id);
  writeLocal(key,{q:'updated'});
  assert.deepEqual(auditFormActions(result)?.[0].jawaban, {'Lendutan:audit':{q:'updated'}});
 });

 test('a newer audit version clears removed answers while equal version preserves draft', () => {
  memory.clear(); applyServerAudit(base(), server);
  writeLocal(formKey(1), { q: 'draft' });
  applyServerAudit(base(), server);
  assert.deepEqual(readLocal(formKey(1), {}), { q: 'draft' });
  const next = applyServerAudit(base(), { tingkat: [{ ...server.tingkat[0], versi: 5, jawaban: {} }] });
  assert.deepEqual(readLocal(formKey(1), {}), {});
  assert.equal(auditFormActions(next), null);
 });
 test('duplicate or mismatched audit identity is rejected before writing cache', () => {
  memory.clear();
  assert.throws(() => applyServerAudit(base(), { tingkat: [server.tingkat[0], server.tingkat[0]] }), /Identitas/);
  assert.throws(() => applyServerAudit(base(), { tingkat: [{ ...server.tingkat[0], data: level(2) }] }), /Identitas/);
  assert.equal(memory.size, 0);
 });
