# P4 V2 — penelaahan checklist audit

Baseline P3 03a0cea; kandidat kumulatif P4 sebelumnya tetap termasuk. Tidak ada perubahan backend atau skema DB.

- `sourceInspectionStatus` sekarang menyertakan `documentId` dan `concernItems` (questionId, label, answer) dari pertanyaan aktif dan kebijakan polaritas yang sudah ada. Scope tetap paket + tingkat audit + jenis survei/varian PCI.
- Tab Keputusan & Temuan menampilkan butir tersebut dan hasil evaluasi teknis existing, dengan akses kembali ke formulir audit tingkat aktif. Admin tidak mendapat tab keputusan baru. Tidak otomatis mengubah butir penelaahan menjadi penolakan atau kasus koreksi.
- Integrasi server: pertahankan jawaban checklist per paket, jenis survei, tingkat audit, ID dokumen, ID butir dan versi sumber. Backend harus memvalidasi scope, kewenangan, versi jawaban serta referensi sumber sebelum kasus koreksi dibuat. Kontrak tautan temuan ke jawaban lintas tahap belum disepakati; jangan menganggap label/ID UI sebagai foreign key DB. Jangan mengarang endpoint baru. Kebutuhan RNI/LRS non-SMD, jadwal termin dan BA tetap mengikuti handover P4 sebelumnya.
- Masih terbuka: penarikan temuan lintas tahap 0–4, relasi persisten kasus ke butir/rekaman sumber dan bukti, sampling semua survei, QA browser 4 role, rekonsiliasi sumber lengkap, penerimaan/BA dan termin. Kandidat bukan penutupan P4.
- QA V2: 5 tes repository lulus via Node test + transpile TypeScript global (tanpa typecheck), log QA/checklist-v2.log. Empat tes regresi existing dan satu baru. Typecheck/build/browser belum terverifikasi; log kandidat lama bukan bukti V2. Installer Windows belum dieksekusi.
