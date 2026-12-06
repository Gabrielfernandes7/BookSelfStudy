# Design de UX: menos coisas para decidir

## Problema

Ao abrir um notebook, o estudante via três colunas densas ao mesmo tempo. Em 1280px eram
**40 controles clicáveis** na tela com mensagens (24 num notebook sem nenhuma fonte), entre eles:

- cabeçalho do chat com 7 controles em duas linhas (conversa, nova, renomear, limpar, excluir, modelo, tema);
- estúdio com 7 modos, "Revisão de hoje" e "Salvos" sempre abertos, mesmo vazios;
- fontes com botão, zona de soltar, lixeira e caixa "Usar nesta conversa" em cada arquivo;
- respostas com chips longos (`arquivo.pdf · pág. 3`) no meio do texto, rodapé de fontes, "Salvar no estúdio" e "Copiar" sempre visíveis.

Tudo tinha o mesmo peso visual, então nada se destacava como próximo passo.

## Meta

Ao abrir o app, o estudante entende em segundos o que fazer e chega a uma resposta ou material
útil sem ter de decidir nem ler demais.

## Princípios e de onde vieram

| Princípio | Referência | Como aplicamos |
|---|---|---|
| Divulgação progressiva, no máximo 2 níveis | NN/g, *Progressive Disclosure* | O que é raro vai para um menu ou um "Mais"; nunca há um terceiro nível |
| Menos opções, decisão mais rápida | Lei de Hick (lawsofux.com) | 3 modos de estudo visíveis em vez de 7; um só menu "…" na conversa |
| Fontes, conversa e criação de material como áreas separadas | Google NotebookLM | Mantemos as três áreas, mas as laterais recolhem e já abrem recolhidas em telas menores |
| Perguntas sugeridas quando o chat está vazio | NotebookLM, ChatGPT | O chat vazio mostra 3 perguntas que já enviam com um clique |
| Citações como números pequenos, com detalhe sob demanda | Perplexity | Chips `1`, `2`… no texto; passar o mouse ou focar mostra arquivo, página e texto; rodapé "Fontes (3)" recolhido |
| Ações da mensagem só no hover ou foco | ChatGPT, Claude, padrões de chat (MUI X Chat, LibreChat) | Copiar e Salvar aparecem ao passar o mouse ou focar; na última resposta e em telas de toque ficam sempre visíveis |
| A barra lateral serve para navegar, e o usuário pode escondê-la | Apple HIG, *Sidebars* | Botões de recolher ficam nas próprias laterais; configurações saem do cabeçalho |
| Uma ação por vez na revisão | Anki, Duolingo | "Revisar" só aparece quando há cartões, com a contagem |
| Reconhecer em vez de lembrar | Heurísticas de Nielsen | Rótulos com verbo ("Adicionar arquivo", "Revisar 3 cartões"), sem jargão técnico |

Não copiamos o visual de ninguém. Seguimos o padrão visual que o app já tinha (`components/ui`).

## Decisões

**Fica sempre visível**
- O campo de pergunta, com um único botão: Enviar, ou Parar enquanto a resposta chega.
- No cabeçalho da conversa: seletor de conversa, "Nova conversa" e um menu "…".
- Os botões de recolher e abrir as laterais (Fontes à esquerda, Estúdio à direita).

**Vai para um menu, gaveta ou hover**
- Menu "…" da conversa: Renomear, Limpar mensagens, Excluir, Modelo de IA… e Tema claro/escuro.
  O modelo é configurado poucas vezes, por isso abre num diálogo curto.
- Renomear o notebook: ícone que só aparece ao passar o mouse ou focar no nome, e também pelo teclado.
- Lixeira de arquivo e de item salvo: só no hover ou foco da linha (sempre visível em telas de toque).
- Estúdio: Resumo, Flashcards e Quiz visíveis. "Mais tipos" abre Perguntas, Conceitos, Plano e Explicar.
- Salvos: recolhido, com a contagem ("Salvos (2)"). Só aparece quando há algo salvo.
- Revisão: só aparece quando há cartões para hoje.
- Rodapé de fontes da resposta: botão "Fontes (n)", recolhido.
- Nome do modelo que gerou a resposta: vai para a linha de ações (hover).

**Sai da tela**
- O botão "Início" duplicado na lateral (o logotipo já volta ao início).
- A zona de soltar fixa: arrastar um arquivo para a lateral continua funcionando, e a zona grande só aparece enquanto não há fontes.
- O aviso fixo "Aguarde a resposta terminar…" no cabeçalho. Ele agora é a dica (title) dos controles bloqueados.
- Contagens técnicas (trechos, KB) na lista de arquivos e no resumo do notebook.

