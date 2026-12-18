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

  const api = { ESPERA, fraseDeEspera };
  if (typeof window !== 'undefined') window.JarvisComandos = api;
  if (typeof globalThis !== 'undefined') globalThis.JarvisComandos = api;
})();
