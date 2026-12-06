import json

import pytest
from fastapi.testclient import TestClient

pytest.importorskip("chromadb")

import chromadb  # noqa: E402

from app import rag  # noqa: E402
from app.rag import NOT_FOUND_MESSAGE, RAGManager, build_trechos, build_where  # noqa: E402
import app.main as main  # noqa: E402
import app.metadata as metadata  # noqa: E402

NB = "44444444-4444-4444-8444-444444444444"


def hist_conv_id():
    return metadata.metadata_manager.get_notebook(NB)["conversas"][0]["id"]


class FakeCol:
    """Coleção falsa que guarda os kwargs recebidos por query()."""

    def __init__(self, distances, textos=None):
        self.distances = distances
        self.docs = textos or [f"trecho {i}" for i in range(len(distances))]
        self.metas = [{"source": "rede.pdf", "page": 90 + i} for i in range(len(distances))]
        self.ids = [f"rede.pdf_{i}_abc" for i in range(len(distances))]
        self.query_kwargs = {}

    def count(self):
        return len(self.docs)

    def get(self, include=None, **kw):
        return {"ids": self.ids, "documents": self.docs, "metadatas": self.metas}

    def query(self, query_texts, n_results, **kw):
        self.query_kwargs = kw
        return {"ids": [self.ids[:n_results]], "documents": [self.docs[:n_results]],
                "metadatas": [self.metas[:n_results]], "distances": [self.distances[:n_results]]}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("RELEVANCE_MAX_DISTANCE", "0.5")
    monkeypatch.setattr(metadata, "METADATA_FILE", str(tmp_path / "meta.json"))
    metadata.metadata_manager._ensure_file_exists()
    monkeypatch.setattr(main, "ROOT_UPLOAD_DIR", str(tmp_path / "uploads"))
    metadata.metadata_manager.save_all(
        [{"id": NB, "name": "T", "created_at": "x", "last_model": "", "history": [], "files_status": {}}])
    return TestClient(main.app)


# --- 1) trechos ---

def test_build_trechos_limita_texto():
    out = build_trechos([{"id": "a", "text": "x" * 2000, "source": "a.pdf", "page": 3}])
    assert out[0]["id"] == "a" and out[0]["arquivo"] == "a.pdf" and out[0]["pagina"] == 3
    assert len(out[0]["texto"]) <= 801


def test_query_devolve_trechos_so_dos_relevantes(client, monkeypatch):
    col = FakeCol([0.2, 0.4, 0.9])
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: col)
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": "Resp [rede.pdf, pág. 90]"})
    d = client.post("/query", json={"notebook_id": NB, "question": "x"}).json()
    assert d["encontrado"] is True
    assert d["trechos"] == [
        {"id": "rede.pdf_0_abc", "arquivo": "rede.pdf", "pagina": 90, "texto": "trecho 0"},
        {"id": "rede.pdf_1_abc", "arquivo": "rede.pdf", "pagina": 91, "texto": "trecho 1"},
    ]
    hist = metadata.metadata_manager.get_notebook(NB)["conversas"][0]["mensagens"]
    assert hist[-1]["trechos"] == d["trechos"] and hist[-1]["encontrado"] is True


def test_study_devolve_trechos_e_encontrado(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.1, 0.2]))
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": "ok"})
    d = client.post(f"/notebooks/{NB}/study", json={"modo": "explicar", "tema": "redes"}).json()
    assert d["encontrado"] is True
    assert [t["pagina"] for t in d["trechos"]] == [90, 91]
    assert d["trechos"][0]["id"] == "rede.pdf_0_abc"


# --- 3) encontrado=false ---

def test_query_nao_encontrado_sem_llm(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.9, 1.0]))
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: pytest.fail("não chamar LLM"))
    d = client.post("/query", json={"notebook_id": NB, "question": "x"}).json()
    assert d["encontrado"] is False and d["trechos"] == [] and d["sources"] == []
    assert d["answer"] == NOT_FOUND_MESSAGE


def test_study_nao_encontrado(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.9]))
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: pytest.fail("não chamar LLM"))
    d = client.post(f"/notebooks/{NB}/study", json={"modo": "explicar", "tema": "x"}).json()
    assert d["encontrado"] is False and d["trechos"] == []


# --- 5) filtro por arquivos ---

class _Emb(chromadb.EmbeddingFunction):
    def __init__(self):
        pass

    def __call__(self, input):
        return [[float(len(t) % 7), float(len(t) % 5), 1.0] for t in input]

    @staticmethod
    def name():
        return "emb-teste"

    def get_config(self):
        return {}

    @staticmethod
    def build_from_config(config):
        return _Emb()


