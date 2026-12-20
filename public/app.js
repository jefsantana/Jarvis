'use strict';
// ============================================================
//  Jarvis — tela principal (sem frameworks)
// ============================================================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Número com a palavra no singular ou no plural: qtd(1, 'nota', 'notas') dá "1 nota". */
const qtd = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * Teclado e leitor de tela: os interruptores e chips que são <div> ou <span> passam a funcionar
 * com Tab, Enter e Espaço, e dizem se estão ligados (a classe "on" vira aria-checked ou aria-pressed).
 */
function comoBotao(el, papel = 'button', ligado = () => el.classList.contains('on')) {
  el.setAttribute('role', papel);
  el.tabIndex = 0;
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
  });
  if (papel === 'button' && !el.classList.contains('mode')) return;
  const attr = papel === 'switch' ? 'aria-checked' : 'aria-pressed';
  const sync = () => el.setAttribute(attr, String(ligado()));
  sync();
  new MutationObserver(sync).observe(el, { attributes: true, attributeFilter: ['class'] });
}
/** Botões de escolha (vista do mapa, qualidade): marca o escolhido e avisa o leitor de tela com aria-pressed. */
function marcarBotao(b, on) {
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
}
const isMobile = () => window.matchMedia('(max-width:820px)').matches;
const pad = (n) => String(n).padStart(2, '0');
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const br = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const enc = (id) => encodeURIComponent(id);

let CFG = {}, ESTADO = {};

// ---------- API ----------
async function api(caminho, opts = {}) {
  let r;
  try {
    r = await fetch('/api' + caminho, {
      method: opts.method || 'GET',
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    // o navegador só diz "Failed to fetch"; o motivo mais comum é o servidor ter sido fechado
    throw new Error('O Jarvis não respondeu. Ele ainda está aberto no computador?');
  }
  if (r.status === 401) { mostrarPin(); throw new Error('PIN necessário'); }
  const tipo = r.headers.get('content-type') || '';
  // resposta cortada ou trocada no caminho (Wi-Fi caindo, proxy) não vira "Unexpected token" na tela
  const quebrada = {};
  const dado = tipo.includes('json') ? await r.json().catch(() => quebrada) : await r.blob();
  if (!r.ok) throw new Error(dado?.erro || 'Erro ' + r.status);
  if (dado === quebrada) throw new Error('A resposta do Jarvis chegou incompleta. Tente de novo.');
  return dado;
}
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
}

// ---------- PIN ----------
function mostrarPin() { $('#gate').hidden = false; $('#fPin input').focus(); }
$('#fPin').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pin = new FormData(e.target).get('pin');
  const campo = e.target.querySelector('input[name="pin"]');
  let r;
  try {
    r = await fetch('/api/pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
  } catch { $('#pinErro').textContent = 'O Jarvis não respondeu. Ele ainda está aberto no computador?'; return; }
  if (r.ok) { $('#pinErro').textContent = ''; $('#gate').hidden = true; iniciar(); return; }
  // 429: muitas tentativas seguidas; o servidor diz quanto esperar
  const dado = await r.json().catch(() => ({}));
  $('#pinErro').textContent = r.status === 429 ? (dado.erro || 'Muitas tentativas. Espere um minuto.') : 'PIN errado.';
  campo.value = ''; campo.focus();
});

// ============================================================
//  MENUS
// ============================================================
let viewAtual = 'cerebro';
function abrirView(v, forcarAberto) {
  const mesma = v === viewAtual && !app.classList.contains('sideclosed');
  if (isMobile() && v === 'cerebro') { app.classList.add('sideclosed'); }
  else if (mesma && !forcarAberto) { app.classList.add('sideclosed'); }
  else app.classList.remove('sideclosed');
  viewAtual = v;
  $$('#rail button').forEach((b) => {
    const on = b.dataset.view === v;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $$('.view').forEach((s) => s.classList.toggle('on', s.dataset.view === v));
  app.classList.toggle('sidewide', v === 'notas' && !$('#editor').hidden);
  if (v === 'hoje') carregarHoje();
  if (v === 'conversas') carregarConversas();
  if (v === 'notas') carregarNotas();
  if (v === 'lembretes') carregarLembretes();
  if (v === 'contas') carregarContas();
  if (v === 'skills') carregarSkills();
  if (v === 'config') carregarConfigView();
  setTimeout(redimensionar, 30);
}
$$('#rail button').forEach((b) => b.addEventListener('click', () => abrirView(b.dataset.view)));

// ============================================================
//  MAPA DO CÉREBRO
// ============================================================
const TIPOS = {
  nucleo: { n: 'Você', um: 'Você', c: '#3ddc97', r: 11 },
  pasta: { n: 'Pastas', um: 'Pasta', c: '#f5c84c', r: 7.5 },
  sistema: { n: 'Listas', um: 'Lista', c: '#ff9a4d', r: 7 },
  nota: { n: 'Notas', um: 'Nota', c: '#5ee6a8', r: 4.6 },
  skill: { n: 'Skills', um: 'Skill', c: '#4ea8ff', r: 5.2 },
  tag: { n: 'Etiquetas', um: 'Etiqueta', c: '#ff6fae', r: 4 },
  conversa: { n: 'Conversas', um: 'Conversa', c: '#9b8cff', r: 3.6 },
  fantasma: { n: 'Ainda sem nota', um: 'Ainda sem nota', c: '#5d6f86', r: 3.2 },
};
// O mapa é desenhado em 3D com o Three.js (servido pelo próprio Jarvis em /vendor).
// Pontos e fios são desenhados com shaders próprios, para ficarem iguais ao visual 2D aprovado.
const cv = $('#cv'), lab = $('#lab'), lctx = lab.getContext('2d');
let W = 1, H = 1, DPR = 1, PR = 1, LPR = 1;
// Céu atrás do mapa (canvas próprio, sem WebGL): no 2D, estrelas e nebulosas; no 3D, só as nebulosas
// (as estrelas do 3D são pontos na própria cena). Para quem pede menos movimento, fica parado.
const ceu = $('#ceu'), cctx = ceu ? ceu.getContext('2d') : null;
const calmo = window.matchMedia('(prefers-reduced-motion: reduce)');
let ceuCamadas = [], ceuBrilhos = [], ceuTam = '', ceuUlt = '', angAnt = null, angAcum = 0;
let nodes = [], links = [], porId = new Map();
let foco = null, foco2 = null, caminho = null, alpha = 1, modoFoco = false, pulsos = true;
let rep = 100, dist = 38, mostrarNomes = true, girarSozinho = true;
const escondidos = new Set(['conversa']);
const guardado = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let qualidade = guardado.get('jarvis.qualidade3d') || 'alta', modoVista = 'orbita';
// Mapa 2D (mais leve) ou 3D. O 2D é desenhado no canvas dos nomes, sem WebGL.
let dim = guardado.get('jarvis.dimensao') === '2d' ? '2d' : '3d', semTres = false, loopLigado = false;
const v2 = { x: 0, y: 0, k: 1 }; let tw2 = null;
// Modos do painel da direita (câmera, holograma, foco e reflexos). A câmera nunca liga sozinha ao abrir.
const modos = (() => { try { return { holo: false, focoTela: false, reflexos: false, ...JSON.parse(guardado.get('jarvis.modos') || '{}'), camera: false }; } catch { return { holo: false, focoTela: false, reflexos: false, camera: false }; } })();
const mapaOk = () => !!renderer || dim === '2d';
let THREE = null, renderer = null, camera = null, alvo = null, malhaNos, malhaPulsos, malhaFios, UN, UF, V3, tmp = null;
let maxBuf = { w: 8192, h: 8192 }, raioMapa = 400, centroTela = { x: 0, y: 0 };
const esf = { r: 900, th: 0.55, ph: 1.2 };
let yaw = 0, pitch = 0, tw = null, passeio = null, sobre = null, ultimoToque = 0, mexeuCamera = false;
const teclas = new Set(); let padF = false, padT = false;
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const COR = {}; for (const k in TIPOS) COR[k] = hexRgb(TIPOS[k].c);
// Temas de cor. A tela troca pelas variáveis do CSS (:root[data-tema]); aqui ficam as cores do mapa 3D.
const TEMAS = {
  padrao: {
    fundo: '#060a13', destaque: '#3ddc97',
    // cores vivas por tipo: roxo, âmbar, ciano, verde-limão, rosa e verde-água, com o verde do Jarvis no centro
    tipos: { nucleo: '#3ddc97', pasta: '#A78BFA', sistema: '#FBBF24', nota: '#67E8F9', skill: '#A3E635', tag: '#F472B6', conversa: '#5EEAD4', fantasma: '#5d6f86' },
    fios: { foco: [61, 220, 151, 0.8], on: [110, 175, 200, 0.34], off: [90, 130, 170, 0.07] }, pulso: [175, 235, 255],
    // nebulosas do fundo: azul, roxo e ciano, bem fracas
    nebulosas: ['#3B6FF0', '#8B5CF6', '#22D3EE'],
  },
  // Oceano, Aurora e Lagoa: mesmo fundo preto do Padrão; só mudam as cores de destaque, do anel e do mapa.
  oceano: { fundo: '#060a13', destaque: '#4FC3F7',
    tipos: { nucleo: '#4FC3F7', pasta: '#FFD166', sistema: '#FF9F7A', nota: '#2DD4BF', skill: '#60A5FA', tag: '#F472B6', conversa: '#A78BFA', fantasma: '#5B7390' },
    fios: { foco: [79, 195, 247, 0.85], on: [79, 195, 247, 0.24], off: [90, 140, 190, 0.08] }, pulso: [200, 240, 255],
    nebulosas: ['#2563EB', '#7C3AED', '#4FC3F7'] },
  aurora: { fundo: '#060a13', destaque: '#C084FC',
    tipos: { nucleo: '#C084FC', pasta: '#FBBF24', sistema: '#FB923C', nota: '#34D399', skill: '#38BDF8', tag: '#F0ABFC', conversa: '#818CF8', fantasma: '#5D6890' },
    fios: { foco: [192, 132, 252, 0.85], on: [56, 189, 248, 0.24], off: [100, 120, 200, 0.08] }, pulso: [235, 215, 255],
    nebulosas: ['#6366F1', '#C084FC', '#38BDF8'] },
  lagoa: { fundo: '#060a13', destaque: '#2EC4B6',
    tipos: { nucleo: '#2EC4B6', pasta: '#FCD34D', sistema: '#FDA4AF', nota: '#5EEAD4', skill: '#7DD3FC', tag: '#F9A8D4', conversa: '#93C5FD', fantasma: '#4E7A80' },
    fios: { foco: [46, 196, 182, 0.85], on: [94, 234, 212, 0.24], off: [80, 150, 160, 0.08] }, pulso: [200, 255, 245],
    nebulosas: ['#3B82F6', '#6D5BD0', '#2EC4B6'] },
};
let tema = 'padrao', FIO = {}, PULSO = [];
// dica que aparece ao passar o mouse num ponto (só com mouse; no toque o toque já foca)
const dica = $('#dica'); let dicaDe = null, dicaV = null;
function esconderDica() { if (dica) dica.hidden = true; dicaDe = null; }
let nebSprites = null, dtQuadro = 0.016;
// estrelas 3D do mapa (criadas quando o Three.js carrega)
const estrelas3D = { grupo: null, camadas: [], S: 0, cor: true };
function aplicarTema(t) {
  if (!TEMAS[t]) t = 'padrao';
  tema = t; const T = TEMAS[t];
  if (t === 'padrao') delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = t;
  guardado.set('jarvis.tema', t);
  for (const k in TIPOS) { TIPOS[k].c = T.tipos[k]; COR[k] = hexRgb(T.tipos[k]); }
  for (const k in T.fios) { const [r, g, b, a] = T.fios[k]; FIO[k] = [r / 255, g / 255, b / 255, a]; }
  PULSO = T.pulso.map((v) => v / 255);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', T.fundo);
  $$('.temas .mode').forEach((m) => m.classList.toggle('on', m.dataset.tema === t));
  const sel = $('#cfgTema'); if (sel) sel.value = t;
  nebSprites = null; ceuUlt = ''; estrelas3D.cor = true; esconderDica();
  if (nodes.length) { montarFiltro(); montarHubs(); if (foco && !caminho) focar(foco); }
}
aplicarTema(guardado.get('jarvis.tema') || 'padrao');
const grandeNo = (n) => n.tipo === 'nucleo' || n.tipo === 'pasta' || n.tipo === 'sistema';
const visivel = (n) => !escondidos.has(n.tipo);
const raio = (n) => TIPOS[n.tipo].r + Math.min(7, Math.sqrt(n.deg) * 0.7);
const raioMundo = (n) => raio(n) * 1.5;
function aceso(n) { if (caminho) return caminho.has(n); if (!foco) return true; return n === foco || foco.nb.includes(n); }
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
// Efeitos de cada ponto: cresce um pouco sob o mouse, a nota em foco respira devagar
// e a nota nova nasce como estrela (acende, cresce além do tamanho e se acomoda).
// Quem pede menos movimento vê tudo parado: sem respirar e sem nascer.
const NASCER_MS = 2200, EF = { k: 1, w: 0, g: 0 };
function efeito(n, agora) {
  const parado = calmo.matches, alvoH = n === sobre ? 1 : 0;
  n._hv = parado || n._hv === undefined ? alvoH : n._hv + (alvoH - n._hv) * (1 - Math.exp(-dtQuadro * 14));
  let k = 1 + 0.28 * n._hv, w = 0.1 * n._hv, g = 0.45 * n._hv;
  if (n === foco && !parado) { const s = 0.5 + 0.5 * Math.sin(((agora - t0) / 1000) * 2.1); k *= 1 + 0.13 * s; g += 0.55 * s; }
  if (n.nasc) {
    const p = Math.max(0, (agora - n.nasc) / NASCER_MS);
    if (p >= 1 || parado) n.nasc = 0;
    else {
      const c = Math.min(1, p / 0.2), cresce = 1 - Math.pow(1 - c, 3), q = limitar((p - 0.2) / 0.8, 0, 1), sobra = 1 - q * q * (3 - 2 * q);
      k *= cresce * (1 + 1.1 * sobra); w = Math.max(w, 0.8 * (1 - p)); g += 1.7 * (1 - p);
    }
  }
  EF.k = k; EF.w = w; EF.g = g; return EF;
}

const NOS_VS = `
attribute vec3 aPos;attribute vec3 aCol;attribute float aSize;attribute float aA;attribute float aGlow;attribute float aRing;
uniform float uFogA;uniform float uFogB;uniform float uBrilho;
varying vec2 vUv;varying vec3 vCol;varying float vA;varying float vGlow;varying float vRing;
void main(){
  vec4 mv=modelViewMatrix*vec4(aPos,1.0);
  float dist=-mv.z;
  float fog=clamp(1.0-(dist-uFogA)/uFogB,0.22,1.0);
  float nearF=smoothstep(2.0,12.0,dist);
  float q=(aGlow>0.0||uBrilho>0.5)?2.5:1.6;
  mv.xy+=position.xy*aSize*q;
  vUv=position.xy*q;
  vCol=aCol;vA=aA*fog*nearF;vGlow=aGlow;vRing=aRing;
  gl_Position=projectionMatrix*mv;
}`;
const NOS_FS = `
uniform float uBrilho;
varying vec2 vUv;varying vec3 vCol;varying float vA;varying float vGlow;varying float vRing;
void main(){
  float d=length(vUv);
  float aa=max(fwidth(d),0.0001)*1.2;
  float core=1.0-smoothstep(1.0-aa,1.0+aa,d);
  float halo=d>1.0?exp(-(d-1.0)*2.4):1.0;
  float glow=(vGlow*0.5+uBrilho*0.3)*halo*(1.0-smoothstep(2.05,2.45,d));
  vec3 hi=mix(vCol,vec3(1.0),0.1*(1.0-smoothstep(0.0,0.95,length(vUv-vec2(-0.38,0.38)))));
  float a=core+glow*(1.0-core);
  vec3 rgb=(hi*core+vCol*glow*(1.0-core))/max(a,0.0001);
  float ring=vRing*(smoothstep(1.28-aa,1.28+aa,d)-smoothstep(1.48-aa,1.48+aa,d));
  rgb=mix(rgb,vec3(1.0),ring);a=max(a,ring);
  a*=vA;
  if(a<0.004)discard;
  gl_FragColor=vec4(rgb,a);
}`;
const FIOS_VS = `
attribute vec3 aA;attribute vec3 aB;attribute vec4 aC;attribute float aW;
uniform vec2 uRes;uniform float uPR;uniform float uNear;uniform float uFogA;uniform float uFogB;uniform float uBrilho;
varying vec4 vC;varying float vPx;varying float vHalf;
void main(){
  vec4 a=modelViewMatrix*vec4(aA,1.0);
  vec4 b=modelViewMatrix*vec4(aB,1.0);
  vC=vec4(0.0);vPx=0.0;vHalf=1.0;
  if(a.z>-uNear&&b.z>-uNear){gl_Position=vec4(2.0,2.0,2.0,1.0);return;}
  if(a.z>-uNear){a=mix(a,b,(a.z+uNear)/(a.z-b.z));}
  else if(b.z>-uNear){b=mix(b,a,(b.z+uNear)/(b.z-a.z));}
  vec4 ca=projectionMatrix*a;vec4 cb=projectionMatrix*b;
  vec2 sa=ca.xy/ca.w*uRes*0.5;vec2 sb=cb.xy/cb.w*uRes*0.5;
  vec2 dir=sb-sa;float L=length(dir);
  dir=L>0.00001?dir/L:vec2(1.0,0.0);
  vec2 nrm=vec2(-dir.y,dir.x);
  bool first=position.x<0.5;
  vec4 c=first?ca:cb;
  float core=max(aW*uPR,1.0);
  float w=core+3.0;
  c.xy+=nrm*position.y*w/uRes*c.w;
  float dist=-(first?a.z:b.z);
  float fog=clamp(1.0-(dist-uFogA)/uFogB,0.22,1.0);
  vC=vec4(aC.rgb,min(1.0,aC.a*fog*min(aW*uPR,1.0)*(1.0+uBrilho*0.8)));
  vPx=position.y*w*0.5;vHalf=core*0.5;
  gl_Position=c;
}`;
const FIOS_FS = `
varying vec4 vC;varying float vPx;varying float vHalf;
void main(){
  float a=vC.a*(1.0-smoothstep(vHalf-0.5,vHalf+0.8,abs(vPx)));
  if(a<0.003)discard;
  gl_FragColor=vec4(vC.rgb,a);
}`;

// Estrelas 3D: pontos de verdade numa casca em volta do mapa. Têm tamanho pela distância (com limite),
// um disco suave e cada uma pisca no seu ritmo. uLuz faz a camada inteira subir e descer devagar.
const ESTR_VS = `
attribute float aSize;attribute float aA;attribute float aPh;attribute float aF;attribute vec3 aCol;
uniform float uT;uniform float uPR;uniform float uRef;uniform float uLuz;
varying vec3 vC;varying float vA;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.0);
  float k=clamp(uRef/max(1.0,-mv.z),0.55,2.4);
  float px=aSize*k*uPR;
  gl_PointSize=max(1.5,px);
  vA=aA*uLuz*(0.68+0.32*sin(uT*aF+aPh))*min(1.0,px/1.5);
  vC=aCol;
  gl_Position=projectionMatrix*mv;
}`;
const ESTR_FS = `
varying vec3 vC;varying float vA;
void main(){
  vec2 p=gl_PointCoord*2.0-1.0;float r2=dot(p,p);
  if(r2>1.0)discard;
  float a=vA*(1.0-r2)*(1.0-r2);
  if(a<0.004)discard;
  gl_FragColor=vec4(vC,a);
}`;

import('/vendor/three.module.js')
  .catch(() => import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'))
  .then((m) => { THREE = m; iniciarMapa(); })
  .catch(() => { semTres = true; dim = '2d'; toast('Não consegui carregar o 3D (rode npm install e reinicie o Jarvis). Mostrando o mapa em 2D.', 8000); iniciarLoop(); });
function iniciarLoop() {
  if (loopLigado) return;
  loopLigado = true; aplicarDim(); redimensionar();
  requestAnimationFrame(quadro);
}

function iniciarMapa() {
  V3 = THREE.Vector3; alvo = new V3(); tmp = new V3();
  try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: true, depth: false, stencil: false, powerPreference: 'high-performance' }); }
  catch { renderer = null; semTres = true; dim = '2d'; toast('Seu navegador não liberou o 3D (WebGL). Mostrando o mapa em 2D.', 8000); iniciarLoop(); return; }
  renderer.setClearColor(0x000000, 0);
  const gl = renderer.getContext();
  const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [8192, 8192], rb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 8192;
  maxBuf = { w: Math.min(dims[0], rb), h: Math.min(dims[1], rb) };
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (qualidade === '4k' || qualidade === '8k') { mudarQualidade('alta'); toast('A placa de vídeo não aguentou essa resolução. Voltei para Alta.'); } });
  camera = new THREE.PerspectiveCamera(55, 1, 1, 9000);
  const quad = (xs) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(xs, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const mat = (vs, fs, u) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: u, transparent: true, depthTest: false, depthWrite: false });
  UF = { uRes: { value: new THREE.Vector2(1, 1) }, uPR: { value: 1 }, uNear: { value: 1.5 }, uFogA: { value: 500 }, uFogB: { value: 700 }, uBrilho: { value: modos.reflexos ? 1 : 0 } };
  UN = { uFogA: { value: 500 }, uFogB: { value: 700 }, uBrilho: UF.uBrilho };
  malhaFios = new THREE.Mesh(quad([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), mat(FIOS_VS, FIOS_FS, UF));
  malhaPulsos = new THREE.Mesh(quad([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), mat(NOS_VS, NOS_FS, UN));
  malhaNos = new THREE.Mesh(quad([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), mat(NOS_VS, NOS_FS, UN));
  malhaFios.renderOrder = 0; malhaPulsos.renderOrder = 1; malhaNos.renderOrder = 2;
  const cena = new THREE.Scene();
  for (const m of [malhaFios, malhaPulsos, malhaNos]) { m.frustumCulled = false; m.geometry.instanceCount = 0; m.userData = {}; cena.add(m); }
  malhaNos.userData.cena = cena;
  criarEstrelas3D(cena);
  prepararBuffers();
  redimensionar();
  if ('ResizeObserver' in window) new ResizeObserver(() => redimensionar()).observe(app);
  const c = centro(); raioMapa = espalhamento(c); esf.r = raioMapa * 2.6; alvo.copy(c); aplicarOrbita();
  $$('.qb').forEach((b) => marcarBotao(b, b.dataset.q === qualidade));
  iniciarLoop();
}
// cria (ou aumenta) os buffers quando o número de notas muda
function prepararBuffers() {
  if (!renderer) return;
  const garantir = (malha, campos, n) => {
    const u = malha.userData;
    if (u.cap >= n) return;
    const cap = Math.max(64, Math.ceil(n * 1.5));
    for (const [nome, tam] of campos) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * tam), tam); a.setUsage(THREE.DynamicDrawUsage);
      malha.geometry.setAttribute(nome, a); u[nome] = a;
    }
    u.cap = cap;
  };
  const pontos = [['aPos', 3], ['aCol', 3], ['aSize', 1], ['aA', 1], ['aGlow', 1], ['aRing', 1]];
  garantir(malhaNos, pontos, nodes.length);
  garantir(malhaPulsos, pontos, links.length);
  garantir(malhaFios, [['aA', 3], ['aB', 3], ['aC', 4], ['aW', 1]], links.length);
}

