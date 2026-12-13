# Segurança

O Jarvis roda no seu computador e guarda tudo nele: notas, configurações, histórico de conversas e chaves de IA. Esta página explica o que ele já protege e como avisar se achar um problema.

## Como avisar sobre uma falha

Se achar algo que exponha notas, chaves ou o computador de quem usa o Jarvis:

1. Abra uma [issue](https://github.com/jefsantana/Jarvis/issues) dizendo só que encontrou um problema de segurança, **sem** o passo a passo para explorar.
2. Combinamos por ali um jeito privado de você mandar os detalhes.

Nunca cole chaves de API, PIN, tokens do Google ou trechos das suas notas numa issue.

## O que o Jarvis já faz

- Só aceita conexões deste computador (`HOST=127.0.0.1`) até você mudar o `.env`.
- Pela rede de casa, pede o `JARVIS_PIN` e limita as tentativas erradas por minuto.
- Recusa pedidos vindos de outros sites e endereços de nota que saiam da pasta de memória.
- Limita o tamanho dos pedidos e quantas perguntas à IA cabem por minuto.
- Manda cabeçalhos de segurança (CSP e outros) em todas as páginas.
- Lê o Gmail e a Agenda só para leitura.

## Cuidados de quem usa

- As chaves ficam só no arquivo `.env`, que nunca vai para o GitHub (está no `.gitignore`).
- Use um PIN difícil de adivinhar se abrir o Jarvis no celular, e só na rede Wi-Fi de casa.
- Não exponha a porta do Jarvis na internet (roteador, túnel ou nuvem): ele foi feito para a rede local.
- Mantenha o Node.js atualizado (20 ou mais novo) e rode `git pull` para receber correções.
