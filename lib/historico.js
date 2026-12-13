// Histórico de conversas: fica em data/conversas.json, só neste computador (a pasta data/ não vai para o Git).
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, readJSON, writeJSON } from './util.js';

const MAX_CONVERSAS = 200;
const MAX_MENSAGENS = 300;
const MAX_TEXTO = 8000;
const ID_OK = /^[a-z0-9-]{8,40}$/;

const naoAchou = () => Object.assign(new Error('Conversa não encontrada'), { status: 404 });

/** Título automático da conversa: até 80 letras, cortado no fim de uma palavra e com "…" quando foi cortado. */
export function tituloCurto(texto, max = 80) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const pedaco = t.slice(0, max - 1);
  const espaco = pedaco.lastIndexOf(' ');
  return (espaco > max / 2 ? pedaco.slice(0, espaco) : pedaco).replace(/[\s,.;:!?-]+$/, '') + '…';
}

/** Cria um histórico guardado no arquivo indicado (os testes usam um arquivo temporário). */
export function criarHistorico(arquivo = path.join(DATA, 'conversas.json')) {
  // Um arquivo mexido à mão ou cortado no meio não pode derrubar a aba Conversas:
  // itens sem id são deixados de lado e os campos que faltam ganham um valor padrão.
  const ler = () => {
    const d = readJSON(arquivo, { conversas: [] });
    const lista = Array.isArray(d?.conversas) ? d.conversas : [];
    const conversas = lista
      .filter((c) => c && typeof c === 'object' && typeof c.id === 'string' && c.id)
      .map((c) => {
        const atualizada = typeof c.atualizada === 'string' ? c.atualizada : (typeof c.criada === 'string' ? c.criada : '');
        return {
          ...c,
          titulo: typeof c.titulo === 'string' && c.titulo ? c.titulo : 'Conversa',
          criada: typeof c.criada === 'string' ? c.criada : atualizada,
          atualizada,
          mensagens: Array.isArray(c.mensagens) ? c.mensagens.filter((m) => m && typeof m === 'object') : [],
        };
      });
    return { ...(d && typeof d === 'object' && !Array.isArray(d) ? d : {}), conversas };
  };
  const gravar = (d) => writeJSON(arquivo, d);
  const resumo = (c) => ({ id: c.id, titulo: c.titulo, nota: c.nota || null, criada: c.criada, atualizada: c.atualizada, total: c.mensagens.length });

  return {
    /** Lista da mais recente para a mais antiga, sem as mensagens. */
    listar() {
      return ler().conversas.slice().sort((a, b) => b.atualizada.localeCompare(a.atualizada)).map(resumo);
    },
    ler(id) {
      if (!ID_OK.test(String(id))) throw naoAchou();
      const c = ler().conversas.find((x) => x.id === id);
      if (!c) throw naoAchou();
      return c;
    },
    /**
     * Acrescenta mensagens numa conversa. Se o id não existir (ou vier vazio), começa uma conversa nova.
     * Devolve a conversa atualizada.
     */
    acrescentar(id, mensagens, { titulo, nota } = {}) {
      const d = ler();
      const agora = new Date().toISOString();
      let c = ID_OK.test(String(id || '')) ? d.conversas.find((x) => x.id === id) : null;
      if (!c) {
        const primeira = mensagens.find((m) => m.quem === 'eu')?.texto || 'Conversa';
        c = { id: crypto.randomUUID(), titulo: tituloCurto(titulo || primeira), nota: nota || null, criada: agora, atualizada: agora, mensagens: [] };
        d.conversas.push(c);
      }
      for (const m of mensagens) {
        const item = { quem: m.quem === 'eu' ? 'eu' : 'jarvis', texto: String(m.texto || '').slice(0, MAX_TEXTO), em: agora };
        if (Array.isArray(m.fontes) && m.fontes.length) item.fontes = m.fontes.slice(0, 12).map((f) => ({ id: f.id ? String(f.id) : undefined, titulo: String(f.titulo || '').slice(0, 200), url: f.url ? String(f.url).slice(0, 2000) : undefined }));
        if (Array.isArray(m.partes) && m.partes.length) item.partes = m.partes.slice(0, 60).map((p) => ({ texto: String(p.texto || '').slice(0, MAX_TEXTO), fontes: (p.fontes || []).filter(Number.isInteger).slice(0, 12) }));
        if (m.web) item.web = true;
        c.mensagens.push(item);
      }
      if (c.mensagens.length > MAX_MENSAGENS) c.mensagens = c.mensagens.slice(-MAX_MENSAGENS);
      c.atualizada = agora;
      // guarda só as conversas mais recentes
      if (d.conversas.length > MAX_CONVERSAS) {
        d.conversas.sort((a, b) => b.atualizada.localeCompare(a.atualizada));
        d.conversas.length = MAX_CONVERSAS;
      }
      gravar(d);
      return c;
    },
    renomear(id, titulo) {
      const d = ler();
      const c = d.conversas.find((x) => x.id === id);
      if (!c) throw naoAchou();
      c.titulo = String(titulo || '').replace(/\s+/g, ' ').trim().slice(0, 80) || c.titulo;
      gravar(d);
      return resumo(c);
    },
    apagar(id) {
      const d = ler();
      const antes = d.conversas.length;
      d.conversas = d.conversas.filter((x) => x.id !== id);
      if (d.conversas.length === antes) return false;
      gravar(d);
      return true;
    },
    apagarTodas() {
      const n = ler().conversas.length;
      gravar({ conversas: [] });
      return n;
    },
  };
}
