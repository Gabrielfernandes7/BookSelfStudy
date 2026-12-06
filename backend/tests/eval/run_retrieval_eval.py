"""
Avalia a etapa de RECUPERAÇÃO (retrieval) do RAG com o conjunto de perguntas-gabarito.

Métrica: hit@5 — a fonte esperada (arquivo + página) aparece entre os 5 chunks recuperados?
Não usa o LLM de geração, então é rápido e mede só a busca vetorial.

Uso (a partir da pasta backend/):
    python tests/eval/run_retrieval_eval.py --docs-dir CAMINHO/DOCS \
        --gabarito tests/eval/perguntas_gabarito.json --embedding default
    python tests/eval/run_retrieval_eval.py ... --embedding ollama --modelo embeddinggemma

Por padrão só pontua perguntas com "status": "validado". Use --incluir-rascunho apenas para
testar o script em um smoke test; esses números NÃO são válidos para decisões.
"""
import argparse
import json
import os
import sys
import tempfile
import uuid

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, BACKEND_DIR)

import chromadb  # noqa: E402
from app.rag import RAGManager  # noqa: E402


def build_rag(db_path: str, embedding: str, modelo: str) -> RAGManager:
    os.environ["EMBEDDING_PROVIDER"] = embedding
    if modelo:
        os.environ["EMBEDDING_MODEL"] = modelo
    rag = RAGManager.__new__(RAGManager)  # evita o cliente padrão do app
    rag.client = chromadb.PersistentClient(path=db_path)
    rag.embedding_function = RAGManager._build_embedding_function()
    return rag


def ingest(rag: RAGManager, notebook_id: str, docs_dir: str) -> None:
    for nome in sorted(os.listdir(docs_dir)):
        caminho = os.path.join(docs_dir, nome)
        if nome.endswith(".pdf"):
            paginas = rag.extract_text_from_pdf(caminho)
        elif nome.endswith(".md"):
            paginas = rag.extract_text_from_md(caminho)
        else:
            continue
        rag.add_to_vector_db(notebook_id, rag.chunk_content(paginas), nome)
        print(f"  indexado: {nome}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--docs-dir", required=True)
    parser.add_argument("--gabarito", default=os.path.join(os.path.dirname(__file__), "perguntas_gabarito.json"))
    parser.add_argument("--embedding", choices=["default", "ollama"], default="default")
    parser.add_argument("--modelo", default="", help="modelo de embedding do Ollama (quando --embedding ollama)")
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--incluir-rascunho", action="store_true")
    args = parser.parse_args()

    with open(args.gabarito, encoding="utf-8") as f:
        perguntas = json.load(f)["perguntas"]
    if not args.incluir_rascunho:
        perguntas = [p for p in perguntas if p.get("status") == "validado"]
    if not perguntas:
        print("Nenhuma pergunta 'validado' no gabarito. Valide-as antes de medir (ou use --incluir-rascunho para smoke test).")
        return 1

    with tempfile.TemporaryDirectory() as tmp:
        rag = build_rag(os.path.join(tmp, "chroma"), args.embedding, args.modelo)
        notebook_id = str(uuid.uuid4())
        print(f"Indexando {args.docs_dir} (embedding={args.embedding} {args.modelo})")
        ingest(rag, notebook_id, args.docs_dir)

        acertos = 0
        for p in perguntas:
            esperado = p["fonte_esperada"]
            res = rag.client.get_collection(
                name=f"nb_{notebook_id.replace('-', '')}", embedding_function=rag.embedding_function
            ).query(query_texts=[p["pergunta"]], n_results=args.top_k)
            encontrados = {(m["source"], m["page"]) for m in res["metadatas"][0]}
            ok = (esperado["arquivo"], esperado["pagina"]) in encontrados
            acertos += ok
            print(f"  [{'OK ' if ok else 'ERR'}] #{p['id']} {p['pergunta'][:70]}")

        print(f"\nhit@{args.top_k}: {acertos}/{len(perguntas)} = {acertos / len(perguntas):.0%}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
