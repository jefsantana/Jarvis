// Notícias: lê as manchetes de um feed RSS grátis (Google Notícias, sem chave), escolhe as principais
// e monta o resumo falado e numerado. "Conta a 2 inteira" vira uma pesquisa na web sobre aquela notícia.
import { dataPorExtenso } from './util.js';
import { lugarDe, lugarValido, BRASIL } from './lugares.js';

const PT = 'hl=pt-BR&gl=BR&ceid=BR:pt-419';
/** Feeds padrão. Dá para trocar no .env (JARVIS_NOTICIAS_BRASIL, JARVIS_NOTICIAS_MUNDO) por qualquer RSS. */
export const FEEDS = {
  brasil: `https://news.google.com/rss?${PT}`,
  mundo: `https://news.google.com/rss/headlines/section/topic/WORLD?${PT}`,
};
const buscaDe = (assunto) => `https://news.google.com/rss/search?q=${encodeURIComponent(assunto + ' when:7d')}&${PT}`;

const QTD_PADRAO = 5;
const ESPERA_FEED = 10000;
const ORDINAIS = ['Primeira', 'Segunda', 'Terceira', 'Quarta', 'Quinta', 'Sexta', 'Sétima', 'Oitava'];

const linkOk = (u) => /^https?:\/\//i.test(String(u || '').trim());

