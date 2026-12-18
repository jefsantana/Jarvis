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

  const api = { ESPERA, fraseDeEspera, comandoDeTela, confirmacaoDeTela };
  if (typeof window !== 'undefined') window.JarvisComandos = api;
  if (typeof globalThis !== 'undefined') globalThis.JarvisComandos = api;
})();
