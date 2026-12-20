// Onde é cada notícia: uma lista curta de países, estados e cidades em português, com o ponto aproximado
// no mapa (latitude, longitude). Escrita para o Jarvis; os pontos são aproximados, servem só para girar o globo.

// [nome mostrado, latitude, longitude, termos que apontam para o lugar (sem acento, minúsculas)]
const LISTA = [
  // Brasil: país, capital e os três Poderes
  ['Brasil', -14.2, -51.9, ['brasil', 'brasileiro', 'brasileira', 'brasileiros', 'brasileiras']],
  ['Brasília', -15.8, -47.9, ['brasilia', 'planalto', 'stf', 'supremo tribunal federal', 'congresso nacional', 'camara dos deputados', 'senado federal', 'esplanada', 'itamaraty', 'tse', 'stj', 'pgr', 'distrito federal']],
  // estados e capitais
  ['São Paulo', -23.55, -46.63, ['sao paulo', 'paulista', 'paulistano', 'paulistanos', 'sp']],
  ['Rio de Janeiro', -22.91, -43.17, ['rio de janeiro', 'carioca', 'cariocas', 'fluminense', 'rj']],
  ['Minas Gerais', -19.92, -43.94, ['minas gerais', 'belo horizonte', 'mineiro', 'mineira', 'mg']],
  ['Espírito Santo', -20.32, -40.34, ['espirito santo', 'capixaba']],
  ['Bahia', -12.97, -38.5, ['bahia', 'salvador', 'baiano', 'baiana']],
  ['Pernambuco', -8.05, -34.88, ['pernambuco', 'recife', 'pernambucano']],
  ['Ceará', -3.73, -38.52, ['ceara', 'fortaleza', 'cearense']],
  ['Paraná', -25.43, -49.27, ['parana', 'curitiba', 'paranaense']],
  ['Santa Catarina', -27.6, -48.55, ['santa catarina', 'florianopolis', 'catarinense']],
  ['Rio Grande do Sul', -30.03, -51.23, ['rio grande do sul', 'porto alegre', 'gaucho', 'gaucha', 'gauchos']],
  ['Goiás', -16.68, -49.25, ['goias', 'goiania', 'goiano']],
  ['Mato Grosso', -15.6, -56.1, ['mato grosso', 'cuiaba']],
  ['Mato Grosso do Sul', -20.44, -54.65, ['mato grosso do sul', 'campo grande']],
  ['Amazonas', -3.12, -60.02, ['amazonas', 'manaus', 'amazonia', 'amazonico']],
  ['Pará', -1.46, -48.5, ['para', 'belem', 'paraense']],
  ['Maranhão', -2.53, -44.3, ['maranhao', 'sao luis']],
  ['Piauí', -5.09, -42.8, ['piaui', 'teresina']],
  ['Rio Grande do Norte', -5.79, -35.2, ['rio grande do norte', 'potiguar']],
  ['Paraíba', -7.12, -34.86, ['paraiba', 'joao pessoa']],
  ['Alagoas', -9.67, -35.73, ['alagoas', 'maceio']],
  ['Sergipe', -10.91, -37.07, ['sergipe', 'aracaju']],
  ['Tocantins', -10.18, -48.33, ['tocantins']],
  ['Rondônia', -8.76, -63.9, ['rondonia', 'porto velho']],
  ['Acre', -9.97, -67.81, ['acre', 'rio branco']],
  ['Roraima', 2.82, -60.67, ['roraima', 'boa vista']],
  ['Amapá', 0.03, -51.07, ['amapa', 'macapa']],
  ['Campinas', -22.91, -47.06, ['campinas']],
  // Américas
  ['Estados Unidos', 39.8, -98.6, ['estados unidos', 'eua', 'americano', 'americana', 'americanos', 'norte-americano', 'norte americano', 'norte-americana']],
  ['Washington', 38.9, -77.04, ['washington', 'casa branca', 'pentagono', 'capitolio', 'trump', 'biden']],
  ['Nova York', 40.71, -74.0, ['nova york', 'new york', 'wall street', 'manhattan', 'onu', 'nacoes unidas']],
  ['Califórnia', 36.78, -119.42, ['california', 'los angeles', 'sao francisco', 'vale do silicio', 'hollywood']],
  ['Flórida', 27.66, -81.52, ['florida', 'miami', 'orlando']],
  ['Texas', 31.0, -100.0, ['texas', 'houston', 'dallas']],
  ['Canadá', 56.1, -106.3, ['canada', 'canadense', 'toronto', 'ottawa', 'montreal']],
  ['México', 23.6, -102.5, ['mexico', 'mexicano', 'mexicana', 'cidade do mexico']],
  ['Cuba', 21.5, -77.8, ['cuba', 'cubano', 'havana']],
  ['Haiti', 18.97, -72.29, ['haiti', 'haitiano']],
  ['Guatemala', 15.78, -90.23, ['guatemala']],
  ['Panamá', 8.54, -80.78, ['panama']],
  ['Colômbia', 4.57, -74.3, ['colombia', 'colombiano', 'bogota']],
  ['Venezuela', 6.42, -66.59, ['venezuela', 'venezuelano', 'caracas', 'maduro']],
  ['Equador', -1.83, -78.18, ['equador', 'equatoriano', 'quito']],
  ['Peru', -9.19, -75.02, ['peru', 'peruano']],
  ['Bolívia', -16.29, -63.59, ['bolivia', 'boliviano', 'la paz']],
  ['Chile', -35.68, -71.54, ['chile', 'chileno', 'chilena', 'santiago do chile']],
  ['Argentina', -38.42, -63.62, ['argentina', 'argentino', 'argentinos', 'buenos aires', 'milei']],
  ['Uruguai', -32.52, -55.77, ['uruguai', 'uruguaio', 'montevideu']],
  ['Paraguai', -23.44, -58.44, ['paraguai', 'paraguaio', 'assuncao']],
  // Europa
  ['Portugal', 39.4, -8.22, ['portugal', 'lisboa']],
  ['Espanha', 40.46, -3.75, ['espanha', 'espanhol', 'espanhola', 'madri', 'madrid', 'barcelona']],
  ['França', 46.23, 2.21, ['franca', 'frances', 'francesa', 'franceses', 'paris', 'macron', 'marselha']],
  ['Reino Unido', 55.38, -3.44, ['reino unido', 'britanico', 'britanica', 'inglaterra', 'ingles', 'londres', 'escocia']],
  ['Irlanda', 53.41, -8.24, ['irlanda', 'irlandes', 'dublin']],
  ['Alemanha', 51.17, 10.45, ['alemanha', 'alemao', 'alema', 'alemaes', 'berlim', 'munique']],
  ['Itália', 41.87, 12.57, ['italia', 'italiano', 'italiana', 'roma', 'milao']],
  ['Vaticano', 41.9, 12.45, ['vaticano', 'papa']],
  ['Holanda', 52.13, 5.29, ['holanda', 'holandes', 'paises baixos', 'amsterda', 'haia']],
  ['Bélgica', 50.5, 4.47, ['belgica', 'belga', 'bruxelas', 'uniao europeia', 'comissao europeia']],
  ['Suíça', 46.82, 8.23, ['suica', 'suico', 'genebra', 'zurique', 'davos']],
  ['Áustria', 47.52, 14.55, ['austria', 'austriaco', 'viena']],
  ['Polônia', 51.92, 19.15, ['polonia', 'polones', 'varsovia']],
  ['Ucrânia', 48.38, 31.17, ['ucrania', 'ucraniano', 'ucraniana', 'ucranianos', 'kiev', 'kyiv', 'zelensky']],
  ['Rússia', 61.52, 105.32, ['russia', 'russo', 'russa', 'russos', 'russas', 'putin']],
  ['Moscou', 55.76, 37.62, ['moscou', 'kremlin']],
  ['Belarus', 53.71, 27.95, ['belarus', 'bielorrussia', 'minsk']],
  ['Romênia', 45.94, 24.97, ['romenia', 'romeno', 'bucareste']],
  ['Hungria', 47.16, 19.5, ['hungria', 'hungaro', 'budapeste']],
  ['Grécia', 39.07, 21.82, ['grecia', 'grego', 'atenas']],
  ['Turquia', 38.96, 35.24, ['turquia', 'turco', 'turca', 'istambul', 'ancara', 'erdogan']],
  ['Sérvia', 44.02, 21.01, ['servia', 'servio', 'belgrado']],
  ['Suécia', 60.13, 18.64, ['suecia', 'sueco', 'estocolmo']],
  ['Noruega', 60.47, 8.47, ['noruega', 'noruegues', 'oslo']],
  ['Finlândia', 61.92, 25.75, ['finlandia', 'finlandes', 'helsinque']],
  ['Dinamarca', 56.26, 9.5, ['dinamarca', 'dinamarques', 'copenhague']],
  ['Groenlândia', 71.7, -42.6, ['groenlandia']],
  // Oriente Médio e África
  ['Israel', 31.05, 34.85, ['israel', 'israelense', 'israelenses', 'tel aviv', 'netanyahu']],
  ['Jerusalém', 31.77, 35.21, ['jerusalem', 'cisjordania']],
  ['Gaza', 31.35, 34.31, ['gaza', 'faixa de gaza', 'hamas', 'palestina', 'palestino', 'palestinos']],
  ['Líbano', 33.85, 35.86, ['libano', 'libanes', 'beirute', 'hezbollah']],
  ['Síria', 34.8, 38.99, ['siria', 'sirio', 'damasco']],
  ['Iraque', 33.22, 43.68, ['iraque', 'iraquiano', 'bagda']],
  ['Irã', 32.43, 53.69, ['ira', 'iraniano', 'iraniana', 'teera']],
  ['Arábia Saudita', 23.89, 45.08, ['arabia saudita', 'saudita', 'riad']],
  ['Emirados Árabes', 23.42, 53.85, ['emirados', 'dubai', 'abu dhabi']],
  ['Catar', 25.35, 51.18, ['catar', 'qatar', 'doha']],
  ['Iêmen', 15.55, 48.52, ['iemen', 'houthis', 'huthis']],
  ['Jordânia', 30.59, 36.24, ['jordania']],
  ['Egito', 26.82, 30.8, ['egito', 'egipcio', 'cairo']],
  ['Líbia', 26.34, 17.23, ['libia', 'libio', 'tripoli']],
  ['Marrocos', 31.79, -7.09, ['marrocos', 'marroquino', 'rabat']],
  ['Argélia', 28.03, 1.66, ['argelia', 'argelino']],
  ['Sudão', 12.86, 30.22, ['sudao', 'sudanes', 'cartum']],
  ['Etiópia', 9.15, 40.49, ['etiopia', 'etiope', 'adis abeba']],
  ['Somália', 5.15, 46.2, ['somalia', 'mogadiscio']],
  ['Quênia', -0.02, 37.91, ['quenia', 'queniano', 'nairobi']],
  ['Nigéria', 9.08, 8.68, ['nigeria', 'nigeriano', 'lagos', 'abuja']],
  ['Congo', -4.04, 21.76, ['congo', 'congoles', 'kinshasa']],
  ['Angola', -11.2, 17.87, ['angola', 'angolano', 'luanda']],
  ['Moçambique', -18.67, 35.53, ['mocambique', 'mocambicano', 'maputo']],
  ['África do Sul', -30.56, 22.94, ['africa do sul', 'sul-africano', 'sul africano', 'joanesburgo', 'cidade do cabo', 'pretoria']],
  ['Cabo Verde', 16.0, -24.01, ['cabo verde']],
  // Ásia e Oceania
  ['China', 35.86, 104.2, ['china', 'chines', 'chinesa', 'chineses', 'pequim', 'xangai', 'xi jinping']],
  ['Hong Kong', 22.32, 114.17, ['hong kong']],
  ['Taiwan', 23.7, 120.96, ['taiwan', 'taiwanes', 'taipe']],
  ['Japão', 36.2, 138.25, ['japao', 'japones', 'japonesa', 'toquio', 'osaka']],
  ['Coreia do Sul', 35.91, 127.77, ['coreia do sul', 'sul-coreano', 'sul coreano', 'seul']],
  ['Coreia do Norte', 40.34, 127.51, ['coreia do norte', 'norte-coreano', 'norte coreano', 'pyongyang', 'kim jong']],
  ['Índia', 20.59, 78.96, ['india', 'indiano', 'indiana', 'nova delhi', 'mumbai', 'modi']],
  ['Paquistão', 30.38, 69.35, ['paquistao', 'paquistanes', 'islamabad']],
  ['Afeganistão', 33.94, 67.71, ['afeganistao', 'afegao', 'cabul', 'taliba']],
  ['Bangladesh', 23.68, 90.36, ['bangladesh', 'daca']],
  ['Indonésia', -0.79, 113.92, ['indonesia', 'indonesio', 'jacarta', 'bali']],
  ['Filipinas', 12.88, 121.77, ['filipinas', 'filipino', 'manila']],
  ['Vietnã', 14.06, 108.28, ['vietna', 'vietnamita', 'hanoi']],
  ['Tailândia', 15.87, 100.99, ['tailandia', 'tailandes', 'bangcoc']],
  ['Mianmar', 21.91, 95.96, ['mianmar', 'myanmar']],
  ['Austrália', -25.27, 133.78, ['australia', 'australiano', 'sydney', 'melbourne']],
  ['Nova Zelândia', -40.9, 174.89, ['nova zelandia']],
  // espaço e polos
  ['Antártida', -82.86, 135.0, ['antartida', 'antartica']],
];

