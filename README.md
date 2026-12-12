# Jarvis

Seu assistente pessoal que roda no seu computador. Ele conversa por texto ou voz, lembra das coisas em notas `.md` (as mesmas do Obsidian) e mostra tudo num mapa do cérebro.

Tudo aqui é gratuito: a IA é o Gemini (chave grátis do Google), a voz é a do Microsoft Edge (edge-tts) e a memória são arquivos no seu computador.

## Menus

- **Cérebro**: o mapa das suas notas em 3D. Cada ponto é uma nota e cada linha é um `[[link]]` ou uma `#etiqueta`. Toque num ponto para ver a nota; com Shift, toque em outro para ver o caminho entre os dois.
  - **Girar**: arraste para girar, roda do mouse ou dois dedos para aproximar, botão direito arrasta o mapa.
  - **Voar**: arraste para olhar em volta, W A S D para andar, Q e E para descer e subir, Shift acelera. No celular, use os botões Frente e Trás.
  - **Passeio**: a câmera passa sozinha pelas pastas e acende as conexões pelo caminho.
  - **Qualidade**: Normal, Alta, 4K ou 8K. 4K e 8K desenham a imagem com 3840 ou 7680 pontos de largura; ficam mais nítidos, mas pesam na placa de vídeo. Ao lado aparecem a resolução e os quadros por segundo.
- **Hoje**: agenda do dia, e-mails não lidos, lembretes e contas que vencem. O botão "Ouvir o resumo do dia" faz o Jarvis falar tudo.
- **Notas**: lista, busca e editor das notas. Dá para criar, salvar, ver no mapa, ouvir e apagar (vai para `memoria/.lixeira`).
- **Lembretes**: com data, hora e repetição. Com a aba aberta, o Jarvis avisa na hora certa.
- **Contas**: vencimentos e valores. Ao marcar uma conta mensal como paga, a do mês seguinte aparece sozinha.
- **Skills**: receitas em `.md` que ensinam o Jarvis a fazer algo. Liga e desliga com um toque.
- **Configurações**: nome, personalidade, humor, voz, velocidade, mãos livres com palavra de ativação, modelo da IA e a conexão com Gmail e Agenda.

## Como rodar

1. Instale o [Node.js](https://nodejs.org) versão 20 ou mais nova.
2. Baixe este repositório e, dentro da pasta, rode:
   ```
   npm install
   ```
3. Copie o arquivo `.env.example` para `.env`.
4. Rode:
   ```
   npm start
   ```
5. Abra http://localhost:3000 no Chrome ou no Edge.

Sem nenhuma chave, ele já funciona no **modo local**: entende "bom dia", "lembre-me de pagar a luz amanhã às 10" e "anota: comprar pilhas".

## Ligar a IA (grátis)

1. Entre em https://aistudio.google.com/apikey com sua conta Google e crie uma chave.
2. Cole no `.env`, em `GEMINI_API_KEY=`.
3. Pare o Jarvis (Ctrl+C) e rode `npm start` de novo.

O modelo padrão é o `gemini-3.5-flash-lite`, que tem o maior limite grátis. Em Configurações você pode trocar pelo `gemini-3.8-flash`, que é mais inteligente e tem limite menor.

### IAs reserva (opcional)

Se você já tem chaves do Groq, do Mistral ou da OpenAI, cole no `.env` (`GROQ_API_KEY`, `MISTRAL_API_KEY`, `OPENAI_API_KEY`). O Jarvis tenta o Gemini primeiro e, se ele falhar, passa para a próxima da lista. No `GEMINI_API_KEY` dá para pôr mais de uma chave separada por vírgula.

Embaixo do anel, o quadrinho **IA EM USO** mostra qual IA e qual modelo responderam a última mensagem. Fica amarelo quando quem respondeu foi uma reserva.

O `.env` nunca vai para o GitHub (está no `.gitignore`). Não cole chaves em nenhum outro arquivo.

## Ligar Gmail e Agenda (grátis, só leitura)

O Jarvis só **lê** a agenda e os e-mails. Ele não envia, não apaga e não muda nada.

1. Abra https://console.cloud.google.com e crie um projeto (por exemplo, "Jarvis").
2. Em "APIs e serviços" > "Biblioteca", ative a **Gmail API** e a **Google Calendar API**.
3. Em "Tela de consentimento OAuth", escolha **Externo**, preencha o nome do app e o seu e-mail, e em "Usuários de teste" adicione o seu próprio e-mail.
4. Em "Credenciais" > "Criar credenciais" > "ID do cliente OAuth", escolha **Aplicativo da Web** e adicione este URI de redirecionamento autorizado:
   ```
   http://localhost:3000/api/google/callback
   ```
5. Copie o ID do cliente e a chave secreta para o `.env` (`GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`) e reinicie.
6. No Jarvis, vá em Configurações e toque em **Conectar Gmail e Agenda**.

Enquanto o app estiver em modo de teste no Google, a conexão pode expirar a cada 7 dias. Quando isso acontecer, é só tocar em Conectar de novo.

## Voz

- A voz vem do edge-tts e precisa de internet. Sem internet, o Jarvis usa a voz do próprio navegador.
- O microfone usa o reconhecimento de voz do Chrome ou do Edge.
- **Mãos livres**: o Jarvis fica ouvindo e responde quando você diz a palavra de ativação ("Jarvis, o que tenho amanhã?"). Dizer o nome enquanto ele fala interrompe a fala.

## Usar no celular

Na mesma rede Wi-Fi, coloque no `.env`:
```
HOST=0.0.0.0
JARVIS_PIN=um-pin-seu
```
Reinicie e abra `http://IP-DO-COMPUTADOR:3000` no celular. Ele pede o PIN. Pelo celular o microfone não funciona sem https, então use por texto.

## Onde ficam as coisas

- `memoria/`: suas notas. Abra essa pasta no Obsidian como cofre, ou aponte `JARVIS_MEMORIA` no `.env` para um cofre que você já tem.
- `memoria/Jef.md`: seu perfil. O Jarvis lê em toda conversa.
- `memoria/Lembretes.md` e `memoria/Contas.md`: as listas, uma linha por item, no formato `- [ ] AAAA-MM-DD HH:MM | texto | repetir: mensal`.
- `memoria/skills/`: as skills.
- `memoria/conversas/`: registro diário das conversas. Esses arquivos não vão para o GitHub.
- `data/`: configurações e a conexão do Google. Não vai para o GitHub.

Atenção: as notas em `memoria/` vão para o GitHub quando você faz commit. Se o repositório for público, qualquer pessoa pode ler. Para guardar notas pessoais, deixe o repositório privado ou aponte `JARVIS_MEMORIA` no `.env` para uma pasta fora do projeto.

## Atualizar

Depois de `git pull`, rode `npm install` de novo antes do `npm start`, porque novas versões podem trazer bibliotecas novas (o mapa 3D usa o Three.js).

## Testes

```
npm test
```
