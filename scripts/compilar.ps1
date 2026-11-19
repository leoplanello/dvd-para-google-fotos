# Gera "DVD para Google Fotos.exe" e "Instalar.exe" (compilador que ja vem no Windows).
$raiz = Split-Path $PSScriptRoot -Parent
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
$ico = Join-Path $raiz 'assets\icone.ico'
if (-not (Test-Path $ico)) { & (Join-Path $PSScriptRoot 'gerar-icone.ps1') }

& $csc /nologo /target:winexe /optimize /win32icon:$ico /reference:System.Windows.Forms.dll `
  /out:"$raiz\DVD para Google Fotos.exe" "$raiz\tools\Launcher.cs"
& $csc /nologo /target:exe /optimize /win32icon:$ico /out:"$raiz\Instalar.exe" "$raiz\tools\Instalar.cs"
Get-ChildItem $raiz -Filter *.exe | Select-Object Name, Length
