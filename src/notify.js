// Pop-up no desktop (canto da tela, sempre por cima) para avisar mesmo se o painel estiver escondido.
const { spawn } = require('child_process');
const path = require('path');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'popup.ps1');
let current = null;

function close() {
  if (current) {
    try { current.kill(); } catch { /* ja fechou */ }
    current = null;
  }
}

function popup({ title, message = '', kind = 'ok', seconds = 600 }) {
  if (process.env.SEM_POPUP === '1') return;
  close();
  try {
    const p = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
      '-File', SCRIPT, '-Titulo', title, '-Mensagem', message, '-Tipo', kind, '-Segundos', String(seconds),
    ], { windowsHide: true, stdio: 'ignore' });
    p.on('exit', () => { if (current === p) current = null; });
    p.on('error', () => { /* sem PowerShell: ignora */ });
    current = p;
  } catch { /* ignora */ }
}

module.exports = { popup, close };