// ---------- tamanho, qualidade e área livre da tela ----------
const NOME_Q = { normal: 'Normal', alta: 'Alta', '4k': '4K', '8k': '8K' };
function pixelDesejado() {
  const d = window.devicePixelRatio || 1;
  if (qualidade === 'normal') return Math.min(d, 1.5);
  if (qualidade === 'alta') return Math.max(2, Math.min(d, 3));
  if (qualidade === '4k') return Math.max(d, 3840 / W);
  return Math.max(d, 7680 / W);
}
function areaLivre() {
  const r = app.getBoundingClientRect();
  if (modos.focoTela) return isMobile() ? { x0: 0, x1: r.width, y0: 60, y1: r.height - 20 } : { x0: 10, x1: r.width - ($('#hud').offsetWidth + 40), y0: 50, y1: r.height - 20 };
  if (isMobile()) return { x0: 0, x1: r.width, y0: 60, y1: r.height - 230 };
  const side = $('#side'), esq = app.classList.contains('sideclosed') ? $('#rail').getBoundingClientRect().right : side.getBoundingClientRect().right;
  const dir = r.width - ($('#hud').offsetWidth + 40);
  return { x0: esq + 10, x1: dir, y0: 60, y1: r.height - 190 };
}
function redimensionar() {
  W = Math.max(1, app.clientWidth); H = Math.max(1, app.clientHeight); DPR = window.devicePixelRatio || 1;
  // no 2D o mapa inteiro é desenhado neste canvas: em Alta ou mais, desenha com pelo menos 2x para ficar nítido
  LPR = dim === '2d' && qualidade !== 'normal' ? Math.min(3, Math.max(2, DPR)) : DPR;
  lab.width = Math.round(W * LPR); lab.height = Math.round(H * LPR);
  montarCeu();
  const a = areaLivre();
  centroTela = { x: (a.x0 + a.x1) / 2 - W / 2, y: (a.y0 + a.y1) / 2 - H / 2 };
  if (!renderer) return;
  PR = Math.min(pixelDesejado(), maxBuf.w / W, maxBuf.h / H, 8);
  renderer.setPixelRatio(PR); renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.setViewOffset(W, H, -centroTela.x, -centroTela.y, W, H);
  camera.updateProjectionMatrix();
  UF.uRes.value.set(Math.round(W * PR), Math.round(H * PR)); UF.uPR.value = PR;
  $('#qInfo').textContent = NOME_Q[qualidade] + ' · ' + UF.uRes.value.x + '×' + UF.uRes.value.y;
}
window.addEventListener('resize', redimensionar);
function mudarQualidade(q) {
  qualidade = q; guardado.set('jarvis.qualidade3d', q);
  $$('.qb').forEach((b) => marcarBotao(b, b.dataset.q === q));
  redimensionar();
  if (q === '8k') toast(`8K desenha ${UF.uRes.value.x} pontos de largura. Fica muito nítido, mas pesa na placa de vídeo.`, 4500);
}
$$('.qb').forEach((b) => b.addEventListener('click', () => mudarQualidade(b.dataset.q)));

// ---------- carregar o grafo da memória ----------
async function carregarGrafo(manterCamera) {
  const g = await api('/grafo');
  const antigos = porId;
  porId = new Map();
  const esfera = () => { const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = 250 * Math.cbrt(Math.random()), s = Math.sqrt(1 - u * u); return [r * s * Math.cos(t), r * u, r * s * Math.sin(t)]; };
  nodes = g.nodes.map((n) => {
    const a = antigos.get(n.id), p = a ? [a.x, a.y, a.z] : esfera();
    const novo = { ...n, x: p[0], y: p[1], z: p[2], vx: 0, vy: 0, vz: 0, deg: 0, nb: [], nasc: a ? a.nasc || 0 : antigos.size ? performance.now() : 0 };
    porId.set(n.id, novo);
    return novo;
  });
  links = [];
  for (const [s, t] of g.links) {
    const a = porId.get(s), b = porId.get(t);
    if (!a || !b || a === b) continue;
    links.push({ s: a, t: b, ph: Math.random() });
    a.deg++; b.deg++; a.nb.push(b); b.nb.push(a);
  }
  // quem acabou de aparecer nasce ao lado de uma nota que já existia, e não num canto qualquer
  for (const n of nodes) {
    if (!n.nasc || antigos.has(n.id)) continue;
    const viz = n.nb.find((x) => antigos.has(x.id));
    if (viz) { n.x = viz.x + (Math.random() - 0.5) * 30; n.y = viz.y + (Math.random() - 0.5) * 30; n.z = viz.z + (Math.random() - 0.5) * 30; }
  }
  if (foco) foco = porId.get(foco.id) || null;
  if (sobre) sobre = porId.get(sobre.id) || null;
  esconderDica();
  if (caminho) { caminho = null; foco2 = null; }
  alpha = 1;
  if (!antigos.size) for (let i = 0; i < 300; i++) passo();
  prepararBuffers();
  montarFiltro(); montarHubs();
  const notas = nodes.filter((n) => n.nota).length;
  $('#cerebroInfo').textContent = `${qtd(notas, 'nota', 'notas')} · ${qtd(links.length, 'ligação', 'ligações')}`;
  if (!foco) inspetorVazio();
  if (!manterCamera) setTimeout(ajustar, 600);
}
function passo() {
  if (alpha < 0.003) return;
  const N = nodes.length, K = rep * alpha;
  for (let i = 0; i < N; i++) {
    const a = nodes[i]; if (!visivel(a)) continue;
    for (let j = i + 1; j < N; j++) {
      const b = nodes[j]; if (!visivel(b)) continue;
      const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, d2 = dx * dx + dy * dy + dz * dz + 0.01;
      if (d2 > 160000) continue;
      const f = K / d2;
      a.vx += dx * f; a.vy += dy * f; a.vz += dz * f; b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f;
    }
  }
  for (const l of links) {
    const a = l.s, b = l.t; if (!visivel(a) || !visivel(b)) continue;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const fator = a.tipo === 'nucleo' || b.tipo === 'nucleo' ? 2.6 : a.tipo === 'pasta' || b.tipo === 'pasta' ? 1.5 : 1;
    const f = ((d - dist * 1.3 * fator) / d) * 0.06 * alpha;
    a.vx += dx * f; a.vy += dy * f; a.vz += dz * f; b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f;
  }
  for (const n of nodes) {
    n.vx -= n.x * 0.004 * alpha; n.vy -= n.y * 0.004 * alpha; n.vz -= n.z * 0.004 * alpha;
    n.vx *= 0.82; n.vy *= 0.82; n.vz *= 0.82;
    if (dim === '2d') { n.vz = 0; n.z *= 0.8; }
    const s = Math.hypot(n.vx, n.vy, n.vz); if (s > 30) { n.vx *= 30 / s; n.vy *= 30 / s; n.vz *= 30 / s; }
    n.x += n.vx; n.y += n.vy; n.z += n.vz;
  }
  alpha *= 0.994;
}

// ---------- câmera ----------
const pos = (n) => new V3(n.x, n.y, n.z);
function centro() { const c = new V3(); let k = 0; for (const n of nodes) if (visivel(n)) { c.x += n.x; c.y += n.y; c.z += n.z; k++; } return k ? c.multiplyScalar(1 / k) : c; }
function espalhamento(c) { let m = 60; for (const n of nodes) if (visivel(n)) m = Math.max(m, Math.hypot(n.x - c.x, n.y - c.y, n.z - c.z)); return m; }
function aplicarOrbita() { const s = Math.sin(esf.ph); camera.position.set(alvo.x + esf.r * s * Math.sin(esf.th), alvo.y + esf.r * Math.cos(esf.ph), alvo.z + esf.r * s * Math.cos(esf.th)); camera.up.set(0, 1, 0); camera.lookAt(alvo); }
function orbitaDaCamera() { const d = camera.position.clone().sub(alvo); esf.r = Math.max(4, d.length()); esf.ph = limitar(Math.acos(limitar(d.y / esf.r, -1, 1)), 0.05, Math.PI - 0.05); esf.th = Math.atan2(d.x, d.z); }
function vooDaCamera() { const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'); yaw = e.y; pitch = limitar(e.x, -1.5, 1.5); }
const frente = () => new V3(0, 0, -1).applyQuaternion(camera.quaternion);
const olhandoPara = () => (modoVista === 'orbita' ? alvo.clone() : camera.position.clone().addScaledVector(frente(), 150));
function irPara(p, olhar, ms) { tw = { t: performance.now(), ms: ms || 950, p0: camera.position.clone(), l0: olhandoPara(), p1: p.clone(), l1: olhar.clone() }; }
function voarNo(n) {
  if (dim === '2d') { if (n) centrar2D(n); return; }
  if (!renderer || !n) return;
  const p = pos(n); let d = camera.position.clone().sub(p); if (d.lengthSq() < 1) d.set(0, 0.3, 1); d.normalize();
  irPara(p.clone().addScaledVector(d, grandeNo(n) ? 150 : 85), p); mexeuCamera = false;
}
function ajustar() {
  if (dim === '2d') { ajustar2D(); return; }
  if (!renderer || !nodes.length) return;
  const c = centro(), r = espalhamento(c); raioMapa = r;
  const a = areaLivre(), meia = (camera.fov * Math.PI) / 360;
  const vert = Math.atan(Math.tan(meia) * Math.max(120, a.y1 - a.y0) / H), hor = Math.atan(Math.tan(meia) * Math.max(120, a.x1 - a.x0) / H);
  const d = r / Math.sin(Math.min(vert, hor)) * 0.95;
  let dir = camera.position.clone().sub(c); if (dir.lengthSq() < 1) dir.set(0.5, 0.35, 1); dir.normalize();
  if (modoVista === 'passeio') mudarVista('orbita');
  irPara(c.clone().addScaledVector(dir, d), c, 1100); mexeuCamera = true;
}

// ---------- modos: girar, voar e passeio ----------
function mudarVista(m) {
  if (!renderer || dim === '2d') return;
  passeio = null;
  if (m === 'orbita' && modoVista !== 'orbita') { const d = foco ? camera.position.distanceTo(pos(foco)) : Math.max(160, raioMapa * 0.6); alvo.copy(camera.position).addScaledVector(frente(), d); orbitaDaCamera(); }
  if (m !== 'orbita') vooDaCamera();
  modoVista = m; app.classList.toggle('v-voar', m === 'voar');
  $$('.vm').forEach((b) => marcarBotao(b, b.dataset.v === m));
  if (m === 'voar') toast('Voar: arraste para olhar, W A S D para andar, Q e E para descer e subir, Shift acelera.', 4500);
  if (m === 'passeio') comecarPasseio();
}
$$('.vm').forEach((b) => b.addEventListener('click', () => mudarVista(b.dataset.v)));
function comecarPasseio() {
  const c = centro();
  const hubs = nodes.filter((n) => visivel(n) && (n.tipo === 'pasta' || n.tipo === 'sistema'));
  if (hubs.length < 2) hubs.push(...nodes.filter((n) => visivel(n) && n.tipo !== 'fantasma' && n.tipo !== 'nucleo').sort((a, b) => b.deg - a.deg).slice(0, 6));
  hubs.sort((a, b) => Math.atan2(a.z - c.z, a.x - c.x) - Math.atan2(b.z - c.z, b.x - c.x));
  const eu = nodes.find((n) => n.tipo === 'nucleo');
  const pts = [];
  const por = (n, k) => { const p = pos(n), o = p.clone().sub(c); if (o.lengthSq() < 1) o.set(0, 1, 0); o.normalize(); pts.push(p.addScaledVector(o, k)); };
  if (eu) por(eu, 30);
  hubs.forEach((h, i) => { por(h, 34); if (eu && i === Math.floor(hubs.length / 2)) por(eu, -30); });
  if (pts.length < 3) { toast('Ainda há poucas pastas para um passeio.'); mudarVista('orbita'); return; }
  const curva = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  passeio = { curva, t: 0, len: curva.getLength(), ultimo: 0 };
  irPara(curva.getPointAt(0), curva.getPointAt(0.012), 1200);
}
function mexeu() { ultimoToque = performance.now(); if (passeio) { passeio = null; mudarVista('voar'); } }

// ---------- mouse, toque e teclado ----------
let arrasto = null, pinca = null;
const toques = new Map();
const relativo = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  if (!mapaOk()) return;
  cv.setPointerCapture(e.pointerId);
  const p = relativo(e); toques.set(e.pointerId, p); ultimoToque = performance.now();
  if (toques.size === 2) { const [a, b] = [...toques.values()]; pinca = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; arrasto = null; return; }
  arrasto = { sx: p.x, sy: p.y, lx: p.x, ly: p.y, moveu: false, shift: e.shiftKey, mover: e.button === 2 || e.ctrlKey || e.metaKey };
  cv.classList.add('drag');
});
cv.addEventListener('pointermove', (e) => {
  if (!mapaOk()) return;
  const p = relativo(e); if (toques.has(e.pointerId)) toques.set(e.pointerId, p);
  if (pinca && toques.size === 2) {
    const [a, b] = [...toques.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    mexeu(); tw = null;
    if (dim === '2d') { zoom2D(d / pinca.d, mx, my); pan2D(mx - pinca.mx, my - pinca.my); }
    else if (modoVista === 'orbita') { esf.r = limitar((esf.r * pinca.d) / d, 6, 5000); arrastarMapa(mx - pinca.mx, my - pinca.my); }
    else camera.translateZ(-(d - pinca.d) * 1.6);
    pinca.d = d; pinca.mx = mx; pinca.my = my; return;
  }
  if (!arrasto) { if (e.pointerType === 'mouse') { sobre = pegar(p.x, p.y); cv.style.cursor = sobre ? 'pointer' : ''; } return; }
  const dx = p.x - arrasto.lx, dy = p.y - arrasto.ly; arrasto.lx = p.x; arrasto.ly = p.y;
  if (!arrasto.moveu && Math.hypot(p.x - arrasto.sx, p.y - arrasto.sy) > 4) { arrasto.moveu = true; tw = null; mexeu(); sobre = null; }
  if (!arrasto.moveu) return;
  if (dim === '2d') pan2D(dx, dy);
  else if (modoVista === 'orbita') { if (arrasto.mover) arrastarMapa(dx, dy); else { esf.th -= dx * 0.006; esf.ph = limitar(esf.ph - dy * 0.006, 0.05, Math.PI - 0.05); } }
  else { yaw -= dx * 0.0042; pitch = limitar(pitch - dy * 0.0042, -1.5, 1.5); }
});
function arrastarMapa(dx, dy) { const k = esf.r * 0.0014, r = new V3(1, 0, 0).applyQuaternion(camera.quaternion), u = new V3(0, 1, 0).applyQuaternion(camera.quaternion); alvo.addScaledVector(r, -dx * k).addScaledVector(u, dy * k); mexeuCamera = true; }
function soltar(e) {
  toques.delete(e.pointerId); if (toques.size < 2) pinca = null;
  cv.classList.remove('drag');
  if (!arrasto) return;
  const a = arrasto; arrasto = null;
  if (!a.moveu) { const n = pegar(a.sx, a.sy); if (n) { if (a.shift && foco && n !== foco) mostrarCaminho(foco, n); else focar(n, true); } else focar(null); }
}
cv.addEventListener('pointerup', soltar);
cv.addEventListener('pointercancel', soltar);
cv.addEventListener('pointerleave', () => { sobre = null; });
cv.addEventListener('wheel', (e) => {
  e.preventDefault(); if (!mapaOk()) return; tw = null; mexeu();
  if (dim === '2d') { const p = relativo(e); zoom2D(Math.exp(-e.deltaY * 0.0012), p.x, p.y); }
  else if (modoVista === 'orbita') esf.r = limitar(esf.r * Math.exp(e.deltaY * 0.0012), 6, 5000); else camera.translateZ(e.deltaY * 0.45);
}, { passive: false });
const TECLAS = ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'];
window.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
  if (e.key === 'Escape' && modos.focoTela) { ligarModo('focoTela', false); return; }
  if (!renderer || dim === '2d' || (viewAtual !== 'cerebro' && !app.classList.contains('sideclosed') && isMobile())) return;
  const k = e.key.toLowerCase();
  if (TECLAS.includes(k)) { teclas.add(k); if (k.startsWith('arrow')) e.preventDefault(); if (k !== 'shift') { tw = null; mexeu(); if (modoVista !== 'voar') mudarVista('voar'); } }
});
window.addEventListener('keyup', (e) => teclas.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => teclas.clear());
function segurar(el, fn) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); fn(true); el.classList.add('on'); tw = null; mexeu(); });
  const fim = () => { fn(false); el.classList.remove('on'); };
  el.addEventListener('pointerup', fim); el.addEventListener('pointercancel', fim);
}
segurar($('#pF'), (v) => { padF = v; }); segurar($('#pT'), (v) => { padT = v; });

// ---------- achar o ponto sob o dedo ----------
function naTela(n, out) {
  out.set(n.x, n.y, n.z).applyMatrix4(camera.matrixWorldInverse);
  const z = -out.z; if (z < 2) return null;
  const tz = Math.tan((camera.fov * Math.PI) / 360);
  return { x: (out.x / (z * tz * camera.aspect) + 1) * W / 2 + centroTela.x, y: (1 - out.y / (z * tz)) * H / 2 + centroTela.y, z, r: (raioMundo(n) * (H / 2)) / (tz * z) };
}
function pegar(px, py) {
  if (dim === '2d') return pegar2D(px, py);
  if (!renderer) return null;
  const t = new V3(); let melhor = null, bz = 1e9;
  for (const n of nodes) {
    if (!visivel(n) || (modoFoco && (foco || caminho) && !aceso(n))) continue;
    const s = naTela(n, t); if (!s) continue;
    if (Math.hypot(s.x - px, s.y - py) < s.r + 6 && s.z < bz) { bz = s.z; melhor = n; }
  }
  return melhor;
}

// ---------- dica ao passar o mouse ----------
function atualizarDica() {
  if (!dica) return;
  const n = sobre;
  if (!n || arrasto || pinca || !mapaOk() || !visivel(n) || (modoFoco && (foco || caminho) && !aceso(n))) { if (dicaDe || !dica.hidden) esconderDica(); return; }
  let x, y;
  if (dim === '2d' || !renderer) { const s = n._s; if (!s) { esconderDica(); return; } x = s.x; y = s.y - s.r * 1.25 - 8; }
  else { dicaV = dicaV || new V3(); const s = naTela(n, dicaV); if (!s) { esconderDica(); return; } x = s.x; y = s.y - Math.min(s.r * 1.6, 90) - 8; }
  if (dicaDe !== n) {
    dicaDe = n; const T = TIPOS[n.tipo], lig = n.deg ? ` · ${n.deg} ${n.deg === 1 ? 'conexão' : 'conexões'}` : '';
    dica.innerHTML = `<b>${esc(n.nome)}</b><span><i style="background:${T.c}"></i>${esc(T.um)}${lig}</span>`;
    dica.hidden = false;
  }
  dica.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
}

