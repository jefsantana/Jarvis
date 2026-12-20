import './lib/load-env.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import os from 'node:os';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { ROOT, ymd, hm, dataPorExtenso, saudacao } from './lib/util.js';
import * as vault from './lib/vault.js';
import * as google from './lib/google.js';
import * as cerebro from './lib/cerebro.js';
import * as midia from './lib/midia.js';
import * as noticias from './lib/noticias.js';
import * as repercussao from './lib/repercussao.js';
import { getConfig, setConfig, PERSONALIDADES } from './lib/config.js';
import { falar, listarVozes } from './lib/tts.js';
import { criarHistorico } from './lib/historico.js';
import { notaDaPesquisa, extrairFontes } from './lib/fontes.js';
import { aplicarCabecalhos, hostPermitido, origemPermitida, lerCorpo, criarLimite, erro, textosIguais, tokenDoPin, conferirCookiePin } from './lib/seguranca.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const PIN = process.env.JARVIS_PIN || '';
const PUBLIC = path.join(ROOT, 'public');
const LOCAL = ['127.0.0.1', 'localhost', '::1'];
const SO_LOCAL = LOCAL.includes(HOST);
const historico = criarHistorico();

// Limites de uso por minuto, por aparelho. Evitam gastar a cota grátis da IA à toa e tentar PIN no chute.
const LIMITES = {
  ia: criarLimite({ max: Number(process.env.JARVIS_LIMITE_IA || 30), janelaMs: 60000 }),
  web: criarLimite({ max: 10, janelaMs: 60000 }),
  voz: criarLimite({ max: 90, janelaMs: 60000 }),
  pin: criarLimite({ max: 8, janelaMs: 60000 }),
};
function limitar(tipo, req) {
  const r = LIMITES[tipo](tipo + ':' + (req.socket.remoteAddress || '?'));
  if (!r.ok) throw Object.assign(erro(429, `Muitos pedidos seguidos. Espere ${r.espera} segundos.`), { espera: r.espera });
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

function enviar(res, status, obj) {
  const corpo = Buffer.from(JSON.stringify(obj) ?? 'null');
  const cab = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
  // respostas grandes (o mapa com muitas notas, a lista de notas) vão comprimidas quando o navegador aceita
  if (corpo.length > 2048 && /\bgzip\b/.test(String(res.req?.headers['accept-encoding'] || ''))) {
    const buf = zlib.gzipSync(corpo);
    res.writeHead(status, { ...cab, 'Content-Encoding': 'gzip', 'Content-Length': buf.length });
    return res.end(buf);
  }
  res.writeHead(status, { ...cab, 'Content-Length': corpo.length });
  res.end(corpo);
}
function decodificar(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}
/** Lê os cookies sem quebrar com valores malformados ou com "=" no meio. */
function cookies(req) {
  const out = {};
  for (const c of (req.headers.cookie || '').split(';')) {
    const i = c.indexOf('=');
    if (i < 1) continue;
    out[c.slice(0, i).trim()] = decodificar(c.slice(i + 1).trim());
  }
  return out;
}
const COOKIE_PIN = (valor) => `jpin=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`;
/** Confere o PIN pelo cookie (ou pelo cabeçalho x-jarvis-pin). Troca o cookie antigo, que guardava o PIN, pelo novo. */
function pinOk(req, res) {
  if (!PIN) return true;
  const cookie = conferirCookiePin(cookies(req).jpin, PIN);
  if (cookie === 'antigo') res.setHeader('Set-Cookie', COOKIE_PIN(tokenDoPin(PIN)));
  if (cookie) return true;
  const doCabecalho = req.headers['x-jarvis-pin'];
  if (!doCabecalho) return false;
  if (textosIguais(doCabecalho, PIN)) return true;
  // PIN errado pelo cabeçalho conta no limite de tentativas, como em /api/pin
  limitar('pin', req);
  return false;
}

// O mapa 3D usa o Three.js instalado pelo npm install
const THREE_JS = path.join(ROOT, 'node_modules', 'three', 'build', 'three.module.js');

// Arquivos de texto vão comprimidos (gzip) quando o navegador aceita: ficam bem menores (o app.js, menos da metade).
// A versão comprimida fica guardada na memória até o arquivo mudar.
const COMPRIMIVEL = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest']);
const comprimidos = new Map();
function gzipDe(full, etag) {
  const guardado = comprimidos.get(full);
  if (guardado?.etag === etag) return guardado.buf;
  const buf = zlib.gzipSync(fs.readFileSync(full), { level: 6 });
  comprimidos.set(full, { etag, buf });
  return buf;
}

/** Manda um arquivo com etiqueta (304 quando não mudou) e comprimido quando vale a pena. */
function enviarArquivo(req, res, full, cache) {
  const st = fs.statSync(full);
  const ext = path.extname(full);
  // "no-cache" faz o navegador perguntar se mudou; com a etiqueta, a resposta é um 304 vazio
  // em vez do arquivo inteiro de novo (faz diferença no celular pelo Wi-Fi)
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': cache, Vary: 'Accept-Encoding' });
    return res.end();
  }
  const cab = { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': cache, ETag: etag, Vary: 'Accept-Encoding' };
  const gzip = COMPRIMIVEL.has(ext) && st.size > 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  if (gzip) {
    const buf = gzipDe(full, etag);
    res.writeHead(200, { ...cab, 'Content-Encoding': 'gzip', 'Content-Length': buf.length });
    return res.end(req.method === 'HEAD' ? undefined : buf);
  }
  res.writeHead(200, { ...cab, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end(); // HEAD pede só os cabeçalhos
  fs.createReadStream(full).pipe(res);
}

function estatico(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { throw erro(400, 'Endereço inválido'); }
  if (rel === '/vendor/three.module.js') {
    if (!fs.existsSync(THREE_JS)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Rode npm install'); }
    return enviarArquivo(req, res, THREE_JS, 'max-age=86400');
  }
  if (rel === '/') rel = '/index.html';
  if (rel.includes('\0')) { res.writeHead(400); return res.end(); }
  const full = path.resolve(PUBLIC, '.' + rel);
  if (!full.startsWith(PUBLIC + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Não encontrado');
  }
  return enviarArquivo(req, res, full, 'no-cache');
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
  vault.writeNote(id, corpo.conteudo == null ? `# ${titulo}\n\n` : String(corpo.conteudo));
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
rota('POST', '/api/bomdia', async ({ req }) => { limitar('ia', req); return cerebro.bomDia(getConfig()); });

// conversa e voz
function conversaDe(corpo) {
  if (!corpo.conversa) return null;
  try { return historico.ler(String(corpo.conversa)); } catch { return null; }
}
rota('POST', '/api/chat', async ({ req, corpo }) => {
  limitar('ia', req);
  const msg = String(corpo.mensagem || '').trim().slice(0, 4000);
  if (!msg) throw erro(400, 'Mensagem vazia');
  const cfg = getConfig();
  const conv = conversaDe(corpo);
  // "perguntar sobre esta nota": a conversa guarda a nota, então reabrir continua focado nela
  const nota = corpo.nota ? String(corpo.nota) : conv?.nota || null;
  if (nota && vault.readNote(nota) == null) throw erro(404, 'Essa nota não existe mais.');
  const anteriores = conv ? conv.mensagens.map((m) => ({ quem: m.quem, texto: m.texto })) : (Array.isArray(corpo.historico) ? corpo.historico : []);
  // conversa sobre um vídeo: a pergunta volta para o próprio vídeo no Gemini
  const video = !nota && conv?.midia ? conv.midia : null;
  const r = video
    ? { ...(await midia.perguntar(video, msg, anteriores, cfg)), partes: [], fontes: [], nota: null, acoes: [] }
    : await cerebro.conversar(msg, anteriores, cfg, { nota });
  try { vault.logConversa(msg, r.texto, cfg.usuario, cfg.nome); } catch { /* não impede a resposta */ }
  let conversa = null;
  try {
    const titulo = nota && !conv ? `Sobre ${nota.split('/').pop()}: ${msg}` : undefined;
    conversa = historico.acrescentar(conv?.id, [{ quem: 'eu', texto: msg }, { quem: 'jarvis', texto: r.texto, fontes: r.fontes, partes: r.partes }], { titulo, nota }).id;
  } catch { /* o histórico não impede a resposta */ }
  return { ...r, conversa, notaFoco: nota, midiaFoco: video ? video.titulo || video.nome : null };
});

// assistir vídeos e áudios (arquivo enviado ou link do YouTube), com o Gemini
/** Assiste, salva a nota em Vídeos/ e abre uma conversa sobre o vídeo, para as perguntas depois. */
async function assistirESalvar(fonte, cfg) {
  const a = await midia.assistir(fonte, cfg);
  const titulo = vault.nomeLimpo(a.titulo.slice(0, 80));
  let id = 'Vídeos/' + titulo, i = 2;
  while (vault.noteExists(id)) id = `Vídeos/${titulo} ${i++}`;
  vault.writeNote(id, midia.notaDoVideo(a, fonte, `${ymd()} ${hm()}`));
  const pedido = fonte.tipo === 'youtube' ? 'Assista: ' + fonte.url : 'Assista ao arquivo ' + fonte.nome;
  let conversa = null;
  try {
    conversa = historico.acrescentar(null, [{ quem: 'eu', texto: pedido }, { quem: 'jarvis', texto: a.texto, momentos: a.momentos }],
      { titulo: 'Vídeo: ' + a.titulo, midia: { ...fonte, titulo: a.titulo, nota: id } }).id;
  } catch { /* segue sem histórico */ }
  return { ...a, nota: id, conversa, midia: { tipo: fonte.tipo, url: fonte.url || null, nome: fonte.nome, titulo: a.titulo } };
}
rota('POST', '/api/midia/youtube', async ({ req, corpo }) => {
  limitar('ia', req);
  const url = midia.linkDoYoutube(corpo.url);
  if (!url) throw erro(400, 'Mande um link de vídeo do YouTube.');
  if (!midia.temChave()) throw erro(400, 'Para assistir vídeos, coloque a chave grátis do Gemini em GEMINI_API_KEY no arquivo .env.');
  return assistirESalvar({ tipo: 'youtube', url, nome: url }, getConfig());
});

/** Grava o arquivo que chegou numa pasta temporária, sem passar do tamanho avisado. */
async function gravarArquivo(req, destino, tamanho) {
  let recebido = 0;
  const contar = new Transform({
    transform(pedaco, _cod, feito) {
      recebido += pedaco.length;
      if (recebido > tamanho) feito(erro(413, 'O arquivo veio maior do que o avisado.'));
      else feito(null, pedaco);
    },
  });
  await pipeline(req, contar, fs.createWriteStream(destino));
  if (recebido !== tamanho) throw erro(400, 'O arquivo chegou pela metade. Tente de novo.');
}
async function receberMidia(req, res) {
  // recusado antes de ler o arquivo: fecha a conexão em vez de esperar o arquivo inteiro chegar
  const descartar = (e) => { res.setHeader('Connection', 'close'); req.resume(); return e; };
  try { limitar('ia', req); } catch (e) { throw descartar(e); }
  const tipo = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const tamanho = Number(req.headers['content-length'] || 0);
  if (!midia.temChave()) throw descartar(erro(400, 'Para assistir vídeos e áudios, coloque a chave grátis do Gemini em GEMINI_API_KEY no arquivo .env.'));
  if (!midia.tipoAceito(tipo)) throw descartar(erro(415, 'Mande um arquivo de vídeo ou de áudio.'));
  if (!Number.isInteger(tamanho) || tamanho <= 0) throw descartar(erro(411, 'Faltou o tamanho do arquivo.'));
  if (tamanho > midia.LIMITE_ARQUIVO) throw descartar(erro(413, 'O arquivo passa de 2 GB, o limite grátis do Gemini. Corte um trecho e mande de novo.'));
  const nome = decodificar(String(req.headers['x-nome'] || 'arquivo')).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 200) || 'arquivo';
  const tmp = path.join(os.tmpdir(), `jarvis-midia-${crypto.randomUUID()}`);
  try {
    await gravarArquivo(req, tmp, tamanho);
    const fonte = await midia.enviarArquivo(tmp, { tipo, nome, tamanho });
    return await assistirESalvar(fonte, getConfig());
  } finally {
    fs.rm(tmp, { force: true }, () => {});
  }
}

// histórico de conversas (fica em data/conversas.json, só neste computador)
rota('GET', '/api/conversas', () => historico.listar());
rota('GET', '/api/conversas/:id', ({ p }) => historico.ler(p.id));
rota('PATCH', '/api/conversas/:id', ({ p, corpo }) => historico.renomear(p.id, corpo.titulo));
rota('DELETE', '/api/conversas/:id', ({ p }) => ({ ok: historico.apagar(p.id) }));
rota('DELETE', '/api/conversas', () => ({ ok: true, apagadas: historico.apagarTodas() }));

// pesquisa na web
rota('POST', '/api/pesquisa', async ({ req, corpo }) => {
  limitar('web', req);
  const cfg = getConfig();
  const r = await cerebro.pesquisarWeb(corpo.consulta, cfg);
  let conversa = null;
  try {
    const conv = conversaDe(corpo);
    conversa = historico.acrescentar(conv?.id, [{ quem: 'eu', texto: 'Pesquisa na web: ' + r.consulta }, { quem: 'jarvis', texto: r.texto, fontes: r.fontes, partes: r.partes, web: true }], { titulo: 'Pesquisa: ' + r.consulta }).id;
  } catch { /* segue sem histórico */ }
  return { ...r, conversa };
});
rota('POST', '/api/pesquisa/salvar', ({ corpo }) => {
  const consulta = String(corpo.consulta || '').trim().slice(0, 500);
  if (!consulta) throw erro(400, 'Falta o assunto da pesquisa');
  const partes = (Array.isArray(corpo.partes) ? corpo.partes : []).slice(0, 60).map((x) => ({ texto: String(x?.texto || '').slice(0, 4000), fontes: (Array.isArray(x?.fontes) ? x.fontes : []).filter(Number.isInteger) }));
  const fontes = (Array.isArray(corpo.fontes) ? corpo.fontes : []).slice(0, 12).map((f) => ({ titulo: String(f?.titulo || '').slice(0, 200), url: String(f?.url || '').slice(0, 2000) }));
  const buscas = (Array.isArray(corpo.buscas) ? corpo.buscas : []).slice(0, 5).map((b) => String(b).slice(0, 200));
  // corta antes de limpar, para o título não terminar em espaço ou ponto (o Windows apaga o ponto do fim)
  const titulo = vault.nomeLimpo(consulta.slice(0, 80));
  let id = 'Pesquisas/' + titulo, i = 2;
  while (vault.noteExists(id)) id = `Pesquisas/${titulo} ${i++}`;
  vault.writeNote(id, notaDaPesquisa({ consulta, partes, fontes, buscas }, `${ymd()} ${hm()}`));
  return { ok: true, id };
});
// notícias: manchetes do Google Notícias (RSS grátis, sem chave) e "conta a 2 inteira" pela pesquisa na web
rota('POST', '/api/noticias', async ({ req, corpo }) => {
  limitar('web', req);
  const cfg = getConfig();
  // o globo precisa do lugar de cada notícia: a lista de lugares resolve a maioria, o Gemini (se houver chave) o resto
  const localizar = cerebro.temGemini() && cfg.globoNoticias ? (titulos) => cerebro.localizarManchetes(titulos, cfg) : null;
  const r = await noticias.manchetes({ regiao: corpo.regiao, assunto: corpo.assunto }, { localizar });
  let conversa = null;
  try {
    const conv = conversaDe(corpo);
    conversa = historico.acrescentar(conv?.id, [{ quem: 'eu', texto: String(corpo.pedido || r.consulta).slice(0, 500) }, { quem: 'jarvis', texto: r.texto, fontes: r.fontes, partes: r.partes, web: true }], { titulo: r.consulta }).id;
  } catch { /* segue sem histórico */ }
  return { ...r, conversa };
});
rota('POST', '/api/noticias/detalhe', async ({ req, corpo }) => {
  limitar('web', req);
  const n = noticias.noticiaDoPedido(corpo);
  if (!n) throw erro(400, 'Falta a notícia para detalhar.');
  const original = n.link ? [{ titulo: n.fonte || 'notícia original', url: n.link }] : [];
  let r;
  if (cerebro.temGemini()) {
    r = await cerebro.pesquisarWeb(noticias.pedidoDeDetalhe(n), getConfig());
    // a notícia original entra na lista de fontes, se a pesquisa não trouxe o mesmo link
    if (n.link && !r.fontes.some((f) => f.url === n.link)) r.fontes.push(original[0]);
  } else {
    const texto = `${n.titulo}${n.fonte ? `, de ${n.fonte}` : ''}. Para eu contar a notícia inteira, coloque a chave grátis do Gemini em GEMINI_API_KEY no arquivo .env. Enquanto isso, o link da notícia está aqui embaixo.`;
    r = { texto, partes: [{ texto, fontes: original.length ? [0] : [] }], fontes: original, buscas: [], ia: { provedor: 'Modo local', modelo: null, reserva: false } };
  }
  const consulta = 'Notícia: ' + n.titulo;
  let conversa = null;
  try {
    const conv = conversaDe(corpo);
    conversa = historico.acrescentar(conv?.id, [{ quem: 'eu', texto: String(corpo.pedido || consulta).slice(0, 500) }, { quem: 'jarvis', texto: r.texto, fontes: r.fontes, partes: r.partes, web: true }], { titulo: consulta }).id;
  } catch { /* segue sem histórico */ }
  return { ...r, consulta, noticia: n, conversa };
});
// "o que estão falando sobre X neste mês?": Reddit, Hacker News e (com chave) YouTube, resumidos pela IA
rota('POST', '/api/repercussao', async ({ req, corpo }) => {
  limitar('web', req);
  const cfg = getConfig();
  const r = await repercussao.oQueFalam(corpo.assunto, { escrever: cerebro.temChave() ? (sys, pedido) => cerebro.escreverTexto(sys, pedido, cfg) : null, extrair: extrairFontes });
  let conversa = null;
  try {
    const conv = conversaDe(corpo);
    conversa = historico.acrescentar(conv?.id, [{ quem: 'eu', texto: String(corpo.pedido || r.consulta).slice(0, 500) }, { quem: 'jarvis', texto: r.texto, fontes: r.fontes, partes: r.partes, web: true }], { titulo: r.consulta }).id;
  } catch { /* segue sem histórico */ }
  return { ...r, conversa };
});
// God's Eye View: programa à parte (globo ao vivo com voos e satélites). O Jarvis só abre, se ele estiver rodando.
const GODS_EYE_PADRAO = 'http://localhost:4173';
export function enderecoGodsEye() {
  const env = (process.env.JARVIS_GODS_EYE_URL || '').trim();
  try {
    const u = new URL(env || GODS_EYE_PADRAO);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  } catch { /* endereço inválido: usa o padrão */ }
  return new URL(GODS_EYE_PADRAO).href;
}
rota('GET', '/api/godseye', async () => {
  const url = enderecoGodsEye();
  let aberto = false;
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(2500) });
    aberto = r.status > 0 && r.status < 500;
    r.body?.cancel?.().catch?.(() => {});
  } catch { /* não está rodando */ }
  return { url, aberto };
});
rota('GET', '/api/vozes', () => listarVozes());
rota('GET', '/api/modelos', () => cerebro.listarModelos());

// google
rota('POST', '/api/google/desconectar', async () => { await google.desconectar(); return { ok: true }; });

async function tratarApi(req, res, url) {
  if (url.pathname === '/api/pin' && req.method === 'POST') {
    limitar('pin', req);
    const corpo = await lerCorpo(req, 4096);
    const ok = !PIN || textosIguais(corpo.pin || '', PIN);
    if (ok && PIN) res.setHeader('Set-Cookie', COOKIE_PIN(tokenDoPin(PIN)));
    return enviar(res, ok ? 200 : 401, { ok });
  }
  if (!pinOk(req, res)) return enviar(res, 401, { erro: 'PIN necessário', pin: true });

  if (url.pathname === '/api/falar' && req.method === 'POST') {
    limitar('voz', req);
    const corpo = await lerCorpo(req, 64 * 1024);
    const cfg = getConfig();
    const audio = await falar(String(corpo.texto || ''), { voz: corpo.voz || cfg.voz, velocidade: corpo.velocidade ?? cfg.velocidade, tom: corpo.tom ?? cfg.tom });
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'Cache-Control': 'no-store' });
    return res.end(audio);
  }
  if (url.pathname === '/api/midia' && req.method === 'POST') return enviar(res, 200, await receberMidia(req, res));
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
    let p;
    try { p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); }
    catch { throw erro(400, 'Endereço inválido'); }
    const corpo = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await lerCorpo(req) : {};
    return enviar(res, 200, await r.fn({ req, url, p, corpo }));
  }
  enviar(res, 404, { erro: 'Rota não encontrada' });
}