**Ambiguidades: escolhemos a opção conservadora**
- As laterais continuam existindo e redimensionáveis. Só mudou o padrão: abertas a partir de 1280px, recolhidas abaixo disso.
- No celular (<640px), as faixas recolhidas das laterais somem e os dois botões de abrir vão para o cabeçalho da conversa. Na tela larga eles continuam nas faixas, fora do chat.
- Com uma conversa só, o seletor vira apenas o título. "Nova conversa" some, em vez de ficar desabilitado, enquanto a conversa atual está vazia.
- A pergunta sugerida é enviada direto, como no NotebookLM. Ela não é editada antes de enviar.
- O seletor de conversa continua sendo um `<select>` nativo, que é acessível e conhecido. Não criamos um combobox próprio.
- As confirmações de exclusão continuam sendo `window.confirm`, que é simples e nunca é aceito sozinho.
- Nenhum endpoint novo. As perguntas sugeridas usam os nomes dos arquivos (de `/overview`), e as sugestões de material usam `overview.sugestoes`.

## Uma ação primária por estado

| Estado | Ação primária (botão azul) | O resto |
|---|---|---|
| Início com notebooks | "Continuar" no notebook mais recente | Lista dos outros; "Novo notebook" secundário |
| Início vazio | "Criar notebook" | Nada mais |
| Notebook sem fontes | "Adicionar arquivo" (no centro) | Campo de pergunta desabilitado, com o motivo |
| Com fontes, sem mensagens | Perguntas sugeridas + campo de pergunta | Uma sugestão de material ("Gerar resumo") |
| Com mensagens | Campo de pergunta | Ações das mensagens só no hover |
| Revisão de cartões | Mostrar resposta, depois avaliar | Uma carta por vez |

## Mapa de telas

```
Início ─ "Continuar" ──────────────┐
  └ lista de notebooks ────────────┤
                                   ▼
Notebook ┬ Fontes (lateral esq., recolhível) ─ adicionar, marcar quais usar
         ├ Conversa (centro) ─ cabeçalho [conversa ▾] [Nova] [… menu]
         │                    mensagens → chips numerados → popover com o trecho
         │                    campo de pergunta [Enviar | Parar]
         └ Estúdio (lateral dir., recolhível) ─ 3 modos + "Mais tipos"
                                               Revisar (se houver) · Salvos (n)
Diálogos: Renomear · Modelo de IA · Revisão · Item salvo
```

## Regras de componentes

- Use `components/ui`: `Button`, `IconButton`, `Input`, `Select` e `Menu` (novo). Não crie outro estilo de botão.
- Os alvos de toque têm pelo menos 40px (`h-10`). O mínimo absoluto, só em chips de citação no meio do texto, é 24px.
- Há um botão `primary` (azul cheio) por região. Se surgir um segundo, rebaixe-o para `secondary` ou `ghost`.
- O foco é sempre visível (`FOCO` em `estilos.ts`).
- Menus abrem com Enter, Espaço ou ↓; ↑ e ↓ navegam; Esc fecha e devolve o foco ao botão.
- Tudo que só aparece no hover também aparece em `:focus-within`, e fica sempre visível em `@media (hover: none)` (classe `revela-no-hover` em `index.css`).
- Texto com contraste de pelo menos 4.5:1: use slate-700 ou mais escuro no tema claro e slate-300 ou mais claro no escuro.
- Estados obrigatórios em cada controle: hover, foco, desabilitado (com o motivo no `title`), carregando, erro e vazio.
- Cada seção que pode estar vazia esconde o próprio título em vez de mostrar "Nada aqui ainda", exceto quando o vazio é o próximo passo (sem fontes).

## Vocabulário

| Usamos | Evitamos |
|---|---|
| fonte, arquivo, página | referência, trecho, chunk, indexação |
| "Preparando…" (arquivo) | "Processando", "Indexando" |
| "Não foi possível ler" | "Erro na indexação" |
| "Salvar" (no estúdio) | "Salvar no estúdio" repetido em cada resposta |
| "Modelo de IA" | "Modelo" solto no cabeçalho |

## Como evoluir

1. Antes de adicionar um controle visível, pergunte com que frequência ele é usado. Se não for em toda sessão, ele vai para um menu ou um "Mais".
2. Uma funcionalidade nova no estúdio entra em "Mais tipos". Ela só sobe para os 3 principais se substituir um deles.
3. Meça com o script de auditoria (controles visíveis por região, em 390, 1280 e 1440px). A meta é ter no máximo cerca de 5 controles fora das mensagens e do campo de pergunta com as laterais recolhidas.
4. Atalhos de teclado (estilo Linear) são o próximo passo natural, por exemplo `/` para focar a pergunta e `[` e `]` para as laterais. Ainda não foram feitos.