const normaliza = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9-]+/g, ' ').replace(/\s+/g, ' ').trim();
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// cada termo vira uma busca de palavra inteira; termos curtos de 2 letras (sp, rj, mg) só valem em maiúsculas no original
const TERMOS = LISTA.flatMap(([nome, lat, lon, termos]) => termos.map((t) => ({ t, nome, lat, lon, re: new RegExp(`(?:^| )${escapar(t)}(?= |$)`) })));
const SIGLAS = new Set(['sp', 'rj', 'mg', 'eua', 'onu', 'stf', 'stj', 'tse', 'pgr']);
// gentílicos e pessoas apontam para um lugar com menos certeza ("ataque russo atinge Kiev" é em Kiev):
// só valem quando a manchete não cita um lugar de verdade
const FRACOS = new Set(['brasileiro', 'brasileira', 'brasileiros', 'brasileiras', 'paulista', 'paulistano', 'paulistanos', 'carioca', 'cariocas', 'fluminense',
  'mineiro', 'mineira', 'capixaba', 'baiano', 'baiana', 'pernambucano', 'cearense', 'paranaense', 'catarinense', 'gaucho', 'gaucha', 'gauchos', 'goiano',
  'amazonico', 'paraense', 'potiguar', 'americano', 'americana', 'americanos', 'norte-americano', 'norte americano', 'norte-americana', 'canadense',
  'mexicano', 'mexicana', 'cubano', 'haitiano', 'colombiano', 'venezuelano', 'equatoriano', 'peruano', 'boliviano', 'chileno', 'chilena', 'argentino',
  'argentinos', 'uruguaio', 'paraguaio', 'espanhol', 'espanhola', 'frances', 'francesa', 'franceses', 'britanico', 'britanica', 'ingles', 'irlandes',
  'alemao', 'alema', 'alemaes', 'italiano', 'italiana', 'holandes', 'belga', 'suico', 'austriaco', 'polones', 'ucraniano', 'ucraniana', 'ucranianos',
  'russo', 'russa', 'russos', 'russas', 'romeno', 'hungaro', 'grego', 'turco', 'turca', 'servio', 'sueco', 'noruegues', 'finlandes', 'dinamarques',
  'israelense', 'israelenses', 'palestino', 'palestinos', 'libanes', 'sirio', 'iraquiano', 'iraniano', 'iraniana', 'saudita', 'egipcio', 'libio',
  'marroquino', 'argelino', 'sudanes', 'etiope', 'queniano', 'nigeriano', 'congoles', 'angolano', 'mocambicano', 'sul-africano', 'sul africano',
  'chines', 'chinesa', 'chineses', 'taiwanes', 'japones', 'japonesa', 'sul-coreano', 'sul coreano', 'norte-coreano', 'norte coreano', 'indiano',
  'indiana', 'paquistanes', 'afegao', 'indonesio', 'filipino', 'vietnamita', 'tailandes', 'australiano',
  'trump', 'biden', 'putin', 'macron', 'milei', 'maduro', 'netanyahu', 'zelensky', 'erdogan', 'modi', 'xi jinping', 'kim jong', 'papa', 'onu', 'nacoes unidas',
  'hamas', 'hezbollah', 'houthis', 'huthis', 'taliba', 'uniao europeia', 'comissao europeia']);