// ---------- quadro a quadro ----------
const t0 = performance.now();
let ultimo = t0, quadros = 0, fpsT = t0;
function quadro(agora) {
  requestAnimationFrame(quadro);
  const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora; dtQuadro = dt;
  passo();
  if (dim === '2d' || !renderer) { mover2D(dt, agora); desenhar2D(agora); }
  else { moverCamera(dt, agora); moverEstrelas3D(dt, agora); encherBuffers(agora); renderer.render(malhaNos.userData.cena, camera); escreverNomes(); }
  desenharCeu(agora);
  atualizarDica();
  quadros++;
  if (agora - fpsT > 1000) {
    const fps = Math.round((quadros * 1000) / (agora - fpsT));
    $('#qInfo').textContent = dim === '2d' || !renderer ? `2D · ${lab.width}×${lab.height} · ${fps} fps` : `${NOME_Q[qualidade]} · ${UF.uRes.value.x}×${UF.uRes.value.y} · ${fps} fps`;
    quadros = 0; fpsT = agora;
  }
}
function moverCamera(dt, agora) {
  if (tw) {
    const p = Math.min(1, (agora - tw.t) / tw.ms), e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    camera.position.lerpVectors(tw.p0, tw.p1, e); camera.up.set(0, 1, 0); camera.lookAt(tmp.lerpVectors(tw.l0, tw.l1, e));
    if (p >= 1) { if (modoVista === 'orbita') { alvo.copy(tw.l1); orbitaDaCamera(); } else vooDaCamera(); tw = null; }
  } else if (passeio) {
    passeio.t = (passeio.t + (dt * 58) / passeio.len) % 1;
    const p = passeio.curva.getPointAt(passeio.t), a = passeio.curva.getPointAt((passeio.t + 0.014) % 1);
    camera.position.copy(p); const q = camera.quaternion.clone(); camera.lookAt(a); const q2 = camera.quaternion.clone(); camera.quaternion.copy(q).slerp(q2, 1 - Math.exp(-dt * 3.5));
    if (agora - passeio.ultimo > 1300) {
      let melhor = null, bd = 48;
      for (const n of nodes) { if (!visivel(n) || n.tipo === 'fantasma' || n.tipo === 'conversa') continue; const d = Math.hypot(n.x - p.x, n.y - p.y, n.z - p.z); if (d < bd) { bd = d; melhor = n; } }
      if (melhor && melhor !== foco) { focar(melhor, false); passeio.ultimo = agora; }
    }
  } else if (modoVista === 'orbita') {
    if (foco && !mexeuCamera && !caminho) alvo.lerp(pos(foco), 1 - Math.exp(-dt * 4));
    if (girarSozinho && !foco && !arrasto && !pinca && agora - ultimoToque > 5000) esf.th += dt * 0.045;
    aplicarOrbita();
  } else {
    const m = new V3(), k = teclas;
    if (k.has('w') || k.has('arrowup') || padF) m.z -= 1; if (k.has('s') || k.has('arrowdown') || padT) m.z += 1;
    if (k.has('a') || k.has('arrowleft')) m.x -= 1; if (k.has('d') || k.has('arrowright')) m.x += 1;
    if (k.has('e')) m.y += 1; if (k.has('q')) m.y -= 1;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    if (m.lengthSq()) { m.normalize().applyQuaternion(camera.quaternion); camera.position.addScaledVector(m, (k.has('shift') ? 380 : 130) * dt); }
  }
  camera.updateMatrixWorld();
  const fa = modoVista === 'orbita' && !passeio ? esf.r * 0.85 : 170;
  UN.uFogA.value = fa; UN.uFogB.value = raioMapa * 1.8; UF.uFogA.value = fa; UF.uFogB.value = raioMapa * 1.8;
}
const ordem = [];
function encherBuffers(agora) {
  const t = calmo.matches ? 0 : (agora - t0) / 1000, VM = camera.matrixWorldInverse.elements, temFoco = !!(foco || caminho);
  ordem.length = 0;
  for (const n of nodes) { if (!visivel(n)) continue; if (modoFoco && temFoco && !aceso(n)) continue; n._z = VM[2] * n.x + VM[6] * n.y + VM[10] * n.z + VM[14]; ordem.push(n); }
  ordem.sort((a, b) => a._z - b._z);
  const u = malhaNos.userData; let i = 0;
  for (const n of ordem) {
    const fantasma = n.tipo === 'fantasma', ef = efeito(n, agora), c = COR[n.tipo], w = ef.w;
    u.aPos.array.set([n.x, n.y, n.z], i * 3); u.aSize.array[i] = raioMundo(n) * ef.k;
    u.aCol.array[i * 3] = c[0] + (1 - c[0]) * w; u.aCol.array[i * 3 + 1] = c[1] + (1 - c[1]) * w; u.aCol.array[i * 3 + 2] = c[2] + (1 - c[2]) * w;
    u.aA.array[i] = (aceso(n) ? 1 : 0.12) * (fantasma ? 0.8 : 1);
    u.aGlow.array[i] = (grandeNo(n) || n === foco || n === sobre ? 1 : 0.6) + ef.g;
    u.aRing.array[i] = n === foco || n === foco2 ? 1 : 0; i++;
  }
  malhaNos.geometry.instanceCount = i;
  const F = malhaFios.userData, P = malhaPulsos.userData; let j = 0, q = 0;
  for (const l of links) {
    const a = l.s, b = l.t; if (!visivel(a) || !visivel(b)) continue;
    const on = caminho ? caminho.has(a) && caminho.has(b) : foco ? a === foco || b === foco : true;
    if (!on && modoFoco && temFoco) continue;
    F.aA.array.set([a.x, a.y, a.z], j * 3); F.aB.array.set([b.x, b.y, b.z], j * 3);
    if (on && temFoco) { F.aC.array.set(FIO.foco, j * 4); F.aW.array[j] = 1.6; }
    else if (on) { F.aC.array.set(FIO.on, j * 4); F.aW.array[j] = 1; }
    else { F.aC.array.set(FIO.off, j * 4); F.aW.array[j] = 1; }
    j++;
    if (pulsos && on) {
      const p = (t * 0.3 + l.ph * 7) % 1;
      P.aPos.array.set([a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p, a.z + (b.z - a.z) * p], q * 3); P.aCol.array.set(PULSO, q * 3);
      P.aSize.array[q] = temFoco ? 1.1 : 0.85; P.aA.array[q] = 0.85; P.aGlow.array[q] = 0.8; P.aRing.array[q] = 0; q++;
    }
  }
  malhaFios.geometry.instanceCount = j; malhaPulsos.geometry.instanceCount = q;
  for (const m of [malhaNos, malhaFios, malhaPulsos]) for (const k in m.userData) if (m.userData[k] && m.userData[k].isBufferAttribute) m.userData[k].needsUpdate = true;
}
function escreverNomes() {
  lctx.setTransform(LPR, 0, 0, LPR, 0, 0); lctx.clearRect(0, 0, W, H);
  lctx.textAlign = 'center'; lctx.shadowColor = 'rgba(3,6,12,.95)'; lctx.shadowBlur = 4;
  const t = new V3(), temFoco = !!(foco || caminho), fa = modoVista === 'orbita' && !passeio ? esf.r * 0.85 : 170;
  for (let i = ordem.length - 1; i >= 0; i--) {
    const n = ordem[i];
    if (n === dicaDe) continue;
    if ((n.tipo === 'fantasma' || n.tipo === 'conversa') && n !== sobre && n !== foco && !temFoco) continue;
    if (!aceso(n)) continue;
    const s = naTela(n, t); if (!s || s.x < -80 || s.x > W + 80 || s.y < -40 || s.y > H + 40) continue;
    if (!((mostrarNomes && grandeNo(n)) || temFoco || n === sobre || s.z < 120)) continue;
    const nevoa = limitar(1 - (s.z - fa) / (raioMapa * 1.8), 0.3, 1);
    lctx.globalAlpha = nevoa * (s.z < 12 ? s.z / 12 : 1);
    lctx.fillStyle = n === foco ? '#ffffff' : '#e7f0fa';
    lctx.font = `${grandeNo(n) || n === foco ? 600 : 500} ${n === foco ? 12.5 : grandeNo(n) ? 12 : 11}px Inter, system-ui, sans-serif`;
    lctx.fillText(n.nome, s.x, s.y + Math.min(s.r, 60) + 13);
  }
  lctx.globalAlpha = 1;
}

// ---------- estrelas 3D em volta do mapa ----------
// Duas camadas de estrelas numa casca em volta das notas: muitas pequenas e algumas maiores e azuladas,
// em distâncias diferentes. As camadas giram devagar em sentidos opostos e o brilho sobe e desce,
// então as estrelas passam pelo fundo e, quando a câmera gira, as mais perto andam mais que as longe.
// O tamanho da casca acompanha o tamanho do mapa e nunca passa do alcance da câmera (far 9000).
const CAMADAS3D = [
  { n: 9000, r: [1.0, 2.6], tam: [0.8, 1.6], a: [0.35, 0.85], vel: 0.008, luz: [0.21, 0] },
  { n: 1800, r: [1.15, 2.1], tam: [1.7, 3.0], a: [0.55, 1.0], vel: -0.012, luz: [0.15, 2.1], azul: true },
];
const AZUIS = ['#cfe0ff', '#b9d4ff', '#a9c8ff', '#dfe9ff', '#c4f0ff'];
function criarEstrelas3D(cena) {
  const grupo = new THREE.Group(); grupo.renderOrder = -1;
  estrelas3D.camadas = CAMADAS3D.map((c) => {
    const n = c.n, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const tam = new Float32Array(n), al = new Float32Array(n), ph = new Float32Array(n), fr = new Float32Array(n), mist = new Float32Array(n), base = [];
    const r0 = c.r[0] ** 3, r1 = c.r[1] ** 3;
    for (let i = 0; i < n; i++) {
      // direção uniforme na esfera e raio uniforme no volume da casca
      const y = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - y * y), d = Math.cbrt(r0 + Math.random() * (r1 - r0));
      pos[i * 3] = rr * Math.cos(th) * d; pos[i * 3 + 1] = y * d; pos[i * 3 + 2] = rr * Math.sin(th) * d;
      tam[i] = sortear(...c.tam); al[i] = sortear(...c.a); ph[i] = Math.random() * 6.2832; fr[i] = sortear(0.4, 1.7);
      base.push(hexRgb((c.azul ? AZUIS : COR_ESTRELA)[(Math.random() * (c.azul ? AZUIS : COR_ESTRELA).length) | 0]));
      mist[i] = c.azul && Math.random() < 0.3 ? sortear(0.25, 0.45) : 0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(tam, 1)); g.setAttribute('aA', new THREE.BufferAttribute(al, 1));
    g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1)); g.setAttribute('aF', new THREE.BufferAttribute(fr, 1));
    const u = { uT: { value: 0 }, uPR: { value: 1 }, uRef: { value: 1000 }, uLuz: { value: 1 } };
    const m = new THREE.ShaderMaterial({ vertexShader: ESTR_VS, fragmentShader: ESTR_FS, uniforms: u, transparent: true, depthTest: false, depthWrite: false });
    const pts = new THREE.Points(g, m);
    // sem depth buffer: as estrelas são desenhadas antes de fios, pulsos e notas
    pts.renderOrder = -1; pts.frustumCulled = false; grupo.add(pts);
    return { ...c, pts, u, col, base, mist };
  });
  cena.add(grupo); estrelas3D.grupo = grupo; estrelas3D.cor = true;
}
// cor das estrelas: brancas e azuladas; algumas das maiores puxam um pouco para a cor do tema
function corEstrelas3D() {
  const tint = hexRgb(TEMAS[tema].nebulosas[2] || '#ffffff');
  for (const c of estrelas3D.camadas) {
    for (let i = 0; i < c.base.length; i++) for (let k = 0; k < 3; k++) c.col[i * 3 + k] = c.base[i][k] + (tint[k] - c.base[i][k]) * c.mist[i];
    c.pts.geometry.attributes.aCol.needsUpdate = true;
  }
  estrelas3D.cor = false;
}
const centroCeu = { x: 0, y: 0, z: 0 };
function moverEstrelas3D(dt, agora) {
  const E = estrelas3D; if (!E.grupo) return;
  if (E.cor) corEstrelas3D();
  const parado = calmo.matches, t = parado ? 0 : (agora - t0) / 1000;
  // tamanho da casca: acompanha o mapa devagar, sem passar do alcance da câmera
  const alvoS = limitar(raioMapa * 3.5, 700, 2600);
  E.S = E.S ? E.S + (alvoS - E.S) * (1 - Math.exp(-dt * 1.5)) : alvoS;
  let k = 0; centroCeu.x = centroCeu.y = centroCeu.z = 0;
  for (const n of nodes) if (visivel(n)) { centroCeu.x += n.x; centroCeu.y += n.y; centroCeu.z += n.z; k++; }
  if (k) { centroCeu.x /= k; centroCeu.y /= k; centroCeu.z /= k; }
  // a casca fica em volta do mapa; se a câmera se afasta demais, ela vem junto (a câmera nunca sai de dentro)
  const lim = Math.min(E.S * 0.75, 8700 - 2.6 * E.S), p = camera.position;
  const ox = p.x - centroCeu.x, oy = p.y - centroCeu.y, oz = p.z - centroCeu.z, d = Math.hypot(ox, oy, oz), f = d > lim ? 1 - lim / d : 0;
  E.grupo.position.set(centroCeu.x + ox * f, centroCeu.y + oy * f, centroCeu.z + oz * f);
  E.grupo.scale.setScalar(E.S);
  for (const c of E.camadas) {
    if (!parado) c.pts.rotation.y += c.vel * dt;
    c.u.uT.value = t; c.u.uPR.value = PR; c.u.uRef.value = E.S * 1.6;
    c.u.uLuz.value = parado ? 1 : 0.82 + 0.18 * Math.sin(t * c.luz[0] + c.luz[1]);
  }
}

// ---------- céu de estrelas ----------
// Duas camadas de estrelas pequenas (repetidas como padrão, então custa só um preenchimento por camada)
// e algumas estrelas mais perto que piscam. Cada camada anda numa velocidade e acompanha a câmera um pouco.
const CAMADAS = [
  { tam: 420, dens: 1700, r: [0.3, 0.6], a: [0.16, 0.45], v: 2.4, p: 0.05 },
  { tam: 640, dens: 5600, r: [0.55, 0.95], a: [0.3, 0.7], v: 5.5, p: 0.12 },
];
const COR_ESTRELA = ['#e8f0ff', '#e8f0ff', '#e8f0ff', '#d4e6ff', '#bde9ff', '#ffecc8'];
const sortear = (a, b) => a + Math.random() * (b - a);
function montarCeu() {
  if (!cctx) return;
  const r = Math.min(DPR, 2), chave = `${W}x${H}@${r}`;
  if (chave === ceuTam) return;
  ceuTam = chave; ceuUlt = '';
  ceu.width = Math.round(W * r); ceu.height = Math.round(H * r); ceu._r = r;
  ceuCamadas = CAMADAS.map((c) => {
    const s = Math.round(c.tam * r), t = document.createElement('canvas'); t.width = t.height = s;
    const g = t.getContext('2d'); if (!g) return null;
    const n = Math.round((c.tam * c.tam) / c.dens);
    for (let i = 0; i < n; i++) {
      const rr = sortear(...c.r) * r, x = sortear(2, s - 2), y = sortear(2, s - 2);
      g.globalAlpha = sortear(...c.a); g.fillStyle = COR_ESTRELA[(Math.random() * COR_ESTRELA.length) | 0];
      if (rr < 0.9) g.fillRect(x - rr, y - rr, rr * 2, rr * 2); else { g.beginPath(); g.arc(x, y, rr, 0, 6.2832); g.fill(); }
    }
    return { ...c, s, pat: cctx.createPattern(t, 'repeat') };
  }).filter((c) => c && c.pat);
  const nb = Math.min(90, Math.round((W * H) / 24000));
  ceuBrilhos = Array.from({ length: nb }, () => ({ x: Math.random(), y: Math.random(), r: sortear(0.7, 1.4), a: sortear(0.5, 0.95), f: sortear(0.5, 1.8), ph: Math.random() * 6.28, c: COR_ESTRELA[(Math.random() * COR_ESTRELA.length) | 0] }));
}
const modPos = (v, m) => ((v % m) + m) % m;
// Nebulosas: três nuvens de cor bem fracas, bem atrás das estrelas. As cores vêm do tema.
// Cada uma é uma imagem pequena com gradiente, desenhada esticada (custa quase nada).
const NEB = [
  { x: 0.16, y: 0.24, r: 0.55, sx: 1.4, a: 0.16, v: 1.1, p: 0.03 },
  { x: 0.82, y: 0.62, r: 0.62, sx: 1.15, a: 0.14, v: -0.8, p: 0.022 },
  { x: 0.5, y: 0.98, r: 0.5, sx: 1.7, a: 0.12, v: 0.6, p: 0.026 },
];
function montarNebulosas() {
  nebSprites = TEMAS[tema].nebulosas.map((cor) => {
    const t = document.createElement('canvas'); t.width = t.height = 128;
    const g = t.getContext('2d'); if (!g) return null;
    const [R, G, B] = hexRgb(cor).map((v) => Math.round(v * 255)), c = (a) => `rgba(${R},${G},${B},${a})`;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, c(1)); gr.addColorStop(0.3, c(0.62)); gr.addColorStop(0.6, c(0.2)); gr.addColorStop(0.82, c(0.05)); gr.addColorStop(1, c(0));
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return t;
  });
}
function desenharNebulosas(t, cx, cy, parado) {
  if (!nebSprites) montarNebulosas();
  const base = Math.max(W, H);
  NEB.forEach((b, i) => {
    const img = nebSprites[i]; if (!img) return;
    const ry = b.r * base, rx = ry * b.sx;
    const x = modPos(b.x * (W + 2 * rx) + t * b.v + cx * b.p, W + 2 * rx) - rx, y = modPos(b.y * (H + 2 * ry) + t * b.v * 0.3 + cy * b.p, H + 2 * ry) - ry;
    cctx.globalAlpha = b.a * (parado ? 1 : 0.85 + 0.15 * Math.sin(t * 0.06 + i * 2.1));
    cctx.drawImage(img, x - rx, y - ry, rx * 2, ry * 2);
  });
  cctx.globalAlpha = 1;
}
function desenharCeu(agora) {
  if (!cctx || !ceuCamadas.length) return;
  const parado = calmo.matches, t = parado ? 0 : (agora - t0) / 1000, r = ceu._r || 1;
  // quanto a câmera virou (3D) ou andou (2D), para as estrelas acompanharem em profundidades diferentes
  let cx = 0, cy = 0;
  if (dim === '2d' || !renderer) { cx = -v2.x * v2.k; cy = -v2.y * v2.k; }
  else {
    const e = camera.matrixWorld.elements, ang = Math.atan2(e[8], e[10]);
    if (angAnt !== null) { let d = ang - angAnt; if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; angAcum += d; }
    angAnt = ang; cx = angAcum * 520; cy = Math.asin(limitar(-e[9], -1, 1)) * 520;
  }
  if (parado) { const k = `${cx | 0},${cy | 0},${ceuTam},${tema}`; if (k === ceuUlt) return; ceuUlt = k; }
  const cw = ceu.width, ch = ceu.height;
  cctx.setTransform(1, 0, 0, 1, 0, 0); cctx.globalAlpha = 1; cctx.clearRect(0, 0, cw, ch);
  cctx.setTransform(r, 0, 0, r, 0, 0); desenharNebulosas(t, cx, cy, parado);
  // no 3D as estrelas são pontos de verdade na cena (estrelas 3D); o canvas fica só com as nebulosas
  if (dim !== '2d' && renderer && estrelas3D.grupo) { cctx.globalAlpha = 1; return; }
  cctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const c of ceuCamadas) {
    const sx = modPos((-t * c.v + cx * c.p) * r, c.s), sy = modPos((-t * c.v * 0.35 + cy * c.p) * r, c.s);
    cctx.setTransform(1, 0, 0, 1, sx, sy); cctx.fillStyle = c.pat; cctx.fillRect(-sx, -sy, cw, ch);
  }
  // estrelas mais perto: andam mais rápido e piscam devagar
  cctx.setTransform(r, 0, 0, r, 0, 0);
  const ox = -t * 10 + cx * 0.22, oy = -t * 3.5 + cy * 0.22;
  for (const b of ceuBrilhos) {
    const x = modPos(b.x * (W + 40) + ox, W + 40) - 20, y = modPos(b.y * (H + 40) + oy, H + 40) - 20;
    const a = b.a * (parado ? 1 : 0.6 + 0.4 * Math.sin(t * b.f + b.ph));
    cctx.fillStyle = b.c;
    cctx.globalAlpha = a * 0.16; cctx.beginPath(); cctx.arc(x, y, b.r * 2.6, 0, 6.2832); cctx.fill();
    cctx.globalAlpha = a; cctx.beginPath(); cctx.arc(x, y, b.r, 0, 6.2832); cctx.fill();
  }
  cctx.globalAlpha = 1;
}
// halo de cada cor para o mapa 2D, desenhado uma vez e reaproveitado
const halos = new Map();
function halo2D(cor) {
  let h = halos.get(cor); if (h) return h;
  h = document.createElement('canvas'); h.width = h.height = 96;
  const g = h.getContext('2d');
  if (g) {
    const [R, G, B] = hexRgb(cor).map((v) => Math.round(v * 255)), c = (a) => `rgba(${R},${G},${B},${a})`;
    const gr = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    gr.addColorStop(0, c(0.6)); gr.addColorStop(0.4, c(0.52)); gr.addColorStop(0.55, c(0.26)); gr.addColorStop(0.75, c(0.09)); gr.addColorStop(1, c(0));
    g.fillStyle = gr; g.fillRect(0, 0, 96, 96);
  }
  halos.set(cor, h); return h;
}

