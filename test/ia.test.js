// Testes do cérebro com uma IA de mentira (nunca chamam a internet).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-ia-'));
process.env.JARVIS_MEMORIA = path.join(tmp, 'memoria');
process.env.JARVIS_DADOS = path.join(tmp, 'dados');
for (const k of ['GROQ_API_KEY', 'MISTRAL_API_KEY', 'OPENAI_API_KEY']) process.env[k] = '';
process.env.GEMINI_API_KEY = 'chave-de-teste';
process.env.JARVIS_ESPERA_IA = '0.2';

const cerebro = await import('../lib/cerebro.js');
const fetchOriginal = globalThis.fetch;
after(() => { globalThis.fetch = fetchOriginal; fs.rmSync(tmp, { recursive: true, force: true }); });

test('IA que não responde: desiste no tempo limite com uma mensagem clara', async () => {
  // fetch que só termina quando o tempo limite cancela
  globalThis.fetch = (_url, { signal }) => new Promise((_, rejeitar) => signal.addEventListener('abort', () => rejeitar(signal.reason)));
  const segura = setTimeout(() => {}, 5000); // o tempo limite do fetch não segura o processo aberto sozinho
  const inicio = Date.now();
  try {
    await assert.rejects(cerebro.conversar('oi', [], { nome: 'Jarvis', personalidade: 'mordomo', humor: 40, diasContas: 7 }), /demorou demais/);
  } finally { clearTimeout(segura); }
  assert.ok(Date.now() - inicio < 3000);
});

test('ferramentas: se a IA esquece um campo, recebe um erro claro e nada é gravado errado', async () => {
  const pedidos = [];
  const respostas = [
    { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'criar_nota', args: { titulo: 'Sem corpo' } } }] } }] },
    { candidates: [{ content: { role: 'model', parts: [{ text: 'Faltou o conteúdo, me diga o que escrever.' }] } }] },
  ];
  globalThis.fetch = async (_url, opcoes) => {
    pedidos.push(JSON.parse(opcoes.body));
    return new Response(JSON.stringify(respostas.shift()), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const r = await cerebro.conversar('crie uma nota', [], { nome: 'Jarvis', personalidade: 'mordomo', humor: 40, diasContas: 7 });
  assert.equal(r.texto, 'Faltou o conteúdo, me diga o que escrever.');
  const devolvido = pedidos[1].contents.at(-1).parts[0].functionResponse.response;
  assert.match(devolvido.erro, /conteudo/);
  assert.deepEqual(r.acoes, []);
});
