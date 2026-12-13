// Memória do Jarvis: uma pasta de arquivos .md, compatível com o Obsidian.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, ymd, hm, addDays, addMonths, daysBetween } from './util.js';

export const VAULT = path.resolve(process.env.JARVIS_MEMORIA || path.join(ROOT, 'memoria'));
const IGNORAR = new Set(['.obsidian', '.lixeira', '.git', 'node_modules', '.trash']);

export const MODELO = path.join(ROOT, 'modelo-memoria');

/**
 * Na primeira vez que o Jarvis roda, a pasta de memória ainda não tem notas.
 * Então ele copia as notas de exemplo de modelo-memoria/ para lá. Uma pasta que já tem
 * notas (como um cofre do Obsidian) nunca é mexida. Devolve true se copiou.
 */
export function prepararMemoria(destino = VAULT, modelo = MODELO) {
  fs.mkdirSync(destino, { recursive: true });
  if (walk(destino).length || !fs.existsSync(modelo)) return false;
  fs.cpSync(modelo, destino, { recursive: true, force: false, errorOnExist: false });
  return true;
}

// ---------- arquivos ----------
/** Erro causado pelo pedido (e não pelo servidor): a API devolve o status certo, como 400 ou 404, em vez de 500. */
const erroDeUso = (status, mensagem) => Object.assign(new Error(mensagem), { status });

