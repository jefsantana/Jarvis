// ============================================================
//  Jarvis · demonstração no navegador
//  Faz o papel do server.js sem servidor e sem chave de IA: usa o mesmo código de lib/
//  (notas, mapa, lembretes, contas, skills, histórico e o modo local), com um "disco"
//  de mentira guardado no localStorage. As notas vêm de modelo-memoria/ e demo/notas/.
// ============================================================
import fs, { apagarTudo } from './shims/fs.js';
import path from './shims/path.js';
import * as vault from '../lib/vault.js';
import * as cerebro from '../lib/cerebro.js';
import { getConfig, setConfig, PERSONALIDADES } from '../lib/config.js';
import { criarHistorico } from '../lib/historico.js';
import { ymd, hm, addDays, dataPorExtenso, saudacao, semMarkdown } from '../lib/util.js';
import { notaDaPesquisa } from '../lib/fontes.js';
import NOTAS from 'notas-exemplo';

const IA_DEMO = { provedor: 'Demonstração', modelo: 'notas de exemplo', reserva: false };
const AVISO = 'Esta é a demonstração: respondo só com as notas de exemplo. Instalado no seu computador, com a chave grátis do Gemini, eu converso de verdade.';
const historico = criarHistorico();

// ---------- primeira visita: notas de exemplo, lembretes e contas com datas de agora ----------
function semear() {
  if (fs.existsSync(vault.VAULT) && vault.listNotes().length) return;
  for (const [rel, texto] of Object.entries(NOTAS)) {
    const full = path.join(vault.VAULT, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, texto);
  }
  const hoje = ymd();
  const quando = (d) => ({ data: ymd(d), hora: hm(d) });
  const lem = [
    { texto: 'Regar o manjericão', ...quando(daquiA(0.5)), repetir: 'diario' },
    { texto: 'Ligar para o eletricista sobre a tomada da cozinha', ...quando(daquiA(2)) },
    { texto: 'Aula de violão', data: addDays(hoje, 1), hora: '19:00', repetir: 'semanal' },
    { texto: 'Reservar a pousada das férias', data: addDays(hoje, 2), hora: '10:00' },
    { texto: 'Limpar o filtro do ar-condicionado', data: addDays(hoje, 4), hora: '09:00' },
  ];
  const contas = [
    { nome: 'Conta de luz', data: addDays(hoje, 1), valor: 'R$ 182,40', repetir: 'mensal' },
    { nome: 'Internet', data: addDays(hoje, 3), valor: 'R$ 99,90', repetir: 'mensal' },
    { nome: 'Academia', data: addDays(hoje, 6), valor: 'R$ 89,00', repetir: 'mensal' },
    { nome: 'Seguro do carro', data: addDays(hoje, 20), valor: 'R$ 210,00', repetir: 'mensal' },
  ];
  lem.forEach((x) => vault.addItem('lembretes', x));
  contas.forEach((x) => vault.addItem('contas', x));
  // na demonstração a voz começa desligada (dá para ligar no botão VOZ)
  setConfig({ vozAtiva: false, avisos: false });
}
semear();

// ---------- agenda e e-mails de exemplo (o Jarvis de verdade lê do Google, só leitura) ----------
/** Um horário daqui a algumas horas, em meia hora cheia, para a demonstração sempre parecer "de hoje". */
function daquiA(horas) { const d = new Date(Date.now() + horas * 3600e3); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); return d; }
function eventosDemo() {
  let horas = [daquiA(1), daquiA(3), daquiA(5)];
  if (ymd(horas[2]) !== ymd()) horas = [[9, 30], [14, 0], [16, 30]].map(([h, m]) => { const d = new Date(); d.setHours(h, m, 0, 0); return d; });
  return [
    { titulo: 'Reunião de planejamento', inicio: horas[0].toISOString(), local: 'Online', diaInteiro: false },
    { titulo: 'Conversa com a equipe', inicio: horas[1].toISOString(), local: 'Escritório', diaInteiro: false },
    { titulo: 'Dentista', inicio: horas[2].toISOString(), local: '', diaInteiro: false },
  ];
}
const emailsDemo = () => ({
  total: 3,
  itens: [
    { de: 'Pousada Mar Azul', assunto: 'Confirmação da sua reserva de janeiro', previa: 'Sua reserva de 10 a 17 de janeiro está confirmada. O check-in começa às 14h.' },
    { de: 'Escola de música', assunto: 'Material da aula de quarta', previa: 'Segue a partitura da música nova. Traga o violão afinado.' },
    { de: 'Loja de plantas', assunto: 'Seu pedido de adubo saiu para entrega', previa: 'O pedido chega em até dois dias úteis.' },
  ],
});

