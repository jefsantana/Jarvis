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

const { comandoDeTela, confirmacaoDeTela } = ctx.JarvisComandos;

test('tela: entende troca de tema falada ou digitada', () => {
  assert.equal(comandoDeTela('Mude para o tema oceano').tema, 'oceano');
  assert.equal(comandoDeTela('tema aurora').tema, 'aurora');
  assert.equal(comandoDeTela('Jarvis, coloca o tema verde').tema, 'padrao');
  assert.equal(comandoDeTela('muda pra lagoa').tema, 'lagoa');
});

test('tela: liga e desliga os modos e interruptores', () => {
  const casos = {
    'ligue o holograma': ['holo', true],
    'ligue o modo holograma': ['holo', true],
    'desliga os pulsos': ['pulsos', false],
    'Jarvis desligue a voz': ['vozAtiva', false],
    'ativa o modo foco': ['focoTela', true],
    'sair do modo foco': ['focoTela', false],
    'abre a câmera': ['camera', true],
    'fecha a câmera por favor': ['camera', false],
    'liga o mãos livres': ['maosLivres', true],
    'acenda os reflexos': ['reflexos', true],
    'por favor, ligue o isolar': ['foco', true],
  };
  for (const [frase, [chave, ligar]] of Object.entries(casos)) {
    const c = comandoDeTela(frase);
    assert.ok(c, `não entendeu "${frase}"`);
    assert.equal(c.chave, chave, frase);
    assert.equal(c.ligar, ligar, frase);
  }
  assert.equal(comandoDeTela('Sexta, ligue o holograma', 'sexta').chave, 'holo', 'usa a palavra de ativação configurada');
});

test('tela: perguntas e pedidos que só parecem comando continuam indo para a IA', () => {
  for (const frase of [
    'como ligo o holograma do carro?', 'ligue para minha mãe', 'mude a reunião para amanhã',
    'apague a nota do mercado', 'qual o melhor tema para o meu app', 'desligue a luz da sala',
    'liga o foco no trabalho amanhã cedo', 'mostra a nota do foco', 'tema da festa de sábado',
  ]) assert.equal(comandoDeTela(frase), null, frase);
});

test('tela: a confirmação concorda em gênero e número e segue a personalidade', () => {
  assert.equal(confirmacaoDeTela(comandoDeTela('abre a câmera'), 'mordomo'), 'Câmera ligada, senhor.');
  assert.equal(confirmacaoDeTela(comandoDeTela('desliga os pulsos'), 'objetivo'), 'Pulsos desligados.');
  assert.equal(confirmacaoDeTela(comandoDeTela('tema oceano'), 'amigo'), 'Pronto, tema Oceano.');
});

const { montarDiagnostico, explicarErroEscuta } = ctx.JarvisComandos;
const base = {
  reconhecimento: true, seguro: true, permissao: 'granted', vozServidor: { ok: true, ms: 420 },
  vozesNavegador: 12, vozPortugues: true, respondeFalando: true, maosLivres: false,
};
const achar = (linhas, titulo) => linhas.find((l) => l.titulo === titulo);

test('diagnóstico: tudo certo vira só linhas de ok', () => {
  const l = montarDiagnostico(base);
  assert.ok(l.every((x) => x.ok === true), JSON.stringify(l));
  assert.match(achar(l, 'Voz neural').detalhe, /420 ms/);
});

test('diagnóstico: cada problema diz o que fazer, em português', () => {
  const l = montarDiagnostico({
    ...base, reconhecimento: false, seguro: false, permissao: 'denied',
    vozServidor: { ok: false, erro: 'A voz do servidor não está instalada. Rode npm install.' },
    vozPortugues: false, respondeFalando: false, maosLivres: true, escutando: false,
    erroEscuta: 'network', ultimaVoz: 'navegador', erroVoz: 'sem internet', somSaida: 'suspended',
  });
  assert.match(achar(l, 'Reconhecimento de voz').detalhe, /Chrome ou o Edge/);
  assert.match(achar(l, 'Endereço').detalhe, /localhost/);
  assert.match(achar(l, 'Microfone').detalhe, /cadeado/);
  assert.match(achar(l, 'Voz neural').detalhe, /npm install/);
  assert.equal(achar(l, 'Voz do navegador').ok, null);
  assert.match(achar(l, 'Responder falando').detalhe, /só escreve/);
  assert.match(achar(l, 'Mãos livres').detalhe, /Desligue e ligue/);
  assert.match(achar(l, 'Último erro ao ouvir').detalhe, /internet/);
  assert.match(achar(l, 'Última fala').detalhe, /navegador \(sem internet\)/);
  assert.match(achar(l, 'Som').detalhe, /Clique/);
});

test('diagnóstico: mãos livres que se recuperou sozinho conta as vezes', () => {
  const l = montarDiagnostico({ ...base, maosLivres: true, escutando: true, palavra: 'jarvis', reinicios: 3 });
  assert.match(achar(l, 'Mãos livres').detalhe, /"jarvis".*3 vezes/);
});

test('diagnóstico: erros do reconhecimento em português, e um desconhecido aparece com o código', () => {
  assert.match(explicarErroEscuta('audio-capture'), /nenhum microfone/);
  assert.match(explicarErroEscuta('not-allowed'), /permissão/);
  assert.equal(explicarErroEscuta('xyz'), 'erro "xyz"');
  assert.equal(explicarErroEscuta(''), '');
});

