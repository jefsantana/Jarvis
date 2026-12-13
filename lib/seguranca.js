import crypto from 'node:crypto';
// Proteção do servidor: cabeçalhos de segurança, limite de tamanho, origem das requisições e limite de uso.

/** Tamanho máximo do corpo de uma requisição (as notas maiores cabem com folga). */
export const LIMITE_CORPO = 1024 * 1024;

/**
 * Regras de conteúdo da página (CSP). Só libera o que o Jarvis carrega de fato:
 * o próprio servidor, as fontes do Google Fonts e o Three.js do jsDelivr (reserva, se faltar o npm install).
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const CABECALHOS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()',
};

export function aplicarCabecalhos(res) {
  for (const [k, v] of Object.entries(CABECALHOS)) res.setHeader(k, v);
}

const LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
function nomeDoHost(host) {
  try { return new URL('http://' + String(host || '')).hostname.toLowerCase(); } catch { return ''; }
}

/**
 * Quando o Jarvis só ouve neste computador, a página tem que ter sido aberta por
 * localhost ou 127.0.0.1. Isso barra o truque de um site de fora apontar um domínio para o seu computador.
 */
export function hostPermitido(hostDaRequisicao, soLocal) {
  if (!soLocal) return true;
  return LOCAIS.has(nomeDoHost(hostDaRequisicao));
}

/**
 * Pedidos que mudam algo (POST, PUT, PATCH, DELETE) só valem vindos da própria página do Jarvis.
 * Sem cabeçalho Origin (curl, testes) o pedido passa; com Origin de outro site, é recusado.
 */
export function origemPermitida(metodo, origem, host) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(metodo)) return true;
  if (!origem) return true;
  try { return new URL(origem).host.toLowerCase() === String(host || '').toLowerCase(); } catch { return false; }
}

/** Erro com status HTTP, para as rotas devolverem 400, 404, 413 ou 429 em vez de 500. */
export function erro(status, mensagem) {
  return Object.assign(new Error(mensagem), { status });
}

/** Lê o corpo JSON com limite de tamanho. Acima do limite devolve erro 413; JSON que não é objeto devolve 400. */
export function lerCorpo(req, limite = LIMITE_CORPO) {
  return new Promise((resolve, reject) => {
    const declarado = Number(req.headers['content-length'] || 0);
    if (declarado > limite) { reject(erro(413, 'Conteúdo grande demais')); req.resume(); return; }
    let tam = 0, parou = false; const partes = [];
    req.on('data', (c) => {
      if (parou) return;
      tam += c.length;
      if (tam > limite) { parou = true; reject(erro(413, 'Conteúdo grande demais')); req.resume(); }
      else partes.push(c);
    });
    req.on('end', () => {
      if (parou) return;
      let dado;
      // o BOM no começo (PowerShell e alguns editores do Windows põem) não é erro de JSON
      try { dado = partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8').replace(/^\uFEFF/, '')) : {}; }
      catch { reject(erro(400, 'JSON inválido')); return; }
      // as rotas esperam um objeto ({ "titulo": ... }); null, listas e textos soltos são recusados
      if (!dado || typeof dado !== 'object' || Array.isArray(dado)) reject(erro(400, 'O corpo do pedido precisa ser um objeto JSON'));
      else resolve(dado);
    });
    req.on('error', reject);
  });
}

/**
 * Limite simples de uso por janela de tempo, guardado na memória.
 * criarLimite({ max: 20, janelaMs: 60000 })('chat:127.0.0.1') devolve { ok, espera }.
 */
export function criarLimite({ max, janelaMs }) {
  const contas = new Map();
  let ultimaLimpeza = 0;
  function usar(chave, agora = Date.now()) {
    let c = contas.get(chave);
    if (!c || agora - c.inicio >= janelaMs) { c = { inicio: agora, usos: 0 }; contas.set(chave, c); }
    c.usos++;
    // Com muitos aparelhos, joga fora as contas vencidas. No máximo uma faxina por janela,
    // para não percorrer o mapa inteiro a cada pedido.
    if (contas.size > 5000 && agora - ultimaLimpeza >= janelaMs) {
      ultimaLimpeza = agora;
      for (const [k, v] of contas) if (agora - v.inicio >= janelaMs) contas.delete(k);
    }
    if (c.usos > max) return { ok: false, espera: Math.ceil((c.inicio + janelaMs - agora) / 1000) };
    return { ok: true, espera: 0 };
  }
  /** Quantas contas estão guardadas (para os testes). */
  usar.tamanho = () => contas.size;
  return usar;
}

/** Compara dois textos sem vazar pelo tempo da comparação quanto deles bate. */
export function textosIguais(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** O que vai no cookie depois do PIN certo: uma assinatura derivada do PIN, nunca o PIN em si. */
export function tokenDoPin(pin) {
  return pin ? crypto.createHmac('sha256', String(pin)).update('jarvis-pin-v1').digest('hex') : '';
}

/**
 * Confere o cookie do PIN. Devolve 'ok' para o cookie novo, 'antigo' para o cookie das versões
 * anteriores (que guardava o próprio PIN e deve ser trocado) e '' quando não confere.
 */
export function conferirCookiePin(valor, pin) {
  if (!pin || !valor) return '';
  if (textosIguais(valor, tokenDoPin(pin))) return 'ok';
  if (textosIguais(valor, pin)) return 'antigo';
  return '';
}
