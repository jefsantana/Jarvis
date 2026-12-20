'use strict';
// ============================================================
//  Jarvis — falas curtas e comandos da tela (sem depender da página,
//  para os testes rodarem no Node). app.js usa window.JarvisComandos.
// ============================================================
(function () {
  /**
   * Frases ditas enquanto o Jarvis trabalha, para o silêncio não parecer travamento.
   * Uma frase só, curta, no tom da personalidade. Nada de "agora mesmo!" nem exclamação.
   */
  const ESPERA = {
    pensar: {
      mordomo: ['Um momento, senhor.', 'Consultando as notas.', 'Verificando.', 'Só um instante.', 'Deixe-me ver, senhor.'],
      amigo: ['Peraí, já vejo.', 'Só um segundo.', 'Deixa eu ver.', 'Já te falo.'],
      objetivo: ['Um momento.', 'Consultando.', 'Verificando.'],
    },
    nota: {
      mordomo: ['Lendo a nota, senhor.', 'Consultando a nota.', 'Um momento, estou lendo.'],
      amigo: ['Deixa eu ler a nota.', 'Lendo aqui.'],
      objetivo: ['Lendo a nota.', 'Consultando a nota.'],
    },
    web: {
      mordomo: ['Pesquisando, senhor.', 'Buscando na internet.', 'Consultando as fontes.'],
      amigo: ['Vou dar uma olhada na internet.', 'Pesquisando aqui.'],
      objetivo: ['Pesquisando.', 'Buscando as fontes.'],
    },
    noticias: {
      mordomo: ['Lendo as manchetes, senhor.', 'Um momento, vejo as notícias.', 'Consultando os jornais.'],
      amigo: ['Deixa eu ver as notícias.', 'Vou dar uma olhada nas manchetes.'],
      objetivo: ['Lendo as manchetes.', 'Buscando as notícias.'],
    },
    falatorio: {
      mordomo: ['Vendo o que estão dizendo, senhor.', 'Consultando as conversas.', 'Um momento, leio os comentários.'],
      amigo: ['Deixa eu ver o que o pessoal tá falando.', 'Vou dar uma olhada nas conversas.'],
      objetivo: ['Lendo as conversas.', 'Consultando as fontes.'],
    },
    video: {
      mordomo: ['Assistindo ao vídeo, senhor. Pode levar alguns minutos.'],
      amigo: ['Vou assistir aqui, pode levar uns minutinhos.'],
      objetivo: ['Assistindo. Pode levar alguns minutos.'],
    },
  };

  /** Escolhe uma frase de espera sem repetir a última dita. */
  function fraseDeEspera(tipo, personalidade, ultima = '', sorteio = Math.random) {
    const grupo = ESPERA[tipo] || ESPERA.pensar;
    const lista = grupo[personalidade] || grupo.mordomo;
    const opcoes = lista.length > 1 ? lista.filter((f) => f !== ultima) : lista;
    return opcoes[Math.min(opcoes.length - 1, Math.floor(sorteio() * opcoes.length))];
  }

  // ---------- comandos da tela, ditos ou digitados ----------
  // "mude para o tema oceano", "ligue o holograma", "desliga os pulsos"...
  // Resolvidos aqui mesmo, sem gastar a IA, e só quando a frase é curta e começa pelo pedido,
  // para "como ligo o holograma do carro?" continuar indo para a IA.
  const TEMAS_FALADOS = { padrao: 'padrao', verde: 'padrao', oceano: 'oceano', aurora: 'aurora', lagoa: 'lagoa' };
  const NOME_TEMA = { padrao: 'Padrão', oceano: 'Oceano', aurora: 'Aurora', lagoa: 'Lagoa' };
  // chave do interruptor, nome falado e terminação de "ligad-": o, a, os
  const ALVOS = [
    { re: /\bholo(grama)?\b/, chave: 'holo', nome: 'Holograma', fim: 'o' },
    { re: /\breflexos?\b|\bbrilho\b/, chave: 'reflexos', nome: 'Reflexos', fim: 'os' },
    { re: /\b(modo )?foco\b/, chave: 'focoTela', nome: 'Modo foco', fim: 'o' },
    { re: /\bcamera\b/, chave: 'camera', nome: 'Câmera', fim: 'a' },
    { re: /\bpulsos?\b/, chave: 'pulsos', nome: 'Pulsos', fim: 'os' },
    { re: /\bisolar\b/, chave: 'foco', nome: 'Isolar', fim: 'o' },
    { re: /\bmaos livres\b/, chave: 'maosLivres', nome: 'Mãos livres', fim: 'o' },
    { re: /\bglobo( das noticias)?\b/, chave: 'globoNoticias', nome: 'Globo das notícias', fim: 'o' },
    { re: /^(a )?(sua )?voz\b|\bresposta falada\b/, chave: 'vozAtiva', nome: 'Voz', fim: 'a' },
  ];
  const LIGAR = /^(liga|ligue|ligar|ativa|ative|ativar|acende|acenda|acender|abre|abra|abrir|mostra|mostre|mostrar|entra|entre|entrar|bota|bote|coloca|coloque|poe|ponha)\b/;
  const DESLIGAR = /^(desliga|desligue|desligar|desativa|desative|desativar|apaga|apague|apagar|fecha|feche|fechar|esconde|esconda|esconder|tira|tire|tirar|sai|saia|sair)\b/;
  const MUDAR = /^(muda|mude|mudar|troca|troque|trocar|usa|use|usar|coloca|coloque|colocar|bota|bote|poe|ponha|deixa|deixe|aplica|aplique|ativa|ative|liga|ligue)\b/;

  const normalizar = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[,.;:!]+/g, ' ').replace(/\s+/g, ' ').trim();

  /** Entende um comando da tela. Devolve { tipo: 'tema', tema } ou { tipo: 'modo', chave, ligar, nome, fim }, ou null. */
  function comandoDeTela(texto, palavraAtivacao = 'jarvis') {
    if (/\?/.test(String(texto))) return null; // pergunta vai para a IA
    let t = normalizar(texto);
    const nome = normalizar(palavraAtivacao);
    t = t.replace(/^(ei |hey |ok )?/, '');
    if (nome && t.startsWith(nome + ' ')) t = t.slice(nome.length + 1);
    t = t.replace(/^(por favor |pode |voce pode |quero que voce |quero )/, '').replace(/ por favor$/, '').trim();
    if (!t || t.split(' ').length > 8) return null;

    // tema: "mude para o tema oceano", "tema aurora", "coloca o tema verde"
    const tema = t.match(/\btema (padrao|verde|oceano|aurora|lagoa)\b/) || (MUDAR.test(t) && t.match(/\b(?:para|pro|pra|no|o) (oceano|aurora|lagoa)\b/));
    if (tema && (MUDAR.test(t) || /^tema /.test(t))) return { tipo: 'tema', tema: TEMAS_FALADOS[tema[1]] };

    const ligar = LIGAR.test(t), desligar = DESLIGAR.test(t);
    if (!ligar && !desligar) return null;
    const resto = t.replace(LIGAR, '').replace(DESLIGAR, '').replace(/^ (o|a|os|as|do|da|no|na|de)\b/, '').trim();
    // o alvo tem que ser a frase inteira: "liga o foco no trabalho amanhã" não é o modo foco
    for (const a of ALVOS) {
      if (new RegExp(`^(?:modo )?(?:${a.re.source})$`).test(resto)) return { tipo: 'modo', chave: a.chave, ligar: !desligar, nome: a.nome, fim: a.fim };
    }
    return null;
  }

  /** A resposta curta do Jarvis depois de cumprir o comando. */
  function confirmacaoDeTela(cmd, personalidade) {
    const senhor = personalidade === 'mordomo' ? ', senhor' : '';
    if (cmd.tipo === 'tema') return `${personalidade === 'amigo' ? 'Pronto, tema' : 'Tema'} ${NOME_TEMA[cmd.tema]}${senhor}.`;
    return `${cmd.nome} ${cmd.ligar ? 'ligad' : 'desligad'}${cmd.fim}${senhor}.`;
  }

  // ---------- notícias ----------
  // "o que está acontecendo no mundo?", "notícias de hoje", "notícias sobre o Flamengo".
  // Só frases curtas que são o próprio pedido, para "o que está acontecendo com meu projeto?" continuar indo para a IA.
  /** Tira a palavra de ativação, os "por favor" e a pontuação do começo e do fim. */
  function limparPedido(texto, palavraAtivacao) {
    let t = normalizar(String(texto || '').replace(/[?¿]/g, ' '));
    const nome = normalizar(palavraAtivacao || 'jarvis');
    t = t.replace(/^(ei |hey |ok )?/, '');
    if (nome && (t === nome || t.startsWith(nome + ' '))) t = t.slice(nome.length).trim();
    return t.replace(/^(por favor |pode |voce pode |quero |eu quero |queria |gostaria de )/, '').replace(/ por favor$/, '').trim();
  }
  const LUGAR = { mundo: 'mundo', brasil: 'brasil', pais: 'brasil' };
  const QUANDO = '(?: (?:de hoje|do dia|de agora|agora|hoje|mais recentes|do momento))?';
  const VERBO_NOTICIA = '(?:(?:me |nos )?(?:da|de|diz|diga|conta|conte|fala|fale|le|leia|traz|traga|mostra|mostre|lista|liste|ve|veja|quais sao|quais|tem|ha|resume|resuma) (?:me )?)?';
  const RE_ACONTECENDO = /^(?:o que|oque) (?:esta|ta|anda|tem) (?:acontecendo|rolando)(?: de importante)? (?:no|pelo|em todo o|ao redor do) (mundo|brasil|pais)(?: hoje| agora)?$/;
  const RE_NOVIDADES = /^(?:quais (?:sao )?)?(?:as )?(?:novidades|noticias) (?:no|do|pelo) (mundo|brasil|pais)(?: hoje| agora)?$|^o que (?:tem|ha) de (?:noticia|noticias|novidade|novo) (?:no|pelo) (mundo|brasil|pais)(?: hoje)?$/;
  const RE_TEM_NOTICIA = /^o que (?:tem|ha) de (?:noticia|noticias|novidade)(?: hoje| agora)?$/;
  const RE_MANCHETES = new RegExp(`^${VERBO_NOTICIA}(?:as |umas |o )?(?:resumo d(?:as|e) )?(?:principais |ultimas |maiores )?(noticias|manchetes)${QUANDO}(?: (?:do|no|pelo|de todo o) (mundo|brasil|pais))?${QUANDO}$`);
  const RE_ASSUNTO = new RegExp(`^${VERBO_NOTICIA}(?:as )?(?:principais |ultimas )?noticias (?:sobre|de|do|da|dos|das) (.+)$`);

  /** Entende um pedido de notícias. Devolve { regiao: 'mundo' | 'brasil', assunto: string | null } ou null. */
  function pedidoDeNoticias(texto, palavraAtivacao = 'jarvis') {
    const t = limparPedido(texto, palavraAtivacao);
    if (!t || t.split(' ').length > 10) return null;
    let m = t.match(RE_ACONTECENDO) || t.match(RE_NOVIDADES);
    if (m) return { regiao: LUGAR[m[1] || m[2]], assunto: null };
    if (RE_TEM_NOTICIA.test(t)) return { regiao: 'brasil', assunto: null };
    m = t.match(RE_MANCHETES);
    if (m) return { regiao: LUGAR[m[2]] || 'brasil', assunto: null };
    m = t.match(RE_ASSUNTO);
    if (m) {
      const assunto = m[1].replace(/ (de hoje|hoje|agora)$/, '').trim();
      if (!assunto || assunto.split(' ').length > 6) return null;
      // "notícias de amanhã" ou "notícias da semana" não são um assunto
      if (/^(amanha|ontem|semana|mes|dia|hoje)$/.test(assunto)) return { regiao: 'brasil', assunto: null };
      // devolve o assunto como foi dito, com acento: as últimas palavras da frase original
      const palavras = String(texto).replace(/[?¿!.,;:]+/g, ' ').replace(/\s+(de hoje|hoje|agora)\s*$/i, '').trim().split(/\s+/);
      const n = assunto.split(' ').length;
      return { regiao: 'brasil', assunto: palavras.length >= n ? palavras.slice(-n).join(' ') : assunto };
    }
    return null;
  }

  // "o que estão falando sobre X neste mês?", "o que a internet acha de X", "repercussão de X"
  const RE_FALANDO = /^(?:e )?o que (?:(?:o pessoal|a galera|as pessoas|a internet|o povo|a turma) )?(?:esta|estao|ta|tao|anda|andam|tem|vem)? ?(?:falando|dizendo|comentando|achando)(?: na internet| nas redes| por ai)? (?:sobre|de|do|da|dos|das) (.+)$/;
  const RE_ACHA = /^o que (?:a internet|o pessoal|a galera|as pessoas|o povo) (?:acha|pensa|fala|diz|comenta)(?: na internet)? (?:sobre|de|do|da|dos|das) (.+)$/;
  const RE_FALAM = /^o que (?:falam|dizem|comentam|acham)(?: na internet| nas redes| por ai)? (?:sobre|de|do|da|dos|das) (.+)$/;
  const RE_REPERCUSSAO = /^(?:qual (?:e )?a |a )?repercussao (?:sobre|de|do|da|dos|das) (.+)$/;
  const PERIODO = / (?:neste|nesse|nesta|nessa|este|esse|esta|essa|no ultimo|na ultima|nos ultimos|do ultimo|deste|desse|desta|dessa) (?:mes|30 dias|semana|dias)$| (?:ultimamente|agora|hoje|recentemente|na internet|nas redes)$/;

  /** Entende "o que estão falando sobre X". Devolve o assunto como foi dito (com acento) ou null. */
  function pedidoDeRepercussao(texto, palavraAtivacao = 'jarvis') {
    const t = limparPedido(texto, palavraAtivacao);
    if (!t || t.split(' ').length > 16) return null;
    const m = t.match(RE_FALANDO) || t.match(RE_ACHA) || t.match(RE_FALAM) || t.match(RE_REPERCUSSAO);
    if (!m) return null;
    let assunto = m[1];
    for (let i = 0; i < 3 && PERIODO.test(' ' + assunto); i++) assunto = (' ' + assunto).replace(PERIODO, '').trim();
    // "o que estão falando de mim" ou "de você" não é assunto da internet
    if (!assunto || /^(mim|voce|nos|isso|isto|ela|ele|eles|elas)$/.test(assunto) || assunto.split(' ').length > 8) return null;
    // devolve o assunto como foi dito, com acento: as palavras da frase original antes do período tirado do fim
    const palavras = String(texto).replace(/[?¿!.,;:]+/g, ' ').trim().split(/\s+/);
    const n = assunto.split(' ').length, sobra = m[1].split(' ').length - n;
    const fim = palavras.length - sobra;
    return fim >= n ? palavras.slice(fim - n, fim).join(' ') : assunto;
  }

  // "abre o God's Eye", "abrir o God's Eye View", "abre o olho de deus": o programa à parte, se estiver rodando.
  // O reconhecimento de voz escreve o nome de vários jeitos ("gods eye", "god's eye", "godseye").
  const RE_GODS_EYE = /^(?:abre|abra|abrir|mostra|mostre|mostrar|liga|ligue|ligar|inicia|inicie|iniciar|chama|chame|bota|coloca|coloque|vai para|vamos para|me leva para)(?: o| a| no| na)? (?:god ?'? ?s ?eye(?: view)?|god eye(?: view)?|godseye(?: view)?|olho de deus|globo ao vivo|globo dos voos)$/;
  /** Entende o pedido de abrir o God's Eye View. Devolve true ou false. */
  function pedidoDeGodsEye(texto, palavraAtivacao = 'jarvis') {
    const t = limparPedido(String(texto || '').replace(/[’`´]/g, "'"), palavraAtivacao);
    return RE_GODS_EYE.test(t);
  }

  const NUMEROS = {
    um: 1, uma: 1, primeira: 1, primeiro: 1, dois: 2, duas: 2, segunda: 2, segundo: 2, tres: 3, terceira: 3, terceiro: 3,
    quatro: 4, quarta: 4, quarto: 4, cinco: 5, quinta: 5, quinto: 5, seis: 6, sexta: 6, sexto: 6,
    sete: 7, setima: 7, setimo: 7, oito: 8, oitava: 8, oitavo: 8, ultima: -1, ultimo: -1,
  };
  const RE_DETALHE = /^(?:(?:me |nos )?(?:conta|conte|contar|fala|fale|falar|detalha|detalhe|detalhar|explica|explique|explicar|aprofunda|aprofunde|le|leia|ler|abre|abra|abrir|mostra|mostre|quero saber|saber|me fala|mais|e)(?: (?:mais|melhor|inteira|inteiro|completa|completo|tudo))?(?: (?:sobre|de|da|do|na|no|a|o))? )?(?:(?:a|o) )?(?:noticia |numero |noticia numero )?(\d{1,2}|[a-z]+)(?: (?:inteira|inteiro|completa|completo|toda|todo|por favor|noticia|em detalhes|com detalhes))*$/;

  /**
   * Depois de uma lista de notícias, entende "conta a 2 inteira", "fala mais da terceira", "detalha a última".
   * Devolve o número da notícia (1 em diante) ou null. Com uma notícia só, "conta inteira" e "conta mais" valem 1.
   */
  function pedidoDeDetalhe(texto, total, palavraAtivacao = 'jarvis') {
    if (!total) return null;
    const t = limparPedido(texto, palavraAtivacao);
    if (!t || t.split(' ').length > 9) return null;
    if (total === 1 && /^(?:me )?(?:conta|conte|fala|fale|detalha|detalhe|explica|explique)(?: (?:mais|inteira|tudo|melhor|em detalhes|com detalhes))+$/.test(t)) return 1;
    const m = t.match(RE_DETALHE);
    if (!m) return null;
    // um número solto ("2") só vale com um pedido antes; "a 2", "a segunda" e "notícia 2" valem sozinhos
    const temPedido = /^(?:me |nos )?(?:conta|conte|contar|fala|fale|falar|detalha|detalhe|detalhar|explica|explique|explicar|aprofunda|aprofunde|le|leia|ler|abre|abra|abrir|mostra|mostre|quero|saber|mais|e)\b/.test(t)
      || /^(?:a|o|noticia|numero) /.test(t);
    if (!temPedido) return null;
    let n = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMEROS[m[1]];
    if (n === -1) n = total;
    return Number.isInteger(n) && n >= 1 && n <= total ? n : null;
  }

  // ---------- diagnóstico da voz ----------
  /** O que cada erro do reconhecimento de voz do navegador quer dizer, em português. */
  const ERROS_ESCUTA = {
    'no-speech': 'não ouviu ninguém falar a tempo',
    'audio-capture': 'nenhum microfone encontrado',
    'not-allowed': 'o navegador não deu permissão ao microfone',
    'service-not-allowed': 'o navegador não deu permissão ao reconhecimento de voz',
    network: 'sem internet (o reconhecimento do Chrome e do Edge usa a internet)',
    aborted: 'a escuta foi interrompida',
    'language-not-supported': 'o navegador não reconhece português',
  };
  const explicarErroEscuta = (codigo) => (codigo ? ERROS_ESCUTA[codigo] || `erro "${codigo}"` : '');

  /**
   * Monta a lista do diagnóstico a partir do que a tela mediu.
   * Cada linha: { ok: true (tudo certo) | false (problema) | null (aviso), titulo, detalhe }.
   */
  function montarDiagnostico(d) {
    const L = [];
    L.push(d.reconhecimento
      ? { ok: true, titulo: 'Reconhecimento de voz', detalhe: 'disponível neste navegador' }
      : { ok: false, titulo: 'Reconhecimento de voz', detalhe: 'este navegador não tem. Use o Chrome ou o Edge.' });
    if (!d.seguro) L.push({ ok: false, titulo: 'Endereço', detalhe: 'o microfone só funciona em http://localhost ou https. Pela rede do celular, use o texto.' });
    if (d.permissao === 'denied') L.push({ ok: false, titulo: 'Microfone', detalhe: 'bloqueado. Clique no cadeado ao lado do endereço e permita o microfone.' });
    else if (d.permissao === 'granted') L.push({ ok: true, titulo: 'Microfone', detalhe: 'permitido' });
    else L.push({ ok: null, titulo: 'Microfone', detalhe: 'o navegador ainda vai pedir permissão no primeiro uso' });
    if (d.vozServidor?.ok) L.push({ ok: true, titulo: 'Voz neural', detalhe: `funcionando (respondeu em ${d.vozServidor.ms} ms)` });
    else L.push({ ok: false, titulo: 'Voz neural', detalhe: `${d.vozServidor?.erro || 'não respondeu'}. Enquanto isso, ele usa a voz do navegador.` });
    if (!d.vozesNavegador) L.push({ ok: d.vozServidor?.ok ? null : false, titulo: 'Voz do navegador', detalhe: 'nenhuma voz instalada' });
    else L.push({ ok: d.vozPortugues ? true : null, titulo: 'Voz do navegador', detalhe: d.vozPortugues ? `${d.vozesNavegador} vozes, com português` : `${d.vozesNavegador} vozes, nenhuma em português` });
    if (!d.respondeFalando) L.push({ ok: null, titulo: 'Responder falando', detalhe: 'desligado em Configurações > Voz, por isso ele só escreve' });
    if (d.maosLivres) {
      L.push(d.escutando
        ? { ok: true, titulo: 'Mãos livres', detalhe: `ouvindo a palavra "${d.palavra}"${d.reinicios ? `, a escuta já se recuperou ${d.reinicios} ${d.reinicios === 1 ? 'vez' : 'vezes'}` : ''}` }
        : { ok: false, titulo: 'Mãos livres', detalhe: 'ligado, mas a escuta não está rodando. Desligue e ligue de novo.' });
    }
    if (d.erroEscuta) L.push({ ok: false, titulo: 'Último erro ao ouvir', detalhe: explicarErroEscuta(d.erroEscuta) });
    if (d.ultimaVoz) L.push({ ok: d.ultimaVoz === 'servidor' ? true : null, titulo: 'Última fala', detalhe: d.ultimaVoz === 'servidor' ? 'saiu pela voz neural' : `saiu pela voz do navegador${d.erroVoz ? ` (${d.erroVoz})` : ''}` });
    if (d.somSaida === 'suspended') L.push({ ok: null, titulo: 'Som', detalhe: 'o navegador ainda não liberou o som. Clique em qualquer lugar da página.' });
    return L;
  }

  const api = { ESPERA, fraseDeEspera, comandoDeTela, confirmacaoDeTela, pedidoDeNoticias, pedidoDeDetalhe, pedidoDeRepercussao, pedidoDeGodsEye, explicarErroEscuta, montarDiagnostico };
  if (typeof window !== 'undefined') window.JarvisComandos = api;
  if (typeof globalThis !== 'undefined') globalThis.JarvisComandos = api;
})();
