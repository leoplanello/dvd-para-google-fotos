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

const engine = new Engine({ demoMode: DEMO });
const clients = new Set();
engine.on('item', (it) => {
  const data = `event: item\ndata: ${JSON.stringify(it)}\n\n`;
  for (const c of clients) c.write(data);
});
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

  if (p === '/api/items') return send(res, 200, JSON.stringify(engine.items), 'application/json; charset=utf-8');

  if (p === '/api/thumb') {
    const th = engine.thumbs.get(Number(url.searchParams.get('id')));
    if (!th) return send(res, 404, 'sem miniatura');
    res.writeHead(200, { 'Content-Type': th.type, 'Cache-Control': 'private, max-age=3600' });
    return res.end(th.buf);
  }

  if (p === '/api/media') {
    const m = engine.mediaFor(Number(url.searchParams.get('id')));
    if (!m) return send(res, 404, 'sem arquivo');
    if (m.kind === 'thumb') {
      const th = engine.thumbs.get(m.id);
      return th ? send(res, 200, th.buf, th.type) : send(res, 404, 'sem miniatura');
    }
    if (m.kind === 'jpeg') {
      engine.fullJpeg(m.file).then((buf) => (buf ? send(res, 200, buf, 'image/jpeg') : send(res, 404, 'nao deu para converter')));
      return;
    }
    fs.stat(m.file, (err, st) => {
      if (err) return send(res, 410, 'disco retirado');
      const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      let start = 0, end = st.size - 1, code = 200;
      const headers = { 'Content-Type': m.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
      if (range) {
        start = range[1] ? Number(range[1]) : 0;
        end = range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
        if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); }
        code = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
      }
      headers['Content-Length'] = end - start + 1;
      res.writeHead(code, headers);
      fs.createReadStream(m.file, { start, end }).on('error', () => res.end()).pipe(res);
    });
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
