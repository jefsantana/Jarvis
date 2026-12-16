// Testes de "assistir vídeos e áudios" com um Gemini de mentira (nunca chamam a internet).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-midia-'));
process.env.JARVIS_MEMORIA = path.join(tmp, 'memoria');
process.env.JARVIS_DADOS = path.join(tmp, 'dados');
for (const k of ['GROQ_API_KEY', 'MISTRAL_API_KEY', 'OPENAI_API_KEY', 'JARVIS_PIN', 'GEMINI_MIDIA_MODEL']) process.env[k] = '';
process.env.GEMINI_API_KEY = 'chave-um,chave-dois';
process.env.JARVIS_LIMITE_IA = '1000';
process.env.JARVIS_INTERVALO_PREPARO = '0.01';

const midia = await import('../lib/midia.js');
const vault = await import('../lib/vault.js');
const { criarServidor } = await import('../server.js');

const fetchOriginal = globalThis.fetch;
let servidor, porta;
before(async () => {
  fs.mkdirSync(vault.VAULT, { recursive: true });
  servidor = criarServidor({ soLocal: true });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  porta = servidor.address().port;
});
after(() => { globalThis.fetch = fetchOriginal; servidor?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const ANALISE = {
  titulo: 'Como vender um assistente',
  resumo: 'Uma conversa sobre vender assistentes de IA para clínicas.',
  momentos: [
    { tempo: '11:27', titulo: 'Preço', detalhe: 'Fala do preço do pacote básico.' },
    { tempo: '00:45', titulo: 'Abertura', detalhe: '' },
    { tempo: 'logo no começo', titulo: 'Tempo inválido' },
    { tempo: '1:02:03', titulo: 'Fechamento' },
  ],
};
const json = (obj, status = 200, cabecalhos = {}) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cabecalhos } });
const respostaGemini = (texto) => json({ candidates: [{ content: { role: 'model', parts: [{ text: texto }] } }] });

/** Pedido HTTP direto ao servidor de teste (o fetch está trocado pelo Gemini de mentira). */
function pedir(metodo, caminho, { corpo, cabecalhos = {} } = {}) {
  return new Promise((resolve, reject) => {
    const dados = corpo === undefined ? null : Buffer.isBuffer(corpo) ? corpo : Buffer.from(JSON.stringify(corpo));
    const req = http.request({
      host: '127.0.0.1', port: porta, method: metodo, path: caminho, agent: false,
      headers: { Host: `localhost:${porta}`, ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': dados.length } : {}), ...cabecalhos },
    }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        let j = null; try { j = JSON.parse(Buffer.concat(partes).toString('utf8')); } catch { /* nada */ }
        resolve({ status: res.statusCode, json: j });
      });
    });
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}

test('YouTube: reconhece os formatos de link e devolve o endereço padrão', () => {
  const id = 'pjxX2c_O0M0';
  for (const l of [`https://youtu.be/${id}?si=abc`, `https://www.youtube.com/watch?v=${id}&t=10s`, `https://m.youtube.com/watch?feature=share&v=${id}`, `https://youtube.com/shorts/${id}`, `veja isso https://www.youtube.com/live/${id} depois`]) {
    assert.equal(midia.linkDoYoutube(l), `https://www.youtube.com/watch?v=${id}`, l);
  }
  assert.equal(midia.linkDoYoutube('https://vimeo.com/123'), null);
  assert.equal(midia.linkDoYoutube('https://youtube.com.golpe.net/watch?v=pjxX2c_O0M0'), null);
  assert.equal(midia.linkDoYoutube(`https://youtu.be/${id}extra`), null);
});

test('tempos: MM:SS e H:MM:SS viram segundos; lixo vira null', () => {
  assert.equal(midia.segundos('11:27'), 687);
  assert.equal(midia.segundos('1:02:03'), 3723);
  assert.equal(midia.segundos('agora'), null);
  assert.equal(midia.segundos('5'), null);
});

test('análise: tempos inválidos saem e os momentos ficam em ordem', () => {
  const a = midia.lerAnalise('```json\n' + JSON.stringify(ANALISE) + '\n```');
  assert.deepEqual(a.momentos.map((m) => m.tempo), ['00:45', '11:27', '1:02:03']);
  assert.throws(() => midia.lerAnalise('não é json'), /quebrada/);
});

