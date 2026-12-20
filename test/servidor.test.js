// Testes do servidor: proteção, histórico de conversas, respostas com fonte e pesquisa salva como nota.
// Rodam no modo local (sem chave de IA) e com pastas temporárias, então nunca chamam a internet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-servidor-'));
process.env.JARVIS_MEMORIA = path.join(tmp, 'memoria');
process.env.JARVIS_DADOS = path.join(tmp, 'dados');
// garante o modo local mesmo se existir um .env com chaves neste computador
for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'OPENAI_API_KEY', 'YOUTUBE_API_KEY', 'JARVIS_PIN']) process.env[k] = '';
process.env.JARVIS_LIMITE_IA = '1000';

const vault = await import('../lib/vault.js');
const { criarServidor } = await import('../server.js');
const { criarLimite, origemPermitida, hostPermitido, CSP, tokenDoPin, conferirCookiePin, textosIguais } = await import('../lib/seguranca.js');
const { extrairFontes, inserirCitacoesWeb, notaDaPesquisa } = await import('../lib/fontes.js');
const { comFontes } = await import('../lib/cerebro.js');
const { criarHistorico } = await import('../lib/historico.js');

let servidor, porta;
before(async () => {
  fs.mkdirSync(vault.VAULT, { recursive: true });
  vault.writeNote('Viagem', '# Viagem\n\nA viagem para a praia é em janeiro, com saída no dia 10.\n\nLevar protetor solar.');
  vault.writeNote('Projetos/Horta', '# Horta\n\nRegar os tomates toda manhã.');
  servidor = criarServidor({ soLocal: true });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  porta = servidor.address().port;
});
after(() => { servidor?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** Faz um pedido HTTP com cabeçalhos livres (o fetch não deixa trocar o Host). */
function pedir(metodo, caminho, { corpo, cabecalhos = {} } = {}) {
  return new Promise((resolve, reject) => {
    const dados = corpo === undefined ? null : Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
    const req = http.request({
      host: '127.0.0.1', port: porta, method: metodo, path: caminho,
      headers: { Host: `localhost:${porta}`, ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': dados.length } : {}), ...cabecalhos },
    }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        const txt = Buffer.concat(partes).toString('utf8');
        let json = null; try { json = JSON.parse(txt); } catch { /* não é json */ }
        resolve({ status: res.statusCode, headers: res.headers, json, txt });
      });
    });
    req.on('error', (e) => (e.code === 'ECONNRESET' || e.code === 'EPIPE' ? resolve({ status: 413, headers: {}, json: null }) : reject(e)));
    if (dados) req.write(dados);
    req.end();
  });
}

// ---------- proteção ----------
test('proteção: cabeçalhos de segurança em páginas e na API', async () => {
  for (const caminho of ['/', '/api/estado']) {
    const r = await pedir('GET', caminho);
    assert.equal(r.status, 200, caminho);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['referrer-policy'], 'no-referrer');
    assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.match(r.headers['content-security-policy'], /default-src 'self'/);
    assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/);
  }
  assert.doesNotMatch(CSP, /script-src[^;]*unsafe-inline/, 'scripts embutidos continuam bloqueados');
});

test('proteção: a página não tem script embutido (a CSP bloquearia)', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html, /\son[a-z]+=["']/i);
});

test('proteção: recusa Host de fora e pedidos vindos de outro site', async () => {
  let r = await pedir('GET', '/api/estado', { cabecalhos: { Host: 'site-malicioso.com' } });
  assert.equal(r.status, 403);
  r = await pedir('POST', '/api/notas', { corpo: { titulo: 'x' }, cabecalhos: { Origin: 'https://site-malicioso.com' } });
  assert.equal(r.status, 403);
  r = await pedir('POST', '/api/notas', { corpo: { titulo: 'Da própria página' }, cabecalhos: { Origin: `http://localhost:${porta}` } });
  assert.equal(r.status, 200);
  assert.equal(hostPermitido('192.168.0.5:3000', false), true, 'na rede (com PIN) o Host é livre');
  assert.equal(origemPermitida('GET', 'https://outro.com', 'localhost:3000'), true);
  assert.equal(origemPermitida('DELETE', 'http://localhost:3000', 'localhost:3000'), true);
  assert.equal(origemPermitida('DELETE', 'null', 'localhost:3000'), false);
});

