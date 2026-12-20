// O "cérebro": monta o contexto com as notas, chama a IA (Gemini e reservas) com ferramentas e tem um modo local sem chave.
import * as vault from './vault.js';
import * as google from './google.js';
import { PERSONALIDADES } from './config.js';
import { ymd, hm, dataPorExtenso, saudacao, entenderQuando, contagem } from './util.js';
import { extrairFontes, inserirCitacoesWeb } from './fontes.js';

const API = 'https://generativelanguage.googleapis.com/v1beta';

// Se a IA não responder em tanto tempo, desiste e passa para a próxima (em vez de ficar "pensando" para sempre).
const ESPERA_IA = Number(process.env.JARVIS_ESPERA_IA || 60) * 1000;
async function pedirIA(url, opcoes, nome) {
  try {
    return await fetch(url, { ...opcoes, signal: AbortSignal.timeout(ESPERA_IA) });
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error(`O ${nome} demorou demais para responder.`);
    throw new Error(`Não deu para falar com o ${nome}. Confira a internet.`);
  }
}

// Chaves do Gemini: pode pôr mais de uma separada por vírgula (projetos diferentes = mais cota grátis).
const chavesGemini = () => (process.env.GEMINI_API_KEY || '').split(',').map((k) => k.trim()).filter(Boolean);

// IAs reserva com API no formato da OpenAI. Só entram se a chave estiver no .env.
const RESERVAS = [
  { id: 'groq', nome: 'Groq', chave: 'GROQ_API_KEY', modelo: 'GROQ_MODEL', padrao: 'openai/gpt-oss-20b', url: 'https://api.groq.com/openai/v1/chat/completions' },
  { id: 'mistral', nome: 'Mistral', chave: 'MISTRAL_API_KEY', modelo: 'MISTRAL_MODEL', padrao: 'mistral-small-latest', url: 'https://api.mistral.ai/v1/chat/completions' },
  { id: 'openai', nome: 'OpenAI', chave: 'OPENAI_API_KEY', modelo: 'OPENAI_MODEL', padrao: 'gpt-4o-mini', url: 'https://api.openai.com/v1/chat/completions' },
];

/** IAs configuradas, na ordem em que o Jarvis tenta: Gemini primeiro, depois as reservas. */
export function provedores(cfg = {}) {
  const lista = [];
  if (chavesGemini().length) lista.push({ id: 'gemini', nome: 'Gemini', modelo: cfg.modelo || 'gemini-3.5-flash-lite' });
  for (const r of RESERVAS) {
    const chave = (process.env[r.chave] || '').trim();
    if (chave) lista.push({ id: r.id, nome: r.nome, modelo: (process.env[r.modelo] || '').trim() || r.padrao, url: r.url, chave });
  }
  return lista;
}
export const temChave = () => provedores().length > 0;
export const temGemini = () => chavesGemini().length > 0;
/** Só nome e modelo, para mostrar na tela (nunca a chave). */
export const resumoIAs = (cfg) => provedores(cfg).map((p) => ({ provedor: p.nome, modelo: p.modelo }));
const IA_LOCAL = { provedor: 'Modo local', modelo: null, reserva: false };

