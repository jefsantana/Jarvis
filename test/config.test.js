// Testes das configurações: valores fora do lugar são corrigidos antes de gravar.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-config-'));
process.env.JARVIS_DADOS = tmp;
const { getConfig, setConfig, PADRAO, TEMAS } = await import('../lib/config.js');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('config: começa com o padrão', () => {
  assert.deepEqual(getConfig(), PADRAO);
});

test('config: números ficam dentro dos limites', () => {
  const c = setConfig({ humor: 500, velocidade: -90, tom: 99 });
  assert.equal(c.humor, 100);
  assert.equal(c.velocidade, -50);
  assert.equal(c.tom, 50);
  assert.equal(setConfig({ humor: 'abc' }).humor, 100, 'texto que não é número mantém o valor anterior');
});

test('config: personalidade e tema desconhecidos voltam ao padrão', () => {
  const c = setConfig({ personalidade: 'pirata', tema: 'rosa' });
  assert.equal(c.personalidade, 'mordomo');
  assert.equal(c.tema, 'padrao');
  for (const t of TEMAS) assert.equal(setConfig({ tema: t }).tema, t);
});

test('config: ignora chaves desconhecidas, converte tipos e corta textos longos', () => {
  const c = setConfig({ invasor: 1, vozAtiva: 0, nome: 'J'.repeat(500) });
  assert.equal('invasor' in c, false);
  assert.equal(c.vozAtiva, false);
  assert.equal(c.nome.length, 200);
  assert.deepEqual(getConfig(), c, 'o que foi gravado é o que volta');
});

test('config: aviso de contas fica entre 1 e 31 dias', () => {
  assert.equal(setConfig({ diasContas: -5 }).diasContas, 1);
  assert.equal(setConfig({ diasContas: 9999 }).diasContas, 31);
  assert.equal(setConfig({ diasContas: 10.6 }).diasContas, 11);
  assert.equal(setConfig({ diasContas: '14' }).diasContas, 14);
});

test('config: nome e palavra de ativação em branco voltam ao padrão; o seu nome pode ficar vazio', () => {
  const c = setConfig({ nome: '   ', palavraAtivacao: '', voz: '', modelo: ' ', usuario: '  Jef  ' });
  assert.equal(c.nome, 'Jarvis');
  assert.equal(c.palavraAtivacao, 'jarvis');
  assert.equal(c.voz, PADRAO.voz);
  assert.equal(c.modelo, PADRAO.modelo);
  assert.equal(c.usuario, 'Jef', 'espaços nas pontas saem');
  assert.equal(setConfig({ usuario: '' }).usuario, '');
  assert.equal(setConfig({ nome: 'Sexta-feira' }).nome, 'Sexta-feira');
});

test('config: abertura ligada por padrão, com música e a fala na voz britânica', () => {
  assert.equal(PADRAO.abertura, true);
  assert.equal(PADRAO.aberturaMusica, true);
  assert.equal(PADRAO.vozAbertura, 'en-GB-RyanNeural');
});

test('config: fala da abertura aceita sem fala, a mesma voz ou um nome de voz; o resto volta ao padrão', () => {
  assert.equal(setConfig({ vozAbertura: '' }).vozAbertura, '');
  assert.equal(setConfig({ vozAbertura: 'mesma' }).vozAbertura, 'mesma');
  assert.equal(setConfig({ vozAbertura: 'pt-BR-AntonioNeural' }).vozAbertura, 'pt-BR-AntonioNeural');
  assert.equal(setConfig({ vozAbertura: '<script>' }).vozAbertura, PADRAO.vozAbertura);
  const c = setConfig({ abertura: 0, aberturaMusica: '' });
  assert.equal(c.abertura, false);
  assert.equal(c.aberturaMusica, false);
});

test('config: frase de espera ligada por padrão', () => {
  assert.equal(PADRAO.frasesEspera, true);
  assert.equal(setConfig({ frasesEspera: false }).frasesEspera, false);
});

test('config: sons de aviso ligados por padrão e desligáveis', () => {
  assert.equal(PADRAO.sonsInterface, true);
  assert.equal(setConfig({ sonsInterface: false }).sonsInterface, false);
});
