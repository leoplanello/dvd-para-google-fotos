// Miniaturas em memoria (nada e gravado no computador) e conversao de fotos "exoticas" para exibir no painel.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SAFE_IMG = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp']);
let running = 0;
const waiters = [];

async function slot() {
  if (running >= 2) await new Promise((r) => waiters.push(r));
  running++;
}
function release() {
  running--;
  const next = waiters.shift();
  if (next) next();
}

function ffmpegJpeg(ffmpeg, args, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const p = spawn(ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    const timer = setTimeout(() => { try { p.kill(); } catch { /* ok */ } }, timeoutMs);
    p.stdout.on('data', (d) => chunks.push(d));
    p.on('error', () => { clearTimeout(timer); resolve(null); });
    p.on('close', () => { clearTimeout(timer); const b = Buffer.concat(chunks); resolve(b.length > 200 ? b : null); });
  });
}

const scaleArgs = (w) => ['-vf', `scale='min(${w},iw)':-2`, '-frames:v', '1', '-q:v', '5', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'];

// Retorna { type, buf } ou null.
async function makeThumb(ffmpeg, job) {
  await slot();
  try {
    if (job.kind === 'photo') {
      if (ffmpeg) {
        const b = await ffmpegJpeg(ffmpeg, ['-v', 'error', '-i', job.file, ...scaleArgs(320)]);
        if (b) return { type: 'image/jpeg', buf: b };
      }
      // sem ffmpeg: usa o proprio arquivo se for pequeno e o navegador abrir
      const ext = path.extname(job.file).toLowerCase();
      if (SAFE_IMG.has(ext) && job.size <= 400 * 1024) {
        return { type: job.mime, buf: fs.readFileSync(job.file) };
      }
      return null;
    }
    if (!ffmpeg) return null;
    const src = job.kind === 'convert' ? (job.parts && job.parts[0]) : job.file;
    if (!src) return null;
    for (const ss of ['3', '0']) {
      const b = await ffmpegJpeg(ffmpeg, ['-v', 'error', '-ss', ss, '-i', src, ...scaleArgs(320)], 30000);
      if (b) return { type: 'image/jpeg', buf: b };
    }
    return null;
  } catch {
    return null;
  } finally {
    release();
  }
}

// Foto grande para o visualizador (formatos que o navegador nao abre, como HEIC/TIFF/RAW).
function fullJpeg(ffmpeg, file) {
  if (!ffmpeg) return Promise.resolve(null);
  return ffmpegJpeg(ffmpeg, ['-v', 'error', '-i', file, ...scaleArgs(1800)], 40000);
}

const BROWSER_PHOTO = SAFE_IMG;
const BROWSER_VIDEO = new Set(['.mp4', '.m4v', '.mov', '.webm']);
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/mp4', '.webm': 'video/webm' };

module.exports = { makeThumb, fullJpeg, BROWSER_PHOTO, BROWSER_VIDEO, VIDEO_TYPES };
