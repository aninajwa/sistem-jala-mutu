# Uji akhir — 2026-12-06

Cabang `integrasi-backend`. Dasar commit `8970176`, ditambah perubahan sesi ini (readsEveryPackage, skrip bukti). Semua perintah dijalankan pada working tree tersebut.

## Perintah dan hasil

| Perintah | Hasil |
|---|---|
| `cd backend && npm test` (build + uji API dengan Supabase tiruan) | 361 lulus, 0 gagal |
| `cd backend && npm test` (bagian `test:unit`) | 43 lulus, 0 gagal |
| `cd frontend && npm run typecheck` | lulus (exit 0) |
| `cd frontend && npm run test:domain` | 734 lulus, 0 gagal |
| `cd frontend && npm run test:server` | 111 lulus, 0 gagal |
| `cd frontend && npm run build` | lulus. Ada peringatan ukuran chunk Vite; ini bukan error. |

## Uji terhadap backend + Supabase Jala-Mutu nyata

Semua skrip ada di `frontend/scripts/uji/`. Kredensial diambil dari env `JM_*`.

| Skrip | Hasil | Bukti |
|---|---|---|
| `navigasi.ts` | 80/80 konteks menu × submenu × role, 0 gagal. 6 konteks ditandai PERIKSA dan sudah diperiksa manual: benar. | `docs/bukti/navigasi/` |
| `formdinamis.ts` | 118/118 kondisi form sama dengan checklist. 10 varian produksi disimpan dan dibaca ulang di paket 14. | `docs/bukti/form-dinamis/` |
| `ba.ts` | 7/7 format BA. Hash template cocok. Semua field diisi dan dirender ke DOCX. Draft disimpan oleh pemilik dan dibaca oleh role lain. | `docs/bukti/ba/` |
| `sumber.ts` | 55/55 checklist sumber. Jumlah butir dan aturan sama; sha256 sama dengan file resmi. | `docs/bukti/checklist-sumber/` |
| `tahap0.ts`, `tahap1.ts`, `semua.ts` | Alur Tahap 0, Tahap 1 dan Tindakan Perbaikan per role di paket 13. Hasilnya dijalankan dan diperiksa di sesi sebelumnya. | Log konsol; tidak diarsip sebagai file. |

## Tidak diuji

- Uji ulang Tindakan Perbaikan untuk asal Audit 1/3 dengan hasil Gagal, di browser.
- Reset Tahap 0/2 setelah kasus ditutup: diuji dengan SQL, belum diulang di browser.
- Form harian (18 varian) dan koreksi (90 varian): dicek terhadap mesin form saja, belum disimpan per varian di server.
- Tampilan mobile, uji beban dan uji penetrasi.
- Isi file ekspor laporan, baris per baris.
