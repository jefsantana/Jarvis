import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Pasta de dados locais (configurações, token do Google, histórico de conversas). Fica fora do Git.
export const DATA = path.resolve(process.env.JARVIS_DADOS || path.join(ROOT, 'data'));

/**
 * Lê o arquivo .env (CHAVE=valor) sem dependências. Variáveis já definidas no sistema têm prioridade.
 * Aceita aspas, `export CHAVE=valor` e comentário no fim da linha depois de um espaço.
 */
export function loadEnv(file = path.join(ROOT, '.env')) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    const key = line.slice(0, i).trim().replace(/^export\s+/, '');
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    else val = val.replace(/\s+#.*$/, ''); // comentário no fim da linha: PORT=3000 # porta do Jarvis
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

export const pad = (n) => String(n).padStart(2, '0');

/** Número com a palavra certa: contagem(1, 'e-mail não lido', 'e-mails não lidos') dá "1 e-mail não lido". */
export function contagem(n, singular, plural) {
  return `${n} ${Number(n) === 1 ? singular : plural}`;
}

/** Data local no formato AAAA-MM-DD. */
export function ymd(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function hm(d = new Date()) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return ymd(dt);
}
export function addMonths(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const last = new Date(y, m - 1 + n + 1, 0).getDate();
  return ymd(new Date(y, m - 1 + n, Math.min(d, last)));
}
export function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
}

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function dataPorExtenso(d = new Date()) {
  return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}
export function saudacao(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
/**
 * Grava escrevendo primeiro num arquivo temporário e depois trocando de nome.
 * Se o computador desligar no meio, o arquivo antigo continua inteiro (nada de config.json pela metade).
 */
export function writeJSON(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* nada a limpar */ }
    throw e;
  }
}

const POR_EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50 };

const HORAS_FALADAS = { uma: 1, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12 };
const MINUTOS_FALADOS = { cinco: 5, dez: 10, quinze: 15, vinte: 20, 'vinte e cinco': 25, trinta: 30, quarenta: 40, 'quarenta e cinco': 45, cinquenta: 50 };