async function gemini(modelo, body) {
  const chaves = chavesGemini();
  let ultimo;
  for (let i = 0; i < chaves.length; i++) {
    const r = await pedirIA(`${API}/models/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chaves[i] },
      body: JSON.stringify(body),
    }, 'Gemini');
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const msg = j.error?.message || String(r.status);
    if (r.status === 429) ultimo = new Error('O limite grátis do Gemini acabou por agora. Espere um minuto ou troque o modelo em Configurações.');
    else if (r.status === 404) throw new Error(`O modelo "${modelo}" não existe mais. Escolha outro em Configurações.`);
    else if ((r.status === 400 || r.status === 403) && /API key|permission/i.test(msg)) ultimo = new Error('A chave do Gemini no .env não é válida.');
    else throw new Error('Erro do Gemini: ' + msg);
  }
  throw ultimo || new Error('Sem chave do Gemini.');
}

export async function listarModelos() {
  if (!temGemini()) return [];
  const r = await pedirIA(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': chavesGemini()[0] } }, 'Gemini');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Não deu para listar os modelos: ' + (j.error?.message || r.status));
  return (j.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !/tts|image|embedding|live|transcribe/.test(m.name))
    .map((m) => ({ id: m.name.replace(/^models\//, ''), nome: m.displayName || m.name }));
}

// ---------- ferramentas que a IA pode usar ----------
const FERRAMENTAS = [
  { name: 'criar_lembrete', description: 'Cria um lembrete na lista de lembretes do usuário.',
    parameters: { type: 'object', properties: { texto: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-DD' }, hora: { type: 'string', description: 'HH:MM, 24h' }, repetir: { type: 'string', enum: ['nenhum', 'diario', 'semanal', 'mensal', 'anual'] } }, required: ['texto', 'data', 'hora'] } },
  { name: 'criar_conta', description: 'Adiciona uma conta a pagar (boleto, fatura, mensalidade).',
    parameters: { type: 'object', properties: { nome: { type: 'string' }, vencimento: { type: 'string', description: 'AAAA-MM-DD' }, valor: { type: 'string', description: 'ex.: R$ 120,00' }, repetir: { type: 'string', enum: ['nenhum', 'mensal', 'anual'] } }, required: ['nome', 'vencimento'] } },
  { name: 'criar_nota', description: 'Cria uma nota nova em markdown na memória. Use [[Título]] para ligar a outras notas.',
    parameters: { type: 'object', properties: { titulo: { type: 'string' }, conteudo: { type: 'string' }, pasta: { type: 'string', description: 'opcional, ex.: Projetos' } }, required: ['titulo', 'conteudo'] } },
  { name: 'acrescentar_na_nota', description: 'Acrescenta texto no fim de uma nota existente (ou cria se não existir).',
    parameters: { type: 'object', properties: { titulo: { type: 'string' }, texto: { type: 'string' } }, required: ['titulo', 'texto'] } },
  { name: 'buscar_notas', description: 'Procura nas notas do usuário por palavras.',
    parameters: { type: 'object', properties: { consulta: { type: 'string' } }, required: ['consulta'] } },
  { name: 'ler_nota', description: 'Lê o conteúdo completo de uma nota pelo título.',
    parameters: { type: 'object', properties: { titulo: { type: 'string' } }, required: ['titulo'] } },
  { name: 'ler_agenda', description: 'Lê os compromissos da Google Agenda do usuário.',
    parameters: { type: 'object', properties: { dias: { type: 'integer', description: 'quantos dias a partir de hoje, 1 a 14' } } } },
  { name: 'ler_emails', description: 'Lê remetente e assunto dos e-mails do Gmail. Somente leitura.',
    parameters: { type: 'object', properties: { quantidade: { type: 'integer' }, consulta: { type: 'string', description: 'busca do Gmail, padrão is:unread in:inbox' } } } },
];

/** Guarda a nota na lista de fontes desta resposta e devolve o número dela ([1], [2]...). */
function registrarFonte(ctx, nota) {
  let i = ctx.fontes.findIndex((f) => f.id === nota.id);
  if (i < 0) { ctx.fontes.push({ id: nota.id, titulo: nota.titulo }); i = ctx.fontes.length - 1; }
  return i + 1;
}

/** Texto de um argumento da IA, ou erro claro se ela esqueceu um campo obrigatório. */
function campo(a, nome, obrigatorio = true) {
  const v = a?.[nome];
  const txt = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  if (obrigatorio && !txt) throw new Error(`Faltou o campo "${nome}".`);
  return txt;
}

async function executar(nome, a, ctx) {
  a = a && typeof a === 'object' ? a : {};
  switch (nome) {
    case 'criar_lembrete': {
      const it = vault.addItem('lembretes', { texto: a.texto, data: a.data, hora: a.hora, repetir: a.repetir === 'nenhum' ? null : a.repetir });
      ctx.acoes.push('lembretes'); ctx.nota = 'Lembretes';
      return { ok: true, lembrete: it };
    }
    case 'criar_conta': {
      const it = vault.addItem('contas', { nome: a.nome, data: a.vencimento, valor: a.valor, repetir: a.repetir === 'nenhum' ? null : a.repetir });
      ctx.acoes.push('contas'); ctx.nota = 'Contas';
      return { ok: true, conta: it };
    }
    case 'criar_nota': {
      const titulo = vault.nomeLimpo(campo(a, 'titulo'));
      const conteudo = campo(a, 'conteudo');
      const pastaTxt = campo(a, 'pasta', false);
      const pasta = pastaTxt ? pastaTxt.split('/').map(vault.nomeLimpo).join('/') + '/' : '';
      let id = pasta + titulo;
      if (vault.noteExists(id)) id = `${id} ${ymd()}`;
      const corpo = conteudo.startsWith('#') ? conteudo : `# ${titulo}\n\n${conteudo}`;
      vault.writeNote(id, corpo.trim() + '\n');
      ctx.acoes.push('notas'); ctx.nota = id.split('/').pop();
      return { ok: true, id };
    }
    case 'acrescentar_na_nota': {
      const titulo = campo(a, 'titulo'), texto = campo(a, 'texto');
      const achada = vault.findByTitle(titulo);
      const id = achada ? achada.id : vault.nomeLimpo(titulo);
      vault.appendNote(id, texto);
      ctx.acoes.push('notas'); ctx.nota = id.split('/').pop();
      return { ok: true, id };
    }
    case 'buscar_notas': {
      const r = vault.search(campo(a, 'consulta'), 5).filter((x) => !x.pasta.startsWith('skills'));
      if (r[0]) ctx.nota = r[0].titulo;
      return { resultados: r.map((x) => ({ fonte: registrarFonte(ctx, x), titulo: x.titulo, pasta: x.pasta, trecho: x.trecho })) };
    }
    case 'ler_nota': {
      const n = vault.findByTitle(campo(a, 'titulo'));
      if (!n) return { erro: 'Nota não encontrada' };
      ctx.nota = n.titulo;
      return { fonte: registrarFonte(ctx, n), titulo: n.titulo, conteudo: (vault.readNote(n.id) || '').slice(0, 8000) };
    }
    case 'ler_agenda': {
      if (!google.status().conectado) return { erro: 'Google Agenda não está conectada. O usuário pode conectar em Configurações.' };
      return { eventos: await google.eventos(Math.min(14, Math.max(1, a.dias || 1))) };
    }
    case 'ler_emails': {
      if (!google.status().conectado) return { erro: 'Gmail não está conectado. O usuário pode conectar em Configurações.' };
      return await google.emails(Math.min(10, a.quantidade || 5), a.consulta || 'is:unread in:inbox');
    }
    default: return { erro: 'Ferramenta desconhecida' };
  }
}