/** Endereço do feed para o pedido: assunto vira busca; senão Brasil ou mundo (ou o feed do .env). */
export function feedDe({ regiao, assunto } = {}) {
  if (assunto) return buscaDe(assunto);
  const r = regiao === 'mundo' ? 'mundo' : 'brasil';
  const doEnv = (process.env[r === 'mundo' ? 'JARVIS_NOTICIAS_MUNDO' : 'JARVIS_NOTICIAS_BRASIL'] || '').trim();
  return linkOk(doEnv) ? doEnv : FEEDS[r];
}

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Tira CDATA, etiquetas HTML e códigos como &amp; e &#233; do texto do feed. */
function limpar(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, e) => ENTIDADES[e])
    .replace(/\s+/g, ' ')
    .trim();
}
const campo = (item, nome) => {
  const m = item.match(new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${nome}>`, 'i'));
  return m ? limpar(m[1]) : '';
};

/** Lê os itens de um RSS: título, fonte, link e data. Sem biblioteca, só o que o Jarvis precisa. */
export function lerRss(xml) {
  const itens = [];
  for (const m of String(xml || '').matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const bruto = m[1];
    let titulo = campo(bruto, 'title');
    let fonte = campo(bruto, 'source');
    // o Google Notícias põe a fonte no fim do título: "Título - G1"
    const traco = titulo.lastIndexOf(' - ');
    if (traco > 0) {
      const fim = titulo.slice(traco + 3).trim();
      if (!fonte || fim.toLowerCase() === fonte.toLowerCase()) { fonte = fonte || fim; titulo = titulo.slice(0, traco).trim(); }
    }
    const link = campo(bruto, 'link');
    const data = new Date(campo(bruto, 'pubDate'));
    if (!titulo) continue;
    itens.push({ titulo: titulo.slice(0, 300), fonte: fonte.slice(0, 100), link: linkOk(link) ? link : null, data: isNaN(data) ? null : data.toISOString() });
  }
  return itens;
}

const chave = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60);
/** As primeiras manchetes, sem repetir a mesma notícia contada por dois sites. */
export function escolher(itens, qtd = QTD_PADRAO) {
  const vistas = new Set(), r = [];
  for (const it of itens) {
    const k = chave(it.titulo);
    if (!k || vistas.has(k)) continue;
    vistas.add(k); r.push(it);
    if (r.length >= qtd) break;
  }
  return r;
}

const sobre = ({ regiao, assunto }) => (assunto ? `sobre ${assunto}` : regiao === 'mundo' ? 'do mundo' : 'do Brasil');

/** O texto falado e as partes da tela, com cada notícia ligada à sua fonte. */
export function montarResumo(itens, pedido = {}) {
  const de = sobre(pedido);
  if (!itens.length) {
    const texto = `Não achei notícias ${de} agora. Tente de novo daqui a pouco${pedido.assunto ? ' ou com outras palavras' : ''}.`;
    return { texto, partes: [{ texto, fontes: [] }], fontes: [] };
  }
  const um = itens.length === 1;
  const abertura = um ? `Achei uma notícia ${de}.` : `Estas são as ${itens.length} principais notícias ${de} agora.`;
  // a fonte de cada uma aparece na tela; na fala fica só a manchete, para a lista não cansar
  const fala = itens.map((it, i) => `${um ? '' : `${ORDINAIS[i] || `Notícia ${i + 1}`}: `}${it.titulo.replace(/[.!?…]+$/, '')}.`);
  const fecho = um ? 'Se quiser, diga "conta inteira" e eu detalho.' : 'Se quiser saber mais de uma delas, diga, por exemplo, "conta a 2 inteira".';
  return {
    lista: true,
    texto: [abertura, ...fala, fecho].join(' '),
    // a mesma fala em pedaços: a tela fala uma notícia de cada vez e gira o globo até ela
    falas: [abertura, ...fala, fecho],
    partes: [{ texto: abertura, fontes: [] }, ...itens.map((it, i) => ({ texto: `${i + 1}. ${it.titulo}${it.fonte ? ` (${it.fonte})` : ''}`, fontes: [i] }))],
    fontes: itens.map((it) => ({ titulo: it.fonte || 'notícia', url: it.link })),
  };
}

/**
 * Põe em cada notícia o lugar onde ela acontece, para o globo: primeiro pela lista de lugares,
 * depois (se houver) pela função `localizar`, que recebe os títulos que faltaram e devolve um lugar para cada.
 * Notícia do Brasil sem lugar citado fica no Brasil.
 */
export async function marcarLugares(itens, { regiao, assunto } = {}, localizar = null) {
  for (const it of itens) it.lugar = lugarDe(it.titulo);
  const faltam = itens.filter((it) => !it.lugar);
  if (faltam.length && localizar) {
    try {
      const achados = await localizar(faltam.map((it) => it.titulo));
      faltam.forEach((it, i) => { it.lugar = lugarValido(achados?.[i]); });
    } catch { /* sem lugar, o globo só não gira para essa */ }
  }
  if (regiao !== 'mundo' && !assunto) for (const it of itens) it.lugar = it.lugar || { ...BRASIL };
  return itens;
}

/**
 * Busca as manchetes e devolve o resumo pronto para falar e mostrar.
 * pedido: { regiao: 'brasil' | 'mundo', assunto?: string, qtd?: number }
 * opcoes.localizar: função opcional que acha o lugar das manchetes que a lista de lugares não conhece.
 */
export async function manchetes(pedido = {}, opcoes = {}) {
  const assunto = String(pedido.assunto || '').trim().slice(0, 100);
  const regiao = pedido.regiao === 'mundo' ? 'mundo' : 'brasil';
  const qtd = Math.min(8, Math.max(1, Number(pedido.qtd) || QTD_PADRAO));
  let r;
  try {
    r = await fetch(feedDe({ regiao, assunto }), { headers: { 'User-Agent': 'Jarvis (assistente pessoal)' }, signal: AbortSignal.timeout(ESPERA_FEED) });
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error('O site de notícias demorou demais para responder. Tente de novo.');
    throw new Error('Não deu para buscar as notícias. Confira a internet.');
  }
  if (!r.ok) throw new Error(`O site de notícias não respondeu (erro ${r.status}). Tente daqui a pouco.`);
  const itens = escolher(lerRss(await r.text()), qtd);
  await marcarLugares(itens, { regiao, assunto }, opcoes.localizar);
  const consulta = assunto ? `Notícias sobre ${assunto}` : `Notícias ${regiao === 'mundo' ? 'do mundo' : 'do Brasil'} de ${dataPorExtenso()}`;
  return { consulta, regiao, assunto: assunto || null, itens, ...montarResumo(itens, { regiao, assunto }) };
}

/** A pergunta que vai para a pesquisa na web quando pedem uma notícia inteira. */
export function pedidoDeDetalhe(n) {
  const quando = n.data ? ` publicada em ${new Date(n.data).toLocaleDateString('pt-BR')}` : '';
  return `Conte com detalhes esta notícia${quando}, com o contexto e o que se sabe até agora: "${n.titulo}"${n.fonte ? ` (${n.fonte})` : ''}.`;
}

/** Confere a notícia que a tela mandou de volta (título, fonte, link, data), sem confiar no que chegou. */
export function noticiaDoPedido(corpo = {}) {
  const titulo = String(corpo.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!titulo) return null;
  const data = corpo.data ? new Date(corpo.data) : null;
  return {
    numero: Number.isInteger(corpo.numero) ? corpo.numero : null,
    titulo,
    fonte: String(corpo.fonte || '').replace(/\s+/g, ' ').trim().slice(0, 100),
    link: linkOk(corpo.link) ? String(corpo.link).trim().slice(0, 2000) : null,
    data: data && !isNaN(data) ? data.toISOString() : null,
  };
}