test('assistir um link do YouTube: manda o link para o Gemini e devolve resumo e momentos', async () => {
  const pedidos = [];
  globalThis.fetch = async (url, opcoes) => { pedidos.push({ url, corpo: JSON.parse(opcoes.body) }); return respostaGemini(JSON.stringify(ANALISE)); };
  const r = await midia.assistir({ tipo: 'youtube', url: 'https://www.youtube.com/watch?v=pjxX2c_O0M0' }, { nome: 'Jarvis', modelo: 'gemini-teste' });
  assert.match(pedidos[0].url, /models\/gemini-teste:generateContent$/);
  assert.equal(pedidos[0].corpo.contents[0].parts[0].file_data.file_uri, 'https://www.youtube.com/watch?v=pjxX2c_O0M0');
  assert.equal(pedidos[0].corpo.generationConfig.responseMimeType, 'application/json');
  assert.equal(r.titulo, 'Como vender um assistente');
  assert.equal(r.momentos.length, 3);
  assert.match(r.texto, /Separei 3 momentos/);
});

test('enviar arquivo: envio em duas etapas e espera o Gemini terminar de preparar', async () => {
  const arq = path.join(tmp, 'video.mp4');
  fs.writeFileSync(arq, Buffer.alloc(1000, 1));
  const chamadas = [];
  let consultas = 0;
  globalThis.fetch = async (url, opcoes = {}) => {
    chamadas.push({ url: String(url), opcoes });
    if (String(url).endsWith('/upload/v1beta/files')) return json({}, 200, { 'x-goog-upload-url': 'https://upload.exemplo/sessao' });
    if (String(url) === 'https://upload.exemplo/sessao') return json({ file: { name: 'files/abc', uri: 'https://gemini/files/abc', state: 'PROCESSING', mimeType: 'video/mp4' } });
    if (String(url).endsWith('/files/abc')) { consultas++; return json({ name: 'files/abc', uri: 'https://gemini/files/abc', state: consultas < 2 ? 'PROCESSING' : 'ACTIVE', mimeType: 'video/mp4' }); }
    throw new Error('endereço inesperado ' + url);
  };
  const f = await midia.enviarArquivo(arq, { tipo: 'video/mp4', nome: 'reuniao.mp4', tamanho: 1000 });
  assert.deepEqual(f, { tipo: 'arquivo', uri: 'https://gemini/files/abc', mimeType: 'video/mp4', nome: 'reuniao.mp4', chave: 0 });
  assert.equal(chamadas[0].opcoes.headers['X-Goog-Upload-Header-Content-Length'], '1000');
  assert.equal(chamadas[0].opcoes.headers['x-goog-api-key'], 'chave-um');
  assert.equal(chamadas[1].opcoes.headers['X-Goog-Upload-Command'], 'upload, finalize');
  assert.equal(consultas, 2);
});

test('perguntar: volta no próprio arquivo, com a mesma chave que enviou', async () => {
  const pedidos = [];
  globalThis.fetch = async (url, opcoes) => { pedidos.push({ chave: opcoes.headers['x-goog-api-key'], corpo: JSON.parse(opcoes.body) }); return respostaGemini('O preço aparece aos 11:27.'); };
  const r = await midia.perguntar({ tipo: 'arquivo', uri: 'https://gemini/files/abc', mimeType: 'video/mp4', nome: 'reuniao.mp4', chave: 1 }, 'falaram de preço?', [{ quem: 'eu', texto: 'oi' }], { modelo: 'gemini-teste' });
  assert.equal(r.texto, 'O preço aparece aos 11:27.');
  assert.equal(pedidos[0].chave, 'chave-dois');
  assert.equal(pedidos[0].corpo.contents[0].parts[0].file_data.file_uri, 'https://gemini/files/abc');
  assert.equal(pedidos[0].corpo.contents.at(-1).parts[0].text, 'falaram de preço?');
});

test('perguntar: arquivo que saiu do Gemini (mais de 2 dias) pede para mandar de novo', async () => {
  globalThis.fetch = async () => json({ error: { message: 'File files/abc is not found or permission denied.' } }, 403);
  await assert.rejects(midia.perguntar({ tipo: 'arquivo', uri: 'x', mimeType: 'video/mp4', chave: 0 }, 'oi'), /2 dias/);
});

