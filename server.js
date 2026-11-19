// Servidor local do painel: http://localhost:4747
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Engine } = require('./src/engine');
const google = require('./src/google');
const demo = require('./src/demo');

const PORT = Number(process.env.PORT) || 4747;
const DEMO = process.argv.includes('--demo');
const PUBLIC = path.join(__dirname, 'public');
const REDIRECT = `http://localhost:${PORT}/oauth/callback`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const IMG = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp' };

const engine = new Engine({ demoMode: DEMO });
const clients = new Set();
engine.on('change', () => {
  const data = `data: ${JSON.stringify(engine.state)}\n\n`;
  for (const c of clients) c.write(data);
});

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;

  if (p === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`data: ${JSON.stringify(engine.state)}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (p === '/oauth/start') {
    try { res.writeHead(302, { Location: google.authUrl(REDIRECT) }); res.end(); }
    catch (e) { send(res, 400, e.message); }
    return;
  }
  if (p === '/oauth/callback') {
    google.handleCallback(url.searchParams.get('code'), url.searchParams.get('state'), REDIRECT)
      .then(() => { engine.change(); res.writeHead(302, { Location: '/' }); res.end(); })
      .catch((e) => send(res, 400, 'Falha no login: ' + e.message));
    return;
  }
  if (req.method === 'POST' && p === '/api/credentials') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 50000) req.destroy(); });
    req.on('end', () => {
      try { google.saveCredentials(JSON.parse(body)); engine.change(); send(res, 200, 'ok'); }
      catch (e) { send(res, 400, e.message); }
    });
    return;
  }
  if (req.method === 'POST' && p === '/api/quit') { send(res, 200, 'ok'); setTimeout(() => process.exit(0), 300); return; }
  if (req.method === 'POST' && p === '/api/continue') { engine.continueAnyway(); return send(res, 200, 'ok'); }
  if (req.method === 'POST' && p === '/api/eject') { engine.forceEject(); return send(res, 200, 'ok'); }
  if (req.method === 'POST' && p === '/api/demo/insert' && DEMO) { demo.insert(); return send(res, 200, 'ok'); }

  if (p === '/api/preview') {
    const id = Number(url.searchParams.get('id'));
    if (DEMO) {
      const h = (id * 47) % 360;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},70%,55%)"/><stop offset="1" stop-color="hsl(${(h + 60) % 360},70%,30%)"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="${100 + (id * 37) % 200}" cy="110" r="46" fill="rgba(255,255,255,.25)"/></svg>`;
      return send(res, 200, svg, 'image/svg+xml');
    }
    const job = engine.previewFile(id);
    const type = job && IMG[path.extname(job.file).toLowerCase()];
    if (!type) return send(res, 404, 'sem previa');
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    fs.createReadStream(job.file).on('error', () => res.end()).pipe(res);
    return;
  }

  const rel = p === '/' ? 'index.html' : p.slice(1);
  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'nao encontrado');
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
});

server.listen(PORT, '127.0.0.1', () => {
  engine.start();
  console.log(`\n  Painel DVD -> Google Fotos${DEMO ? ' (DEMO)' : ''}\n  Abra: http://localhost:${PORT}\n`);
});
