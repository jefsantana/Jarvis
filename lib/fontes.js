// Fontes das respostas: a IA marca [1], [2]... depois de cada parte que tirou de uma nota.
// Aqui essas marcas viram "partes" com a lista de fontes, e somem do texto que é falado.

const MARCA = /\s*\[(\d{1,2}(?:\s*[,;]\s*\d{1,2})*)\]/g;
const PONTUACAO = /^[.,;:!?…)]+/;

/**
 * Separa o texto em partes, cada uma com as fontes citadas no fim dela.
 * `total` é quantas fontes existem; números fora disso são ignorados.
 * Devolve { texto, partes: [{ texto, fontes: [índices a partir de 0] }], usadas: [índices] }.
 */
export function extrairFontes(texto, total) {
  const bruto = String(texto || '');
  const partes = [];
  const usadas = new Set();
  let inicio = 0, m;
  MARCA.lastIndex = 0;
  while ((m = MARCA.exec(bruto))) {
    const nums = m[1].split(/[,;]/).map((x) => Number(x.trim()) - 1).filter((i) => i >= 0 && i < total);
    let fim = m.index + m[0].length;
    const trecho = bruto.slice(inicio, m.index);
    // a pontuação logo depois da marca ("terça [1].") fica com a mesma parte
    const p = bruto.slice(fim).match(PONTUACAO);
    const pont = p ? p[0] : '';
    fim += pont.length;
    MARCA.lastIndex = fim;
    inicio = fim;
    if (!trecho.trim() && partes.length) {
      // marcas seguidas ("[1] [2]") se juntam na parte anterior
      const ant = partes[partes.length - 1];
      ant.texto += pont;
      for (const i of nums) if (!ant.fontes.includes(i)) ant.fontes.push(i);
    } else {
      partes.push({ texto: trecho + pont, fontes: [...new Set(nums)] });
    }
    nums.forEach((i) => usadas.add(i));
  }
  if (inicio < bruto.length) partes.push({ texto: bruto.slice(inicio), fontes: [] });
  const limpas = partes.map((p) => ({ texto: p.texto.replace(/\s+/g, ' ').trim(), fontes: p.fontes })).filter((p) => p.texto || p.fontes.length);
  // junta com espaço só onde precisa (antes de pontuação, não)
  let textoLimpo = '';
  for (const p of limpas) textoLimpo += (textoLimpo && p.texto && !PONTUACAO.test(p.texto) ? ' ' : '') + p.texto;
  return { texto: textoLimpo.trim(), partes: limpas, usadas: [...usadas].sort((a, b) => a - b) };
}

/**
 * Na pesquisa na web, o Gemini diz quais trechos da resposta vieram de quais sites
 * (groundingSupports, com posições em bytes UTF-8). Aqui entram as marcas [n] nesses pontos.
 */
export function inserirCitacoesWeb(texto, supports = []) {
  const buf = Buffer.from(String(texto || ''), 'utf8');
  const marcas = new Map();
  for (const s of supports || []) {
    const fim = Number(s?.segment?.endIndex);
    const idx = (s?.groundingChunkIndices || []).filter(Number.isInteger);
    if (!Number.isFinite(fim) || fim < 0 || fim > buf.length || !idx.length) continue;
    const lista = marcas.get(fim) || new Set();
    idx.forEach((i) => lista.add(i + 1));
    marcas.set(fim, lista);
  }
  const posicoes = [...marcas.keys()].sort((a, b) => a - b);
  const pedacos = [];
  let ant = 0;
  for (const pos of posicoes) {
    pedacos.push(buf.subarray(ant, pos).toString('utf8'), ` [${[...marcas.get(pos)].sort((a, b) => a - b).join(', ')}]`);
    ant = pos;
  }
  pedacos.push(buf.subarray(ant).toString('utf8'));
  return pedacos.join('');
}

const linkSeguro = (url) => (/^https?:\/\//i.test(String(url || '')) ? String(url).replace(/[\s()<>]/g, (c) => encodeURIComponent(c)) : null);
const textoDeLink = (s) => String(s || 'site').replace(/[[\]\r\n]/g, ' ').trim() || 'site';

/** Monta a nota .md de uma pesquisa na web, com as marcas [n] e a lista de fontes no fim. */
export function notaDaPesquisa({ consulta, partes = [], fontes = [], buscas = [] }, data) {
  const corpo = partes.map((p) => {
    const nums = (p.fontes || []).filter((i) => Number.isInteger(i) && i >= 0 && i < fontes.length).map((i) => i + 1);
    return String(p.texto || '').trim() + (nums.length ? ` [${nums.join(', ')}]` : '');
  }).join(' ').trim();
  const lista = fontes.map((f, i) => {
    const url = linkSeguro(f.url);
    return url ? `${i + 1}. [${textoDeLink(f.titulo)}](${url})` : `${i + 1}. ${textoDeLink(f.titulo)}`;
  });
  const linhaConsulta = String(consulta || '').replace(/\s+/g, ' ').trim();
  return `# ${linhaConsulta || 'Pesquisa'}\n\n> Pesquisa na web feita pelo Jarvis em ${data}.\n\n${corpo || '(sem resumo)'}\n\n## Fontes\n\n${lista.join('\n') || '(nenhuma)'}\n${buscas.length ? `\nBuscas usadas: ${buscas.map((b) => String(b).replace(/\s+/g, ' ')).join('; ')}\n` : ''}\n#pesquisa\n`;
}
