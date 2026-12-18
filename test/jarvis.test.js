// Testes rápidos: rode com `npm test`. Usam uma pasta de memória temporária.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-teste-'));
process.env.JARVIS_MEMORIA = tmp;
const { entenderQuando, writeJSON, readJSON, loadEnv, semMarkdown } = await import('../lib/util.js');
const vault = await import('../lib/vault.js');

// sexta-feira, 11/12/2026, 22:30
const agora = new Date(2026, 11, 11, 22, 30);

test('entende datas e horas em português', () => {
  const casos = [
    ['pagar o boleto do carro amanhã às 10h', '2026-12-12', '10:00', 'pagar o boleto do carro'],
    ['reunião segunda às 9', '2026-12-14', '09:00', 'reunião'],
    ['tirar o bolo daqui a 20 minutos', '2026-12-11', '22:50', 'tirar o bolo'],
    ['dentista dia 15 às 3 da tarde', '2026-12-15', '15:00', 'dentista'],
    ['renovar a CNH 20/12', '2026-12-20', '09:00', 'renovar a CNH'],
    ['ligar para a mãe depois de amanhã', '2026-12-13', '09:00', 'ligar para a mãe'],
  ];
  for (const [frase, data, hora, texto] of casos) {
    const r = entenderQuando(frase, agora);
    assert.ok(r, frase);
    assert.equal(r.data, data, frase);
    assert.equal(r.hora, hora, frase);
    assert.equal(r.resto, texto, frase);
  }
  assert.equal(entenderQuando('regar as plantas', agora), null);
});

test('lembretes: cria, conclui e apaga', () => {
  const it = vault.addItem('lembretes', { texto: 'regar as plantas', data: '2026-12-12', hora: '08:00' });
  let lista = vault.listItems('lembretes');
  assert.equal(lista.length, 1);
  vault.toggleItem('lembretes', it.id);
  lista = vault.listItems('lembretes');
  assert.equal(lista[0].feito, true);
  vault.deleteItem('lembretes', lista[0].id);
  assert.equal(vault.listItems('lembretes').length, 0);
});

test('contas mensais: pagar cria a do mês seguinte', () => {
  const it = vault.addItem('contas', { nome: 'Internet', valor: 'R$ 100,00', data: '2026-12-10', repetir: 'mensal' });
  vault.toggleItem('contas', it.id);
  const lista = vault.listItems('contas');
  assert.equal(lista.length, 2);
  assert.ok(lista.some((x) => x.feito && x.data === '2026-12-10'));
  assert.ok(lista.some((x) => !x.feito && x.data === '2027-01-10'));
});

test('notas: links viram ligações no mapa e nomes perigosos são recusados', () => {
  vault.writeNote('Casa/Casa', '# Casa\n\nVer [[Lista de mercado]] #casa');
  const g = vault.graph();
  assert.ok(g.nodes.some((n) => n.id === 'n:Casa/Casa'));
  assert.ok(g.nodes.some((n) => n.tipo === 'fantasma' && n.nome === 'Lista de mercado'));
  assert.throws(() => vault.readNote('../server'));
  assert.throws(() => vault.writeNote('../../fora', 'x'));
});

test('primeira vez: copia as notas de exemplo e nunca mexe numa pasta que já tem notas', () => {
  const vazia = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-vazia-'));
  assert.equal(vault.prepararMemoria(vazia), true);
  assert.ok(fs.existsSync(path.join(vazia, 'Perfil.md')));
  assert.ok(fs.existsSync(path.join(vazia, 'skills', 'Bom dia.md')));
  const cheia = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-cheia-'));
  fs.writeFileSync(path.join(cheia, 'Minha nota.md'), '# Minha nota\n');
  assert.equal(vault.prepararMemoria(cheia), false);
  assert.deepEqual(fs.readdirSync(cheia), ['Minha nota.md']);
  fs.rmSync(vazia, { recursive: true, force: true });
  fs.rmSync(cheia, { recursive: true, force: true });
});

test('a nota Perfil é o centro do mapa', () => {
  vault.writeNote('Perfil', '# Perfil\n\nVer [[Casa]]');
  const g = vault.graph();
  assert.equal(g.nodes.find((n) => n.id === 'n:Perfil').tipo, 'nucleo');
  assert.equal(vault.perfil('').id, 'Perfil');
});