// ---------- conversa simulada ----------
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** As linhas de uma nota que mais combinam com a pergunta, já sem markdown. */
function linhasBoas(conteudo, termos, quantas = 1) {
  const linhas = conteudo.replace(/^---[\s\S]*?---\s*/, '').split(/\r?\n/)
    .filter((l) => !/^\s*#/.test(l))
    .map((l) => semMarkdown(l.replace(/^\s*[-*]\s+(\[[ xX]\]\s+)?/, '')).replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 3);
  const pontos = linhas.map((l, i) => ({ l, i, s: termos.reduce((acc, t) => acc + (vault.normaliza(l).includes(t) ? 1 : 0), 0) }));
  const melhores = pontos.slice().sort((a, b) => b.s - a.s || a.i - b.i).slice(0, quantas).sort((a, b) => a.i - b.i);
  return melhores.map(({ l }) => {
    const curta = l.length > 170 ? l.slice(0, 170).replace(/\s+\S*$/, '') + '…' : l;
    return /[.!?…:]$/.test(curta) ? curta : curta + '.';
  }).join(' ');
}

const COMUNS = new Set(('como das dos das para pra por que qual quais quando onde sobre minha meu minhas meus sua seu suas seus voce isso isto esta este essa esse aqui tem tenho fazer faco preciso quero posso pode mais muito muita tudo algo alguma algum nas nos num numa uma com sem ate foi ser estou esta sao era fale fala diga me mim eles elas ela ele the and what how').split(' '));

function respostaDemo(msg, cfg) {
  const n = vault.normaliza(msg);
  if (/^(oi|ola|e ai|opa|hey|hello|fala)\b/.test(n)) {
    return { texto: `Olá! Eu sou o ${cfg.nome || 'Jarvis'}. Nesta demonstração eu uso só as notas de exemplo do mapa. Pergunte sobre as plantas, a rotina, as receitas ou as férias, ou peça "bom dia", "lembre-me de..." e "anota: ...".`, nota: 'Perfil', acoes: [] };
  }
  if (/(quem e voce|o que voce (faz|sabe)|como (voce )?funciona|^ajuda|o que da para fazer)/.test(n)) {
    return {
      texto: 'Sou um assistente pessoal que guarda tudo em notas .md e mostra as ligações entre elas neste mapa. No computador, eu converso com a IA grátis do Gemini, falo com voz natural, leio sua agenda e seus e-mails e crio lembretes. Aqui na demonstração, eu respondo a partir das notas de exemplo.',
      nota: 'Bem-vindo', acoes: [],
    };
  }
  // só as palavras que importam ("como cuido das plantas?" vira "cuido plantas")
  const termos = n.split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 2 && !COMUNS.has(t));
  const achadas = termos.length ? vault.search(termos.join(' '), 3) : [];
  if (achadas.length > 1) for (let i = achadas.length - 1; i > 0; i--) if (achadas[i].score < achadas[0].score / 3) achadas.splice(i, 1);
  if (!achadas.length) {
    return {
      texto: `Não achei nada sobre isso nas notas de exemplo. Experimente perguntar sobre as plantas, a caminhada, o bolo de cenoura ou as férias na praia. ${AVISO}`,
      nota: null, acoes: [],
    };
  }
  // as notas a mais só entram se tiverem uma linha que diga algo (não só um link)
  for (let i = achadas.length - 1; i > 0; i--) if (linhasBoas(achadas[i].conteudo, termos, 1).length < 25) achadas.splice(i, 1);
  const partes = achadas.map((a, i) => ({ texto: `${i === 0 ? 'Achei nas suas notas. Em' : 'Em'} ${a.titulo}: ${linhasBoas(a.conteudo, termos, i === 0 ? 3 : 1)}`, fontes: [i] }));
  partes.push({ texto: AVISO, fontes: [] });
  return { texto: partes.map((p) => p.texto).join(' '), partes, fontes: achadas.map((a) => ({ id: a.id, titulo: a.titulo })), nota: achadas[0].titulo, acoes: [] };
}

