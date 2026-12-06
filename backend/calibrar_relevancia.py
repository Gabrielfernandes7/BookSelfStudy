"""Mostra as distâncias de busca de perguntas num notebook, para calibrar RELEVANCE_MAX_DISTANCE.

Somente leitura: não altera o banco vetorial nem os metadados.

USO (dentro de backend/, com o venv ativo)
    python calibrar_relevancia.py <notebook_id> "pergunta do tema" "outra do tema" -- "pergunta de fora" ...

    As perguntas antes do `--` são DO TEMA (deveriam ser respondidas); as depois são DE FORA
    (deveriam ser recusadas). Sem `--`, todas são tratadas como do tema.

COMO LER A SAÍDA
    Para cada pergunta, a menor distância (melhor trecho). O app aceita a pergunta se essa distância
    for <= RELEVANCE_MAX_DISTANCE. Um bom teto fica entre o MAIOR valor do tema e o MENOR de fora.
    Se esses valores se cruzam, o modelo de embedding não separa bem o seu material
    (veja docs/relevancia-e-embeddings.md).
"""
import sys

from app.rag import rag_manager, relevance_margin, relevance_max_distance


def melhor_distancia(notebook_id: str, pergunta: str) -> float:
    colecao = rag_manager.get_collection(notebook_id)
    resultado = colecao.query(query_texts=[pergunta], n_results=5, include=["distances"])
    return resultado["distances"][0][0]


def main(argv: list) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 1
    notebook_id, resto = argv[0], argv[1:]
    tema, fora = (resto[:resto.index("--")], resto[resto.index("--") + 1:]) if "--" in resto else (resto, [])

    print(f"Embedding: {type(rag_manager.embedding_function).__name__} | "
          f"teto atual: {relevance_max_distance()} | margem atual: {relevance_margin()}\n")
    maior_tema = menor_fora = None
    for rotulo, perguntas in (("DO TEMA", tema), ("DE FORA", fora)):
        if not perguntas:
            continue
        print(rotulo)
        for pergunta in perguntas:
            d = melhor_distancia(notebook_id, pergunta)
            print(f"  {d:.3f} | {pergunta}")
            if rotulo == "DO TEMA":
                maior_tema = d if maior_tema is None else max(maior_tema, d)
            else:
                menor_fora = d if menor_fora is None else min(menor_fora, d)
    if maior_tema is not None and menor_fora is not None:
        print(f"\nMaior do tema: {maior_tema:.3f} | menor de fora: {menor_fora:.3f}")
        if maior_tema < menor_fora:
            print(f"Teto sugerido: {(maior_tema + menor_fora) / 2:.3f} (folga de {menor_fora - maior_tema:.3f})")
        else:
            print("As faixas se cruzam: nenhum teto separa tudo. Considere outro modelo de embedding.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
