// Testes de "o que estão falando sobre X": Reddit, Hacker News e YouTube com respostas de mentira, sem internet.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const { reddit, hackerNews, youtube, coletar, oQueFalam, resumoLocal, pedidoDeResumo } = await import('../lib/repercussao.js');
const { extrairFontes } = await import('../lib/fontes.js');

const fetchOriginal = globalThis.fetch;
after(() => { globalThis.fetch = fetchOriginal; delete process.env.YOUTUBE_API_KEY; });
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

const REDDIT = { data: { children: [
  { data: { title: 'O que acharam do novo modelo?', subreddit: 'brasil', score: 120, num_comments: 80, permalink: '/r/brasil/comments/abc/x/', selftext: 'Achei <b>rápido</b> &amp; barato', created_utc: 1797000000 } },
  { data: { title: 'Conteúdo adulto', subreddit: 'x', score: 999, num_comments: 999, permalink: '/r/x/1', over_18: true } },
  { data: { title: 'Comparativo de preços', subreddit: 'tecnologia', score: 40, num_comments: 12, permalink: '/r/tecnologia/comments/def/y/' } },
] } };
const HN = { hits: [{ title: 'New model released', objectID: '123', points: 300, num_comments: 150, created_at: '2026-12-10T10:00:00Z' }, { title: 'Sem id' }] };

test('reddit: lê título, comunidade, votos e link, e deixa conteúdo adulto de fora', async () => {
  let url;
  globalThis.fetch = async (u, op) => { url = String(u); assert.match(op.headers['User-Agent'], /jarvis/); return json(REDDIT); };
  const r = await reddit('novo modelo');
  assert.match(url, /^https:\/\/www\.reddit\.com\/search\.json\?q=novo%20modelo&sort=top&t=month/);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { fonte: 'Reddit', onde: 'r/brasil', titulo: 'O que acharam do novo modelo?', trecho: 'Achei rápido & barato', pontos: 120, comentarios: 80, link: 'https://www.reddit.com/r/brasil/comments/abc/x/', data: new Date(1797000000 * 1000).toISOString() });
});

test('hacker news: busca só o último mês e monta o link da discussão', async () => {
  let url;
  globalThis.fetch = async (u) => { url = String(u); return json(HN); };
  const agora = Date.UTC(2026, 11, 20);
  const r = await hackerNews('new model', 8, agora);
  assert.match(url, new RegExp(`created_at_i>${Math.floor(agora / 1000) - 30 * 86400}`));
  assert.equal(r.length, 1);
  assert.equal(r[0].link, 'https://news.ycombinator.com/item?id=123');
});

test('youtube: fica de fora sem chave e usa a chave do .env quando existe', async () => {
  delete process.env.YOUTUBE_API_KEY;
  assert.equal(await youtube('x'), null);
  process.env.YOUTUBE_API_KEY = 'chave-de-teste';
  let url;
  globalThis.fetch = async (u) => { url = String(u); return json({ items: [{ id: { videoId: 'abcdefghijk' }, snippet: { title: 'Review completo', channelTitle: 'Canal Tech', description: 'testei', publishedAt: '2026-12-01T00:00:00Z' } }] }); };
  const r = await youtube('novo modelo');
  assert.match(url, /key=chave-de-teste/);
  assert.equal(r[0].link, 'https://www.youtube.com/watch?v=abcdefghijk');
  assert.equal(r[0].onde, 'YouTube, Canal Tech');
  delete process.env.YOUTUBE_API_KEY;
});

const it = (fonte, n, extra = {}) => ({ fonte, onde: fonte, titulo: `${fonte} ${n}`, trecho: '', pontos: n, comentarios: n, link: `https://exemplo.com/${fonte}/${n}`, data: null, ...extra });

test('coletar: uma fonte que cai não derruba as outras, e a lista mistura as fontes', async () => {
  const r = await coletar('x', {
    reddit: async () => [it('Reddit', 5), it('Reddit', 50), it('Reddit', 9, { link: 'javascript:alert(1)' })],
    hackerNews: async () => { throw new Error('O Hacker News demorou demais'); },
    youtube: async () => null,
  });
  assert.deepEqual(r.usadas, ['Reddit']);
  assert.deepEqual(r.itens.map((x) => x.titulo), ['Reddit 50', 'Reddit 5'], 'mais comentada primeiro, link ruim fora');
  assert.match(r.avisos.join(' '), /Hacker News demorou demais/);
  assert.match(r.avisos.join(' '), /YOUTUBE_API_KEY/);
  const mistura = await coletar('x', { reddit: async () => [it('Reddit', 1), it('Reddit', 2)], hackerNews: async () => [it('Hacker News', 1)], youtube: async () => [] });
  assert.deepEqual(mistura.itens.map((x) => x.fonte), ['Reddit', 'Hacker News', 'Reddit']);
});

test('resumo local: conta as conversas e lê as mais comentadas', () => {
  const r = resumoLocal('o modelo', { itens: [it('Reddit', 9), it('Hacker News', 3)], usadas: ['Reddit', 'Hacker News'] });
  assert.match(r.texto, /^Achei 2 conversas sobre o modelo no último mês: 1 no Reddit, 1 no Hacker News\./);
  assert.match(r.texto, /chave grátis do Gemini/);
  assert.equal(r.partes[1].texto, '1. Reddit 9 (Reddit, 9 comentários).');
  const nada = resumoLocal('xyz', { itens: [], usadas: ['Reddit'] });
  assert.match(nada.texto, /Não achei conversas sobre xyz no último mês no Reddit/);
});

test('o que falam: a IA resume com as fontes citadas, e sem IA o resumo é local', async () => {
  const coletarFn = async () => ({ itens: [it('Reddit', 9), it('Hacker News', 3), it('YouTube', 1)], avisos: [], usadas: ['Reddit', 'Hacker News', 'YouTube'] });
  let pedido;
  const escrever = async (sys, p) => { pedido = p; return { texto: 'A maioria elogia o preço [1, 3]. Há quem reclame da bateria [2].', ia: { provedor: 'Gemini', modelo: 'teste', reserva: false } }; };
  const r = await oQueFalam(' o modelo ', { escrever, extrair: extrairFontes, coletarFn });
  assert.match(pedido, /\[1\] Reddit: "Reddit 9"/);
  assert.equal(r.consulta, 'O que estão falando sobre o modelo');
  assert.equal(r.texto, 'A maioria elogia o preço. Há quem reclame da bateria.');
  assert.deepEqual(r.fontes.map((f) => f.url), ['https://exemplo.com/Reddit/9', 'https://exemplo.com/Hacker News/3', 'https://exemplo.com/YouTube/1'], 'só as citadas');
  assert.deepEqual(r.partes.map((p) => p.fontes.map((i) => r.fontes[i].url.split('/').pop())), [['9', '1'], ['3']], 'cada frase aponta para as conversas certas');
  const local = await oQueFalam('o modelo', { escrever: null, extrair: extrairFontes, coletarFn });
  assert.equal(local.ia.provedor, 'Modo local');
  await assert.rejects(oQueFalam('  ', { extrair: extrairFontes, coletarFn }), /Diga sobre o que/);
  await assert.rejects(oQueFalam('x', { extrair: extrairFontes, coletarFn: async () => ({ itens: [], avisos: ['O Reddit não respondeu.'], usadas: [] }) }), /Não consegui olhar as conversas agora: O Reddit não respondeu/);
  assert.match(pedidoDeResumo('x', [it('Reddit', 2)]), /\(2 comentários, 2 votos\)/);
});
