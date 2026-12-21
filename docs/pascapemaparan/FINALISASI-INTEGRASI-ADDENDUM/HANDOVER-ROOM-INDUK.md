# Handover ke room induk

Paket ini kumulatif dari P7 resmi dan kandidat 49 payload, dengan tambahan Lendutan, riwayat/penguncian bukti, catatan audit, laporan akhir Direktorat, rekonsiliasi penahanan sebagian, dan pembaruan keamanan paket. Buka juga matriks sebelumnya di `../FINALISASI-INTEGRASI/`, matriks addendum, handover Anin–Claude dan ZIP QA.

Kunci perubahan publikasi saat ini tetap di frontend 6c340ad. Gunakan ZIP installer pada clone baru yang bersih, cocokkan SHA dan baca receipt. `npm ci` dilakukan di staging dengan lockfile baru. Saat pemasangan lolos, dependency lama dipindahkan ke backup; rollback memulihkan folder lama bersama byte sumber dan lockfile. Kandidat lama yang masih terpasang harus dikembalikan melalui installer lamanya atau gunakan clone baru. Jangan menerapkan patch di folder produksi sebagai verifikasi pertama.

Versi baru: Vite 7.3.8 mengganti 7.3.2 tanpa pindah major. Zod berpindah 3.25.76 ke 4.6.6 karena versi aman dimulai dari 4.6.6. Tidak ada import aplikasi langsung pada modul Zod frontend. Override terarah selector-parser 6.1.5 dan semver 6.3.2 menjaga major transitif. Registry pada waktu pemeriksaan melaporkan 0 audit total dan 0 audit produksi. Pastikan QA Windows menggunakan Node yang memenuhi engines. `dev` dan `preview` memakai loopback. Advisory asli dan log npm berada dalam paket QA.

Sebelum publikasi jalankan QA Windows baru, uji instalasi/rollback dengan dependency lama, dan koordinasikan QA aktif sesuai handover Anin. Bukti lokakarya Windows versi 49 file dan fixture lama tetap sah untuk versi itu. Tidak ada perubahan ke backend aktif, gate, database, atau branch remote.
