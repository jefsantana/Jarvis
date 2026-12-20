<div align="center">

# J.A.R.V.I.S.

**Um assistente pessoal que roda no seu computador, conversa por texto e por voz e guarda tudo o que sabe em notas `.md` que você pode ler e editar.**

![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-3ddc97?logo=nodedotjs&logoColor=white)
![Three.js](https://img.shields.io/badge/mapa%203D-Three.js-4ea8ff?logo=threedotjs&logoColor=white)
![Gemini](https://img.shields.io/badge/IA-Gemini%20gr%C3%A1tis-f5c84c?logo=googlegemini&logoColor=white)
![Obsidian](https://img.shields.io/badge/mem%C3%B3ria-compat%C3%ADvel%20com%20Obsidian-9b8cff?logo=obsidian&logoColor=white)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-8b949e)

<img src="docs/tela-jarvis.png" alt="Tela do Jarvis: mapa 3D do cérebro com estrelas e nebulosas, três notas citadas acesas no mapa, painel lateral com inspetor e hubs, filtro com contagem, anel J.A.R.V.I.S. com temas e modos à direita, e embaixo a resposta com as notas de origem e a barra de atalhos" width="100%">

<sub>Ilustração da interface com um cérebro de exemplo.</sub>

### [▶ Ver a demonstração online](https://jefsantana.github.io/Jarvis/)

<sub>Roda no navegador com notas de exemplo, sem instalar nada e sem chave de IA.</sub>

**Criado e desenvolvido por [@jefsantana](https://github.com/jefsantana).**

</div>

---

## O que é

O Jarvis é um "segundo cérebro" com voz. Cada coisa que você conta para ele vira uma nota em Markdown, e as notas ligadas entre si formam um mapa 3D que dá para girar, sobrevoar e explorar.

Ele lembra compromissos, avisa contas que vão vencer, lê sua agenda e seus e-mails (só leitura) e responde falando. Tudo roda em `localhost`, as notas ficam no seu disco e o projeto inteiro pode ser usado de graça.

## Recursos

| | |
|---|---|
| 🧠 **Cérebro em 3D ou 2D** | Cada nota é um ponto e cada `[[link]]` ou `#etiqueta` é uma ligação. Três modos de câmera (Girar, Voar e Passeio) e qualidade de imagem até 8K. O botão **Ver em 2D** troca por um mapa plano mais leve, bom para computador fraco ou celular, e o Jarvis lembra a escolha. O filtro mostra quantas notas há de cada tipo. Ao fundo, um céu de estrelas com nebulosas anda devagar e acompanha a câmera; no 3D, as estrelas giram em volta do mapa e piscam. Passe o mouse num ponto para ver o nome, o tipo e as conexões da nota; a nota em foco "respira" e uma nota nova aparece nascendo no mapa. Tudo fica parado se o sistema pedir menos movimento. |
| 📌 **Respostas com fonte** | Quando a resposta vem das suas notas, cada parte mostra o número da nota de onde saiu e, embaixo, os botões com os nomes das notas. As notas citadas acendem juntas no mapa e um clique voa até a nota. Se nenhuma nota responde, ele diz que não achou em vez de inventar. |
| 💬 **Histórico de conversas** | Aba **Conversas** com as conversas antigas, da mais recente para a mais antiga. Dá para abrir e continuar de onde parou, recolher ou ver as mensagens, apagar uma ou apagar todas. Fica só neste computador, em `data/conversas.json`. |
| 🌐 **Pesquisa na web** | Diga ou digite "pesquise: assunto" (ou toque em **Web**). O Jarvis busca na internet pelo próprio Gemini, resume em poucas frases com as fontes numeradas e o botão **Salvar como nota** guarda o resumo e os links em `Pesquisas/`. Não precisa de chave nova. |
| 📰 **Notícias** | Pergunte "o que está acontecendo no mundo?", "notícias de hoje" ou "notícias sobre o Flamengo". O Jarvis lê as principais manchetes do Google Notícias (Brasil, mundo ou um assunto), numeradas, com o link de cada uma. Depois diga "conta a 2 inteira" (ou toque no número) e ele pesquisa aquela notícia na web e conta os detalhes com as fontes. Enquanto lê, um globo de pontos gira até o lugar de cada notícia. As manchetes e o globo não precisam de chave; o detalhe usa a mesma chave grátis do Gemini. |
| 💬 **O que estão falando** | Pergunte "o que estão falando sobre o novo iPhone neste mês?" ou "o que a internet acha de X". O Jarvis junta as conversas do último mês no Reddit e no Hacker News (e no YouTube, com chave opcional) e resume o que as pessoas dizem, com cada conversa como fonte. Reddit e Hacker News não pedem chave; o resumo usa a IA que você tiver, e sem IA ele lê as conversas mais comentadas. |
| 🛰️ **God's Eye View pela voz** | Diga "abre o God's Eye" e o Jarvis abre numa aba nova o [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view), um globo ao vivo com voos, satélites e câmeras públicas. Ele é um programa à parte, de outro autor, que você instala e inicia no seu computador; o Jarvis só abre o endereço dele e avisa se não estiver rodando. |
| 🎬 **Assistir vídeos e áudios** | Toque em **Vídeo**, arraste um arquivo para a tela ou cole um link do YouTube no chat. O Gemini vê a imagem e ouve o som, e o Jarvis devolve um resumo com os momentos principais e o minuto de cada um (no YouTube, cada minuto abre o vídeo naquele ponto). Tudo vira uma nota em `Vídeos/`, e a conversa continua sobre o vídeo: "em que minuto falaram de preço?", "como eu me saí nessa gravação?". Usa a mesma chave grátis do Gemini. |
| 🔎 **Perguntar sobre esta nota** | Botão no inspetor do mapa e no editor da nota. Abre uma conversa focada só naquela nota: o Jarvis responde com base nela e avisa quando a nota não fala do assunto. |
| 🛡️ **Proteção do servidor** | Só ouve em `localhost` por padrão, recusa páginas de outros sites, limita o tamanho dos pedidos e quantas perguntas à IA cabem por minuto, barra caminhos de nota para fora da pasta de memória e manda cabeçalhos de segurança (CSP e outros). |
| 🎬 **Abertura** | Ao abrir, o Jarvis mostra os anéis e o botão **Iniciar**. Um toque liga uma música curta composta no próprio navegador (nada de arquivo nem trilha de filme), os sistemas sobem um a um com os dados reais (notas, IA, agenda) e ele cumprimenta você. A fala padrão é a voz britânica Ryan, em inglês e num tom mais calmo; dá para trocar pela mesma voz das respostas, em português, ou tirar a fala. Liga e desliga em Configurações > Abertura, que também tem **Ver a abertura agora**. Aparece uma vez por aba. |
| 🗣️ **Conversa por voz** | Microfone do navegador, resposta falada com vozes neurais grátis da Microsoft e modo mãos livres com palavra de ativação ("Jarvis, o que tenho amanhã?"). Quando a resposta demora, ele diz uma frase curta no tom da personalidade ("Um momento, senhor.", "Pesquisando.") em vez de ficar calado. Bipes curtos, gerados no navegador, avisam quando ele acorda, quando o microfone abre, quando o pedido sai e quando a resposta chega. As duas coisas desligam em Configurações > Voz. |
| 📝 **Memória em Markdown** | As notas são arquivos `.md` comuns. Abra a pasta no Obsidian como um cofre e as mudanças aparecem dos dois lados. O mapa entende `[[links]]`, apelidos (`aliases`), tags no texto e no cabeçalho, e não mostra imagens e PDFs anexados como notas. |
| ⏰ **Lembretes e contas** | Entende datas faladas em português ("amanhã às 10", "dia 15", "segunda que vem às 9 e meia", "às duas da tarde", "daqui a meia hora", "em duas semanas"), avisa na hora e cria sozinho a conta do mês seguinte quando você paga a atual. |
| ⚡ **Skills** | Receitas em `.md` que ensinam o Jarvis a fazer algo, como o resumo de "bom dia". Liga e desliga com um toque. |
| 🤖 **IA com a sua chave** | Coloque a sua própria chave de API no arquivo `.env` para usar a IA que preferir. |
| 📅 **Gmail e Agenda** | Lê os compromissos do dia e os e-mails não lidos. Nunca envia, apaga ou muda nada. |
| 📱 **Celular** | Abre pela rede Wi-Fi de casa, protegido por PIN. |
| 🎨 **Temas de cor** | Padrão (verde), Oceano, Aurora e Lagoa. Todos usam o mesmo fundo preto; muda só a cor de destaque do anel, das respostas e do mapa. Troque nos botões embaixo do anel, em Ajustes > Aparência ou pedindo: "mude para o tema Oceano". |
| ⌨️ **Atalhos** | Barra embaixo do chat com Falar, Web, Vídeo, Nova nota, Lembrete, Bom dia e Tela cheia. Embaixo dela, frases prontas como "bom dia" e "notícias do mundo". |
| 🛰️ **Modos** | Painel à direita do anel: **Câmera** (só liga quando você pede, mostra uma prévia e não grava nem envia nada), **Holograma** (efeito no anel e no mapa), **Foco** (esconde os painéis e deixa só o mapa e o anel; Esc sai) e **Reflexos** (brilho extra). No celular, abra pelo atalho Modos. Também dá para pedir falando ou digitando: "ligue o holograma", "desliga os pulsos", "sair do modo foco", "desligue a voz". Esses pedidos são resolvidos na hora, sem gastar a IA. |

## Demonstração online

Em **[jefsantana.github.io/Jarvis](https://jefsantana.github.io/Jarvis/)** dá para ver o Jarvis rodando sem instalar nada: o mapa 3D e o 2D, os temas, os modos, as notas, os lembretes, as contas, as skills e o chat.

- O chat responde a partir das notas de exemplo, sem IA de verdade. "Bom dia", "lembre-me de..." e "anota: ..." funcionam como no modo local.
- A agenda e os e-mails da tela **Hoje** são de exemplo. A pesquisa na web, as notícias e o assistir vídeos ficam desligados, e a voz usa a do próprio navegador.
- O que você muda fica só no seu navegador. O botão **Recomeçar**, na barra de cima, volta às notas de exemplo.
- Nenhuma chave, nenhum dado pessoal e nada da pasta `memoria/` entra na demonstração.

A demonstração usa o mesmo código de `public/` e `lib/`, com um "servidor" que roda dentro do navegador (`demo/`). A cada envio para a `main`, o GitHub Actions monta e publica de novo. Para montar no seu computador:

```bash
npm install
npm install --no-save esbuild
npm run demo        # gera a pasta dist-demo/
```

## Como funciona

```mermaid
flowchart LR
    U([Você]) -- texto ou voz --> W[Navegador<br/>public/]
    W -- /api --> S[server.js<br/>Node.js sem framework]
    S --> C[lib/cerebro.js<br/>monta o contexto e chama a IA]
    C --> IA[(Gemini<br/>Groq · Mistral · OpenAI)]
    C -- ferramentas --> V[lib/vault.js<br/>notas .md]
    V --> M[(memoria/<br/>seu cérebro)]
    S --> T[lib/tts.js<br/>voz edge-tts]
    S --> G[lib/google.js<br/>Gmail e Agenda]
    W -- grafo --> MAPA[Mapa 3D<br/>Three.js]
```

1. Você fala ou digita. O reconhecimento de voz é o do próprio Chrome ou Edge.
2. O `cerebro.js` junta o que importa para a pergunta: a nota **Perfil**, as skills ativas, os lembretes e contas próximos e as notas mais parecidas com a pergunta.
3. Cada nota enviada à IA vai com um número, e a IA marca `[1]`, `[2]` depois do que tirou de cada uma. O servidor tira essas marcas do texto falado e devolve as partes com as notas de origem, que a tela mostra e acende no mapa.
4. A IA responde e pode usar ferramentas: `criar_lembrete`, `criar_conta`, `criar_nota`, `acrescentar_na_nota`, `buscar_notas`, `ler_nota`, `ler_agenda` e `ler_emails`.
5. O que ela salva vira texto nas notas, e o mapa se atualiza.
6. A resposta é lida em voz alta pelo `tts.js`. Sem internet, o navegador usa a voz dele.

O servidor não usa framework: é Node.js puro, com duas dependências (`msedge-tts` para a voz e `three` para o mapa).

## Começando

Você precisa do [Node.js](https://nodejs.org) 20 ou mais novo. Clone este repositório (botão **Code** aqui no GitHub) e, dentro da pasta:

```bash
npm install
cp .env.example .env
npm start
```

Abra **http://localhost:3000** no Chrome ou no Edge.

Na primeira vez, o Jarvis cria a pasta `memoria/` com notas de exemplo (copiadas de `modelo-memoria/`). Depois:

1. Abra **Configurações** e diga como ele deve te chamar.
2. Edite a nota **Perfil** com o que ele precisa saber sobre você. Ele lê essa nota em toda conversa.

Sem nenhuma chave, ele já entende "bom dia", "lembre-me de pagar a luz amanhã às 10" e "anota: comprar pilhas".

## Configuração

Tudo fica no `.env`, que nunca vai para o Git.

| Variável | Para que serve |
|---|---|
| `GEMINI_API_KEY` | Chave grátis do [Google AI Studio](https://aistudio.google.com/apikey). Pode ter mais de uma, separadas por vírgula. |
| `GROQ_API_KEY`, `MISTRAL_API_KEY`, `OPENAI_API_KEY` | IAs reserva, opcionais. Os `*_MODEL` escolhem o modelo; vazio usa o padrão. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Reservados para o Claude, que entra numa próxima versão. Hoje não são usados. |
| `PORT`, `HOST` | Porta e endereço. `127.0.0.1` deixa o Jarvis só neste computador. |
| `JARVIS_PIN` | PIN pedido quando você abre o Jarvis pela rede. |
| `JARVIS_MEMORIA` | Pasta das notas. Pode apontar para um cofre do Obsidian que você já tem. |
| `GEMINI_PESQUISA_MODEL` | Opcional. Modelo do Gemini usado na pesquisa na web; vazio usa o mesmo de Configurações. |
| `GEMINI_MIDIA_MODEL` | Opcional. Modelo do Gemini que assiste aos vídeos e áudios; vazio usa o mesmo de Configurações. |
| `JARVIS_ESPERA_MIDIA` | Opcional. Quantos segundos esperar o Gemini assistir a um vídeo (padrão 300). |
| `JARVIS_DADOS` | Opcional. Pasta das configurações e do histórico de conversas (padrão `data/`). |
| `JARVIS_LIMITE_IA` | Opcional. Quantas perguntas à IA por minuto, por aparelho (padrão 30). |
| `JARVIS_ESPERA_IA` | Opcional. Quantos segundos esperar cada IA antes de passar para a próxima (padrão 60). |
| `YOUTUBE_API_KEY` | Opcional. Chave grátis da YouTube Data API v3 para incluir vídeos do YouTube em "o que estão falando sobre X". Sem ela, ficam Reddit e Hacker News. |
| `JARVIS_GODS_EYE_URL` | Opcional. Endereço do God's Eye View no seu computador (padrão `http://localhost:4173`). |
| `JARVIS_NOTICIAS_BRASIL`, `JARVIS_NOTICIAS_MUNDO` | Opcional. Endereço de outro feed RSS para as notícias do Brasil e do mundo (padrão: Google Notícias). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Credenciais OAuth para ler Gmail e Agenda. |

O modelo do Gemini é escolhido em Configurações. O padrão, `gemini-3.5-flash-lite`, é o de maior limite grátis.

A pesquisa na web usa a busca do Google que já vem no Gemini (Grounding with Google Search), com a mesma `GEMINI_API_KEY`. Ela tem um limite grátis próprio por dia. Se o modelo escolhido não aceitar a busca, o Jarvis mostra o erro do Gemini; aí é só pôr outro modelo em `GEMINI_PESQUISA_MODEL`.

<details>
<summary><b>Assistir vídeos e áudios</b></summary>

- **Arquivo**: toque em **Vídeo** na barra de atalhos ou arraste o arquivo para qualquer lugar da tela. Aceita vídeo (MP4, MOV, WEBM, AVI…) e áudio (MP3, WAV, M4A, OGG, FLAC…) de até 2 GB.
- **YouTube**: cole o link no chat, sozinho ou junto de uma frase ("assista https://youtu.be/…"). Só vídeos públicos.
- Um vídeo de 30 minutos leva uns 2 a 4 minutos para ser assistido. O anel mostra o envio e depois "assistindo".
- Depois do resumo, pergunte normalmente: a conversa fica presa ao vídeo até você tocar no × da faixa "Conversando sobre o vídeo" ou abrir uma conversa nova. Reabrir a conversa em **Conversas** continua de onde parou.
- O arquivo enviado fica guardado no Gemini por 2 dias; depois disso, para perguntar de novo, é só mandar o arquivo outra vez. Links do YouTube não expiram.
- No plano grátis do Gemini, dá para assistir até 8 horas de YouTube por dia.

</details>

<details>
<summary><b>Notícias</b></summary>

- **Pedir**: "o que está acontecendo no mundo?", "o que está acontecendo no Brasil?", "quais são as notícias de hoje", "manchetes do dia", "notícias sobre inteligência artificial". Sem dizer onde, ele traz os destaques do Brasil. Também tem a frase pronta **notícias do mundo** embaixo do chat.
- **Ouvir**: ele fala as 5 principais manchetes, numeradas ("Primeira: …"). Na tela, cada uma aparece numa linha com o nome do jornal, que abre a notícia original.
- **Globo**: enquanto ele lê, um globo de pontos no canto da tela gira até o lugar de cada notícia e marca o número dela. O lugar sai de uma lista de países, estados e cidades que o Jarvis conhece; o que ela não acha, o Gemini completa (se houver chave). Notícia do Brasil sem lugar citado fica no Brasil. O × fecha o globo; "desliga o globo" ou Configurações > Aparência tiram de vez.
- **Detalhar**: diga "conta a 2 inteira", "fala mais da terceira", "detalha a última" ou toque no número em **Contar inteira**. Ele pesquisa a notícia na web e conta o contexto em poucas frases, com as fontes. **Salvar como nota** guarda em `Pesquisas/`.
- As manchetes vêm do RSS do Google Notícias, grátis e sem chave. Para usar outro jornal, ponha o endereço do RSS em `JARVIS_NOTICIAS_BRASIL` ou `JARVIS_NOTICIAS_MUNDO`.

</details>

<details>
<summary><b>O que estão falando sobre um assunto</b></summary>

- **Pedir**: "o que estão falando sobre inteligência artificial neste mês?", "o que a internet acha do novo iPhone", "o que falam de Lula nas redes", "repercussão do show da Anitta". Também tem a frase pronta **o que estão falando sobre ...** embaixo do chat.
- **Onde ele olha**: posts mais votados do último mês no Reddit (busca pública) e histórias do Hacker News (busca da Algolia), sem chave. Com `YOUTUBE_API_KEY` no `.env`, entram também vídeos do YouTube do último mês.
- **O que volta**: 3 a 5 frases sobre o que as pessoas dizem, com as conversas citadas como fontes (cada uma abre o post ou o vídeo). Se uma fonte não responder, ele avisa embaixo e segue com as outras. **Salvar como nota** guarda em `Pesquisas/`.
- **Chave do YouTube**: no [Google Cloud Console](https://console.cloud.google.com/), crie um projeto, ative a **YouTube Data API v3** e crie uma chave de API. A cota grátis dá para umas 100 buscas por dia.
- O Hacker News é em inglês; assuntos de tecnologia rendem mais lá. O Reddit tem comunidades brasileiras (r/brasil, r/tecnologia).

</details>

<details>
<summary><b>God's Eye View (programa à parte)</b></summary>

O [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) é um projeto de código aberto de outro autor (licença MIT): um globo 3D ao vivo com voos, satélites, terremotos e câmeras públicas. Ele não vem junto com o Jarvis. Instale à parte, numa pasta só dele:

1. Instale o **Node.js 24** (24.14 ou mais novo). Ele pede essa versão; o Jarvis continua rodando no Node 20 ou mais novo. Se quiser as duas versões no mesmo computador, use o [nvm-windows](https://github.com/coreybutler/nvm-windows) ou o [fnm](https://github.com/Schniz/fnm).
2. Num terminal, fora da pasta do Jarvis:
   ```bash
   git clone https://github.com/bilawalsidhu/gods-eye-view.git
   cd gods-eye-view
   npm ci
   npm run dev
   ```
   Sem terminal, dá para instalar pelo [Pinokio](https://pinokio.co/apps/github-com-bilawalsidhu-gods-eye-view), como o README dele explica.
3. Ele abre em `http://localhost:4173`. Se usar outra porta (o Pinokio escolhe uma livre), ponha o endereço em `JARVIS_GODS_EYE_URL` no `.env` do Jarvis e reinicie o Jarvis.
4. Com ele rodando, diga ou digite "abre o God's Eye" (ou "abre o globo ao vivo"). Se o navegador bloquear a aba aberta pela voz, toque no botão **Abrir o God's Eye View** que aparece na conversa.

O God's Eye View funciona sem chave; as chaves dele (Cesium, Google Maps, voz) ficam nele, não no Jarvis. Ele só abre no computador onde está rodando: pelo celular, o endereço `localhost` aponta para o próprio celular.

</details>

<details>
<summary><b>Ligar Gmail e Agenda (grátis, só leitura)</b></summary>

1. Abra o [Google Cloud Console](https://console.cloud.google.com) e crie um projeto.
2. Em "APIs e serviços" > "Biblioteca", ative a **Gmail API** e a **Google Calendar API**.
3. Em "Tela de consentimento OAuth", escolha **Externo**, preencha o nome do app e, em "Usuários de teste", adicione o seu e-mail.
4. Em "Credenciais" > "Criar credenciais" > "ID do cliente OAuth", escolha **Aplicativo da Web** e adicione este URI de redirecionamento:
   ```
   http://localhost:3000/api/google/callback
   ```
5. Copie o ID e a chave secreta para o `.env` e reinicie.
6. No Jarvis, vá em Configurações e toque em **Conectar Gmail e Agenda**.

Enquanto o app estiver em modo de teste no Google, a conexão pode expirar a cada 7 dias. É só tocar em Conectar de novo.

</details>

<details>
<summary><b>Usar no celular</b></summary>

Na mesma rede Wi-Fi, coloque no `.env`:

```
HOST=0.0.0.0
JARVIS_PIN=um-pin-seu
```

Reinicie e abra `http://IP-DO-COMPUTADOR:3000` no celular. Sem https o navegador bloqueia o microfone, então pelo celular use o texto.

</details>

<details>
<summary><b>Controles do mapa 3D</b></summary>

- **Girar**: arraste para girar, roda do mouse ou dois dedos para aproximar, botão direito arrasta o mapa.
- **Voar**: arraste para olhar, W A S D para andar, Q e E para descer e subir, Shift acelera. No celular, use os botões Frente e Trás.
- **Passeio**: a câmera passa sozinha pelas pastas e acende as conexões pelo caminho.
- **Qualidade**: Normal, Alta, 4K ou 8K, com a resolução e os quadros por segundo ao lado.
- Toque num ponto para ver a nota. Com Shift, toque em outro para ver o caminho entre os dois.

</details>

<details>
<summary><b>Se algo não funcionar</b></summary>

- **"A porta 3000 já está em uso"**: o Jarvis já está aberto em outra janela. Feche a outra ou coloque `PORT=3001` no `.env`.
- **O mapa aparece só em 2D**: rode `npm install` e reinicie. Se continuar, o navegador não liberou o 3D (WebGL); o mapa 2D funciona igual.
- **A abertura não tocou som**: o navegador só libera o som depois do clique em **Iniciar**. Confira se a aba não está no mudo. Para não ver mais a abertura, desligue em Configurações > Abertura.
- **Ele não me ouve ou não fala**: abra Configurações > Voz > Diagnóstico da voz. **Verificar voz e microfone** mostra o que está faltando (navegador, permissão, voz neural, mãos livres) e o que fazer. **Testar o microfone** mostra o volume que chega e o que ele entendeu.
- **A voz soa robótica**: a voz neural precisa do `npm install` e de internet. Sem ela, o Jarvis usa a voz do próprio navegador.
- **A IA demora e desiste**: o Jarvis espera 60 segundos. Para esperar mais, coloque `JARVIS_ESPERA_IA=120` no `.env`.
- **"Muitos pedidos seguidos"**: há um limite de perguntas e de tentativas de PIN por minuto. Espere o tempo que aparece na mensagem.
- **O celular não abre**: confira `HOST=0.0.0.0` e `JARVIS_PIN` no `.env` e se o celular está na mesma rede Wi-Fi.

</details>

## Estrutura

```
jarvis/
├── server.js            servidor HTTP e rotas /api
├── lib/
│   ├── cerebro.js       contexto, IA com reservas, ferramentas, pesquisa na web e modo local
│   ├── fontes.js        marcas [1] das respostas e nota da pesquisa na web
│   ├── midia.js         assistir vídeos e áudios (arquivo ou YouTube) com o Gemini
│   ├── noticias.js      manchetes do Google Notícias (RSS) e o resumo falado e numerado
│   ├── lugares.js       países, estados e cidades para achar onde é cada notícia
│   ├── repercussao.js   o que estão falando: Reddit, Hacker News e YouTube do último mês
│   ├── historico.js     histórico de conversas em data/conversas.json
│   ├── seguranca.js     cabeçalhos, limites de tamanho e de uso, origem dos pedidos
│   ├── vault.js         notas .md, mapa, lembretes, contas e skills
│   ├── tts.js           voz com edge-tts
│   ├── google.js        Gmail e Agenda (somente leitura)
│   ├── config.js        configurações salvas em data/config.json
│   ├── load-env.js      lê o arquivo .env ao iniciar
│   └── util.js          datas em português e utilidades
├── public/              interface (HTML, CSS e JavaScript puros; globo.js é o globo das notícias)
├── modelo-memoria/      notas de exemplo copiadas na primeira vez
├── demo/                demonstração online: servidor no navegador e notas extras de exemplo
├── docs/                imagens do README
├── test/                testes (node --test)
├── .github/             testes automáticos, publicação da demonstração e formulários de issue e PR
├── CONTRIBUTING.md      como contribuir
└── SECURITY.md          como avisar sobre falhas de segurança
```

O contorno da Terra no globo é uma máscara de 2 em 2 graus feita a partir do [Natural Earth](https://www.naturalearthdata.com/), que é de domínio público.

## Privacidade

- Suas notas ficam em `memoria/`, que está no `.gitignore`. Nada do que você escreve vai para o GitHub.
- O histórico de conversas fica em `data/conversas.json`, também fora do Git. Apague em **Conversas** > **Apagar todas as conversas**.
- Na pesquisa na web, só a frase que você pesquisou vai para o Gemini, nunca as suas notas.
- Nas notícias, o Jarvis só baixa o feed de manchetes (com o assunto, se você disser um). Ao detalhar, só o título e o jornal da notícia vão para o Gemini.
- Em "o que estão falando sobre X", só o assunto vai para o Reddit, o Hacker News e o YouTube, e só os títulos e trechos das conversas vão para a IA, nunca as suas notas.
- Ao assistir um vídeo, só o arquivo (ou o link do YouTube) e as suas perguntas sobre ele vão para o Gemini, nunca as suas notas. O arquivo passa por uma pasta temporária do computador e é apagado logo depois; no Gemini, ele some sozinho em 2 dias.
- Chaves ficam só no `.env`, que também está no `.gitignore`.
- O Google é acessado só para leitura. A cada pergunta, a IA recebe a nota Perfil, as skills ativas, os lembretes e contas próximos e as notas parecidas com a pergunta, e não a pasta inteira.

Achou uma falha de segurança? Veja como avisar em [SECURITY.md](SECURITY.md).

## Testes

```bash
npm test
```

Os testes rodam no modo local, sem chave de IA, com pastas temporárias. Cobrem datas em português, lembretes, contas, notas e skills, o mapa, as configurações, a voz, o PIN e a proteção do servidor, o histórico de conversas, a abertura, as frases de espera, os sons de aviso, os comandos de tema e modos, o diagnóstico da voz, as respostas com fonte, a nota da pesquisa na web, as notícias (leitura do feed, resumo numerado, os pedidos "conta a 2 inteira", o lugar de cada manchete e as contas do globo), o que estão falando sobre um assunto (Reddit, Hacker News e YouTube), o pedido de abrir o God's Eye View e o assistir vídeos e áudios. A IA e o Google (agenda e e-mails) são testados com respostas de mentira, sem internet.

Para mexer no código, `npm run dev` reinicia o Jarvis sozinho a cada arquivo salvo.

No GitHub, cada pull request roda os testes no Node 20 e no 22 (`.github/workflows/testes.yml`).

Quer ajudar? O passo a passo está em [CONTRIBUTING.md](CONTRIBUTING.md).

## Atualizar

Depois de `git pull`, rode `npm install` de novo antes do `npm start`, porque versões novas podem trazer bibliotecas novas.

---

<div align="center">

## Autor

O **Jarvis** foi idealizado, criado e desenvolvido por **[@jefsantana](https://github.com/jefsantana)**.

Distribuído sob a [licença MIT](LICENSE): qualquer pessoa pode usar, mudar e compartilhar o código, desde que mantenha o aviso de autoria.

Se usar, adaptar ou se inspirar neste projeto, dê os créditos e deixe uma ⭐ no repositório.

</div>
