# Pemasangan kandidat addendum di Windows

Gunakan PowerShell, Git, dan Node sesuai `frontend/package.json`. Installer memerlukan branch `frontend`, commit `6c340ad5c48439369de613e285a7a12b8653915e` dan working tree bersih. Jalankan dari folder ekstraksi ZIP. Verifikasi SHA ZIP sebelum mengekstraknya. Perlukan akses npm yang disetujui karena `npm ci` menjalankan pemasangan reproduktif di staging; folder lama dipindah ke backup sesudah QA.

```powershell
$qa = Join-Path $env:USERPROFILE 'Downloads\JALA-QA-Addendum'
if (Test-Path -LiteralPath $qa) { throw 'Pilih folder clone QA baru.' }
git clone --branch frontend --single-branch https://github.com/aninajwa/sistem-jala-mutu.git "$qa"
if ($LASTEXITCODE -ne 0 -or (git -C "$qa" rev-parse HEAD) -ne '6c340ad5c48439369de613e285a7a12b8653915e') { throw 'Baseline berbeda.' }
if (git -C "$qa" status --porcelain --untracked-files=all) { throw 'Working tree tidak bersih.' }
'QA_MARKER_FRONTEND=preserve' | Set-Content (Join-Path $qa 'frontend\.env')
'QA_MARKER_BACKEND=preserve' | Set-Content (Join-Path $qa 'backend\.env')
$before = Get-FileHash (Join-Path $qa 'frontend\.env'), (Join-Path $qa 'backend\.env')
```

Untuk menguji pemulihan dependency lama, jalankan `npm.cmd ci` pada frontend baseline sebelum instalasi dan simpan SHA file `frontend/node_modules/.package-lock.json`. Uji juga tanpa dependency sebelumnya pada clone terpisah bila perlu. Jangan gunakan symlink atau junction untuk dependency target.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Instal-JALA-Integrasi.ps1 -Project "$qa"
if ($LASTEXITCODE -ne 0) { throw 'Instalasi gagal. Periksa log dari folder backup.' }
$backup = Read-Host 'Path backup yang dicetak installer'
Get-Content (Join-Path "$backup" 'exit-codes.log')
Get-Content (Join-Path "$backup" 'instalasi.json')
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Instal-JALA-Integrasi.ps1 -Project "$qa" -RollbackFrom "$backup"
if ($LASTEXITCODE -ne 0) { throw 'Rollback gagal. Pertahankan backup dan log.' }
if (git -C "$qa" status --porcelain --untracked-files=all) { throw 'Working tree belum pulih.' }
$after = Get-FileHash (Join-Path $qa 'frontend\.env'), (Join-Path $qa 'backend\.env')
if (Compare-Object $before $after -Property Path,Hash) { throw 'Marker konfigurasi berubah.' }
```

Bandingkan hash dependency baseline sebelum dan sesudah rollback, atau pastikan folder dependency target kembali tidak ada bila awalnya tidak ada. Untuk uji pemasangan ulang, jalankan installer sekali lagi dan simpan receipt baru. Jika perlu pemulihan manual, tutup proses Vite, simpan pekerjaan lokal di luar clone, cocokkan backup.json dengan project dan manifest, lalu pulihkan hanya file yang tercatat. Jangan memakai reset atau menghapus source pengguna. Installer menolak rollback bila source atau lock internal dependency telah berubah.
