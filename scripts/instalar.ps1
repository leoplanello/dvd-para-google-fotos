param(
  [string]$Destino = '',      # onde instalar (padrao: %LOCALAPPDATA%\DVD para Google Fotos)
  [string]$Pasta = '',        # onde criar o atalho (padrao: Area de Trabalho)
  [switch]$Silencioso         # sem perguntas e sem abrir o programa no final (usado em testes)
)
$ErrorActionPreference = 'Stop'
$origem = Split-Path $PSScriptRoot -Parent
if (-not $Destino) { $Destino = Join-Path $env:LOCALAPPDATA 'DVD para Google Fotos' }

function Limpar($p) { try { if (Test-Path -LiteralPath $p) { [IO.Directory]::Delete($p, $true) } } catch { } }
function Titulo($t) { Write-Host ''; Write-Host "  $t" -ForegroundColor Cyan }
function Ok($t) { Write-Host "    [ok] $t" -ForegroundColor Green }
function Aviso($t) { Write-Host "    [!]  $t" -ForegroundColor Yellow }

Clear-Host
Write-Host ''
Write-Host '  ==============================================' -ForegroundColor Magenta
Write-Host '    DVD para Google Fotos - instalacao rapida' -ForegroundColor White
Write-Host '  ==============================================' -ForegroundColor Magenta

# ---------- 1. copiar o programa para um lugar fixo ----------
Titulo '1/4  Instalando o programa'
$raiz = $origem
if ((Resolve-Path $origem).Path.TrimEnd('\') -ne ([IO.Path]::GetFullPath($Destino)).TrimEnd('\')) {
  # fecha uma versao antiga que esteja rodando
  $porta = Get-NetTCPConnection -LocalPort 4747 -State Listen -ErrorAction SilentlyContinue
  if ($porta) { Stop-Process -Id $porta.OwningProcess -Force -ErrorAction SilentlyContinue; Start-Sleep 1 }
  New-Item -ItemType Directory -Force $Destino | Out-Null
  # nao apaga nada do destino: o login (tokens) e o historico continuam
  robocopy $origem $Destino /E /NFL /NDL /NJH /NJS /NP /XD .git node_modules dist data /XF tokens.json history.json | Out-Null
  if ($LASTEXITCODE -ge 8) { throw 'Nao consegui copiar os arquivos.' }
  $raiz = $Destino
  Ok "instalado em $Destino"
} else { Ok 'ja esta na pasta de instalacao' }
$exe = Join-Path $raiz 'DVD para Google Fotos.exe'
$ico = Join-Path $raiz 'assets\icone.ico'

# ---------- 2. motor (Node.js) ----------
Titulo '2/4  Motor do programa'
function Achar-Node {
  if (Test-Path (Join-Path $raiz 'runtime\node.exe')) { return $true }
  if ($env:DVD_SEM_NODE_SISTEMA) { return $false }   # so para testes
  if (Get-Command node.exe -ErrorAction SilentlyContinue) { return $true }
  foreach ($p in @("$env:ProgramFiles\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe")) { if (Test-Path $p) { return $true } }
  return $false
}
if (Achar-Node) { Ok 'pronto' }
else {
  Write-Host '    Baixando o motor do programa (cerca de 40 MB, so uma vez)...' -ForegroundColor Gray
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference = 'SilentlyContinue'
    $v = 'v26.13.0'
    $tmpN = Join-Path $env:TEMP 'node-dl'
    Limpar $tmpN
    New-Item -ItemType Directory -Force $tmpN | Out-Null
    Invoke-WebRequest "https://nodejs.org/dist/$v/node-$v-win-x64.zip" -OutFile "$tmpN\node.zip" -UseBasicParsing
    Expand-Archive "$tmpN\node.zip" -DestinationPath $tmpN -Force
    $nx = Get-ChildItem $tmpN -Recurse -Filter node.exe | Select-Object -First 1
    New-Item -ItemType Directory -Force (Join-Path $raiz 'runtime') | Out-Null
    Copy-Item $nx.FullName (Join-Path $raiz 'runtime\node.exe') -Force
    Limpar $tmpN
    Ok 'motor instalado'
  } catch {
    Aviso "Nao consegui baixar o motor ($($_.Exception.Message)). Instale o Node.js em https://nodejs.org e rode este instalador de novo."
  }
}

