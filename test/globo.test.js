// Testes do globo das notícias: a máscara de terra, a projeção, o giro pelo caminho curto
// e o lugar de cada manchete. public/globo.js roda no navegador e aqui.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const arquivo = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'globo.js');
const ctx = { Buffer };
vm.runInNewContext(fs.readFileSync(arquivo, 'utf8'), ctx);
const { contas } = ctx.JarvisGlobo;
const { lugarDe, lugarValido, BRASIL } = await import('../lib/lugares.js');
const { marcarLugares } = await import('../lib/noticias.js');

test('globo: a máscara sabe onde é terra e onde é mar', () => {
  for (const [nome, lat, lon] of [['Brasília', -15.8, -47.9], ['Paris', 48.9, 2.3], ['Pequim', 39.9, 116.4], ['Nairóbi', -1.3, 36.8], ['Sydney', -33.8, 150.9], ['Chicago', 41.9, -87.6]]) {
    assert.ok(contas.ehTerra(lat, lon), `${nome} deveria ser terra`);
  }
  for (const [nome, lat, lon] of [['meio do Atlântico', 0, -30], ['meio do Pacífico', -10, -140], ['Índico', -30, 80]]) {
    assert.ok(!contas.ehTerra(lat, lon), `${nome} deveria ser mar`);
  }
  const pts = contas.pontosDeTerra();
  assert.equal(pts.length % 2, 0);
  const n = pts.length / 2;
  assert.ok(n > 4000 && n < 5500, `uns 30% da Terra é terra (deu ${n} de 16200)`);
});

test('globo: projeção mostra o centro no meio e esconde o outro lado', () => {
  const c = contas.projetar(-15, -47, -15, -47);
  assert.ok(Math.abs(c.x) < 1e-9 && Math.abs(c.y) < 1e-9);
  assert.ok(Math.abs(c.z - 1) < 1e-9);
  assert.ok(contas.projetar(15, 133, -15, -47).z < 0, 'o lado oposto fica escondido');
  const leste = contas.projetar(0, 30, 0, 0);
  assert.ok(leste.x > 0 && Math.abs(leste.y) < 1e-9, 'leste fica à direita');
  assert.ok(contas.projetar(30, 0, 0, 0).y > 0, 'norte fica em cima');
});

test('globo: gira pelo caminho mais curto e chega certinho no fim', () => {
  assert.equal(contas.difLon(170, -170), 20);
  assert.equal(contas.difLon(-170, 170), -20);
  assert.equal(contas.difLon(0, 180), -180);
  const meio = contas.interpolar({ lat: 0, lon: 170 }, { lat: 10, lon: -170 }, 0.5);
  assert.ok(meio.lon > 170, 'atravessa a linha de 180 graus em vez de voltar o mundo inteiro');
  const fim = contas.interpolar({ lat: 0, lon: 170 }, { lat: 10, lon: -170 }, 1);
  assert.equal(fim.lat, 10);
  assert.equal(((fim.lon + 540) % 360) - 180, -170);
  assert.deepEqual({ ...contas.centroPara({ lat: 80, lon: 10 }) }, { lat: 60, lon: 10 }, 'perto do polo, não vira de cabeça para baixo');
});

test('lugares: acha o lugar da manchete, preferindo o lugar citado ao gentílico', () => {
  const casos = {
    'Lula viaja para a China na próxima semana': 'China',
    'Chuva forte atinge o litoral de SP': 'São Paulo',
    'Ataque russo atinge Kiev': 'Ucrânia',
    'Moraes, do STF, nega pedido': 'Brasília',
    'Brasileiro vence torneio na França': 'França',
    'Papa Leão visita Angola': 'Angola',
    'Trump anuncia tarifas': 'Washington',
    'Ações sobem em Wall Street': 'Nova York',
    'Irã ameaça fechar estreito': 'Irã',
    'Exportações do Pará crescem': 'Pará',
    'Calor de 40 graus no Rio de Janeiro': 'Rio de Janeiro',
  };
  for (const [t, nome] of Object.entries(casos)) assert.equal(lugarDe(t)?.nome, nome, t);
  for (const t of ['Governo irá anunciar novo programa', 'Receita de peru para o Natal', 'Inflação sobe 0,5% em novembro', 'Vai para casa mais cedo', 'Ele sp ama']) {
    assert.equal(lugarDe(t), null, t);
  }
});

test('lugares: confere o lugar que veio da IA', () => {
  assert.deepEqual(lugarValido({ nome: ' Lisboa ', lat: '38.7223', lon: -9.1393 }), { nome: 'Lisboa', lat: 38.72, lon: -9.14 });
  for (const ruim of [null, 'Lisboa', { nome: '', lat: 1, lon: 1 }, { nome: 'X', lat: 91, lon: 0 }, { nome: 'X', lat: 0, lon: 'a' }]) assert.equal(lugarValido(ruim), null);
});

test('notícias: cada manchete ganha um lugar, a IA completa as que faltam e o Brasil fica no Brasil', async () => {
  const itens = [{ titulo: 'Ataque russo atinge Kiev' }, { titulo: 'Festival de cinema começa hoje' }, { titulo: 'Inflação sobe em novembro' }];
  let pedido = null;
  await marcarLugares(itens, { regiao: 'mundo' }, async (titulos) => { pedido = titulos; return [{ nome: 'Veneza', lat: 45.44, lon: 12.32 }, null]; });
  assert.deepEqual(pedido, ['Festival de cinema começa hoje', 'Inflação sobe em novembro'], 'só pergunta as que faltam');
  assert.equal(itens[0].lugar.nome, 'Ucrânia');
  assert.equal(itens[1].lugar.nome, 'Veneza');
  assert.equal(itens[2].lugar, null, 'no mundo, sem lugar fica sem lugar');
  const br = [{ titulo: 'Inflação sobe em novembro' }];
  await marcarLugares(br, { regiao: 'brasil' }, async () => { throw new Error('sem internet'); });
  assert.deepEqual(br[0].lugar, BRASIL, 'notícia do Brasil sem lugar citado fica no Brasil, mesmo se a IA falhar');
});
