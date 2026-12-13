// Versão mínima de node:path (estilo POSIX) para a demonstração rodar no navegador.
export const sep = '/';
export const delimiter = ':';

export function normalize(p) {
  const abs = String(p).startsWith('/');
  const out = [];
  for (const parte of String(p).split('/')) {
    if (!parte || parte === '.') continue;
    if (parte === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); }
    else out.push(parte);
  }
  const r = (abs ? '/' : '') + out.join('/');
  return r || (abs ? '/' : '.');
}
export const isAbsolute = (p) => String(p).startsWith('/');
export const join = (...partes) => normalize(partes.filter((x) => x !== '').join('/') || '.');
export function resolve(...partes) {
  let r = '';
  for (let i = partes.length - 1; i >= 0 && !r.startsWith('/'); i--) r = partes[i] + (r ? '/' + r : '');
  return normalize(r.startsWith('/') ? r : '/' + r);
}
export function dirname(p) {
  const n = normalize(p);
  const i = n.lastIndexOf('/');
  return i < 0 ? '.' : i === 0 ? '/' : n.slice(0, i);
}
export function basename(p, ext = '') {
  const b = normalize(p).split('/').pop();
  return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
}
export function extname(p) {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i) : '';
}
export function relative(de, para) {
  const a = resolve(de).split('/').filter(Boolean), b = resolve(para).split('/').filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
}
const path = { sep, delimiter, normalize, isAbsolute, join, resolve, dirname, basename, extname, relative };
path.posix = path;
export const posix = path;
export default path;
