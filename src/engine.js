// Cerebro do painel: vigia o drive, le o disco, converte, envia e ejeta.
const EventEmitter = require('events');
const fs = require('fs');
const path = require('path');
const realDrive = require('./drive');
const { scanDisc: realScan } = require('./scan');
const convert = require('./convert');
const google = require('./google');
const demo = require('./demo');
const notify = require('./notify');
const thumbsLib = require('./thumbs');

const DATA = path.join(__dirname, '..', 'data');
const HISTORY_FILE = path.join(DATA, 'history.json');
const POOL = 3;

function loadHistory() {
  try { return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8')); } catch { return []; }
}
function saveHistory(h) {
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(HISTORY_FILE, JSON.stringify(h.slice(0, 200), null, 1)); } catch { /* ignora */ }
}

class Engine extends EventEmitter {
  constructor({ demoMode = false } = {}) {
    super();
    this.demoMode = demoMode;
    this.drive = demoMode ? demo.drive : realDrive;
    this.ffmpeg = demoMode ? 'demo' : convert.findFfmpeg();
    this.history = demoMode ? [] : loadHistory(); // demo nao mexe no historico real
    this.jobs = new Map();
    this.items = [];            // galeria do disco atual: { id, kind, name, size, status, err }
    this.itemMap = new Map();
    this.itemsRev = 0;
    this.thumbs = new Map();    // id -> { type, buf } (so em memoria)
    this.discPresent = false;
    this.polling = false;
    this.runId = 0;
    this.s = {
      phase: 'idle', disc: null, scan: null, totals: null, progress: 0, active: [], recent: [],
      summary: null, message: '', eta: null, duplicateOf: null,
    };
    this.lastKey = null;
    this._emitTimer = null;
  }

  get state() {
    const g = this.demoMode ? { hasCredentials: true, connected: true } : google.status();
    return {
      ...this.s, google: g, demo: this.demoMode, ffmpeg: !!this.ffmpeg,
      itemsRev: this.itemsRev, discPresent: this.discPresent,
      history: this.history.slice(0, 8),
      sessionTotals: this.history.reduce((a, h) => ({ ok: a.ok + h.ok, failed: a.failed + h.failed, discs: a.discs + 1 }), { ok: 0, failed: 0, discs: 0 }),
    };
  }

  change() {
    if (this._emitTimer) return;
    this._emitTimer = setTimeout(() => { this._emitTimer = null; this.emit('change'); }, 200);
  }

  start() {
    const loop = async () => { await this.tick(); setTimeout(loop, this.demoMode ? 700 : 2500); };
    loop();
  }

  async tick() {
    if (this.polling) return;
    this.polling = true;
    try {
      const discs = await this.drive.listDiscs();
      let disc = discs[0] || null;
      // Durante a leitura pesada o Windows as vezes nao responde a consulta do drive.
      // So considera o disco retirado se o drive some por varias leituras seguidas
      // E a letra do drive nao abre mais. Antes, uma unica falha cancelava tudo.
      if (!disc && (this.s.phase === 'working' || this.s.phase === 'scanning' || this.s.phase === 'duplicate') && this.s.disc && !this.demoMode) {
        let still = false;
        try { still = fs.existsSync(this.s.disc.letter + '\\'); } catch { still = false; }
        this.missing = (this.missing || 0) + 1;
        if (still || this.missing < 6) disc = this.s.disc;
      } else if (disc) {
        this.missing = 0;
      }
      if (this.discPresent !== !!disc) { this.discPresent = !!disc; this.change(); }
      const phase = this.s.phase;
      if (!disc) {
        if (phase === 'working' || phase === 'scanning') {
          this.runId++; // aborta a rodada em andamento
          this.s.phase = 'error';
          this.s.message = 'O disco foi retirado antes de terminar.';
          notify.popup({ title: 'Disco retirado antes do fim', message: 'Coloque o disco de novo para enviar o que faltou.', kind: 'erro' });
        } else if (phase === 'done' && Date.now() - this.doneAt < (this.demoMode ? 7000 : 20000)) {
          // mantem o aviso "Pronto, retire o disco" na tela por um tempo
          this.lastKey = null;
          return;
        } else if (phase !== 'idle') {
          this.s = { ...this.s, phase: 'idle', disc: null, scan: null, totals: null, progress: 0, active: [], message: '', duplicateOf: null };
        }
        this.lastKey = null;
        this.change();
        return;
      }
      const key = `${disc.label}|${disc.size}|${disc.serial}`;
      if (phase === 'error' && this.lastKey !== key) { this.s.phase = 'idle'; }
      if (phase === 'done' && this.lastKey !== key) { this.s.phase = 'idle'; } // novo disco inserido
      if (this.s.phase === 'idle' && this.lastKey !== key) {
        const connected = this.demoMode || google.status().connected;
        if (!connected) {
          if (this.authKey !== key) {
            this.authKey = key;
            notify.popup({ title: 'Falta conectar ao Google', message: 'Abra o painel DVD para Google Fotos e faça o login para começar.', kind: 'aviso' });
          }
          this.s.disc = disc; this.change(); return;
        }
        this.lastKey = key;
        this.run(disc, key);
      }
    } catch (e) {
      this.s.message = 'Erro ao ler o drive: ' + e.message;
      this.change();
    } finally {
      this.polling = false;
    }
  }

