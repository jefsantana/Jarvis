// Testes do Google com respostas de mentira (nunca chamam a internet).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-google-'));
process.env.JARVIS_DADOS = tmp;
process.env.GOOGLE_CLIENT_ID = 'id-de-teste';
process.env.GOOGLE_CLIENT_SECRET = 'segredo-de-teste';
const google = await import('../lib/google.js');
const fetchOriginal = globalThis.fetch;
after(() => { globalThis.fetch = fetchOriginal; fs.rmSync(tmp, { recursive: true, force: true }); });

const json = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json' } });

test('Google: com o acesso vencido, Agenda e Gmail ao mesmo tempo pedem um token novo uma vez só', async () => {
  fs.writeFileSync(path.join(tmp, 'google-token.json'), JSON.stringify({ access_token: 'velho', refresh_token: 'r', expira: 0 }));
  let renovacoes = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com/token')) { renovacoes++; await new Promise((r) => setTimeout(r, 20)); return json({ access_token: 'novo', expires_in: 3600 }); }
    if (u.includes('gmail')) return json({ messages: [], resultSizeEstimate: 0 });
    if (u.includes('calendarList')) return json({ items: [{ id: 'a', summary: 'A' }, { id: 'b', summary: 'B' }, { id: 'c', summary: 'C' }] });
    return json({ items: [{ summary: 'Reunião ' + u.split('/calendars/')[1].split('/')[0], start: { dateTime: '2026-12-14T10:00:00-03:00' }, end: { dateTime: '2026-12-14T11:00:00-03:00' } }] });
  };
  // a tela Hoje pede os dois juntos
  const [eventos, emails] = await Promise.all([google.eventos(1), google.emails(5)]);
  assert.equal(eventos.length, 3);
  assert.equal(emails.total, 0);
  assert.equal(renovacoes, 1);
});

test('Gmail: a prévia do e-mail chega sem os códigos de HTML', () => {
  assert.equal(google.semEntidades('Oi, Jef! Tudo certo para s&#39;ábado? Leve P&amp;B &quot;novo&quot; &lt;3'), 'Oi, Jef! Tudo certo para s\'ábado? Leve P&B "novo" <3');
  assert.equal(google.semEntidades('caf&#xe9; &nbsp;fim &naoexiste;'), 'café  fim &naoexiste;');
  assert.equal(google.semEntidades(undefined), '');
});

test('agenda: compromissos de agendas com fusos diferentes ficam na ordem da hora de verdade', async () => {
  const { ordenarEventos } = await import('../lib/google.js');
  const lista = [
    { titulo: 'Reunião (São Paulo)', inicio: '2026-12-14T09:00:00-03:00', diaInteiro: false },
    { titulo: 'Chamada (UTC)', inicio: '2026-12-14T11:30:00Z', diaInteiro: false },
    { titulo: 'Café (UTC)', inicio: '2026-12-14T11:00:00Z', diaInteiro: false },
    { titulo: 'Sem hora', inicio: undefined, diaInteiro: false },
  ];
  assert.deepEqual(ordenarEventos(lista).map((e) => e.titulo), ['Café (UTC)', 'Chamada (UTC)', 'Reunião (São Paulo)', 'Sem hora']);
  const comDiaInteiro = [
    { titulo: 'Amanhã cedo', inicio: new Date(2026, 11, 15, 7, 0).toISOString(), diaInteiro: false },
    { titulo: 'Feriado amanhã', inicio: '2026-12-15', diaInteiro: true },
    { titulo: 'Meia-noite', inicio: new Date(2026, 11, 15, 0, 0).toISOString(), diaInteiro: false },
  ];
  assert.deepEqual(ordenarEventos(comDiaInteiro).map((e) => e.titulo), ['Feriado amanhã', 'Meia-noite', 'Amanhã cedo']);
});

test('agenda: o mesmo convite em duas agendas aparece uma vez só', async () => {
  fs.writeFileSync(path.join(tmp, 'google-token.json'), JSON.stringify({ access_token: 'ok', refresh_token: 'r', expira: Date.now() + 3600000 }));
  const convite = { iCalUID: 'abc@google.com', summary: 'Reunião do projeto', start: { dateTime: '2026-12-14T10:00:00-03:00' }, end: { dateTime: '2026-12-14T11:00:00-03:00' } };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('calendarList')) return json({ items: [{ id: 'eu', summary: 'Pessoal' }, { id: 'time', summary: 'Time' }] });
    const agenda = decodeURIComponent(u.split('/calendars/')[1].split('/')[0]);
    const itens = [convite];
    // a mesma série em outro dia não é repetição; um evento sem iCalUID também entra
    if (agenda === 'time') itens.push({ ...convite, start: { dateTime: '2026-12-15T10:00:00-03:00' } }, { summary: 'Almoço', start: { dateTime: '2026-12-14T12:00:00-03:00' } });
    return json({ items: itens });
  };
  const lista = await google.eventos(2);
  assert.deepEqual(lista.map((e) => e.titulo), ['Reunião do projeto', 'Almoço', 'Reunião do projeto']);
});

test('Gmail: o remetente sem nome aparece pelo endereço, e não em branco', () => {
  assert.equal(google.remetente('"Ana Souza" <ana@exemplo.com>'), 'Ana Souza');
  assert.equal(google.remetente('Banco <avisos@banco.com>'), 'Banco');
  assert.equal(google.remetente('<avisos@banco.com>'), 'avisos@banco.com');
  assert.equal(google.remetente('loja@exemplo.com'), 'loja@exemplo.com');
  assert.equal(google.remetente('"" <vazio@exemplo.com>'), 'vazio@exemplo.com');
  assert.equal(google.remetente(undefined), '');
});
