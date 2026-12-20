import path from 'node:path';
import { DATA, readJSON, writeJSON } from './util.js';

const FILE = path.join(DATA, 'config.json');

export const PADRAO = {
  nome: 'Jarvis',
  usuario: '',
  personalidade: 'mordomo',
  humor: 40,
  vozAtiva: true,
  voz: 'pt-BR-AntonioNeural',
  velocidade: 0,
  tom: 0,
  modelo: 'gemini-3.5-flash-lite',
  maosLivres: false,
  palavraAtivacao: 'jarvis',
  diasContas: 7,
  avisos: true,
  tema: 'padrao',
  // com a voz ligada, diz uma frase curta quando a resposta demora ("Um momento, senhor.")
  frasesEspera: true,
  // bipes curtos ao acordar, ao abrir o microfone, ao enviar, quando a resposta chega e em erro
  sonsInterface: true,
  // Abertura: ao abrir a tela, botão Iniciar, animação, música própria (gerada no navegador) e uma fala
  abertura: true,
  aberturaMusica: true,
  // voz da fala de abertura: '' = sem fala, 'mesma' = a mesma das respostas (em português), ou o nome de uma voz
  vozAbertura: 'en-GB-RyanNeural',
  // ao ler as notícias, mostra um globo que gira até o lugar de cada uma
  globoNoticias: true,
};

// Temas de cor da tela (as cores ficam em public/style.css e public/app.js)
export const TEMAS = ['padrao', 'oceano', 'aurora', 'lagoa'];

export const PERSONALIDADES = {
  mordomo: 'um mordomo britânico educado, calmo e espirituoso, que chama o usuário de "senhor" de vez em quando',
  amigo: 'um amigo próximo, descontraído e direto, que fala de um jeito leve',
  objetivo: 'um assistente objetivo e profissional, que vai direto ao ponto',
};

export function getConfig() {
  return { ...PADRAO, ...readJSON(FILE, {}) };
}

export function setConfig(parcial) {
  const atual = getConfig();
  const novo = { ...atual };
  for (const k of Object.keys(PADRAO)) {
    if (!(k in parcial)) continue;
    const v = parcial[k], tipo = typeof PADRAO[k];
    if (tipo === 'number') { const n = Number(v); if (Number.isFinite(n)) novo[k] = n; }
    else if (tipo === 'boolean') novo[k] = !!v;
    else novo[k] = String(v ?? '').trim().slice(0, 200);
  }
  // nome, palavra de ativação, voz e modelo apagados por engano voltam ao padrão, em vez de ficar em branco
  for (const k of ['nome', 'palavraAtivacao', 'voz', 'modelo']) if (!novo[k]) novo[k] = PADRAO[k];
  novo.humor = Math.max(0, Math.min(100, novo.humor));
  novo.velocidade = Math.max(-50, Math.min(100, novo.velocidade));
  novo.tom = Math.max(-50, Math.min(50, novo.tom));
  // os mesmos limites do campo em Configurações: de 1 a 31 dias, sem fração
  novo.diasContas = Math.max(1, Math.min(31, Math.round(novo.diasContas)));
  if (!PERSONALIDADES[novo.personalidade]) novo.personalidade = 'mordomo';
  if (!TEMAS.includes(novo.tema)) novo.tema = 'padrao';
  // voz da abertura: sem fala, a mesma das respostas ou um nome de voz no formato das vozes neurais
  if (!['', 'mesma'].includes(novo.vozAbertura) && !/^[a-z]{2,3}(-[A-Za-z]{2,4}){1,2}-[A-Za-z]+Neural$/.test(novo.vozAbertura)) novo.vozAbertura = PADRAO.vozAbertura;
  writeJSON(FILE, novo);
  return novo;
}
