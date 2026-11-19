param(
  [string]$Titulo = 'Pronto!',
  [string]$Mensagem = '',
  [ValidateSet('ok','aviso','erro')][string]$Tipo = 'ok',
  [int]$Segundos = 600,
  [string]$Captura = ''   # uso interno: salva um PNG do pop-up (para testes) e fecha
)
# Pop-up no canto da tela, sempre por cima, sem roubar o foco de quem esta digitando.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System;
using System.Windows.Forms;
public class PopupForm : Form {
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams {
    get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x00000008 | 0x00000080; return p; }
  }
}
"@
[System.Windows.Forms.Application]::EnableVisualStyles()

$cor = switch ($Tipo) { 'ok' { '#4ade80' } 'aviso' { '#fbbf24' } 'erro' { '#fb7185' } }
$icone = switch ($Tipo) { 'ok' { [string][char]0x2713 } 'aviso' { '!' } 'erro' { [string][char]0x2715 } }
$accent = [System.Drawing.ColorTranslator]::FromHtml($cor)

$f = New-Object PopupForm
$f.FormBorderStyle = 'None'
$f.StartPosition = 'Manual'
$f.ShowInTaskbar = $false
$f.TopMost = $true
$f.Size = New-Object System.Drawing.Size(440, 156)
$f.BackColor = [System.Drawing.ColorTranslator]::FromHtml('#121728')
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$f.Location = New-Object System.Drawing.Point(($area.Right - $f.Width - 18), ($area.Bottom - $f.Height - 18))

# cantos arredondados
$gp = New-Object System.Drawing.Drawing2D.GraphicsPath
$r = 22
$gp.AddArc(0, 0, $r, $r, 180, 90); $gp.AddArc($f.Width - $r, 0, $r, $r, 270, 90)
$gp.AddArc($f.Width - $r, $f.Height - $r, $r, $r, 0, 90); $gp.AddArc(0, $f.Height - $r, $r, $r, 90, 90)
$gp.CloseFigure(); $f.Region = New-Object System.Drawing.Region($gp)

$bar = New-Object System.Windows.Forms.Panel
$bar.Location = '0,0'; $bar.Size = '8,156'; $bar.BackColor = $accent; $f.Controls.Add($bar)

$ic = New-Object System.Windows.Forms.Label
$ic.Text = $icone; $ic.ForeColor = $accent
$ic.Font = New-Object System.Drawing.Font('Segoe UI', 34, [System.Drawing.FontStyle]::Bold)
$ic.Location = '26,38'; $ic.Size = '70,76'; $ic.TextAlign = 'MiddleCenter'; $f.Controls.Add($ic)

$t = New-Object System.Windows.Forms.Label
$t.Text = $Titulo; $t.ForeColor = [System.Drawing.Color]::White
$t.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 16)
$t.Location = '104,18'; $t.Size = '320,34'; $f.Controls.Add($t)

$m = New-Object System.Windows.Forms.Label
$m.Text = $Mensagem; $m.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#aab3c8')
$m.Font = New-Object System.Drawing.Font('Segoe UI', 10.5)
$m.Location = '106,56'; $m.Size = '316,86'; $f.Controls.Add($m)

$b = New-Object System.Windows.Forms.Label
$b.Text = [string][char]0x2715; $b.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#6b7490')
$b.Font = New-Object System.Drawing.Font('Segoe UI', 11)
$b.Location = '408,6'; $b.Size = '26,24'; $b.Cursor = 'Hand'
$b.Add_Click({ $f.Close() }); $f.Controls.Add($b)
$f.Add_Click({ $f.Close() }); $t.Add_Click({ $f.Close() }); $m.Add_Click({ $f.Close() }); $ic.Add_Click({ $f.Close() })

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = [Math]::Max(5, $Segundos) * 1000
$timer.Add_Tick({ $f.Close() }); $timer.Start()

# som de aviso
try {
  if ($Tipo -eq 'ok') { [System.Media.SystemSounds]::Asterisk.Play() } else { [System.Media.SystemSounds]::Exclamation.Play() }
} catch { }

$f.Add_Shown({
  $f.TopMost = $true
  if ($Captura) {
    $script:tc = New-Object System.Windows.Forms.Timer; $script:tc.Interval = 600
    $script:tc.Add_Tick({ $script:tc.Stop(); $bm = New-Object System.Drawing.Bitmap($f.Width, $f.Height); $f.DrawToBitmap($bm, (New-Object System.Drawing.Rectangle(0, 0, $f.Width, $f.Height))); $bm.Save($Captura); $f.Close() })
    $script:tc.Start()
  }
})
[System.Windows.Forms.Application]::Run($f)