test('proteção: corpo grande demais devolve 413', async () => {
  const grande = JSON.stringify({ conteudo: 'a'.repeat(1024 * 1024 + 10) });
  const r = await pedir('PUT', '/api/notas/Grande', { corpo: grande });
  assert.equal(r.status, 413);
  assert.equal(vault.noteExists('Grande'), false);
});

test('proteção: caminhos para fora da pasta de notas são recusados', async () => {
  for (const ruim of ['../segredo', '..\\segredo', '/etc/passwd', 'C:/Windows/win', '.obsidian/config', 'a/../../b', 'nota\0x']) {
    assert.throws(() => vault.readNote(ruim), /inválido/, ruim);
  }
  for (const ruim of ['..%2F..%2Fpackage', '%2Fetc%2Fpasswd', '%E0%A4%A']) {
    const r = await pedir('GET', '/api/notas/' + ruim);
    assert.equal(r.status, 400, ruim);
  }
  const r = await pedir('PUT', '/api/notas/..%2Ffora', { corpo: { conteudo: 'x' } });
  assert.equal(r.status, 400);
  assert.equal(fs.existsSync(path.join(path.dirname(vault.VAULT), 'fora.md')), false);
  assert.equal((await pedir('GET', '/../package.json')).status, 404);
});

test('proteção: limite de pedidos por minuto', () => {
  const usar = criarLimite({ max: 3, janelaMs: 1000 });
  assert.equal(usar('a', 0).ok, true);
  assert.equal(usar('a', 10).ok, true);
  assert.equal(usar('a', 20).ok, true);
  const bloqueado = usar('a', 30);
  assert.equal(bloqueado.ok, false);
  assert.equal(bloqueado.espera, 1);
  assert.equal(usar('b', 30).ok, true, 'outro aparelho tem a própria conta');
  assert.equal(usar('a', 1001).ok, true, 'a janela recomeça');
});

test('proteção: muitas tentativas de PIN são barradas', async () => {
  let ultimo;
  for (let i = 0; i < 10; i++) ultimo = await pedir('POST', '/api/pin', { corpo: { pin: '0000' } });
  assert.equal(ultimo.status, 429);
  assert.ok(Number(ultimo.headers['retry-after']) > 0);
});

// ---------- respostas com fonte ----------
test('fontes: separa as partes da resposta e tira as marcas do texto falado', () => {
  const r = extrairFontes('A viagem é em janeiro [1]. Regue os tomates [2][1], de manhã. Boa viagem!', 2);
  assert.equal(r.texto, 'A viagem é em janeiro. Regue os tomates, de manhã. Boa viagem!');
  assert.deepEqual(r.partes, [
    { texto: 'A viagem é em janeiro.', fontes: [0] },
    { texto: 'Regue os tomates,', fontes: [1, 0] },
    { texto: 'de manhã. Boa viagem!', fontes: [] },
  ]);
  assert.deepEqual(extrairFontes('Nada citado.', 2).partes, [{ texto: 'Nada citado.', fontes: [] }]);
  assert.equal(extrairFontes('Número inventado [7].', 2).usadas.length, 0);
});

test('fontes: devolve só as notas citadas, renumeradas', () => {
  const lista = [{ id: 'A', titulo: 'A' }, { id: 'B', titulo: 'B' }, { id: 'C', titulo: 'C' }];
  const r = comFontes('Fala da C [3] e da A [1, 3].', lista);
  assert.deepEqual(r.fontes.map((f) => f.id), ['A', 'C']);
  assert.deepEqual(r.partes, [{ texto: 'Fala da C', fontes: [1] }, { texto: 'e da A.', fontes: [0, 1] }]);
  assert.equal(r.texto, 'Fala da C e da A.');
  assert.deepEqual(comFontes('Sem fonte.', lista), { texto: 'Sem fonte.', partes: [], fontes: [] });
});

