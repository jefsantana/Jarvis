// "O que estão falando sobre X neste mês?": junta as conversas do último mês no Reddit, no Hacker News
// e (com chave opcional) no YouTube, e resume o que as pessoas dizem, com as fontes numeradas.
// Reddit e Hacker News não pedem chave. O YouTube só entra com YOUTUBE_API_KEY no .env.

const ESPERA = 9000;
const DIAS = 30;
const AGENTE = 'jarvis-assistente-pessoal/1.0 (+https://github.com/jefsantana/Jarvis)';

const limpar = (s, max = 300) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, max);
const linkOk = (u) => /^https:\/\//i.test(String(u || ''));

async function pegarJson(url, nome, headers = {}) {
  let r;
  try {
    r = await fetch(url, { headers: { 'User-Agent': AGENTE, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(ESPERA) });
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? `${nome} demorou demais` : `${nome} não respondeu`);
  }
  if (!r.ok) throw new Error(`${nome} recusou o pedido (erro ${r.status})`);
  return r.json();
}

/** Posts mais votados do último mês no Reddit, pela busca pública (sem chave). */
export async function reddit(assunto, qtd = 8) {
  const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(assunto)}&sort=top&t=month&limit=${qtd}&raw_json=1`;
  const j = await pegarJson(url, 'O Reddit');
  return (j?.data?.children || []).map((c) => c?.data).filter((d) => d && d.title && !d.over_18).map((d) => ({
    fonte: 'Reddit',
    onde: d.subreddit ? `r/${String(d.subreddit).slice(0, 40)}` : 'Reddit',
    titulo: limpar(d.title, 200),
    trecho: limpar(d.selftext, 300),
    pontos: Number(d.score) || 0,
    comentarios: Number(d.num_comments) || 0,
    link: d.permalink ? `https://www.reddit.com${String(d.permalink).replace(/^\/?/, '/')}` : null,
    data: Number.isFinite(d.created_utc) ? new Date(d.created_utc * 1000).toISOString() : null,
  }));
}

/** Histórias do último mês no Hacker News, pela busca da Algolia (sem chave). */
export async function hackerNews(assunto, qtd = 8, agora = Date.now()) {
  const desde = Math.floor(agora / 1000) - DIAS * 86400;
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(assunto)}&tags=story&numericFilters=created_at_i>${desde}&hitsPerPage=${qtd}`;
  const j = await pegarJson(url, 'O Hacker News');
  return (j?.hits || []).filter((h) => h && h.title && h.objectID).map((h) => ({
    fonte: 'Hacker News',
    onde: 'Hacker News',
    titulo: limpar(h.title, 200),
    trecho: limpar(h.story_text, 300),
    pontos: Number(h.points) || 0,
    comentarios: Number(h.num_comments) || 0,
    link: `https://news.ycombinator.com/item?id=${encodeURIComponent(h.objectID)}`,
    data: h.created_at || null,
  }));
}

/** Vídeos do último mês no YouTube. Só com YOUTUBE_API_KEY (YouTube Data API, cota grátis). */
export async function youtube(assunto, qtd = 6, agora = Date.now()) {
  const chave = (process.env.YOUTUBE_API_KEY || '').trim();
  if (!chave) return null;
  const desde = new Date(agora - DIAS * 86400000).toISOString();
  const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=relevance&maxResults=${qtd}&publishedAfter=${encodeURIComponent(desde)}&q=${encodeURIComponent(assunto)}&key=${encodeURIComponent(chave)}`;
  const j = await pegarJson(url, 'O YouTube');
  return (j?.items || []).filter((v) => v?.id?.videoId && v.snippet?.title).map((v) => ({
    fonte: 'YouTube',
    onde: v.snippet.channelTitle ? `YouTube, ${limpar(v.snippet.channelTitle, 60)}` : 'YouTube',
    titulo: limpar(v.snippet.title, 200),
    trecho: limpar(v.snippet.description, 300),
    pontos: 0,
    comentarios: 0,
    link: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id.videoId)}`,
    data: v.snippet.publishedAt || null,
  }));
}

