'use strict';
// ============================================================
//  Jarvis — globo das notícias: um globo de pontos que gira até o lugar de cada notícia
//  enquanto o Jarvis lê. Canvas 2D, sem biblioteca. As contas ficam em JarvisGlobo.contas,
//  para os testes rodarem no Node.
//  Terra: máscara de 2 em 2 graus feita a partir do Natural Earth (domínio público).
// ============================================================
(function () {
  const MASCARA = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAfAP8DAAAAAAAAAAAAAAAAAAAAAADo//z//wcAAAAAAAACAAAAAAAAAAAAhvvw//8PAPABAAAAwAMAAAAAAAAAwADkw////wEABAAAAABgAAAAAAAAAADAUT8A/v8PAAAAAAwA/j8AuAEAAAAAcBHtDcD/fwAAAAAwAPz/fwMAABCAAQD5w/wD8P8FAAAMAIL7//////9/AP//////////////B/D/SAAAAAAAQID//////////////x8AKAAEAAAAAAAA8///////////////YCgAAAAAAAAAAADw/////wEs4AEAAHz+////////////gL////8HeAAcAADg5///////////9ADgAf7/f4AnAAAAAH78////////H0QAAAiA//8f8AcAAIBB4////////38ADwAQAOD//5//AQAAHAT/////////A3AAAAAA/v//+T8AAGDz//////////8DAQAAAMD/////AwAAsP//////////LwAAAAAA6P///2IAAAD+//////////8CAAAAAAD///8/CAAA4P//////////JwAAAAAA8P///wYAAAD+/unz/////z8AAAAAAAD///8HAAAA/pgPPP//////MQAAAAAA8P//PwAAAMBD9v7n/////wcBAAAAAAD///8AAAAAPkD7f/7///8hEAAAAAAA4P//DwAAAIDhAv/n////f8YAAAAAAAD8//8AAAAA+AdE//////8jDwAAAAAAgP//AwAAAMD/APD/////PxgAAAAAAADw/x8AAAAA/n/v//////8HAAAAAAAAAPwDAgAAAOD////7////fwAAAAAAAACgHyAAAACA//9/f/7///8DAAAAAAAAAPQBAAAAAPj//+cv+P//PwAAAAAAAAAAHjAAAADA/////g/+//8EAAAAAAAAAOBhCAAAAP7//99/4D//AAAAAAAAAAAAPAMEAADA////+Qf84BcAAAAAAAAAAAA/AAAAAPz//58fgAf+QAAAAAAAAAAAAA8AAADg////ewA4gA8EAAAAAAAAAADAAAAAAPz//38BgAP4QQAAAAAAAAAAAAgPAADA////zwAwgAwQAAAAAAAAAAAA9Q8AAPj///8HAAVIAAAAAAAAAAAAAID/AQAA////fwBAAAAQAAAAAAAAAAAA+P8AAGDh//8DAAA0GAAAAAAAAAAAAID/HwAAAPj/HwAAgMIBAAAAAAAAAAAA/P8BAACA//8AAAAYXgAAAAAAAAAAAMD/fwAAAPz/BwAAAOOBAQAAAAAAAAAA/P8/AACA/z8AAABgbtQBAAAAAAAAAOD//w8AAPD/AwAAAAQIeAAAAAAAAAAA/P//AQAA/z8AAACAA4APAQAAAAAAAID//w8AAPD/AwAAAAARsEAAAAAAAAAA+P9/AAAA/j8AAAAAAAAAAAAAAAAAAAD//wcAAPD/QwAAAACAIwAAAAAAAAAA8P9/AAAA/z8EAAAAAD8GIAAAAAAAAAD8/wMAAPD/cQAAAAD4ZwAAAAAAAAAAgP8/AAAA/w8HAAAAgP8HAAAAAAAAAAD4/wMAAOD/MAAAAAD//wEBAAAAAAAAgP8PAAAA/g8DAAAA+P8fAAAAAAAAAAD4PwAAAOB/EAAAAID//wMAAAAAAAAAgP8DAAAA/AMAAAAA+P9/AAAAAAAAAAD8HwAAAMA/AAAAAID//wcAAAAAAAAAwP8BAAAA+AEAAAAA8P9/AAAAAAAAAAD8DwAAAIAPAAAAAAAP/gMAAAAAAAAAwB8AAAAAAAAAAAAAEIAfAAEAAAAAAAD+AwAAAAAAAAAAAAAA8AEgAAAAAAAA4AcAAAAAAAAAAAAAAAAAAAYAAAAAAABeAAAAAAAAAAAAAAAAwAAwAAAAAAAAwAMAAAAAAAAAAAAAAAAIgAEAAAAAAAAeAAAAAAAAAAAAAAAAAAAMAAAAAAAA4AEAAAAAAAAAAAAAAAAAAAAAAAAAAAAPAAAAAAAAAAABAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAB4AEDwn/8HAAAAAAAAAAAwAAAAAACA/P/h/////w8AAAAAAAAAwAcAAAD4////z///////PwAAAAAAHALwAACA//////////////8HAADw/y///wMAAP7/////////////HwAA+P///38AAID///////////////8AAPL/////BwAO////////////////DwAA8P////8HEPD//////////////z8AAOD/////////////////////////HwDgPwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const PASSO = 2, COLS = 360 / PASSO, LINS = 180 / PASSO;
  const RAD = Math.PI / 180;

  // ---------- contas (sem tela) ----------
  function decodificar(b64) {
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const bits = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bits[i] = bin.charCodeAt(i);
    return bits;
  }
  const BITS = decodificar(MASCARA);
  /** Se o ponto (latitude, longitude) cai em terra, pela máscara de 2 graus. */
  function ehTerra(lat, lon) {
    const r = Math.min(LINS - 1, Math.max(0, Math.floor((90 - lat) / PASSO)));
    const c = Math.min(COLS - 1, Math.max(0, Math.floor((((lon + 180) % 360) + 360) % 360 / PASSO)));
    const k = r * COLS + c;
    return ((BITS[k >> 3] >> (k & 7)) & 1) === 1;
  }
  /** Os pontos de terra do globo, como [lat, lon, lat, lon, ...]. */
  function pontosDeTerra() {
    const out = [];
    for (let r = 0; r < LINS; r++) {
      for (let c = 0; c < COLS; c++) {
        const k = r * COLS + c;
        if ((BITS[k >> 3] >> (k & 7)) & 1) out.push(90 - (r + 0.5) * PASSO, -180 + (c + 0.5) * PASSO);
      }
    }
    return out;
  }
  /**
   * Projeção ortográfica: onde o ponto aparece num globo de raio 1 visto de cima de (cLat, cLon).
   * x para a direita, y para cima, z > 0 quando está do lado de cá.
   */
  function projetar(lat, lon, cLat, cLon) {
    const f = lat * RAD, l = (lon - cLon) * RAD, f0 = cLat * RAD;
    const cf = Math.cos(f), cl = Math.cos(l);
    return {
      x: cf * Math.sin(l),
      y: Math.cos(f0) * Math.sin(f) - Math.sin(f0) * cf * cl,
      z: Math.sin(f0) * Math.sin(f) + Math.cos(f0) * cf * cl,
    };
  }
  /** Diferença de longitude pelo caminho mais curto (de -180 a 180). */
  const difLon = (de, para) => ((((para - de) % 360) + 540) % 360) - 180;
  /** Meio do caminho entre dois centros, com t de 0 a 1 e saída suave. */
  function interpolar(de, para, t) {
    const e = t >= 1 ? 1 : 1 - Math.pow(1 - Math.max(0, t), 3);
    return { lat: de.lat + (para.lat - de.lat) * e, lon: de.lon + difLon(de.lon, para.lon) * e };
  }
  /** Para onde olhar: a notícia fica um pouco acima do centro, e os polos não viram de cabeça para baixo. */
  const centroPara = (l) => ({ lat: Math.max(-60, Math.min(60, l.lat - 8)), lon: l.lon });

  const contas = { decodificar, ehTerra, pontosDeTerra, projetar, difLon, interpolar, centroPara, PASSO };

  // ---------- tela ----------
  let painel = null, cv = null, ctx = null, rotulo = null, terra = null;
  let itens = [], atual = -1, centro = { lat: -10, lon: -50 }, de = null, para = null, t0 = 0, quadro = 0, ultimo = 0;
  const DURACAO = 1400;
  const cor = (nome, padrao) => (getComputedStyle(document.documentElement).getPropertyValue(nome).trim() || padrao);

  function montar() {
    if (painel) return true;
    painel = document.getElementById('globo');
    if (!painel) return false;
    cv = painel.querySelector('canvas');
    rotulo = painel.querySelector('.globoRot');
    ctx = cv.getContext('2d');
    terra = pontosDeTerra();
    const fechar = painel.querySelector('.x');
    if (fechar) fechar.onclick = esconder;
    return !!ctx;
  }
  function tamanho() {
    const r = cv.getBoundingClientRect(), pr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * pr)), h = Math.max(1, Math.round(r.height * pr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return { w, h, pr };
  }
  function desenhar(agora) {
    const { w, h, pr } = tamanho();
    const R = Math.min(w, h) * 0.44, cx = w / 2, cy = h / 2;
    const acc = cor('--acc-rgb', '61,220,151'), det = cor('--det-rgb', '124,196,255');
    ctx.clearRect(0, 0, w, h);
    // esfera
    const g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
    g.addColorStop(0, `rgba(${acc},.16)`); g.addColorStop(1, 'rgba(4,10,18,.85)');
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 1 * pr; ctx.strokeStyle = `rgba(${acc},.45)`; ctx.stroke();
    // paralelos e meridianos a cada 30 graus
    ctx.strokeStyle = `rgba(${acc},.10)`; ctx.lineWidth = 0.8 * pr;
    const linha = (pontos) => {
      ctx.beginPath(); let fora = true;
      for (const [la, lo] of pontos) {
        const p = projetar(la, lo, centro.lat, centro.lon);
        if (p.z <= 0) { fora = true; continue; }
        const x = cx + p.x * R, y = cy - p.y * R;
        if (fora) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        fora = false;
      }
      ctx.stroke();
    };
    for (let la = -60; la <= 60; la += 30) linha(Array.from({ length: 73 }, (_, i) => [la, -180 + i * 5]));
    for (let lo = -180; lo < 180; lo += 30) linha(Array.from({ length: 37 }, (_, i) => [-90 + i * 5, lo]));
    // terra em pontos, mais fortes de frente
    const tam = Math.max(1.2, R / 95);
    for (let i = 0; i < terra.length; i += 2) {
      const p = projetar(terra[i], terra[i + 1], centro.lat, centro.lon);
      if (p.z <= 0.02) continue;
      ctx.fillStyle = `rgba(${acc},${(0.25 + 0.65 * p.z).toFixed(2)})`;
      ctx.fillRect(cx + p.x * R - tam / 2, cy - p.y * R - tam / 2, tam, tam);
    }
    // os lugares das notícias; o da notícia que está sendo lida pulsa
    itens.forEach((it, i) => {
      if (!it.lugar) return;
      const p = projetar(it.lugar.lat, it.lugar.lon, centro.lat, centro.lon);
      if (p.z <= 0) return;
      const x = cx + p.x * R, y = cy - p.y * R;
      if (i === atual) {
        const fase = ((agora % 1600) / 1600);
        ctx.beginPath(); ctx.arc(x, y, (5 + fase * 14) * pr, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${det},${(0.9 * (1 - fase)).toFixed(2)})`; ctx.lineWidth = 1.6 * pr; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 4.2 * pr, 0, Math.PI * 2); ctx.fillStyle = `rgb(${det})`; ctx.fill();
        ctx.font = `600 ${10.5 * pr}px Inter, system-ui, sans-serif`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), x, y - 9 * pr);
      } else {
        ctx.beginPath(); ctx.arc(x, y, 2.6 * pr, 0, Math.PI * 2); ctx.fillStyle = `rgba(${det},.75)`; ctx.fill();
      }
    });
  }
  function passo(agora) {
    quadro = 0;
    if (!painel || painel.hidden) return;
    if (para) {
      const t = (agora - t0) / DURACAO;
      centro = interpolar(de, para, t);
      if (t >= 1) { centro = { ...para }; para = null; }
    } else if (ultimo) {
      centro.lon = (centro.lon + (agora - ultimo) * 0.004 + 540) % 360 - 180; // gira devagar enquanto espera
    }
    ultimo = agora;
    desenhar(agora);
    quadro = requestAnimationFrame(passo);
  }
  function animar() { if (!quadro) quadro = requestAnimationFrame(passo); }

  /** Abre o globo com as notícias (cada uma pode ter { lugar: { nome, lat, lon } }). */
  function mostrar(lista) {
    if (!montar()) return false;
    itens = Array.isArray(lista) ? lista : [];
    atual = -1; para = null; ultimo = 0;
    const primeiro = itens.find((it) => it.lugar);
    if (primeiro) centro = centroPara(primeiro.lugar);
    rotulo.textContent = itens.some((it) => it.lugar) ? 'Notícias pelo mundo' : 'Sem lugar nas notícias';
    painel.hidden = false;
    animar();
    return true;
  }
  /** Gira até a notícia i (0 em diante) e escreve o nome do lugar embaixo. */
  function irPara(i) {
    if (!painel || painel.hidden || !itens[i]) return;
    atual = i;
    const l = itens[i].lugar;
    rotulo.textContent = l ? `${i + 1} · ${l.nome}` : `${i + 1} · lugar não citado`;
    if (l) { de = { ...centro }; para = centroPara(l); t0 = performance.now(); }
    animar();
  }
  function esconder() {
    if (!painel) return;
    painel.hidden = true; atual = -1; para = null;
    if (quadro) { cancelAnimationFrame(quadro); quadro = 0; }
  }
  const visivel = () => !!painel && !painel.hidden;

  const api = { contas, mostrar, irPara, esconder, visivel };
  if (typeof window !== 'undefined') window.JarvisGlobo = api;
  if (typeof globalThis !== 'undefined') globalThis.JarvisGlobo = api;
})();