test('fontes: a conversa no modo local aponta a nota de onde veio', async () => {
  const r = await pedir('POST', '/api/chat', { corpo: { mensagem: 'quando é a viagem para a praia?' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.fontes[0].id, 'Viagem');
  assert.ok(r.json.partes.some((p) => p.fontes.includes(0)));
  assert.ok(r.json.conversa, 'a conversa foi guardada');
});

test('perguntar sobre esta nota: responde com base só nela', async () => {
  const r = await pedir('POST', '/api/chat', { corpo: { mensagem: 'o que levar?', nota: 'Viagem' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.notaFoco, 'Viagem');
  assert.deepEqual(r.json.fontes, [{ id: 'Viagem', titulo: 'Viagem' }]);
  assert.match(r.json.texto, /protetor solar/);
  // a conversa lembra a nota: a próxima pergunta continua nela
  const r2 = await pedir('POST', '/api/chat', { corpo: { mensagem: 'e a saída?', conversa: r.json.conversa } });
  assert.equal(r2.json.notaFoco, 'Viagem');
  assert.equal(r2.json.conversa, r.json.conversa);
  const falta = await pedir('POST', '/api/chat', { corpo: { mensagem: 'oi', nota: 'Não existe' } });
  assert.equal(falta.status, 404);
  const fora = await pedir('POST', '/api/chat', { corpo: { mensagem: 'oi', nota: '../../package' } });
  assert.equal(fora.status, 400);
});

// ---------- histórico ----------
test('histórico: lista, abre, renomeia e apaga conversas', async () => {
  const nova = await pedir('POST', '/api/chat', { corpo: { mensagem: 'anota: comprar pão' } });
  const id = nova.json.conversa;
  await pedir('POST', '/api/chat', { corpo: { mensagem: 'bom dia', conversa: id } });
  let lista = (await pedir('GET', '/api/conversas')).json;
  const item = lista.find((c) => c.id === id);
  assert.equal(item.titulo, 'anota: comprar pão');
  assert.equal(item.total, 4);
  assert.equal(lista[0].id, id, 'a mais recente vem primeiro');
  const aberta = (await pedir('GET', '/api/conversas/' + id)).json;
  assert.deepEqual(aberta.mensagens.map((m) => m.quem), ['eu', 'jarvis', 'eu', 'jarvis']);
  assert.equal((await pedir('PATCH', '/api/conversas/' + id, { corpo: { titulo: 'Padaria' } })).json.titulo, 'Padaria');
  assert.equal((await pedir('GET', '/api/conversas/nao-existe-1234')).status, 404);
  assert.equal((await pedir('DELETE', '/api/conversas/' + id)).json.ok, true);
  assert.equal((await pedir('GET', '/api/conversas/' + id)).status, 404);
  const tudo = await pedir('DELETE', '/api/conversas');
  assert.ok(tudo.json.apagadas >= 1);
  lista = (await pedir('GET', '/api/conversas')).json;
  assert.deepEqual(lista, []);
});

test('histórico: guarda no máximo 200 conversas e corta textos enormes', () => {
  const h = criarHistorico(path.join(tmp, 'limite.json'));
  for (let i = 0; i < 205; i++) h.acrescentar(null, [{ quem: 'eu', texto: 'pergunta ' + i }]);
  assert.equal(h.listar().length, 200);
  const c = h.acrescentar(null, [{ quem: 'eu', texto: 'x'.repeat(20000) }]);
  assert.equal(h.ler(c.id).mensagens[0].texto.length, 8000);
  assert.throws(() => h.ler('../../etc'), /não encontrada/);
});

// ---------- pesquisa na web ----------
test('pesquisa: marca as fontes nos trechos certos, mesmo com acentos', () => {
  const t = 'Ação rápida. Ótimo resultado.';
  const fim1 = Buffer.byteLength('Ação rápida.');
  const r = inserirCitacoesWeb(t, [{ segment: { endIndex: fim1 }, groundingChunkIndices: [0] }, { segment: { endIndex: Buffer.byteLength(t) }, groundingChunkIndices: [1, 0] }]);
  assert.equal(r, 'Ação rápida. [1] Ótimo resultado. [1, 2]');
});

test('pesquisa: sem chave do Gemini avisa em vez de quebrar', async () => {
  const r = await pedir('POST', '/api/pesquisa', { corpo: { consulta: 'previsão do tempo' } });
  assert.equal(r.status, 400);
  assert.match(r.json.erro, /GEMINI_API_KEY/);
});

// ---------- notícias ----------
test('notícias: lê as manchetes, numera e guarda a conversa', async () => {
  const original = globalThis.fetch;
  let pedido;
  globalThis.fetch = async (url) => {
    pedido = String(url);
    return new Response('<rss><item><title>Chuva no litoral - G1</title><link>https://g1.com/a</link><source>G1</source></item><item><title>Orçamento aprovado - Folha</title><link>https://folha.com/b</link><source>Folha</source></item></rss>', { status: 200 });
  };
  try {
    const r = await pedir('POST', '/api/noticias', { corpo: { regiao: 'mundo', pedido: 'o que está acontecendo no mundo?' } });
    assert.equal(r.status, 200);
    assert.match(pedido, /topic\/WORLD/);
    assert.equal(r.json.itens.length, 2);
    assert.match(r.json.texto, /Primeira: Chuva no litoral\. Segunda: Orçamento aprovado\./);
    assert.deepEqual(r.json.fontes.map((f) => f.url), ['https://g1.com/a', 'https://folha.com/b']);
    assert.ok(r.json.conversa, 'a lista fica no histórico');
    const conv = await pedir('GET', '/api/conversas/' + r.json.conversa);
    assert.equal(conv.json.mensagens[0].texto, 'o que está acontecendo no mundo?');
  } finally { globalThis.fetch = original; }
});

test('notícias: sem chave do Gemini, "conta a 2 inteira" mostra a manchete e o link', async () => {
  const r = await pedir('POST', '/api/noticias/detalhe', { corpo: { numero: 2, titulo: 'Orçamento aprovado', fonte: 'Folha', link: 'https://folha.com/b' } });
  assert.equal(r.status, 200);
  assert.match(r.json.texto, /^Orçamento aprovado, de Folha\. .*GEMINI_API_KEY/);
  assert.deepEqual(r.json.fontes, [{ titulo: 'Folha', url: 'https://folha.com/b' }]);
  assert.equal(r.json.consulta, 'Notícia: Orçamento aprovado');
  const vazio = await pedir('POST', '/api/noticias/detalhe', { corpo: { titulo: '   ' } });
  assert.equal(vazio.status, 400);
});

test('o que falam: sem chave de IA, junta as conversas e lê as mais comentadas', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('reddit.com')) return new Response(JSON.stringify({ data: { children: [{ data: { title: 'Vale a pena?', subreddit: 'brasil', score: 10, num_comments: 7, permalink: '/r/brasil/comments/a/b/' } }] } }), { status: 200 });
    if (u.includes('algolia')) return new Response('erro', { status: 503 });
    throw new Error('não devia chamar ' + u);
  };
  try {
    const r = await pedir('POST', '/api/repercussao', { corpo: { assunto: 'o carro novo', pedido: 'o que estão falando sobre o carro novo?' } });
    assert.equal(r.status, 200);
    assert.match(r.json.texto, /^Achei 1 conversa sobre o carro novo no último mês: 1 no Reddit\./);
    assert.deepEqual(r.json.usadas, ['Reddit']);
    assert.match(r.json.avisos.join(' '), /Hacker News recusou o pedido \(erro 503\)/);
    assert.match(r.json.avisos.join(' '), /YOUTUBE_API_KEY/);
    assert.ok(r.json.conversa);
    const vazio = await pedir('POST', '/api/repercussao', { corpo: { assunto: '' } });
    assert.equal(vazio.status, 400);
  } finally { globalThis.fetch = original; }
});

test("God's Eye: diz se o programa está rodando no endereço do .env", async () => {
  const falso = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html>globo</html>'); });
  await new Promise((r) => falso.listen(0, '127.0.0.1', r));
  try {
    process.env.JARVIS_GODS_EYE_URL = `http://127.0.0.1:${falso.address().port}/`;
    const ok = await pedir('GET', '/api/godseye');
    assert.deepEqual(ok.json, { url: `http://127.0.0.1:${falso.address().port}/`, aberto: true });
    const porta = falso.address().port;
    await new Promise((r) => falso.close(r));
    const fechado = await pedir('GET', '/api/godseye');
    assert.deepEqual(fechado.json, { url: `http://127.0.0.1:${porta}/`, aberto: false });
    process.env.JARVIS_GODS_EYE_URL = 'javascript:alert(1)';
    assert.equal((await pedir('GET', '/api/godseye')).json.url, 'http://localhost:4173/', 'endereço estranho volta ao padrão');
  } finally {
    delete process.env.JARVIS_GODS_EYE_URL;
    if (falso.listening) falso.close();
  }
});

test('pesquisa: salvar como nota cria a nota em Pesquisas com as fontes', async () => {
  const corpo = {
    consulta: 'melhor época para plantar tomate',
    partes: [{ texto: 'O ideal é a primavera.', fontes: [0] }, { texto: 'Evite geadas.', fontes: [9] }],
    fontes: [{ titulo: 'Embrapa', url: 'https://www.embrapa.br/tomate' }, { titulo: 'Link ruim', url: 'javascript:alert(1)' }],
    buscas: ['plantar tomate época'],
  };
  const r = await pedir('POST', '/api/pesquisa/salvar', { corpo });
  assert.equal(r.status, 200);
  assert.equal(r.json.id, 'Pesquisas/melhor época para plantar tomate');
  const nota = vault.readNote(r.json.id);
  assert.match(nota, /O ideal é a primavera\. \[1\] Evite geadas\./);
  assert.match(nota, /1\. \[Embrapa\]\(https:\/\/www\.embrapa\.br\/tomate\)/);
  assert.doesNotMatch(nota, /javascript:/);
  assert.match(nota, /#pesquisa/);
  const de2 = await pedir('POST', '/api/pesquisa/salvar', { corpo });
  assert.equal(de2.json.id, 'Pesquisas/melhor época para plantar tomate 2');
  assert.match(notaDaPesquisa({ consulta: 'x', partes: [], fontes: [] }, 'hoje'), /\(nenhuma\)/);
});

test('voz: sem texto devolve 400 em vez de erro do servidor', async () => {
  const r = await pedir('POST', '/api/falar', { corpo: { texto: '   ' } });
  assert.equal(r.status, 400);
});

test('proteção: endereço e cookie malformados não derrubam o servidor', async () => {
  const r1 = await pedir('GET', '/%E0%A4%A');
  assert.equal(r1.status, 400);
  const r2 = await pedir('GET', '/api/estado', { cabecalhos: { Cookie: 'jpin=%E0%A4%A; outro=a=b' } });
  assert.equal(r2.status, 200);
});

test('páginas: HEAD devolve só os cabeçalhos, com o tamanho certo', async () => {
  const g = await pedir('GET', '/style.css');
  const h = await pedir('HEAD', '/style.css');
  assert.equal(h.status, 200);
  assert.equal(h.txt, '');
  assert.equal(Number(h.headers['content-length']), Buffer.byteLength(g.txt));
});

test('proteção: corpo JSON que não é objeto devolve 400 em vez de erro do servidor', async () => {
  for (const corpo of ['null', '[1,2]', '"texto"', '42']) {
    const r = await pedir('POST', '/api/notas', { corpo });
    assert.equal(r.status, 400, corpo);
  }
  const ok = await pedir('POST', '/api/notas', { corpo: { titulo: 'Corpo certo' } });
  assert.equal(ok.status, 200);
});

test('voz: nome de voz estranho e números fora do limite são corrigidos', async () => {
  const { opcoesDeVoz } = await import('../lib/tts.js');
  assert.deepEqual(opcoesDeVoz({ voz: 'pt-BR-FranciscaNeural', velocidade: 10, tom: -5 }), { voz: 'pt-BR-FranciscaNeural', velocidade: 10, tom: -5 });
  assert.deepEqual(opcoesDeVoz({ voz: '"><speak>', velocidade: 999, tom: -999 }), { voz: 'pt-BR-AntonioNeural', velocidade: 100, tom: -50 });
  assert.deepEqual(opcoesDeVoz({ velocidade: 'rápido' }), { voz: 'pt-BR-AntonioNeural', velocidade: 0, tom: 0 });
  assert.equal(opcoesDeVoz({ voz: 'en-US-AndrewMultilingualNeural' }).voz, 'en-US-AndrewMultilingualNeural');
});

test('PIN: o cookie guarda uma assinatura, não o PIN, e o cookie antigo ainda vale', () => {
  const token = tokenDoPin('4321');
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.ok(!token.includes('4321'));
  assert.equal(tokenDoPin('4321'), token, 'a mesma assinatura depois de reiniciar');
  assert.notEqual(tokenDoPin('1234'), token);
  assert.equal(conferirCookiePin(token, '4321'), 'ok');
  assert.equal(conferirCookiePin('4321', '4321'), 'antigo');
  assert.equal(conferirCookiePin(tokenDoPin('1234'), '4321'), '');
  assert.equal(conferirCookiePin('', '4321'), '');
  assert.equal(conferirCookiePin(token, ''), '');
  assert.equal(textosIguais('abc', 'abc'), true);
  assert.equal(textosIguais('abc', 'abd'), false);
  assert.equal(textosIguais('abc', 'abcd'), false);
});

test('proteção: o limite joga fora as contas vencidas quando há muitos aparelhos', () => {
  const usar = criarLimite({ max: 3, janelaMs: 1000 });
  for (let i = 0; i < 5001; i++) usar(`a:${i}`, 0);
  assert.equal(usar.tamanho(), 5001);
  usar('novo', 1000); // a janela venceu: a faxina leva as 5001 contas antigas
  assert.equal(usar.tamanho(), 1);
  for (let i = 0; i < 5001; i++) usar(`b:${i}`, 1500);
  assert.equal(usar.tamanho(), 5002, 'antes de uma janela inteira, nada vencido é apagado');
  assert.equal(usar('b:1', 1600).ok, true, 'quem está dentro do limite continua passando');
});

test('histórico: um arquivo de conversas mexido à mão não derruba a lista', () => {
  const arq = path.join(tmp, 'baguncado.json');
  fs.writeFileSync(arq, JSON.stringify({ conversas: [
    null, 'texto solto', { titulo: 'sem id' },
    { id: 'abcdefgh-1', titulo: 'Sem datas' },
    { id: 'abcdefgh-2', criada: '2026-12-01T10:00:00.000Z', mensagens: 'não é lista' },
    { id: 'abcdefgh-3', titulo: 'Inteira', criada: '2026-12-02T10:00:00.000Z', atualizada: '2026-12-02T10:00:00.000Z', mensagens: [{ quem: 'eu', texto: 'oi' }] },
  ] }));
  const h = criarHistorico(arq);
  const lista = h.listar();
  assert.deepEqual(lista.map((c) => c.id), ['abcdefgh-3', 'abcdefgh-2', 'abcdefgh-1']);
  assert.equal(lista.find((c) => c.id === 'abcdefgh-2').total, 0);
  assert.equal(lista.find((c) => c.id === 'abcdefgh-2').titulo, 'Conversa');
  const c = h.acrescentar('abcdefgh-1', [{ quem: 'eu', texto: 'de novo' }]);
  assert.equal(c.mensagens.length, 1);
  fs.writeFileSync(arq, 'null');
  assert.deepEqual(criarHistorico(arq).listar(), []);
});

test('notas: conteúdo que não é texto vira texto em vez de erro do servidor', async () => {
  const r = await pedir('POST', '/api/notas', { corpo: { titulo: 'Número', conteudo: 42 } });
  assert.equal(r.status, 200);
  assert.equal(vault.readNote(r.json.id), '42');
  const vazio = await pedir('POST', '/api/notas', { corpo: { titulo: 'Sem conteúdo' } });
  assert.equal(vault.readNote(vazio.json.id), '# Sem conteúdo\n\n');
});

test('erros de quem usa voltam como 400, 404 ou 409, não como erro do servidor', async () => {
  let r = await pedir('POST', '/api/lembretes', { corpo: { data: '2026-12-20', hora: '10:00', texto: '   ' } });
  assert.equal(r.status, 400);
  assert.match(r.json.erro, /texto do lembrete/);
  r = await pedir('POST', '/api/contas', { corpo: { data: '2026-12-20', nome: '' } });
  assert.equal(r.status, 400);
  r = await pedir('PATCH', '/api/skills/Viagem', { corpo: { ativa: false } });
  assert.equal(r.status, 400);
  r = await pedir('PATCH', `/api/skills/${encodeURIComponent('skills/Nao existe')}`, { corpo: { ativa: false } });
  assert.equal(r.status, 404);
  r = await pedir('POST', '/api/skills', { corpo: { nome: 'Repetida', instrucoes: 123 } });
  assert.equal(r.status, 200);
  r = await pedir('POST', '/api/skills', { corpo: { nome: 'Repetida' } });
  assert.equal(r.status, 409);
});

test('proteção: JSON com BOM no começo (PowerShell no Windows) é aceito', async () => {
  const r = await pedir('POST', '/api/notas', { corpo: '﻿' + JSON.stringify({ titulo: 'Com BOM', conteudo: '# Com BOM\n\nveio do PowerShell' }) });
  assert.equal(r.status, 200);
  assert.equal(vault.readNote(r.json.id), '# Com BOM\n\nveio do PowerShell');
  assert.equal((await pedir('POST', '/api/notas', { corpo: '﻿{quebrado' })).status, 400, 'JSON quebrado continua sendo 400');
});

test('pesquisa: título longo cortado não termina em espaço nem em ponto', async () => {
  const consulta = 'a'.repeat(78) + '. depois do corte';
  const r = await pedir('POST', '/api/pesquisa/salvar', { corpo: { consulta, partes: [{ texto: 'Resumo.', fontes: [] }], fontes: [] } });
  assert.equal(r.status, 200);
  assert.equal(r.json.id, 'Pesquisas/' + 'a'.repeat(78));
  assert.ok(vault.readNote(r.json.id));
});

test('arquivos da tela: com a etiqueta certa, a resposta é 304 sem o arquivo de novo', async () => {
  const primeira = await pedir('GET', '/app.js');
  assert.equal(primeira.status, 200);
  assert.ok(primeira.headers.etag);
  const segunda = await pedir('GET', '/app.js', { cabecalhos: { 'If-None-Match': primeira.headers.etag } });
  assert.equal(segunda.status, 304);
  assert.equal(segunda.txt, '');
  const outra = await pedir('GET', '/app.js', { cabecalhos: { 'If-None-Match': 'W/"0-0"' } });
  assert.equal(outra.status, 200, 'etiqueta velha recebe o arquivo');
});

test('arquivos da tela: vão comprimidos quando o navegador aceita gzip', async () => {
  const zlib = await import('node:zlib');
  const r = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: porta, path: '/app.js', headers: { Host: `localhost:${porta}`, 'Accept-Encoding': 'gzip, br' } }, (res) => {
      const partes = []; res.on('data', (c) => partes.push(c)); res.on('end', () => resolve({ res, buf: Buffer.concat(partes) }));
    }).on('error', reject);
  });
  assert.equal(r.res.statusCode, 200);
  assert.equal(r.res.headers['content-encoding'], 'gzip');
  assert.equal(Number(r.res.headers['content-length']), r.buf.length);
  const original = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'app.js'));
  assert.ok(zlib.gunzipSync(r.buf).equals(original), 'o conteúdo descomprimido é o arquivo');
  assert.ok(r.buf.length < original.length / 2);
  const sem = await pedir('GET', '/app.js');
  assert.equal(sem.headers['content-encoding'], undefined, 'sem pedir gzip, vai o arquivo normal');
  assert.equal(Number(sem.headers['content-length']), original.length);
});