// ---------- mapa 2D (mais leve: canvas comum, sem WebGL) ----------
const meioX = () => W / 2 + centroTela.x, meioY = () => H / 2 + centroTela.y;
const rgba = (c, a) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
function pan2D(dx, dy) { v2.x -= dx / v2.k; v2.y -= dy / v2.k; tw2 = null; mexeuCamera = true; }
function zoom2D(f, px, py) {
  const cx = meioX(), cy = meioY(), wx = (px - cx) / v2.k + v2.x, wy = (py - cy) / v2.k + v2.y;
  v2.k = limitar(v2.k * f, 0.05, 12); v2.x = wx - (px - cx) / v2.k; v2.y = wy - (py - cy) / v2.k; tw2 = null; mexeuCamera = true;
}
function irPara2D(x, y, k, ms) { tw2 = { t: performance.now(), ms: ms || 800, de: { ...v2 }, para: { x, y, k } }; }
function centrar2D(n) { irPara2D(n.x, n.y, Math.max(v2.k, 1.3)); mexeuCamera = false; }
function ajustar2D() {
  const vis = nodes.filter(visivel); if (!vis.length) return;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const n of vis) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
  const a = areaLivre(), k = limitar(Math.min((a.x1 - a.x0 - 40) / Math.max(40, x1 - x0), (a.y1 - a.y0 - 40) / Math.max(40, y1 - y0)), 0.05, 4);
  irPara2D((x0 + x1) / 2, (y0 + y1) / 2, k, 900); mexeuCamera = true;
}
function mover2D(dt, agora) {
  if (tw2) {
    const p = Math.min(1, (agora - tw2.t) / tw2.ms), e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    v2.x = tw2.de.x + (tw2.para.x - tw2.de.x) * e; v2.y = tw2.de.y + (tw2.para.y - tw2.de.y) * e;
    v2.k = tw2.de.k * Math.pow(tw2.para.k / tw2.de.k, e);
    if (p >= 1) tw2 = null;
  } else if (foco && !mexeuCamera && !caminho) {
    const f = 1 - Math.exp(-dt * 4); v2.x += (foco.x - v2.x) * f; v2.y += (foco.y - v2.y) * f;
  }
}
function pegar2D(px, py) {
  let melhor = null, bd = 1e9;
  for (const n of nodes) {
    const s = n._s; if (!s || !visivel(n) || (modoFoco && (foco || caminho) && !aceso(n))) continue;
    const d = Math.hypot(s.x - px, s.y - py); if (d < s.r + 6 && d < bd) { bd = d; melhor = n; }
  }
  return melhor;
}
function desenhar2D(agora) {
  const t = calmo.matches ? 0 : (agora - t0) / 1000, temFoco = !!(foco || caminho), k = v2.k, cx = meioX(), cy = meioY(), brilho = modos.reflexos;
  const X = (n) => (n.x - v2.x) * k + cx, Y = (n) => (n.y - v2.y) * k + cy;
  lctx.setTransform(LPR, 0, 0, LPR, 0, 0); lctx.clearRect(0, 0, W, H);
  lctx.lineCap = 'round';
  // ligações, em três lotes (apagadas, normais e do foco)
  const lote = { off: [], on: [], foco: [] };
  for (const l of links) {
    const a = l.s, b = l.t; if (!visivel(a) || !visivel(b)) continue;
    const on = caminho ? caminho.has(a) && caminho.has(b) : foco ? a === foco || b === foco : true;
    if (!on && modoFoco && temFoco) continue;
    (on && temFoco ? lote.foco : on ? lote.on : lote.off).push(l);
  }
  for (const [nome, larg] of [['off', 0.8], ['on', 1], ['foco', 1.6]]) {
    const arr = lote[nome]; if (!arr.length) continue;
    const c = FIO[nome]; lctx.strokeStyle = rgba(c, Math.min(1, c[3] * (brilho ? 1.8 : 1))); lctx.lineWidth = larg;
    if (brilho && nome !== 'off') { lctx.shadowColor = rgba(c, 0.9); lctx.shadowBlur = 6; } else lctx.shadowBlur = 0;
    lctx.beginPath();
    for (const l of arr) { lctx.moveTo(X(l.s), Y(l.s)); lctx.lineTo(X(l.t), Y(l.t)); }
    lctx.stroke();
  }
  lctx.shadowBlur = 0;
  // pulsos andando pelas ligações
  if (pulsos) {
    lctx.fillStyle = rgba(PULSO, 0.9); lctx.beginPath();
    const rp = temFoco ? 1.7 : 1.3;
    for (const l of temFoco ? lote.foco : lote.on) {
      const p = (t * 0.3 + l.ph * 7) % 1, x = X(l.s) + (X(l.t) - X(l.s)) * p, y = Y(l.s) + (Y(l.t) - Y(l.s)) * p;
      lctx.moveTo(x + rp, y); lctx.arc(x, y, rp, 0, 6.2832);
    }
    lctx.fill();
  }
  // pontos
  const escala = limitar(Math.sqrt(k * 1.5), 0.55, 2.4);
  for (const n of nodes) {
    n._s = null;
    if (!visivel(n) || (modoFoco && temFoco && !aceso(n))) continue;
    const x = X(n), y = Y(n), r0 = Math.max(1.6, raio(n) * escala);
    if (x < -r0 - 60 || x > W + r0 + 60 || y < -r0 - 60 || y > H + r0 + 60) continue;
    const ef = efeito(n, agora), r = Math.max(0.01, r0 * ef.k);
    n._s = { x, y, r: Math.max(r, r0 * 0.6) };
    const c = TIPOS[n.tipo].c, base = (aceso(n) ? 1 : 0.12) * (n.tipo === 'fantasma' ? 0.8 : 1);
    // halo suave (imagem pronta, mais leve que sombra) e núcleo nítido por cima
    const forte = grandeNo(n) || n === foco || n === sobre, h = r * (brilho ? 3 : 2.45) * (1 + 0.25 * ef.g);
    lctx.globalAlpha = Math.min(1, base * (forte ? 1 : 0.75) * (brilho ? 1.3 : 1) * (1 + 0.6 * ef.g)); lctx.drawImage(halo2D(c), x - h, y - h, h * 2, h * 2);
    lctx.globalAlpha = base; lctx.fillStyle = c; lctx.beginPath(); lctx.arc(x, y, r, 0, 6.2832); lctx.fill();
    if (ef.w > 0.01) { lctx.globalAlpha = base * ef.w; lctx.fillStyle = '#ffffff'; lctx.beginPath(); lctx.arc(x, y, r, 0, 6.2832); lctx.fill(); }
    if (n === foco || n === foco2) { lctx.strokeStyle = '#ffffff'; lctx.lineWidth = 1.6; lctx.beginPath(); lctx.arc(x, y, r * 1.38, 0, 6.2832); lctx.stroke(); }
  }
  lctx.globalAlpha = 1;
  // nomes
  lctx.textAlign = 'center'; lctx.shadowColor = 'rgba(3,6,12,.95)'; lctx.shadowBlur = 4;
  for (const n of nodes) {
    const s = n._s; if (!s || !aceso(n) || n === dicaDe) continue;
    if ((n.tipo === 'fantasma' || n.tipo === 'conversa') && n !== sobre && n !== foco && !temFoco) continue;
    if (!((mostrarNomes && grandeNo(n)) || temFoco || n === sobre || k > 1.8)) continue;
    lctx.fillStyle = n === foco ? '#ffffff' : '#e7f0fa';
    lctx.font = `${grandeNo(n) || n === foco ? 600 : 500} ${n === foco ? 12.5 : grandeNo(n) ? 12 : 11}px Inter, system-ui, sans-serif`;
    lctx.fillText(n.nome, s.x, s.y + s.r + 13);
  }
  lctx.shadowBlur = 0;
}
function aplicarDim() {
  app.classList.toggle('d2', dim === '2d');
  const b = $('#bDim');
  if (b) { b.textContent = dim === '2d' ? 'Ver em 3D' : 'Ver em 2D'; b.title = semTres ? 'O 3D não está disponível neste navegador' : dim === '2d' ? 'Voltar para o mapa 3D' : 'Trocar para o mapa plano, mais leve'; }
}
function mudarDimensao(d) {
  if (d === '3d' && !renderer) { toast('O 3D não está disponível neste navegador. O mapa continua em 2D.'); return; }
  if (d === dim) return;
  if (d === '2d') { passeio = null; tw = null; if (renderer && modoVista !== 'orbita') mudarVista('orbita'); }
  else { for (const n of nodes) { n.z = (Math.random() - 0.5) * 140; n.vz = 0; } }
  dim = d; guardado.set('jarvis.dimensao', d);
  alpha = Math.max(alpha, 0.7); sobre = null;
  aplicarDim(); redimensionar();
  setTimeout(ajustar, 900);
}
$('#bDim').onclick = () => mudarDimensao(dim === '2d' ? '3d' : '2d');

// inspetor
const insp = $('#insp');
function inspetorVazio() {
  insp.innerHTML = 'Toque num ponto para focar nele. Só ele e as conexões acendem, e o texto da nota aparece aqui.';
}
async function focar(n, voar) {
  foco = n; foco2 = null; caminho = null;
  if (!n) { inspetorVazio(); return; }
  const T = TIPOS[n.tipo];
  insp.innerHTML = `<b>${esc(n.nome)}</b><br><span class="tag" style="background:${T.c}22;color:${T.c}">${T.n} · ${n.deg} conexões</span>` +
    (n.nota ? '<div class="prev" id="inspPrev">…</div><div class="inspBtns"><button class="btn sm" id="inspAbrir">Abrir nota</button><button class="btn sm" id="inspPerguntar">Perguntar sobre esta nota</button></div>' : n.tipo === 'fantasma' ? '<div class="hint">Essa ligação aponta para uma nota que ainda não existe.</div><button class="btn sm" id="inspCriar">Criar a nota</button>' : '') +
    `<div class="rel">${n.nb.slice(0, 14).map((x) => `<span data-id="${esc(x.id)}">${esc(x.nome)}</span>`).join('')}</div>`;
  if (n.nota) {
    api('/notas/' + enc(n.nota)).then((r) => { const p = $('#inspPrev'); if (p && foco === n) p.textContent = r.conteudo.replace(/^---[\s\S]*?---\s*/, '').slice(0, 700); }).catch(() => {});
    $('#inspAbrir').onclick = () => abrirNota(n.nota);
    $('#inspPerguntar').onclick = () => perguntarSobreNota(n.nota);
  }
  if (n.tipo === 'fantasma') $('#inspCriar').onclick = async () => { const r = await api('/notas', { method: 'POST', body: { titulo: n.nome } }); await carregarGrafo(true); abrirNota(r.id); };
  if (voar) voarNo(n);
}
insp.addEventListener('click', (e) => { const id = e.target.dataset.id; if (id && porId.get(id)) focar(porId.get(id), true); });
function mostrarCaminho(a, b) {
  const prev = new Map([[a, null]]), fila = [a];
  while (fila.length) { const x = fila.shift(); if (x === b) break; for (const y of x.nb) if (!prev.has(y) && visivel(y)) { prev.set(y, x); fila.push(y); } }
  if (!prev.has(b)) { toast('Não há caminho entre essas duas notas.'); return; }
  const s = new Set(), nomes = []; let x = b;
  while (x) { s.add(x); nomes.unshift(x.nome); x = prev.get(x); }
  caminho = s; foco2 = b;
  insp.innerHTML = `<b>Caminho</b><br><span class="tag" style="background:${TEMAS[tema].destaque}22;color:${TEMAS[tema].destaque}">${nomes.length - 1} passos</span><br>${nomes.map(esc).join(' → ')}`;
}
function acharNoPorNome(nome) {
  if (!nome) return null;
  const alvo = nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return nodes.find((n) => n.nota && norm(n.nome) === alvo) || nodes.find((n) => norm(n.nome) === alvo) || null;
}

function montarHubs() {
  const el = $('#hubs'); el.innerHTML = '';
  nodes.filter((n) => n.tipo !== 'fantasma' && n.tipo !== 'conversa').sort((a, b) => b.deg - a.deg).slice(0, 8).forEach((n) => {
    const d = document.createElement('div'); d.className = 'hub';
    d.innerHTML = `<i style="background:${TIPOS[n.tipo].c}"></i>${esc(n.nome)}<em>${n.deg}</em>`;
    d.onclick = () => focar(n, true); el.appendChild(d);
  });
}
function montarFiltro() {
  const el = $('#fls');
  const focado = el.contains(document.activeElement) ? document.activeElement.dataset.tipo : null;
  el.innerHTML = '';
  const vistos = nodes.filter(visivel).length;
  $('#flTotal').textContent = vistos === nodes.length ? qtd(nodes.length, 'ponto', 'pontos') : `${vistos} de ${qtd(nodes.length, 'ponto', 'pontos')}`;
  $('#flTotal').title = `${qtd(nodes.filter((n) => n.nota).length, 'nota', 'notas')} e ${qtd(links.length, 'ligação', 'ligações')} no cérebro`;
  for (const k in TIPOS) {
    const c = nodes.filter((n) => n.tipo === k).length; if (!c) continue;
    const d = document.createElement('div'); d.className = 'fl' + (escondidos.has(k) ? ' off' : '');
    d.innerHTML = `<i style="background:${TIPOS[k].c}"></i>${TIPOS[k].n}<em>${c}</em>`;
    d.title = escondidos.has(k) ? 'Escondido: clique para mostrar' : 'Clique para esconder';
    d.onclick = () => { if (k === 'nucleo') return; escondidos.has(k) ? escondidos.delete(k) : escondidos.add(k); montarFiltro(); sincronizarExibicao(); alpha = Math.max(alpha, 0.5); if (foco && !visivel(foco)) focar(null); };
    d.dataset.tipo = k;
    comoBotao(d, 'switch', () => !escondidos.has(k));
    el.appendChild(d);
    if (focado === k) d.focus();
  }
}
function sincronizarExibicao() { $('#dTag').checked = !escondidos.has('tag'); $('#dConv').checked = !escondidos.has('conversa'); }
$('#fRep').oninput = (e) => { rep = +e.target.value; alpha = Math.max(alpha, 0.6); };
$('#fLen').oninput = (e) => { dist = +e.target.value; alpha = Math.max(alpha, 0.6); };
$('#dLab').onchange = (e) => { mostrarNomes = e.target.checked; };
$('#dTag').onchange = (e) => { e.target.checked ? escondidos.delete('tag') : escondidos.add('tag'); montarFiltro(); alpha = Math.max(alpha, 0.5); };
$('#dConv').onchange = (e) => { e.target.checked ? escondidos.delete('conversa') : escondidos.add('conversa'); montarFiltro(); alpha = Math.max(alpha, 0.5); };
$('#search').addEventListener('input', (e) => {
  const v = e.target.value.trim().toLowerCase(); if (!v) { focar(null); return; }
  const m = nodes.filter((n) => visivel(n) && n.nome.toLowerCase().includes(v)).sort((a, b) => b.deg - a.deg)[0];
  if (m) focar(m, true);
});
$('#bFit').onclick = ajustar;
$('#bShake').onclick = () => { for (const n of nodes) { n.x += (Math.random() - 0.5) * 260; n.y += (Math.random() - 0.5) * 260; n.z += (Math.random() - 0.5) * 260; } alpha = 1; setTimeout(ajustar, 1300); };
$('#dRot').onchange = (e) => { girarSozinho = e.target.checked; };

// ============================================================
//  HUD (anel, estados e chaves)
// ============================================================
(() => {
  let s = '';
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2, r1 = i % 6 ? 80 : 76, r2 = 86;
    s += `<line x1="${90 + Math.cos(a) * r1}" y1="${90 + Math.sin(a) * r1}" x2="${90 + Math.cos(a) * r2}" y2="${90 + Math.sin(a) * r2}" stroke="#3ddc97" stroke-opacity="${i % 6 ? 0.45 : 0.9}" stroke-width="${i % 6 ? 1 : 2}"/>`;
  }
  $('#ticks').innerHTML = s;
})();
const NOMES_ESTADO = { ouvindo: 'OUVINDO', pensando: 'PENSANDO', falando: 'FALANDO' };
function estado(st, txt) {
  app.classList.remove('st-ouvindo', 'st-pensando', 'st-falando');
  if (st) app.classList.add('st-' + st);
  $('#stChip').textContent = '● ' + (NOMES_ESTADO[st] || (escutaAtiva ? 'AGUARDANDO "' + (CFG.palavraAtivacao || 'jarvis').toUpperCase() + '"' : 'PRONTO'));
  $('#think').textContent = '● ' + (txt || (escutaAtiva ? 'ouvindo a palavra de ativação…' : 'esperando você…'));
  $('#bStop').hidden = st !== 'falando';
}
$$('.mode[data-m]').forEach((m) => m.addEventListener('click', () => {
  $$('.mode[data-m]').forEach((x) => x.classList.remove('on')); m.classList.add('on');
  app.classList.remove('m-anel', 'm-onda', 'm-nucleo'); app.classList.add('m-' + m.dataset.m);
  guardado.set('jarvis.modo', m.dataset.m);
}));
$$('.temas .mode').forEach((m) => m.addEventListener('click', () => {
  aplicarTema(m.dataset.tema);
  salvarConfig({ tema: m.dataset.tema }).catch(() => {});
}));
const modoSalvo = guardado.get('jarvis.modo');
if (modoSalvo) $(`.mode[data-m="${modoSalvo}"]`)?.click();
function marcarTg(chave, on) { const g = $(`.tg[data-t="${chave}"]`); if (g) { g.classList.toggle('on', on); g.querySelector('em').textContent = on ? 'on' : 'off'; } }
const CHAVES_MODOS = ['camera', 'holo', 'focoTela', 'reflexos'];
$$('.tg').forEach((g) => g.addEventListener('click', async () => {
  const chave = g.dataset.t, on = !g.classList.contains('on');
  if (CHAVES_MODOS.includes(chave)) { ligarModo(chave, on); return; }
  marcarTg(chave, on);
  if (chave === 'foco') modoFoco = on;
  else if (chave === 'pulsos') pulsos = on;
  else { await salvarConfig({ [chave]: on }); if (chave === 'maosLivres') atualizarEscuta(); }
}));
// ---------- painel de modos ----------
let camStream = null;
async function ligarCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { toast('A câmera precisa do Chrome ou do Edge, em http://localhost ou https.'); marcarTg('camera', false); return; }
  marcarTg('camera', true);
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' }, audio: false });
    if (!modos.camera) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; return; } // desligou enquanto pedia
    const v = $('#camVideo'); v.srcObject = camStream; v.play().catch(() => {});
    $('#cam').hidden = false;
  } catch (e) {
    modos.camera = false; marcarTg('camera', false);
    toast(e && e.name === 'NotAllowedError' ? 'Sem permissão para usar a câmera.' : 'Não encontrei uma câmera neste aparelho.');
  }
}
function desligarCamera() {
  if (camStream) camStream.getTracks().forEach((t) => t.stop());
  camStream = null; $('#camVideo').srcObject = null; $('#cam').hidden = true; marcarTg('camera', false);
}
function ligarModo(chave, on) {
  modos[chave] = on; marcarTg(chave, on);
  if (chave === 'camera') { on ? ligarCamera() : desligarCamera(); return; }
  guardado.set('jarvis.modos', JSON.stringify({ holo: modos.holo, focoTela: modos.focoTela, reflexos: modos.reflexos }));
  if (chave === 'holo') app.classList.toggle('holo', on);
  if (chave === 'reflexos') { app.classList.toggle('reflexos', on); if (UF) UF.uBrilho.value = on ? 1 : 0; }
  if (chave === 'focoTela') {
    app.classList.toggle('foco-tela', on);
    if (on) toast('Modo foco: só o mapa e o anel. Aperte Esc ou o botão no alto para sair.', 3500);
    setTimeout(() => { redimensionar(); ajustar(); }, 40);
  }
}
$('#camX').onclick = () => ligarModo('camera', false);
$('#sairFoco').onclick = () => ligarModo('focoTela', false);
for (const k of ['holo', 'focoTela', 'reflexos']) if (modos[k]) ligarModo(k, true);
// no celular o painel de modos sai do anel (que fica pequeno) e abre pelo atalho "Modos"
function lugarDosModos() { const m = $('#modos'), dono = isMobile() ? app : $('#hud'); if (m.parentElement !== dono) dono.appendChild(m); }
lugarDosModos(); window.addEventListener('resize', lugarDosModos);