function sobreNota(msg, id) {
  const titulo = id.split('/').pop();
  const termos = vault.normaliza(msg).split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 2 && !COMUNS.has(t));
  const texto = `Na nota ${titulo}: ${linhasBoas(vault.readNote(id) || '', termos, 3)}`;
  return { texto, partes: [{ texto, fontes: [0] }], fontes: [{ id, titulo }], nota: titulo, acoes: [] };
}

async function bomDia(cfg) {
  const r = await cerebro.bomDia(cfg); // modo local: lembretes e contas de verdade das notas
  const ev = eventosDemo();
  r.texto += ` Na agenda: ${ev.map((e) => `${e.titulo} às ${hm(new Date(e.inicio))}`).join('; ')}. Você tem ${emailsDemo().total} e-mails não lidos.`;
  return { ...r, ia: IA_DEMO };
}

async function conversar(corpo) {
  const msg = String(corpo.mensagem || '').trim().slice(0, 4000);
  if (!msg) throw erro(400, 'Mensagem vazia');
  const cfg = getConfig();
  let conv = null;
  if (corpo.conversa) { try { conv = historico.ler(String(corpo.conversa)); } catch { conv = null; } }
  const nota = corpo.nota ? String(corpo.nota) : conv?.nota || null;
  if (nota && vault.readNote(nota) == null) throw erro(404, 'Essa nota não existe mais.');
  await espera(450 + Math.random() * 500); // dá tempo de ver o anel "pensando"
  let r;
  if (!nota && /^(bom dia|boa tarde|boa noite|resumo)/.test(vault.normaliza(msg))) r = await bomDia(cfg);
  else {
    r = nota ? sobreNota(msg, nota) : await cerebro.conversar(msg, [], cfg); // modo local do Jarvis: lembretes e "anota:"
    if (!nota && !r.acoes?.length) r = respostaDemo(msg, cfg);
  }
  r = { ...r, ia: IA_DEMO };
  try { vault.logConversa(msg, r.texto, cfg.usuario, cfg.nome); } catch { /* segue */ }
  let conversa = null;
  try {
    const titulo = nota && !conv ? `Sobre ${nota.split('/').pop()}: ${msg}` : undefined;
    conversa = historico.acrescentar(conv?.id, [{ quem: 'eu', texto: msg }, { quem: 'jarvis', texto: r.texto, fontes: r.fontes, partes: r.partes }], { titulo, nota }).id;
  } catch { /* segue */ }
  return { ...r, conversa, notaFoco: nota };
}