  async run(disc, key) {
    const id = ++this.runId;
    const alive = () => this.runId === id;
    notify.close();
    this.s = { ...this.s, phase: 'scanning', disc, scan: null, totals: null, progress: 0, active: [], recent: [], summary: null, message: '', duplicateOf: null };
    this.change();

    let result;
    try {
      result = this.demoMode ? await demo.scanDisc() : await realScan(disc.letter + '\\', { probeDuration: this.ffmpeg ? (f) => convert.probeDuration(this.ffmpeg, f) : null });
    } catch (e) {
      if (alive()) {
        this.s.phase = 'error'; this.s.message = 'Nao consegui ler o disco: ' + e.message; this.change();
        notify.popup({ title: 'Não consegui ler o disco', message: 'Troque o disco ou limpe-o e tente de novo.', kind: 'erro' });
      }
      return;
    }
    if (!alive()) return;
    this.jobs = new Map(result.jobs.map((j) => [j.id, j]));
    this.thumbs.clear();
    this.items = result.jobs.map((j) => ({ id: j.id, kind: j.kind, name: j.name, size: j.size, status: 'pending', err: null }));
    this.itemMap = new Map(this.items.map((it) => [it.id, it]));
    this.itemsRev++;
    this.s.scan = result.summary;

    const seen = this.history.find((h) => h.key === key && h.ok > 0);
    if (seen && !this.demoMode) {
      this.s.phase = 'duplicate';
      this.s.duplicateOf = { when: seen.when, ok: seen.ok };
      this.pending = { disc, key, result, id };
      this.change();
      notify.popup({ title: 'Esse disco já foi enviado', message: 'Abra o painel para decidir: enviar de novo ou retirar o disco.', kind: 'aviso' });
      return;
    }
    await this.work(disc, key, result, id);
  }

  async continueAnyway() {
    if (this.s.phase !== 'duplicate' || !this.pending) return;
    const { disc, key, result, id } = this.pending;
    this.pending = null;
    await this.work(disc, key, result, id);
  }

  async work(disc, key, result, id) {
    const alive = () => this.runId === id;
    const jobs = result.jobs;
    const bytesTotal = jobs.reduce((s, j) => s + Math.max(1, j.size), 0);
    let doneBytes = 0, ok = 0, failed = 0, authLost = false;
    const started = Date.now();
    const active = new Map();

    this.s.phase = 'working';
    this.s.totals = { count: jobs.length, done: 0, failed: 0, bytesTotal };
    this.change();

    const refresh = () => {
      let partial = 0;
      for (const a of active.values()) partial += a.frac * Math.max(1, a.size);
      const p = jobs.length ? Math.min(1, (doneBytes + partial) / bytesTotal) : 1;
      this.s.progress = p;
      this.s.active = [...active.values()].map((a) => ({ id: a.id, name: a.name, kind: a.kind, step: a.step, pct: a.frac, size: a.size }));
      this.s.totals = { count: jobs.length, done: ok, failed, bytesTotal };
      const el = (Date.now() - started) / 1000;
      this.s.eta = p > 0.04 && el > 8 ? Math.round(el / p - el) : null;
      this.change();
    };

    const pushRecent = (job, okFlag, err) => {
      this.s.recent.unshift({ id: job.id, name: job.name, kind: job.kind, ok: okFlag, err: err || null });
      this.s.recent = this.s.recent.slice(0, 40);
    };

    const runJob = async (job) => {
      const a = { id: job.id, name: job.name, kind: job.kind, size: job.size, step: 'uploading', frac: 0 };
      await this.makeThumb(job);
      if (!alive()) return;
      this.setItem(job.id, 'active');
      active.set(job.id, a);
      const setProgress = (step, p) => {
        a.step = step;
        if (job.kind === 'convert') a.frac = step === 'converting' ? p * 0.7 : 0.7 + p * 0.3;
        else a.frac = p;
        refresh();
      };
      refresh();
      try {
        if (this.demoMode) await demo.processJob(job, setProgress);
        else await this.processReal(job, disc, setProgress);
        ok++; pushRecent(job, true); this.setItem(job.id, 'ok');
      } catch (e) {
        if (e.code === 'AUTH' && e.fatal) authLost = true;
        failed++; pushRecent(job, false, e.message); this.setItem(job.id, 'fail', e.message);
      } finally {
        active.delete(job.id);
        doneBytes += Math.max(1, job.size);
        refresh();
      }
    };

    // fotos e videos diretos: ate 3 ao mesmo tempo. Conversoes de DVD: uma por vez.
    const direct = jobs.filter((j) => j.kind !== 'convert');
    const conv = jobs.filter((j) => j.kind === 'convert');
    let i = 0;
    const worker = async () => { while (alive() && !authLost && i < direct.length) await runJob(direct[i++]); };
    await Promise.all(Array.from({ length: POOL }, worker));
    for (const j of conv) { if (!alive() || authLost) break; await runJob(j); }
    if (!alive()) return;
    if (authLost) {
      this.s.phase = 'error'; this.s.progress = 0; this.s.active = []; this.s.eta = null;
      this.s.message = 'O login do Google venceu. Clique em "Entrar com o Google" no painel e coloque o disco de novo.';
      this.change();
      notify.popup({ title: 'Login do Google venceu', message: 'Abra o painel, entre com o Google de novo e recoloque o disco.', kind: 'erro' });
      return;
    }

    const seconds = Math.round((Date.now() - started) / 1000);
    this.s.summary = { ok, failed, seconds, total: jobs.length, label: disc.label };
    this.s.progress = 1; this.s.active = []; this.s.eta = null;
    this.history.unshift({ key, label: disc.label, when: new Date().toISOString(), ok, failed, seconds });
    if (!this.demoMode) saveHistory(this.history);
    this.s.phase = 'done';
    this.doneAt = Date.now();
    this.s.message = jobs.length === 0 ? 'Nenhuma foto ou video neste disco.' : '';
    this.change();
    const label = disc.label;
    notify.popup(jobs.length === 0
      ? { title: 'Disco sem fotos nem vídeos', message: `${label} não tinha nada para enviar. Pode trocar o disco.`, kind: 'aviso' }
      : failed
        ? { title: 'Terminou, troque o disco', message: `${label}: ${ok} enviados e ${failed} com falha. Veja os detalhes no painel.`, kind: 'aviso' }
        : { title: 'Pronto! Troque o disco', message: `${label}: ${ok} arquivos enviados ao Google Fotos. Retire o disco e coloque o próximo.`, kind: 'ok' });
    try { await this.drive.eject(disc.letter); }
    catch (e) { this.s.message = 'Nao consegui ejetar sozinho. Aperte o botao do leitor.'; this.change(); }
  }