function instrucoes(cfg, mensagem, opts = {}) {
  const agora = new Date();
  const humor = cfg.humor < 25 ? 'Quase sem piadas.' : cfg.humor < 60 ? 'Pode fazer um comentário espirituoso de vez em quando.' : 'Seja bem-humorado e brincalhão, sem perder a utilidade.';
  const perfil = vault.perfil(cfg.usuario);
  const perfilTxt = perfil ? (vault.readNote(perfil.id) || '').slice(0, 3000) : '';
  const skills = vault.listSkills().filter((s) => s.ativa);
  const listas = vault.resumoListas(agora, cfg.diasContas);
  let notas;
  if (opts.nota) {
    // conversa sobre uma nota só: ela é a única fonte
    const conteudo = vault.readNote(opts.nota);
    if (conteudo == null) throw Object.assign(new Error('Essa nota não existe mais.'), { status: 404 });
    const partes = opts.nota.split('/');
    notas = [{ id: opts.nota, titulo: partes[partes.length - 1], pasta: partes.slice(0, -1).join('/'), conteudo, limite: 12000 }];
  } else {
    notas = vault.search(mensagem, 6).filter((n) => !n.pasta.startsWith('skills')).slice(0, 4);
  }
  const fmt = (arr, f) => (arr.length ? arr.map(f).join('\n') : '(nada)');
  const texto = `Você é ${cfg.nome}, assistente pessoal de ${cfg.usuario || 'quem está usando este computador'}. Seu jeito: ${PERSONALIDADES[cfg.personalidade]}. ${humor}
Responda sempre em português do Brasil. Suas respostas são faladas em voz alta, então seja curto: 1 a 3 frases, sem listas longas, sem markdown e sem emojis, a não ser que peçam detalhes.
Use as ferramentas para salvar lembretes, contas e notas sempre que o usuário pedir, e confirme o que salvou em uma frase.
Não invente fatos sobre a vida do usuário: use só o que está nas notas, na agenda e nos e-mails. Se não souber, diga que não achou e ofereça criar uma nota.
Fontes: cada nota abaixo tem um número. Quando usar uma informação de uma nota (ou de uma nota que você leu ou buscou com as ferramentas, que também trazem o número em "fonte"), escreva o número entre colchetes logo depois da frase, assim: A reunião é na terça [1]. Se usar duas notas na mesma frase, escreva [1, 2]. Não use colchetes para mais nada. Se a pergunta é sobre as notas do usuário e nenhuma nota responde, diga com clareza que não achou isso nas notas, sem inventar e sem citar número.${opts.nota ? `
Esta conversa é sobre a nota "${notas[0].titulo}" [1]. Responda só com base nela e cite [1]. Se a resposta não está na nota, diga que a nota não fala disso.` : ''}
Você só lê o Gmail e a Agenda; não envia e-mails nem marca compromissos.

Agora: ${dataPorExtenso(agora)}, ${hm(agora)} (data ISO ${ymd(agora)}).

Perfil do usuário${cfg.usuario ? ` (${cfg.usuario})` : ''}:
${perfilTxt || '(sem nota de perfil)'}

Lembretes atrasados:
${fmt(listas.lembretesAtrasados, (x) => `- ${x.data} ${x.hora || ''} ${x.texto}`)}
Lembretes de hoje:
${fmt(listas.lembretesHoje, (x) => `- ${x.hora || ''} ${x.texto}`)}
Contas vencidas:
${fmt(listas.contasAtrasadas, (x) => `- ${x.data} ${x.nome} ${x.valor}`)}
Contas dos próximos dias:
${fmt(listas.contasProximas, (x) => `- ${x.data} ${x.nome} ${x.valor}`)}

Skills ativas (siga quando o pedido combinar):
${fmt(skills, (s) => `## ${s.nome} (quando: ${s.quando || 'quando fizer sentido'})\n${s.corpo.slice(0, 1500)}`)}

${opts.nota ? 'Nota desta conversa' : 'Notas que podem ajudar nesta pergunta'}:
${fmt(notas, (n, i) => `### [${i + 1}] ${n.titulo}${n.pasta ? ` (pasta ${n.pasta})` : ''}\n${n.conteudo.slice(0, n.limite || 1800)}`)}`;
  return { texto, notaSugerida: notas[0]?.titulo || null, fontes: notas.map((n) => ({ id: n.id, titulo: n.titulo })) };
}

const FIZ_O_QUE_PUDE = 'Fiz o que pude, mas me enrolei nas ferramentas. Pode repetir de outro jeito?';

/** Uma conversa no Gemini, deixando ele usar ferramentas por até 5 rodadas. */
async function rodadaGemini(p, sys, historico, mensagem, ctx) {
  const contents = [];
  for (const h of (historico || []).slice(-10)) {
    if (h && h.texto) contents.push({ role: h.quem === 'eu' ? 'user' : 'model', parts: [{ text: String(h.texto).slice(0, 2000) }] });
  }
  contents.push({ role: 'user', parts: [{ text: mensagem }] });
  for (let rodada = 0; rodada < 5; rodada++) {
    const j = await gemini(p.modelo, {
      systemInstruction: { parts: [{ text: sys }] },
      contents,
      tools: [{ functionDeclarations: FERRAMENTAS }],
      generationConfig: { temperature: 0.6, maxOutputTokens: 800 },
    });
    const cand = j.candidates?.[0];
    const parts = cand?.content?.parts || [];
    const chamadas = parts.filter((x) => x.functionCall);
    if (!chamadas.length) {
      return parts.map((x) => x.text || '').join('').trim()
        || (cand?.finishReason === 'SAFETY' ? 'Prefiro não responder isso.' : 'Não consegui pensar numa resposta agora.');
    }
    contents.push(cand.content);
    const respostas = [];
    for (const c of chamadas) {
      let resultado;
      try { resultado = await executar(c.functionCall.name, c.functionCall.args || {}, ctx); }
      catch (e) { resultado = { erro: e.message }; }
      respostas.push({ functionResponse: { name: c.functionCall.name, response: resultado } });
    }
    contents.push({ role: 'user', parts: respostas });
  }
  return FIZ_O_QUE_PUDE;
}

const FERRAMENTAS_OPENAI = FERRAMENTAS.map((f) => ({ type: 'function', function: { name: f.name, description: f.description, parameters: f.parameters } }));

/** Uma conversa numa IA reserva (Groq, Mistral ou OpenAI), com as mesmas ferramentas. */
async function rodadaReserva(p, sys, historico, mensagem, ctx) {
  const messages = [{ role: 'system', content: sys }];
  for (const h of (historico || []).slice(-10)) {
    if (h && h.texto) messages.push({ role: h.quem === 'eu' ? 'user' : 'assistant', content: String(h.texto).slice(0, 2000) });
  }
  messages.push({ role: 'user', content: mensagem });
  for (let rodada = 0; rodada < 5; rodada++) {
    const corpo = { model: p.modelo, messages, tools: FERRAMENTAS_OPENAI, temperature: 0.6 };
    // modelos que "pensam" (como os do Groq) gastam parte do limite antes de responder
    corpo[p.id === 'openai' ? 'max_completion_tokens' : 'max_tokens'] = p.id === 'groq' ? 2000 : 800;
    const r = await pedirIA(p.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.chave}` },
      body: JSON.stringify(corpo),
    }, p.nome);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 429) throw new Error(`O limite do ${p.nome} acabou por agora.`);
      if (r.status === 401) throw new Error(`A chave do ${p.nome} no .env não é válida.`);
      throw new Error(`Erro do ${p.nome}: ${j.error?.message || j.message || r.status}`);
    }
    const msg = j.choices?.[0]?.message || {};
    const chamadas = msg.tool_calls || [];
    if (!chamadas.length) return String(msg.content || '').trim() || 'Não consegui pensar numa resposta agora.';
    messages.push({ role: 'assistant', content: msg.content || '', tool_calls: chamadas });
    for (const c of chamadas) {
      let args = {};
      try { args = JSON.parse(c.function?.arguments || '{}'); } catch { /* argumentos quebrados: segue vazio */ }
      let resultado;
      try { resultado = await executar(c.function?.name, args, ctx); }
      catch (e) { resultado = { erro: e.message }; }
      const resposta = { role: 'tool', tool_call_id: c.id, content: JSON.stringify(resultado) };
      if (p.id === 'mistral') resposta.name = c.function?.name;
      messages.push(resposta);
    }
  }
  return FIZ_O_QUE_PUDE;
}

