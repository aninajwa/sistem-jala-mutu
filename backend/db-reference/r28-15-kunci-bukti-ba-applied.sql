-- r28-15: bukti BA terkunci setelah paket diterima, sama dengan isian Tahap 3B, 4 dan audit (r28-13).
-- STATUS: TERPASANG di Jala-Mutu (vnvknmwcidberkjwtqjx) 2026-12-22, migrasi 20261222140826. Jangan dipasang lagi.
-- Sebelumnya PIC Balai masih dapat menambah bukti lewat API pada paket yang sudah diterima (terbukti pada paket uji 49).
-- Layar sudah menahannya. Bukti yang sudah tersimpan tidak diubah dan riwayatnya tetap dapat dibaca.
-- Pembukaan tetap lewat tindakan perbaikan yang disetujui. Perlu r28-13 (fungsi app_private.r28_jaga_isian_diterima).
-- Mundur: drop trigger r28_jaga_isian_diterima on public.bukti_ba_r28;
create trigger r28_jaga_isian_diterima before insert on public.bukti_ba_r28
  for each row execute function app_private.r28_jaga_isian_diterima();
