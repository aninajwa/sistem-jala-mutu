# QA pemasangan Windows pada clone terpisah

Desember 2026. Gunakan Windows PowerShell 5.1 atau PowerShell 7, Git, Node sesuai `frontend/package.json` dan dependensi dari lockfile. Installer menerima branch lokal `frontend` pada SHA `6c340ad5c48439369de613e285a7a12b8653915e` dengan working tree bersih. Commit `main` memiliki frontend yang identik, tetapi bukan target installer. Letakkan folder hasil ekstraksi di luar clone.

```powershell
Get-FileHash -Algorithm SHA256 .\JALA-MUTU-FINALISASI-INTEGRASI-FRONTEND-INSTALLER.zip
$qa = Join-Path $env:USERPROFILE 'Downloads\JALA-QA-Integrasi'
if (Test-Path -LiteralPath $qa) { throw 'Gunakan nama clone QA baru.' }
git clone --branch frontend --single-branch https://github.com/aninajwa/sistem-jala-mutu.git "$qa"
if ($LASTEXITCODE -ne 0) { throw 'Clone gagal.' }
if ((git -C "$qa" rev-parse HEAD) -ne '6c340ad5c48439369de613e285a7a12b8653915e') { throw 'HEAD berubah. Periksa baseline dengan room induk.' }
if (git -C "$qa" status --porcelain --untracked-files=all) { throw 'Clone QA tidak bersih.' }
Push-Location (Join-Path $qa 'frontend')
npm.cmd ci
$installed = $LASTEXITCODE
Pop-Location
if ($installed -ne 0) { throw 'Pemasangan dependensi gagal.' }
```

Cocokkan checksum ZIP dengan daftar yang diserahkan. Gunakan marker hanya pada clone baru, dan jalankan dari folder ZIP yang sudah diekstrak.

```powershell
'QA_MARKER_FRONTEND=preserve' | Set-Content (Join-Path $qa 'frontend\.env')
'QA_MARKER_BACKEND=preserve' | Set-Content (Join-Path $qa 'backend\.env')
$before = Get-FileHash (Join-Path $qa 'frontend\.env'), (Join-Path $qa 'backend\.env')
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Instal-JALA-Integrasi.ps1 -Project "$qa"
if ($LASTEXITCODE -ne 0) { throw 'Instalasi gagal. Gunakan path log yang dicetak.' }
git -C "$qa" status --short
```

Buka `instalasi.json` dan `exit-codes.log` di direktori backup yang dicetak. Cocokkan daftar file dengan manifest. Backup menyimpan byte asli dari file terdampak. File baru dilacak oleh manifest untuk rollback. Jalankan ulang installer pada folder kerja utama hanya setelah Windows QA dan review integrasi.

```powershell
$backup = Read-Host 'Path backup yang dicetak installer'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Instal-JALA-Integrasi.ps1 -Project "$qa" -RollbackFrom "$backup"
if ($LASTEXITCODE -ne 0) { throw 'Rollback gagal. Periksa backup dan log.' }
if (git -C "$qa" status --porcelain --untracked-files=all) { throw 'Working tree belum pulih.' }
$after = Get-FileHash (Join-Path $qa 'frontend\.env'), (Join-Path $qa 'backend\.env')
if (Compare-Object $before $after -Property Path,Hash) { throw 'Marker konfigurasi berubah.' }
```

Rollback menolak file payload yang berubah atau perubahan Git di luar payload. Jika ditolak, simpan dulu pekerjaan yang baru dan bandingkan file dengan backup sebelum melakukan pemulihan manual pada file yang dipilih. Hindari reset atau pembersihan working tree.