// Mostra embaixo do anel qual IA está respondendo. Antes da 1ª resposta, mostra a primeira da fila.
let iaUsada = null;
function nomeModelo(id) {
  id = String(id || '').replace(/^models\//, '');
  if (!/^gemini-/i.test(id)) return id; // Groq, Mistral e OpenAI: mostra o nome como está no .env
  return id.replace(/^gemini-/i, 'Gemini ').replace(/-/g, ' ').replace(/\b(flash|lite|pro|latest)\b/gi, (w) => w[0].toUpperCase() + w.slice(1));
}
function mostrarIA(ia) {
  if (ia) iaUsada = ia;
  const fila = ESTADO.ias || [];
  const atual = iaUsada || (fila[0] ? { ...fila[0], modelo: fila[0].provedor === 'Gemini' ? CFG.modelo : fila[0].modelo } : { provedor: 'Modo local', modelo: null });
  const el = $('#iaUso');
  el.classList.toggle('local', !atual.modelo);
  el.classList.toggle('reserva', !!atual.reserva);
  $('#iaNome').textContent = (atual.provedor || 'IA').toUpperCase() + (atual.reserva ? ' · RESERVA' : '');
  $('#iaModelo').textContent = atual.modelo ? nomeModelo(atual.modelo) : 'sem chave de IA, só comandos simples';
  el.title = atual.modelo
    ? `Respondendo com ${atual.provedor}, modelo ${atual.modelo}` + (atual.reserva ? ' (a IA principal falhou, entrou a reserva)' : '') + (fila.length > 1 ? `. Reservas: ${fila.slice(1).map((x) => x.provedor).join(', ')}` : '')
    : 'Coloque uma chave de IA no .env para conversar de verdade';
}
function atualizarHud() {
  if (CFG.tema && CFG.tema !== tema) aplicarTema(CFG.tema);
  marcarTg('maosLivres', !!CFG.maosLivres); marcarTg('vozAtiva', !!CFG.vozAtiva);
  $('#mdChip').textContent = '◆ ' + (ESTADO.temGemini ? CFG.modelo.toUpperCase() : ESTADO.ias?.[0] ? ESTADO.ias[0].modelo.toUpperCase() : 'MODO LOCAL');
  $('#mdChip').title = ESTADO.temChave ? 'Modelo escolhido em Configurações' : 'Sem chave de IA: só comandos simples';
  // trocou o modelo em Configurações: a próxima resposta já usa o novo
  if (iaUsada && iaUsada.provedor === 'Gemini' && !iaUsada.reserva) iaUsada = { ...iaUsada, modelo: CFG.modelo };
  mostrarIA();
  $('#core').textContent = (CFG.nome || 'Jarvis').toUpperCase().split('').join('.') + '.';
  if ($('#core').textContent.length > 16) $('#core').textContent = (CFG.nome || 'Jarvis').toUpperCase();
  estado(null);
}

// ============================================================
//  VOZ: falar e ouvir
// ============================================================
let audioAtual = null, falando = false;
// o que o diagnóstico da voz mostra: por onde saiu a última fala e o último erro ao ouvir
const diagVoz = { ultimaVoz: '', erroVoz: '', erroEscuta: '', reinicios: 0 };
/**
 * Fala o texto. Sem opções, usa a voz das Configurações e só fala com "Responder falando" ligado.
 * opcoes: { forcar: fala mesmo com a voz desligada, voz, velocidade, tom, lang (para a voz do navegador),
 *           semEstado: não mexe no anel nem no aviso de estado (frases de espera) }
 */
async function falar(texto, opcoes = {}) {
  if ((!CFG.vozAtiva && !opcoes.forcar) || !texto) return;
  pararDeFalar();
  falando = true; if (!opcoes.semEstado) estado('falando', 'falando…');
  try {
    const corpo = { texto };
    for (const k of ['voz', 'velocidade', 'tom']) if (opcoes[k] != null) corpo[k] = opcoes[k];
    const blob = await api('/falar', { method: 'POST', body: corpo });
    const url = URL.createObjectURL(blob);
    audioAtual = new Audio(url);
    await new Promise((resolve) => {
      audioAtual.onended = audioAtual.onerror = audioAtual.onpause = resolve;
      audioAtual.play().catch(resolve);
    });
    URL.revokeObjectURL(url);
    diagVoz.ultimaVoz = 'servidor'; diagVoz.erroVoz = '';
  } catch (e) {
    diagVoz.ultimaVoz = 'navegador'; diagVoz.erroVoz = e?.message || '';
    await falarNoNavegador(texto, opcoes.lang); // sem internet ou voz fora do ar: usa a voz do próprio navegador
  }
  audioAtual = null; falando = false; if (!opcoes.semEstado) estado(null);
}

/**
 * Sons de aviso, curtinhos e baixos, gerados na hora com a Web Audio (sem arquivo).
 *   acordar  — ouviu a palavra de ativação
 *   ouvir    — o microfone abriu
 *   enviar   — o pedido saiu
 *   pronto   — a resposta chegou
 *   erro     — algo deu errado
 * O navegador só libera som depois de um clique; antes disso o aviso simplesmente não toca.
 */
let ctxSom = null;
const NOTAS_SOM = {
  acordar: [[880, 0, 0.09], [1318.5, 0.09, 0.14]],
  ouvir: [[660, 0, 0.12, 990]],
  enviar: [[440, 0, 0.05]],
  pronto: [[1046.5, 0, 0.16], [1568, 0.08, 0.28]],
  erro: [[392, 0, 0.14], [311.1, 0.13, 0.22]],
};
function som(tipo) {
  if (!CFG.sonsInterface || !NOTAS_SOM[tipo]) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctxSom) ctxSom = new AC();
    if (ctxSom.state === 'suspended') ctxSom.resume().catch(() => {});
    const t0 = ctxSom.currentTime + 0.01;
    for (const [freq, ini, dur, ate] of NOTAS_SOM[tipo]) {
      const o = ctxSom.createOscillator(), g = ctxSom.createGain();
      o.type = tipo === 'enviar' ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(freq, t0 + ini);
      if (ate) o.frequency.exponentialRampToValueAtTime(ate, t0 + ini + dur);
      g.gain.setValueAtTime(0.0001, t0 + ini);
      g.gain.exponentialRampToValueAtTime(tipo === 'enviar' ? 0.06 : 0.1, t0 + ini + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + ini + dur);
      o.connect(g).connect(ctxSom.destination);
      o.start(t0 + ini); o.stop(t0 + ini + dur + 0.02);
    }
  } catch { /* sem som, sem problema */ }
}

/**
 * Frase de espera: se a resposta demora, o Jarvis diz algo curto ("Um momento, senhor.")
 * em vez de ficar calado. Vídeo fala na hora, porque sempre demora. Se a resposta chega
 * no meio da frase, espera a frase terminar, para uma fala não cortar a outra.
 */
let ultimaEspera = '';
function comEspera(promessa, tipo = 'pensar') {
  let fala = null;
  const dizer = () => {
    if (!CFG.vozAtiva || !CFG.frasesEspera || falando || !window.JarvisComandos) return;
    ultimaEspera = window.JarvisComandos.fraseDeEspera(tipo, CFG.personalidade, ultimaEspera);
    fala = falar(ultimaEspera, { semEstado: true });
  };
  const t = tipo === 'video' ? (dizer(), null) : setTimeout(dizer, 1200);
  return promessa.finally(async () => { clearTimeout(t); if (fala) await fala; });
}
// As mesmas regras de semMarkdown (lib/util.js): a voz do navegador também não lê marcação, endereços nem tabelas
function textoParaVoz(s) {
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
function falarNoNavegador(texto, lang = 'pt-BR') {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    const u = new SpeechSynthesisUtterance(textoParaVoz(texto));
    u.lang = lang;
    const vozes = speechSynthesis.getVoices();
    const idioma = (x) => x.lang.replace('_', '-');
    const v = vozes.find((x) => idioma(x).startsWith(lang)) || vozes.find((x) => idioma(x).startsWith(lang.slice(0, 2)));
    if (v) u.voice = v;
    u.onend = u.onerror = resolve;
    speechSynthesis.speak(u);
  });
}
function pararDeFalar() {
  if (audioAtual) { audioAtual.pause(); audioAtual = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  falando = false;
}
$('#bStop').onclick = () => { leituraNoticias++; pararDeFalar(); estado(null); };

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let escutaAtiva = false, rec = null, recUnico = null, esperandoComando = 0;
const normaliza = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

// microfone: um pedido por vez
$('#bMic').addEventListener('click', () => {
  if (!SR) { toast('Este navegador não tem reconhecimento de voz. Use o Chrome ou o Edge.'); return; }
  if (recUnico) { recUnico.stop(); return; }
  pararDeFalar();
  pausarEscuta();
  recUnico = new SR(); recUnico.lang = 'pt-BR'; recUnico.interimResults = true; recUnico.maxAlternatives = 1;
  $('#bMic').classList.add('on'); estado('ouvindo', 'ouvindo você…'); som('ouvir');
  let final = '';
  recUnico.onresult = (e) => {
    let parcial = '';
    for (const r of e.results) { if (r.isFinal) final = r[0].transcript; else parcial += r[0].transcript; }
    $('#ask').value = final || parcial;
  };
  recUnico.onerror = (e) => { diagVoz.erroEscuta = e.error; if (e.error === 'not-allowed') toast('Permita o microfone no navegador. No celular pela rede, o microfone não funciona sem https.'); };
  recUnico.onend = () => {
    $('#bMic').classList.remove('on'); recUnico = null; estado(null);
    const txt = ($('#ask').value || '').trim();
    if (final && txt) { $('#ask').value = ''; perguntar(txt); }
    retomarEscuta();
  };
  recUnico.start();
});

// mãos livres: fica ouvindo a palavra de ativação
function atualizarEscuta() {
  if (CFG.maosLivres && SR) iniciarEscuta(); else pararEscuta();
  if (CFG.maosLivres && !SR) toast('Mãos livres precisa do Chrome ou do Edge.');
}
function iniciarEscuta() {
  if (rec) return;
  escutaAtiva = true; estado(null);
  rec = new SR(); rec.lang = 'pt-BR'; rec.continuous = true; rec.interimResults = false;
  rec.onresult = (e) => {
    const r = e.results[e.results.length - 1]; if (!r.isFinal) return;
    const dito = r[0].transcript.trim(), n = normaliza(dito), palavra = normaliza(CFG.palavraAtivacao || 'jarvis');
    const i = n.indexOf(palavra);
    if (i >= 0) {
      pararDeFalar(); // interromper: dizer o nome corta a fala
      som('acordar');
      const comando = dito.slice(i + palavra.length).replace(/^[\s,.!?]+/, '').trim();
      if (comando.length > 2) perguntar(comando);
      else { esperandoComando = Date.now() + 8000; estado('ouvindo', 'pode falar…'); }
    } else if (esperandoComando > Date.now() && !falando) {
      esperandoComando = 0; perguntar(dito);
    }
  };
  rec.onerror = (e) => {
    if (e.error !== 'no-speech' && e.error !== 'aborted') diagVoz.erroEscuta = e.error;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('Sem permissão de microfone. Mãos livres desligado.'); salvarConfig({ maosLivres: false }); marcarTg('maosLivres', false); pararEscuta(); }
  };
  rec.onend = () => { const r = rec; rec = null; if (escutaAtiva && r && !r._pausado) { diagVoz.reinicios++; setTimeout(iniciarEscuta, 400); } };
  try { rec.start(); } catch { rec = null; }
}
function pararEscuta() { escutaAtiva = false; if (rec) { rec._pausado = true; rec.stop(); rec = null; } estado(null); }
function pausarEscuta() { if (rec) { rec._pausado = true; rec.stop(); rec = null; } }
function retomarEscuta() { if (escutaAtiva) setTimeout(iniciarEscuta, 300); }

// ============================================================
//  CONVERSA
// ============================================================
const historico = [];
let ocupado = false;
let conversaAtual = null; // id da conversa guardada no histórico
let notaFoco = null;      // { id, titulo } quando a conversa é sobre uma nota só
let midiaFoco = null;     // { titulo, tipo, url, nome } quando a conversa é sobre um vídeo ou áudio
let noticiasAtuais = null; // a última lista de notícias lida, para "conta a 2 inteira"
let leituraNoticias = 0;  // muda quando a leitura das notícias, uma a uma, deve parar
function bolha(quem, texto, classe) {
  const b = $('#bubble'); b.className = 'panel' + (classe ? ' ' + classe : '');
  b.innerHTML = `<small>${esc(quem)}</small><span id="bubbleTxt"></span>`;
  $('#bubbleTxt').textContent = texto;
}
function digitar(texto) {
  return new Promise((resolve) => {
    bolha(CFG.nome || 'Jarvis', '');
    const el = $('#bubbleTxt'); let i = 0;
    const passoT = Math.max(6, Math.min(18, 2200 / Math.max(1, texto.length)));
    const iv = setInterval(() => { i += 2; el.textContent = texto.slice(0, i); if (i >= texto.length) { clearInterval(iv); resolve(); } }, passoT);
  });
}

// ---------- respostas com fonte ----------
const linkWeb = (url) => (/^https?:\/\//i.test(String(url || '')) ? String(url) : null);
/** HTML da resposta: cada parte com o número da nota (ou site) de onde veio, e a lista de fontes embaixo. */
function htmlComFontes(r, web) {
  const fontes = r.fontes || [];
  const corpo = (r.partes && r.partes.length ? r.partes : [{ texto: r.texto, fontes: [] }]).map((p) =>
    esc(p.texto) + (p.fontes || []).filter((i) => fontes[i]).map((i) => `<sup class="cit" data-fonte="${i}" title="${esc(fontes[i].titulo)}">${i + 1}</sup>`).join('')).join(r.lista ? '<br>' : ' ');
  const chips = fontes.map((f, i) => {
    const url = web && linkWeb(f.url);
    return url
      ? `<a class="fch web" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(url)}"><em>${i + 1}</em>${esc(f.titulo)}</a>`
      : `<button class="fch" data-fonte="${i}" title="Ver a nota no mapa"><em>${i + 1}</em>${esc(f.titulo)}</button>`;
  }).join('');
  return `<span id="bubbleTxt">${corpo}</span>` + (chips ? `<div class="fontes"><small>${web ? 'Fontes na web' : 'Tirado das notas'}</small>${chips}</div>` : '');
}
let respostaAtual = null;
function mostrarComFontes(r, web, rotulo = 'pesquisa na web', extra = '') {
  respostaAtual = { ...r, web: !!web };
  const b = $('#bubble'); b.className = 'panel';
  b.innerHTML = `<small>${esc(CFG.nome || 'Jarvis')}${web ? ' · ' + esc(rotulo) : ''}</small>` + htmlComFontes(r, web) + extra +
    (web ? '<div class="webBtns"><button class="btn sm" id="bSalvarPesquisa">Salvar como nota</button></div>' : '');
  if (web) $('#bSalvarPesquisa').onclick = salvarPesquisa;
}
$('#bubble').addEventListener('click', (e) => {
  const nt = e.target.closest('[data-noticia]');
  if (nt) { const k = Number(nt.dataset.noticia); detalharNoticia(k, `Conta a ${k} inteira`); return; }
  const el = e.target.closest('[data-fonte]');
  if (!el || !respostaAtual || respostaAtual.web) return;
  const f = respostaAtual.fontes?.[Number(el.dataset.fonte)];
  if (f?.id) voarParaNota(f.id);
});
function noDaNota(id) { return porId.get('n:' + id) || acharNoPorNome(String(id).split('/').pop()); }
function voarParaNota(id) {
  const n = noDaNota(id);
  if (!n) { toast('Essa nota não está no mapa.'); return; }
  escondidos.delete(n.tipo); montarFiltro(); sincronizarExibicao();
  focar(n, true);
  if (isMobile()) app.classList.add('sideclosed');
}
/** As notas citadas acendem juntas no mapa, e o inspetor lista as fontes. */
function acenderFontes(fontes) {
  const nos = [...new Set((fontes || []).filter((f) => f.id).map((f) => noDaNota(f.id)).filter(Boolean))];
  if (!nos.length) return false;
  for (const n of nos) escondidos.delete(n.tipo);
  montarFiltro(); sincronizarExibicao();
  focar(nos[0], true);
  if (nos.length > 1) {
    caminho = new Set(nos); foco2 = null;
    insp.innerHTML = `<b>Fontes da resposta</b><br><span class="tag" style="background:${TEMAS[tema].destaque}22;color:${TEMAS[tema].destaque}">${nos.length === 1 ? '1 nota acesa' : `${nos.length} notas acesas`} no mapa</span>` +
      `<div class="rel">${nos.map((x) => `<span data-id="${esc(x.id)}">${esc(x.nome)}</span>`).join('')}</div>`;
  }
  return true;
}

// ---------- perguntar sobre esta nota ----------
function marcarFocoNota() {
  const foco = notaFoco || midiaFoco;
  $('#focoNota').hidden = !foco;
  if (foco) { $('#focoRot').textContent = notaFoco ? 'a nota' : 'o vídeo'; $('#focoNome').textContent = foco.titulo; }
  ask.placeholder = notaFoco ? `Pergunte sobre a nota ${notaFoco.titulo}…`
    : midiaFoco ? `Pergunte sobre o vídeo ${midiaFoco.titulo}…`
    : 'Pergunte · “lembre-me…” · “bom dia” · “notícias” · “pesquise: …” · link do YouTube';
}
function novaConversa() {
  conversaAtual = null; notaFoco = null; midiaFoco = null; noticiasAtuais = null; historico.length = 0; respostaAtual = null;
  leituraNoticias++; window.JarvisGlobo?.esconder();
  marcarFocoNota();
}
function perguntarSobreNota(id) {
  novaConversa();
  notaFoco = { id, titulo: String(id).split('/').pop() };
  marcarFocoNota();
  bolha(CFG.nome || 'Jarvis', `Pode perguntar o que quiser sobre a nota ${notaFoco.titulo}. Eu respondo só com base nela.`);
  if (isMobile()) app.classList.add('sideclosed');
  ask.focus();
}
$('#focoSair').onclick = () => { novaConversa(); bolha(CFG.nome || 'Jarvis', 'Voltamos à conversa normal, com todas as notas.'); };

// ---------- conversa ----------
// "pesquise: ...", "pesquisar sobre ...", "busque na internet ...": vai para a pesquisa na web
const PESQUISA = /^(?:pesquis[ae]r?(?:\s+(?:na|pela)\s+(?:web|internet))?|(?:busque|buscar|procure|procurar)\s+(?:na|pela)\s+(?:web|internet))(?:\s+sobre)?\s*[:,]?\s+(.+)$/i;
const NAS_NOTAS = /^(?:n[ao]s?|em)\s+(?:minhas\s+)?notas?\b/i;
/** Cumpre um comando da tela (tema ou modo), mostra na conversa e confirma falando. */
async function comandoDeTela(cmd, texto) {
  bolha('Você', texto, 'me');
  if (cmd.tipo === 'tema') {
    aplicarTema(cmd.tema);
    salvarConfig({ tema: cmd.tema }).catch(() => {});
  } else if (CHAVES_MODOS.includes(cmd.chave)) {
    ligarModo(cmd.chave, cmd.ligar);
  } else {
    marcarTg(cmd.chave, cmd.ligar);
    if (cmd.chave === 'foco') modoFoco = cmd.ligar;
    else if (cmd.chave === 'pulsos') pulsos = cmd.ligar;
    else {
      await salvarConfig({ [cmd.chave]: cmd.ligar }).catch(() => {});
      if (cmd.chave === 'maosLivres') atualizarEscuta();
      if (cmd.chave === 'globoNoticias' && !cmd.ligar) window.JarvisGlobo?.esconder();
    }
  }
  const resposta = window.JarvisComandos.confirmacaoDeTela(cmd, CFG.personalidade);
  bolha(CFG.nome || 'Jarvis', resposta);
  som('pronto');
  await falar(resposta);
}
async function perguntar(texto) {
  texto = String(texto || '').trim();
  if (!texto || ocupado) return;
  leituraNoticias++;
  // "mude para o tema oceano", "ligue o holograma": resolvido na hora, sem a IA
  const cmd = window.JarvisComandos?.comandoDeTela(texto, CFG.palavraAtivacao);
  if (cmd) return comandoDeTela(cmd, texto);
  // "abre o God's Eye": abre o programa à parte numa aba nova, se estiver rodando no computador
  if (window.JarvisComandos?.pedidoDeGodsEye(texto, CFG.palavraAtivacao)) return abrirGodsEye(texto);
  // um link do YouTube no chat: o Jarvis assiste ao vídeo
  const yt = linkYoutube(texto);
  if (yt) return assistirYoutube(yt);
  if (/^(?:assist[ae]|assistir)\s*:?\s*$/i.test(texto)) { $('#fMidia').click(); return; }
  if (!notaFoco && !midiaFoco) {
    // "o que estão falando sobre X neste mês?": Reddit, Hacker News e YouTube, resumidos
    const rep = window.JarvisComandos?.pedidoDeRepercussao(texto, CFG.palavraAtivacao);
    if (rep) { window.JarvisGlobo?.esconder(); return oQueFalam(rep, texto); }
    // "o que está acontecendo no mundo?", "notícias sobre ...": as manchetes, numeradas
    const pn = window.JarvisComandos?.pedidoDeNoticias(texto, CFG.palavraAtivacao);
    if (pn) return lerNoticias(pn, texto);
    // depois da lista: "conta a 2 inteira", "fala mais da terceira"
    const k = noticiasAtuais && window.JarvisComandos?.pedidoDeDetalhe(texto, noticiasAtuais.length, CFG.palavraAtivacao);
    if (k) return detalharNoticia(k, texto);
  }
  window.JarvisGlobo?.esconder(); // outra conversa: o globo das notícias sai da frente
  const web = texto.match(PESQUISA);
  if (web && !notaFoco && !NAS_NOTAS.test(web[1])) return pesquisar(web[1]);
  ocupado = true; pararDeFalar();
  bolha('Você', texto, 'me'); som('enviar');
  estado('pensando', notaFoco ? `lendo a nota ${notaFoco.titulo}…` : midiaFoco ? 'voltando no vídeo…' : 'consultando as notas…');
  try {
    const r = await comEspera(api('/chat', { method: 'POST', body: { mensagem: texto, historico, conversa: conversaAtual, nota: notaFoco?.id } }), notaFoco ? 'nota' : 'pensar');
    if (r.conversa) conversaAtual = r.conversa;
    historico.push({ quem: 'eu', texto }, { quem: 'jarvis', texto: r.texto });
    while (historico.length > 20) historico.shift();
    som('pronto');
    await depoisDaResposta(r);
  } catch (e) {
    som('erro'); bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null);
  }
  ocupado = false;
  if (viewAtual === 'conversas' && !app.classList.contains('sideclosed')) carregarConversas();
}
async function depoisDaResposta(r) {
  if (r.ia) mostrarIA(r.ia);
  if (r.acoes?.includes('notas')) await carregarGrafo(true);
  if (r.acoes?.includes('lembretes') && viewAtual === 'lembretes') carregarLembretes();
  if (r.acoes?.includes('contas') && viewAtual === 'contas') carregarContas();
  if (r.acoes?.length && viewAtual === 'hoje') carregarHoje();
  let leu = null;
  if (r.fontes?.length && acenderFontes(r.fontes)) leu = r.fontes.length > 1 ? `${r.fontes.length} notas` : 'a nota ' + r.fontes[0].titulo;
  else {
    const n = acharNoPorNome(r.nota);
    if (n) { escondidos.delete(n.tipo); focar(n, true); leu = 'a nota ' + n.nome; }
  }
  if (leu) estado('falando', 'lendo ' + leu + '…');
  const fala = falar(r.texto);
  await digitar(r.texto);
  if (r.fontes?.length) mostrarComFontes(r, false);
  await fala;
  estado(null);
}