// ---------- rotas (as mesmas do server.js) ----------
function erro(status, msg) { return Object.assign(new Error(msg), { status }); }
const rotas = [];
const rota = (metodo, padrao, fn) => rotas.push({ metodo, re: new RegExp('^' + padrao.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

rota('GET', '/api/estado', () => ({
  config: getConfig(), personalidades: Object.keys(PERSONALIDADES), temChave: true, temGemini: false,
  ias: [{ provedor: IA_DEMO.provedor, modelo: IA_DEMO.modelo }],
  google: { configurado: false, conectado: false, email: null, redirectUri: '' },
  memoria: 'Só neste navegador (demonstração)', versao: '1.0.0', pin: false, demo: true,
}));
rota('GET', '/api/config', () => getConfig());
rota('PUT', '/api/config', ({ corpo }) => setConfig(corpo));

rota('GET', '/api/grafo', () => vault.graph(getConfig().usuario));
rota('GET', '/api/notas', () => vault.listNotes());
rota('GET', '/api/notas/:id', ({ p }) => {
  const conteudo = vault.readNote(p.id);
  if (conteudo == null) throw erro(404, 'Nota não encontrada');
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

for (const tipo of ['lembretes', 'contas']) {
  rota('GET', `/api/${tipo}`, () => vault.listItems(tipo));
  rota('POST', `/api/${tipo}`, ({ corpo }) => vault.addItem(tipo, corpo));
  rota('PATCH', `/api/${tipo}/:id`, ({ p, corpo }) => ({ ok: vault.toggleItem(tipo, p.id, corpo.feito) }));
  rota('DELETE', `/api/${tipo}/:id`, ({ p }) => ({ ok: vault.deleteItem(tipo, p.id) }));
}

rota('GET', '/api/skills', () => vault.listSkills());
rota('POST', '/api/skills', ({ corpo }) => ({ ok: true, id: vault.createSkill(corpo) }));
rota('PATCH', '/api/skills/:id', ({ p, corpo }) => { vault.setSkillActive(p.id, !!corpo.ativa); return { ok: true }; });

rota('GET', '/api/hoje', () => {
  const cfg = getConfig();
  return {
    data: ymd(), extenso: dataPorExtenso(), saudacao: `${saudacao()}${cfg.usuario ? `, ${cfg.usuario}` : ''}`,
    ...vault.resumoListas(new Date(), cfg.diasContas),
    google: { configurado: true, conectado: true, email: null }, eventos: eventosDemo(), emails: emailsDemo(),
    erros: ['Agenda e e-mails acima são de exemplo. No seu computador, o Jarvis lê o Google Agenda e o Gmail, só leitura.'],
  };
});
rota('POST', '/api/bomdia', async () => { await espera(500); return bomDia(getConfig()); });

rota('POST', '/api/chat', ({ corpo }) => conversar(corpo));
rota('GET', '/api/conversas', () => historico.listar());
rota('GET', '/api/conversas/:id', ({ p }) => historico.ler(p.id));
rota('PATCH', '/api/conversas/:id', ({ p, corpo }) => historico.renomear(p.id, corpo.titulo));
rota('DELETE', '/api/conversas/:id', ({ p }) => ({ ok: historico.apagar(p.id) }));
rota('DELETE', '/api/conversas', () => ({ ok: true, apagadas: historico.apagarTodas() }));

rota('POST', '/api/pesquisa', async () => {
  await espera(300);
  throw erro(400, 'A pesquisa na web usa o Gemini com a sua chave, então fica desligada na demonstração. Instalado no seu computador, ela resume a pesquisa e mostra as fontes.');
});
rota('POST', '/api/noticias', async () => {
  await espera(300);
  throw erro(400, 'Na demonstração não dá para buscar as notícias. Instalado no seu computador, eu leio as principais manchetes do Brasil, do mundo ou de um assunto, numeradas, e conto a que você escolher.');
});
rota('POST', '/api/noticias/detalhe', async () => { await espera(300); throw erro(400, 'Na demonstração não dá para buscar as notícias.'); });
rota('POST', '/api/repercussao', async () => {
  await espera(300);
  throw erro(400, 'Na demonstração não dá para ver o que estão falando na internet. Instalado no seu computador, eu olho o Reddit, o Hacker News e o YouTube do último mês e resumo as conversas.');
});
rota('GET', '/api/godseye', () => ({ url: 'http://localhost:4173/', aberto: false, demo: true }));
rota('POST', '/api/pesquisa/salvar', ({ corpo }) => {
  const consulta = String(corpo.consulta || '').trim().slice(0, 500);
  if (!consulta) throw erro(400, 'Falta o assunto da pesquisa');
  const id = 'Pesquisas/' + vault.nomeLimpo(consulta).slice(0, 80);
  vault.writeNote(id, notaDaPesquisa({ consulta, partes: [], fontes: [], buscas: [] }, `${ymd()} ${hm()}`));
  return { ok: true, id };
});
// sem voz do servidor: a tela cai sozinha na voz do próprio navegador
rota('POST', '/api/midia/youtube', async () => {
  await espera(400);
  throw erro(400, 'Na demonstração não dá para assistir vídeos. Instalado no seu computador, com a chave grátis do Gemini, eu assisto, resumo com os minutos e respondo perguntas sobre o vídeo.');
});
rota('POST', '/api/falar', () => { throw erro(503, 'Na demonstração a voz é a do navegador.'); });
rota('GET', '/api/vozes', () => []);
rota('GET', '/api/modelos', () => []);
rota('POST', '/api/pin', () => ({ ok: true }));
rota('POST', '/api/google/desconectar', () => ({ ok: true }));

async function responder(metodo, url, corpoTexto) {
  for (const r of rotas) {
    if (r.metodo !== metodo) continue;
    const m = url.pathname.match(r.re);
    if (!m) continue;
    let p;
    try { p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); } catch { throw erro(400, 'Endereço inválido'); }
    let corpo = {};
    if (corpoTexto) { try { corpo = JSON.parse(corpoTexto); } catch { throw erro(400, 'Pedido inválido'); } }
    return r.fn({ url, p, corpo });
  }
  throw erro(404, 'Na demonstração isso não está disponível.');
}

// ---------- troca o fetch('/api/...') da tela por este "servidor" ----------
const fetchOriginal = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (entrada, init = {}) => {
  const bruto = typeof entrada === 'string' ? entrada : entrada?.url;
  let url;
  try { url = new URL(bruto, location.href); } catch { return fetchOriginal(entrada, init); }
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return fetchOriginal(entrada, init);
  const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  try {
    return json(200, await responder((init.method || 'GET').toUpperCase(), url, init.body));
  } catch (e) {
    return json(e.status || 500, { erro: e.message || 'Erro inesperado' });
  }
};

// ---------- barra da demonstração ----------
function prepararBarra() {
  document.body.classList.add('demo');
  const b = document.getElementById('demoReset');
  if (b) b.onclick = () => {
    if (!confirm('Apagar o que você mudou e voltar às notas de exemplo?')) return;
    apagarTudo();
    try { ['jarvis.tema', 'jarvis.modos', 'jarvis.dimensao'].forEach((k) => localStorage.removeItem(k)); } catch { /* nada */ }
    location.reload();
  };
  // textos de Configurações que falam do .env: troca pela explicação da demonstração
  const textos = {
    cfgIA: '<p>Na demonstração não há IA de verdade: as respostas vêm das notas de exemplo. Instalado no seu computador, o Jarvis usa a chave grátis do Gemini (e, se quiser, Groq, Mistral ou OpenAI como reserva).</p>',
    cfgGoogle: '<p>Na demonstração, a agenda e os e-mails da tela Hoje são de exemplo. No seu computador, o Jarvis conecta ao Gmail e ao Google Agenda só para ler.</p>',
    cfgMem: '<p>Nesta demonstração, as notas ficam só neste navegador. Use Recomeçar, na barra de cima, para voltar às notas de exemplo.</p><p>No seu computador, elas ficam numa pasta de arquivos .md que abre no Obsidian.</p>',
  };
  for (const [id, html] of Object.entries(textos)) {
    const el = document.getElementById(id);
    if (!el) continue;
    const trocar = () => { if (el.dataset.demo !== el.innerHTML.length + '') { el.innerHTML = html; el.dataset.demo = el.innerHTML.length + ''; } };
    new MutationObserver(trocar).observe(el, { childList: true });
    trocar();
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prepararBarra);
else prepararBarra();