test('nota do vídeo: resumo e momentos, com link no minuto certo quando é do YouTube', () => {
  const a = midia.lerAnalise(JSON.stringify(ANALISE));
  const nota = midia.notaDoVideo(a, { tipo: 'youtube', url: 'https://www.youtube.com/watch?v=pjxX2c_O0M0' }, '2026-12-16 10:00');
  assert.match(nota, /^# Como vender um assistente/);
  assert.match(nota, /\[\*\*11:27\*\*\]\(https:\/\/www\.youtube\.com\/watch\?v=pjxX2c_O0M0&t=687s\) Preço/);
  assert.match(nota, /#video/);
  assert.match(midia.notaDoVideo(a, { tipo: 'arquivo', nome: 'aula.mp3' }, 'hoje'), /- \*\*00:45\*\* Abertura/);
});

test('servidor: link do YouTube vira nota em Vídeos e uma conversa que responde sobre o vídeo', async () => {
  const pedidosIA = [];
  globalThis.fetch = async (_url, opcoes) => {
    const corpo = JSON.parse(opcoes.body);
    pedidosIA.push(corpo);
    return corpo.generationConfig?.responseMimeType ? respostaGemini(JSON.stringify(ANALISE)) : respostaGemini('Sim, aos 11:27.');
  };
  const r = await pedir('POST', '/api/midia/youtube', { corpo: { url: 'https://youtu.be/pjxX2c_O0M0' } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.nota, 'Vídeos/Como vender um assistente');
  assert.match(vault.readNote(r.json.nota), /11:27/);
  assert.equal(r.json.midia.url, 'https://www.youtube.com/watch?v=pjxX2c_O0M0');
  const conv = await pedir('GET', '/api/conversas/' + r.json.conversa);
  assert.equal(conv.json.midia.tipo, 'youtube');
  assert.equal(conv.json.mensagens[1].momentos.length, 3);
  // a pergunta seguinte na mesma conversa volta no vídeo, não nas notas
  const p = await pedir('POST', '/api/chat', { corpo: { mensagem: 'falaram de preço?', conversa: r.json.conversa } });
  assert.equal(p.status, 200);
  assert.equal(p.json.texto, 'Sim, aos 11:27.');
  assert.equal(p.json.midiaFoco, 'Como vender um assistente');
  assert.equal(pedidosIA.at(-1).contents[0].parts[0].file_data.file_uri, 'https://www.youtube.com/watch?v=pjxX2c_O0M0');
});

test('servidor: recusa link que não é do YouTube e arquivo que não é vídeo nem áudio', async () => {
  globalThis.fetch = async () => { throw new Error('não devia chamar o Gemini'); };
  assert.equal((await pedir('POST', '/api/midia/youtube', { corpo: { url: 'https://vimeo.com/1' } })).status, 400);
  const pdf = Buffer.from('%PDF-1.4');
  const r = await pedir('POST', '/api/midia', { corpo: pdf, cabecalhos: { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length } });
  assert.equal(r.status, 415);
  const grande = await pedir('POST', '/api/midia', { cabecalhos: { 'Content-Type': 'video/mp4', 'Content-Length': String(3 * 1024 ** 3) } });
  assert.equal(grande.status, 413);
});

test('servidor: arquivo enviado é assistido, vira nota e o temporário é apagado', async () => {
  globalThis.fetch = async (url, opcoes = {}) => {
    const u = String(url);
    if (u.endsWith('/upload/v1beta/files')) return json({}, 200, { 'x-goog-upload-url': 'https://upload.exemplo/s2' });
    if (u === 'https://upload.exemplo/s2') return json({ file: { name: 'files/x', uri: 'https://gemini/files/x', state: 'ACTIVE', mimeType: 'audio/mpeg' } });
    const corpo = JSON.parse(opcoes.body);
    assert.equal(corpo.contents[0].parts[0].file_data.file_uri, 'https://gemini/files/x');
    return respostaGemini(JSON.stringify({ ...ANALISE, titulo: 'Aula de violão' }));
  };
  const antes = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('jarvis-midia-') && !n.includes(path.basename(tmp))).length;
  const audio = Buffer.alloc(2048, 7);
  const r = await pedir('POST', '/api/midia', { corpo: audio, cabecalhos: { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'X-Nome': encodeURIComponent('aula 1.mp3') } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.nota, 'Vídeos/Aula de violão');
  assert.equal(r.json.midia.nome, 'aula 1.mp3');
  await new Promise((x) => setTimeout(x, 50));
  const depois = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('jarvis-midia-') && !n.includes(path.basename(tmp))).length;
  assert.equal(depois, antes);
});
