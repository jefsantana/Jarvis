import './lib/load-env.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, ymd, dataPorExtenso, saudacao } from './lib/util.js';
import * as vault from './lib/vault.js';
import * as google from './lib/google.js';
import * as cerebro from './lib/cerebro.js';
import { getConfig, setConfig, PERSONALIDADES } from './lib/config.js';
import { falar, listarVozes } from './lib/tts.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const PIN = process.env.JARVIS_PIN || '';
const PUBLIC = path.join(ROOT, 'public');
const LOCAL = ['127.0.0.1', 'localhost', '::1'];

if (!LOCAL.includes(HOST) && !PIN) {
  console.error('\nPara abrir o Jarvis na rede (HOST=' + HOST + ') defina também JARVIS_PIN no .env, para ninguém mais entrar nas suas notas.\n');
  process.exit(1);
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

function enviar(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let tam = 0; const partes = [];
    req.on('data', (c) => { tam += c.length; if (tam > 2e6) { reject(new Error('Conteúdo grande demais')); req.destroy(); } else partes.push(c); });
    req.on('end', () => { try { resolve(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); } catch { reject(new Error('JSON inválido')); } });
    req.on('error', reject);
  });
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((p) => p[0]));
}
function pinOk(req) {
  if (!PIN) return true;
  const dado = Buffer.from(String(cookies(req).jpin || req.headers['x-jarvis-pin'] || ''));
  const certo = Buffer.from(PIN);
  return dado.length === certo.length && crypto.timingSafeEqual(dado, certo);
}

// O mapa 3D usa o Three.js instalado pelo npm install
const THREE_JS = path.join(ROOT, 'node_modules', 'three', 'build', 'three.module.js');

function estatico(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/vendor/three.module.js') {
    if (!fs.existsSync(THREE_JS)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Rode npm install'); }
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'max-age=86400' });
    return fs.createReadStream(THREE_JS).pipe(res);
  }
  if (rel === '/') rel = '/index.html';
  const full = path.resolve(PUBLIC, '.' + rel);
  if (!full.startsWith(PUBLIC + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Não encontrado');
  }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(full).pipe(res);
}