// ---------- pesquisa na web ----------
async function pesquisar(consulta) {
  consulta = String(consulta || '').trim();
  if (!consulta || ocupado) return;
  ocupado = true; pararDeFalar();
  bolha('Você', 'Pesquisa na web: ' + consulta, 'me'); som('enviar');
  estado('pensando', 'pesquisando na internet…');
  try {
    const r = await comEspera(api('/pesquisa', { method: 'POST', body: { consulta, conversa: conversaAtual } }), 'web');
    if (r.conversa) conversaAtual = r.conversa;
    historico.push({ quem: 'eu', texto: 'Pesquisa na web: ' + consulta }, { quem: 'jarvis', texto: r.texto });
    while (historico.length > 20) historico.shift();
    if (r.ia) mostrarIA(r.ia);
    som('pronto');
    estado('falando', `resumindo ${r.fontes.length} fonte${r.fontes.length === 1 ? '' : 's'}…`);
    const fala = falar(r.texto);
    await digitar(r.texto);
    mostrarComFontes(r, true);
    await fala;
    estado(null);
  } catch (e) {
    som('erro'); bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null);
  }
  ocupado = false;
  if (viewAtual === 'conversas' && !app.classList.contains('sideclosed')) carregarConversas();
}
// ---------- notícias ----------
/** Lê as principais manchetes (Brasil, mundo ou um assunto), numeradas, com o link de cada uma. */
async function lerNoticias(pedido, texto) {
  if (ocupado) return;
  ocupado = true; pararDeFalar();
  bolha('Você', texto, 'me'); som('enviar');
  estado('pensando', 'lendo as manchetes…');
  try {
    const r = await comEspera(api('/noticias', { method: 'POST', body: { regiao: pedido.regiao, assunto: pedido.assunto, pedido: texto, conversa: conversaAtual } }), 'noticias');
    if (r.conversa) conversaAtual = r.conversa;
    noticiasAtuais = r.itens?.length ? r.itens : null;
    historico.push({ quem: 'eu', texto }, { quem: 'jarvis', texto: r.texto });
    while (historico.length > 20) historico.shift();
    som('pronto');
    estado('falando', 'lendo as notícias…');
    const fala = lerNoticiasEmPartes(r, ++leituraNoticias);
    await digitar(r.texto);
    const botoes = noticiasAtuais
      ? `<div class="webBtns noticiasBtns"><small>Contar inteira:</small>${noticiasAtuais.map((_, i) => `<button class="btn sm" data-noticia="${i + 1}" title="Contar a notícia ${i + 1} inteira">${i + 1}</button>`).join('')}</div>`
      : '';
    mostrarComFontes(r, true, 'notícias', botoes);
    await fala;
    estado(null);
  } catch (e) {
    som('erro'); bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null);
  }
  ocupado = false;
  if (viewAtual === 'conversas' && !app.classList.contains('sideclosed')) carregarConversas();
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Lê a lista uma notícia de cada vez e gira o globo até o lugar de cada uma antes de falar dela.
 * Para se o usuário tocar em parar ou fizer outro pedido (leituraNoticias muda). Sem o globo, fala tudo de uma vez.
 */
async function lerNoticiasEmPartes(r, minha) {
  const falas = r.falas || [];
  const comGlobo = CFG.globoNoticias && noticiasAtuais && falas.length === noticiasAtuais.length + 2 && window.JarvisGlobo?.mostrar(noticiasAtuais);
  if (!comGlobo) return falar(r.texto);
  await falar(falas[0]);
  for (let i = 0; i < noticiasAtuais.length; i++) {
    if (minha !== leituraNoticias) return;
    window.JarvisGlobo.irPara(i);
    if (CFG.vozAtiva) await falar(falas[i + 1]); else await pausa(3200);
  }
  if (minha === leituraNoticias) await falar(falas[falas.length - 1]);
}
/** "Conta a 2 inteira": pesquisa a notícia na web e resume com as fontes. */
async function detalharNoticia(k, texto) {
  const n = noticiasAtuais?.[k - 1];
  if (!n || ocupado) return;
  if (window.JarvisGlobo?.visivel()) window.JarvisGlobo.irPara(k - 1);
  ocupado = true; pararDeFalar();
  bolha('Você', texto, 'me'); som('enviar');
  estado('pensando', `pesquisando a notícia ${k}…`);
  try {
    const r = await comEspera(api('/noticias/detalhe', { method: 'POST', body: { ...n, numero: k, pedido: texto, conversa: conversaAtual } }), 'web');
    if (r.conversa) conversaAtual = r.conversa;
    historico.push({ quem: 'eu', texto }, { quem: 'jarvis', texto: r.texto });
    while (historico.length > 20) historico.shift();
    if (r.ia) mostrarIA(r.ia);
    som('pronto');
    estado('falando', `contando a notícia ${k}…`);
    const fala = falar(r.texto);
    await digitar(r.texto);
    mostrarComFontes(r, true, `notícia ${k}`);
    await fala;
    estado(null);
  } catch (e) {
    som('erro'); bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null);
  }
  ocupado = false;
  if (viewAtual === 'conversas' && !app.classList.contains('sideclosed')) carregarConversas();
}
// ---------- God's Eye View (programa à parte) ----------
async function abrirGodsEye(texto) {
  if (ocupado) return;
  ocupado = true; pararDeFalar();
  bolha('Você', texto, 'me'); som('enviar');
  const senhor = CFG.personalidade === 'mordomo' ? ', senhor' : '';
  try {
    const g = await api('/godseye');
    const link = `<div class="webBtns"><a class="btn sm" href="${esc(g.url)}" target="_blank" rel="noopener noreferrer">Abrir o God's Eye View</a></div>`;
    let fala;
    if (g.aberto) {
      // aberto pela voz, o navegador pode bloquear a aba nova; aí fica o botão para abrir com um toque
      const aba = window.open(g.url, '_blank');
      if (aba) { aba.opener = null; fala = `Abrindo o God's Eye View${senhor}.`; }
      else fala = `O navegador não deixou abrir sozinho${senhor}. Toque no botão para abrir o God's Eye View.`;
    } else {
      fala = g.demo
        ? 'Na demonstração não dá para abrir o God\'s Eye View. Ele é um programa à parte, instalado no seu computador.'
        : `Não achei o God's Eye View rodando${senhor}. Ele é um programa à parte: inicie com npm run dev na pasta dele e peça de novo. O passo a passo está no README.`;
    }
    som(g.aberto ? 'pronto' : 'erro');
    const b = $('#bubble'); b.className = 'panel';
    b.innerHTML = `<small>${esc(CFG.nome || 'Jarvis')}</small><span id="bubbleTxt">${esc(fala)}</span>` + (g.aberto || !g.demo ? link : '');
    await falar(fala);
  } catch (e) {
    som('erro'); bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null);
  }
  ocupado = false;
}
// ---------- o que estão falando sobre X ----------
async function oQueFalam(assunto, texto) {
  if (ocupado) return;
  ocupado = true; pararDeFalar();
  bolha('Você', texto, 'me'); som('enviar');
  estado('pensando', 'lendo as conversas do último mês…');
  try {
    const r = await comEspera(api('/repercussao', { method: 'POST', body: { assunto, pedido: texto, conversa: conversaAtual } }), 'falatorio');
    if (r.conversa) conversaAtual = r.conversa;
    historico.push({ quem: 'eu', texto }, { quem: 'jarvis', texto: r.texto });
    while (historico.length > 20) historico.shift();
    if (r.ia) mostrarIA(r.ia);
    som('pronto');
    estado('falando', `resumindo ${r.fontes.length} conversa${r.fontes.length === 1 ? '' : 's'}…`);
    const fala = falar(r.texto);
    await digitar(r.texto);
    const avisos = r.avisos?.length ? `<div class="hint avisosWeb">${r.avisos.map(esc).join(' ')}</div>` : '';
    mostrarComFontes(r, true, `o que falam: ${(r.usadas || []).join(', ') || 'internet'}`, avisos);
    await fala;
    estado(null);
  } catch (e) {
    som('erro'); bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null);
  }
  ocupado = false;
  if (viewAtual === 'conversas' && !app.classList.contains('sideclosed')) carregarConversas();
}
async function salvarPesquisa() {
  const r = respostaAtual;
  if (!r?.web) return;
  const btn = $('#bSalvarPesquisa'); if (btn) { btn.disabled = true; btn.textContent = 'Salvando…'; }
  try {
    const s = await api('/pesquisa/salvar', { method: 'POST', body: { consulta: r.consulta, partes: r.partes, fontes: r.fontes, buscas: r.buscas } });
    toast('Salvei a nota ' + s.id);
    if (btn) btn.textContent = 'Salvo em ' + s.id;
    await carregarGrafo(true);
    const n = porId.get('n:' + s.id); if (n) focar(n, true);
  } catch (e) { toast(e.message); if (btn) { btn.disabled = false; btn.textContent = 'Salvar como nota'; } }
}

// ---------- assistir vídeos e áudios ----------
// Arquivo (botão Vídeo ou arrastar para a tela) ou link do YouTube no chat. O Gemini assiste,
// o Jarvis mostra o resumo com os minutos, salva a nota em Vídeos/ e a conversa continua sobre o vídeo.
const LIMITE_MIDIA = 2 * 1024 ** 3;
const DEMO_MIDIA = 'Na demonstração não dá para mandar vídeos. Instalado no seu computador, com a chave grátis do Gemini, eu assisto e resumo com os minutos.';
function linkYoutube(texto) {
  const m = String(texto || '').match(/https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i);
  return m ? `https://www.youtube.com/watch?v=${m[1]}` : null;
}
function segundosDe(tempo) {
  const p = String(tempo || '').split(':').map(Number);
  return p.length >= 2 && p.every((n) => Number.isFinite(n) && n >= 0) ? p.reduce((a, n) => a * 60 + n, 0) : null;
}
// o Windows às vezes não diz o tipo do arquivo; aí vale a extensão
const TIPOS_MIDIA = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', avi: 'video/x-msvideo', mpg: 'video/mpeg', mpeg: 'video/mpeg', wmv: 'video/x-ms-wmv', flv: 'video/x-flv', '3gp': 'video/3gpp', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', aiff: 'audio/aiff', aif: 'audio/aiff' };
const tipoDoArquivo = (f) => (/^(video|audio)\//.test(f.type) ? f.type : TIPOS_MIDIA[(f.name.split('.').pop() || '').toLowerCase()] || '');
function htmlMomentos(momentos, m) {
  if (!momentos?.length) return '';
  return '<ol class="momentos">' + momentos.map((x) => {
    const s = segundosDe(x.tempo);
    const tempo = m?.tipo === 'youtube' && linkWeb(m.url) && s != null
      ? `<a class="tempo" href="${esc(m.url + '&t=' + s + 's')}" target="_blank" rel="noopener noreferrer" title="Abrir o vídeo neste ponto">${esc(x.tempo)}</a>`
      : `<span class="tempo">${esc(x.tempo)}</span>`;
    return `<li>${tempo}<b>${esc(x.titulo)}</b>${x.detalhe ? `<small>${esc(x.detalhe)}</small>` : ''}</li>`;
  }).join('') + '</ol>';
}
function mostrarMidia(r) {
  respostaAtual = null;
  const b = $('#bubble'); b.className = 'panel';
  b.innerHTML = `<small>${esc(CFG.nome || 'Jarvis')} · ${r.midia?.tipo === 'youtube' ? 'vídeo do YouTube' : 'vídeo ou áudio'}</small>` +
    `<b class="midiaTit">${esc(r.titulo)}</b><span id="bubbleTxt">${esc(r.resumo || r.texto)}</span>` + htmlMomentos(r.momentos, r.midia) +
    (r.nota ? '<div class="webBtns"><button class="btn sm" id="bNotaVideo">Abrir a nota</button></div>' : '');
  if (r.nota) $('#bNotaVideo').onclick = () => abrirNota(r.nota);
}
async function depoisDoVideo(r) {
  novaConversa();
  conversaAtual = r.conversa || null;
  midiaFoco = { titulo: r.titulo, tipo: r.midia?.tipo, url: r.midia?.url, nome: r.midia?.nome };
  marcarFocoNota();
  historico.push({ quem: 'eu', texto: 'Assista: ' + (r.midia?.url || r.midia?.nome || 'vídeo') }, { quem: 'jarvis', texto: r.texto });
  if (r.ia) mostrarIA(r.ia);
  som('pronto');
  await carregarGrafo(true);
  const n = r.nota && porId.get('n:' + r.nota);
  if (n) focar(n, true);
  estado('falando', r.momentos?.length ? `${r.momentos.length} momentos separados…` : 'resumindo…');
  const fala = falar(r.texto);
  await digitar(r.resumo || r.texto);
  mostrarMidia(r);
  await fala;
  estado(null);
}
async function assistirYoutube(url) {
  if (ocupado) return;
  ocupado = true; pararDeFalar();
  bolha('Você', 'Assista: ' + url, 'me'); som('enviar');
  estado('pensando', 'assistindo ao vídeo… pode levar alguns minutos');
  try {
    await depoisDoVideo(await comEspera(api('/midia/youtube', { method: 'POST', body: { url } }), 'video'));
  } catch (e) { som('erro'); bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null); }
  ocupado = false;
  if (viewAtual === 'conversas' && !app.classList.contains('sideclosed')) carregarConversas();
}
/** Manda o arquivo com a barra de progresso (o fetch não conta o envio). */
function subirArquivo(arquivo, tipo, progresso) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/midia');
    x.withCredentials = true;
    x.setRequestHeader('Content-Type', tipo);
    x.setRequestHeader('X-Nome', encodeURIComponent(arquivo.name));
    x.upload.onprogress = (e) => { if (e.lengthComputable) progresso(Math.min(99, Math.floor((e.loaded * 100) / e.total))); };
    x.upload.onload = () => progresso(100);
    x.onload = () => {
      let d = null; try { d = JSON.parse(x.responseText); } catch { /* resposta quebrada */ }
      if (x.status === 401) { mostrarPin(); reject(new Error('PIN necessário')); return; }
      if (x.status >= 200 && x.status < 300 && d) resolve(d);
      else reject(new Error(d?.erro || (x.status ? 'Erro ' + x.status : 'A resposta do Jarvis chegou incompleta. Tente de novo.')));
    };
    x.onerror = () => reject(new Error('O Jarvis não respondeu. Ele ainda está aberto no computador?'));
    x.send(arquivo);
  });
}
async function enviarMidia(arquivo) {
  if (!arquivo || ocupado) return;
  if (ESTADO.demo) { toast(DEMO_MIDIA, 5000); return; }
  const tipo = tipoDoArquivo(arquivo);
  if (!tipo) { toast('Mande um arquivo de vídeo ou de áudio (MP4, MOV, MP3, WAV…).', 4000); return; }
  if (arquivo.size > LIMITE_MIDIA) { toast('O arquivo passa de 2 GB, o limite grátis do Gemini. Corte um trecho e mande de novo.', 5000); return; }
  ocupado = true; pararDeFalar();
  bolha('Você', 'Assista: ' + arquivo.name, 'me'); som('enviar');
  estado('pensando', 'enviando o arquivo… 0%');
  try {
    const r = await comEspera(subirArquivo(arquivo, tipo, (p) => estado('pensando', p < 100 ? `enviando o arquivo… ${p}%` : 'assistindo… pode levar alguns minutos')), 'video');
    await depoisDoVideo(r);
  } catch (e) { som('erro'); bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null); }
  ocupado = false;
  if (viewAtual === 'conversas' && !app.classList.contains('sideclosed')) carregarConversas();
}
$('#fMidia').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) enviarMidia(f); });
// arrastar um arquivo para qualquer lugar da tela
let arrastando = 0;
const temArquivo = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragenter', (e) => { if (!temArquivo(e)) return; e.preventDefault(); arrastando++; $('#soltar').hidden = false; });
document.addEventListener('dragover', (e) => { if (temArquivo(e)) e.preventDefault(); });
document.addEventListener('dragleave', (e) => { if (!temArquivo(e)) return; if (--arrastando <= 0) { arrastando = 0; $('#soltar').hidden = true; } });
document.addEventListener('drop', (e) => {
  if (!temArquivo(e)) return;
  e.preventDefault(); arrastando = 0; $('#soltar').hidden = true;
  const f = e.dataTransfer.files?.[0];
  if (f) enviarMidia(f);
});

