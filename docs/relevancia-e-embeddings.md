# Relevância das fontes e modelo de embedding

Este documento explica o problema mais traiçoeiro do projeto: **o app responder "Não encontrei nas
referências deste notebook informações sobre isso" para uma pergunta que o documento responde**
(ou, no sentido contrário, responder perguntas sem relação com o material).

## Sintoma

> "o que é uma LLM e por que ela gasta tanta energia?"
> → "Não encontrei nas referências deste notebook informações sobre isso."

O notebook tinha um PDF sobre LLMs. O conteúdo existia; a busca é que não o encontrava.

## Como a decisão é tomada

1. A pergunta vira um vetor (embedding) e o Chroma devolve os 5 trechos mais próximos, cada um com uma
   **distância** (menor = mais parecido). Código: `RAGManager.retrieve` em `backend/app/rag.py`.
2. `filter_relevant` aplica a regra:
   - o **melhor** trecho precisa ter distância `<= RELEVANCE_MAX_DISTANCE` (o "teto"); senão nada passa
     e o app responde com a mensagem de "não encontrei", **sem chamar o modelo de linguagem**;
   - os demais trechos entram se estiverem `<= teto` e `<= melhor + RELEVANCE_MARGIN`.
3. Se algum trecho passa, ele vira o contexto do prompt e a resposta cita arquivo e página.

Ou seja: a recusa vem da **distância**, não do modelo que escreve a resposta. Se a pergunta é recusada,
olhe primeiro as distâncias (veja "Como diagnosticar").

## Causa raiz

O embedding padrão do Chroma (**all-MiniLM-L6-v2**) é treinado quase só em inglês. Com perguntas em
português contra um PDF em inglês, as distâncias ficam enormes:

| Pergunta (português) vs PDF em inglês | Melhor distância (MiniLM) |
|---|---|
| "o que é uma LLM e por que ela gasta tanta energia?" | **1.64** |
| "o que é uma LLM?" | 1.55 |
| a mesma pergunta em inglês | 1.17 |

O teto era 1.0 (depois 1.10). Nenhum trecho passava. E o MiniLM também **não separa** assuntos de fora
do tema (receita de bolo ficava em 0.94–1.31), então nenhum teto fixo funciona: ou recusa perguntas
válidas, ou deixa passar lixo. Subir o teto só troca um erro pelo outro.

## Solução adotada

Usar um embedding **multilíngue** no Ollama: `embeddinggemma-2:270m`.

```
# backend/.env  (este arquivo é local e está no .gitignore)
EMBEDDING_PROVIDER=ollama
EMBEDDING_MODEL=embeddinggemma-2:270m
```

Depois de trocar o modelo é **obrigatório reindexar** (`python reindexar.py`): cada coleção do Chroma
guarda os vetores do modelo com que foi criada, e misturar modelos quebra a busca.

### Valores calibrados (embeddinggemma, distância de cosseno)

Medido num notebook com um PDF em inglês (cheatsheet de LLMs), perguntas em português, melhor trecho
entre os 5 retornados:

| Grupo | Faixa | Exemplos |
|---|---|---|
| Do tema (10 perguntas) | **0.20 – 0.30** | "o que é uma LLM?" 0.207; "o que é RAG e para que serve" 0.301 |
| De fora (8 perguntas) | **0.33 – 0.42** | "cotação do dólar hoje" 0.328; "receita de bolo" 0.389 |

Padrões no código (`DEFAULT_MAX_DISTANCE`, `DEFAULT_MARGIN`): teto **0.315**, margem **0.08**.

**A folga é pequena (~0.03).** Isso vale para este material e estas perguntas. Com outros PDFs a
faixa pode se deslocar. Calibre com os seus (próxima seção).

## Como diagnosticar uma recusa

Dentro de `backend/`, com o venv ativo (somente leitura, não altera nada):

```bash
python calibrar_relevancia.py <notebook_id> "pergunta do tema 1" "pergunta do tema 2" \
    -- "pergunta de fora 1" "pergunta de fora 2"
```

A saída mostra a melhor distância de cada pergunta e sugere um teto entre o maior valor do tema e o
menor de fora. Se as duas faixas **se cruzam**, nenhum teto resolve: o modelo de embedding não separa o
seu material.

Para aplicar um teto diferente sem mexer no código, defina no `backend/.env`
`RELEVANCE_MAX_DISTANCE=...` e (opcional) `RELEVANCE_MARGIN=...`. O backend em modo `--reload` só relê o
`.env` quando um arquivo `.py` muda; na dúvida, reinicie o servidor.

Para descobrir o id do notebook: `GET http://localhost:8000/notebooks`.

## Armadilhas (já caíram aqui)

- **Escala depende da métrica.** A coleção criada com o embedding do Ollama usa distância de
  **cosseno** (valores ~0.2–0.4). Uma coleção de teste criada com L2 dá valores ~0.45–0.85 para as
  mesmas perguntas. Um teto calibrado em L2 (0.62) recusaria ou aceitaria tudo errado na coleção real.
  Sempre meça na coleção real, com `calibrar_relevancia.py`.
- **Trocar o modelo sem reindexar** deixa a busca inconsistente. Rode `python reindexar.py`.
- **`backend/.env` mexe nos testes?** Não: `backend/tests/conftest.py` fixa `EMBEDDING_PROVIDER=default`
  e limpa as variáveis de relevância, para os testes não dependerem da máquina de quem os roda.
- **PDF com texto "espaçado"** (títulos como `L L M F U N D A M E N T A L S`) gera trechos ruins na
  extração. Não é falha do modelo; considere outra fonte do mesmo material.
- **Perguntas sobre vários arquivos de idiomas diferentes** no mesmo notebook são o caso mais frágil
  para o MiniLM. Com o embedding multilíngue o problema some na prática.

## Onde está cada coisa

| O quê | Onde |
|---|---|
| Regra de relevância e padrões | `backend/app/rag.py` (`filter_relevant`, `relevance_max_distance`, `retrieve`) |
| Mensagem de "não encontrei" | `NOT_FOUND_MESSAGE` em `backend/app/rag.py` |
| Reindexar todos os notebooks | `backend/reindexar.py` |
| Medir distâncias | `backend/calibrar_relevancia.py` |
| Variáveis documentadas | `backend/.env.example` |
| Testes da regra | `backend/tests/test_relevance.py` |