/**
 * Conversa com a IA. Tenta o Gemini e, se ele falhar (limite, chave), passa para a próxima IA do .env.
 * A resposta traz `ia`: qual provedor e modelo responderam, para mostrar na tela.
 */
export async function conversar(mensagem, historico, cfg, opts = {}) {
  const lista = provedores(cfg);
  if (!lista.length) return { ...local(mensagem, cfg, opts), ia: IA_LOCAL };
  const { texto: sys, notaSugerida, fontes: base } = instrucoes(cfg, mensagem, opts);
  let erro;
  for (let i = 0; i < lista.length; i++) {
    const p = lista[i];
    const ctx = { acoes: [], nota: null, fontes: base.map((f) => ({ ...f })) };
    try {
      const bruto = p.id === 'gemini'
        ? await rodadaGemini(p, sys, historico, mensagem, ctx)
        : await rodadaReserva(p, sys, historico, mensagem, ctx);
      const { texto, partes, fontes } = comFontes(bruto, ctx.fontes);
      return { texto, partes, fontes, nota: fontes[0]?.titulo || ctx.nota || notaSugerida, acoes: [...new Set(ctx.acoes)], ia: { provedor: p.nome, modelo: p.modelo, reserva: i > 0 } };
    } catch (e) {
      erro = e;
      // se essa IA já salvou algo, não repete o pedido em outra (evita lembrete duplicado)
      if (ctx.acoes.length) break;
      if (i < lista.length - 1) console.warn(`  ${p.nome} falhou (${e.message}). Tentando ${lista[i + 1].nome}.`);
    }
  }
  throw erro;
}

