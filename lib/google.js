// Gmail e Google Agenda, somente leitura, com OAuth do próprio Google (sem bibliotecas extras).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, readJSON, writeJSON } from './util.js';

const TOKEN = path.join(DATA, 'google-token.json');
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
  'openid', 'email',
];
const estados = new Set();

// Se o Google não responder em 15 segundos, desiste: a tela Hoje e o "bom dia" não ficam presos esperando.
const ESPERA = 15000;
async function pedir(url, opcoes = {}) {
  try {
    return await fetch(url, { ...opcoes, signal: AbortSignal.timeout(ESPERA) });
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error('O Google demorou demais para responder.');
    throw new Error('Não deu para falar com o Google. Confira a internet.');
  }
}

const clientId = () => process.env.GOOGLE_CLIENT_ID || '';
const clientSecret = () => process.env.GOOGLE_CLIENT_SECRET || '';
export const redirectUri = () => `http://localhost:${process.env.PORT || 3000}/api/google/callback`;
export const configurado = () => !!(clientId() && clientSecret());

export function status() {
  const t = readJSON(TOKEN, null);
  return { configurado: configurado(), conectado: !!(t && t.refresh_token), email: t?.email || null, redirectUri: redirectUri() };
}

export function urlDeLogin() {
  if (!configurado()) throw new Error('Preencha GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no .env');
  const state = crypto.randomBytes(16).toString('hex');
  estados.add(state);
  setTimeout(() => estados.delete(state), 10 * 60000);
  const p = new URLSearchParams({
    client_id: clientId(), redirect_uri: redirectUri(), response_type: 'code',
    scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', state,
  });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + p;
}

async function tokenRequest(params) {
  const r = await pedir('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...params }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Google recusou o acesso: ' + (j.error_description || j.error || r.status));
  return j;
}

export async function callback(code, state) {
  if (!state || !estados.has(state)) throw new Error('Pedido de login expirado. Clique em Conectar de novo.');
  estados.delete(state);
  const j = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() });
  let email = null;
  if (j.id_token) {
    try { email = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString()).email || null; } catch { /* ignora */ }
  }
  const antigo = readJSON(TOKEN, {});
  writeJSON(TOKEN, {
    access_token: j.access_token,
    refresh_token: j.refresh_token || antigo.refresh_token,
    expira: Date.now() + (j.expires_in - 60) * 1000,
    email,
  });
}

// Renovação em andamento: a tela Hoje lê várias agendas e o Gmail ao mesmo tempo, e todas
// esperam a mesma renovação do acesso em vez de cada uma pedir um token novo ao Google.
let renovando = null;

async function accessToken() {
  const t = readJSON(TOKEN, null);
  if (!t || !t.refresh_token) throw new Error('Google não conectado');
  if (t.access_token && t.expira > Date.now()) return t.access_token;
  if (!renovando) {
    renovando = (async () => {
      try {
        const j = await tokenRequest({ refresh_token: t.refresh_token, grant_type: 'refresh_token' });
        writeJSON(TOKEN, { ...t, access_token: j.access_token, expira: Date.now() + (j.expires_in - 60) * 1000 });
        return j.access_token;
      } catch (e) {
        if (/invalid_grant/.test(e.message)) { fs.rmSync(TOKEN, { force: true }); throw new Error('A conexão com o Google expirou. Conecte de novo em Configurações.'); }
        throw e;
      } finally { renovando = null; }
    })();
  }
  return renovando;
}