/** true se AAAA-MM-DD é um dia que existe (2026-02-30 e mês 13 não existem). */
function existeNoCalendario(s) {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/**
 * Entende datas e horas faladas em português: "hoje", "amanhã", "depois de amanhã",
 * "segunda", "dia 15", "15/12", "às 9", "9h30", "às 14:00", "daqui a 2 horas", "em 20 minutos",
 * "daqui a 3 dias", "em duas semanas", "semana que vem", "daqui a um mês", "mês que vem".
 * Devolve { data, hora, resto } ou null se não achar data nem hora.
 */
export function entenderQuando(texto, agora = new Date()) {
  let t = ' ' + texto + ' '; // mantém maiúsculas no texto; as buscas ignoram caixa
  let data = null, hora = null;
  // \b do JavaScript não entende acentos (amanhã, às), então usamos limites próprios
  const A = '(?<![\\p{L}\\p{N}])', Z = '(?![\\p{L}\\p{N}])';
  const R = (src) => new RegExp(src.replace(/<</g, A).replace(/>>/g, Z), 'iu');
  const tira = (re) => { t = t.replace(re, ' '); };

  // "daqui a meia hora", "daqui a uma hora e meia", "em dois minutos": números por extenso, como se fala
  let m = t.match(R('<<(?:daqui a|em|dentro de)\\s+(meia hora)>>'))
    || t.match(R(`<<(?:daqui a|em|dentro de)\\s+(\\d+|${Object.keys(POR_EXTENSO).join('|')})\\s*(min(?:uto)?s?|h(?:ora)?s?)(\\s+e\\s+meia)?>>`));
  if (m) {
    let minutos;
    if (/^meia/i.test(m[1])) minutos = 30;
    else {
      const n = /^\d+$/.test(m[1]) ? Number(m[1]) : POR_EXTENSO[m[1].toLowerCase()];
      minutos = m[2].toLowerCase().startsWith('m') ? n : n * 60 + (m[3] ? 30 : 0);
    }
    const d = new Date(agora.getTime() + minutos * 60000);
    data = ymd(d); hora = hm(d); tira(m[0]);
  }
  if (!data) {
    const depois = R('<<depois de amanh[ãa]>>'), amanha = R('<<amanh[ãa]>>'), hoje = R('<<hoje>>');
    if (depois.test(t)) { data = addDays(ymd(agora), 2); tira(depois); }
    else if (amanha.test(t)) { data = addDays(ymd(agora), 1); tira(amanha); }
    else if (hoje.test(t)) { data = ymd(agora); tira(hoje); }
  }
  if (!data) {
    // "daqui a 3 dias", "em duas semanas", "dentro de um mês": conta a partir de hoje
    m = t.match(R(`<<(?:daqui a|em|dentro de)\\s+(\\d+|${Object.keys(POR_EXTENSO).join('|')})\\s+(dias?|semanas?|m[êe]s|meses)>>`));
    if (m) {
      const n = /^\d+$/.test(m[1]) ? Number(m[1]) : POR_EXTENSO[m[1].toLowerCase()];
      const unidade = m[2].toLowerCase();
      data = unidade.startsWith('m') ? addMonths(ymd(agora), n) : addDays(ymd(agora), unidade.startsWith('s') ? n * 7 : n);
      tira(m[0]);
    }
  }
  if (!data) {
    m = t.match(R('<<(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?>>'));
    if (m) {
      const y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : agora.getFullYear();
      let cand = `${y}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
      if (!m[3] && cand < ymd(agora)) cand = `${y + 1}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
      // "31/02" ou "15/13" não existem no calendário: não viram data (e o lembrete não dá erro depois)
      if (existeNoCalendario(cand)) { data = cand; tira(m[0]); }
    }
  }
  if (!data) {
    m = t.match(R('<<dia\\s+(\\d{1,2})(\\s+do\\s+(?:m[êe]s que vem|pr[óo]ximo m[êe]s))?>>'));
    if (m) {
      const dia = Number(m[1]);
      // o próximo "dia N" que existe: em novembro, "dia 31" vira 31 de dezembro, e não 1º de dezembro.
      // "dia 5 do mês que vem" já começa a procurar no mês seguinte.
      for (let k = m[2] ? 1 : 0; k < 13 && dia >= 1 && dia <= 31; k++) {
        const d = new Date(agora.getFullYear(), agora.getMonth() + k, dia);
        if (d.getDate() !== dia) continue;
        if (ymd(d) >= ymd(agora)) { data = ymd(d); break; }
      }
      if (data) tira(m[0]);
    }
  }
  if (!data) {
    const nomes = ['domingo', 'segunda', 'ter[çc]a', 'quarta', 'quinta', 'sexta', 's[áa]bado'];
    for (let i = 0; i < 7; i++) {
      // "segunda que vem" e "segunda da semana que vem": o "que vem" sai junto, para não sobrar no texto do lembrete
      const re = R(`<<(?:na |no |pr[óo]xim[ao] )?${nomes[i]}(?:-feira)?(?:\\s+(?:que vem|da semana que vem|da pr[óo]xima semana))?>>`);
      if (re.test(t)) {
        let diff = (i - agora.getDay() + 7) % 7; if (diff === 0) diff = 7;
        data = addDays(ymd(agora), diff); tira(re); break;
      }
    }
  }
  if (!data) {
    // "semana que vem" e "na próxima semana", sem dia da semana: o mesmo dia, sete dias depois
    const semana = R('<<(?:na |da )?(?:semana que vem|pr[óo]xima semana)>>');
    if (semana.test(t)) { data = addDays(ymd(agora), 7); tira(semana); }
  }
  if (!data) {
    // "mês que vem" e "no próximo mês": o mesmo dia no mês seguinte (31/01 vira 28 ou 29/02)
    const mes = R('<<(?:no |do )?(?:m[êe]s que vem|pr[óo]ximo m[êe]s)>>');
    if (mes.test(t)) { data = addMonths(ymd(agora), 1); tira(mes); }
  }
  const especial = t.match(R('<<(?:ao |[àa] )?(meio[- ]dia|meia[- ]noite)>>'));
  if (especial) { hora = /^meio/i.test(especial[1]) ? '12:00' : '00:00'; tira(especial[0]); }
  if (!hora) m = t.match(R('<<(?:[àa]s?\\s+)?(\\d{1,2})(?::(\\d{2})|h(\\d{2})?|\\s*horas?)>>')) || t.match(R('<<[àa]s\\s+(\\d{1,2})>>'));
  else m = null;
  if (!hora && !m) {
    // "às duas da tarde", "à uma", "às oito": a hora por extenso, só depois de "às" ou "à" com crase
    // (sem crase, "as duas camisas" não é hora)
    const w = t.match(new RegExp(`(?<![\\p{L}\\p{N}])(?:às|à)\\s+(${Object.keys(HORAS_FALADAS).join('|')})(?![\\p{L}\\p{N}])`, 'iu'));
    if (w) { m = [w[0], String(HORAS_FALADAS[w[1].toLowerCase()])]; m.index = w.index; }
  }
  if (m && Number(m[1]) < 24 && Number(m[2] || m[3] || 0) < 60) {
    let h = Number(m[1]);
    let min = Number(m[2] || m[3] || 0);
    let usado = m[0];
    // "às 9 e meia", "às 3 e quinze", "às 8 e 10 minutos": os minutos logo depois da hora
    if (!m[2] && !m[3]) {
      const depois = t.slice(m.index + m[0].length);
      const e = depois.match(new RegExp(`^\\s+e\\s+(meia|${Object.keys(MINUTOS_FALADOS).sort((a, b) => b.length - a.length).join('|')}|\\d{1,2}\\s+minutos?)(?![\\p{L}\\p{N}])`, 'iu'));
      const extra = e && (/^meia$/i.test(e[1]) ? 30 : MINUTOS_FALADOS[e[1].toLowerCase()] ?? parseInt(e[1], 10));
      if (extra != null && extra < 60) { min = extra; usado += e[0]; }
    }
    t = t.slice(0, m.index) + ' ' + t.slice(m.index + usado.length);
    const periodo = t.match(R('<<da (manh[ãa]|tarde|noite|madrugada)>>'));
    if (periodo) {
      const p = periodo[1].toLowerCase();
      // "12 da noite" e "12 da madrugada" são meia-noite; "8 da noite" são 20h; "3 da madrugada" são 3h
      if (h === 12 && (p === 'noite' || p === 'madrugada')) h = 0;
      else if ((p === 'tarde' || p === 'noite') && h < 12) h += 12;
      tira(periodo[0]);
    }
    hora = `${pad(h)}:${pad(min)}`;
  }
  if (!data && !hora) return null;
  if (!data) data = hora && hora <= hm(agora) ? addDays(ymd(agora), 1) : ymd(agora);
  if (!hora) hora = '09:00';
  const resto = t.replace(R('<<(para|pra|às|as|de)\\s*$'), ' ').replace(/\s+/g, ' ').trim().replace(R('<<(para|pra|às|as)$'), '').trim();
  return { data, hora, resto };
}

/**
 * Tira a marcação do texto antes de ler em voz alta, para a voz não ler "colchete", "barra" ou um endereço letra por letra:
 * cabeçalho YAML da nota, blocos de código, imagens e anexos, links, endereços soltos, tags de HTML e as barras das tabelas.
 */
export function semMarkdown(s) {
  return String(s)
    .replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[\[[^\]]*\]\]/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<\/?[a-z][^>\n]*>/gi, ' ')
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/gm, ' ')
    .replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_, a, __, b) => b || a.replace(/#.*$/, ''))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/[^\s)]+/g, ' ')
    .replace(/^[ \t]*\|/gm, '').replace(/[ \t]*\|[ \t]*$/gm, '.')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/[*_`#>]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}