test('API: respostas grandes vão comprimidas quando o navegador aceita gzip', async () => {
  const zlib = await import('node:zlib');
  for (let i = 0; i < 40; i++) vault.writeNote(`Muitas/Nota ${i}`, `# Nota ${i}\n\nLigada a [[Nota ${i + 1}]].`);
  const r = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: porta, path: '/api/grafo', headers: { Host: `localhost:${porta}`, 'Accept-Encoding': 'gzip' } }, (res) => {
      const partes = []; res.on('data', (c) => partes.push(c)); res.on('end', () => resolve({ res, buf: Buffer.concat(partes) }));
    }).on('error', reject);
  });
  assert.equal(r.res.statusCode, 200);
  assert.equal(r.res.headers['content-encoding'], 'gzip');
  const g = JSON.parse(zlib.gunzipSync(r.buf).toString('utf8'));
  assert.ok(g.nodes.some((n) => n.id === 'n:Muitas/Nota 39'));
  const pequena = await pedir('GET', '/api/estado', { cabecalhos: { 'Accept-Encoding': 'gzip' } });
  assert.equal(pequena.status, 200);
  assert.ok(pequena.json, 'resposta pequena continua JSON comum');
});

test('voz: texto longo é cortado no fim de uma frase, não no meio da palavra', async () => {
  const { cortarParaVoz } = await import('../lib/tts.js');
  const frase = 'O Jarvis lê esta frase em voz alta. ';
  const longo = frase.repeat(200);
  const cortado = cortarParaVoz(longo, 3000);
  assert.ok(cortado.length <= 3000);
  assert.ok(cortado.endsWith('alta.'), cortado.slice(-20));
  const semPonto = 'palavra '.repeat(500);
  assert.ok(cortarParaVoz(semPonto, 3000).endsWith('palavra'));
  assert.equal(cortarParaVoz('Curto.', 3000), 'Curto.');
});