async function api(url) {
  const r = await pedir(url, { headers: { Authorization: 'Bearer ' + (await accessToken()) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Erro do Google: ' + (j.error?.message || r.status));
  return j;
}

export async function desconectar() {
  const t = readJSON(TOKEN, null);
  if (t?.refresh_token) {
    await pedir('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t.refresh_token), { method: 'POST' }).catch(() => {});
  }
  fs.rmSync(TOKEN, { force: true });
}

/** Compromissos de todas as agendas marcadas, de hoje até daqui a `dias`. */
export async function eventos(dias = 1) {
  const ini = new Date(); ini.setHours(0, 0, 0, 0);
  const fim = new Date(ini); fim.setDate(fim.getDate() + Math.max(1, dias));
  const lista = await api('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader');
  const agendas = (lista.items || []).filter((c) => c.selected !== false).slice(0, 10);
  const todos = [];
  // um convite aparece em cada agenda que você marca (a sua e a compartilhada): entra uma vez só
  const vistos = new Set();
  await Promise.all(agendas.map(async (c) => {
    const p = new URLSearchParams({ timeMin: ini.toISOString(), timeMax: fim.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '25' });
    try {
      const j = await api(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(c.id)}/events?${p}`);
      for (const e of j.items || []) {
        if (e.status === 'cancelled') continue;
        const chave = e.iCalUID ? `${e.iCalUID}|${e.start?.dateTime || e.start?.date}` : null;
        if (chave && vistos.has(chave)) continue;
        if (chave) vistos.add(chave);
        todos.push({
          titulo: e.summary || '(sem título)',
          inicio: e.start?.dateTime || e.start?.date,
          fim: e.end?.dateTime || e.end?.date,
          diaInteiro: !e.start?.dateTime,
          local: e.location || '',
          agenda: c.summaryOverride || c.summary || '',
        });
      }
    } catch { /* uma agenda com erro não derruba as outras */ }
  }));
  return ordenarEventos(todos);
}

/** Momento de início em milissegundos. Um evento de dia inteiro ('2026-12-14') começa à meia-noite local. */
function inicioEmMs(e) {
  const s = String(e.inicio || '');
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`).getTime() : Date.parse(s);
  return Number.isFinite(t) ? t : Infinity;
}

/**
 * Ordena os compromissos pela hora de verdade, mesmo vindo de agendas com fusos diferentes
 * ("09:00-03:00" e "11:00Z" são a mesma hora). No mesmo começo, o dia inteiro vem primeiro.
 */
export function ordenarEventos(lista) {
  return [...lista].sort((a, b) => (inicioEmMs(a) - inicioEmMs(b)) || (Number(b.diaInteiro) - Number(a.diaInteiro)));
}

// A prévia que o Gmail devolve vem com códigos de HTML (&#39; &amp; &quot;); aqui viram o caractere de verdade.
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function semEntidades(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, c) => {
    if (c[0] === '#') {
      const n = c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : Number(c.slice(1));
      return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENTIDADES[c.toLowerCase()] ?? m;
  });
}

/**
 * Nome de quem mandou, a partir do cabeçalho From: '"Ana Souza" <ana@x.com>' vira 'Ana Souza'.
 * Sem nome ('<ana@x.com>' ou só o endereço), fica o endereço, para não aparecer em branco.
 */
export function remetente(from) {
  const s = String(from || '').trim();
  const nome = s.replace(/\s*<[^>]*>\s*$/, '').replace(/"/g, '').trim();
  if (nome) return nome;
  const m = s.match(/<([^>]+)>/);
  return (m ? m[1] : s).trim();
}

/** E-mails não lidos da caixa de entrada (só remetente, assunto e prévia). */
export async function emails(qtd = 5, consulta = 'is:unread in:inbox') {
  const p = new URLSearchParams({ q: consulta, maxResults: String(Math.min(20, qtd)) });
  const lista = await api('https://gmail.googleapis.com/gmail/v1/users/me/messages?' + p);
  const ids = (lista.messages || []).map((m) => m.id);
  const msgs = await Promise.all(ids.map((id) =>
    api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`).catch(() => null)));
  return {
    total: lista.resultSizeEstimate || ids.length,
    itens: msgs.filter(Boolean).map((m) => {
      const h = Object.fromEntries((m.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
      return { de: remetente(h.from), assunto: h.subject || '(sem assunto)', data: h.date || '', previa: semEntidades(m.snippet) };
    }),
  };
}