/** Cria o servidor (os testes usam esta função sem abrir a porta 3000). */
export function criarServidor({ soLocal = SO_LOCAL } = {}) {
  return http.createServer(async (req, res) => {
    aplicarCabecalhos(res);
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { return enviar(res, 400, { erro: 'Endereço inválido' }); }
    try {
      if (!hostPermitido(req.headers.host, soLocal)) return enviar(res, 403, { erro: 'Abra o Jarvis por http://localhost' });
      if (!origemPermitida(req.method, req.headers.origin, req.headers.host)) return enviar(res, 403, { erro: 'Pedido de outro site recusado' });
      if (url.pathname.startsWith('/api/')) return await tratarApi(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return enviar(res, 405, { erro: 'Método não permitido' });
      return estatico(req, res, url);
    } catch (e) {
      const status = e.status || 500;
      if (status === 429 && e.espera) res.setHeader('Retry-After', String(e.espera));
      if (status >= 500) console.error('  Erro:', e.message);
      if (!res.headersSent) enviar(res, status, { erro: e.message || 'Erro inesperado' });
      else res.end();
    }
  });
}

function iniciar() {
  if (!SO_LOCAL && !PIN) {
    console.error('\nPara abrir o Jarvis na rede (HOST=' + HOST + ') defina também JARVIS_PIN no .env, para ninguém mais entrar nas suas notas.\n');
    process.exit(1);
  }
  // na primeira vez, cria a pasta de memória com as notas de exemplo de modelo-memoria/
  vault.prepararMemoria();
  const servidor = criarServidor();
  servidor.on('error', (e) => {
    if (e.code === 'EADDRINUSE') console.error(`\n  A porta ${PORT} já está em uso. Talvez o Jarvis já esteja aberto em outra janela.\n  Feche o outro ou troque PORT no .env (por exemplo PORT=3001).\n`);
    else if (e.code === 'EACCES') console.error(`\n  Sem permissão para usar a porta ${PORT}. Troque PORT no .env (por exemplo PORT=3001).\n`);
    else console.error('\n  Não deu para abrir o servidor:', e.message, '\n');
    process.exit(1);
  });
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
}

// roda o servidor só quando chamado direto (npm start), não quando os testes importam este arquivo
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) iniciar();