# ---------- 3. ffmpeg (so para DVD de video) ----------
Titulo '3/4  Conversor de video (ffmpeg)'
function Achar-Ffmpeg {
  if (Get-Command ffmpeg.exe -ErrorAction SilentlyContinue) { return $true }
  if (Test-Path (Join-Path $raiz 'bin\ffmpeg.exe')) { return $true }
  $pk = "$env:LOCALAPPDATA\Microsoft\WinGet\Packages"
  if ((Test-Path $pk) -and (Get-ChildItem $pk -Recurse -Filter ffmpeg.exe -ErrorAction SilentlyContinue | Select-Object -First 1)) { return $true }
  return $false
}
if (Achar-Ffmpeg) { Ok 'ja instalado' }
elseif ($Silencioso) { Aviso 'ignorado no modo silencioso' }
else {
  Write-Host '    Baixando o ffmpeg (cerca de 80 MB, so uma vez)...' -ForegroundColor Gray
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference = 'SilentlyContinue'
    $tmp = Join-Path $env:TEMP 'ffmpeg-dl'
    Limpar $tmp
    New-Item -ItemType Directory -Force $tmp | Out-Null
    Invoke-WebRequest 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' -OutFile "$tmp\ff.zip" -UseBasicParsing
    Expand-Archive "$tmp\ff.zip" -DestinationPath $tmp -Force
    $f = Get-ChildItem $tmp -Recurse -Filter ffmpeg.exe | Select-Object -First 1
    New-Item -ItemType Directory -Force (Join-Path $raiz 'bin') | Out-Null
    Copy-Item $f.FullName (Join-Path $raiz 'bin\ffmpeg.exe') -Force
    Limpar $tmp
    Ok 'ffmpeg instalado'
  } catch {
    Aviso 'Nao consegui baixar o ffmpeg. Fotos e videos comuns funcionam; so DVD de video fica de fora.'
  }
}

# ---------- 4. atalhos ----------
Titulo '4/4  Atalho na Area de Trabalho'
if (-not (Test-Path $exe)) { Aviso 'Compilando o programa...'; & (Join-Path $raiz 'scripts\compilar.ps1') | Out-Null }
if (-not $Pasta) { $Pasta = [Environment]::GetFolderPath('Desktop') }
New-Item -ItemType Directory -Force $Pasta | Out-Null
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path $Pasta 'DVD para Google Fotos.lnk'))
$lnk.TargetPath = $exe; $lnk.WorkingDirectory = $raiz; $lnk.IconLocation = $ico
$lnk.Description = 'Coloque o DVD e tudo vai para o Google Fotos'
$lnk.Save()
Ok "atalho criado em $Pasta"

$auto = $false
if (-not $Silencioso) {
  Write-Host ''
  Write-Host '    Assim voce e avisado de trocar o disco mesmo logo depois de ligar o computador.' -ForegroundColor Gray
  $r = Read-Host '    Abrir automaticamente ao ligar o computador? (S/N)'
  $auto = ($r -match '^[sSyY]')
}
if ($auto) {
  $l2 = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'DVD para Google Fotos.lnk'))
  $l2.TargetPath = $exe; $l2.WorkingDirectory = $raiz; $l2.IconLocation = $ico; $l2.Save()
  Ok 'vai abrir sozinho ao ligar'
}

Write-Host ''
Write-Host '  Pronto! Agora e so usar o atalho "DVD para Google Fotos" na Area de Trabalho.' -ForegroundColor Green
Write-Host '  Na primeira vez o painel pede para voce entrar com a conta Google.' -ForegroundColor Green
Write-Host ''
if (-not $Silencioso) { Start-Process $exe; Start-Sleep -Seconds 4 }
