# Audit empat PUT BA paket 32

> **Pembaruan:** ringkasan audit trail BA32 telah diterima dan diperiksa. Empat versi hanya mengubah draf; log HTTP browser belum tersedia. Panduan ini bersifat historis dan tidak perlu dijalankan ulang untuk bukti yang sama.

Kerjakan pada mesin yang sudah berwenang. Jangan membuat PUT tambahan. Dari log HTTP historis, pilih tepat empat request yang dimaksud dan catat waktu, aktor, kunci BA, versi baca dan versi respons bila ada. Anin cocokkan dengan `audit_trail` bertabel `ba_dokumen_r28` dan aksi `SIMPAN_BA_R28`, untuk record dengan pola `32 32:<kunci BA>`. Cocokkan berdasarkan log yang sah, bukan dengan mengambil empat entri terakhir. Jika kurang dari empat kecocokan, laporkan jumlah dan alasan tanpa konten rahasia, lalu hentikan klasifikasi.

Ekspor empat entri yang cocok sebagai array JSON UTF-8 `audit-ba32-lokal.json`: `audit_id`, `tabel`, `record_id`, `aksi`, `nilai_lama`, `nilai_baru`, `waktu`. Pertahankan `draft` dan `versions` di kedua snapshot. Gunakan ekspor baca-saja yang sudah diotorisasi. Simpan ekspor di folder ekstraksi atau ubah jalur input saat menjalankan.

```powershell
$zip = Join-Path $HOME 'Downloads\JALA-MUTU-P7-AUDIT-BA32(1).zip'
$folder = Join-Path $HOME 'Downloads\QA-JALA-BA32'
Expand-Archive -LiteralPath $zip -DestinationPath $folder
Set-Location -LiteralPath $folder
py -3 .\audit_ba32.py .\audit-ba32-lokal.json |
    Set-Content -LiteralPath .\hasil-ba32-tersamar.json -Encoding UTF8
if ($LASTEXITCODE -ne 0) { throw 'Klasifikasi BA32 gagal. Periksa ekspor lokal.' }
Get-Item -LiteralPath .\hasil-ba32-tersamar.json | Select-Object Name, Length
```

Gunakan nama ZIP tanpa `(1)` bila itu nama berkas di Downloads. Bagikan hanya JSON tersamar dan jumlah kecocokan dengan log HTTP. `hanya_draf` berarti perubahan draf dengan `versions` dan field lain tetap. Perubahan versi perlu ditinjau bersama pemilik dokumen. GET snapshot terkini saja belum merekonstruksi riwayat. Jangan menghapus atau mengoreksi dokumen dari hasil klasifikasi semata.
