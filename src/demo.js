// Modo demonstracao: simula um disco, a leitura e o envio (sem Google, sem drive real).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let inserted = null;

function insert() {
  inserted = { letter: 'D:', label: 'FERIAS_PRAIA_2008', size: 4.2 * 1024 ** 3, fs: 'UDF', serial: 'DEMO-' + Date.now() };
}

const drive = {
  async listDiscs() { return inserted ? [inserted] : []; },
  async eject() { await sleep(700); inserted = null; },
};

async function scanDisc() {
  await sleep(1800);
  const jobs = [];
  let id = 0;
  for (let i = 1; i <= 24; i++) jobs.push({ id: ++id, kind: 'photo', name: `IMG_${String(1000 + i * 7)}.JPG`, size: (1.2 + (i % 5) * 0.4) * 1e6 });
  jobs.push({ id: ++id, kind: 'video', name: 'MOV0012.MPG', size: 38e6 });
  jobs.push({ id: ++id, kind: 'convert', name: 'DVD titulo 01', size: 320e6, isDvdTitle: true });
  jobs.push({ id: ++id, kind: 'photo', name: 'IMG_2040.JPG', size: 2.1e6 });
  return { jobs, summary: { photos: 25, videos: 1, titles: 1, ignored: 3, unreadable: 0, total: jobs.length } };
}

async function processJob(job, setProgress) {
  if (job.kind === 'convert') {
    for (let i = 1; i <= 20; i++) { await sleep(180); setProgress('converting', i / 20); }
  }
  const steps = job.kind === 'photo' ? 6 : 16;
  for (let i = 1; i <= steps; i++) { await sleep(job.kind === 'photo' ? 90 : 150); setProgress('uploading', i / steps); }
  if (job.name === 'IMG_1049.JPG') throw new Error('Arquivo ilegivel no disco (simulado)');
}

module.exports = { drive, scanDisc, processJob, insert };
