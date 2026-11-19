# Monta o pacote para o GitHub Release: dist\DVD-para-Google-Fotos-<versao>.zip
# Inclui as credenciais Google (config\credentials.json) para funcionar sem configurar nada no Google Cloud.
param([string]$Versao = '1.0.0')
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$cred = Join-Path $raiz 'config\credentials.json'
if (-not (Test-Path $cred)) { throw 'Falta config\credentials.json (credenciais do Google) para embutir no pacote.' }

& (Join-Path $PSScriptRoot 'compilar.ps1') | Out-Null

$stage = Join-Path $raiz "dist\stage\DVD para Google Fotos"
Remove-Item (Join-Path $raiz 'dist') -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $stage | Out-Null

foreach ($i in 'server.js', 'package.json', 'README.md', 'DVD para Google Fotos.exe', 'Instalar.exe', 'iniciar-demo.bat') {
  Copy-Item (Join-Path $raiz $i) $stage
}
foreach ($d in 'src', 'public', 'scripts', 'assets', 'tools') { Copy-Item (Join-Path $raiz $d) $stage -Recurse }
New-Item -ItemType Directory -Force "$stage\config" | Out-Null
Copy-Item $cred "$stage\config\credentials.json"
# O Node.js e o ffmpeg NAO vao no pacote: o Instalar.exe baixa os dois (pacote pequeno, cabe em qualquer upload).

$zip = Join-Path $raiz "dist\DVD-para-Google-Fotos-$Versao.zip"
Compress-Archive -Path $stage -DestinationPath $zip -CompressionLevel Optimal
$mb = [Math]::Round((Get-Item $zip).Length / 1MB, 1)
Write-Host "Pacote pronto: $zip ($mb MB)"
