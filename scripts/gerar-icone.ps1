# Gera assets\icone.ico (disco com degrade). Rode so se quiser trocar o visual.
Add-Type -AssemblyName System.Drawing
$raiz = Split-Path $PSScriptRoot -Parent
New-Item -ItemType Directory -Force (Join-Path $raiz 'assets') | Out-Null
$n = 256
$bmp = New-Object System.Drawing.Bitmap($n, $n)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.Clear([System.Drawing.Color]::Transparent)
$rect = New-Object System.Drawing.Rectangle(10, 10, 236, 236)
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.ColorTranslator]::FromHtml('#7cc4ff'), [System.Drawing.ColorTranslator]::FromHtml('#c58bff'), 45)
$g.FillEllipse($grad, $rect)
$brilho = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.Rectangle(40, 30, 180, 90)), [System.Drawing.Color]::FromArgb(110, 255, 255, 255), [System.Drawing.Color]::FromArgb(0, 255, 255, 255), 90)
$g.FillEllipse($brilho, 40, 30, 180, 90)
$g.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#0a0d17'))), 88, 88, 80, 80)
$g.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 255, 255, 255))), 112, 112, 32, 32)
$g.Dispose()
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$png = $ms.ToArray()
# ICO com uma imagem PNG de 256x256
$out = New-Object System.IO.MemoryStream
$w = New-Object System.IO.BinaryWriter($out)
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]1)
$w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0)
$w.Write([UInt16]1); $w.Write([UInt16]32); $w.Write([UInt32]$png.Length); $w.Write([UInt32]22)
$w.Write($png)
[System.IO.File]::WriteAllBytes((Join-Path $raiz 'assets\icone.ico'), $out.ToArray())
Write-Host 'Icone gerado em assets\icone.ico'