  async processReal(job, disc, setProgress) {
    const google = require('./google');
    if (job.kind === 'convert') {
      if (!this.ffmpeg) throw new Error('ffmpeg nao instalado: nao da para converter DVD de video.');
      const tmp = convert.makeTempDir();
      try {
        const safe = (disc.label + ' - ' + job.name).replace(/[^\w .-]/g, '_');
        const out = path.join(tmp, safe + '.mp4');
        await convert.convertToMp4(this.ffmpeg, job.parts, out, (p) => setProgress('converting', p));
        const size = fs.statSync(out).size;
        setProgress('uploading', 0);
        await google.uploadToPhotos(out, size, 'video/mp4', safe + '.mp4', (p) => setProgress('uploading', p));
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    } else {
      await google.uploadToPhotos(job.file, job.size, job.mime, job.name, (p) => setProgress('uploading', p));
    }
  }

  forceEject() {
    const d = this.s.disc;
    if (d) this.drive.eject(d.letter).catch(() => {});
  }

  setItem(id, status, err) {
    const it = this.itemMap.get(id);
    if (!it) return;
    it.status = status; it.err = err || null;
    this.emit('item', { id, status, err: it.err });
  }

  async makeThumb(job) {
    if (this.thumbs.has(job.id)) return;
    if (this.demoMode) {
      const h = (job.id * 47) % 360;
      const play = job.kind !== 'photo' ? '<polygon points="170,110 170,190 235,150" fill="rgba(255,255,255,.85)"/>' : '';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},70%,55%)"/><stop offset="1" stop-color="hsl(${(h + 60) % 360},70%,28%)"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="${90 + (job.id * 37) % 220}" cy="110" r="48" fill="rgba(255,255,255,.22)"/><rect x="0" y="210" width="400" height="90" fill="rgba(0,0,0,.18)"/>${play}</svg>`;
      this.thumbs.set(job.id, { type: 'image/svg+xml', buf: Buffer.from(svg) });
      return;
    }
    const t = await thumbsLib.makeThumb(this.ffmpeg, job);
    if (t) this.thumbs.set(job.id, t);
  }

  // Arquivo do disco para o visualizador. Retorna { kind: 'file'|'jpeg'|'none', ... }
  mediaFor(id) {
    const j = this.jobs.get(id);
    if (!j) return null;
    if (this.demoMode) return j.kind === 'photo' ? { kind: 'thumb', id } : null;
    if (j.kind === 'photo') {
      const ext = path.extname(j.file).toLowerCase();
      return thumbsLib.BROWSER_PHOTO.has(ext) ? { kind: 'file', file: j.file, type: j.mime } : { kind: 'jpeg', file: j.file };
    }
    if (j.kind === 'video') {
      const ext = path.extname(j.file).toLowerCase();
      return thumbsLib.BROWSER_VIDEO.has(ext) ? { kind: 'file', file: j.file, type: thumbsLib.VIDEO_TYPES[ext] } : null;
    }
    return null;
  }

  fullJpeg(file) { return thumbsLib.fullJpeg(this.ffmpeg, file); }
}

module.exports = { Engine };

