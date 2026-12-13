// Um "disco" de mentira para a demonstração: os arquivos ficam na memória e no localStorage
// do navegador. Tem só o que lib/ usa de node:fs.
import { resolve, dirname, basename } from './path.js';

const CHAVE = 'jarvis.demo.disco.v1';
let arquivos = new Map(); // caminho -> { d: texto, t: data em ms }
let pastas = new Set(['/']);

try {
  const j = JSON.parse(globalThis.localStorage?.getItem(CHAVE) || 'null');
  if (j && j.a && Array.isArray(j.p)) { arquivos = new Map(Object.entries(j.a)); pastas = new Set(['/', ...j.p]); }
} catch { /* sem localStorage: fica só na memória */ }

function gravar() {
  try { globalThis.localStorage?.setItem(CHAVE, JSON.stringify({ a: Object.fromEntries(arquivos), p: [...pastas] })); } catch { /* cheio ou bloqueado */ }
}
const falta = (p) => Object.assign(new Error(`ENOENT: arquivo não encontrado, '${p}'`), { code: 'ENOENT' });
const dentro = (pai, p) => p.startsWith(pai === '/' ? '/' : pai + '/');

export function existsSync(p) { const c = resolve(p); return arquivos.has(c) || pastas.has(c); }
export function mkdirSync(p) {
  let c = resolve(p);
  const novas = [];
  while (!pastas.has(c)) { novas.push(c); c = dirname(c); }
  if (novas.length) { novas.forEach((x) => pastas.add(x)); gravar(); }
}
export function readFileSync(p) {
  const f = arquivos.get(resolve(p));
  if (!f) throw falta(p);
  return f.d;
}
export function writeFileSync(p, dado) {
  const c = resolve(p);
  if (!pastas.has(dirname(c))) throw falta(dirname(c));
  arquivos.set(c, { d: String(dado), t: Date.now() });
  gravar();
}
export function readdirSync(p, opts = {}) {
  const c = resolve(p);
  if (!pastas.has(c)) throw falta(p);
  const nomes = new Map();
  for (const x of pastas) if (x !== c && dirname(x) === c) nomes.set(basename(x), true);
  for (const x of arquivos.keys()) if (dirname(x) === c) nomes.set(basename(x), false);
  const lista = [...nomes.keys()].sort();
  return opts.withFileTypes ? lista.map((name) => ({ name, isDirectory: () => nomes.get(name), isFile: () => !nomes.get(name) })) : lista;
}
export function statSync(p) {
  const c = resolve(p);
  const f = arquivos.get(c);
  if (!f && !pastas.has(c)) throw falta(p);
  return { size: f ? new TextEncoder().encode(f.d).length : 0, mtime: new Date(f ? f.t : 0), isDirectory: () => !f, isFile: () => !!f };
}
export function renameSync(de, para) {
  const a = resolve(de), b = resolve(para);
  const f = arquivos.get(a);
  if (!f) throw falta(de);
  if (!pastas.has(dirname(b))) throw falta(dirname(b));
  arquivos.delete(a); arquivos.set(b, { ...f, t: Date.now() });
  gravar();
}
export function cpSync(de, para) {
  const a = resolve(de), b = resolve(para);
  for (const [k, f] of [...arquivos]) if (k === a || dentro(a, k)) { const novo = b + k.slice(a.length); mkdirSync(dirname(novo)); if (!arquivos.has(novo)) arquivos.set(novo, { ...f }); }
  for (const k of [...pastas]) if (dentro(a, k)) pastas.add(b + k.slice(a.length));
  gravar();
}
export function rmSync(p, opts = {}) {
  const c = resolve(p);
  if (!arquivos.delete(c)) {
    if (!pastas.has(c)) { if (opts.force) return; throw falta(p); }
    for (const k of [...arquivos.keys()]) if (dentro(c, k)) arquivos.delete(k);
    for (const k of [...pastas]) if (k === c || dentro(c, k)) pastas.delete(k);
  }
  gravar();
}

/** Apaga tudo o que a demonstração guardou (botão Recomeçar). */
export function apagarTudo() {
  arquivos = new Map(); pastas = new Set(['/']);
  try { globalThis.localStorage?.removeItem(CHAVE); } catch { /* nada */ }
}

const fs = { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, renameSync, cpSync, rmSync, apagarTudo };
export default fs;
