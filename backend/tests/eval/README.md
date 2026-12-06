# Conjunto de perguntas-gabarito (avaliação do RAG)

`perguntas_gabarito.json` é um **modelo em rascunho**. Todas as perguntas têm `"status": "rascunho"`, com placeholders entre colchetes e arquivos fictícios (`SEU_ARQUIVO_*.pdf`, página `0`). Nada ali foi verificado contra documentos reais.

## Como preencher
1. Suba seus PDFs/Markdown reais em um notebook.
2. Para cada item, escreva uma pergunta cuja resposta exista literalmente no documento.
3. Preencha `resposta_esperada` com um trecho curto copiado do documento e `fonte_esperada` com `arquivo` e `pagina` (Markdown usa página 1).
4. Confira manualmente e mude `status` para `"validado"`.
5. Mantenha ao menos uma pergunta `"tipo": "sem_resposta"` para medir alucinação.

## Uso
O arquivo ainda não é consumido por nenhum script. Uma avaliação futura pode, para cada item `validado`, enviar `pergunta` ao endpoint de consulta e comparar a resposta e as fontes retornadas com os campos esperados.
