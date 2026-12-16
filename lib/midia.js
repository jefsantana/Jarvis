// Assistir vídeos e áudios: o Gemini vê a imagem e ouve o som do arquivo (ou do link do YouTube),
// devolve um resumo com os momentos principais e o minuto de cada um, e depois responde perguntas sobre ele.
// Usa a mesma GEMINI_API_KEY do .env. Nada de chave nova.
import fs from 'node:fs';
import { dataPorExtenso } from './util.js';

const API = 'https://generativelanguage.googleapis.com/v1beta';
const UPLOAD = 'https://generativelanguage.googleapis.com/upload/v1beta/files';

/** Tamanho máximo de um arquivo no plano grátis da File API do Gemini. */
export const LIMITE_ARQUIVO = 2 * 1024 ** 3;
/** Quanto esperar o Gemini assistir (vídeos longos demoram alguns minutos). Padrão 5 minutos. */
const ESPERA = () => Number(process.env.JARVIS_ESPERA_MIDIA || 300) * 1000;
/** Quanto esperar o Gemini preparar o arquivo enviado antes de desistir. */
const ESPERA_PREPARO = () => Number(process.env.JARVIS_ESPERA_PREPARO || 900) * 1000;
const INTERVALO_PREPARO = () => Number(process.env.JARVIS_INTERVALO_PREPARO || 3) * 1000;

const chaves = () => (process.env.GEMINI_API_KEY || '').split(',').map((k) => k.trim()).filter(Boolean);
export const temChave = () => chaves().length > 0;
const modeloDe = (cfg) => (process.env.GEMINI_MIDIA_MODEL || '').trim() || cfg.modelo || 'gemini-3.5-flash-lite';

const falha = (status, msg) => Object.assign(new Error(msg), { status });

/** Tipos que o Jarvis aceita: qualquer vídeo ou áudio. */
export const tipoAceito = (tipo) => /^(video|audio)\/[\w.+-]+$/i.test(String(tipo || '').split(';')[0].trim());

/**
 * Acha um link do YouTube no texto e devolve o endereço padrão (https://www.youtube.com/watch?v=ID).
 * Aceita youtube.com/watch, youtu.be, shorts e live. Qualquer outro site devolve null.
 */
export function linkDoYoutube(texto) {
  const m = String(texto || '').match(/https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i);
  return m ? `https://www.youtube.com/watch?v=${m[1]}` : null;
}

/** "02:13" ou "1:02:13" em segundos (para o link do YouTube abrir no minuto certo). */
export function segundos(tempo) {
  const p = String(tempo || '').trim().split(':').map(Number);
  if (p.length < 2 || p.length > 3 || p.some((n) => !Number.isFinite(n) || n < 0)) return null;
  return p.reduce((acc, n) => acc * 60 + n, 0);
}

async function pedir(url, opcoes, ms) {
  try {
    return await fetch(url, { ...opcoes, signal: AbortSignal.timeout(ms) });
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw falha(504, 'O Gemini demorou demais para assistir. Tente um trecho menor.');
    throw falha(502, 'Não deu para falar com o Gemini. Confira a internet.');
  }
}

function erroDoGemini(r, j) {
  const msg = j?.error?.message || String(r.status);
  if (r.status === 429) return falha(429, 'O limite grátis do Gemini acabou por agora. Espere um pouco e tente de novo.');
  if ((r.status === 400 || r.status === 403) && /API key|permission/i.test(msg) && !/file/i.test(msg)) return falha(400, 'A chave do Gemini no .env não é válida.');
  if (/file|uri/i.test(msg) && [400, 403, 404].includes(r.status)) return falha(410, 'O Gemini guarda o arquivo só por 2 dias e ele já saiu de lá. Mande o arquivo de novo.');
  if (/youtube|video.*(private|unavailable)|not.*public/i.test(msg)) return falha(400, 'O Gemini não conseguiu abrir esse vídeo. Ele só assiste vídeos públicos do YouTube.');
  return falha(502, 'Erro do Gemini: ' + msg);
}

/**
 * Manda um arquivo de vídeo ou áudio para a File API do Gemini (envio em duas etapas) e espera ele ficar pronto.
 * Devolve { uri, mimeType, nome, chave } — "chave" é a posição da chave usada no .env, nunca a chave em si.
 */