/**
 * Tira as marcas [n] do texto (para a voz não ler "colchete um") e devolve só as notas citadas,
 * com as partes da resposta apontando para elas.
 */
export function comFontes(bruto, lista) {
  const r = extrairFontes(bruto, lista.length);
  const novo = new Map(r.usadas.map((antigo, i) => [antigo, i]));
  return {
    texto: r.texto || String(bruto || '').trim(),
    partes: r.usadas.length ? r.partes.map((p) => ({ texto: p.texto, fontes: p.fontes.map((i) => novo.get(i)) })) : [],
    fontes: r.usadas.map((i) => lista[i]),
  };
}

// ---------- modo local (sem chave do Gemini) ----------
function local(mensagem, cfg, opts = {}) {
  const t = mensagem.trim();
  if (opts.nota) {
    const conteudo = vault.readNote(opts.nota);
    if (conteudo == null) throw Object.assign(new Error('Essa nota não existe mais.'), { status: 404 });
    const titulo = opts.nota.split('/').pop();
    const termos = vault.normaliza(t).split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 2);
    const paragrafos = conteudo.replace(/^---[\s\S]*?---\s*/, '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
    let melhor = paragrafos[0] || '', nota = -1;
    for (const p of paragrafos) {
      const n = vault.normaliza(p);
      const s = termos.reduce((acc, x) => acc + (n.includes(x) ? 1 : 0), 0);
      if (s > nota) { nota = s; melhor = p; }
    }
    const trecho = melhor.replace(/\s+/g, ' ').slice(0, 280);
    const fonte = { id: opts.nota, titulo };
    return { texto: `Na nota ${titulo}: ${trecho}`, partes: [{ texto: `Na nota ${titulo}: ${trecho}`, fontes: [0] }], fontes: [fonte], nota: titulo, acoes: [] };
  }
  const n = vault.normaliza(t);
  if (/^(bom dia|boa tarde|boa noite|resumo)/.test(n)) return { texto: resumoLocal(cfg), nota: 'Lembretes', acoes: [] };
  let m = t.match(/^(?:me\s+)?lembr[ae](?:-me|r)?\s+(?:de\s+|que\s+)?(.+)$/i);
  if (m) {
    const q = entenderQuando(m[1]);
    const textoLem = (q ? q.resto : m[1]).replace(/^(de|que)\s+/i, '').replace(/\s+(às|as|para|pra)$/i, '').trim();
    const data = q ? q.data : ymd(), hora = q ? q.hora : '09:00';
    vault.addItem('lembretes', { texto: textoLem || m[1], data, hora });
    return { texto: `Anotado: ${textoLem || m[1]}, em ${data.split('-').reverse().join('/')} às ${hora}.`, nota: 'Lembretes', acoes: ['lembretes'] };
  }
  m = t.match(/^(?:anota|anote|nota|guarda|guarde)[:\s]+(.+)$/i);
  if (m) {
    vault.appendNote('Caixa de entrada', `- ${ymd()} ${hm()}: ${m[1]}`);
    return { texto: 'Guardei na Caixa de entrada.', nota: 'Caixa de entrada', acoes: ['notas'] };
  }
  const achadas = vault.search(t, 1);
  if (achadas[0]) {
    const trecho = `Achei a nota ${achadas[0].titulo}: ${achadas[0].trecho.slice(0, 200)}.`;
    return {
      texto: `${trecho} Para conversar de verdade, coloque a chave grátis do Gemini no arquivo .env.`,
      partes: [{ texto: trecho, fontes: [0] }, { texto: 'Para conversar de verdade, coloque a chave grátis do Gemini no arquivo .env.', fontes: [] }],
      fontes: [{ id: achadas[0].id, titulo: achadas[0].titulo }], nota: achadas[0].titulo, acoes: [],
    };
  }
  return { texto: 'Estou no modo local, sem IA. Eu entendo "bom dia", "lembre-me de..." e "anota: ...". Para conversar de verdade, coloque a chave grátis do Gemini no arquivo .env.', nota: null, acoes: [] };
}

