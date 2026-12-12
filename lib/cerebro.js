// O "cérebro": monta o contexto com as notas, chama o Gemini com ferramentas e tem um modo local sem chave.
import * as vault from './vault.js';
import * as google from './google.js';
import { PERSONALIDADES } from './config.js';
import { ymd, hm, dataPorExtenso, saudacao, entenderQuando } from './util.js';

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const temChave = () => !!process.env.GEMINI_API_KEY;

async function gemini(modelo, body) {
  const r = await fetch(`${API}/models/${encodeURIComponent(modelo)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.error?.message || String(r.status);
    if (r.status === 429) throw new Error('O limite grátis do Gemini acabou por agora. Espere um minuto ou troque o modelo em Configurações.');
    if (r.status === 404) throw new Error(`O modelo "${modelo}" não existe mais. Escolha outro em Configurações.`);
    if (r.status === 400 && /API key/i.test(msg)) throw new Error('A chave do Gemini no .env não é válida.');
    throw new Error('Erro do Gemini: ' + msg);
  }
  return j;
}

export async function listarModelos() {
  if (!temChave()) return [];
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } });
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

async function executar(nome, a, ctx) {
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
      const titulo = vault.nomeLimpo(a.titulo);
      const pasta = a.pasta ? a.pasta.split('/').map(vault.nomeLimpo).join('/') + '/' : '';
      let id = pasta + titulo;
      if (vault.noteExists(id)) id = `${id} ${ymd()}`;
      const corpo = a.conteudo.trim().startsWith('#') ? a.conteudo : `# ${titulo}\n\n${a.conteudo}`;
      vault.writeNote(id, corpo.trim() + '\n');
      ctx.acoes.push('notas'); ctx.nota = id.split('/').pop();
      return { ok: true, id };
    }
    case 'acrescentar_na_nota': {
      const achada = vault.findByTitle(a.titulo);
      const id = achada ? achada.id : vault.nomeLimpo(a.titulo);
      vault.appendNote(id, a.texto);
      ctx.acoes.push('notas'); ctx.nota = id.split('/').pop();
      return { ok: true, id };
    }
    case 'buscar_notas': {
      const r = vault.search(a.consulta, 5);
      if (r[0]) ctx.nota = r[0].titulo;
      return { resultados: r.map((x) => ({ titulo: x.titulo, pasta: x.pasta, trecho: x.trecho })) };
    }
    case 'ler_nota': {
      const n = vault.findByTitle(a.titulo);
      if (!n) return { erro: 'Nota não encontrada' };
      ctx.nota = n.titulo;
      return { titulo: n.titulo, conteudo: (vault.readNote(n.id) || '').slice(0, 8000) };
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

function instrucoes(cfg, mensagem) {
  const agora = new Date();
  const humor = cfg.humor < 25 ? 'Quase sem piadas.' : cfg.humor < 60 ? 'Pode fazer um comentário espirituoso de vez em quando.' : 'Seja bem-humorado e brincalhão, sem perder a utilidade.';
  const perfil = vault.findByTitle(cfg.usuario);
  const perfilTxt = perfil ? (vault.readNote(perfil.id) || '').slice(0, 3000) : '';
  const skills = vault.listSkills().filter((s) => s.ativa);
  const listas = vault.resumoListas(agora, cfg.diasContas);
  const notas = vault.search(mensagem, 3).filter((n) => !n.pasta.startsWith('skills'));
  const fmt = (arr, f) => (arr.length ? arr.map(f).join('\n') : '(nada)');
  const texto = `Você é ${cfg.nome}, assistente pessoal de ${cfg.usuario}. Seu jeito: ${PERSONALIDADES[cfg.personalidade]}. ${humor}
Responda sempre em português do Brasil. Suas respostas são faladas em voz alta, então seja curto: 1 a 3 frases, sem listas longas, sem markdown e sem emojis, a não ser que peçam detalhes.
Use as ferramentas para salvar lembretes, contas e notas sempre que o usuário pedir, e confirme o que salvou em uma frase.
Não invente fatos sobre a vida do usuário: use só o que está nas notas, na agenda e nos e-mails. Se não souber, diga que não achou e ofereça criar uma nota.
Você só lê o Gmail e a Agenda; não envia e-mails nem marca compromissos.

Agora: ${dataPorExtenso(agora)}, ${hm(agora)} (data ISO ${ymd(agora)}).

Perfil de ${cfg.usuario}:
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

Notas que podem ajudar nesta pergunta:
${fmt(notas, (n) => `### ${n.titulo}\n${n.conteudo.slice(0, 1800)}`)}`;
  return { texto, notaSugerida: notas[0]?.titulo || null };
}

/** Conversa com o Gemini, deixando ele usar ferramentas por até 5 rodadas. */
export async function conversar(mensagem, historico, cfg) {
  if (!temChave()) return local(mensagem, cfg);
  const { texto: sys, notaSugerida } = instrucoes(cfg, mensagem);
  const ctx = { acoes: [], nota: null };
  const contents = [];
  for (const h of (historico || []).slice(-10)) {
    if (h && h.texto) contents.push({ role: h.quem === 'eu' ? 'user' : 'model', parts: [{ text: String(h.texto).slice(0, 2000) }] });
  }
  contents.push({ role: 'user', parts: [{ text: mensagem }] });
  for (let rodada = 0; rodada < 5; rodada++) {
    const j = await gemini(cfg.modelo, {
      systemInstruction: { parts: [{ text: sys }] },
      contents,
      tools: [{ functionDeclarations: FERRAMENTAS }],
      generationConfig: { temperature: 0.6, maxOutputTokens: 800 },
    });
    const cand = j.candidates?.[0];
    const parts = cand?.content?.parts || [];
    const chamadas = parts.filter((p) => p.functionCall);
    if (!chamadas.length) {
      const resposta = parts.map((p) => p.text || '').join('').trim()
        || (cand?.finishReason === 'SAFETY' ? 'Prefiro não responder isso.' : 'Não consegui pensar numa resposta agora.');
      return { texto: resposta, nota: ctx.nota || notaSugerida, acoes: [...new Set(ctx.acoes)] };
    }
    contents.push(cand.content);
    const respostas = [];
    for (const p of chamadas) {
      let resultado;
      try { resultado = await executar(p.functionCall.name, p.functionCall.args || {}, ctx); }
      catch (e) { resultado = { erro: e.message }; }
      respostas.push({ functionResponse: { name: p.functionCall.name, response: resultado } });
    }
    contents.push({ role: 'user', parts: respostas });
  }
  return { texto: 'Fiz o que pude, mas me enrolei nas ferramentas. Pode repetir de outro jeito?', nota: ctx.nota, acoes: [...new Set(ctx.acoes)] };
}

// ---------- modo local (sem chave do Gemini) ----------
function local(mensagem, cfg) {
  const t = mensagem.trim();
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
    return { texto: `Achei a nota ${achadas[0].titulo}: ${achadas[0].trecho.slice(0, 200)}. Para conversar de verdade, coloque a chave grátis do Gemini no arquivo .env.`, nota: achadas[0].titulo, acoes: [] };
  }
  return { texto: 'Estou no modo local, sem IA. Eu entendo "bom dia", "lembre-me de..." e "anota: ...". Para conversar de verdade, coloque a chave grátis do Gemini no arquivo .env.', nota: null, acoes: [] };
}

function resumoLocal(cfg) {
  const l = vault.resumoListas(new Date(), cfg.diasContas);
  const partes = [`${saudacao()}, ${cfg.usuario}. Hoje é ${dataPorExtenso()}.`];
  if (l.lembretesHoje.length) partes.push(`Você tem ${l.lembretesHoje.length} lembrete${l.lembretesHoje.length > 1 ? 's' : ''} hoje: ${l.lembretesHoje.map((x) => `${x.texto} às ${x.hora}`).join('; ')}.`);
  if (l.lembretesAtrasados.length) partes.push(`${l.lembretesAtrasados.length} lembrete${l.lembretesAtrasados.length > 1 ? 's estão atrasados' : ' está atrasado'}.`);
  if (l.contasAtrasadas.length) partes.push(`Atenção: ${l.contasAtrasadas.map((x) => x.nome).join(', ')} já venceu.`);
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
    if (dados.emails?.total) txt += ` Você tem ${dados.emails.total} e-mails não lidos.`;
    return { texto: txt, nota: 'Lembretes', acoes: [] };
  }
  const pedido = `Faça meu resumo do dia em até 5 frases faladas, começando com "${saudacao()}". Dados em JSON: ${JSON.stringify({
    lembretesHoje: dados.listas.lembretesHoje, lembretesAtrasados: dados.listas.lembretesAtrasados,
    contasVencidas: dados.listas.contasAtrasadas, contasProximas: dados.listas.contasProximas,
    agendaHoje: dados.eventos, emailsNaoLidos: dados.emails && { total: dados.emails.total, assuntos: dados.emails.itens.map((e) => `${e.de}: ${e.assunto}`) },
  })}`;
  return conversar(pedido, [], cfg);
}
