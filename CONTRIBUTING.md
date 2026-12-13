# Como contribuir

Obrigado por querer melhorar o Jarvis! Ideias, avisos de erro e pull requests são bem-vindos.

## Antes de começar

- Erro ou ideia: abra uma [issue](https://github.com/jefsantana/Jarvis/issues) contando o que aconteceu ou o que você queria.
- Falha de segurança: siga o [SECURITY.md](SECURITY.md), sem detalhes numa issue pública.
- Nunca mande chaves de API, PIN, tokens ou trechos das suas notas em issues, commits ou prints.

## Rodar no seu computador

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
npm install
cp .env.example .env
npm run dev
```

`npm run dev` reinicia o Jarvis a cada arquivo salvo. Sem nenhuma chave de IA, ele funciona no modo local, o que basta para a maior parte das mudanças.

## Testes

```bash
npm test
```

Os testes usam pastas temporárias e respostas de mentira no lugar da IA e do Google, então não precisam de internet nem de chaves. Toda mudança de comportamento deve vir com um teste novo em `test/`, que falhe sem a mudança e passe com ela.

## Jeito do código

- JavaScript puro (módulos ES), sem etapa de compilação. Bibliotecas novas só quando não houver outro jeito.
- Textos, nomes e comentários em português, no tom do resto do projeto.
- O `.editorconfig` já acerta o resto: 2 espaços, UTF-8 e fim de linha LF.
- Não copie código de outros projetos sem licença que permita.

## Pull requests

- Um assunto por pull request, pequeno o bastante para revisar de uma vez.
- Na descrição, conte como era antes, como fica depois e como testou.
- O GitHub roda os testes no Node 20 e no 22 em cada pull request; eles precisam passar.
- Se a mudança aparece na tela ou muda uma configuração, atualize o README.
- A demonstração online (`demo/`) é montada a partir do mesmo código; confira se ela continua fazendo sentido.

Ao contribuir, você concorda que o seu código fica sob a [licença MIT](LICENSE) do projeto.