test('temas: cada tema do config tem cores na tela, no mapa e em Configurações', async () => {
  const { TEMAS, PADRAO } = await import('../lib/config.js');
  assert.ok(['oceano', 'aurora', 'lagoa'].every((t) => TEMAS.includes(t)));
  assert.ok(TEMAS.includes(PADRAO.tema));
  const raiz = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
  const css = fs.readFileSync(path.join(raiz, 'style.css'), 'utf8');
  const js = fs.readFileSync(path.join(raiz, 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
  const varsPadrao = (css.match(/:root\{([^}]*)\}/) || [])[1].match(/--[\w-]+(?=:)/g);
  for (const t of TEMAS) {
    assert.ok(new RegExp(`\\b${t}: \\{`).test(js), `app.js sem o tema ${t}`);
    assert.ok(html.includes(`<option value="${t}">`), `Configurações sem o tema ${t}`);
    if (t === 'padrao') continue;
    const bloco = (css.match(new RegExp(`:root\\[data-tema="${t}"\\]\\{([^}]*)\\}`)) || [])[1];
    assert.ok(bloco, `style.css sem o tema ${t}`);
    // as cores principais do tema existem também no padrão (nada fica sem cor)
    for (const v of bloco.match(/--[\w-]+(?=:)/g)) assert.ok(varsPadrao.includes(v), `${v} do tema ${t} não existe no padrão`);
  }
  assert.ok(!/61,\s*220,\s*151|#3ddc97/i.test(css.replace(/:root\{[^}]*\}/, '')), 'sobrou verde fixo no CSS');
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('writeJSON grava inteiro e não deixa arquivo temporário para trás', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-json-'));
  const arq = path.join(pasta, 'sub', 'config.json');
  writeJSON(arq, { a: 1 });
  writeJSON(arq, { a: 2, b: 'ç' });
  assert.deepEqual(readJSON(arq, null), { a: 2, b: 'ç' });
  assert.deepEqual(fs.readdirSync(path.dirname(arq)), ['config.json']);
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('lembretes: uma lista com fim de linha do Windows continua assim depois de mexer', () => {
  vault.writeNote('Lembretes', '# Lembretes\r\n\r\n- [ ] 2026-12-20 10:00 | levar o carro | repetir: mensal\r\n');
  const [item] = vault.listItems('lembretes');
  vault.toggleItem('lembretes', item.id, true);
  vault.addItem('lembretes', { texto: 'comprar pão', data: '2026-12-21', hora: '08:00' });
  const txt = vault.readNote('Lembretes');
  assert.equal(txt.split('\r\n').length, txt.split('\n').length, 'todas as quebras são \\r\\n');
  assert.equal(vault.listItems('lembretes').length, 3);
  vault.deleteItem('lembretes', vault.listItems('lembretes')[2].id);
  assert.ok(!/[^\r]\n/.test(vault.readNote('Lembretes')));
});

test('lembretes e contas: recusa data ou hora que não existem', () => {
  assert.throws(() => vault.addItem('lembretes', { texto: 'x', data: '2026-02-30', hora: '09:00' }), /Data inválida/);
  assert.throws(() => vault.addItem('lembretes', { texto: 'x', data: '2026-13-01', hora: '09:00' }), /Data inválida/);
  assert.throws(() => vault.addItem('lembretes', { texto: 'x', data: '2026-12-20', hora: '25:00' }), /Hora inválida/);
  assert.throws(() => vault.addItem('contas', { nome: 'x', data: '2026-12-20', hora: '10:61' }), /Hora inválida/);
  assert.ok(vault.dataValida('2028-02-29'));
  assert.ok(!vault.dataValida('2027-02-29'));
  assert.ok(vault.horaValida('23:59') && vault.horaValida('00:00'));
});

test('"dia 31" num mês que não tem 31 vai para o próximo mês que tem', () => {
  const novembro = new Date(2026, 10, 5, 10, 0);
  assert.equal(entenderQuando('pagar o aluguel dia 31', novembro).data, '2026-12-31');
  const fimDeJaneiro = new Date(2027, 0, 31, 12, 0);
  assert.equal(entenderQuando('revisão dia 30', fimDeJaneiro).data, '2027-03-30');
  assert.equal(entenderQuando('consulta dia 10', novembro).data, '2026-11-10');
});

test('entende "meio-dia" e "meia-noite"', () => {
  const r1 = entenderQuando('almoço com a Ana amanhã ao meio-dia', agora);
  assert.deepEqual([r1.data, r1.hora, r1.resto], ['2026-12-12', '12:00', 'almoço com a Ana']);
  const r2 = entenderQuando('tirar a roupa da máquina à meia-noite', agora);
  assert.deepEqual([r2.data, r2.hora, r2.resto], ['2026-12-12', '00:00', 'tirar a roupa da máquina']);
  const r3 = entenderQuando('remédio meio dia', new Date(2026, 11, 11, 8, 0));
  assert.deepEqual([r3.data, r3.hora], ['2026-12-11', '12:00']);
});

test('.env: aceita aspas, export e comentário no fim da linha', () => {
  const arq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-env-')), '.env');
  fs.writeFileSync(arq, [
    '# comentário',
    'JT_PORTA=3001 # porta do Jarvis',
    'export JT_HOST=0.0.0.0',
    'JT_ASPAS="tem # dentro"',
    'JT_COLADO=abc#def',
    'JT_VAZIO=',
  ].join('\r\n'));
  const nomes = ['JT_PORTA', 'JT_HOST', 'JT_ASPAS', 'JT_COLADO', 'JT_VAZIO'];
  for (const k of nomes) delete process.env[k];
  loadEnv(arq);
  assert.equal(process.env.JT_PORTA, '3001');
  assert.equal(process.env.JT_HOST, '0.0.0.0');
  assert.equal(process.env.JT_ASPAS, 'tem # dentro');
  assert.equal(process.env.JT_COLADO, 'abc#def');
  assert.equal(process.env.JT_VAZIO, '');
  for (const k of nomes) delete process.env[k];
  fs.rmSync(path.dirname(arq), { recursive: true, force: true });
});

test('skills: entende o cabeçalho com aspas, como o Obsidian grava', () => {
  vault.writeNote('skills/Jantar', '---\nnome: "Planejar o jantar"\nquando: \'quando eu perguntar o que comer\'\nativa: "false"\n---\n# Jantar\n\nSugira um prato.\n');
  const s = vault.listSkills().find((x) => x.id === 'skills/Jantar');
  assert.equal(s.nome, 'Planejar o jantar');
  assert.equal(s.quando, 'quando eu perguntar o que comer');
  assert.equal(s.ativa, false);
});

test('notas: gravar troca o arquivo inteiro e não deixa temporário na pasta', () => {
  vault.writeNote('Gravacao/Teste', '# Um');
  vault.writeNote('Gravacao/Teste', '# Dois');
  assert.equal(vault.readNote('Gravacao/Teste'), '# Dois');
  assert.deepEqual(fs.readdirSync(path.join(vault.VAULT, 'Gravacao')), ['Teste.md']);
});

test('notas: o nome é achado sem diferenciar maiúsculas e acentos', () => {
  assert.equal(vault.normaliza('  Ação Ênfase Pão Coração  '), 'acao enfase pao coracao');
  assert.equal(vault.normaliza('São João'), vault.normaliza('sao joao'));
  // o mesmo texto escrito com acentos separados (como o macOS grava nomes de arquivo)
  assert.equal(vault.normaliza('Ação'), 'acao');
});

test('notas: um atalho quebrado na pasta de memória não derruba a lista', (t) => {
  const pasta = path.join(vault.VAULT, 'Atalhos');
  fs.mkdirSync(pasta, { recursive: true });
  vault.writeNote('Atalhos/Boa', '# Boa');
  try { fs.symlinkSync(path.join(pasta, 'nao-existe.md'), path.join(pasta, 'Quebrada.md')); }
  catch { t.skip('este sistema não deixa criar atalhos'); return; }
  const ids = vault.listNotes().map((n) => n.id);
  assert.ok(ids.includes('Atalhos/Boa'));
  assert.ok(!ids.includes('Atalhos/Quebrada'));
});

test('.env: arquivo salvo pelo Bloco de Notas com BOM no começo', () => {
  const arq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-env-')), '.env');
  fs.writeFileSync(arq, '﻿JT_PRIMEIRA=chave-de-teste\r\nJT_SEGUNDA=2\r\n', 'utf8');
  delete process.env.JT_PRIMEIRA; delete process.env.JT_SEGUNDA;
  loadEnv(arq);
  assert.equal(process.env.JT_PRIMEIRA, 'chave-de-teste', 'a primeira linha também vale');
  assert.equal(process.env.JT_SEGUNDA, '2');
  delete process.env.JT_PRIMEIRA; delete process.env.JT_SEGUNDA;
  fs.rmSync(path.dirname(arq), { recursive: true, force: true });
});

test('datas: dia, mês ou minuto que não existem não viram data nem hora', () => {
  const agora = new Date(2026, 11, 13, 10, 0);
  assert.equal(entenderQuando('pagar 31/02', agora), null);
  assert.equal(entenderQuando('ligar 15/13', agora), null);
  assert.equal(entenderQuando('reunião às 9:75', agora), null);
  const ok = entenderQuando('dentista 29/02/2028 às 9:45', agora);
  assert.equal(ok.data, '2028-02-29');
  assert.equal(ok.hora, '09:45');
  assert.equal(entenderQuando('pagar 30/11', agora).data, '2027-11-30');
});

test('datas: madrugada e "12 da noite"', () => {
  const agora = new Date(2026, 11, 13, 10, 0);
  const r1 = entenderQuando('tomar o voo amanhã às 3 da madrugada', agora);
  assert.equal(r1.hora, '03:00');
  assert.equal(r1.resto, 'tomar o voo');
  assert.equal(entenderQuando('desligar o forno amanhã às 12 da noite', agora).hora, '00:00');
  assert.equal(entenderQuando('jantar amanhã às 8 da noite', agora).hora, '20:00');
  assert.equal(entenderQuando('almoço amanhã às 12 da tarde', agora).hora, '12:00');
  assert.equal(entenderQuando('café amanhã às 7 da manhã', agora).hora, '07:00');
});

test('datas: "daqui a meia hora" e números por extenso', () => {
  const agora = new Date(2026, 11, 13, 10, 0);
  const meia = entenderQuando('tirar o bolo do forno daqui a meia hora', agora);
  assert.equal(meia.hora, '10:30');
  assert.equal(meia.resto, 'tirar o bolo do forno');
  assert.equal(entenderQuando('ligar para a Ana daqui a uma hora', agora).hora, '11:00');
  assert.equal(entenderQuando('sair daqui a uma hora e meia', agora).hora, '11:30');
  assert.equal(entenderQuando('desligar a panela em dez minutos', agora).hora, '10:10');
  assert.equal(entenderQuando('buscar o carro em 2 horas', agora).hora, '12:00');
  assert.equal(entenderQuando('reunião daqui a três horas', agora).hora, '13:00');
});

test('datas: "às 9 e meia" e outros minutos falados', () => {
  const agora = new Date(2026, 11, 13, 10, 0);
  const r = entenderQuando('dentista amanhã às 9 e meia', agora);
  assert.equal(r.hora, '09:30');
  assert.equal(r.resto, 'dentista');
  assert.equal(entenderQuando('reunião amanhã às 3 e meia da tarde', agora).hora, '15:30');
  assert.equal(entenderQuando('remédio amanhã às 8 e quinze', agora).hora, '08:15');
  assert.equal(entenderQuando('ônibus amanhã às 7 e quarenta e cinco', agora).hora, '07:45');
  assert.equal(entenderQuando('aula amanhã às 8 e 10 minutos', agora).hora, '08:10');
  const pao = entenderQuando('comprar pão amanhã às 9 e 2 litros de leite', agora);
  assert.equal(pao.hora, '09:00', 'sem "minutos", um número solto depois do "e" não vira minuto');
  assert.equal(entenderQuando('amanhã às 10:15 e meia dúzia de ovos', agora).hora, '10:15');
});

test('datas: hora por extenso depois de "às"', () => {
  const agora = new Date(2026, 11, 13, 10, 0);
  const r = entenderQuando('buscar as crianças amanhã às duas da tarde', agora);
  assert.equal(r.hora, '14:00');
  assert.equal(r.resto, 'buscar as crianças');
  assert.equal(entenderQuando('reunião amanhã à uma da tarde', agora).hora, '13:00');
  assert.equal(entenderQuando('treino amanhã às oito e meia', agora).hora, '08:30');
  assert.equal(entenderQuando('jantar amanhã às nove da noite', agora).hora, '21:00');
  const camisas = entenderQuando('lavar as duas camisas amanhã', agora);
  assert.equal(camisas.hora, '09:00', 'sem crase não é hora');
  assert.equal(camisas.resto, 'lavar as duas camisas');
});

test('datas: "segunda que vem" não deixa "que vem" no texto do lembrete', () => {
  const agora = new Date(2026, 11, 13, 10, 0); // domingo
  const r = entenderQuando('dentista segunda que vem às 10', agora);
  assert.equal(r.data, '2026-12-14');
  assert.equal(r.hora, '10:00');
  assert.equal(r.resto, 'dentista');
  assert.equal(entenderQuando('pagar a escola na sexta-feira da semana que vem', agora).resto, 'pagar a escola');
  assert.equal(entenderQuando('feira no sábado da próxima semana', agora).resto, 'feira');
});

test('datas: "daqui a 3 dias", "em duas semanas" e "semana que vem"', () => {
  const agora = new Date(2026, 11, 13, 10, 0); // domingo, 13/12
  let r = entenderQuando('ligar para o banco daqui a 3 dias às 15h', agora);
  assert.equal(r.data, '2026-12-16');
  assert.equal(r.hora, '15:00');
  assert.equal(r.resto, 'ligar para o banco');
  r = entenderQuando('revisar o contrato em duas semanas', agora);
  assert.equal(r.data, '2026-12-27');
  assert.equal(r.resto, 'revisar o contrato');
  assert.equal(entenderQuando('trocar o óleo dentro de uma semana', agora).data, '2026-12-20');
  r = entenderQuando('marcar o médico semana que vem', agora);
  assert.equal(r.data, '2026-12-20');
  assert.equal(r.resto, 'marcar o médico');
  assert.equal(entenderQuando('viagem na próxima semana', agora).resto, 'viagem');
  // o dia da semana continua valendo quando vem junto
  assert.equal(entenderQuando('dentista na terça da semana que vem', agora).data, '2026-12-15');
});

test('notas: uma pasta que não dá para ler fica de fora, e as outras notas aparecem', (t) => {
  vault.writeNote('Trancada/Segredo', '# Segredo');
  vault.writeNote('Livre/Aberta', '# Aberta');
  const trancada = path.join(vault.VAULT, 'Trancada');
  const original = fs.readdirSync;
  t.mock.method(fs, 'readdirSync', function (dir, ...resto) {
    if (path.resolve(String(dir)) === trancada) throw Object.assign(new Error('sem permissão'), { code: 'EACCES' });
    return original.call(this, dir, ...resto);
  });
  const ids = vault.listNotes().map((n) => n.id);
  assert.ok(ids.includes('Livre/Aberta'));
  assert.ok(!ids.includes('Trancada/Segredo'));
});

test('busca: repetir a palavra não muda a nota encontrada nem a pontuação', () => {
  vault.writeNote('Busca/Pomar', '# Pomar\n\nAs laranjeiras do pomar dão fruta em julho.');
  const uma = vault.search('laranjeiras', 5).find((n) => n.id === 'Busca/Pomar');
  const repetida = vault.search('laranjeiras laranjeiras laranjeiras', 5).find((n) => n.id === 'Busca/Pomar');
  assert.ok(uma && repetida);
  assert.equal(repetida.score, uma.score);
  // um texto enorme colado na busca continua funcionando
  assert.ok(vault.search('laranjeiras ' + 'palavra'.repeat(3) + ' outra'.repeat(5000), 5).some((n) => n.id === 'Busca/Pomar'));
});

test('datas: "daqui a um mês", "mês que vem" e "dia 20 do mês que vem"', () => {
  const agora = new Date(2026, 11, 13, 10, 0); // 13/12/2026
  let r = entenderQuando('renovar o seguro daqui a um mês', agora);
  assert.equal(r.data, '2027-01-13');
  assert.equal(r.resto, 'renovar o seguro');
  assert.equal(entenderQuando('revisão do carro em 3 meses', agora).data, '2027-03-13');
  r = entenderQuando('pagar o IPVA mês que vem às 8h', agora);
  assert.equal(r.data, '2027-01-13');
  assert.equal(r.hora, '08:00');
  assert.equal(r.resto, 'pagar o IPVA');
  assert.equal(entenderQuando('viagem no próximo mês', agora).resto, 'viagem');
  // 31 de janeiro mais um mês: último dia de fevereiro
  assert.equal(entenderQuando('fechar o caixa mês que vem', new Date(2027, 0, 31, 10, 0)).data, '2027-02-28');
  // "dia 20" sozinho ainda é este mês; "do mês que vem" pula para o seguinte
  assert.equal(entenderQuando('dentista dia 20', agora).data, '2026-12-20');
  r = entenderQuando('dentista dia 20 do mês que vem', agora);
  assert.equal(r.data, '2027-01-20');
  assert.equal(r.resto, 'dentista');
});

test('lembretes: o cabeçalho de uma lista nova cita todas as repetições, inclusive anual', () => {
  const antes = vault.readNote('Lembretes');
  try {
    vault.deleteNote('Lembretes');
    vault.addItem('lembretes', { texto: 'Aniversário da Ana', data: '2027-03-10', hora: '08:00', repetir: 'anual' });
    const txt = vault.readNote('Lembretes');
    assert.match(txt, /diario, semanal, mensal ou anual/);
    assert.equal(vault.listItems('lembretes')[0].repetir, 'anual');
  } finally {
    if (antes != null) vault.writeNote('Lembretes', antes); else vault.deleteNote('Lembretes');
  }
});

test('notas: nomes que o Windows não aceita viram nomes que funcionam', () => {
  assert.equal(vault.nomeLimpo('CON'), 'CON (nota)');
  assert.equal(vault.nomeLimpo('nul'), 'nul (nota)');
  assert.equal(vault.nomeLimpo('Com1.backup'), 'Com1.backup (nota)');
  assert.equal(vault.nomeLimpo('Console'), 'Console', 'só o nome exato é reservado');
  assert.equal(vault.nomeLimpo('.oculta'), 'oculta', 'ponto no começo esconderia a nota');
  assert.equal(vault.nomeLimpo('Fim com ponto...'), 'Fim com ponto');
  assert.equal(vault.nomeLimpo('Com\ttab\u0007 e sino'), 'Com tab e sino');
  assert.equal(vault.nomeLimpo('...'), 'Sem título');
  assert.equal(vault.nomeLimpo('Viagem: praia'), 'Viagem praia', 'o que já era tirado continua igual');
});

test('mapa: subpasta se liga à pasta de cima, mesmo sem nota direto nela', () => {
  vault.writeNote('Estudos/Idiomas/Inglês/Verbos', '# Verbos');
  vault.writeNote('Estudos/Idiomas/Espanhol', '# Espanhol');
  const g = vault.graph();
  const ids = new Set(g.nodes.map((n) => n.id));
  assert.ok(ids.has('p:Estudos'), 'a pasta Estudos aparece mesmo sem nota direto nela');
  const liga = (a, b) => g.links.some(([x, y]) => x === a && y === b);
  assert.ok(liga('n:Estudos/Idiomas/Inglês/Verbos', 'p:Estudos/Idiomas/Inglês'));
  assert.ok(liga('p:Estudos/Idiomas/Inglês', 'p:Estudos/Idiomas'));
  assert.ok(liga('p:Estudos/Idiomas', 'p:Estudos'));
  assert.equal(g.links.filter(([x, y]) => x === 'p:Estudos/Idiomas' && y === 'p:Estudos').length, 1, 'uma ligação só');
  assert.equal(g.nodes.find((n) => n.id === 'p:Estudos').nome, 'Estudos');
});

test('mapa: imagens e PDFs anexados não viram notas fantasmas, e [[Nota.md]] liga na nota', () => {
  assert.deepEqual(vault.parseLinks('![[foto da praia.png]] [[Contrato.PDF]] [[Viagem.md]] [[Versão 1.2]] [[Ideias#Lista|ideias]]'), ['Viagem', 'Versão 1.2', 'Ideias']);
  vault.writeNote('Anexos/Diário', '# Diário\n\n![[praia.jpg]]\n\nVer [[Perfil.md]].');
  const g = vault.graph();
  assert.ok(!g.nodes.some((n) => n.nome === 'praia.jpg'));
  assert.ok(g.links.some(([a, b]) => a === 'n:Anexos/Diário' && b === 'n:Perfil'));
});

test('mapa: tags do cabeçalho do Obsidian também entram', () => {
  const lista = (txt) => vault.parseTags(txt).sort();
  assert.deepEqual(lista('---\ntags: [Viagem, "praia"]\n---\n# Nota\n\ntexto #casa'), ['casa', 'praia', 'viagem']);
  assert.deepEqual(lista('---\ntitulo: X\ntags:\n  - trabalho\n  - "#urgente"\nautor: eu\n---\ncorpo'), ['trabalho', 'urgente']);
  assert.deepEqual(lista('---\ntag: estudo, idiomas/inglês\n---\n'), ['estudo', 'idiomas/inglês']);
  assert.deepEqual(lista('---\ntags: [2026]\n---\n'), [], 'número sozinho não é tag, como no corpo');
  assert.deepEqual(lista('Sem cabeçalho.\ntags: [nada]'), [], 'só vale no cabeçalho do começo');
});

test('mapa: [[apelido]] liga na nota que tem esse apelido no cabeçalho', () => {
  assert.deepEqual(vault.apelidos('---\naliases: [Mãe, "Dona Maria"]\n---\n# Maria'), ['Mãe', 'Dona Maria']);
  assert.deepEqual(vault.apelidos('---\nalias:\n  - Beto\n---\n'), ['Beto']);
  vault.writeNote('Pessoas/Roberto', '---\naliases:\n  - Beto\n---\n# Roberto');
  vault.writeNote('Pessoas/Festa', '# Festa\n\nChamar o [[Beto]].');
  const g = vault.graph();
  assert.ok(g.links.some(([a, b]) => a === 'n:Pessoas/Festa' && b === 'n:Pessoas/Roberto'));
  assert.ok(!g.nodes.some((n) => n.tipo === 'fantasma' && n.nome === 'Beto'));
});

test('voz: a leitura em voz alta pula cabeçalho, anexos, endereços, HTML e as barras das tabelas', () => {
  const nota = '---\ntags: [casa]\n---\n# Compras\n\n![[foto.png]] Veja [[Mercado#Lista|a lista]] e [[Feira#Sábado]].\n\n| Item | Preço |\n|---|---:|\n| Arroz | 20 |\n\nSite: https://loja.com/oferta?x=1 e <b>negrito</b>.';
  assert.equal(semMarkdown(nota), 'Compras Veja a lista e Feira. Item, Preço. Arroz, 20. Site: e negrito.');
  assert.equal(semMarkdown('**Olá**, tudo bem? Veja [o site](https://a.com).'), 'Olá, tudo bem? Veja o site.');
  assert.equal(semMarkdown('- um\n- dois'), 'um dois');
});

test('voz: a voz do navegador usa as mesmas regras da voz do servidor', () => {
  const raiz = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
  const corpo = (arquivo, nome) => {
    const txt = fs.readFileSync(path.join(raiz, arquivo), 'utf8');
    const i = txt.indexOf(`function ${nome}(s) {`);
    assert.ok(i >= 0, `${nome} não achada em ${arquivo}`);
    return txt.slice(txt.indexOf('{', i), txt.indexOf('\n}', i));
  };
  assert.equal(corpo('public/app.js', 'textoParaVoz'), corpo('lib/util.js', 'semMarkdown'), 'mudou uma, mude a outra também');
});

test('busca: o trecho mostrado não traz o cabeçalho YAML da nota', () => {
  vault.writeNote('Busca/Jardim', '---\ntags: [jardinagem]\naliases: [Quintal]\n---\n# Jardim\n\nPodar as roseiras em agosto.');
  const achada = vault.search('roseiras', 5).find((n) => n.id === 'Busca/Jardim');
  assert.ok(achada);
  assert.ok(!achada.trecho.includes('tags:'), achada.trecho);
  assert.match(achada.trecho, /Podar as roseiras/);
  // o cabeçalho ainda ajuda a achar a nota
  assert.ok(vault.search('quintal', 5).some((n) => n.id === 'Busca/Jardim'));
});

test('lembretes: um lembrete diário esquecido por dias volta para hoje, e não para o passado', () => {
  const antes = vault.readNote('Lembretes'), contasAntes = vault.readNote('Contas');
  try {
    vault.deleteNote('Lembretes');
    const agora = new Date(2026, 11, 13, 10, 0);
    const it = vault.addItem('lembretes', { texto: 'Tomar água', data: '2026-12-06', hora: '08:00', repetir: 'diario' });
    vault.toggleItem('lembretes', it.id, true, agora);
    const abertos = vault.listItems('lembretes').filter((x) => !x.feito);
    assert.deepEqual(abertos.map((x) => x.data), ['2026-12-13']);
    // semanal: a próxima terça ainda não passou
    const sem = vault.addItem('lembretes', { texto: 'Lixo reciclável', data: '2026-11-17', hora: '19:00', repetir: 'semanal' });
    vault.toggleItem('lembretes', sem.id, true, agora);
    assert.ok(vault.listItems('lembretes').some((x) => !x.feito && x.texto === 'Lixo reciclável' && x.data === '2026-12-15'));
    // contas continuam andando um mês por vez
    vault.deleteNote('Contas');
    const c = vault.addItem('contas', { nome: 'Internet', data: '2026-09-10', repetir: 'mensal' });
    vault.toggleItem('contas', c.id, true, agora);
    assert.ok(vault.listItems('contas').some((x) => !x.feito && x.data === '2026-10-10'));
  } finally {
    if (antes != null) vault.writeNote('Lembretes', antes); else vault.deleteNote('Lembretes');
    if (contasAntes != null) vault.writeNote('Contas', contasAntes); else vault.deleteNote('Contas');
  }
});

test('bom dia no modo local: "já venceu" para uma conta e "já venceram" para várias', async () => {
  const cerebro = await import('../lib/cerebro.js');
  const CHAVES = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'OPENAI_API_KEY'];
  const guardadas = Object.fromEntries(CHAVES.map((k) => [k, process.env[k]]));
  for (const k of CHAVES) delete process.env[k];
  const cfg = { nome: 'Jarvis', personalidade: 'mordomo', humor: 40, diasContas: 7 };
  // contas de testes anteriores podem já ter vencido, conforme o dia em que o teste roda
  for (const c of vault.listItems('contas')) vault.deleteItem('contas', c.id);
  try {
    vault.addItem('contas', { nome: 'Conta de água', data: '2020-01-05' });
    assert.match((await cerebro.conversar('bom dia', [], cfg)).texto, /Atenção: Conta de água já venceu\./);
    vault.addItem('contas', { nome: 'Conta de gás', data: '2020-01-06' });
    assert.match((await cerebro.conversar('bom dia', [], cfg)).texto, /Atenção: Conta de água, Conta de gás já venceram\./);
  } finally {
    for (const c of vault.listItems('contas')) vault.deleteItem('contas', c.id);
    for (const k of CHAVES) if (guardadas[k] !== undefined) process.env[k] = guardadas[k];
  }
});

test('contagem: "1 e-mail não lido" no singular e "3 e-mails não lidos" no plural', async () => {
  const { contagem } = await import('../lib/util.js');
  assert.equal(contagem(1, 'e-mail não lido', 'e-mails não lidos'), '1 e-mail não lido');
  assert.equal(contagem(3, 'e-mail não lido', 'e-mails não lidos'), '3 e-mails não lidos');
  assert.equal(contagem(0, 'nota', 'notas'), '0 notas');
});

test('tela: contagens no singular ("1 nota", "1 ligação") e no plural', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const def = app.match(/const qtd = (\(n, um, varios\) => .+);/);
  assert.ok(def, 'a função qtd existe no app.js');
  const qtd = new Function(`return ${def[1]}`)();
  assert.equal(qtd(1, 'nota', 'notas'), '1 nota');
  assert.equal(qtd(1, 'ligação', 'ligações'), '1 ligação');
  assert.equal(qtd(4, 'nota', 'notas'), '4 notas');
  assert.equal(qtd(0, 'ponto', 'pontos'), '0 pontos');
  // as frases que mostram a quantidade de notas e ligações passam pela escolha do singular
  assert.doesNotMatch(app, /\$\{(notas|links\.length|nodes\.length)\} (notas|ligações|pontos)\b/);
  assert.doesNotMatch(app, /Seu cérebro tem \$\{nodes/);
  assert.match(app, /'1 nota acesa'/);
});

test('abertura: botão Iniciar, opções em Configurações e música feita no navegador, sem arquivo de áudio', async () => {
  const { PADRAO } = await import('../lib/config.js');
  const raiz = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
  const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(raiz, 'app.js'), 'utf8');
  for (const id of ['abertura', 'bIniciar', 'bPular', 'abLog', 'bVerAbertura', 'cfgVozAbertura']) assert.ok(html.includes(`id="${id}"`), `falta #${id}`);
  for (const k of ['abertura', 'aberturaMusica', 'vozAbertura']) {
    assert.ok(k in PADRAO, `${k} fora do config`);
    assert.ok(html.includes(`data-cfg="${k}"`), `${k} fora de Configurações`);
  }
  assert.ok(html.includes(`<option value="${PADRAO.vozAbertura}">`), 'a voz padrão da abertura está na lista');
  assert.ok(/createOscillator/.test(js) && !/\.(mp3|ogg|wav)['"]/.test(js), 'a música é gerada, não um arquivo');
});

test('sons de aviso: cada som usado na tela existe, e há interruptor em Configurações', () => {
  const raiz = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
  const js = fs.readFileSync(path.join(raiz, 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
  const usados = new Set([...js.matchAll(/\bsom\('([a-z]+)'\)/g)].map((m) => m[1]));
  const bloco = js.slice(js.indexOf('const NOTAS_SOM'), js.indexOf('function som('));
  for (const s of ['acordar', 'ouvir', 'enviar', 'pronto', 'erro']) assert.ok(usados.has(s), `som ${s} nunca toca`);
  for (const s of usados) assert.ok(new RegExp(`\\b${s}: \\[`).test(bloco), `som ${s} sem notas`);
  assert.ok(html.includes('data-cfg="sonsInterface"'));
});
