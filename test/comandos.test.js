// Testes das falas curtas e dos comandos da tela (public/comandos.js roda no navegador e aqui).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const arquivo = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'comandos.js');
const ctx = {};
vm.runInNewContext(fs.readFileSync(arquivo, 'utf8'), ctx);
const { ESPERA, fraseDeEspera } = ctx.JarvisComandos;

test('espera: cada tipo tem frase para as três personalidades', () => {
  for (const tipo of Object.keys(ESPERA)) {
    for (const p of ['mordomo', 'amigo', 'objetivo']) assert.ok(ESPERA[tipo][p]?.length, `${tipo}/${p} sem frase`);
  }
});

test('espera: frases curtas, sem exclamação, e o mordomo chama de senhor de vez em quando', () => {
  const todas = Object.values(ESPERA).flatMap((g) => Object.values(g).flat());
  for (const f of todas) {
    assert.ok(!f.includes('!'), `exclamação em "${f}"`);
    assert.ok(f.split(' ').length <= 10, `longa demais: "${f}"`);
  }
  assert.ok(ESPERA.pensar.mordomo.some((f) => /senhor/.test(f)));
});

test('espera: não repete a última frase e cai no mordomo se a personalidade for desconhecida', () => {
  const ultima = ESPERA.pensar.mordomo[0];
  for (let i = 0; i < 20; i++) assert.notEqual(fraseDeEspera('pensar', 'mordomo', ultima, () => i / 20), ultima);
  assert.ok(ESPERA.web.mordomo.includes(fraseDeEspera('web', 'pirata', '', () => 0)));
  assert.ok(ESPERA.pensar.amigo.includes(fraseDeEspera('tipo-novo', 'amigo', '', () => 0.99)));
  assert.equal(fraseDeEspera('video', 'objetivo', ESPERA.video.objetivo[0], () => 0.5), ESPERA.video.objetivo[0], 'com uma frase só, repete');
});
