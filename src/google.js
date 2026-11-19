// Login Google (OAuth, so permissao de ADICIONAR) e envio para o Google Fotos.
const fs = require('fs');
const https = require('https');
const path = require('path');
const crypto = require('crypto');

const CONFIG = process.env.DVD_CONFIG || path.join(__dirname, '..', 'config');
const CRED_FILE = path.join(CONFIG, 'credentials.json');
const TOKEN_FILE = path.join(CONFIG, 'tokens.json');
const SCOPE = 'https://www.googleapis.com/auth/photoslibrary.appendonly';

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function credentials() {
  const raw = readJson(CRED_FILE);
  if (!raw) return null;
  const c = raw.installed || raw.web || raw;
  return c.client_id && c.client_secret ? { id: c.client_id, secret: c.client_secret } : null;
}

// Salva o JSON de credenciais enviado pelo painel (aceita o formato baixado do Google ou o simples).
function saveCredentials(obj) {
  const c = (obj && (obj.installed || obj.web)) || obj || {};
  if (!c.client_id || !c.client_secret || !/\.apps\.googleusercontent\.com$/.test(c.client_id)) {
    throw new Error('Esse arquivo não parece ser a credencial do Google (faltam client_id e client_secret).');
  }
  fs.mkdirSync(CONFIG, { recursive: true });
  fs.writeFileSync(CRED_FILE, JSON.stringify({ client_id: c.client_id, client_secret: c.client_secret }, null, 2));
}

function status() {
  return { hasCredentials: !!credentials(), connected: !!(readJson(TOKEN_FILE) || {}).refresh_token };
}

let pendingState = null;

function authUrl(redirectUri) {
  const c = credentials();
  if (!c) throw new Error('Arquivo config/credentials.json nao encontrado.');
  pendingState = crypto.randomBytes(12).toString('hex');
  const q = new URLSearchParams({
    client_id: c.id, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', state: pendingState,
  });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}

async function tokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error_description || json.error || 'Falha no login Google');
  return json;
}

async function handleCallback(code, state, redirectUri) {
  if (!pendingState || state !== pendingState) throw new Error('Pedido de login invalido. Tente de novo.');
  pendingState = null;
  const c = credentials();
  const t = await tokenRequest({
    code, client_id: c.id, client_secret: c.secret, redirect_uri: redirectUri, grant_type: 'authorization_code',
  });
  const old = readJson(TOKEN_FILE) || {};
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({
    refresh_token: t.refresh_token || old.refresh_token,
    access_token: t.access_token,
    expires_at: Date.now() + (t.expires_in - 60) * 1000,
  }, null, 2));
}

async function accessToken() {
  const t = readJson(TOKEN_FILE);
  if (!t || !t.refresh_token) throw new Error('Google nao conectado');
  if (t.access_token && t.expires_at > Date.now()) return t.access_token;
  const c = credentials();
  const r = await tokenRequest({
    client_id: c.id, client_secret: c.secret, refresh_token: t.refresh_token, grant_type: 'refresh_token',
  });
  t.access_token = r.access_token;
  t.expires_at = Date.now() + (r.expires_in - 60) * 1000;
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(t, null, 2));
  return t.access_token;
}

function uploadBytes(token, file, size, mime, onProgress) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'photoslibrary.googleapis.com', path: '/v1/uploads', method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/octet-stream',
        'Content-Length': size,
        'X-Goog-Upload-Content-Type': mime,
        'X-Goog-Upload-Protocol': 'raw',
      },
    }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => (res.statusCode === 200 ? resolve(body) : reject(new Error('Envio recusado (' + res.statusCode + '): ' + body.slice(0, 160)))));
    });
    req.on('error', reject);
    const rs = fs.createReadStream(file);
    let sent = 0;
    rs.on('data', (c) => { sent += c.length; onProgress(Math.min(1, sent / size)); });
    rs.on('error', (e) => { req.destroy(); reject(new Error('Erro ao ler o arquivo: ' + e.message)); });
    rs.pipe(req);
  });
}

async function createItem(token, uploadToken, fileName) {
  const res = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems:batchCreate', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ newMediaItems: [{ simpleMediaItem: { uploadToken, fileName } }] }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error((json.error && json.error.message) || 'Falha ao criar item');
  const r = json.newMediaItemResults && json.newMediaItemResults[0];
  if (!r || (r.status && r.status.code && r.status.code !== 0)) {
    throw new Error((r && r.status && r.status.message) || 'Google Fotos recusou o arquivo');
  }
}

// Envia um arquivo para o Google Fotos (biblioteca principal, sem album). 3 tentativas.
async function uploadToPhotos(file, size, mime, fileName, onProgress) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const token = await accessToken();
      const upToken = await uploadBytes(token, file, size, mime, onProgress);
      await createItem(token, upToken, fileName);
      return;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  throw lastErr;
}

module.exports = { saveCredentials, status, authUrl, handleCallback, uploadToPhotos };