const { pedidoDeNoticias, pedidoDeDetalhe } = ctx.JarvisComandos;

test('notícias: entende o pedido falado ou digitado, do Brasil, do mundo ou de um assunto', () => {
  const casos = {
    'O que está acontecendo no mundo?': ['mundo', null],
    'Jarvis, o que tá acontecendo no Brasil hoje?': ['brasil', null],
    'quais são as notícias de hoje': ['brasil', null],
    'me dá as principais notícias do mundo': ['mundo', null],
    'notícias': ['brasil', null],
    'manchetes do dia': ['brasil', null],
    'resumo das notícias': ['brasil', null],
    'quais as novidades no mundo?': ['mundo', null],
    'o que há de novo no mundo': ['mundo', null],
    'o que tem de notícia?': ['brasil', null],
    'notícias sobre o Flamengo': ['brasil', 'o Flamengo'],
    'Jarvis, notícias sobre inteligência artificial hoje': ['brasil', 'inteligência artificial'],
    'notícias sobre Lula, hoje?': ['brasil', 'Lula'],
  };
  for (const [frase, [regiao, assunto]] of Object.entries(casos)) {
    const p = pedidoDeNoticias(frase);
    assert.ok(p, `não entendeu "${frase}"`);
    assert.equal(p.regiao, regiao, frase);
    assert.equal(p.assunto, assunto, frase);
  }
});

test('notícias: perguntas parecidas continuam indo para a IA', () => {
  for (const frase of ['o que está acontecendo com meu projeto?', 'como ler notícias no celular?', 'anota: ver notícias amanhã', 'lembre-me de ver as notícias às 8', 'pesquise: notícias falsas na eleição', 'qual a melhor fonte de notícias do mundo para estudar inglês']) {
    assert.equal(pedidoDeNoticias(frase), null, frase);
  }
});

test('notícias: depois da lista, "conta a 2 inteira" escolhe a notícia certa', () => {
  const casos = {
    'conta a 2 inteira': 2, 'Jarvis, fala mais da terceira': 3, 'detalha a última': 5, 'a segunda': 2,
    'notícia 4': 4, 'me conta mais sobre a primeira': 1, 'e a quinta?': 5, 'abre a 3': 3,
    'fala mais da 2 por favor': 2, 'quero saber da quarta': 4,
  };
  for (const [frase, n] of Object.entries(casos)) assert.equal(pedidoDeDetalhe(frase, 5), n, frase);
  for (const frase of ['2', 'conta a 9', 'qual a capital da segunda guerra', 'o que é a 2 guerra mundial', 'e a quinta-feira?']) {
    assert.equal(pedidoDeDetalhe(frase, 5), null, frase);
  }
  assert.equal(pedidoDeDetalhe('conta a 2 inteira', 0), null, 'sem lista, nada');
  assert.equal(pedidoDeDetalhe('conta inteira', 1), 1, 'com uma notícia só');
  assert.equal(pedidoDeDetalhe('conta inteira', 5), null);
});

test('espera: tem frases para as notícias', () => {
  assert.ok(ESPERA.noticias.mordomo.length);
});

test('tela: liga e desliga o globo das notícias pela voz', () => {
  assert.equal(comandoDeTela('desliga o globo').chave, 'globoNoticias');
  assert.equal(comandoDeTela('desliga o globo').ligar, false);
  assert.equal(comandoDeTela('liga o globo das notícias').ligar, true);
  assert.equal(confirmacaoDeTela(comandoDeTela('desliga o globo'), 'objetivo'), 'Globo das notícias desligado.');
});

const { pedidoDeRepercussao } = ctx.JarvisComandos;

test('o que falam: entende o pedido e devolve o assunto com acento', () => {
  const casos = {
    'O que estão falando sobre o GPT 6 neste mês?': 'o GPT 6',
    'Jarvis, o que a internet acha do novo iPhone?': 'novo iPhone',
    'o que o pessoal está dizendo sobre inteligência artificial ultimamente': 'inteligência artificial',
    'repercussão do show da Anitta': 'show da Anitta',
    'o que falam de Lula nas redes': 'Lula',
    'o que estão comentando sobre a Copa do Mundo de 2026 nesta semana': 'a Copa do Mundo de 2026',
    'o que estão falando sobre São Paulo, neste mês': 'São Paulo',
  };
  for (const [frase, assunto] of Object.entries(casos)) assert.equal(pedidoDeRepercussao(frase), assunto, frase);
  for (const frase of ['o que estão falando de mim', 'o que você está falando?', 'o que está acontecendo no mundo', 'o que tem de bom na Netflix', 'pesquise: o que falam de vinho']) {
    assert.equal(pedidoDeRepercussao(frase), null, frase);
  }
});

const { pedidoDeGodsEye } = ctx.JarvisComandos;

test("God's Eye: entende o pedido de abrir, do jeito que a voz escreve o nome", () => {
  for (const frase of ["abre o God's Eye", 'Jarvis, abrir o God’s Eye View', 'abre o gods eye', 'mostra o globo ao vivo', 'abre o olho de deus por favor', 'abre o godseye']) {
    assert.equal(pedidoDeGodsEye(frase), true, frase);
  }
  for (const frase of ["como abro o god's eye?", "abre a nota God's eye", 'abre o globo', "o que é o God's Eye View"]) {
    assert.equal(pedidoDeGodsEye(frase), false, frase);
  }
});
