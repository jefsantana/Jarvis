// Voz grátis com as vozes neurais da Microsoft (as mesmas do Edge), via msedge-tts.
import { createRequire } from 'node:module';
import { semMarkdown } from './util.js';
const require = createRequire(import.meta.url);

// O pacote da voz é carregado só quando precisa. Sem ele (npm install não rodado),
// o servidor abre do mesmo jeito e a tela cai na voz do próprio navegador.
let edge;
function msedge() {
  if (edge === undefined) {
    try { edge = require('msedge-tts'); } catch { edge = null; }
  }
  if (!edge) throw Object.assign(new Error('A voz do servidor não está instalada. Rode npm install.'), { status: 503 });
  return edge;
}

// Lista usada se não der para buscar a lista completa da Microsoft.
export const VOZES_PADRAO = [
  { id: 'pt-BR-AntonioNeural', nome: 'Antonio (masculina, Brasil)' },
  { id: 'pt-BR-FranciscaNeural', nome: 'Francisca (feminina, Brasil)' },
  { id: 'pt-BR-ThalitaMultilingualNeural', nome: 'Thalita (feminina, Brasil, multilíngue)' },
  { id: 'pt-PT-DuarteNeural', nome: 'Duarte (masculina, Portugal)' },
  { id: 'pt-PT-RaquelNeural', nome: 'Raquel (feminina, Portugal)' },
  { id: 'en-GB-RyanNeural', nome: 'Ryan (masculina, inglês britânico)' },
  { id: 'en-US-AndrewMultilingualNeural', nome: 'Andrew (masculina, multilíngue)' },
  { id: 'en-US-BrianMultilingualNeural', nome: 'Brian (masculina, multilíngue)' },
];

let cacheVozes = null;
export async function listarVozes() {
  if (cacheVozes) return cacheVozes;
  try {
    const { MsEdgeTTS } = msedge();
    const tts = new MsEdgeTTS();
    const todas = await tts.getVoices();
    const filtradas = todas
      .filter((v) => /^pt-/.test(v.Locale) || /Multilingual/.test(v.ShortName) || /^en-GB/.test(v.Locale))
      .map((v) => ({ id: v.ShortName, nome: `${v.FriendlyName.replace(/^Microsoft\s+/, '').replace(/\s+Online.*$/, '')} (${v.Gender === 'Male' ? 'masculina' : 'feminina'}, ${v.Locale})` }));
    if (filtradas.length) cacheVozes = filtradas;
  } catch { /* sem internet ou serviço fora: usa a lista padrão */ }
  return cacheVozes || VOZES_PADRAO;
}

const VOZ_PADRAO = 'pt-BR-AntonioNeural';
const limitar = (n, min, max) => (Number.isFinite(Number(n)) ? Math.max(min, Math.min(max, Math.round(Number(n)))) : 0);

/**
 * Confere o que chega da tela antes de mandar para a Microsoft: nome de voz no formato certo
 * (senão usa a padrão), velocidade de -50 a 100 e tom de -50 a 50, os mesmos limites das Configurações.
 */
export function opcoesDeVoz({ voz, velocidade, tom } = {}) {
  return {
    voz: /^[a-z]{2,3}(-[A-Za-z]{2,4}){1,2}-[A-Za-z]+Neural$/.test(String(voz || '')) ? String(voz) : VOZ_PADRAO,
    velocidade: limitar(velocidade, -50, 100),
    tom: limitar(tom, -50, 50),
  };
}

/**
 * Texto longo demais para uma fala: corta no fim da última frase que cabe (ou no último espaço),
 * para a voz não parar no meio de uma palavra.
 */
export function cortarParaVoz(texto, max = 3000) {
  const t = String(texto || '');
  if (t.length <= max) return t;
  const pedaco = t.slice(0, max);
  const fimFrase = Math.max(pedaco.lastIndexOf('. '), pedaco.lastIndexOf('! '), pedaco.lastIndexOf('? '));
  if (fimFrase > max / 2) return pedaco.slice(0, fimFrase + 1);
  const espaco = pedaco.lastIndexOf(' ');
  return espaco > max / 2 ? pedaco.slice(0, espaco) : pedaco;
}

/** Gera MP3 do texto. velocidade e tom em porcentagem (-50 a 100). */
export async function falar(texto, opcoes = {}) {
  const { voz, velocidade, tom } = opcoesDeVoz(opcoes);
  const limpo = cortarParaVoz(semMarkdown(texto))
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (!limpo) throw Object.assign(new Error('Nada para falar'), { status: 400 });
  const { MsEdgeTTS, OUTPUT_FORMAT } = msedge();
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voz, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const sinal = (n) => (n >= 0 ? `+${n}%` : `${n}%`);
  const { audioStream } = tts.toStream(limpo, { rate: sinal(velocidade), pitch: sinal(tom) });
  const partes = [];
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('A voz demorou demais para responder')), 30000);
    audioStream.on('data', (c) => partes.push(c));
    audioStream.on('end', () => { clearTimeout(t); resolve(); });
    audioStream.on('close', () => { clearTimeout(t); resolve(); });
    audioStream.on('error', (e) => { clearTimeout(t); reject(e); });
  });
  try { tts.close(); } catch { /* já fechado */ }
  const buf = Buffer.concat(partes);
  if (!buf.length) throw new Error('A voz não devolveu áudio');
  return buf;
}
