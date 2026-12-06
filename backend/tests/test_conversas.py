import json
import os
import sys

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app.main as main  # noqa: E402
import app.metadata as metadata  # noqa: E402

NB = "55555555-5555-4555-8555-555555555555"
OUTRO = "66666666-6666-4666-8666-666666666666"
mm = metadata.metadata_manager


class FakeCol:
    def count(self):
        return 1

    def get(self, include=None, **kw):
        return {"ids": ["a"], "documents": ["texto"], "metadatas": [{"source": "l.pdf", "page": 1}]}

    def query(self, query_texts, n_results, **kw):
        return {"ids": [["a"]], "documents": [["texto"]], "metadatas": [[{"source": "l.pdf", "page": 1}]],
                "distances": [[0.1]]}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("RELEVANCE_MAX_DISTANCE", "0.5")
    monkeypatch.setattr(metadata, "METADATA_FILE", str(tmp_path / "meta.json"))
    mm._ensure_file_exists()
    monkeypatch.setattr(main, "ROOT_UPLOAD_DIR", str(tmp_path / "uploads"))
    mm.save_all([{"id": NB, "name": "T", "created_at": "2026-01-01", "last_model": "", "files_status": {}}])
    monkeypatch.setattr(main.rag_manager, "get_collection", lambda _id: FakeCol())
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": "Resp [l.pdf, pág. 1]"})
    return TestClient(main.app)


def mensagens(cid):
    return mm.get_conversa(NB, cid)["mensagens"]


def test_migracao_history(tmp_path, monkeypatch):
    monkeypatch.setattr(metadata, "METADATA_FILE", str(tmp_path / "meta.json"))
    hist = [{"role": "user", "content": "oi", "sources": [], "model": None}]
    mm.save_all([{"id": NB, "name": "T", "created_at": "2026-01-01", "history": hist},
                 {"id": OUTRO, "name": "V", "created_at": "2026-01-01", "history": []}])
    n = mm.get_notebook(NB)
    assert "history" not in n and len(n["conversas"]) == 1
    assert n["conversas"][0]["titulo"] == "Conversa 1" and n["conversas"][0]["mensagens"] == hist
    assert mm.get_notebook(OUTRO)["conversas"] == []
    with open(metadata.METADATA_FILE) as f:  # persistido, sem history
        assert "history" not in json.load(f)["notebooks"][0]
    assert len(mm.get_notebook(NB)["conversas"]) == 1  # idempotente


def test_crud_conversas(client):
    base = f"/notebooks/{NB}/conversas"
    assert client.get(base).json() == []
    c = client.post(base, json={}).json()
    assert c["titulo"] == "Nova conversa" and c["mensagens"] == []
    c2 = client.post(base, json={"titulo": "Redes"}).json()
    assert c2["titulo"] == "Redes"
    assert client.post(base).status_code == 200
    lista = client.get(base).json()
    assert len(lista) == 3
    assert set(lista[0]) == {"id", "titulo", "criada_em", "atualizada_em", "total_mensagens"}

    assert client.patch(f"{base}/{c['id']}", json={"titulo": "  Novo  "}).json()["titulo"] == "Novo"
    assert client.patch(f"{base}/{c['id']}", json={"titulo": "  "}).status_code == 400
    assert client.patch(f"{base}/{c['id']}", json={"titulo": "x" * 121}).status_code == 400
    assert client.patch(f"{base}/nao-existe", json={"titulo": "a"}).status_code == 404
    assert client.delete(f"{base}/{c['id']}").json()["message"]
    assert client.delete(f"{base}/{c['id']}").status_code == 404
    assert client.get(f"{base}/{c['id']}/mensagens").status_code == 404
    assert client.get(f"/notebooks/{OUTRO}/conversas").status_code == 404


def test_ordem_por_atualizada_em(client):
    a = mm.create_conversa(NB)
    mm.create_conversa(NB)
    mm.add_history_message(NB, "user", "pergunta", conversa_id=a["id"])
    assert [c["id"] for c in client.get(f"/notebooks/{NB}/conversas").json()][0] == a["id"]


def test_query_conversa_explicita_e_titulo(client):
    a = mm.create_conversa(NB)
    b = mm.create_conversa(NB)
    pergunta = "Qual é a diferença entre TCP e UDP no contexto de redes de computadores modernas?"
    d = client.post("/query", json={"notebook_id": NB, "question": pergunta, "conversa_id": a["id"]}).json()
    assert d["conversa_id"] == a["id"] and d["encontrado"] is True
    msgs = mensagens(a["id"])
    assert [m["role"] for m in msgs] == ["user", "assistant"] and msgs[1]["trechos"]
    assert mensagens(b["id"]) == []
    titulo = mm.get_conversa(NB, a["id"])["titulo"]
    assert len(titulo) <= 60 and pergunta.startswith(titulo) and titulo == "Qual é a diferença entre TCP e UDP no contexto de redes de"
    # segundo envio não muda o título
    client.post("/query", json={"notebook_id": NB, "question": "outra", "conversa_id": a["id"]})
    assert mm.get_conversa(NB, a["id"])["titulo"] == titulo


