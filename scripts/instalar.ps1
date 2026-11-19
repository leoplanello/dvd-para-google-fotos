param(
  [string]$Pasta = '',        # onde criar o atalho (padrao: Area de Trabalho)
  [switch]$Silencioso         # sem perguntas e sem abrir o programa no final (usado em testes)
)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $raiz 'DVD para Google Fotos.exe'
$ico = Join-Path $raiz 'assets\icone.ico'

function Titulo($t) { Write-Host ''; Write-Host "  $t" -ForegroundColor Cyan }
function Ok($t) { Write-Host "    [ok] $t" -ForegroundColor Green }
function Aviso($t) { Write-Host "    [!]  $t" -ForegroundColor Yellow }

function Achar-Node {
  $c = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  foreach ($p in @("$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe")) {
    if (Test-Path $p) { return $p }
  }
  return $null
}
function Achar-Ffmpeg {
  if (Get-Command ffmpeg.exe -ErrorAction SilentlyContinue) { return $true }
  if (Test-Path (Join-Path $raiz 'bin\ffmpeg.exe')) { return $true }
  $pk = "$env:LOCALAPPDATA\Microsoft\WinGet\Packages"
  if (Test-Path $pk) { if (Get-ChildItem $pk -Recurse -Filter ffmpeg.exe -ErrorAction SilentlyContinue | Select-Object -First 1) { return $true } }
  return $false
}
function Instalar-Winget($id, $nome) {
  if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) { Aviso "winget nao encontrado. Instale $nome manualmente."; return $false }
  Write-Host "    Instalando $nome (pode levar alguns minutos)..." -ForegroundColor Gray
  winget install -e --id $id --silent --accept-package-agreements --accept-source-agreements | Out-Null
  return ($LASTEXITCODE -eq 0)
}

Clear-Host
Write-Host ''
Write-Host '  ==============================================' -ForegroundColor Magenta
Write-Host '    DVD para Google Fotos - instalacao rapida' -ForegroundColor White
Write-Host '  ==============================================' -ForegroundColor Magenta

Titulo '1/4  Node.js (o motor do programa)'
if (Achar-Node) { Ok 'ja instalado' }
else {
  if (Instalar-Winget 'OpenJS.NodeJS.LTS' 'Node.js') { Ok 'instalado' } else { Aviso 'Baixe em https://nodejs.org e rode este instalador de novo.' }
  if (-not (Achar-Node)) { Aviso 'Node.js ainda nao encontrado.' }
}

Titulo '2/4  ffmpeg (converte DVD de video)'
if (Achar-Ffmpeg) { Ok 'ja instalado' }
else {
  if (Instalar-Winget 'Gyan.FFmpeg' 'ffmpeg') { Ok 'instalado' } else { Aviso 'Sem ffmpeg, DVDs de video nao serao convertidos (fotos e videos comuns funcionam).' }
}

Titulo '3/4  Atalho na Area de Trabalho'
if (-not (Test-Path $exe)) {
  Aviso 'Programa ainda nao compilado. Compilando...'
  & (Join-Path $PSScriptRoot 'compilar.ps1') | Out-Null
}
if (-not $Pasta) { $Pasta = [Environment]::GetFolderPath('Desktop') }
New-Item -ItemType Directory -Force $Pasta | Out-Null
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path $Pasta 'DVD para Google Fotos.lnk'))
$lnk.TargetPath = $exe
$lnk.WorkingDirectory = $raiz
$lnk.IconLocation = $ico
$lnk.Description = 'Coloque o DVD e tudo vai para o Google Fotos'
$lnk.Save()
Ok "atalho criado em $Pasta"

Titulo '4/4  Abrir junto com o Windows (opcional)'
$auto = $false
if (-not $Silencioso) {
  Write-Host '    Assim voce e avisado de trocar o disco mesmo logo depois de ligar o computador.' -ForegroundColor Gray
  $r = Read-Host '    Abrir automaticamente ao ligar o computador? (S/N)'
  $auto = ($r -match '^[sSyY]')
}
if ($auto) {
  $startup = [Environment]::GetFolderPath('Startup')
  $l2 = $ws.CreateShortcut((Join-Path $startup 'DVD para Google Fotos.lnk'))
  $l2.TargetPath = $exe; $l2.WorkingDirectory = $raiz; $l2.IconLocation = $ico; $l2.Save()
  Ok 'vai abrir sozinho ao ligar'
} else { Ok 'ok, voce abre pelo atalho quando quiser' }

Write-Host ''
Write-Host '  Pronto! Agora e so dar dois cliques no atalho "DVD para Google Fotos".' -ForegroundColor Green
Write-Host '  Na primeira vez o painel guia voce no login do Google.' -ForegroundColor Green
Write-Host ''
if (-not $Silencioso) {
  Start-Process $exe
  Start-Sleep -Seconds 4
}