// ---------- rotas ----------
const rotas = [];
const rota = (metodo, padrao, fn) => rotas.push({ metodo, re: new RegExp('^' + padrao.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

rota('GET', '/api/estado', () => ({
  config: getConfig(), personalidades: Object.keys(PERSONALIDADES), temChave: cerebro.temChave(),
  temGemini: cerebro.temGemini(), ias: cerebro.resumoIAs(getConfig()),
  google: google.status(), memoria: vault.VAULT, versao: '1.0.0', pin: !!PIN,
}));
rota('GET', '/api/config', () => getConfig());
rota('PUT', '/api/config', ({ corpo }) => setConfig(corpo));

// mapa e notas
rota('GET', '/api/grafo', () => vault.graph(getConfig().usuario));
rota('GET', '/api/notas', () => vault.listNotes());
rota('GET', '/api/notas/:id', ({ p }) => {
  const conteudo = vault.readNote(p.id);
  if (conteudo == null) throw Object.assign(new Error('Nota não encontrada'), { status: 404 });
  return { id: p.id, conteudo };
});
rota('PUT', '/api/notas/:id', ({ p, corpo }) => { vault.writeNote(p.id, String(corpo.conteudo ?? '')); return { ok: true, id: p.id }; });
rota('POST', '/api/notas', ({ corpo }) => {
  const titulo = vault.nomeLimpo(corpo.titulo || 'Nova nota');
  const pasta = corpo.pasta ? String(corpo.pasta).split('/').map(vault.nomeLimpo).filter(Boolean).join('/') + '/' : '';
  let id = pasta + titulo, i = 2;
  while (vault.noteExists(id)) id = `${pasta}${titulo} ${i++}`;
  vault.writeNote(id, corpo.conteudo ?? `# ${titulo}\n\n`);
  return { ok: true, id };
});
rota('DELETE', '/api/notas/:id', ({ p }) => ({ ok: vault.deleteNote(p.id) }));
rota('GET', '/api/busca', ({ url }) => vault.search(url.searchParams.get('q') || '', 10).map(({ conteudo, ...r }) => r));

// lembretes e contas
for (const tipo of ['lembretes', 'contas']) {
  rota('GET', `/api/${tipo}`, () => vault.listItems(tipo));
  rota('POST', `/api/${tipo}`, ({ corpo }) => vault.addItem(tipo, corpo));
  rota('PATCH', `/api/${tipo}/:id`, ({ p, corpo }) => ({ ok: vault.toggleItem(tipo, p.id, corpo.feito) }));
  rota('DELETE', `/api/${tipo}/:id`, ({ p }) => ({ ok: vault.deleteItem(tipo, p.id) }));
}

// skills
rota('GET', '/api/skills', () => vault.listSkills());
rota('POST', '/api/skills', ({ corpo }) => ({ ok: true, id: vault.createSkill(corpo) }));
rota('PATCH', '/api/skills/:id', ({ p, corpo }) => { vault.setSkillActive(p.id, !!corpo.ativa); return { ok: true }; });

// hoje
rota('GET', '/api/hoje', async () => {
  const cfg = getConfig();
  const g = google.status();
  const r = { data: ymd(), extenso: dataPorExtenso(), saudacao: `${saudacao()}${cfg.usuario ? `, ${cfg.usuario}` : ''}`, ...vault.resumoListas(new Date(), cfg.diasContas), google: g, eventos: null, emails: null, erros: [] };
  if (g.conectado) {
    await Promise.all([
      google.eventos(1).then((e) => { r.eventos = e; }).catch((e) => r.erros.push(e.message)),
      google.emails(5).then((e) => { r.emails = e; }).catch((e) => r.erros.push(e.message)),
    ]);
  }
  return r;
});
rota('POST', '/api/bomdia', async () => cerebro.bomDia(getConfig()));

// conversa e voz
rota('POST', '/api/chat', async ({ corpo }) => {
  const msg = String(corpo.mensagem || '').trim().slice(0, 4000);
  if (!msg) throw Object.assign(new Error('Mensagem vazia'), { status: 400 });
  const cfg = getConfig();
  const r = await cerebro.conversar(msg, corpo.historico, cfg);
  try { vault.logConversa(msg, r.texto, cfg.usuario, cfg.nome); } catch { /* não impede a resposta */ }
  return r;
});
rota('GET', '/api/vozes', () => listarVozes());
rota('GET', '/api/modelos', () => cerebro.listarModelos());

// google
rota('POST', '/api/google/desconectar', async () => { await google.desconectar(); return { ok: true }; });

async function tratarApi(req, res, url) {
  if (url.pathname === '/api/pin' && req.method === 'POST') {
    const corpo = await lerCorpo(req);
    const ok = !PIN || String(corpo.pin || '') === PIN;
    if (ok && PIN) res.setHeader('Set-Cookie', `jpin=${encodeURIComponent(PIN)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`);
    return enviar(res, ok ? 200 : 401, { ok });
  }
  if (!pinOk(req)) return enviar(res, 401, { erro: 'PIN necessário', pin: true });

  if (url.pathname === '/api/falar' && req.method === 'POST') {
    const corpo = await lerCorpo(req);
    const cfg = getConfig();
    const audio = await falar(String(corpo.texto || ''), { voz: corpo.voz || cfg.voz, velocidade: corpo.velocidade ?? cfg.velocidade, tom: corpo.tom ?? cfg.tom });
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'Cache-Control': 'no-store' });
    return res.end(audio);
  }
  if (url.pathname === '/api/google/conectar') {
    res.writeHead(302, { Location: google.urlDeLogin() });
    return res.end();
  }
  if (url.pathname === '/api/google/callback') {
    let msg = 'Google conectado. Pode fechar esta aba e voltar ao Jarvis.';
    try {
      if (url.searchParams.get('error')) throw new Error('Acesso não autorizado: ' + url.searchParams.get('error'));
      await google.callback(url.searchParams.get('code'), url.searchParams.get('state'));
    } catch (e) { msg = e.message; }
    res.writeHead(302, { Location: '/?google=' + encodeURIComponent(msg) });
    return res.end();
  }
  for (const r of rotas) {
    if (r.metodo !== req.method) continue;
    const m = url.pathname.match(r.re);
    if (!m) continue;
    const p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
    const corpo = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await lerCorpo(req) : {};
    return enviar(res, 200, await r.fn({ req, url, p, corpo }));
  }
  enviar(res, 404, { erro: 'Rota não encontrada' });
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await tratarApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return enviar(res, 405, { erro: 'Método não permitido' });
    return estatico(req, res, url);
  } catch (e) {
    if (!res.headersSent) enviar(res, e.status || 500, { erro: e.message || 'Erro inesperado' });
    else res.end();
  }
});

// na primeira vez, cria a pasta de memória com as notas de exemplo de modelo-memoria/
vault.prepararMemoria();

servidor.listen(PORT, HOST, () => {
  const cfg = getConfig();
  console.log(`\n  ${cfg.nome} está no ar: http://localhost:${PORT}`);
  console.log(`  Memória: ${vault.VAULT}`);
  const ias = cerebro.resumoIAs(cfg);
  console.log(`  IA: ${ias.length ? ias.map((x) => `${x.provedor} (${x.modelo})`).join(', depois ') : 'modo local, sem chave de IA no .env'}`);
  console.log(`  Google: ${google.status().conectado ? 'conectado' : google.configurado() ? 'pronto para conectar em Configurações' : 'não configurado'}`);
  if (HOST === '0.0.0.0') console.log('  Rede: abra http://IP-DO-COMPUTADOR:' + PORT + ' no celular (mesmo Wi-Fi) e digite o PIN.');
  console.log('');
});
