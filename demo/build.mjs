// Monta a demonstração estática do Jarvis em dist-demo/ (é isso que vai para o GitHub Pages).
// Uso: npm install && npm install --no-save esbuild && node demo/build.mjs
// Nada de memoria/, .env ou data/ entra aqui: só public/, lib/ e as notas de exemplo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = path.join(ROOT, 'demo');
const OUT = path.join(ROOT, 'dist-demo');
const REPO = 'https://github.com/jefsantana/Jarvis';

let esbuild;
try { esbuild = await import('esbuild'); }
catch { console.error('Falta o esbuild. Rode: npm install --no-save esbuild'); process.exit(1); }

const THREE = path.join(ROOT, 'node_modules', 'three', 'build', 'three.module.js');
if (!fs.existsSync(THREE)) { console.error('Falta o Three.js. Rode: npm install'); process.exit(1); }

/** Troca um trecho e para o build se ele não existir mais (assim a demo nunca sai quebrada sem aviso). */
function trocar(texto, de, para, onde) {
  if (!texto.includes(de)) throw new Error(`Não achei "${de}" em ${onde}. Ajuste demo/build.mjs.`);
  return texto.split(de).join(para);
}

// notas de exemplo: modelo-memoria/ e, por cima, demo/notas/
function lerNotas(pasta, base = pasta, out = {}) {
  if (!fs.existsSync(pasta)) return out;
  for (const e of fs.readdirSync(pasta, { withFileTypes: true })) {
    const full = path.join(pasta, e.name);
    if (e.isDirectory()) lerNotas(full, base, out);
    else if (e.name.endsWith('.md')) out[path.relative(base, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf8');
  }
  return out;
}
const NOTAS = { ...lerNotas(path.join(ROOT, 'modelo-memoria')), ...lerNotas(path.join(DEMO, 'notas')) };

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'vendor'), { recursive: true });
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });
fs.copyFileSync(THREE, path.join(OUT, 'vendor', 'three.module.js'));
fs.copyFileSync(path.join(DEMO, 'demo.css'), path.join(OUT, 'demo.css'));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

// a tela é a mesma do Jarvis; só o Three.js passa a vir de um caminho relativo (o site fica em /Jarvis/)
const appJs = path.join(OUT, 'app.js');
fs.writeFileSync(appJs, trocar(fs.readFileSync(appJs, 'utf8'), "import('/vendor/three.module.js')", "import('./vendor/three.module.js')", 'public/app.js'));

const manifesto = path.join(OUT, 'manifest.webmanifest');
fs.writeFileSync(manifesto, trocar(fs.readFileSync(manifesto, 'utf8'), '"start_url": "/"', '"start_url": "./"', 'public/manifest.webmanifest'));

let html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
html = trocar(html, '<title>Jarvis</title>', '<title>Jarvis · demonstração</title>\n<meta name="description" content="Demonstração do Jarvis, assistente pessoal com cérebro em notas .md e mapa 3D. Notas de exemplo, sem IA de verdade.">', 'index.html');
html = trocar(html, '<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="demo.css">', 'index.html');
html = trocar(html, '<body>', `<body class="demo">
<div id="demoBar" role="note"><b>Demonstração</b><span class="t"><span class="longo">Notas de exemplo e respostas simuladas, sem IA de verdade. O que você mudar fica só neste navegador.</span><span class="curto">Notas de exemplo, sem IA de verdade</span></span><a href="${REPO}#readme" target="_blank" rel="noopener">Ver no GitHub</a><button id="demoReset" type="button" title="Voltar às notas de exemplo">Recomeçar</button></div>`, 'index.html');
html = trocar(html, '<script src="app.js"></script>', '<script src="demo-api.js"></script>\n<script src="app.js"></script>', 'index.html');
fs.writeFileSync(path.join(OUT, 'index.html'), html);

// o "servidor" da demonstração: lib/ de verdade com node:fs, node:path e node:crypto trocados por versões do navegador
const shims = { 'node:fs': 'fs.js', 'node:path': 'path.js', 'node:crypto': 'crypto.js', 'node:url': 'url.js' };
await esbuild.build({
  entryPoints: [path.join(DEMO, 'api.js')],
  bundle: true, format: 'iife', platform: 'browser', target: ['es2020'], minify: true, legalComments: 'none',
  outfile: path.join(OUT, 'demo-api.js'),
  banner: { js: '/* Jarvis · demonstração (github.com/jefsantana/Jarvis) */ var process = { env: {} };' },
  define: { 'import.meta.url': '"file:///jarvis/lib/util.js"' },
  logLevel: 'warning',
  plugins: [{
    name: 'jarvis-demo',
    setup(b) {
      b.onResolve({ filter: /^node:/ }, (a) => {
        if (!shims[a.path]) throw new Error(`O módulo ${a.path} não tem versão de navegador na demonstração (veja demo/shims/).`);
        return { path: path.join(DEMO, 'shims', shims[a.path]) };
      });
      b.onResolve({ filter: /^notas-exemplo$/ }, () => ({ path: 'notas-exemplo', namespace: 'notas' }));
      b.onLoad({ filter: /.*/, namespace: 'notas' }, () => ({ contents: JSON.stringify(NOTAS), loader: 'json' }));
    },
  }],
});

console.log(`Demonstração pronta em ${path.relative(ROOT, OUT)}/ com ${Object.keys(NOTAS).length} notas de exemplo.`);
