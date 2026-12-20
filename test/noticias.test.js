// Testes das notícias: leitura do RSS, escolha das manchetes e o resumo falado. Nunca chamam a internet.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const { lerRss, escolher, montarResumo, feedDe, FEEDS, manchetes, noticiaDoPedido, pedidoDeDetalhe } = await import('../lib/noticias.js');

const fetchOriginal = globalThis.fetch;
after(() => { globalThis.fetch = fetchOriginal; delete process.env.JARVIS_NOTICIAS_MUNDO; });

const item = (titulo, fonte, link = 'https://exemplo.com/n', data = 'Sun, 20 Dec 2026 18:00:00 GMT') =>
  `<item><title>${titulo}</title><link>${link}</link><pubDate>${data}</pubDate><source url="https://exemplo.com">${fonte}</source></item>`;
const RSS = `<?xml version="1.0"?><rss><channel><title>Destaques</title>
${item('Chuva forte atinge o litoral de SP - G1', 'G1', 'https://news.google.com/a1')}
${item('<![CDATA[Câmara aprova o orçamento & a LDO - Folha]]>', 'Folha', 'https://news.google.com/a2')}
${item('Chuva forte atinge o litoral de SP - UOL', 'UOL', 'https://news.google.com/a3')}
${item('Seleção convoca &quot;novos&quot; nomes &#8212; com surpresa', 'ESPN', 'javascript:alert(1)')}
${item('', 'Vazio')}
</channel></rss>`;

test('rss: lê título, fonte, link e data, e tira a fonte do fim do título', () => {
  const itens = lerRss(RSS);
  assert.equal(itens.length, 4, 'item sem título fica de fora');
  assert.deepEqual(itens[0], { titulo: 'Chuva forte atinge o litoral de SP', fonte: 'G1', link: 'https://news.google.com/a1', data: '2026-12-20T18:00:00.000Z' });
  assert.equal(itens[1].titulo, 'Câmara aprova o orçamento & a LDO', 'CDATA e &amp;');
  assert.equal(itens[3].titulo, 'Seleção convoca "novos" nomes — com surpresa', 'códigos &quot; e &#8212;');
  assert.equal(itens[3].link, null, 'link que não é http fica de fora');
});

test('rss: aceita feed sem <source> e com o traço no meio do título', () => {
  const [a, b] = lerRss('<rss><item><title>Copa - final é no domingo - BBC</title><link>https://bbc.com/x</link></item><item><title>Sem fonte nenhuma</title></item></rss>');
  assert.equal(a.titulo, 'Copa - final é no domingo');
  assert.equal(a.fonte, 'BBC');
  assert.equal(a.data, null);
  assert.equal(b.fonte, '');
  assert.deepEqual(lerRss('não é xml'), []);
});

test('escolher: não repete a mesma notícia de dois sites e respeita a quantidade', () => {
  const r = escolher(lerRss(RSS), 5);
  assert.deepEqual(r.map((x) => x.fonte), ['G1', 'Folha', 'ESPN']);
  assert.equal(escolher(lerRss(RSS), 1).length, 1);
});

test('resumo: fala numerada por extenso, lista na tela e cada linha aponta para sua fonte', () => {
  const itens = escolher(lerRss(RSS), 5);
  const r = montarResumo(itens, { regiao: 'mundo' });
  assert.match(r.texto, /^Estas são as 3 principais notícias do mundo agora\./);
  assert.match(r.texto, /Primeira: Chuva forte atinge o litoral de SP\. Segunda: Câmara/);
  assert.match(r.texto, /conta a 2 inteira/);
  assert.ok(!/\[\d\]/.test(r.texto), 'sem colchetes na fala');
  assert.equal(r.lista, true);
  assert.equal(r.partes[1].texto, '1. Chuva forte atinge o litoral de SP (G1)');
  assert.deepEqual(r.partes.slice(1).map((p) => p.fontes), [[0], [1], [2]]);
  assert.deepEqual(r.fontes[0], { titulo: 'G1', url: 'https://news.google.com/a1' });
});

test('resumo: uma notícia só e nenhuma notícia', () => {
  const um = montarResumo([{ titulo: 'Só esta.', fonte: 'G1', link: null }], { assunto: 'Flamengo' });
  assert.match(um.texto, /^Achei uma notícia sobre Flamengo\. Só esta\. Se quiser, diga "conta inteira"/);
  const nada = montarResumo([], { assunto: 'xyz' });
  assert.match(nada.texto, /Não achei notícias sobre xyz/);
  assert.deepEqual(nada.fontes, []);
});

test('feed: Brasil, mundo, assunto e troca pelo .env só com endereço http', () => {
  assert.equal(feedDe({ regiao: 'brasil' }), FEEDS.brasil);
  assert.equal(feedDe({}), FEEDS.brasil);
  assert.equal(feedDe({ regiao: 'mundo' }), FEEDS.mundo);
  assert.match(feedDe({ assunto: 'inteligência artificial' }), /^https:\/\/news\.google\.com\/rss\/search\?q=intelig%C3%AAncia%20artificial%20when%3A7d&hl=pt-BR/);
  process.env.JARVIS_NOTICIAS_MUNDO = 'https://meu-jornal.com/rss';
  assert.equal(feedDe({ regiao: 'mundo' }), 'https://meu-jornal.com/rss');
  process.env.JARVIS_NOTICIAS_MUNDO = 'file:///etc/passwd';
  assert.equal(feedDe({ regiao: 'mundo' }), FEEDS.mundo);
  delete process.env.JARVIS_NOTICIAS_MUNDO;
});

test('manchetes: busca o feed certo e devolve o resumo pronto', async () => {
  let pedido;
  globalThis.fetch = async (url) => { pedido = url; return new Response(RSS, { status: 200 }); };
  const r = await manchetes({ regiao: 'mundo', qtd: 2 });
  assert.equal(pedido, FEEDS.mundo);
  assert.equal(r.itens.length, 2);
  assert.equal(r.regiao, 'mundo');
  assert.match(r.consulta, /^Notícias do mundo de /);
  assert.match(r.texto, /2 principais notícias do mundo/);
  const a = await manchetes({ assunto: '  Flamengo  ' });
  assert.match(pedido, /q=Flamengo/);
  assert.equal(a.consulta, 'Notícias sobre Flamengo');
});

test('manchetes: avisa com clareza quando o site falha ou a internet cai', async () => {
  globalThis.fetch = async () => new Response('erro', { status: 503 });
  await assert.rejects(manchetes({}), /erro 503/);
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(manchetes({}), /Confira a internet/);
  globalThis.fetch = async () => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); };
  await assert.rejects(manchetes({}), /demorou demais/);
});

test('detalhe: confere a notícia que volta da tela e monta a pergunta da pesquisa', () => {
  assert.equal(noticiaDoPedido({}), null);
  const n = noticiaDoPedido({ titulo: '  Chuva   forte ', fonte: 'G1', link: 'javascript:alert(1)', data: '2026-12-20T18:00:00Z', numero: 2 });
  assert.deepEqual(n, { numero: 2, titulo: 'Chuva forte', fonte: 'G1', link: null, data: '2026-12-20T18:00:00.000Z' });
  assert.equal(noticiaDoPedido({ titulo: 'x', data: 'não é data' }).data, null);
  const q = pedidoDeDetalhe(n);
  assert.match(q, /^Conte com detalhes esta notícia publicada em 20\/12\/2026/);
  assert.match(q, /"Chuva forte" \(G1\)\.$/);
});