// palavras que também são palavras comuns sem acento ("para", "irá", "peru"): só contam escritas como nome de lugar
const EXATOS = {
  para: /(?:^|[^\p{L}])Pará(?!\p{L})/u,
  ira: /(?:^|[^\p{L}])Ir(?:ã|ão)(?!\p{L})/u,
  peru: /(?:^|[^\p{L}])Peru(?!\p{L})/u,
  salvador: /(?:^|[^\p{L}])Salvador(?!\p{L})/u,
  acre: /(?:^|[^\p{L}])Acre(?!\p{L})/u,
  papa: /(?:^|[^\p{L}])[Pp]apa(?: Leão| Francisco|\b)/u,
  congo: /(?:^|[^\p{L}])Congo(?!\p{L})/u,
  india: /(?:^|[^\p{L}])Índia(?!\p{L})/u,
  indiana: /(?:^|[^\p{L}])indiana(?!\p{L})/u,
};

/**
 * O lugar de uma manchete: o lugar citado primeiro no texto (o termo mais longo, se dois começam juntos).
 * Gentílicos e pessoas ("russo", "Trump") só valem quando nenhum lugar é citado.
 * Devolve { nome, lat, lon } ou null.
 */
export function lugarDe(texto) {
  const n = normaliza(texto);
  if (!n) return null;
  const original = String(texto || '');
  let melhor = null;
  for (const x of TERMOS) {
    const m = x.re.exec(n);
    if (!m) continue;
    // sigla de 2 ou 3 letras só conta escrita em maiúsculas ("SP", não "sp" de outra palavra)
    if (SIGLAS.has(x.t) && !new RegExp(`(?:^|[^A-Za-zÀ-ú])${x.t.toUpperCase()}(?![A-Za-zÀ-ú])`).test(original)) continue;
    if (EXATOS[x.t] && !EXATOS[x.t].test(original)) continue;
    const pos = m.index, fraco = FRACOS.has(x.t);
    const ganha = !melhor
      || (melhor.fraco && !fraco)
      || (melhor.fraco === fraco && (pos < melhor.pos || (pos === melhor.pos && x.t.length > melhor.t.length)));
    if (ganha) melhor = { pos, fraco, t: x.t, nome: x.nome, lat: x.lat, lon: x.lon };
  }
  return melhor ? { nome: melhor.nome, lat: melhor.lat, lon: melhor.lon } : null;
}

/** Confere um lugar que veio de fora (da IA): nome curto e coordenadas dentro do mapa. */
export function lugarValido(l) {
  if (!l || typeof l !== 'object') return null;
  const lat = Number(l.lat), lon = Number(l.lon);
  const nome = String(l.nome || l.lugar || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!nome || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { nome, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

export const BRASIL = { nome: 'Brasil', lat: -14.2, lon: -51.9 };
export const totalDeLugares = LISTA.length;
