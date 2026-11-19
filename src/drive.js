// Leitura e ejecao do drive optico (Windows, via PowerShell).
const { execFile } = require('child_process');

function ps(command, timeout = 15000) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
      { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(stdout.toString().trim()))
    );
  });
}

// Retorna os drives opticos com midia dentro: [{ letter, label, size, fs, serial }]
async function listDiscs() {
  const out = await ps(
    'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=5" | ' +
      'Select-Object DeviceID,VolumeName,Size,FileSystem,VolumeSerialNumber | ConvertTo-Json -Compress'
  );
  if (!out) return [];
  const parsed = JSON.parse(out);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr
    .filter((d) => d.Size !== null && d.Size !== undefined && d.FileSystem)
    .map((d) => ({
      letter: d.DeviceID,
      label: d.VolumeName || 'Disco sem nome',
      size: Number(d.Size) || 0,
      fs: d.FileSystem,
      serial: d.VolumeSerialNumber || '',
    }));
}

async function eject(letter) {
  await ps(
    `(New-Object -ComObject Shell.Application).Namespace(17).ParseName('${letter}').InvokeVerb('Eject')`
  );
}

module.exports = { listDiscs, eject };