function safePath(id) {
  const invalido = () => Object.assign(new Error('Nome de nota inválido'), { status: 400 });
  const bruto = String(id ?? '');
  // barra caminhos para fora da pasta de memória: "..", pastas ocultas, "C:", caractere nulo e nomes gigantes
  if (!bruto || bruto.length > 400 || bruto.includes('\0') || /^[a-zA-Z]:/.test(bruto) || bruto.startsWith('/') || bruto.startsWith('\\')) throw invalido();
  const clean = bruto.replace(/\\/g, '/').replace(/\.md$/i, '');
  if (!clean || clean.split('/').some((p) => p === '..' || p === '.' || p === '' || p.startsWith('.'))) throw invalido();
  const full = path.resolve(VAULT, clean + '.md');
  if (!full.startsWith(VAULT + path.sep)) throw invalido();
  return full;
}
// Nomes que o Windows não deixa usar em arquivo, nem com extensão ("CON.md" também falha)
const RESERVADOS_WINDOWS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function nomeLimpo(titulo) {
  let nome = String(titulo).replace(/\s+/g, ' ').replace(/[\\:*?"<>|#^[\]\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120)
    // ponto no começo esconde a nota (e o Jarvis pula arquivos ocultos); ponto no fim o Windows apaga sozinho
    .replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
  if (RESERVADOS_WINDOWS.test(nome.split('.')[0])) nome += ' (nota)';
  return nome || 'Sem título';
}

function walk(dir, out = []) {
  // uma pasta sem permissão de leitura (ou apagada no meio da leitura) fica de fora, sem derrubar a lista
  let itens;
  try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of itens) {
    if (IGNORAR.has(e.name) || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name.toLowerCase().endsWith('.md')) out.push(full);
  }
  return out;
}

export function listNotes() {
  const notas = [];
  for (const full of walk(VAULT)) {
    // um atalho quebrado ou uma nota apagada agora mesmo (pelo Obsidian ou por um sincronizador) fica de fora
    let st;
    try { st = fs.statSync(full); } catch { continue; }
    if (!st.isFile()) continue;
    const id = path.relative(VAULT, full).replace(/\\/g, '/').replace(/\.md$/i, '');
    const parts = id.split('/');
    notas.push({ id, titulo: parts[parts.length - 1], pasta: parts.slice(0, -1).join('/'), tamanho: st.size, alterada: st.mtime.toISOString() });
  }
  return notas.sort((a, b) => a.id.localeCompare(b.id, 'pt-BR'));
}

export function readNote(id) {
  const full = safePath(id);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8');
}
/**
 * Grava a nota num arquivo temporário escondido (começa com ponto, então o Jarvis e o Obsidian
 * não o mostram) e depois troca o nome. Se o computador desligar no meio, a nota antiga fica inteira.
 */
export function writeNote(id, conteudo) {
  const full = safePath(id);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const tmp = path.join(path.dirname(full), `.${path.basename(full)}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tmp, conteudo, 'utf8');
    fs.renameSync(tmp, full);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* nada a limpar */ }
    // no Windows, um antivírus ou sincronizador pode segurar a nota por um instante: grava direto
    if (['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) fs.writeFileSync(full, conteudo, 'utf8');
    else throw e;
  }
  return id;
}
export function noteExists(id) {
  try { return fs.existsSync(safePath(id)); } catch { return false; }
}
/** Apagar move a nota para memoria/.lixeira, para dar para recuperar. */
export function deleteNote(id) {
  const full = safePath(id);
  if (!fs.existsSync(full)) return false;
  const lix = path.join(VAULT, '.lixeira');
  fs.mkdirSync(lix, { recursive: true });
  fs.renameSync(full, path.join(lix, `${Date.now()}-${path.basename(full)}`));
  return true;
}
export function appendNote(id, texto) {
  const atual = readNote(id);
  const base = atual == null ? `# ${id.split('/').pop()}\n\n` : atual.replace(/\s*$/, '\n\n');
  writeNote(id, base + texto.trim() + '\n');
}
/** Acha uma nota pelo título (sem diferenciar maiúsculas e acentos). */
export function findByTitle(titulo) {
  const alvo = normaliza(titulo);
  const notas = listNotes();
  return notas.find((n) => normaliza(n.titulo) === alvo) || notas.find((n) => normaliza(n.id) === alvo) || null;
}
export function normaliza(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

// ---------- ligações e mapa ----------
// Anexos que o Obsidian mostra dentro da nota (![[foto.png]]): não são notas, então não viram bolinha no mapa
const ANEXO = /\.(png|jpe?g|gif|webp|bmp|svg|avif|heic|pdf|mp3|wav|m4a|ogg|flac|webm|mp4|mov|mkv|zip|docx?|xlsx?|pptx?|csv|canvas|excalidraw)$/i;

export function parseLinks(conteudo) {
  const out = [];
  const re = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
  let m;
  while ((m = re.exec(conteudo))) {
    // [[Nota.md]] é a mesma nota que [[Nota]]
    const alvo = m[1].trim().replace(/\.md$/i, '');
    if (alvo && !ANEXO.test(alvo)) out.push(alvo);
  }
  return out;
}
export function parseTags(conteudo) {
  const semCodigo = conteudo.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const out = new Set();
  const re = /(^|\s)#([\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*)/gu;
  let m;
  while ((m = re.exec(semCodigo))) out.add(m[2].toLowerCase());
  for (const t of tagsDoCabecalho(conteudo)) out.add(t);
  return [...out];
}

/**
 * Lista de um campo do cabeçalho YAML do Obsidian ("tags", "aliases"...), nos três jeitos que ele aceita:
 * "tags: [casa, viagem]", "tags: casa, viagem" e a lista com "- casa" uma por linha.
 */
function listaDoCabecalho(conteudo, campos) {
  const fm = String(conteudo).match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!fm) return [];
  const linhas = fm[1].split(/\r?\n/);
  const brutas = [];
  for (let i = 0; i < linhas.length; i++) {
    const m = linhas[i].match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!m || !campos.includes(m[1].toLowerCase())) continue;
    if (m[2].trim()) brutas.push(...m[2].trim().replace(/^\[|\]$/g, '').split(','));
    else for (let j = i + 1; j < linhas.length && /^\s*-\s+/.test(linhas[j]); j++) brutas.push(linhas[j].replace(/^\s*-\s+/, ''));
  }
  return brutas.map((t) => t.trim().replace(/^["']|["']$/g, '').trim()).filter(Boolean);
}

function tagsDoCabecalho(conteudo) {
  return listaDoCabecalho(conteudo, ['tags', 'tag'])
    .map((t) => t.replace(/^#/, '').toLowerCase())
    .filter((t) => /^[\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*$/u.test(t));
}

/** Outros nomes da nota ("aliases" no cabeçalho): [[apelido]] liga na nota, como no Obsidian. */
export function apelidos(conteudo) {
  return listaDoCabecalho(conteudo, ['aliases', 'alias']);
}

const SISTEMA = new Set(['lembretes', 'contas', 'caixa de entrada']);
/** A nota de perfil vira o centro do mapa: "Perfil" na raiz, ou a nota com o nome do usuário. */
export function ehPerfil(titulo, usuario = '') {
  const t = normaliza(titulo);
  return t === 'perfil' || (!!usuario && t === normaliza(usuario)) || (!!process.env.JARVIS_USUARIO && t === normaliza(process.env.JARVIS_USUARIO));
}
/** Acha a nota de perfil do usuário. */
export function perfil(usuario = '') {
  return findByTitle('Perfil') || (usuario ? findByTitle(usuario) : null);
}

export function graph(usuario = '') {
  const notas = listNotes();
  const nodes = [], links = [];
  const byTitle = new Map(), seen = new Set(), pastasLigadas = new Set(), conteudos = new Map();
  const addNode = (n) => { if (!seen.has(n.id)) { seen.add(n.id); nodes.push(n); } };
  for (const n of notas) {
    const pasta = n.pasta.split('/')[0];
    let tipo = 'nota';
    if (pasta === 'skills') tipo = 'skill';
    else if (pasta === 'conversas') tipo = 'conversa';
    else if (!n.pasta && ehPerfil(n.titulo, usuario)) tipo = 'nucleo';
    else if (!n.pasta && SISTEMA.has(normaliza(n.titulo))) tipo = 'sistema';
    addNode({ id: 'n:' + n.id, nota: n.id, nome: n.titulo, tipo });
    byTitle.set(normaliza(n.titulo), 'n:' + n.id);
    let conteudo = '';
    try { conteudo = readNote(n.id) || ''; } catch { /* ignora */ }
    conteudos.set(n.id, conteudo);
  }
  // apelidos só valem quando nenhuma nota tem esse título
  for (const n of notas) {
    for (const a of apelidos(conteudos.get(n.id))) {
      const k = normaliza(a);
      if (!byTitle.has(k)) byTitle.set(k, 'n:' + n.id);
    }
  }
  for (const n of notas) {
    const src = 'n:' + n.id;
    if (n.pasta) {
      const pid = 'p:' + n.pasta;
      addNode({ id: pid, nome: n.pasta.split('/').pop(), tipo: 'pasta' });
      links.push([src, pid]);
      // subpasta se liga à pasta de cima (Projetos/Horta -> Projetos), para não ficar solta no mapa
      const partes = n.pasta.split('/');
      for (let k = partes.length - 1; k > 0; k--) {
        const filha = 'p:' + partes.slice(0, k + 1).join('/'), mae = 'p:' + partes.slice(0, k).join('/');
        if (seen.has(mae)) { if (!pastasLigadas.has(filha)) { pastasLigadas.add(filha); links.push([filha, mae]); } break; }
        addNode({ id: mae, nome: partes[k - 1], tipo: 'pasta' });
        pastasLigadas.add(filha); links.push([filha, mae]);
      }
    }
    const conteudo = conteudos.get(n.id) || '';
    for (const alvo of new Set(parseLinks(conteudo))) {
      let tid = byTitle.get(normaliza(alvo.split('/').pop()));
      if (!tid) {
        tid = 'f:' + normaliza(alvo);
        addNode({ id: tid, nome: alvo, tipo: 'fantasma' });
      }
      if (tid !== src) links.push([src, tid]);
    }
    for (const tag of parseTags(conteudo)) {
      const tid = 't:' + tag;
      addNode({ id: tid, nome: '#' + tag, tipo: 'tag' });
      links.push([src, tid]);
    }
  }
  // pastas e notas do sistema se ligam ao núcleo, para o mapa ficar com um centro
  const nucleo = nodes.find((n) => n.tipo === 'nucleo');
  if (nucleo) {
    for (const n of nodes) if ((n.tipo === 'pasta' && !n.id.slice(2).includes('/')) || n.tipo === 'sistema') links.push([nucleo.id, n.id]);
  }
  return { nodes, links };
}

// ---------- busca ----------
export function search(consulta, limite = 5) {
  // cada palavra conta uma vez ("horta horta" pesa o mesmo que "horta"), e no máximo 20 palavras,
  // para um texto colado enorme não deixar a busca lenta
  const termos = [...new Set(normaliza(consulta).split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 2))].slice(0, 20);
  if (!termos.length) return [];
  const res = [];
  for (const n of listNotes()) {
    if (n.pasta.startsWith('conversas')) continue;
    let conteudo = '';
    try { conteudo = readNote(n.id) || ''; } catch { continue; }
    const tit = normaliza(n.titulo), txt = normaliza(conteudo);
    let score = 0;
    for (const t of termos) {
      if (tit.includes(t)) score += 6;
      const c = txt.split(t).length - 1;
      score += Math.min(c, 8);
    }
    if (score > 0) {
      // o trecho mostrado sai do texto da nota, sem o cabeçalho YAML (tags, apelidos)
      const corpo = conteudo.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
      const ncorpo = normaliza(corpo);
      const i = Math.max(0, ncorpo.indexOf(termos.find((t) => ncorpo.includes(t)) || ''));
      const trecho = corpo.slice(Math.max(0, i - 80), i + 160).replace(/\s+/g, ' ').trim();
      res.push({ ...n, score, trecho, conteudo });
    }
  }
  return res.sort((a, b) => b.score - a.score).slice(0, limite);
}

// ---------- listas com data (Lembretes.md e Contas.md) ----------
// Formato de cada linha:  - [ ] 2026-12-15 09:00 | texto | repetir: mensal
const LINHA = /^(\s*[-*]\s+\[)([ xX])(\]\s+)(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?\s*\|\s*(.*)$/;

function cabecalho(tipo) {
  return tipo === 'lembretes'
    ? '# Lembretes\n\nO Jarvis lê e escreve esta lista. Formato: `- [ ] AAAA-MM-DD HH:MM | texto | repetir: diario, semanal, mensal ou anual`\n\n'
    : '# Contas\n\nO Jarvis lê e escreve esta lista. Formato: `- [ ] AAAA-MM-DD | nome | valor | repetir: mensal`. Marque [x] quando pagar.\n\n';
}
const arquivo = (tipo) => (tipo === 'lembretes' ? 'Lembretes' : 'Contas');
// Notas criadas no Windows usam \r\n no fim das linhas; ao mexer na lista, mantemos o mesmo jeito.
const fimDeLinha = (txt) => (/\r\n/.test(txt) ? '\r\n' : '\n');
const hashLinha = (s) => crypto.createHash('sha1').update(s.trim()).digest('hex').slice(0, 12);

export function listItems(tipo) {
  const txt = readNote(arquivo(tipo)) || '';
  const itens = [];
  for (const linha of txt.split(/\r?\n/)) {
    const m = linha.match(LINHA);
    if (!m) continue;
    const campos = m[6].split('|').map((s) => s.trim());
    let repetir = null;
    const resto = [];
    for (const c of campos) {
      const r = c.match(/^repetir:\s*(\w+)/i);
      if (r) repetir = normaliza(r[1]); else if (c) resto.push(c);
    }
    const item = { id: hashLinha(linha), feito: m[2].toLowerCase() === 'x', data: m[4], hora: m[5] || null, repetir };
    if (tipo === 'lembretes') item.texto = resto.join(' | ');
    else { item.nome = resto[0] || ''; item.valor = resto[1] || ''; }
    itens.push(item);
  }
  return itens.sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
}

function linhaDe(tipo, it) {
  const quando = it.hora ? `${it.data} ${it.hora}` : it.data;
  const partes = tipo === 'lembretes' ? [it.texto] : [it.nome, it.valor].filter(Boolean);
  if (it.repetir) partes.push(`repetir: ${it.repetir}`);
  return `- [${it.feito ? 'x' : ' '}] ${quando} | ${partes.join(' | ')}`;
}

/** Data que existe no calendário (recusa 2026-02-30, mês 13 etc.). */
export function dataValida(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}
/** Hora de 00:00 a 23:59. */
export function horaValida(s) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(s || ''));
  return !!m && Number(m[1]) < 24 && Number(m[2]) < 60;
}

export function addItem(tipo, it) {
  if (!dataValida(it.data)) throw Object.assign(new Error('Data inválida, use AAAA-MM-DD'), { status: 400 });
  if (it.hora && !horaValida(it.hora)) throw Object.assign(new Error('Hora inválida, use HH:MM'), { status: 400 });
  const limpo = (s) => String(s || '').replace(/[|\r\n]/g, ' ').trim();
  const item = {
    feito: false, data: it.data, hora: tipo === 'lembretes' ? (it.hora || '09:00') : (it.hora || null),
    repetir: ['diario', 'semanal', 'mensal', 'anual'].includes(normaliza(it.repetir || '')) ? normaliza(it.repetir) : null,
    texto: limpo(it.texto), nome: limpo(it.nome), valor: limpo(it.valor),
  };
  if (tipo === 'lembretes' && !item.texto) throw erroDeUso(400, 'Escreva o texto do lembrete');
  if (tipo === 'contas' && !item.nome) throw erroDeUso(400, 'Escreva o nome da conta');
  const atual = readNote(arquivo(tipo));
  const eol = atual == null ? '\n' : fimDeLinha(atual);
  let base = atual == null ? cabecalho(tipo) : atual.replace(/\s*$/, eol);
  if (!base.split(/\r?\n/).some((l) => LINHA.test(l))) base = base.replace(/\s*$/, eol + eol);
  const linha = linhaDe(tipo, item);
  writeNote(arquivo(tipo), base + linha + eol);
  return { ...item, id: hashLinha(linha) };
}

function proxima(data, repetir) {
  if (repetir === 'diario') return addDays(data, 1);
  if (repetir === 'semanal') return addDays(data, 7);
  if (repetir === 'mensal') return addMonths(data, 1);
  if (repetir === 'anual') return addMonths(data, 12);
  return null;
}

/** Marca ou desmarca. Se o item se repete, marcar como feito cria a próxima ocorrência. */
export function toggleItem(tipo, id, feito, agora = new Date()) {
  const txt = readNote(arquivo(tipo)) || '';
  const linhas = txt.split(/\r?\n/);
  const i = linhas.findIndex((l) => LINHA.test(l) && hashLinha(l) === id);
  if (i < 0) throw new Error('Item não encontrado, atualize a tela');
  const m = linhas[i].match(LINHA);
  const novo = feito === undefined ? m[2] === ' ' : !!feito;
  linhas[i] = m[1] + (novo ? 'x' : ' ') + m[3] + linhas[i].slice(m[1].length + 1 + m[3].length);
  const item = listItemsFrom(tipo, linhas[i]);
  if (novo && item && item.repetir) {
    let prox = proxima(item.data, item.repetir);
    // um lembrete que se repete e ficou dias para trás pula para a próxima vez que ainda vai acontecer
    // (o lembrete diário esquecido por uma semana volta para hoje, não para seis dias atrás).
    // Contas não pulam: cada mês atrasado é uma conta a pagar.
    if (tipo === 'lembretes') for (let n = 0; prox && prox < ymd(agora) && n < 5000; n++) prox = proxima(prox, item.repetir);
    const ja = linhas.some((l) => { const x = listItemsFrom(tipo, l); return x && !x.feito && x.data === prox && (x.texto || x.nome) === (item.texto || item.nome); });
    if (prox && !ja) linhas.splice(i + 1, 0, linhaDe(tipo, { ...item, feito: false, data: prox }));
  }
  writeNote(arquivo(tipo), linhas.join(fimDeLinha(txt)));
  return true;
}
function listItemsFrom(tipo, linha) {
  const m = linha.match(LINHA);
  if (!m) return null;
  const campos = m[6].split('|').map((s) => s.trim());
  let repetir = null; const resto = [];
  for (const c of campos) { const r = c.match(/^repetir:\s*(\w+)/i); if (r) repetir = normaliza(r[1]); else if (c) resto.push(c); }
  return { feito: m[2].toLowerCase() === 'x', data: m[4], hora: m[5] || null, repetir, texto: resto.join(' | '), nome: resto[0] || '', valor: resto[1] || '' };
}

export function deleteItem(tipo, id) {
  const txt = readNote(arquivo(tipo)) || '';
  const linhas = txt.split(/\r?\n/);
  const i = linhas.findIndex((l) => LINHA.test(l) && hashLinha(l) === id);
  if (i < 0) throw new Error('Item não encontrado, atualize a tela');
  linhas.splice(i, 1);
  writeNote(arquivo(tipo), linhas.join(fimDeLinha(txt)));
  return true;
}

/** Resumo do dia para a tela Hoje e para o "bom dia". */
export function resumoListas(agora = new Date(), diasContas = 7) {
  const hoje = ymd(agora), agoraHM = hm(agora);
  const lem = listItems('lembretes').filter((x) => !x.feito);
  const contas = listItems('contas').filter((x) => !x.feito);
  return {
    lembretesAtrasados: lem.filter((x) => x.data < hoje || (x.data === hoje && x.hora && x.hora < agoraHM)),
    lembretesHoje: lem.filter((x) => x.data === hoje && (!x.hora || x.hora >= agoraHM)),
    lembretesProximos: lem.filter((x) => x.data > hoje && daysBetween(hoje, x.data) <= 7),
    contasAtrasadas: contas.filter((x) => x.data < hoje),
    contasProximas: contas.filter((x) => x.data >= hoje && daysBetween(hoje, x.data) <= diasContas).map((x) => ({ ...x, dias: daysBetween(hoje, x.data) })),
  };
}

// ---------- skills ----------
export function parseFrontmatter(txt) {
  const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, corpo: txt };
  const meta = {};
  for (const l of m[1].split(/\r?\n/)) {
    const i = l.indexOf(':');
    if (i < 1) continue;
    let v = l.slice(i + 1).trim();
    // o Obsidian costuma gravar textos entre aspas: nome: "Bom dia"
    if (v.length > 1 && ((v[0] === '"' && v.endsWith('"')) || (v[0] === "'" && v.endsWith("'")))) v = v.slice(1, -1);
    meta[l.slice(0, i).trim()] = v;
  }
  return { meta, corpo: m[2] };
}
function montaFrontmatter(meta, corpo) {
  return '---\n' + Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join('\n') + '\n---\n' + corpo.replace(/^\s*/, '\n');
}
export function listSkills() {
  return listNotes().filter((n) => n.pasta === 'skills').map((n) => {
    const { meta, corpo } = parseFrontmatter(readNote(n.id) || '');
    return { id: n.id, nome: meta.nome || n.titulo, quando: meta.quando || '', ativa: String(meta.ativa ?? 'true') !== 'false', corpo: corpo.trim() };
  });
}
export function setSkillActive(id, ativa) {
  if (!String(id).startsWith('skills/')) throw erroDeUso(400, 'Não é uma skill');
  const txt = readNote(id);
  if (txt == null) throw erroDeUso(404, 'Skill não encontrada');
  const { meta, corpo } = parseFrontmatter(txt);
  meta.ativa = ativa ? 'true' : 'false';
  if (!meta.nome) meta.nome = id.split('/').pop();
  writeNote(id, montaFrontmatter(meta, corpo));
}
export function createSkill({ nome, quando, instrucoes }) {
  const titulo = nomeLimpo(nome);
  const id = 'skills/' + titulo;
  if (noteExists(id)) throw erroDeUso(409, 'Já existe uma skill com esse nome');
  const corpo = `# ${titulo}\n\n${String(instrucoes || 'Escreva aqui, passo a passo, o que o Jarvis deve fazer.').trim()}\n\nVeja também: [[Perfil]]\n`;
  writeNote(id, montaFrontmatter({ nome: titulo, ativa: 'true', quando: String(quando || '').replace(/\r?\n/g, ' ') }, corpo));
  return id;
}

// ---------- conversas ----------
export function logConversa(pergunta, resposta, usuario = 'Você', nome = 'Jarvis', agora = new Date()) {
  const id = 'conversas/' + ymd(agora);
  const atual = readNote(id);
  const base = atual == null ? `# Conversa de ${ymd(agora)}\n\n` : atual.replace(/\s*$/, '\n\n');
  writeNote(id, `${base}**${usuario || 'Você'}** (${hm(agora)}): ${pergunta.trim()}\n\n**${nome}**: ${resposta.trim()}\n`);
}
