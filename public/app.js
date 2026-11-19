const $ = (id) => document.getElementById(id);
const C = 2 * Math.PI * 140; // circunferencia do anel
let soundOn = true;
try { soundOn = localStorage.getItem('sound') !== 'off'; } catch { /* sem storage */ }
let lastPhase = null, lastPhoto = null, audio = null;

const fmtBytes = (b) => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : Math.round(b / 1e3) + ' KB';
const fmtTime = (s) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = { photo: '🖼️', video: '🎞️', convert: '📀' };

function chime() {
  if (!soundOn) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    [659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.18;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.75);
    });
  } catch { /* sem audio */ }
}

function setActions(list) {
  const el = $('actions');
  el.innerHTML = '';
  for (const a of list) {
    const b = document.createElement(a.href ? 'a' : 'button');
    b.className = 'btn' + (a.primary ? ' primary' : '');
    b.textContent = a.label;
    if (a.href) b.href = a.href; else b.onclick = a.onclick;
    el.appendChild(b);
  }
}
const post = (u) => fetch(u, { method: 'POST' });

function render(s) {
  const connected = s.google.connected;
  document.body.dataset.phase = s.phase;

  $('chipGoogle').className = 'chip' + (connected ? ' on' : '');
  $('chipGoogle').lastElementChild.textContent = connected ? (s.demo ? 'Demonstração' : 'Google conectado') : 'Google desconectado';
  const t = s.sessionTotals;
  $('chipTotals').textContent = `${t.discs} ${t.discs === 1 ? 'disco' : 'discos'} · ${t.ok} arquivos`;

  // login
  $('auth').hidden = connected;
  if (!connected) {
    const hasCred = s.google.hasCredentials;
    $('wzCred').hidden = hasCred;
    $('wzLogin').hidden = !hasCred;
    $('wz1').className = hasCred ? 'ok' : 'on';
    $('wz2').className = hasCred ? 'on' : '';
  }

  // disco
  const d = s.disc;
  $('discName').textContent = d ? d.label : '';
  $('discMeta').textContent = d ? `Unidade ${d.letter} · ${fmtBytes(d.size)}` : 'Nenhum disco no leitor';

  // cards
  const sc = s.scan;
  $('cPhotos').textContent = sc ? sc.photos : 0;
  $('cVideos').textContent = sc ? sc.videos + sc.titles : 0;
  $('cOk').textContent = s.totals ? s.totals.done : 0;
  const bad = s.totals ? s.totals.failed : 0;
  $('cBad').textContent = bad;
  $('cBad').closest('.card').classList.toggle('zero', bad === 0);

  // anel e barra
  const p = s.progress || 0;
  $('ringFg').style.strokeDashoffset = String(880 * (1 - (s.phase === 'done' ? 1 : p)));
  $('pct').textContent = Math.floor(p * 100) + '%';
  $('bar').style.width = (p * 100).toFixed(1) + '%';
  $('barLeft').textContent = s.totals && s.phase === 'working' ? `${s.totals.done + s.totals.failed} de ${s.totals.count} arquivos` : '';
  $('barRight').textContent = s.eta ? `faltam cerca de ${fmtTime(s.eta)}` : '';

  // previa no centro do disco
  const act = s.active.find((a) => a.kind === 'photo');
  const photo = $('discPhoto');
  if (act && s.phase === 'working') {
    if (lastPhoto !== act.id) { photo.style.backgroundImage = `url(/api/thumb?id=${act.id})`; lastPhoto = act.id; }
    photo.classList.add('on');
  } else { photo.classList.remove('on'); lastPhoto = null; }

  // passos
  const step = { idle: 0, scanning: 1, duplicate: 1, working: 2, done: 4, error: 0 }[s.phase];
  document.querySelectorAll('#steps li').forEach((li, i) => {
    li.className = step > i + 1 || (s.phase === 'done' && i < 2) ? 'ok' : step === i + 1 ? 'on' : '';
  });
  if (s.phase === 'done') document.querySelector('#steps li[data-s=done]').className = 'on';

  // lista ativa e feed
  discPresent = s.discPresent;
  if (s.itemsRev !== itemsRev) { itemsRev = s.itemsRev; loadItems(); }
  s.active.forEach((a) => {
    const t = tiles.get(a.id);
    if (t) t.querySelector('.pg i').style.width = (a.pct * 100).toFixed(0) + '%';
  });

  // historico
  $('hist').innerHTML = (s.history.length ? '<span class="lbl">Últimos discos</span>' : '') + s.history.map((h) =>
    `<div class="h-item"><b>${esc(h.label)}</b><span>${h.ok} enviados</span>${h.failed ? ` <span class="f">· ${h.failed} falhas</span>` : ''}</div>`).join('');

  // texto principal e botoes
  let title, sub, actions = [];
  switch (s.phase) {
    case 'scanning': title = 'Lendo o disco…'; sub = 'Procurando fotos e vídeos. Não precisa fazer nada.'; break;
    case 'working':
      title = 'Enviando para o Google Fotos';
      sub = s.active.some((a) => a.step === 'converting') ? 'Convertendo o DVD em vídeo e enviando. Isso pode levar um tempo.' : 'Tudo que está no disco está indo direto para o Google Fotos.';
      break;
    case 'duplicate':
      title = 'Esse disco já foi enviado';
      sub = `Enviado em ${new Date(s.duplicateOf.when).toLocaleDateString('pt-BR')} (${s.duplicateOf.ok} arquivos). Enviar de novo pode duplicar as fotos.`;
      actions = [{ label: 'Retirar o disco', primary: true, onclick: () => post('/api/eject') }, { label: 'Enviar de novo mesmo assim', onclick: () => post('/api/continue') }];
      break;
    case 'done': {
      const sm = s.summary || { ok: 0, failed: 0, seconds: 0 };
      title = sm.total === 0 ? 'Disco sem fotos nem vídeos' : sm.failed ? 'Terminou, com alguns avisos' : 'Tudo enviado!';
      sub = s.message || (sm.total === 0 ? 'Não encontrei nada para enviar.' : `${sm.ok} arquivos enviados em ${fmtTime(sm.seconds)}${sm.failed ? ` · ${sm.failed} não foram` : ''}.`);
      break;
    }
    case 'error': title = 'Algo deu errado'; sub = s.message; actions = [{ label: 'Retirar o disco', onclick: () => post('/api/eject') }]; break;
    default:
      title = connected ? 'Coloque um disco' : 'Conecte sua conta Google';
      sub = !connected ? 'Primeiro preciso de acesso ao Google Fotos.' : s.message || 'Pode inserir um DVD ou CD. Eu cuido do resto.';
      if (!s.ffmpeg) sub += ' (Aviso: ffmpeg não encontrado, DVDs de vídeo não serão convertidos.)';
  }
  $('title').textContent = title;
  $('sub').textContent = sub;
  setActions(actions);

  // aviso de pronto
  const done = s.phase === 'done';
  $('doneOverlay').hidden = !done;
  if (done) {
    const sm = s.summary || {};
    $('doneText').textContent = sm.total === 0 ? 'Disco sem fotos nem vídeos.' : `${sm.ok} arquivos no Google Fotos${sm.failed ? ` · ${sm.failed} com falha` : ''}.`;
  }
  if (done && lastPhase !== 'done') chime();
  lastPhase = s.phase;
}

