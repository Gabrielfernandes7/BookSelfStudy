import pytest
from fastapi.testclient import TestClient

pytest.importorskip("chromadb")

from app import rag  # noqa: E402
from app.rag import RAGManager, NOT_FOUND_MESSAGE, filter_relevant, model_warning, relevance_max_distance  # noqa: E402
import app.main as main  # noqa: E402
import app.metadata as metadata  # noqa: E402

NB = "33333333-3333-4333-8333-333333333333"


class FakeCol:
    def __init__(self, distances):
        self.distances = distances
        self.docs = [f"trecho {i}" for i in range(len(distances))]
        self.metas = [{"source": "rede.pdf", "page": 90 + i} for i in range(len(distances))]

    def count(self):
        return len(self.docs)

    def get(self, include=None, **kw):
        return {"documents": self.docs, "metadatas": self.metas}

    def query(self, query_texts, n_results):
        return {"documents": [self.docs[:n_results]], "metadatas": [self.metas[:n_results]],
                "distances": [self.distances[:n_results]]}


@pytest.fixture
def manager(monkeypatch):
    monkeypatch.setenv("RELEVANCE_MAX_DISTANCE", "0.5")
    return RAGManager()


def test_limiar_via_ambiente(monkeypatch):
    monkeypatch.setenv("RELEVANCE_MAX_DISTANCE", "0.7")
    assert relevance_max_distance() == 0.7
    monkeypatch.setenv("RELEVANCE_MAX_DISTANCE", "lixo")
    monkeypatch.setenv("EMBEDDING_PROVIDER", "ollama")
    assert relevance_max_distance() == rag.DEFAULT_MAX_DISTANCE["ollama"]
    monkeypatch.delenv("RELEVANCE_MAX_DISTANCE")
    monkeypatch.setenv("EMBEDDING_PROVIDER", "default")
    assert relevance_max_distance() == rag.DEFAULT_MAX_DISTANCE["default"]


def test_filter_relevant_corta_acima_do_limiar():
    docs, metas = ["a", "b", "c"], [{"source": "x.pdf", "page": i} for i in (1, 2, 3)]
    out = filter_relevant(docs, metas, [0.2, 0.5, 0.51], max_distance=0.5)
    assert [c["text"] for c in out] == ["a", "b"]
    assert filter_relevant(docs, metas, [0.9, 0.9, 0.9], max_distance=0.5) == []


def test_query_sem_trecho_relevante_nao_chama_llm_nem_mostra_fontes(manager, monkeypatch):
    monkeypatch.setattr(manager, "get_collection", lambda _id: FakeCol([0.8, 0.9, 1.2]))

    def nao_deve_chamar(**kw):
        raise AssertionError("LLM não deveria ser chamado")

    monkeypatch.setattr(rag.ollama, "generate", nao_deve_chamar)
    r = manager.query(NB, "pergunta fora do tema", model="gemma3:4b")
    assert r == {"answer": NOT_FOUND_MESSAGE, "sources": [], "trechos": [], "encontrado": False}


def test_query_usa_so_trechos_relevantes_nas_fontes(manager, monkeypatch):
    monkeypatch.setattr(manager, "get_collection", lambda _id: FakeCol([0.2, 0.4, 0.9]))
    prompts = []

    def fake(**kw):
        prompts.append(kw["prompt"])
        return {"response": "Resposta [rede.pdf, pág. 90]"}

    monkeypatch.setattr(rag.ollama, "generate", fake)
    r = manager.query(NB, "pergunta", model="gemma3:4b")
    assert r["sources"] == ["rede.pdf (pág. 90)", "rede.pdf (pág. 91)"]
    assert "trecho 2" not in prompts[0] and "trecho 1" in prompts[0]


def test_query_modelo_admite_que_nao_achou_limpa_fontes(manager, monkeypatch):
    monkeypatch.setattr(manager, "get_collection", lambda _id: FakeCol([0.2]))
    monkeypatch.setattr(rag.ollama, "generate", lambda **kw: {"response": NOT_FOUND_MESSAGE})
    assert manager.query(NB, "x", model="gemma3:4b")["sources"] == []


def test_search_chunks_filtra(manager, monkeypatch):
    monkeypatch.setattr(manager, "get_collection", lambda _id: FakeCol([0.1, 0.6]))
    assert [c["page"] for c in manager.search_chunks(NB, "tema")] == [90]


