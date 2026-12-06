"""Reindexa os arquivos dos notebooks no banco vetorial (ChromaDB).

QUANDO USAR
    Sempre que você trocar o modelo de embedding (EMBEDDING_PROVIDER / EMBEDDING_MODEL no
    backend/.env). Cada coleção do Chroma guarda os vetores do modelo com que foi criada; misturar
    modelos faz a busca falhar ou devolver lixo. Os PDFs em backend/uploads são a fonte da verdade,
    então reindexar é sempre seguro: os vetores são recriados a partir deles.

COMO USAR (dentro de backend/, com o venv ativo)
    python reindexar.py                # todos os notebooks
    python reindexar.py <notebook_id>  # só um

O QUE FAZ, POR NOTEBOOK
    1. Testa o modelo de embedding com um texto (se falhar, para ANTES de apagar qualquer coisa).
    2. Extrai e divide em trechos todos os arquivos de uploads/<id>/ (mesmo caminho do upload).
    3. Só então apaga a coleção antiga e grava a nova.
    Se algo falhar no passo 2, a coleção antiga permanece intacta.
"""
import logging
import os
import sys

from app.metadata import metadata_manager
from app.rag import rag_manager

logging.basicConfig(level=logging.WARNING)

UPLOADS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads")


def preparar(notebook_id: str):
    """Extrai e divide os arquivos do notebook em memória. Devolve [(nome_do_arquivo, trechos)]."""
    pasta = os.path.join(UPLOADS, notebook_id)
    if not os.path.isdir(pasta):
        return []
    preparados = []
    for nome in sorted(os.listdir(pasta)):
        caminho = os.path.join(pasta, nome)
        if not os.path.isfile(caminho) or not nome.lower().endswith((".pdf", ".md")):
            continue
        conteudo = (rag_manager.extract_text_from_pdf(caminho) if nome.lower().endswith(".pdf")
                    else rag_manager.extract_text_from_md(caminho))
        trechos = rag_manager.chunk_content(conteudo)
        if trechos:
            preparados.append((nome, trechos))
    return preparados


def reindexar(notebook_id: str, nome: str) -> None:
    preparados = preparar(notebook_id)
    if not preparados:
        print(f"- {nome}: nenhum arquivo para indexar, nada foi alterado.")
        return
    rag_manager.delete_notebook_collection(notebook_id)
    for arquivo, trechos in preparados:
        rag_manager.add_to_vector_db(notebook_id, trechos, arquivo)
        metadata_manager.update_file_status(notebook_id, arquivo, "ready")
        print(f"- {nome}: {arquivo} -> {len(trechos)} trechos")


def main() -> int:
    try:
        rag_manager.embedding_function(["teste do modelo de embedding"])
    except Exception as erro:  # noqa: BLE001 - qualquer falha aqui deve impedir a limpeza
        print(f"Embedding indisponível ({erro}). Nada foi alterado.")
        return 1

    alvo = sys.argv[1] if len(sys.argv) > 1 else None
    notebooks = [n for n in metadata_manager.load_all() if alvo in (None, n["id"])]
    if not notebooks:
        print("Nenhum notebook encontrado.")
        return 1
    for notebook in notebooks:
        reindexar(notebook["id"], notebook["name"])
    print("Pronto.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
