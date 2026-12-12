'use strict';
// ============================================================
//  Jarvis — tela principal (sem frameworks)
// ============================================================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isMobile = () => window.matchMedia('(max-width:820px)').matches;
const pad = (n) => String(n).padStart(2, '0');
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const br = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const enc = (id) => encodeURIComponent(id);

let CFG = {}, ESTADO = {};

// ---------- API ----------
async function api(caminho, opts = {}) {
  const r = await fetch('/api' + caminho, {
    method: opts.method || 'GET',
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  if (r.status === 401) { mostrarPin(); throw new Error('PIN necessário'); }
  const tipo = r.headers.get('content-type') || '';
  const dado = tipo.includes('json') ? await r.json() : await r.blob();
  if (!r.ok) throw new Error(dado.erro || 'Erro ' + r.status);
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
  const r = await fetch('/api/pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
  if (r.ok) { $('#gate').hidden = true; iniciar(); } else $('#pinErro').textContent = 'PIN errado.';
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
  $$('#rail button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  $$('.view').forEach((s) => s.classList.toggle('on', s.dataset.view === v));
  app.classList.toggle('sidewide', v === 'notas' && !$('#editor').hidden);
  if (v === 'hoje') carregarHoje();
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
  nucleo: { n: 'Você', c: '#3ddc97', r: 11 },
  pasta: { n: 'Pastas', c: '#f5c84c', r: 7.5 },
  sistema: { n: 'Listas', c: '#ff9a4d', r: 7 },
  nota: { n: 'Notas', c: '#5ee6a8', r: 4.6 },
  skill: { n: 'Skills', c: '#4ea8ff', r: 5.2 },
  tag: { n: 'Etiquetas', c: '#ff6fae', r: 4 },
  conversa: { n: 'Conversas', c: '#9b8cff', r: 3.6 },
  fantasma: { n: 'Ainda sem nota', c: '#5d6f86', r: 3.2 },
};
const cv = $('#cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
let nodes = [], links = [], porId = new Map();
let cam = { x: 0, y: 0, k: 0.9 }, voo = null;
let foco = null, foco2 = null, caminho = null, alpha = 1, modoFoco = false, pulsos = true;
let rep = 100, dist = 38, mostrarNomes = true;
const escondidos = new Set(['conversa']);

function redimensionar() {
  W = app.clientWidth; H = app.clientHeight; DPR = window.devicePixelRatio || 1;
  cv.width = W * DPR; cv.height = H * DPR;
}
window.addEventListener('resize', redimensionar);
redimensionar();

async function carregarGrafo(manterCamera) {
  const g = await api('/grafo');
  const antigos = porId;
  porId = new Map();
  nodes = g.nodes.map((n) => {
    const a = antigos.get(n.id);
    const novo = { ...n, x: a ? a.x : (Math.random() - 0.5) * 500, y: a ? a.y : (Math.random() - 0.5) * 500, vx: 0, vy: 0, deg: 0, nb: [] };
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
  if (foco) foco = porId.get(foco.id) || null;
  alpha = 1;
  montarFiltro(); montarHubs();
  const notas = nodes.filter((n) => n.nota).length;
  $('#cerebroInfo').textContent = `${notas} notas · ${links.length} ligações`;
  if (!foco) inspetorVazio();
  if (!manterCamera) setTimeout(ajustar, 1300);
}
const visivel = (n) => !escondidos.has(n.tipo);
function passo() {
  if (alpha < 0.003) return;
  const N = nodes.length;
  for (let i = 0; i < N; i++) {
    const a = nodes[i]; if (!visivel(a)) continue;
    for (let j = i + 1; j < N; j++) {
      const b = nodes[j]; if (!visivel(b)) continue;
      const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01;
      if (d2 > 90000) continue;
      const f = (rep * alpha) / d2;
      a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
  }
  for (const l of links) {
    const a = l.s, b = l.t; if (!visivel(a) || !visivel(b)) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    const fator = a.tipo === 'nucleo' || b.tipo === 'nucleo' ? 2.6 : a.tipo === 'pasta' || b.tipo === 'pasta' ? 1.5 : 1;
    const f = ((d - dist * fator) / d) * 0.06 * alpha;
    a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
  }
  for (const n of nodes) {
    if (n.preso) { n.vx = n.vy = 0; continue; }
    n.vx -= n.x * 0.004 * alpha; n.vy -= n.y * 0.004 * alpha;
    n.vx *= 0.82; n.vy *= 0.82; n.x += n.vx; n.y += n.vy;
  }
  alpha *= 0.994;
}
const raio = (n) => TIPOS[n.tipo].r + Math.min(7, Math.sqrt(n.deg) * 0.7);
function aceso(n) { if (caminho) return caminho.has(n); if (!foco) return true; return n === foco || foco.nb.includes(n); }
const t0 = performance.now();
function desenhar(agora) {
  passo();
  const t = (agora - t0) / 1000;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  ctx.translate(W / 2 + cam.x, H / 2 + cam.y); ctx.scale(cam.k, cam.k);
  ctx.lineWidth = 0.8 / cam.k;
  const temFoco = !!(foco || caminho);
  for (const l of links) {
    const a = l.s, b = l.t; if (!visivel(a) || !visivel(b)) continue;
    const on = caminho ? caminho.has(a) && caminho.has(b) : foco ? a === foco || b === foco : true;
    if (!on && modoFoco && temFoco) continue;
    ctx.strokeStyle = on ? (temFoco ? 'rgba(61,220,151,.8)' : 'rgba(70,200,150,.18)') : 'rgba(70,120,170,.05)';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (pulsos && on && (l.ph < 0.22 || temFoco)) {
      const p = (t * 0.35 + l.ph * 7) % 1;
      ctx.fillStyle = 'rgba(180,255,220,.9)';
      ctx.beginPath(); ctx.arc(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p, 1.3 / cam.k + 0.4, 0, 7); ctx.fill();
    }
  }
  for (const n of nodes) {
    if (!visivel(n)) continue;
    const on = aceso(n); if (!on && modoFoco && temFoco) continue;
    const r = raio(n), c = TIPOS[n.tipo].c;
    ctx.globalAlpha = on ? 1 : 0.12;
    const grande = n.tipo === 'nucleo' || n.tipo === 'pasta' || n.tipo === 'sistema';
    if (grande || n === foco) { ctx.fillStyle = c + '33'; ctx.beginPath(); ctx.arc(n.x, n.y, r * 2.3, 0, 7); ctx.fill(); }
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, 7); ctx.fill();
    if (n.tipo === 'fantasma') { ctx.strokeStyle = '#8aa0b8'; ctx.lineWidth = 1 / cam.k; ctx.stroke(); ctx.lineWidth = 0.8 / cam.k; }
    if (n === foco || n === foco2) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6 / cam.k; ctx.beginPath(); ctx.arc(n.x, n.y, r + 3, 0, 7); ctx.stroke(); ctx.lineWidth = 0.8 / cam.k; }
    if ((mostrarNomes && grande) || (temFoco && on) || (cam.k > 1.9 && on)) {
      ctx.fillStyle = '#e7f0fa'; ctx.font = `${grande ? 600 : 500} ${11 / cam.k}px Inter`; ctx.textAlign = 'center';
      ctx.fillText(n.nome, n.x, n.y + r + 12 / cam.k);
    }
  }
  ctx.globalAlpha = 1;
  if (voo) {
    const p = Math.min(1, (agora - voo.t) / 700), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    cam.x = voo.a.x + (voo.b.x - voo.a.x) * e; cam.y = voo.a.y + (voo.b.y - voo.a.y) * e; cam.k = voo.a.k + (voo.b.k - voo.a.k) * e;
    if (p >= 1) voo = null;
  }
  requestAnimationFrame(desenhar);
}
requestAnimationFrame(desenhar);

function areaLivre() {
  const r = app.getBoundingClientRect();
  if (isMobile()) return { x0: 0, x1: r.width, y0: 60, y1: r.height - 230 };
  const side = $('#side'), esq = app.classList.contains('sideclosed') ? $('#rail').getBoundingClientRect().right : side.getBoundingClientRect().right;
  const dir = r.width - ($('#hud').offsetWidth + 40);
  return { x0: esq + 10, x1: dir, y0: 60, y1: r.height - 190 };
}
function voarPara(b) { voo = { t: performance.now(), a: { ...cam }, b }; }
function voarNo(n, k) {
  k = k || Math.max(cam.k, 1.5);
  const a = areaLivre(), cx = (a.x0 + a.x1) / 2 - W / 2, cy = (a.y0 + a.y1) / 2 - H / 2;
  voarPara({ x: cx - n.x * k, y: cy - n.y * k, k });
}
function ajustar() {
  const vs = nodes.filter(visivel); if (!vs.length) return;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const n of vs) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
  const a = areaLivre(), aw = a.x1 - a.x0, ah = a.y1 - a.y0;
  const k = Math.min(2.2, Math.max(0.2, Math.min(aw / (x1 - x0 + 60), ah / (y1 - y0 + 60))));
  const cx = (a.x0 + a.x1) / 2 - W / 2, cy = (a.y0 + a.y1) / 2 - H / 2;
  voarPara({ x: cx - ((x0 + x1) / 2) * k, y: cy - ((y0 + y1) / 2) * k, k });
}

// toque e mouse
const mundo = (px, py) => ({ x: (px - W / 2 - cam.x) / cam.k, y: (py - H / 2 - cam.y) / cam.k });
function pegar(px, py) {
  const w = mundo(px, py); let melhor = null, bd = 1e9;
  for (const n of nodes) {
    if (!visivel(n) || (modoFoco && (foco || caminho) && !aceso(n))) continue;
    const d = Math.hypot(n.x - w.x, n.y - w.y);
    if (d < raio(n) + 6 / cam.k && d < bd) { bd = d; melhor = n; }
  }
  return melhor;
}
let arrasto = null, pinca = null;
const toques = new Map();
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  toques.set(e.pointerId, { x: px, y: py });
  if (toques.size === 2) { const [p1, p2] = [...toques.values()]; pinca = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), k: cam.k }; arrasto = null; return; }
  const n = pegar(px, py);
  arrasto = { n, sx: px, sy: py, cx: cam.x, cy: cam.y, moveu: false, shift: e.shiftKey };
  if (n) n.preso = true;
  cv.classList.add('drag');
});
cv.addEventListener('pointermove', (e) => {
  const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  if (toques.has(e.pointerId)) toques.set(e.pointerId, { x: px, y: py });
  if (pinca && toques.size === 2) { const [p1, p2] = [...toques.values()]; cam.k = Math.min(5, Math.max(0.15, (pinca.k * Math.hypot(p1.x - p2.x, p1.y - p2.y)) / pinca.d)); return; }
  if (!arrasto) return;
  if (Math.hypot(px - arrasto.sx, py - arrasto.sy) > 4) arrasto.moveu = true;
  if (arrasto.n && arrasto.moveu) { const w = mundo(px, py); arrasto.n.x = w.x; arrasto.n.y = w.y; alpha = Math.max(alpha, 0.3); }
  else if (!arrasto.n) { cam.x = arrasto.cx + px - arrasto.sx; cam.y = arrasto.cy + py - arrasto.sy; voo = null; }
});
function soltar(e) {
  toques.delete(e.pointerId); if (toques.size < 2) pinca = null;
  cv.classList.remove('drag');
  if (!arrasto) return;
  const a = arrasto; arrasto = null;
  if (a.n) a.n.preso = false;
  if (!a.moveu) {
    if (a.n) { if (a.shift && foco && a.n !== foco) mostrarCaminho(foco, a.n); else focar(a.n, true); }
    else focar(null);
  }
}
cv.addEventListener('pointerup', soltar);
cv.addEventListener('pointercancel', soltar);
cv.addEventListener('wheel', (e) => {
  e.preventDefault(); voo = null;
  const r = cv.getBoundingClientRect(), px = e.clientX - r.left - W / 2, py = e.clientY - r.top - H / 2;
  const k2 = Math.min(5, Math.max(0.15, cam.k * Math.exp(-e.deltaY * 0.0015)));
  cam.x = px - ((px - cam.x) * k2) / cam.k; cam.y = py - ((py - cam.y) * k2) / cam.k; cam.k = k2;
}, { passive: false });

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
    (n.nota ? '<div class="prev" id="inspPrev">…</div><button class="btn sm" id="inspAbrir">Abrir nota</button>' : n.tipo === 'fantasma' ? '<div class="hint">Essa ligação aponta para uma nota que ainda não existe.</div><button class="btn sm" id="inspCriar">Criar a nota</button>' : '') +
    `<div class="rel">${n.nb.slice(0, 14).map((x) => `<span data-id="${esc(x.id)}">${esc(x.nome)}</span>`).join('')}</div>`;
  if (n.nota) {
    api('/notas/' + enc(n.nota)).then((r) => { const p = $('#inspPrev'); if (p && foco === n) p.textContent = r.conteudo.replace(/^---[\s\S]*?---\s*/, '').slice(0, 700); }).catch(() => {});
    $('#inspAbrir').onclick = () => abrirNota(n.nota);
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
  insp.innerHTML = `<b>Caminho</b><br><span class="tag" style="background:#3ddc9722;color:#3ddc97">${nomes.length - 1} passos</span><br>${nomes.map(esc).join(' → ')}`;
}
function acharNoPorNome(nome) {
  if (!nome) return null;
  const alvo = nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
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
  const el = $('#fls'); el.innerHTML = '';
  for (const k in TIPOS) {
    const c = nodes.filter((n) => n.tipo === k).length; if (!c) continue;
    const d = document.createElement('div'); d.className = 'fl' + (escondidos.has(k) ? ' off' : '');
    d.innerHTML = `<i style="background:${TIPOS[k].c}"></i>${TIPOS[k].n}<em>${c}</em>`;
    d.onclick = () => { if (k === 'nucleo') return; escondidos.has(k) ? escondidos.delete(k) : escondidos.add(k); d.classList.toggle('off'); sincronizarExibicao(); alpha = Math.max(alpha, 0.5); if (foco && !visivel(foco)) focar(null); };
    el.appendChild(d);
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
$('#bShake').onclick = () => { for (const n of nodes) { n.x += (Math.random() - 0.5) * 220; n.y += (Math.random() - 0.5) * 220; } alpha = 1; setTimeout(ajustar, 1300); };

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
$$('.mode').forEach((m) => m.addEventListener('click', () => {
  $$('.mode').forEach((x) => x.classList.remove('on')); m.classList.add('on');
  app.classList.remove('m-anel', 'm-onda', 'm-nucleo'); app.classList.add('m-' + m.dataset.m);
  localStorage.setItem('jarvis.modo', m.dataset.m);
}));
const modoSalvo = localStorage.getItem('jarvis.modo');
if (modoSalvo) $(`.mode[data-m="${modoSalvo}"]`)?.click();
function marcarTg(chave, on) { const g = $(`.tg[data-t="${chave}"]`); if (g) { g.classList.toggle('on', on); g.querySelector('em').textContent = on ? 'on' : 'off'; } }
$$('.tg').forEach((g) => g.addEventListener('click', async () => {
  const chave = g.dataset.t, on = !g.classList.contains('on');
  marcarTg(chave, on);
  if (chave === 'foco') modoFoco = on;
  else if (chave === 'pulsos') pulsos = on;
  else { await salvarConfig({ [chave]: on }); if (chave === 'maosLivres') atualizarEscuta(); }
}));
function atualizarHud() {
  marcarTg('maosLivres', !!CFG.maosLivres); marcarTg('vozAtiva', !!CFG.vozAtiva);
  $('#mdChip').textContent = '◆ ' + (ESTADO.temChave ? CFG.modelo.toUpperCase() : 'MODO LOCAL');
  $('#mdChip').title = ESTADO.temChave ? 'Modelo do Gemini' : 'Sem chave do Gemini: só comandos simples';
  $('#core').textContent = (CFG.nome || 'Jarvis').toUpperCase().split('').join('.') + '.';
  if ($('#core').textContent.length > 16) $('#core').textContent = (CFG.nome || 'Jarvis').toUpperCase();
  estado(null);
}

// ============================================================
//  VOZ: falar e ouvir
// ============================================================
let audioAtual = null, falando = false;
async function falar(texto) {
  if (!CFG.vozAtiva || !texto) return;
  pararDeFalar();
  falando = true; estado('falando', 'falando…');
  try {
    const blob = await api('/falar', { method: 'POST', body: { texto } });
    const url = URL.createObjectURL(blob);
    audioAtual = new Audio(url);
    await new Promise((resolve) => {
      audioAtual.onended = audioAtual.onerror = audioAtual.onpause = resolve;
      audioAtual.play().catch(resolve);
    });
    URL.revokeObjectURL(url);
  } catch {
    await falarNoNavegador(texto); // sem internet ou voz fora do ar: usa a voz do próprio navegador
  }
  audioAtual = null; falando = false; estado(null);
}
function falarNoNavegador(texto) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    const u = new SpeechSynthesisUtterance(texto.replace(/[*_#`]/g, ''));
    u.lang = 'pt-BR';
    const v = speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-').startsWith('pt-BR'));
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
$('#bStop').onclick = () => { pararDeFalar(); estado(null); };

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let escutaAtiva = false, rec = null, recUnico = null, esperandoComando = 0;
const normaliza = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// microfone: um pedido por vez
$('#bMic').addEventListener('click', () => {
  if (!SR) { toast('Este navegador não tem reconhecimento de voz. Use o Chrome ou o Edge.'); return; }
  if (recUnico) { recUnico.stop(); return; }
  pararDeFalar();
  pausarEscuta();
  recUnico = new SR(); recUnico.lang = 'pt-BR'; recUnico.interimResults = true; recUnico.maxAlternatives = 1;
  $('#bMic').classList.add('on'); estado('ouvindo', 'ouvindo você…');
  let final = '';
  recUnico.onresult = (e) => {
    let parcial = '';
    for (const r of e.results) { if (r.isFinal) final = r[0].transcript; else parcial += r[0].transcript; }
    $('#ask').value = final || parcial;
  };
  recUnico.onerror = (e) => { if (e.error === 'not-allowed') toast('Permita o microfone no navegador. No celular pela rede, o microfone não funciona sem https.'); };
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
      const comando = dito.slice(i + palavra.length).replace(/^[\s,.!?]+/, '').trim();
      if (comando.length > 2) perguntar(comando);
      else { esperandoComando = Date.now() + 8000; estado('ouvindo', 'pode falar…'); }
    } else if (esperandoComando > Date.now() && !falando) {
      esperandoComando = 0; perguntar(dito);
    }
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('Sem permissão de microfone. Mãos livres desligado.'); salvarConfig({ maosLivres: false }); marcarTg('maosLivres', false); pararEscuta(); }
  };
  rec.onend = () => { const r = rec; rec = null; if (escutaAtiva && r && !r._pausado) setTimeout(iniciarEscuta, 400); };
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
function bolha(quem, texto, classe) {
  const b = $('#bubble'); b.className = 'panel' + (classe ? ' ' + classe : '');
  b.innerHTML = `<small>${esc(quem)}</small><span id="bubbleTxt"></span>`;
  $('#bubbleTxt').textContent = texto;
}
function digitar(texto) {
  return new Promise((resolve) => {
    bolha(CFG.nome || 'Jarvis', '');
    const el = $('#bubbleTxt'); let i = 0;
    const passoT = Math.max(6, Math.min(18, 2200 / texto.length));
    const iv = setInterval(() => { i += 2; el.textContent = texto.slice(0, i); if (i >= texto.length) { clearInterval(iv); resolve(); } }, passoT);
  });
}
async function perguntar(texto) {
  texto = String(texto || '').trim();
  if (!texto || ocupado) return;
  ocupado = true; pararDeFalar();
  bolha('Você', texto, 'me');
  estado('pensando', 'consultando as notas…');
  try {
    const r = await api('/chat', { method: 'POST', body: { mensagem: texto, historico } });
    historico.push({ quem: 'eu', texto }, { quem: 'jarvis', texto: r.texto });
    while (historico.length > 20) historico.shift();
    await depoisDaResposta(r);
  } catch (e) {
    bolha(CFG.nome || 'Jarvis', e.message, 'err'); estado(null);
  }
  ocupado = false;
}
async function depoisDaResposta(r) {
  if (r.acoes?.includes('notas')) await carregarGrafo(true);
  if (r.acoes?.includes('lembretes') && viewAtual === 'lembretes') carregarLembretes();
  if (r.acoes?.includes('contas') && viewAtual === 'contas') carregarContas();
  if (r.acoes?.length && viewAtual === 'hoje') carregarHoje();
  const n = acharNoPorNome(r.nota);
  if (n) { escondidos.delete(n.tipo); focar(n, true); estado('falando', 'lendo a nota ' + n.nome + '…'); }
  const fala = falar(r.texto);
  await digitar(r.texto);
  await fala;
  estado(null);
}
const ask = $('#ask');
ask.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const v = ask.value; ask.value = ''; perguntar(v); } });
$('#bSend').onclick = () => { const v = ask.value; ask.value = ''; perguntar(v); };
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
        : h.emails?.itens?.length ? h.emails.itens.map((m) => `<div class="ln"><span><b style="font-family:Inter;color:#e7f0fa;font-size:12.5px">${esc(m.de)}</b><br><small class="sub">${esc(m.assunto)}</small></span></div>`).join('')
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
  return `<div class="item ${x.feito ? 'feito' : cls}" data-id="${x.id}">
    <button class="ck ${x.feito ? 'on' : ''}" data-acao="ok" title="${x.feito ? 'Desmarcar' : tipo === 'contas' ? 'Marcar como paga' : 'Concluir'}"></button>
    <div class="tx">${titulo}${pill}<small>${quando}${rep ? ' · ' + rep : ''}</small></div>
    <button class="x" data-acao="del" title="Apagar">×</button></div>`;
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
async function checarLembretes() {
  try {
    const itens = await api('/lembretes');
    const agora = Date.now();
    const avisados = JSON.parse(localStorage.getItem('jarvis.avisados') || '[]');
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
    localStorage.setItem('jarvis.avisados', JSON.stringify(avisados.slice(-200)));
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
  // valores
  $$('[data-cfg]').forEach((el) => {
    const v = CFG[el.dataset.cfg];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
  });
  $('#cfgIA').innerHTML = ESTADO.temChave
    ? '<p>Chave do Gemini encontrada. O Jarvis conversa com IA.</p>'
    : '<p>Sem chave do Gemini: o Jarvis só entende comandos simples.</p><ol><li>Crie uma chave grátis em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>.</li><li>Cole no arquivo <code>.env</code> em <code>GEMINI_API_KEY=</code>.</li><li>Reinicie com <code>npm start</code>.</li></ol>';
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
    if (k === 'maosLivres' || k === 'palavraAtivacao') atualizarEscuta();
  });
});
$('#bTestarVoz').onclick = () => {
  const ant = CFG.vozAtiva; CFG.vozAtiva = true;
  falar(`Olá, ${CFG.usuario}. Eu sou o ${CFG.nome}, e esta é a minha voz.`).finally(() => { CFG.vozAtiva = ant; });
};

// ============================================================
//  INÍCIO
// ============================================================
async function iniciar() {
  try {
    ESTADO = await api('/estado'); CFG = ESTADO.config;
  } catch { return; }
  atualizarHud();
  if (isMobile()) app.classList.add('sideclosed');
  await carregarGrafo();
  const u = new URLSearchParams(location.search);
  if (u.get('google')) { toast(u.get('google'), 5000); history.replaceState(null, '', '/'); abrirView('config', true); }
  bolha(CFG.nome, ESTADO.temChave
    ? `${saudacaoAgora()}, ${CFG.usuario}. Seu cérebro tem ${nodes.filter((n) => n.nota).length} notas. Pergunte algo ou diga "bom dia".`
    : `${saudacaoAgora()}, ${CFG.usuario}. Estou no modo local: entendo "bom dia", "lembre-me de..." e "anota: ...". Coloque a chave grátis do Gemini para conversar de verdade.`);
  atualizarEscuta();
  atualizarBotaoAvisos();
  checarLembretes();
  setInterval(checarLembretes, 30000);
}
function saudacaoAgora() { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }
iniciar();