// ---------- histórico de conversas ----------
const abertas = new Set();
const dataHora = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${d.toLocaleDateString('pt-BR')} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
async function carregarConversas() {
  const el = $('#convLista');
  let lista;
  try { lista = await api('/conversas'); } catch (e) { el.innerHTML = `<div class="hint">${esc(e.message)}</div>`; return; }
  $('#bApagarConversas').hidden = !lista.length;
  if (!lista.length) { el.innerHTML = '<div class="hint">Nenhuma conversa ainda. Pergunte algo ao Jarvis e ela aparece aqui.</div>'; return; }
  el.innerHTML = lista.map((c) => `
    <div class="conv${c.id === conversaAtual ? ' atual' : ''}${abertas.has(c.id) ? ' aberta' : ''}" data-conv="${esc(c.id)}">
      <div class="convTopo">
        <button class="convSeta" data-acao="recolher" title="${abertas.has(c.id) ? 'Recolher' : 'Ver as mensagens'}" aria-label="${abertas.has(c.id) ? 'Recolher' : 'Ver as mensagens'}" aria-expanded="${abertas.has(c.id)}">${abertas.has(c.id) ? '▾' : '▸'}</button>
        <div class="convTx" data-acao="recolher"><b>${esc(c.titulo)}</b><small>${dataHora(c.atualizada)} · ${c.total} mensage${c.total === 1 ? 'm' : 'ns'}${c.nota ? ' · sobre ' + esc(c.nota.split('/').pop()) : ''}${c.midia ? ' · vídeo' : ''}${c.id === conversaAtual ? ' · aberta agora' : ''}</small></div>
        <button class="btn sm" data-acao="abrir">Abrir</button>
        <button class="x" data-acao="apagar" title="Apagar esta conversa" aria-label="Apagar a conversa ${esc(c.titulo)}">×</button>
      </div>
      <div class="convMsgs"></div>
    </div>`).join('');
  for (const id of abertas) { const box = el.querySelector(`[data-conv="${CSS.escape(id)}"] .convMsgs`); if (box) preencherMensagens(id, box); }
}
async function preencherMensagens(id, box) {
  box.innerHTML = '<div class="hint">Carregando…</div>';
  try {
    const c = await api('/conversas/' + enc(id));
    box.innerHTML = c.mensagens.map((m) => `<div class="msg ${m.quem}"><small>${m.quem === 'eu' ? 'Você' : esc(CFG.nome || 'Jarvis')}</small>${esc(m.texto)}${m.momentos?.length ? `<div class="msgFontes">${m.momentos.map((x) => `<span>${esc(x.tempo)} ${esc(x.titulo)}</span>`).join('')}</div>` : ''}${m.fontes?.length ? `<div class="msgFontes">${m.fontes.map((f) => (m.web && linkWeb(f.url) ? `<a href="${esc(linkWeb(f.url))}" target="_blank" rel="noopener noreferrer">${esc(f.titulo)}</a>` : `<span data-nota="${esc(f.id || '')}">${esc(f.titulo)}</span>`)).join('')}</div>` : ''}</div>`).join('') || '<div class="hint">Conversa vazia.</div>';
  } catch (e) { box.innerHTML = `<div class="hint">${esc(e.message)}</div>`; }
}
async function abrirConversa(id) {
  if (ocupado) return;
  try {
    const c = await api('/conversas/' + enc(id));
    novaConversa();
    conversaAtual = c.id;
    if (c.nota) notaFoco = { id: c.nota, titulo: c.nota.split('/').pop() };
    else if (c.midia) midiaFoco = { titulo: c.midia.titulo || c.midia.nome || 'vídeo', tipo: c.midia.tipo, url: c.midia.url, nome: c.midia.nome };
    marcarFocoNota();
    for (const m of c.mensagens.slice(-20)) historico.push({ quem: m.quem, texto: m.texto });
    const ultima = [...c.mensagens].reverse().find((m) => m.quem === 'jarvis');
    if (ultima?.momentos?.length && midiaFoco) mostrarMidia({ titulo: midiaFoco.titulo, texto: ultima.texto, momentos: ultima.momentos, midia: midiaFoco, nota: c.midia.nota });
    else if (ultima?.fontes?.length) {
      mostrarComFontes({ texto: ultima.texto, partes: ultima.partes, fontes: ultima.fontes, consulta: ultima.web ? c.titulo.replace(/^Pesquisa: /, '') : undefined }, !!ultima.web);
      if (!ultima.web) acenderFontes(ultima.fontes);
    } else bolha(CFG.nome || 'Jarvis', ultima ? ultima.texto : 'Conversa reaberta. Pode continuar.');
    toast('Conversa reaberta: ' + c.titulo);
    carregarConversas();
    if (isMobile()) app.classList.add('sideclosed');
  } catch (e) { toast(e.message); }
}
$('#convLista').addEventListener('click', async (e) => {
  const nota = e.target.closest('[data-nota]');
  if (nota && nota.dataset.nota) { voarParaNota(nota.dataset.nota); return; }
  const alvo = e.target.closest('[data-acao]'); const item = e.target.closest('[data-conv]');
  if (!alvo || !item) return;
  const id = item.dataset.conv;
  if (alvo.dataset.acao === 'abrir') abrirConversa(id);
  if (alvo.dataset.acao === 'recolher') {
    if (abertas.has(id)) abertas.delete(id); else abertas.add(id);
    item.classList.toggle('aberta', abertas.has(id));
    const seta = item.querySelector('.convSeta'); seta.textContent = abertas.has(id) ? '▾' : '▸'; seta.title = abertas.has(id) ? 'Recolher' : 'Ver as mensagens';
    if (abertas.has(id)) preencherMensagens(id, item.querySelector('.convMsgs'));
  }
  if (alvo.dataset.acao === 'apagar') {
    if (!confirm('Apagar esta conversa do histórico?')) return;
    await api('/conversas/' + enc(id), { method: 'DELETE' });
    abertas.delete(id);
    if (id === conversaAtual) novaConversa();
    carregarConversas();
  }
});
$('#bNovaConversa').onclick = () => { novaConversa(); bolha(CFG.nome || 'Jarvis', 'Conversa nova. Pode perguntar.'); carregarConversas(); ask.focus(); };
$('#bApagarConversas').onclick = async () => {
  if (!confirm('Apagar todas as conversas do histórico? Isso não apaga as suas notas.')) return;
  await api('/conversas', { method: 'DELETE' });
  abertas.clear(); novaConversa(); carregarConversas(); toast('Histórico apagado.');
};
const ask = $('#ask');
ask.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const v = ask.value; ask.value = ''; perguntar(v); } });
$('#bSend').onclick = () => { const v = ask.value; ask.value = ''; perguntar(v); };
// barra de atalhos
$('#atNota').onclick = () => $('#bNovaNota').click();
$('#atWeb').onclick = () => { ask.value = 'pesquise: '; ask.focus(); };
$('#atVideo').onclick = () => { if (ESTADO.demo) { toast(DEMO_MIDIA, 5000); return; } $('#fMidia').click(); };
$('#atLem').onclick = () => {
  abrirView('lembretes', true);
  const data = $('#fLem [name="data"]'); if (!data.value) data.value = hojeISO();
  setTimeout(() => $('#fLem [name="texto"]').focus(), 60);
};
$('#atBomDia').onclick = () => $('#bBomDia').click();
$('#atModos').onclick = () => { app.classList.toggle('modos-m'); $('#atModos').classList.toggle('on', app.classList.contains('modos-m')); };
const telaCheia = () => document.fullscreenElement || document.webkitFullscreenElement;
$('#atTela').onclick = async () => {
  try {
    if (telaCheia()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else { const el = document.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen; if (!f) throw new Error(); await f.call(el); }
  } catch { toast('Este navegador não deixa usar tela cheia. No iPhone, use "Adicionar à Tela de Início".'); }
};
const marcarTela = () => { const on = !!telaCheia(); $('#atTela').classList.toggle('on', on); $('#atTela span').textContent = on ? 'Sair da tela cheia' : 'Tela cheia'; setTimeout(redimensionar, 60); };
document.addEventListener('fullscreenchange', marcarTela); document.addEventListener('webkitfullscreenchange', marcarTela);
$$('#quick .q').forEach((q) => q.addEventListener('click', () => {
  const t = q.textContent;
  if (t.endsWith('...') || t.endsWith(': ')) { ask.value = t.replace(/\.\.\.$/, ''); ask.focus(); }
  else perguntar(t);
}));

// ============================================================
//  HOJE
// ============================================================
const horaDe = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
async function carregarHoje() {
  const el = $('#hojeConteudo');
  el.innerHTML = '<div class="hint">Carregando…</div>';
  try {
    const h = await api('/hoje');
    $('#hojeTitulo').textContent = h.saudacao;
    $('#hojeData').textContent = h.extenso;
    const vazio = (t) => `<div class="vazio">${t}</div>`;
    let html = '';
    html += `<div class="card"><h5>Agenda de hoje</h5>${
      !h.google.conectado ? vazio('Conecte a Google Agenda em Configurações para ver seus compromissos.')
        : h.eventos?.length ? h.eventos.map((e) => `<div class="ln"><b>${e.diaInteiro ? 'dia' : horaDe(e.inicio)}</b><span>${esc(e.titulo)}${e.local ? ` <small class="sub">· ${esc(e.local)}</small>` : ''}</span></div>`).join('')
          : vazio('Nenhum compromisso hoje.')}</div>`;
    html += `<div class="card"><h5>E-mails não lidos${h.emails ? ` · ${h.emails.total}` : ''}</h5>${
      !h.google.conectado ? vazio('Conecte o Gmail em Configurações para ver os não lidos.')
        : h.emails?.itens?.length ? h.emails.itens.map((m) => `<div class="ln"${m.previa ? ` title="${esc(m.previa)}"` : ''}><span><b style="font-family:Inter;color:#e7f0fa;font-size:12.5px">${esc(m.de)}</b><br><small class="sub">${esc(m.assunto)}</small></span></div>`).join('')
          : vazio('Caixa de entrada em dia.')}</div>`;
    const lem = [...h.lembretesAtrasados.map((x) => ({ ...x, late: true })), ...h.lembretesHoje];
    html += `<div class="card"><h5>Lembretes</h5>${lem.length ? lem.map((x) => `<div class="ln"><b>${x.hora || ''}</b><span>${esc(x.texto)}${x.late ? '<span class="pill late">atrasado</span>' : ''}</span></div>`).join('') : vazio('Nada para lembrar hoje.')}</div>`;
    const contas = [...h.contasAtrasadas.map((x) => ({ ...x, late: true })), ...h.contasProximas];
    html += `<div class="card"><h5>Contas</h5>${contas.length ? contas.map((x) => `<div class="ln"><b>${br(x.data).slice(0, 5)}</b><span>${esc(x.nome)} ${x.valor ? `<small class="sub">· ${esc(x.valor)}</small>` : ''}${x.late ? '<span class="pill late">vencida</span>' : x.dias === 0 ? '<span class="pill soon">vence hoje</span>' : x.dias === 1 ? '<span class="pill soon">amanhã</span>' : ''}</span></div>`).join('') : vazio(`Nenhuma conta nos próximos ${CFG.diasContas || 7} dias.`)}</div>`;
    if (h.lembretesProximos.length) html += `<div class="card"><h5>Próximos dias</h5>${h.lembretesProximos.map((x) => `<div class="ln"><b>${br(x.data).slice(0, 5)}</b><span>${esc(x.texto)}</span></div>`).join('')}</div>`;
    if (h.erros?.length) html += `<div class="hint">${h.erros.map(esc).join('<br>')}</div>`;
    el.innerHTML = html;
  } catch (e) { el.innerHTML = `<div class="hint">${esc(e.message)}</div>`; }
}
$('#bBomDia').onclick = async () => {
  if (ocupado) return;
  ocupado = true; pararDeFalar();
  estado('pensando', 'preparando seu resumo…');
  try { const r = await api('/bomdia', { method: 'POST', body: {} }); await depoisDaResposta(r); }
  catch (e) { bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null); }
  ocupado = false;
};

// ============================================================
//  NOTAS
// ============================================================
let notaAberta = null, notaSuja = false, listaNotas = [];
async function carregarNotas() {
  listaNotas = await api('/notas');
  desenharListaNotas();
}
function desenharListaNotas() {
  const f = normaliza($('#notasBusca').value || '');
  const el = $('#notasItens'); el.innerHTML = '';
  let pastaAtual = null;
  const itens = listaNotas.filter((n) => !f || normaliza(n.id).includes(f))
    .sort((a, b) => (a.pasta === b.pasta ? a.titulo.localeCompare(b.titulo, 'pt-BR') : a.pasta.localeCompare(b.pasta, 'pt-BR')));
  if (!itens.length) { el.innerHTML = '<div class="hint">Nenhuma nota encontrada.</div>'; return; }
  for (const n of itens) {
    if (n.pasta !== pastaAtual) { pastaAtual = n.pasta; const p = document.createElement('div'); p.className = 'pasta'; p.textContent = n.pasta || 'Raiz'; el.appendChild(p); }
    const d = document.createElement('div'); d.className = 'nota';
    const tipo = n.pasta.startsWith('skills') ? 'skill' : n.pasta.startsWith('conversas') ? 'conversa' : 'nota';
    d.innerHTML = `<span class="dot" style="background:${TIPOS[tipo].c}"></span>${esc(n.titulo)}<small>${new Date(n.alterada).toLocaleDateString('pt-BR')}</small>`;
    d.onclick = () => abrirNota(n.id);
    el.appendChild(d);
  }
}
$('#notasBusca').addEventListener('input', desenharListaNotas);
async function abrirNota(id) {
  if (notaSuja && !confirm('Sair sem salvar a nota atual?')) return;
  const r = await api('/notas/' + enc(id));
  notaAberta = id; notaSuja = false;
  $('#edNome').textContent = id; $('#edTexto').value = r.conteudo; $('#edStatus').textContent = '';
  $('#notasLista').hidden = true; $('#editor').hidden = false;
  if (viewAtual !== 'notas' || app.classList.contains('sideclosed')) abrirView('notas', true);
  app.classList.add('sidewide'); setTimeout(redimensionar, 30);
}
function fecharEditor() {
  if (notaSuja && !confirm('Sair sem salvar?')) return;
  notaAberta = null; notaSuja = false;
  $('#editor').hidden = true; $('#notasLista').hidden = false; app.classList.remove('sidewide');
  carregarNotas();
}
$('#edTexto').addEventListener('input', () => { notaSuja = true; $('#edStatus').textContent = 'não salvo'; });
$('#edTexto').addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); $('#edSalvar').click(); } });
$('#edSalvar').onclick = async () => {
  if (!notaAberta) return;
  await api('/notas/' + enc(notaAberta), { method: 'PUT', body: { conteudo: $('#edTexto').value } });
  notaSuja = false; $('#edStatus').textContent = 'salvo';
  await carregarGrafo(true);
};
$('#edVoltar').onclick = fecharEditor;
$('#edMapa').onclick = () => { const n = porId.get('n:' + notaAberta); if (n) { escondidos.delete(n.tipo); focar(n, true); if (isMobile()) app.classList.add('sideclosed'); } };
$('#edPerguntar').onclick = () => { if (notaAberta) perguntarSobreNota(notaAberta); };
$('#edLer').onclick = () => falar($('#edTexto').value.replace(/^---[\s\S]*?---/, '').slice(0, 2500));
$('#edApagar').onclick = async () => {
  if (!notaAberta || !confirm(`Apagar a nota "${notaAberta}"? Ela vai para a pasta .lixeira.`)) return;
  await api('/notas/' + enc(notaAberta), { method: 'DELETE' });
  notaSuja = false; toast('Nota apagada.'); focar(null); await carregarGrafo(true); fecharEditor();
};
$('#bNovaNota').onclick = async () => {
  const titulo = prompt('Título da nota nova:'); if (!titulo) return;
  const pasta = prompt('Pasta (deixe vazio para a raiz):', '') || '';
  const r = await api('/notas', { method: 'POST', body: { titulo, pasta } });
  await carregarGrafo(true); abrirNota(r.id);
};
window.addEventListener('beforeunload', (e) => { if (notaSuja) { e.preventDefault(); e.returnValue = ''; } });