function resumoLocal(cfg) {
  const l = vault.resumoListas(new Date(), cfg.diasContas);
  const partes = [`${saudacao()}${cfg.usuario ? `, ${cfg.usuario}` : ''}. Hoje é ${dataPorExtenso()}.`];
  if (l.lembretesHoje.length) partes.push(`Você tem ${l.lembretesHoje.length} lembrete${l.lembretesHoje.length > 1 ? 's' : ''} hoje: ${l.lembretesHoje.map((x) => `${x.texto} às ${x.hora}`).join('; ')}.`);
  if (l.lembretesAtrasados.length) partes.push(`${l.lembretesAtrasados.length} lembrete${l.lembretesAtrasados.length > 1 ? 's estão atrasados' : ' está atrasado'}.`);
  if (l.contasAtrasadas.length) partes.push(`Atenção: ${l.contasAtrasadas.map((x) => x.nome).join(', ')} já ${l.contasAtrasadas.length > 1 ? 'venceram' : 'venceu'}.`);
  const logo = l.contasProximas.filter((x) => x.dias <= 3);
  if (logo.length) partes.push(`Contas chegando: ${logo.map((x) => `${x.nome} ${x.dias === 0 ? 'hoje' : x.dias === 1 ? 'amanhã' : `em ${x.dias} dias`}`).join(', ')}.`);
  if (partes.length === 1) partes.push('Nada pendente por enquanto. Dia tranquilo.');
  return partes.join(' ');
}