export async function enviarArquivo(caminho, { tipo, nome, tamanho }) {
  if (!temChave()) throw falha(400, 'Para assistir vídeos e áudios, coloque a chave grátis do Gemini em GEMINI_API_KEY no arquivo .env.');
  if (!tipoAceito(tipo)) throw falha(415, 'Mande um arquivo de vídeo ou de áudio.');
  const chave = 0; // o arquivo fica no projeto dessa chave; as perguntas depois usam a mesma
  const k = chaves()[chave];
  const inicio = await pedir(UPLOAD, {
    method: 'POST',
    headers: {
      'x-goog-api-key': k, 'Content-Type': 'application/json',
      'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(tamanho), 'X-Goog-Upload-Header-Content-Type': tipo,
    },
    body: JSON.stringify({ file: { display_name: String(nome || 'arquivo').slice(0, 120) } }),
  }, 60000);
  const urlEnvio = inicio.headers.get('x-goog-upload-url');
  if (!inicio.ok || !urlEnvio) throw erroDoGemini(inicio, await inicio.json().catch(() => ({})));

  const corpo = await fs.openAsBlob(caminho, { type: tipo });
  const envio = await pedir(urlEnvio, {
    method: 'POST',
    headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: corpo,
  }, 60 * 60 * 1000);
  const j = await envio.json().catch(() => ({}));
  if (!envio.ok || !j.file?.name) throw erroDoGemini(envio, j);

  // o Gemini processa o vídeo antes de deixar usar (PROCESSING → ACTIVE)
  let arquivo = j.file;
  const limite = Date.now() + ESPERA_PREPARO();
  while (arquivo.state === 'PROCESSING') {
    if (Date.now() > limite) throw falha(504, 'O Gemini demorou demais para preparar o arquivo. Tente um arquivo menor.');
    await new Promise((r) => setTimeout(r, INTERVALO_PREPARO()));
    const r = await pedir(`${API}/${arquivo.name}`, { headers: { 'x-goog-api-key': k } }, 60000);
    const dado = await r.json().catch(() => ({}));
    if (!r.ok) throw erroDoGemini(r, dado);
    arquivo = dado;
  }
  if (arquivo.state === 'FAILED') throw falha(422, 'O Gemini não conseguiu ler esse arquivo. Tente outro formato, como MP4 ou MP3.');
  return { tipo: 'arquivo', uri: arquivo.uri, mimeType: arquivo.mimeType || tipo, nome: String(nome || 'arquivo').slice(0, 200), chave };
}

/** A parte da mensagem que aponta para o vídeo (arquivo no Gemini ou link do YouTube). */
function parteDaMidia(m) {
  return m.tipo === 'youtube'
    ? { file_data: { file_uri: m.url } }
    : { file_data: { mime_type: m.mimeType, file_uri: m.uri } };
}