// ============================================================
//  LEMBRETES e CONTAS
// ============================================================
function itemHTML(x, tipo) {
  const hoje = hojeISO();
  const agoraHM = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
  let pill = '', cls = '';
  if (!x.feito) {
    const late = x.data < hoje || (tipo === 'lembretes' && x.data === hoje && x.hora && x.hora < agoraHM);
    if (late) { pill = `<span class="pill late">${tipo === 'contas' ? 'vencida' : 'atrasado'}</span>`; cls = 'late'; }
    else if (x.data === hoje) { pill = `<span class="pill soon">${tipo === 'contas' ? 'vence hoje' : 'hoje'}</span>`; cls = 'soon'; }
  } else if (tipo === 'contas') pill = '<span class="pill ok">paga</span>';
  const rep = { diario: 'todo dia', semanal: 'toda semana', mensal: 'todo mês', anual: 'todo ano' }[x.repetir] || '';
  const titulo = tipo === 'lembretes' ? esc(x.texto) : `${esc(x.nome)}${x.valor ? ` · <b>${esc(x.valor)}</b>` : ''}`;
  const quando = tipo === 'lembretes' ? `${br(x.data)} às ${x.hora || '09:00'}` : `vence ${br(x.data)}`;
  const acaoCk = x.feito ? 'Desmarcar' : tipo === 'contas' ? 'Marcar como paga' : 'Concluir';
  const nomeItem = esc(tipo === 'lembretes' ? x.texto : x.nome);
  return `<div class="item ${x.feito ? 'feito' : cls}" data-id="${x.id}">
    <button class="ck ${x.feito ? 'on' : ''}" data-acao="ok" title="${acaoCk}" aria-label="${acaoCk}: ${nomeItem}" aria-pressed="${!!x.feito}"></button>
    <div class="tx">${titulo}${pill}<small>${quando}${rep ? ' · ' + rep : ''}</small></div>
    <button class="x" data-acao="del" title="Apagar" aria-label="Apagar: ${nomeItem}">×</button></div>`;
}
function ligarItens(el, tipo, recarregar) {
  el.onclick = async (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    const id = b.closest('.item').dataset.id;
    try {
      if (b.dataset.acao === 'ok') await api(`/${tipo}/${id}`, { method: 'PATCH', body: {} });
      else if (confirm('Apagar este item?')) await api(`/${tipo}/${id}`, { method: 'DELETE' });
      recarregar();
    } catch (err) { toast(err.message); recarregar(); }
  };
}
async function carregarLembretes() {
  const itens = await api('/lembretes');
  const hoje = hojeISO(), el = $('#lemLista');
  const grupos = [
    ['Atrasados e hoje', itens.filter((x) => !x.feito && x.data <= hoje)],
    ['Próximos', itens.filter((x) => !x.feito && x.data > hoje)],
    ['Feitos', itens.filter((x) => x.feito).slice(-10).reverse()],
  ];
  el.innerHTML = grupos.filter((g) => g[1].length).map(([t, arr]) => `<div class="grp">${t}</div>${arr.map((x) => itemHTML(x, 'lembretes')).join('')}`).join('') || '<div class="hint">Nenhum lembrete ainda.</div>';
  ligarItens(el, 'lembretes', carregarLembretes);
}
$('#fLem').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  try { await api('/lembretes', { method: 'POST', body: f }); e.target.texto.value = ''; toast('Lembrete criado.'); carregarLembretes(); }
  catch (err) { toast(err.message); }
});
async function carregarContas() {
  const itens = await api('/contas');
  const hoje = hojeISO(), mes = hoje.slice(0, 7), el = $('#contasLista');
  const abertas = itens.filter((x) => !x.feito);
  const totalMes = abertas.filter((x) => x.data.slice(0, 7) <= mes).reduce((s, x) => s + valorNum(x.valor), 0);
  $('#contasTotal').textContent = totalMes ? `a pagar este mês: ${totalMes.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : '';
  const grupos = [
    ['Vencidas', abertas.filter((x) => x.data < hoje)],
    ['A vencer', abertas.filter((x) => x.data >= hoje)],
    ['Pagas', itens.filter((x) => x.feito).slice(-10).reverse()],
  ];
  el.innerHTML = grupos.filter((g) => g[1].length).map(([t, arr]) => `<div class="grp">${t}</div>${arr.map((x) => itemHTML(x, 'contas')).join('')}`).join('') || '<div class="hint">Nenhuma conta cadastrada.</div>';
  ligarItens(el, 'contas', carregarContas);
}
function valorNum(v) {
  if (!v) return 0;
  const s = String(v).replace(/[^\d,.-]/g, '');
  const n = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  return Number.isFinite(n) ? n : 0;
}
$('#fConta').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  try { await api('/contas', { method: 'POST', body: f }); e.target.nome.value = ''; e.target.valor.value = ''; toast('Conta adicionada.'); carregarContas(); }
  catch (err) { toast(err.message); }
});
$$('input[type=date]').forEach((i) => { i.value = hojeISO(); });

// avisos no navegador
$('#bAvisos').onclick = async () => {
  if (!('Notification' in window)) { toast('Este navegador não mostra avisos.'); return; }
  const p = await Notification.requestPermission();
  toast(p === 'granted' ? 'Avisos ativados. Deixe esta aba aberta.' : 'Avisos bloqueados no navegador.');
  atualizarBotaoAvisos();
};
function atualizarBotaoAvisos() {
  const b = $('#bAvisos');
  if (!('Notification' in window)) { b.hidden = true; return; }
  b.textContent = Notification.permission === 'granted' ? 'Avisos ativos' : 'Ativar avisos';
}
let ultimaChecagem = Date.now() - 15 * 60000;
// lembretes já avisados: no navegador (para não repetir depois de recarregar) e na memória,
// para o aviso funcionar mesmo com o armazenamento do navegador bloqueado ou com dado estragado
let avisadosMem = [];
function lerAvisados() {
  try { const v = JSON.parse(guardado.get('jarvis.avisados') || '[]'); if (Array.isArray(v)) return [...new Set([...v, ...avisadosMem])]; } catch { /* dado estragado */ }
  return [...avisadosMem];
}
async function checarLembretes() {
  try {
    const itens = await api('/lembretes');
    const agora = Date.now();
    const avisados = lerAvisados();
    for (const x of itens) {
      if (x.feito || !x.hora) continue;
      const [y, m, d] = x.data.split('-').map(Number), [hh, mm] = x.hora.split(':').map(Number);
      const quando = new Date(y, m - 1, d, hh, mm).getTime();
      const chave = x.id + '@' + x.data;
      if (quando <= agora && quando > ultimaChecagem - 60000 && !avisados.includes(chave)) {
        avisados.push(chave);
        const texto = `Lembrete: ${x.texto}`;
        if ('Notification' in window && Notification.permission === 'granted') new Notification(CFG.nome || 'Jarvis', { body: texto, icon: 'icon.svg' });
        bolha(CFG.nome || 'Jarvis', texto);
        if (CFG.avisos && !ocupado) falar(`${CFG.personalidade === 'mordomo' ? 'Senhor, ' : ''}${texto}`);
      }
    }
    avisadosMem = avisados.slice(-200);
    guardado.set('jarvis.avisados', JSON.stringify(avisadosMem));
    ultimaChecagem = agora;
  } catch { /* tenta de novo no próximo ciclo */ }
}

// ============================================================
//  SKILLS
// ============================================================
async function carregarSkills() {
  const s = await api('/skills');
  const el = $('#skillsLista');
  el.innerHTML = s.length ? s.map((k) => `<div class="skill" data-id="${esc(k.id)}">
    <div class="top"><span class="dot" style="background:${TIPOS.skill.c}"></span><b>${esc(k.nome)}</b><button class="sw ${k.ativa ? 'on' : ''}" data-acao="sw" title="${k.ativa ? 'Desligar' : 'Ligar'}"></button></div>
    <p>${esc(k.quando || 'Sem gatilho definido')}</p>
    <div class="row" style="margin-top:8px"><button class="btn sm" data-acao="abrir">Editar</button><button class="btn sm" data-acao="mapa">Ver no mapa</button></div></div>`).join('')
    : '<div class="hint">Nenhuma skill ainda.</div>';
  el.onclick = async (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    const id = b.closest('.skill').dataset.id;
    if (b.dataset.acao === 'sw') { await api('/skills/' + enc(id), { method: 'PATCH', body: { ativa: !b.classList.contains('on') } }); carregarSkills(); }
    if (b.dataset.acao === 'abrir') abrirNota(id);
    if (b.dataset.acao === 'mapa') { const n = porId.get('n:' + id); if (n) { escondidos.delete('skill'); focar(n, true); if (isMobile()) app.classList.add('sideclosed'); } }
  };
}
$('#bNovaSkill').onclick = () => { $('#fSkill').hidden = false; $('#fSkill').nome.focus(); };
$('#bCancSkill').onclick = () => { $('#fSkill').hidden = true; };
$('#fSkill').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/skills', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
    e.target.reset(); e.target.hidden = true; toast('Skill criada.'); carregarSkills(); carregarGrafo(true);
  } catch (err) { toast(err.message); }
});

// ============================================================
//  CONFIGURAÇÕES
// ============================================================
let salvarT;
async function salvarConfig(parcial) {
  CFG = await api('/config', { method: 'PUT', body: parcial });
  $('#cfgSalvo').textContent = 'salvo';
  clearTimeout(salvarT); salvarT = setTimeout(() => { $('#cfgSalvo').textContent = ''; }, 1500);
  atualizarHud();
  return CFG;
}
async function carregarConfigView() {
  ESTADO = await api('/estado'); CFG = ESTADO.config;
  // vozes
  const selVoz = $('#cfgVoz');
  if (!selVoz.options.length || selVoz.dataset.carregado !== '1') {
    const vozes = await api('/vozes').catch(() => []);
    selVoz.innerHTML = vozes.map((v) => `<option value="${esc(v.id)}">${esc(v.nome)}</option>`).join('');
    if (!vozes.some((v) => v.id === CFG.voz)) selVoz.insertAdjacentHTML('afterbegin', `<option value="${esc(CFG.voz)}">${esc(CFG.voz)}</option>`);
    selVoz.dataset.carregado = '1';
  }
  // modelos
  const selMod = $('#cfgModelo');
  let modelos = [];
  if (ESTADO.temChave) modelos = await api('/modelos').catch(() => []);
  const base = [{ id: 'gemini-3.5-flash-lite', nome: 'Gemini 3.5 Flash-Lite (mais limite grátis)' }, { id: 'gemini-3.8-flash', nome: 'Gemini 3.8 Flash (mais inteligente)' }];
  const todos = [...base, ...modelos.filter((m) => !base.some((b) => b.id === m.id))];
  if (!todos.some((m) => m.id === CFG.modelo)) todos.unshift({ id: CFG.modelo, nome: CFG.modelo });
  selMod.innerHTML = todos.map((m) => `<option value="${esc(m.id)}">${esc(m.nome)}</option>`).join('');
  // voz da abertura escolhida fora da lista (editada no config.json): aparece mesmo assim
  const selAb = $('#cfgVozAbertura');
  if (![...selAb.options].some((o) => o.value === CFG.vozAbertura)) selAb.insertAdjacentHTML('beforeend', `<option value="${esc(CFG.vozAbertura)}">${esc(CFG.vozAbertura)}</option>`);
  // valores
  $$('[data-cfg]').forEach((el) => {
    const v = CFG[el.dataset.cfg];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
  });
  const filaIA = (ESTADO.ias || []).map((x) => `<b>${esc(x.provedor)}</b> (${esc(x.provedor === 'Gemini' ? CFG.modelo : x.modelo)})`);
  $('#cfgIA').innerHTML = (filaIA.length
    ? `<p>IAs encontradas no .env, na ordem em que o Jarvis tenta: ${filaIA.join(', depois ')}. Se uma falhar, entra a próxima, e o anel mostra qual respondeu.</p>`
    : '<p>Sem chave de IA: o Jarvis só entende comandos simples.</p>')
    + (ESTADO.temGemini ? '' : '<ol><li>Crie uma chave grátis do Gemini em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>.</li><li>Cole no arquivo <code>.env</code> em <code>GEMINI_API_KEY=</code>.</li><li>Reinicie com <code>npm start</code>.</li></ol>');
  const g = ESTADO.google;
  $('#cfgGoogle').innerHTML = g.conectado
    ? `<p>Conectado${g.email ? ' como <b>' + esc(g.email) + '</b>' : ''}. O Jarvis só lê; não envia e-mails nem mexe na agenda.</p><button class="btn sm" id="bGoogleSair">Desconectar</button>`
    : g.configurado
      ? '<p>Tudo pronto para conectar. Você vai entrar na sua conta Google e autorizar só leitura.</p><a class="btn pri sm" href="/api/google/conectar" style="display:inline-block;text-decoration:none">Conectar Gmail e Agenda</a>'
      : `<p>Falta criar a chave do Google (grátis, uma vez só):</p><ol>
          <li>Abra <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">console.cloud.google.com</a> e crie um projeto.</li>
          <li>Ative a <b>Gmail API</b> e a <b>Google Calendar API</b>.</li>
          <li>Em Tela de consentimento OAuth, escolha Externo e adicione seu e-mail como usuário de teste.</li>
          <li>Em Credenciais, crie um ID do cliente OAuth do tipo <b>Aplicativo da Web</b> com o URI de redirecionamento <code>${esc(g.redirectUri)}</code>.</li>
          <li>Cole o ID e a chave secreta no <code>.env</code> (GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET) e reinicie.</li></ol>`;
  const sair = $('#bGoogleSair');
  if (sair) sair.onclick = async () => { await api('/google/desconectar', { method: 'POST', body: {} }); toast('Google desconectado.'); carregarConfigView(); };
  $('#cfgMem').innerHTML = `<p>Suas notas ficam em:</p><code>${esc(ESTADO.memoria)}</code><p style="margin-top:6px">Abra essa pasta no Obsidian como cofre para editar por lá também.</p>`;
}
$$('[data-cfg]').forEach((el) => {
  const evento = el.type === 'range' || el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'change';
  el.addEventListener(evento, async () => {
    const k = el.dataset.cfg;
    const v = el.type === 'checkbox' ? el.checked : el.type === 'range' || el.type === 'number' ? Number(el.value) : el.value;
    await salvarConfig({ [k]: v });
    // o servidor pode corrigir o valor (fora dos limites, ou em branco): o campo mostra o que ficou gravado
    if (el.type === 'checkbox') el.checked = !!CFG[k];
    else if (CFG[k] != null && String(CFG[k]) !== el.value) el.value = CFG[k];
    if (k === 'maosLivres' || k === 'palavraAtivacao') atualizarEscuta();
    if (k === 'globoNoticias' && !CFG.globoNoticias) window.JarvisGlobo?.esconder();
  });
});
$('#bVerAbertura').onclick = () => abrirAbertura();

// ---------- diagnóstico da voz ----------
function mostrarDiagnostico(linhas, extra = '') {
  const box = $('#cfgDiag');
  box.hidden = false;
  box.innerHTML = `<ul>${linhas.map((l) => `<li class="${l.ok === true ? 'ok' : l.ok === false ? 'ruim' : 'aviso'}"><b>${esc(l.titulo)}:</b> ${esc(l.detalhe)}</li>`).join('')}</ul>${extra}`;
}
$('#bDiag').onclick = async () => {
  const b = $('#bDiag'); b.disabled = true; b.textContent = 'Verificando…';
  let permissao = 'prompt';
  try { permissao = (await navigator.permissions.query({ name: 'microphone' })).state; } catch { /* Firefox e Safari não dizem */ }
  // um "ok" curtinho na voz neural, só para medir se ela responde (não toca)
  let vozServidor;
  const t0 = performance.now();
  try { await api('/falar', { method: 'POST', body: { texto: 'ok' } }); vozServidor = { ok: true, ms: Math.round(performance.now() - t0) }; }
  catch (e) { vozServidor = { ok: false, erro: e.message }; }
  const vozes = 'speechSynthesis' in window ? speechSynthesis.getVoices() : [];
  mostrarDiagnostico(window.JarvisComandos.montarDiagnostico({
    reconhecimento: !!SR,
    seguro: window.isSecureContext,
    permissao,
    vozServidor,
    vozesNavegador: vozes.length,
    vozPortugues: vozes.some((v) => v.lang.replace('_', '-').startsWith('pt')),
    respondeFalando: !!CFG.vozAtiva,
    maosLivres: !!CFG.maosLivres,
    escutando: !!rec,
    palavra: CFG.palavraAtivacao || 'jarvis',
    reinicios: diagVoz.reinicios,
    erroEscuta: diagVoz.erroEscuta,
    ultimaVoz: diagVoz.ultimaVoz,
    erroVoz: diagVoz.erroVoz,
    somSaida: ctxSom?.state,
  }));
  b.disabled = false; b.textContent = 'Verificar voz e microfone';
};
// fala por 6 segundos: a barra mostra o volume que chega e o texto mostra o que ele entendeu
$('#bTesteMic').onclick = async () => {
  const b = $('#bTesteMic'), box = $('#cfgDiag');
  if (!navigator.mediaDevices?.getUserMedia) { mostrarDiagnostico([{ ok: false, titulo: 'Microfone', detalhe: 'este endereço não permite microfone. Use http://localhost ou https.' }]); return; }
  b.disabled = true; pararDeFalar(); pausarEscuta();
  box.hidden = false;
  box.innerHTML = '<p>Fale alguma coisa agora…</p><div class="medidor" aria-hidden="true"><i></i></div><p id="micOuviu" class="sub"></p>';
  let stream = null, ac = null, maior = 0, ouviu = '', erro = '';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const an = ac.createAnalyser(); an.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    const fim = Date.now() + 6000;
    let r = null;
    if (SR) {
      r = new SR(); r.lang = 'pt-BR'; r.interimResults = true;
      r.onresult = (e) => { ouviu = [...e.results].map((x) => x[0].transcript).join(' '); const el = $('#micOuviu'); if (el) el.textContent = 'Entendi: ' + ouviu; };
      r.onerror = (e) => { erro = e.error; diagVoz.erroEscuta = e.error; };
      try { r.start(); } catch { r = null; }
    }
    await new Promise((resolve) => {
      const passo = () => {
        an.getFloatTimeDomainData(buf);
        let s = 0; for (const v of buf) s += v * v;
        const nivel = Math.min(1, Math.sqrt(s / buf.length) * 6);
        maior = Math.max(maior, nivel);
        const barra = box.querySelector('.medidor i'); if (barra) barra.style.width = Math.round(nivel * 100) + '%';
        if (Date.now() < fim) requestAnimationFrame(passo); else resolve();
      };
      passo();
    });
    if (r) try { r.stop(); } catch { /* já parou */ }
    await new Promise((ok) => setTimeout(ok, 400));
  } catch (e) {
    erro = e?.name === 'NotAllowedError' ? 'not-allowed' : e?.name === 'NotFoundError' ? 'audio-capture' : (e?.message || 'erro');
  }
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (ac) ac.close().catch(() => {});
  const linhas = [];
  if (erro && !ouviu && maior === 0) linhas.push({ ok: false, titulo: 'Microfone', detalhe: window.JarvisComandos.explicarErroEscuta(erro) });
  else {
    linhas.push(maior > 0.08
      ? { ok: true, titulo: 'Microfone', detalhe: 'o som está chegando' }
      : { ok: false, titulo: 'Microfone', detalhe: 'quase nenhum som chegou. Confira no sistema qual microfone está escolhido e o volume dele.' });
    if (SR) linhas.push(ouviu
      ? { ok: true, titulo: 'Reconhecimento', detalhe: `entendeu "${ouviu.trim()}"` }
      : { ok: false, titulo: 'Reconhecimento', detalhe: erro && erro !== 'no-speech' ? window.JarvisComandos.explicarErroEscuta(erro) : 'não entendeu nenhuma palavra. Fale mais perto do microfone.' });
  }
  mostrarDiagnostico(linhas);
  b.disabled = false; retomarEscuta();
};
$('#bTestarVoz').onclick = () => {
  const ant = CFG.vozAtiva; CFG.vozAtiva = true;
  falar(`Olá${CFG.usuario ? `, ${CFG.usuario}` : ''}. Eu sou o ${CFG.nome}, e esta é a minha voz.`).finally(() => { CFG.vozAtiva = ant; });
};

// ============================================================
//  ABERTURA: botão Iniciar, música própria, sistemas subindo e a fala
// ============================================================
// O navegador só toca som depois de um clique ou toque, por isso tudo começa no botão Iniciar.
// A música não é arquivo: é composta aqui mesmo com a Web Audio (nada de trilha de filme).
function tocarMusicaAbertura() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const t0 = ctx.currentTime + 0.05;
  const master = ctx.createGain();
  master.gain.value = 0.55;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);

  // eco de sala: resposta de impulso feita de ruído que some aos poucos
  const reverb = ctx.createConvolver();
  const dur = 2.8, taxa = ctx.sampleRate, imp = ctx.createBuffer(2, Math.round(dur * taxa), taxa);
  for (let c = 0; c < 2; c++) {
    const d = imp.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  }
  reverb.buffer = imp;
  const molhado = ctx.createGain(); molhado.gain.value = 0.45;
  reverb.connect(molhado).connect(master);

  const hz = (nota) => 440 * Math.pow(2, (nota - 69) / 12); // número MIDI para frequência
  const env = (g, ini, ataque, pico, fim) => {
    g.gain.setValueAtTime(0.0001, ini);
    g.gain.exponentialRampToValueAtTime(pico, ini + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, fim);
  };

  // 1. fundo grave que vai abrindo (ré e lá, osciladores levemente desafinados)
  const filtro = ctx.createBiquadFilter();
  filtro.type = 'lowpass'; filtro.Q.value = 6;
  filtro.frequency.setValueAtTime(180, t0);
  filtro.frequency.exponentialRampToValueAtTime(2400, t0 + 5.2);
  const fundo = ctx.createGain();
  env(fundo, t0, 3, 0.16, t0 + 8.6);
  filtro.connect(fundo); fundo.connect(master); fundo.connect(reverb);
  for (const [nota, desaf] of [[38, -7], [38, 7], [45, -5], [45, 5], [50, 0]]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth'; o.frequency.value = hz(nota); o.detune.value = desaf;
    o.connect(filtro); o.start(t0); o.stop(t0 + 8.8);
  }
  const sub = ctx.createOscillator(), gSub = ctx.createGain();
  sub.frequency.value = hz(26); env(gSub, t0, 2.5, 0.22, t0 + 8);
  sub.connect(gSub).connect(master); sub.start(t0); sub.stop(t0 + 8.2);

  // 2. arpejo de sininhos subindo (ré menor com nona)
  const arpejo = [62, 65, 69, 76, 74, 77, 81, 86, 81, 88, 86, 93];
  arpejo.forEach((nota, i) => {
    const ini = t0 + 0.7 + i * 0.36;
    for (const [tipo, mult, vol] of [['sine', 1, 0.11], ['triangle', 2, 0.03]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = tipo; o.frequency.value = hz(nota) * mult;
      env(g, ini, 0.008, vol, ini + 1.4);
      o.connect(g); g.connect(master); g.connect(reverb);
      o.start(ini); o.stop(ini + 1.5);
    }
  });

  // 3. subida de ruído antes do impacto
  const ruido = ctx.createBuffer(1, taxa * 2, taxa);
  const dr = ruido.getChannelData(0);
  for (let i = 0; i < dr.length; i++) dr[i] = Math.random() * 2 - 1;
  const fonte = ctx.createBufferSource(); fonte.buffer = ruido;
  const banda = ctx.createBiquadFilter(); banda.type = 'bandpass'; banda.Q.value = 1.2;
  banda.frequency.setValueAtTime(400, t0 + 3.8);
  banda.frequency.exponentialRampToValueAtTime(7000, t0 + 5.5);
  const gR = ctx.createGain();
  gR.gain.setValueAtTime(0.0001, t0 + 3.8);
  gR.gain.exponentialRampToValueAtTime(0.09, t0 + 5.45);
  gR.gain.exponentialRampToValueAtTime(0.0001, t0 + 5.7);
  fonte.connect(banda).connect(gR).connect(reverb); gR.connect(master);
  fonte.start(t0 + 3.8); fonte.stop(t0 + 5.8);

  // 4. impacto: acorde de ré maior aberto, batida grave e brilho no alto ("sistemas online")
  const tI = t0 + 5.6;
  const bat = ctx.createOscillator(), gB = ctx.createGain();
  bat.frequency.setValueAtTime(90, tI); bat.frequency.exponentialRampToValueAtTime(38, tI + 0.5);
  env(gB, tI, 0.01, 0.5, tI + 0.9);
  bat.connect(gB).connect(master); bat.start(tI); bat.stop(tI + 1);
  const fAc = ctx.createBiquadFilter(); fAc.type = 'lowpass';
  fAc.frequency.setValueAtTime(4000, tI); fAc.frequency.exponentialRampToValueAtTime(600, tI + 3);
  const gAc = ctx.createGain(); env(gAc, tI, 0.02, 0.12, tI + 3.4);
  fAc.connect(gAc); gAc.connect(master); gAc.connect(reverb);
  for (const nota of [50, 57, 62, 66, 69, 74]) {
    for (const desaf of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = hz(nota); o.detune.value = desaf;
      o.connect(fAc); o.start(tI); o.stop(tI + 3.5);
    }
  }
  for (const nota of [81, 86, 90]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = hz(nota); env(g, tI + 0.05, 0.01, 0.05, tI + 2.6);
    o.connect(g).connect(reverb); o.start(tI); o.stop(tI + 2.7);
  }

  const fechar = setTimeout(() => ctx.close().catch(() => {}), 10000);
  return {
    parar() {
      clearTimeout(fechar);
      const agora = ctx.currentTime;
      master.gain.cancelScheduledValues(agora);
      master.gain.setValueAtTime(master.gain.value, agora);
      master.gain.linearRampToValueAtTime(0, agora + 0.3);
      setTimeout(() => ctx.close().catch(() => {}), 400);
    },
  };
}

/** O que o Jarvis diz ao terminar a abertura. A voz Ryan (britânica) fala inglês; as outras falam português. */
function falaDeAbertura() {
  const escolha = CFG.vozAbertura;
  if (!escolha) return null;
  const h = new Date().getHours();
  const voz = escolha === 'mesma' ? CFG.voz : escolha;
  if (/^en-/.test(voz)) {
    const saud = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    const trat = CFG.personalidade === 'mordomo' ? 'sir' : CFG.usuario;
    return {
      texto: `${saud}${trat ? `, ${trat}` : ''}. All systems are online. I am at your service.`,
      // um pouco mais lenta e grave: calma de mordomo
      opcoes: { forcar: true, voz, velocidade: escolha === 'mesma' ? CFG.velocidade : -6, tom: escolha === 'mesma' ? CFG.tom : -4, lang: 'en-GB' },
    };
  }
  return {
    texto: `${saudacaoAgora()}${CFG.usuario ? `, ${CFG.usuario}` : ''}. Todos os sistemas estão online. ${CFG.personalidade === 'mordomo' ? 'Às suas ordens, senhor.' : 'Pronto para ajudar.'}`,
    opcoes: escolha === 'mesma' ? { forcar: true } : { forcar: true, voz, lang: voz.slice(0, 5) },
  };
}

/** As linhas que aparecem uma a uma, com o que o Jarvis tem de verdade (lidas na hora em que aparecem). */
function linhasDeAbertura() {
  return [
    () => 'Núcleo iniciado',
    () => { const n = nodes.filter((x) => x.nota).length; return n ? `Cérebro: ${qtd(n, 'nota carregada', 'notas carregadas')}` : 'Cérebro carregado'; },
    () => (ESTADO.temChave ? 'Inteligência conectada' : 'Inteligência no modo local'),
    () => (ESTADO.google?.conectado ? 'Gmail e Agenda conectados' : 'Lembretes e contas prontos'),
    () => (CFG.vozAtiva ? 'Voz pronta' : 'Respostas por texto'),
    () => 'Todos os sistemas online',
  ];
}

const ABERTURA_VISTA = 'jarvis-abertura-vista';
function aberturaJaVista() { try { return sessionStorage.getItem(ABERTURA_VISTA) === '1'; } catch { return false; } }

/** Mostra a abertura. A promessa termina quando ela some e a fala acaba (ou quando a pessoa pula). */
function abrirAbertura() {
  return new Promise((resolve) => {
    const el = $('#abertura');
    const timers = [];
    let musica = null, fechada = false;
    el.className = ''; el.hidden = false;
    $('#abNome').textContent = $('#core').textContent || (CFG.nome || 'Jarvis').toUpperCase();
    $('#abSub').textContent = CFG.aberturaMusica || CFG.vozAbertura ? 'Toque em Iniciar para ligar o som e a voz.' : 'Toque em Iniciar.';
    $('#abLog').innerHTML = '';
    $('#bIniciar').hidden = false;
    $('#bIniciar').focus();
    try { sessionStorage.setItem(ABERTURA_VISTA, '1'); } catch { /* aba anônima sem armazenamento */ }

    const fechar = async (fala) => {
      if (fechada) return;
      fechada = true;
      timers.forEach(clearTimeout);
      document.removeEventListener('keydown', tecla, true);
      if (!fala && musica) musica.parar();
      el.classList.add('saindo');
      setTimeout(() => { el.hidden = true; el.className = ''; }, 800);
      if (fala) await falar(fala.texto, fala.opcoes).catch(() => {});
      resolve();
    };
    const tecla = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } };
    document.addEventListener('keydown', tecla, true);
    $('#bPular').onclick = () => fechar();
    $('#bIniciar').onclick = () => {
      $('#bIniciar').hidden = true;
      el.classList.add('rodando');
      $('#bPular').focus();
      $('#abSub').textContent = 'Iniciando os sistemas…';
      if (CFG.aberturaMusica) { try { musica = tocarMusicaAbertura(); } catch { musica = null; } }
      linhasDeAbertura().forEach((linha, i) => timers.push(setTimeout(() => {
        const li = document.createElement('li'); li.textContent = linha(); $('#abLog').append(li);
      }, 450 + i * 900)));
      timers.push(setTimeout(() => { el.classList.add('online'); $('#abSub').textContent = 'Online'; }, 5600));
      timers.push(setTimeout(() => fechar(falaDeAbertura()), 6500));
    };
  });
}

// ============================================================
//  INÍCIO
// ============================================================
async function iniciar() {
  try {
    ESTADO = await api('/estado'); CFG = ESTADO.config;
  } catch { return; }
  atualizarHud();
  if (isMobile()) app.classList.add('sideclosed');
  // a abertura cobre a tela enquanto o mapa carrega por trás
  const abertura = CFG.abertura && !aberturaJaVista() ? abrirAbertura() : null;
  await carregarGrafo();
  const u = new URLSearchParams(location.search);
  if (u.get('google')) { toast(u.get('google'), 5000); history.replaceState(null, '', '/'); abrirView('config', true); }
  bolha(CFG.nome, ESTADO.temChave
    ? `${saudacaoAgora()}${CFG.usuario ? `, ${CFG.usuario}` : ''}. Seu cérebro tem ${qtd(nodes.filter((n) => n.nota).length, 'nota', 'notas')}. Pergunte algo ou diga "bom dia".`
    : `${saudacaoAgora()}${CFG.usuario ? `, ${CFG.usuario}` : ''}. Estou no modo local: entendo "bom dia", "lembre-me de..." e "anota: ...". Coloque a chave grátis do Gemini para conversar de verdade.`);
  atualizarBotaoAvisos();
  checarLembretes();
  setInterval(checarLembretes, 30000);
  // o microfone do mãos livres só liga depois da abertura, para não ouvir a própria fala
  if (abertura) await abertura;
  atualizarEscuta();
}
$$('.tg').forEach((el) => comoBotao(el, 'switch'));
$$('.chips .mode').forEach((el) => comoBotao(el));
$$('#quick .q').forEach((el) => comoBotao(el));
function saudacaoAgora() { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }
iniciar();