// ---------- galeria de miniaturas ----------
let itemsRev = -1, discPresent = false, items = [], follow = true;
const tiles = new Map(), byId = new Map();
const grid = $('gGrid');

function tileFor(it) {
  const b = document.createElement('button');
  b.className = 'tile ' + it.status;
  b.dataset.id = it.id; b.dataset.kind = it.kind;
  b.title = it.name;
  b.innerHTML = '<span class="st"></span><span class="vid">▶</span><span class="pg"><i></i></span>';
  b.onclick = () => { if (b.classList.contains('pending')) return; openLb(it.id); };
  return b;
}

function setTile(it) {
  const t = tiles.get(it.id);
  if (!t) return;
  t.className = 'tile ' + it.status;
  t.title = it.status === 'fail' && it.err ? `${it.name}\n${it.err}` : it.name;
  if (it.status !== 'pending' && !t.querySelector('img')) {
    const img = new Image();
    img.loading = 'lazy'; img.alt = ''; img.src = '/api/thumb?id=' + it.id;
    img.onerror = () => { img.remove(); t.insertAdjacentHTML('afterbegin', `<span style="display:grid;place-items:center;height:100%;font-size:24px;opacity:.6">${ICON[it.kind] || '📄'}</span>`); };
    t.prepend(img);
  }
  if (it.status === 'active' && follow) t.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function updateCount() {
  const c = { ok: 0, fail: 0, active: 0, pending: 0 };
  items.forEach((i) => c[i.status]++);
  $('gCount').innerHTML = items.length
    ? `<b>${c.ok}</b> enviados · <b>${c.active}</b> enviando · ${c.pending} na fila${c.fail ? ` · <b style="color:var(--red)">${c.fail}</b> falhas` : ''}`
    : 'Nenhum arquivo ainda';
}

async function loadItems() {
  try { items = await (await fetch('/api/items')).json(); } catch { return; }
  grid.innerHTML = '';
  tiles.clear(); byId.clear();
  items.forEach((it) => byId.set(it.id, it));
  if (!items.length) grid.innerHTML = '<div class="g-empty">As miniaturas aparecem aqui quando um disco for lido.</div>';
  const frag = document.createDocumentFragment();
  items.forEach((it) => { const t = tileFor(it); tiles.set(it.id, t); frag.appendChild(t); });
  grid.appendChild(frag);
  items.forEach((it) => { if (it.status !== 'pending') setTile(it); });
  updateCount();
}

function onItem(u) {
  const it = byId.get(u.id);
  if (!it) return;
  it.status = u.status; it.err = u.err;
  setTile(it);
  clearTimeout(onItem.t); onItem.t = setTimeout(updateCount, 150);
}

document.querySelectorAll('.chip-btn[data-f]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.chip-btn[data-f]').forEach((x) => x.classList.toggle('on', x === b));
  grid.dataset.filter = b.dataset.f;
}));
$('gFollow').addEventListener('click', () => { follow = !follow; $('gFollow').classList.toggle('on', follow); });
grid.addEventListener('wheel', () => { if (follow) { follow = false; $('gFollow').classList.remove('on'); } }, { passive: true });