def test_query_sem_conversa_usa_mais_recente_ou_cria(client):
    d = client.post("/query", json={"notebook_id": NB, "question": "oi"}).json()
    assert len(mm.get_notebook(NB)["conversas"]) == 1 and d["conversa_id"] == mm.get_notebook(NB)["conversas"][0]["id"]
    nova = mm.create_conversa(NB)
    d2 = client.post("/query", json={"notebook_id": NB, "question": "x"}).json()
    assert d2["conversa_id"] == nova["id"] and len(mm.get_notebook(NB)["conversas"]) == 2


def test_conversa_inexistente_404(client):
    for rota, corpo in [("/query", {"notebook_id": NB, "question": "x"}),
                        ("/query/stream", {"notebook_id": NB, "question": "x"}),
                        (f"/notebooks/{NB}/study", {"modo": "resumo"})]:
        r = client.post(rota, json={**corpo, "conversa_id": "nada"})
        assert r.status_code == 404, rota
    assert mm.get_notebook(NB)["conversas"] == []


def test_stream_grava_na_conversa_e_devolve_id(client):
    a = mm.create_conversa(NB)
    mm.create_conversa(NB)
    main.ollama.generate = lambda **kw: iter([{"response": "Oi"}, {"response": " mundo"}])
    with client.stream("POST", "/query/stream",
                       json={"notebook_id": NB, "question": "q", "conversa_id": a["id"]}) as r:
        ev = [json.loads(l) for l in r.iter_lines() if l]
    assert ev[-1] == {"tipo": "fim", "encontrado": True, "conversa_id": a["id"]}
    assert [m["content"] for m in mensagens(a["id"])] == ["q", "Oi mundo"]


def test_study_grava_na_conversa(client):
    a = mm.create_conversa(NB)
    d = client.post(f"/notebooks/{NB}/study", json={"modo": "resumo", "conversa_id": a["id"]}).json()
    assert d["conversa_id"] == a["id"] and d["resposta"]
    msgs = mensagens(a["id"])
    assert msgs[0]["content"] == main.study.rotulo_historico("resumo") and msgs[1]["role"] == "assistant"
    assert mm.get_conversa(NB, a["id"])["titulo"] == msgs[0]["content"]


def test_limite_30_por_conversa_e_limpar(client):
    a = mm.create_conversa(NB)
    b = mm.create_conversa(NB)
    for i in range(35):
        mm.add_history_message(NB, "assistant", f"m{i}", conversa_id=a["id"])
    mm.add_history_message(NB, "assistant", "outra", conversa_id=b["id"])
    msgs = client.get(f"/notebooks/{NB}/conversas/{a['id']}/mensagens").json()
    assert len(msgs) == 30 and msgs[0]["content"] == "m5"
    assert client.delete(f"/notebooks/{NB}/conversas/{a['id']}/mensagens").status_code == 200
    assert mensagens(a["id"]) == [] and len(mensagens(b["id"])) == 1
    assert mm.get_conversa(NB, a["id"]) is not None


def test_overview_e_listas_sem_mensagens(client):
    a = mm.create_conversa(NB)
    b = mm.create_conversa(NB)
    mm.add_history_message(NB, "user", "p1", conversa_id=a["id"])
    mm.add_history_message(NB, "user", "p2", conversa_id=b["id"])
    mm.add_history_message(NB, "assistant", "r", conversa_id=b["id"])
    t = client.get(f"/notebooks/{NB}/overview").json()["totais"]
    assert t["perguntas_feitas"] == 2 and t["conversas"] == 2
    lista = client.get("/notebooks").json()
    n = next(x for x in lista if x["id"] == NB)
    assert "history" not in n and all("mensagens" not in c for c in n["conversas"])
    assert {c["id"]: c["total_mensagens"] for c in n["conversas"]} == {a["id"]: 1, b["id"]: 2}
    assert "titulo" in n["conversas"][0] and "atualizada_em" in n["conversas"][0]
    novo = client.post("/notebooks", json={"name": "Novo"}).json()
    assert novo["conversas"] == [] and "history" not in novo


def test_excluir_notebook_leva_conversas(client, monkeypatch):
    monkeypatch.setattr(main.rag_manager, "delete_notebook_collection", lambda _id: None)
    c = mm.create_conversa(NB)
    assert client.delete(f"/notebooks/{NB}").status_code == 200
    assert mm.get_conversa(NB, c["id"]) is None
