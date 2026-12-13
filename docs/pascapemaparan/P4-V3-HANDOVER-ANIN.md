# P4 V3 — Penelusuran temuan terdahulu

Baseline 03a0cea; kumulatif V2. Tidak ada perubahan backend atau aturan kelulusan.

## Implementasi
Tab Keputusan & Temuan menampilkan kasus mutu yang sudah tercatat pada state paket, Tahap 0–4 dan tingkat audit sebelumnya. Filter jenis survei paket dan tahap, kecualikan pengingat administratif, pertahankan kasus Ditutup sebagai riwayat. Tautan rekaman hanya valid jika ID, ruas, jenis survei cocok dan ruas berada dalam paket. Tombol Lihat kasus memakai seleksi koreksi existing dan navigasi workspace existing. Tidak membuat kasus baru, tidak mengubah keputusan.

## Anin
Gunakan kontrak pembacaan koreksi existing dan pembatasan paket/role di server. Pastikan respons koreksi menyertakan id, source, blockedStage, surveyType, road, linkedRecordId, originReference, rejectionReason, status, cyclePeriod sesuai model existing. Verifikasi bahwa akses baca koreksi dan dailyRecords berdasarkan paket aktif. Jika backend belum mengembalikan identitas bukti asal, jangan mengarang nilai. Relasi persisten documentId/questionId/revisi checklist pada kasus baru belum diimplementasikan; perlu kontrak resmi bersama, bukan endpoint baru yang diasumsikan.

## QA
6/6 tes repository lulus pada salinan source dengan transpiler CommonJS; termasuk filter audit 1–3, kasus tertutup, reminder, survei di luar paket dan validasi record. TSX transpile tanpa diagnostic. Typecheck dan build gagal TS2688 karena tipe node/vite/client tidak tersedia. Belum uji browser, API atau installer Windows.

## Batas cakupan
Temuan yang belum menjadi kasus pada tahap sebelumnya belum otomatis ditarik. Sampling, RNI/LRS, penerimaan/BA dan termin belum final. Tidak ada perubahan P0–P3 ataupun backend pada V3.