// ---------- visualizador (clicar para ampliar) ----------
let lbId = null;
const visibleIds = () => [...grid.querySelectorAll('.tile:not(.pending)')].filter((t) => t.offsetParent !== null).map((t) => Number(t.dataset.id));

function openLb(id) {
  lbId = id;
  const it = byId.get(id);
  if (!it) return;
  $('lb').hidden = false;
  $('lbName').textContent = it.name;
  const statusTxt = { ok: 'Enviado ao Google Fotos', active: 'Enviando agora…', fail: 'Falhou: ' + (it.err || 'erro'), pending: 'Na fila' }[it.status];
  $('lbInfo').textContent = `${statusTxt} · ${fmtBytes(it.size)}`;
  const st = $('lbStage');
  st.innerHTML = '';
  const thumb = `/api/thumb?id=${id}`;
  const showThumb = (note) => {
    st.innerHTML = `<div class="box"><img src="${thumb}" alt=""><div class="note">${note}</div></div>`;
  };
  if (!discPresent) return showThumb('O disco já foi retirado: mostrando a miniatura guardada.');
  if (it.kind === 'convert') return showThumb('Título de DVD: foi convertido para MP4 no envio. Aqui aparece um quadro do vídeo.');
  if (it.kind === 'video') {
    const v = document.createElement('video');
    v.controls = true; v.autoplay = true; v.playsInline = true; v.poster = thumb; v.src = `/api/media?id=${id}`;
    v.onerror = () => showThumb('Este formato de vídeo não toca no navegador, mas foi enviado normalmente.');
    st.appendChild(v);
    return;
  }
  const img = new Image();
  img.src = `/api/media?id=${id}`; img.alt = it.name;
  img.onerror = () => showThumb('Não consegui abrir a foto inteira: mostrando a miniatura.');
  st.appendChild(img);
}
function closeLb() { $('lb').hidden = true; $('lbStage').innerHTML = ''; lbId = null; }
function stepLb(d) {
  const ids = visibleIds(); const i = ids.indexOf(lbId);
  if (i < 0 || !ids.length) return;
  openLb(ids[(i + d + ids.length) % ids.length]);
}
$('lbClose').onclick = closeLb;
$('lbPrev').onclick = () => stepLb(-1);
$('lbNext').onclick = () => stepLb(1);
$('lb').addEventListener('click', (e) => { if (e.target === $('lb') || e.target === $('lbStage')) closeLb(); });
document.addEventListener('keydown', (e) => {
  if ($('lb').hidden) return;
  if (e.key === 'Escape') closeLb(); else if (e.key === 'ArrowLeft') stepLb(-1); else if (e.key === 'ArrowRight') stepLb(1);
});

// ligacao em tempo real
function connect() {
  const es = new EventSource('/events');
  es.onmessage = (e) => { const s = JSON.parse(e.data); render(s); $('demoBtn').hidden = !s.demo; };
  es.addEventListener('item', (e) => onItem(JSON.parse(e.data)));
  es.onerror = () => { es.close(); itemsRev = -1; setTimeout(connect, 1500); };
}
connect();

// envio das credenciais (arrastar e soltar ou escolher o arquivo)
async function sendCredentials(file) {
  $('credErr').textContent = '';
  if (!file) return;
  try {
    const r = await fetch('/api/credentials', { method: 'POST', body: await file.text() });
    if (!r.ok) $('credErr').textContent = await r.text();
  } catch { $('credErr').textContent = 'Não consegui ler esse arquivo.'; }
}
const drop = $('drop');
drop.addEventListener('click', () => $('credFile').click());
$('credFile').addEventListener('change', (e) => sendCredentials(e.target.files[0]));
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('hover'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('hover'); }));
drop.addEventListener('drop', (e) => sendCredentials(e.dataTransfer.files[0]));

$('btnQuit').onclick = () => {
  if (confirm('Encerrar o programa? Os avisos de troca de disco param até você abrir de novo.')) {
    post('/api/quit').then(() => { document.body.innerHTML = '<p style="margin:40vh auto;text-align:center;color:#8d97b0">Programa encerrado. Pode fechar esta janela.</p>'; });
  }
};
$('demoBtn').onclick = () => post('/api/demo/insert');
$('btnSound').classList.toggle('off', !soundOn);
$('btnSound').onclick = () => {
  soundOn = !soundOn;
  try { localStorage.setItem('sound', soundOn ? 'on' : 'off'); } catch { /* ok */ }
  $('btnSound').classList.toggle('off', !soundOn);
  chime();
};
$('btnFull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
