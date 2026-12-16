# Handover sesi backend (laptop Afeeq → laptop Anin)

Tanggal: 15 Desember 2026
Branch kerja: `backend` (dibuat dari `integrasi-backend`, keduanya di `86d5418`).

Dokumen ini memindahkan konteks sesi asisten di laptop Afeeq ke laptop Anin. Sesi dan memori asisten tersimpan lokal per laptop, jadi tidak ikut meskipun akunnya sama.

## Cara memakai di laptop Anin

1. `git pull` pada branch `backend`.
2. Salin bagian **"Aturan proyek"** di bawah ke file `CLAUDE.md` di root repo. File itu dikecualikan dari git (`.git/info/exclude`), jadi harus dibuat sendiri di tiap laptop.
3. Buka sesi baru, lalu minta: "Baca `docs/HANDOVER-SESI-BACKEND.md` dan paket handover Dira, lalu lanjutkan dari bagian Langkah berikutnya."
4. Jangan mengerjakan migration Supabase bersamaan dengan Afeeq. Sepakati dulu siapa yang memegang SQL.
5. File yang dikirim ke sesi harus di-attach (drag-and-drop), bukan ditulis path-nya. Path seperti `C:\Users\ANIN\...` hanya ada di laptop Anin.

## Aturan proyek (salin ke CLAUDE.md)