/** Busca nas três fontes ao mesmo tempo. Uma fonte que falha não derruba as outras; o motivo vai em `avisos`. */
export async function coletar(assunto, fontes = { reddit, hackerNews, youtube }) {
  const nomes = ['Reddit', 'Hacker News', 'YouTube'];
  const r = await Promise.allSettled([fontes.reddit(assunto), fontes.hackerNews(assunto), fontes.youtube(assunto)]);
  const itens = [], avisos = [], usadas = [];
  r.forEach((x, i) => {
    if (x.status === 'rejected') avisos.push(`${x.reason?.message || `${nomes[i]} falhou`}.`);
    else if (x.value === null) avisos.push('O YouTube fica de fora sem YOUTUBE_API_KEY no .env.');
    else { usadas.push(nomes[i]); itens.push(...x.value.filter((it) => linkOk(it.link))); }
  });
  // as mais comentadas primeiro, sem deixar uma fonte tomar a lista toda
  const porFonte = nomes.map((n) => itens.filter((it) => it.fonte === n).sort((a, b) => (b.comentarios + b.pontos) - (a.comentarios + a.pontos)));
  const ordem = [];
  for (let i = 0; ordem.length < 12 && porFonte.some((l) => l[i]); i++) for (const l of porFonte) if (l[i] && ordem.length < 12) ordem.push(l[i]);
  return { itens: ordem, avisos, usadas };
}

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** O pedido para a IA: as conversas numeradas, para ela resumir e citar [n]. */
export function pedidoDeResumo(assunto, itens) {
  return `Assunto: ${assunto}
Conversas do último mês (Reddit, Hacker News e YouTube), numeradas:
${itens.map((it, i) => `[${i + 1}] ${it.onde}: "${it.titulo}"${it.comentarios ? ` (${it.comentarios} comentários, ${it.pontos} votos)` : ''}${it.trecho ? ` — ${it.trecho}` : ''}`).join('\n')}

Resuma em português do Brasil, em 3 a 5 frases faladas, o que as pessoas estão dizendo sobre o assunto: os temas que mais aparecem, as opiniões que se repetem e onde há discordância. Use só o que está acima. Depois de cada frase, cite entre colchetes os números das conversas em que ela se apoia, assim: [1, 3]. Sem markdown, sem listas e sem emojis. Se as conversas falam de outra coisa, diga isso.`;
}

/** Resumo sem IA: quantas conversas, onde, e as mais comentadas. */
export function resumoLocal(assunto, coleta) {
  const { itens, usadas } = coleta;
  if (!itens.length) {
    const texto = `Não achei conversas sobre ${assunto} no último mês${usadas.length ? ` no ${usadas.join(' nem no ')}` : ''}.`;
    return { texto, partes: [{ texto, fontes: [] }], fontes: [] };
  }
  const porFonte = usadas.map((n) => [n, itens.filter((it) => it.fonte === n).length]).filter(([, k]) => k);
  const abertura = `Achei ${contar(itens.length, 'conversa', 'conversas')} sobre ${assunto} no último mês: ${porFonte.map(([n, k]) => `${k} no ${n}`).join(', ')}.`;
  const top = itens.slice(0, 3);
  const linhas = top.map((it, i) => `${i + 1}. ${it.titulo} (${it.onde}${it.comentarios ? `, ${contar(it.comentarios, 'comentário', 'comentários')}` : ''}).`);
  const fecho = 'Com a chave grátis do Gemini no .env, eu resumo o que as pessoas estão dizendo.';
  return {
    lista: true,
    texto: [abertura, 'As que mais renderam:', ...top.map((it) => `${it.titulo}.`), fecho].join(' '),
    partes: [{ texto: abertura, fontes: [] }, ...linhas.map((t, i) => ({ texto: t, fontes: [i] })), { texto: fecho, fontes: [] }],
    fontes: top.map((it) => ({ titulo: it.onde, url: it.link })),
  };
}

export const fonteDaLista = (it) => ({ titulo: `${it.onde}: ${it.titulo}`.slice(0, 200), url: it.link });

/**
 * Junta as conversas e resume. `escrever(sys, pedido)` é a IA (devolve { texto, ia }); sem ela, o resumo é local.
 * Devolve { consulta, texto, partes, fontes, avisos, usadas, ia }.
 */
export async function oQueFalam(assunto, { escrever = null, extrair, coletarFn = coletar } = {}) {
  const a = String(assunto || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!a) throw Object.assign(new Error('Diga sobre o que você quer saber.'), { status: 400 });
  const coleta = await coletarFn(a);
  const consulta = `O que estão falando sobre ${a}`;
  const base = { consulta, assunto: a, avisos: coleta.avisos, usadas: coleta.usadas };
  if (!coleta.itens.length && !coleta.usadas.length) {
    throw new Error(`Não consegui olhar as conversas agora: ${coleta.avisos.join(' ')}`.trim());
  }
  if (!escrever || !coleta.itens.length) return { ...base, ...resumoLocal(a, coleta), ia: { provedor: 'Modo local', modelo: null, reserva: false } };
  const sys = 'Você resume o que as pessoas estão dizendo na internet sobre um assunto, para ser lido em voz alta. Seja fiel às conversas e não invente.';
  const { texto: bruto, ia } = await escrever(sys, pedidoDeResumo(a, coleta.itens));
  const todas = coleta.itens.map(fonteDaLista);
  const r = extrair(bruto, todas.length);
  return {
    ...base,
    texto: r.texto || String(bruto).trim(),
    partes: r.usadas.length ? r.partes.map((p) => ({ texto: p.texto, fontes: p.fontes.map((i) => r.usadas.indexOf(i)) })) : [{ texto: r.texto || String(bruto).trim(), fontes: [] }],
    fontes: r.usadas.length ? r.usadas.map((i) => todas[i]) : todas.slice(0, 5),
    ia,
  };
}