def test_model_warning():
    assert model_warning("codellama:7b") and "gemma3:4b" in model_warning("codellama:7b")
    assert model_warning("qwen2.5-coder:7b")
    assert model_warning("gemma3:4b") is None
    assert model_warning(None) is None


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("RELEVANCE_MAX_DISTANCE", "0.5")
    monkeypatch.setattr(metadata, "METADATA_FILE", str(tmp_path / "meta.json"))
    metadata.metadata_manager._ensure_file_exists()
    monkeypatch.setattr(main, "ROOT_UPLOAD_DIR", str(tmp_path / "uploads"))
    metadata.metadata_manager.save_all([{"id": NB, "name": "T", "created_at": "x", "last_model": "", "history": [], "files_status": {}}])
    return TestClient(main.app)


def test_endpoint_query_fora_do_tema_e_aviso_de_modelo(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.9, 1.0]))
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: pytest.fail("não chamar LLM"))
    d = client.post("/query", json={"notebook_id": NB, "question": "x", "model": "codellama:7b"}).json()
    assert d["answer"] == NOT_FOUND_MESSAGE and d["sources"] == []
    assert "codellama" in d["warning"]


def test_study_explicar_sem_trecho_relevante(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.9, 1.0]))
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: pytest.fail("não chamar LLM"))
    r = client.post(f"/notebooks/{NB}/study", json={"modo": "explicar", "tema": "fotossíntese"})
    assert r.status_code == 200
    d = r.json()
    assert d["resposta"] == NOT_FOUND_MESSAGE and d["fontes"] == []


def test_study_explicar_relevante_mantem_nome_real_do_arquivo(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.1, 0.2]))
    prompts = []
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: prompts.append(kw["prompt"]) or {"response": "ok"})
    d = client.post(f"/notebooks/{NB}/study", json={"modo": "explicar", "tema": "redes"}).json()
    assert d["fontes"] == ["rede.pdf (pág. 90)", "rede.pdf (pág. 91)"]
    assert "TRECHO DE rede.pdf (pág. 90)" in prompts[0]


# ---- regra: teto para o melhor trecho + margem em relação ao melhor ----

def _filtra(distancias, **kw):
    docs = [f"t{i}" for i in range(len(distancias))]
    metas = [{"source": "x.pdf", "page": i + 1} for i in range(len(distancias))]
    return [c["text"] for c in filter_relevant(docs, metas, distancias, **kw)]


def test_melhor_trecho_acima_do_teto_recusa_tudo():
    assert _filtra([1.12, 1.13, 1.2], max_distance=1.10, margin=0.25) == []


def test_melhor_trecho_no_teto_aceita_pergunta_em_portugues_contra_fonte_em_ingles():
    # caso medido: melhor 1.065 (antes recusado com teto 1.0)
    assert _filtra([1.065, 1.08, 1.141], max_distance=1.10, margin=0.25) == ["t0", "t1"]


def test_margem_descarta_cauda_distante_do_melhor():
    assert _filtra([0.55, 0.60, 0.68, 0.90], max_distance=1.10, margin=0.15) == ["t0", "t1", "t2"]


def test_margem_nunca_ultrapassa_o_teto():
    assert _filtra([0.9, 1.0, 1.2], max_distance=1.0, margin=0.5) == ["t0", "t1"]


def test_sem_margem_comporta_como_corte_fixo():
    assert _filtra([0.2, 0.5, 0.51], max_distance=0.5) == ["t0", "t1"]


def test_margem_negativa_vira_zero():
    assert _filtra([0.3, 0.31], max_distance=1.0, margin=-1) == ["t0"]


def test_distancia_none_e_ignorada():
    assert _filtra([None, 0.4], max_distance=1.0, margin=0.1) == ["t1"]
    assert _filtra([None, None], max_distance=1.0, margin=0.1) == []


def test_margem_via_ambiente_e_padroes(monkeypatch):
    monkeypatch.delenv("RELEVANCE_MARGIN", raising=False)
    monkeypatch.setenv("EMBEDDING_PROVIDER", "ollama")
    assert rag.relevance_margin() == rag.DEFAULT_MARGIN["ollama"]
    monkeypatch.setenv("EMBEDDING_PROVIDER", "default")
    assert rag.relevance_margin() == rag.DEFAULT_MARGIN["default"]
    monkeypatch.setenv("RELEVANCE_MARGIN", "0.4")
    assert rag.relevance_margin() == 0.4
    monkeypatch.setenv("RELEVANCE_MARGIN", "lixo")
    assert rag.relevance_margin() == rag.DEFAULT_MARGIN["default"]


def test_search_chunks_aplica_margem(manager, monkeypatch):
    monkeypatch.setenv("RELEVANCE_MAX_DISTANCE", "1.0")
    monkeypatch.setenv("RELEVANCE_MARGIN", "0.1")
    monkeypatch.setattr(manager, "get_collection", lambda _id: FakeCol([0.3, 0.38, 0.6]))
    out = manager.search_chunks(NB, "pergunta", n_results=3)
    assert [c["page"] for c in out] == [90, 91]