/** O "bom dia": junta lembretes, contas, agenda e e-mails num resumo falado. */
export async function bomDia(cfg) {
  const dados = { listas: vault.resumoListas(new Date(), cfg.diasContas), eventos: null, emails: null };
  if (google.status().conectado) {
    dados.eventos = await google.eventos(1).catch(() => null);
    dados.emails = await google.emails(5).catch(() => null);
  }
  if (!temChave()) {
    let txt = resumoLocal(cfg);
    if (dados.eventos?.length) txt += ` Na agenda: ${dados.eventos.map((e) => `${e.titulo}${e.diaInteiro ? '' : ' às ' + hm(new Date(e.inicio))}`).join('; ')}.`;
    if (dados.emails?.total) txt += ` Você tem ${contagem(dados.emails.total, 'e-mail não lido', 'e-mails não lidos')}.`;
    return { texto: txt, nota: 'Lembretes', acoes: [], ia: IA_LOCAL };
  }
  const pedido = `Faça meu resumo do dia em até 5 frases faladas, começando com "${saudacao()}". Dados em JSON: ${JSON.stringify({
    lembretesHoje: dados.listas.lembretesHoje, lembretesAtrasados: dados.listas.lembretesAtrasados,
    contasVencidas: dados.listas.contasAtrasadas, contasProximas: dados.listas.contasProximas,
    agendaHoje: dados.eventos, emailsNaoLidos: dados.emails && { total: dados.emails.total, assuntos: dados.emails.itens.map((e) => `${e.de}: ${e.assunto}`) },
  })}`;
  return conversar(pedido, [], cfg);
}

// ---------- texto simples, sem ferramentas ----------
/**
 * Pede um texto à IA (Gemini e, se ele falhar, as reservas), sem ferramentas e sem as notas.
 * Usado para resumir o que vem de fora, como as conversas da internet. Devolve { texto, ia } ou null sem chave.
 */