test('conversas: título automático longo é cortado no fim de uma palavra, com reticências', async () => {
  const { tituloCurto } = await import('../lib/historico.js');
  const pergunta = 'Quais são as melhores praias para visitar em janeiro com crianças pequenas e um cachorro grande';
  const t = tituloCurto(pergunta);
  assert.ok(t.length <= 80, t);
  assert.ok(t.endsWith('…'));
  assert.ok(pergunta.startsWith(t.slice(0, -1)), 'o começo é igual à pergunta');
  assert.ok(/[a-zà-ú]…$/i.test(t) && !/\s…$/.test(t));
  assert.equal(tituloCurto('Pergunta curta'), 'Pergunta curta');
  const h = criarHistorico(path.join(tmp, 'titulos.json'));
  assert.equal(h.acrescentar(null, [{ quem: 'eu', texto: pergunta }, { quem: 'jarvis', texto: 'ok' }]).titulo, t);
});

test('conversas: renomear com um título longo corta no fim de uma palavra, como o título automático', () => {
  const h = criarHistorico(path.join(tmp, 'renomear-longo.json'));
  const c = h.acrescentar(null, [{ quem: 'eu', texto: 'oi' }, { quem: 'jarvis', texto: 'olá' }]);
  const longo = 'Planejamento completo da viagem de férias de janeiro com a família inteira e os cachorros';
  const r = h.renomear(c.id, longo);
  assert.ok(r.titulo.length <= 80, r.titulo);
  assert.ok(r.titulo.endsWith('…') && !/\s…$/.test(r.titulo));
  assert.ok(longo.startsWith(r.titulo.slice(0, -1)));
  assert.equal(h.renomear(c.id, '   ').titulo, r.titulo, 'título em branco mantém o anterior');
});
