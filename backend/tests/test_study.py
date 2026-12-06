import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import study
import app.main as main
import app.metadata as metadata


def test_parse_flashcards_bem_formado():
    texto = "Frente: O que é X?\nVerso: Uma coisa [a.pdf, pág. 1]\n\nFrente: Y?\nVerso: Outra"
    assert study.parse_flashcards(texto) == [
        {"frente": "O que é X?", "verso": "Uma coisa [a.pdf, pág. 1]"},
        {"frente": "Y?", "verso": "Outra"},
    ]


def test_parse_flashcards_markdown_e_multilinha():
    texto = "1. **Frente:** Termo\n**Verso:** linha um\ncontinua aqui\n\n2. **Frente**: Outro\n**Verso**: ok"
    cartoes = study.parse_flashcards(texto)
    assert len(cartoes) == 2
    assert cartoes[0] == {"frente": "Termo", "verso": "linha um\ncontinua aqui"}


def test_parse_flashcards_mal_formado():
    assert study.parse_flashcards("Texto livre sem cartões") == []
    assert study.parse_flashcards("") == []
    assert study.parse_flashcards("Verso: sozinho") == []
    assert study.parse_flashcards("Frente: sem verso") == []


def test_validate_modo():
    assert study.validate_modo("resumo") == "resumo"
    with pytest.raises(HTTPException) as e:
        study.validate_modo("inexistente")
    assert e.value.status_code == 400


def test_explicar_exige_tema():
    for tema in (None, "", "   "):
        with pytest.raises(HTTPException) as e:
            study.validate_modo("explicar", tema)
        assert e.value.status_code == 400
    assert study.validate_modo("explicar", "mitose") == "explicar"


def test_sample_evenly_e_contexto():
    chunks = [{"text": "x" * 1000, "source": f"f{i % 3}.pdf", "page": i} for i in range(50)]
    amostra = study.sample_evenly(chunks)
    assert len(amostra) == 10
    assert len({c["source"] for c in amostra}) == 3
    assert len(study.build_context(amostra)) <= study.MAX_CONTEXT_CHARS + 10 * 60


# --- Endpoints ---

NB = "11111111-1111-4111-8111-111111111111"


class FakeCollection:
    def __init__(self, docs):
        self.docs = docs

    def get(self, include=None, **kw):
        return {"documents": [d[0] for d in self.docs], "metadatas": [d[1] for d in self.docs]}

    def count(self):
        return len(self.docs)

    def query(self, query_texts, n_results):
        return {"documents": [[d[0] for d in self.docs][:n_results]], "metadatas": [[d[1] for d in self.docs][:n_results]],
                "distances": [[0.1] * len(self.docs)][:n_results]}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(metadata, "METADATA_FILE", str(tmp_path / "meta.json"))
    metadata.metadata_manager._ensure_file_exists()
    monkeypatch.setattr(main, "ROOT_UPLOAD_DIR", str(tmp_path / "uploads"))
    nb_dir = tmp_path / "uploads" / NB
    nb_dir.mkdir(parents=True)
    (nb_dir / "livro.pdf").write_bytes(b"x" * 2048)
    (nb_dir / "notas.md").write_text("# notas")
    (nb_dir / "quebrado.pdf").write_bytes(b"y")

    nb = {"id": NB, "name": "Teste", "created_at": "2026-01-01", "last_model": "gemma3:4b",
          "history": [{"role": "user", "content": "oi"}],
          "files_status": {"livro.pdf": "ready", "notas.md": "processing", "quebrado.pdf": "error"}}
    metadata.metadata_manager.save_all([nb])

    docs = [
        ("texto a", {"source": "livro.pdf", "page": 1}),
        ("texto b", {"source": "livro.pdf", "page": 7}),
        ("texto c", {"source": "notas.md", "page": 1}),
    ]
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCollection(docs))
    return TestClient(main.app)


def test_overview(client):
    r = client.get(f"/notebooks/{NB}/overview")
    assert r.status_code == 200
    d = r.json()
    assert d["notebook"]["name"] == "Teste"
    assert d["totais"] == {"arquivos": 3, "arquivos_prontos": 1, "trechos_indexados": 3, "paginas": 8, "perguntas_feitas": 1, "conversas": 1}
    livro = next(a for a in d["arquivos"] if a["nome"] == "livro.pdf")
    assert livro["paginas"] == 7 and livro["trechos"] == 2 and livro["tamanho_bytes"] == 2048
    assert next(a for a in d["arquivos"] if a["nome"] == "notas.md")["paginas"] == 1
    textos = [s["texto"] for s in d["sugestoes"]]
    assert len(textos) <= 4
    assert any("Aguarde" in t for t in textos) and any("Reenvie" in t for t in textos)
    assert {"texto": "Crie flashcards para revisar", "modo": "flashcards"} in d["sugestoes"]


def test_overview_colecao_vazia_e_invalida(client, monkeypatch):
    def boom(_id):
        raise RuntimeError("sem coleção")
    monkeypatch.setattr(main.rag_manager, "get_collection", boom)
    d = client.get(f"/notebooks/{NB}/overview").json()
    assert d["totais"]["trechos_indexados"] == 0
    assert client.get("/notebooks/abc/overview").status_code == 400
    assert client.get("/notebooks/22222222-2222-4222-8222-222222222222/overview").status_code == 404


def test_study_flashcards(client, monkeypatch):
    chamadas = []

    def fake_generate(**kw):
        chamadas.append(kw)
        return {"response": "Frente: A?\nVerso: B [livro.pdf, pág. 1]"}

    monkeypatch.setattr(main.ollama, "generate", fake_generate)
    r = client.post(f"/notebooks/{NB}/study", json={"modo": "flashcards"})
    assert r.status_code == 200
    d = r.json()
    assert d["cartoes"] == [{"frente": "A?", "verso": "B [livro.pdf, pág. 1]"}]
    assert chamadas[0]["options"] == {"temperature": 0.2, "num_ctx": 4096, "num_predict": 1536}
    hist = metadata.metadata_manager.get_notebook(NB)["conversas"][0]["mensagens"]
    assert hist[-2]["content"] == "Gerar flashcards" and hist[-1]["role"] == "assistant"


def test_study_flashcards_parse_falho_devolve_texto(client, monkeypatch):
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": "sem formato"})
    d = client.post(f"/notebooks/{NB}/study", json={"modo": "flashcards"}).json()
    assert d["resposta"] == "sem formato" and "cartoes" not in d


def test_study_validacoes(client, monkeypatch):
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": "ok"})
    assert client.post(f"/notebooks/{NB}/study", json={"modo": "xyz"}).status_code == 400
    assert client.post(f"/notebooks/{NB}/study", json={"modo": "explicar"}).status_code == 400
    r = client.post(f"/notebooks/{NB}/study", json={"modo": "explicar", "tema": "mitose"})
    assert r.status_code == 200 and r.json()["modo"] == "explicar"