```markdown
# JALA MUTU — project rules

Monorepo: `frontend/` (React 19 + Vite, Dirah's UI), `backend/` (Express 5 API at `/api`), `docs/`.
Status per stage: `docs/WORKFLOW_COMPLETION_STATUS.md` (written from code; keep it updated).

## Database (Supabase)
- Use project Jala-Mutu `vnvknmwcidberkjwtqjx` (test data). Do not use the Admin Sandbox.
- Never run `npm run db:push` (the Drizzle schema is a placeholder).
- Schema changes: write SQL, show the user, apply only after explicit approval. Save every applied migration to `backend/db-reference/*-applied.sql`.
- The backend calls Supabase only with the caller's token (no service-role key) and only through RPCs. Never write tables directly.

## Backend
- New features sit behind fail-closed gates (`=== 'true'`). Document each gate in README's gate table and in `backend/.env copy.example`.
- Admin is read-only for workflow writes (`denyAdminWorkflowWrites`).
- Tests: `cd backend && npm test` (mocked Supabase in `tests/api.test.mjs`). Keep them green.

## Frontend
- Firm user decision (2026-12-03): the UI is Dirah's as is. Never bring back the old Server* workspace screens. Wire Dirah's screens to our backend; extend API/DB when they cannot carry what the UI needs.
- Server mode is `authenticatedRole` (AuthGate + `/api/me`). Logged-in users must never see local demo data.
- Tests: `npm run typecheck`, `npm run test:domain`, `npm run test:server`.
- Browser checks: credentials only from env vars `JM_PROVIDER_EMAIL/PASSWORD`, `JM_PIC_EMAIL/PASSWORD`. Never write credentials to files.

## Git
- Work and push on `backend`. Do not create new remote branches. Never change branch `frontend` (Dirah's).
- Never commit `.env`, `.agents/`, `.claude/`, `skills-lock.json`, `.superpowers/`, planning notes, or datasets.
- No `Co-Authored-By` assistant trailer and no "Generated with" line in commits or PRs (internship project, team's own work).
- No force push, `reset --hard`, `clean -f`, `branch -D`, `checkout .`, `restore .`.

## Working style
- Reply in Indonesian, short: answer first, then reason, then next step.
- Inspect code and the database before trusting `.md` files.
```

## Keputusan yang sudah diambil

- **UI:** tampilan Dira apa adanya. UI lama kita hanya referensi kode (tag `backup-frontend-lama-20261203`).
- **SMD:** tidak dikerjakan. Ambang batas, rumus kepatuhan, dan eskalasi dibuat dengan cara kita sendiri sesuai diagram KAK (migration `20261203030000`–`20261203070000`).
- **Eskalasi:** H-30 ke Penyedia + PIC, H-7 juga ke Direktorat, H+0 Direktorat + kasus koreksi otomatis. Dijalankan pg_cron `jm-eskalasi-harian` pukul 01:00 WIB.
- **Tindakan Perbaikan:** tabel `koreksi_r28`. PIC Balai memutuskan setiap usulan. Penutupan kasus me-reset Tahap 3B/4/5/6 lewat trigger; reset Tahap 0/2 belum ada di server.
- **Kasus tanpa pemilik** dikirim ke semua Ketua Tim yang ditugaskan.

## Hasil audit 15 Desember 2026 (bukti)

### Branch
- Repo `aninajwa/sistem-jala-mutu`. Di laptop Afeeq, `backend` = `origin/backend` = `origin/integrasi-backend` = `86d5418` (0 ahead / 0 behind).
- Selisih "176 ahead/176 behind" di handover Dira hanya terjadi di laptop Dira, bukan di remote.
- `origin/frontend` (`6c340ad`, P7) = `86d5418` + 8 commit P1–P7, tidak ada yang tertinggal. Branch `backend` bisa fast-forward ke `6c340ad` tanpa konflik. **Belum dilakukan; perlu persetujuan.**
- 8 commit itu juga mengubah backend: route `admin-data-master.ts`, `admin-master-manual.ts`, `stage1-r28.ts`, `stage2-r28.ts`, `stage3a-r28.ts`, `kalibrasi.ts`, `paket.ts`, `ruas-jalan.ts`; schema dan test baru; serta 7 SQL kandidat di `backend/proposals/`.

### Blocker katalog Data Master (HTTP 503 / PGRST202)
- Route `GET /admin/data-master/infrastructure` memanggil RPC `p1_admin_infrastructure_catalog`.
- Query `pg_proc` di Supabase Jala-Mutu: **tidak ada satu pun fungsi `p1_*`**. Penyebabnya fungsi belum pernah diterapkan, bukan cache atau izin.
- SQL kandidat (semua belum diterapkan, harus direview satu per satu):

| File | Isi |
|---|---|
| `p1-catalog-organization-candidate.sql` | katalog infrastruktur + `buat_paket_draft_dengan_scope` |
| `p1-assignment-master-ids-candidate.sql` | opsi penugasan, ubah `simpan_penugasan_kalibrasi_r28` |
| `p1-contract-details-candidate.sql` | kolom `durasi_hari_kalender` di `paket_kontrak`, ubah `ubah_paket_draft` |
| `p1-manual-master-candidate.sql` | kolom `master_origin` alat/personel, baca/simpan master manual, trigger |
| `p1-work-objects-candidate.sql` | tabel baru `p1_objek_pekerjaan`, ubah `stage3_r28_harian` |
| `package-road-membership-assignment-candidate.sql` | ruas–paket, lokasi paket |
| `p1-stage1-fingerprint-compatibility-candidate.sql` | kompatibilitas Tahap 1 (608 baris) |

### Bahan dari Dira
- Diterima: paket handover (7 dokumen) dan ZIP Hasil Kunjungan (BA Audit Jatim–Bali, Formulir Audit Proses, Data Anomali survei, data running `.rgd`/CSV, foto).
- **Belum diterima:** Sumber Asli + Revisi Mentor, Jawa Timur, BPJN Gorontalo, Bali. Keempatnya dikirim sebagai path laptop Anin, bukan file.

## Langkah berikutnya (urutan usulan)

1. Fast-forward `backend` ke `origin/frontend` (`6c340ad`) lalu push. Perlu persetujuan.
2. Review SQL katalog: cek tabel sumbernya ada dan datanya asli, dry-run `begin … rollback`, tunjukkan ke user, terapkan setelah disetujui, simpan ke `backend/db-reference/*-applied.sql`.
3. Lanjut ke 6 proposal lain dengan cara yang sama.
4. Peta/koordinat → impor CSV persisten → integrasi workflow, sesuai prioritas di `01_MASTER_HANDOVER.md` Dira.
5. Catat setiap kebutuhan backend yang belum ada beserta bukti dan tindak lanjutnya, memakai status di handover Dira (`implemented`, `tested_fixture`, `tested_local_backend`, `tested_active_supabase`, `blocked_external`, `verified`).

## Masih terbuka dari pekerjaan sebelumnya
- `SCHEDULE_RPC=true` harus ada di `backend/.env`.
- Hasil run pertama cron eskalasi (paket 9) belum dicek.
- Reset Tahap 0/2 saat kasus ditutup belum ada di server.
- Deploy (Vercel + Render) belum dilakukan.
