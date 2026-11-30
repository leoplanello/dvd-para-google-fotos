// Varre o disco e monta a lista de trabalhos (fotos, videos, titulos de DVD).
const fs = require('fs');
const path = require('path');

const PHOTO = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.heif', '.bmp', '.tif', '.tiff', '.dng', '.cr2', '.nef', '.arw', '.orf', '.rw2']);
const VIDEO = new Set(['.mp4', '.m4v', '.mov', '.avi', '.mpg', '.mpeg', '.wmv', '.3gp', '.mkv', '.mts', '.m2ts', '.webm', '.mod', '.tod']);
const SKIP_DIRS = new Set(['$recycle.bin', 'system volume information', 'audio_ts', 'menu', 'menus', 'thumbs', '.thumbnails']);
// pastas onde so entram os titulos do DVD; qualquer outra coisa dentro delas (menus, imagens) e ignorada
const DVD_DIR = 'video_ts';

const MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
  '.heic': 'image/heic', '.heif': 'image/heif', '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff',
  '.dng': 'image/x-adobe-dng', '.cr2': 'image/x-canon-cr2', '.nef': 'image/x-nikon-nef', '.arw': 'image/x-sony-arw',
  '.orf': 'image/x-olympus-orf', '.rw2': 'image/x-panasonic-rw2',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.avi': 'video/x-msvideo', '.mpg': 'video/mpeg',
  '.mpeg': 'video/mpeg', '.wmv': 'video/x-ms-wmv', '.3gp': 'video/3gpp', '.mkv': 'video/x-matroska',
  '.mts': 'video/mp2t', '.m2ts': 'video/mp2t', '.webm': 'video/webm', '.mod': 'video/mpeg', '.tod': 'video/mpeg',
};

const MIN_TITLE_BYTES = 4 * 1024 * 1024; // sem ffmpeg para medir: ignora titulos menores que 4 MB
const MIN_TITLE_SECONDS = 25;            // titulo de DVD com menos que isso e menu em loop, nao video
const MIN_PHOTO_BYTES = 30 * 1024;       // fotos menores que isso sao icones e fundos de menu
const inDvdDir = (dir) => path.basename(dir).toLowerCase() === DVD_DIR;

async function walk(dir, files, stats) {
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    stats.unreadable++;
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
      await walk(full, files, stats);
    } else if (e.isFile()) {
      let size = 0;
      try { size = (await fs.promises.stat(full)).size; } catch { stats.unreadable++; continue; }
      files.push({ full, name: e.name, dir, size, ext: path.extname(e.name).toLowerCase() });
    }
  }
}

async function scanDisc(root, opts = {}) {
  const files = [];
  const stats = { unreadable: 0 };
  await walk(root, files, stats);

  const jobs = [];
  const vobGroups = new Map();
  let ignored = 0;
  let id = 0;

  for (const f of files) {
    if (f.size === 0) { ignored++; continue; }
    if (f.ext === '.vob') {
      const m = /^VTS_(\d\d)_(\d+)\.VOB$/i.exec(f.name);
      if (m) {
        // VTS_xx_0.VOB e o menu do titulo: ignorado
        if (Number(m[2]) < 1) { ignored++; continue; }
        const key = `${f.dir}|${m[1]}`;
        if (!vobGroups.has(key)) vobGroups.set(key, { dir: f.dir, num: m[1], parts: [] });
        vobGroups.get(key).parts.push({ n: Number(m[2]), full: f.full, size: f.size });
      } else if (inDvdDir(f.dir) || f.size < MIN_TITLE_BYTES) {
        ignored++; // VIDEO_TS.VOB (menu principal) e qualquer outro VOB solto dentro de VIDEO_TS
      } else {
        jobs.push({ id: ++id, kind: 'convert', name: f.name, parts: [f.full], size: f.size });
      }
    } else if (inDvdDir(f.dir)) {
      ignored++; // .IFO, .BUP, imagens e o resto de VIDEO_TS nao sao fotos nem videos do usuario
    } else if (PHOTO.has(f.ext)) {
      if (f.size < MIN_PHOTO_BYTES) { ignored++; continue; }
      jobs.push({ id: ++id, kind: 'photo', name: f.name, file: f.full, size: f.size, mime: MIME[f.ext] });
    } else if (VIDEO.has(f.ext)) {
      jobs.push({ id: ++id, kind: 'video', name: f.name, file: f.full, size: f.size, mime: MIME[f.ext] });
    } else {
      ignored++;
    }
  }

  for (const g of vobGroups.values()) {
    g.parts.sort((a, b) => a.n - b.n);
    const size = g.parts.reduce((s, p) => s + p.size, 0);
    if (size < MIN_TITLE_BYTES) { ignored++; continue; }
    // titulo de um arquivo so (menos de ~1 GB) pode ser menu em loop: confere a duracao
    if (g.parts.length === 1 && opts.probeDuration) {
      let dur = null;
      try { dur = await opts.probeDuration(g.parts[0].full); } catch { /* sem duracao: mantem */ }
      if (dur !== null && dur < MIN_TITLE_SECONDS) { ignored++; continue; }
    }
    jobs.push({ id: ++id, kind: 'convert', name: `DVD titulo ${g.num}`, parts: g.parts.map((p) => p.full), size, isDvdTitle: true });
  }

  const photos = jobs.filter((j) => j.kind === 'photo').length;
  const videos = jobs.filter((j) => j.kind === 'video').length;
  const titles = jobs.filter((j) => j.kind === 'convert').length;
  return { jobs, summary: { photos, videos, titles, ignored, unreadable: stats.unreadable, total: jobs.length } };
}

module.exports = { scanDisc };
