// Versão mínima de node:url para a demonstração.
export function fileURLToPath(u) {
  try { return decodeURIComponent(new URL(String(u)).pathname); } catch { return '/jarvis/lib/util.js'; }
}
export function pathToFileURL(p) { return new URL('file://' + p); }
export default { fileURLToPath, pathToFileURL };