async function gerar(midia, cfg, body) {
  const lista = chaves();
  if (!lista.length) throw falha(400, 'Para assistir vídeos e áudios, coloque a chave grátis do Gemini em GEMINI_API_KEY no arquivo .env.');
  // arquivo enviado: só a chave que enviou enxerga. Link do YouTube: qualquer chave serve.
  const ordem = midia.tipo === 'arquivo' ? [Number(midia.chave) || 0] : lista.map((_, i) => i);
  const modelo = modeloDe(cfg);
  let ultimo;
  for (const i of ordem) {
    const k = lista[i];
    if (!k) throw falha(410, 'A chave do Gemini que recebeu esse arquivo saiu do .env. Mande o arquivo de novo.');
    const r = await pedir(`${API}/models/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k },
      body: JSON.stringify(body),
    }, ESPERA());
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { j, modelo };
    ultimo = erroDoGemini(r, j);
    if (r.status !== 429) throw ultimo;
  }
  throw ultimo;
}

const ESQUEMA = {
  type: 'OBJECT',
  properties: {
    titulo: { type: 'STRING', description: 'título curto do vídeo ou áudio, em português' },
    resumo: { type: 'STRING', description: 'resumo falado de 2 a 4 frases' },
    momentos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          tempo: { type: 'STRING', description: 'quando começa, MM:SS ou H:MM:SS' },
          titulo: { type: 'STRING' },
          detalhe: { type: 'STRING', description: 'uma frase' },
        },
        required: ['tempo', 'titulo'],
      },
    },
  },
  required: ['titulo', 'resumo', 'momentos'],
};

const TEMPO_OK = /^\d{1,2}:\d{2}(?::\d{2})?$/;
const limpo = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Arruma o que o Gemini devolveu: campos que faltam, tempos inválidos, listas enormes. */
export function lerAnalise(texto) {
  let d;
  try { d = JSON.parse(String(texto || '').replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { d = null; }
  if (!d || typeof d !== 'object') throw falha(502, 'O Gemini assistiu, mas a resposta veio quebrada. Tente de novo.');
  const momentos = (Array.isArray(d.momentos) ? d.momentos : [])
    .map((m) => ({ tempo: limpo(m?.tempo, 9), titulo: limpo(m?.titulo, 140), detalhe: limpo(m?.detalhe, 400) }))
    .filter((m) => TEMPO_OK.test(m.tempo) && m.titulo)
    .sort((a, b) => segundos(a.tempo) - segundos(b.tempo))
    .slice(0, 15);
  return { titulo: limpo(d.titulo, 120) || 'Vídeo sem título', resumo: limpo(d.resumo, 1500), momentos };
}

/**
 * Assiste ao vídeo (ou ouve o áudio) e devolve o título, o resumo, os momentos com o minuto
 * e o texto que o Jarvis fala.
 */
export async function assistir(midia, cfg = {}) {
  const sys = `Você é ${cfg.nome || 'Jarvis'}, assistente pessoal de ${cfg.usuario || 'quem está usando este computador'}. Hoje é ${dataPorExtenso()}.
Você vai assistir ao vídeo (ou ouvir o áudio) anexado, prestando atenção na imagem, no que é falado e em como é falado.
Responda em português do Brasil, mesmo que o vídeo seja em outra língua.
Devolva: um título curto; um resumo de 2 a 4 frases, sem markdown, que será lido em voz alta; e de 4 a 12 momentos principais em ordem, cada um com o tempo em que começa (MM:SS, ou H:MM:SS se passar de uma hora), um título curto e uma frase de detalhe.
Use só o que está no vídeo. Não invente tempos: se não tiver certeza do segundo exato, use o começo do trecho.`;
  const { j, modelo } = await gerar(midia, cfg, {
    systemInstruction: { parts: [{ text: sys }] },
    contents: [{ role: 'user', parts: [parteDaMidia(midia), { text: 'Assista e faça o resumo com os momentos principais.' }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 4000, responseMimeType: 'application/json', responseSchema: ESQUEMA },
  });
  const texto = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
  if (!texto.trim()) {
    if (j.candidates?.[0]?.finishReason === 'SAFETY' || j.promptFeedback?.blockReason) throw falha(422, 'O Gemini preferiu não analisar esse vídeo.');
    throw falha(502, 'O Gemini não devolveu nada. Tente de novo.');
  }
  const a = lerAnalise(texto);
  const n = a.momentos.length;
  const fala = `${a.resumo}${n ? ` Separei ${n === 1 ? 'um momento' : `${n} momentos`} com o minuto de cada um.` : ''} Pode me perguntar o que quiser sobre ele.`;
  return { ...a, texto: fala.trim(), ia: { provedor: 'Gemini', modelo, reserva: false } };
}

/** Responde uma pergunta sobre o vídeo, voltando nele (não só no resumo). */
export async function perguntar(midia, pergunta, historico = [], cfg = {}) {
  const sys = `Você é ${cfg.nome || 'Jarvis'}, assistente pessoal de ${cfg.usuario || 'quem está usando este computador'}.
Você já assistiu ao vídeo (ou ouviu o áudio) anexado, chamado "${midia.titulo || midia.nome || 'vídeo'}". Responda às perguntas sobre ele em português do Brasil.
Suas respostas são faladas em voz alta: seja curto, 1 a 4 frases, sem markdown, sem listas e sem emojis, a não ser que peçam detalhes.
Quando falar de um trecho, diga em que minuto ele está, no formato MM:SS (ex.: aos 11:27).
Se pedirem uma avaliação (de como alguém falou, por exemplo), seja honesto e prático: o que foi bem, o que melhorar e o que fazer da próxima vez.
Se o vídeo não fala do assunto, diga isso com clareza em vez de inventar.`;
  const contents = [{ role: 'user', parts: [parteDaMidia(midia), { text: 'Este é o vídeo da nossa conversa.' }] }, { role: 'model', parts: [{ text: 'Assisti. Pode perguntar.' }] }];
  for (const h of (historico || []).slice(-10)) {
    if (h && h.texto) contents.push({ role: h.quem === 'eu' ? 'user' : 'model', parts: [{ text: String(h.texto).slice(0, 2000) }] });
  }
  contents.push({ role: 'user', parts: [{ text: String(pergunta).slice(0, 4000) }] });
  const { j, modelo } = await gerar(midia, cfg, {
    systemInstruction: { parts: [{ text: sys }] },
    contents,
    generationConfig: { temperature: 0.5, maxOutputTokens: 1200 },
  });
  const cand = j.candidates?.[0];
  const texto = (cand?.content?.parts || []).map((x) => x.text || '').join('').trim()
    || (cand?.finishReason === 'SAFETY' ? 'Prefiro não responder isso.' : 'Não consegui pensar numa resposta agora.');
  return { texto, ia: { provedor: 'Gemini', modelo, reserva: false } };
}

/** Nota em markdown com o resumo e os momentos (com link para o minuto certo, quando é do YouTube). */
export function notaDoVideo(a, midia, quando) {
  const link = (t) => {
    if (midia.tipo !== 'youtube') return `**${t}**`;
    const s = segundos(t);
    return `[**${t}**](${midia.url}&t=${s}s)`;
  };
  const origem = midia.tipo === 'youtube' ? `[${midia.url}](${midia.url})` : `arquivo ${midia.nome}`;
  const momentos = a.momentos.length
    ? a.momentos.map((m) => `- ${link(m.tempo)} ${m.titulo}${m.detalhe ? ` — ${m.detalhe}` : ''}`).join('\n')
    : '- (o Gemini não separou momentos)';
  return `# ${a.titulo}

Assistido pelo Jarvis em ${quando}, a partir de ${origem}. #video

## Resumo

${a.resumo}

## Momentos

${momentos}
`;
}
