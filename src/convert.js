// Converte VOB (DVD) para MP4 usando ffmpeg. O MP4 vai para uma pasta temporaria
// e e apagado logo depois do envio. Nada fica guardado no computador.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function findFfmpeg() {
  const local = path.join(__dirname, '..', 'bin', 'ffmpeg.exe');
  if (process.env.FFMPEG && fs.existsSync(process.env.FFMPEG)) return process.env.FFMPEG;
  if (fs.existsSync(local)) return local;
  // instalado pelo winget (o PATH so atualiza depois de reabrir a sessao)
  try {
    const pk = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
    for (const d of fs.readdirSync(pk).filter((n) => /ffmpeg/i.test(n))) {
      const root = path.join(pk, d);
      for (const sub of fs.readdirSync(root)) {
        const exe = path.join(root, sub, 'bin', 'ffmpeg.exe');
        if (fs.existsSync(exe)) return exe;
      }
    }
  } catch { /* sem winget */ }
  const r = spawnSync('ffmpeg', ['-version'], { windowsHide: true });
  return r.status === 0 ? 'ffmpeg' : null;
}

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dvd-fotos-'));
}

function parseTime(s) {
  const m = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

// Duracao em segundos (le o cabecalho com ffmpeg -i; nao precisa de ffprobe). null se nao der.
function probeDuration(ffmpeg, file) {
  return new Promise((resolve) => {
    let err = '';
    const p = spawn(ffmpeg, ['-hide_banner', '-analyzeduration', '20M', '-probesize', '20M', '-i', file], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => { try { p.kill(); } catch { /* ok */ } }, 20000);
    p.stderr.on('data', (d) => { err = (err + d).slice(-6000); });
    p.on('error', () => { clearTimeout(timer); resolve(null); });
    p.on('close', () => {
      clearTimeout(timer);
      const m = /Duration:\s*([\d:.]+)/.exec(err);
      resolve(m ? parseTime(m[1]) : null);
    });
  });
}

// parts: lista de arquivos VOB/MPG. onProgress(0..1)
function convertToMp4(ffmpeg, parts, outFile, onProgress) {
  return new Promise((resolve, reject) => {
    const input = parts.length > 1 ? 'concat:' + parts.join('|') : parts[0];
    const args = [
      '-y', '-hide_banner', '-nostdin', '-analyzeduration', '100M', '-probesize', '100M', '-i', input,
      '-map', '0:v:0', '-map', '0:a?',
      '-vf', 'yadif',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k',
      '-movflags', '+faststart', outFile,
    ];
    const p = spawn(ffmpeg, args, { windowsHide: true });
    let duration = null;
    let tail = '';
    p.stderr.on('data', (d) => {
      const s = d.toString();
      tail = (tail + s).slice(-1500);
      if (duration === null) {
        const m = /Duration:\s*([\d:.]+)/.exec(s);
        if (m) duration = parseTime(m[1]);
      }
      const t = /time=([\d:.]+)/.exec(s);
      if (t && duration) {
        const cur = parseTime(t[1]);
        if (cur !== null) onProgress(Math.min(0.99, cur / duration));
      }
    });
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0 && fs.existsSync(outFile) && fs.statSync(outFile).size > 0) resolve();
      else reject(new Error('ffmpeg falhou (' + code + '): ' + tail.split('\n').slice(-3).join(' ').trim()));
    });
  });
}

module.exports = { findFfmpeg, makeTempDir, convertToMp4, probeDuration };