def test_filtro_where_in_no_chroma_real():
    client = chromadb.EphemeralClient()
    col = client.get_or_create_collection("teste_where_in", embedding_function=_Emb())
    col.add(ids=["a1", "b1", "c1"], documents=["aaaa", "bbbbb", "cccccc"],
            metadatas=[{"source": "a.pdf", "page": 1}, {"source": "b.pdf", "page": 1}, {"source": "c.md", "page": 1}])
    res = col.query(query_texts=["aaaa"], n_results=3, where=build_where(["a.pdf", "c.md"]))
    assert sorted(m["source"] for m in res["metadatas"][0]) == ["a.pdf", "c.md"]
    res = col.query(query_texts=["aaaa"], n_results=3, where=build_where(["b.pdf"]))
    assert [m["source"] for m in res["metadatas"][0]] == ["b.pdf"]
    assert sorted(col.get(where=build_where(["a.pdf", "b.pdf"]))["ids"]) == ["a1", "b1"]


def test_query_repassa_where_ao_chroma(client, monkeypatch):
    col = FakeCol([0.1])
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: col)
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": "ok"})
    client.post("/query", json={"notebook_id": NB, "question": "x", "arquivos": ["rede.pdf", "b.md"]})
    assert col.query_kwargs == {"where": {"source": {"$in": ["rede.pdf", "b.md"]}}}
    client.post("/query", json={"notebook_id": NB, "question": "x"})
    assert col.query_kwargs == {}


def test_arquivos_invalidos(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.1]))
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": "ok"})
    for body in ({"arquivos": []}, {"arquivos": ["../x.pdf"]}, {"arquivos": ["a/b.pdf"]}):
        assert client.post("/query", json={"notebook_id": NB, "question": "x", **body}).status_code == 400
        assert client.post("/query/stream", json={"notebook_id": NB, "question": "x", **body}).status_code == 400
        assert client.post(f"/notebooks/{NB}/study", json={"modo": "resumo", **body}).status_code == 400


# --- 4) streaming ---

def _eventos(resp):
    return [json.loads(l) for l in resp.iter_lines() if l]


def test_stream_ordem_dos_eventos(client, monkeypatch):
    col = FakeCol([0.1, 0.9])
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: col)
    chamadas = []

    def fake(**kw):
        chamadas.append(kw)
        return iter([{"response": "Olá "}, {"response": "mundo [rede.pdf, pág. 90]"}])

    monkeypatch.setattr(main.ollama, "generate", fake)
    with client.stream("POST", "/query/stream", json={"notebook_id": NB, "question": "x", "arquivos": ["rede.pdf"]}) as r:
        assert r.status_code == 200
        ev = _eventos(r)
    assert chamadas[0]["stream"] is True
    assert [e["tipo"] for e in ev] == ["status", "fontes", "status", "token", "token", "fim"]
    assert ev[0]["texto"] == "Buscando nas fontes..."
    assert ev[1]["encontrado"] is True and ev[1]["fontes"] == ["rede.pdf (pág. 90)"]
    assert ev[1]["trechos"][0]["texto"] == "trecho 0"
    assert "".join(e["texto"] for e in ev if e["tipo"] == "token") == "Olá mundo [rede.pdf, pág. 90]"
    assert ev[-1] == {"tipo": "fim", "encontrado": True, "conversa_id": hist_conv_id()}
    assert col.query_kwargs == {"where": {"source": {"$in": ["rede.pdf"]}}}
    hist = metadata.metadata_manager.get_notebook(NB)["conversas"][0]["mensagens"]
    assert hist[-1]["content"] == "Olá mundo [rede.pdf, pág. 90]" and "interrompido" not in hist[-1]


def test_stream_nao_encontrado_nao_chama_llm(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.9, 1.0]))
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: pytest.fail("não chamar LLM"))
    with client.stream("POST", "/query/stream", json={"notebook_id": NB, "question": "x"}) as r:
        ev = _eventos(r)
    assert [e["tipo"] for e in ev] == ["status", "fontes", "fim"]
    assert ev[1]["encontrado"] is False and ev[1]["texto"] == NOT_FOUND_MESSAGE and ev[1]["trechos"] == []
    assert ev[-1] == {"tipo": "fim", "encontrado": False, "conversa_id": hist_conv_id()}


def test_stream_erro_do_ollama(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol([0.1]))

    def boom(**kw):
        raise RuntimeError("ollama fora do ar")

    monkeypatch.setattr(main.ollama, "generate", boom)
    with client.stream("POST", "/query/stream", json={"notebook_id": NB, "question": "x"}) as r:
        ev = _eventos(r)
    assert ev[-1]["tipo"] == "erro" and "ollama fora do ar" in ev[-1]["texto"]