export async function escreverTexto(sys, pedido, cfg = {}) {
  const lista = provedores(cfg);
  if (!lista.length) return null;
  let erro;
  for (let i = 0; i < lista.length; i++) {
    const p = lista[i];
    try {
      let texto;
      if (p.id === 'gemini') {
        const j = await gemini(p.modelo, {
          systemInstruction: { parts: [{ text: sys }] },
          contents: [{ role: 'user', parts: [{ text: pedido }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 900 },
        });
        texto = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim();
      } else {
        const corpo = { model: p.modelo, messages: [{ role: 'system', content: sys }, { role: 'user', content: pedido }], temperature: 0.4 };
        corpo[p.id === 'openai' ? 'max_completion_tokens' : 'max_tokens'] = p.id === 'groq' ? 2000 : 900;
        const r = await pedirIA(p.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.chave}` }, body: JSON.stringify(corpo) }, p.nome);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(r.status === 429 ? `O limite do ${p.nome} acabou por agora.` : `Erro do ${p.nome}: ${j.error?.message || r.status}`);
        texto = String(j.choices?.[0]?.message?.content || '').trim();
      }
      if (!texto) throw new Error(`O ${p.nome} não respondeu nada.`);
      return { texto, ia: { provedor: p.nome, modelo: p.modelo, reserva: i > 0 } };
    } catch (e) {
      erro = e;
      if (i < lista.length - 1) console.warn(`  ${p.nome} falhou (${e.message}). Tentando ${lista[i + 1].nome}.`);
    }
  }
  throw erro;
}

// ---------- onde é cada notícia (para o globo) ----------
/**
 * Pede ao Gemini o lugar de cada manchete que a lista de lugares não conhece.
 * Uma chamada só, resposta em JSON, e desiste rápido: o globo não pode atrasar as notícias.
 */
export async function localizarManchetes(titulos, cfg = {}) {
  if (!temGemini() || !titulos?.length) return [];
  const pedido = `Para cada manchete abaixo, diga a cidade ou o país onde o fato acontece, com latitude e longitude aproximadas.
Se não der para saber, use null. Responda só um JSON: uma lista na mesma ordem, cada item {"nome": "...", "lat": 0, "lon": 0} ou null.
${titulos.map((t, i) => `${i + 1}. ${String(t).slice(0, 300)}`).join('\n')}`;
  const espera = new Promise((_, rejeitar) => setTimeout(() => rejeitar(new Error('demorou')), 8000));
  const j = await Promise.race([gemini(cfg.modelo || 'gemini-3.5-flash-lite', {
    contents: [{ role: 'user', parts: [{ text: pedido }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 600, responseMimeType: 'application/json' },
  }), espera]);
  const txt = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim();
  const lista = JSON.parse(txt.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  return Array.isArray(lista) ? lista : [];
}

// ---------- pesquisa na web (Google Search dentro do Gemini, sem chave nova) ----------
const REDIRECIONADOR = 'vertexaisearch.cloud.google.com';

/** O Gemini devolve links de redirecionamento do Google; aqui tentamos achar o endereço real do site. */
async function linkReal(url) {
  try {
    const u = new URL(url);
    if (u.hostname !== REDIRECIONADOR) return url;
    const r = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(4000) });
    const destino = r.headers.get('location');
    if (destino && /^https?:\/\//i.test(destino)) return destino;
  } catch { /* fica o link do Google mesmo */ }
  return url;
}

/**
 * Pesquisa na internet com a ferramenta de busca do Google no próprio Gemini e devolve
 * um resumo curto, as partes com as fontes citadas e a lista de sites.
 */
export async function pesquisarWeb(consulta, cfg) {
  const q = String(consulta || '').trim().slice(0, 500);
  if (!q) throw Object.assign(new Error('Escreva o que pesquisar.'), { status: 400 });
  if (!temGemini()) throw Object.assign(new Error('A pesquisa na web usa o Gemini. Coloque a chave grátis em GEMINI_API_KEY no arquivo .env.'), { status: 400 });
  const modelo = (process.env.GEMINI_PESQUISA_MODEL || '').trim() || cfg.modelo || 'gemini-3.5-flash-lite';
  const sys = `Você pesquisa na internet para ${cfg.usuario || 'o usuário'}. Hoje é ${dataPorExtenso()}.
Responda em português do Brasil com um resumo claro de 3 a 6 frases, sem markdown, sem listas e sem emojis.
Use só o que achou na pesquisa. Se as fontes discordarem ou estiverem velhas, diga isso.`;
  const j = await gemini(modelo, {
    systemInstruction: { parts: [{ text: sys }] },
    contents: [{ role: 'user', parts: [{ text: q }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 1200 },
  });
  const cand = j.candidates?.[0];
  const bruto = (cand?.content?.parts || []).map((x) => x.text || '').join('').trim();
  if (!bruto) throw new Error('A pesquisa não trouxe resposta. Tente de outro jeito.');
  const meta = cand?.groundingMetadata || {};
  const sites = (meta.groundingChunks || []).map((c) => c.web).filter((w) => w && /^https?:\/\//i.test(w.uri || ''));
  const fontes = await Promise.all(sites.slice(0, 10).map(async (w) => ({ titulo: String(w.title || w.domain || 'site').slice(0, 200), url: await linkReal(w.uri) })));
  // só cita o que existe na lista
  const supports = (meta.groundingSupports || []).map((s) => ({ ...s, groundingChunkIndices: (s.groundingChunkIndices || []).filter((i) => i < fontes.length) }));
  const r = extrairFontes(inserirCitacoesWeb(bruto, supports), fontes.length);
  return {
    consulta: q,
    texto: r.texto,
    partes: r.usadas.length ? r.partes : [{ texto: r.texto, fontes: [] }],
    fontes,
    buscas: (meta.webSearchQueries || []).slice(0, 5).map(String),
    ia: { provedor: 'Gemini + Google', modelo, reserva: false },
  };
}
