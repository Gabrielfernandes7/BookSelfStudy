import io
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

import app.main as main
import app.metadata as metadata
from app import study
from app.repeticao import aplicar_revisao, novo_cartao

HOJE = date(2026, 1, 10)


# --- repetição espaçada ---

def test_primeiro_acerto_intervalo_1():
    c = aplicar_revisao(novo_cartao("a", "b", HOJE), True, HOJE)
    assert c["intervalo_dias"] == 1 and c["repeticoes"] == 1
    assert c["proxima_revisao"] == (HOJE + timedelta(days=1)).isoformat()


def test_segundo_acerto_intervalo_6_e_depois_multiplica():
    c = novo_cartao("a", "b", HOJE)
    c = aplicar_revisao(aplicar_revisao(c, True, HOJE), True, HOJE)
    assert c["intervalo_dias"] == 6
    c = aplicar_revisao(c, True, HOJE)
    assert c["intervalo_dias"] == 15 and c["repeticoes"] == 3


def test_erro_reseta_repeticoes():
    c = novo_cartao("a", "b", HOJE)
    c = aplicar_revisao(aplicar_revisao(c, True, HOJE), True, HOJE)
    c = aplicar_revisao(c, False, HOJE)
    assert c["repeticoes"] == 0 and c["intervalo_dias"] == 1 and c["facilidade"] == 2.3


def test_facilidade_minima():
    c = novo_cartao("a", "b", HOJE)
    for _ in range(20):
        c = aplicar_revisao(c, False, HOJE)
    assert c["facilidade"] == 1.3


# --- nome do arquivo ---

def test_nome_do_arquivo():
    assert main.nome_do_arquivo("rede_neural_caludio_sa.pdf") == "rede neural caludio sa"
    assert main.nome_do_arquivo("a--b__  c.md") == "a b c"
    assert len(main.nome_do_arquivo("x" * 300 + ".pdf")) == 120


# --- quiz ---

QUIZ = """Questão 1: O que é X?
A) um
B) dois
C) três
D) quatro
Gabarito: B [livro.pdf, pág. 3]
Explicação: Porque sim.

Questão 2: Outra coisa
com duas linhas?
A) a
B) b
C) c
D) d
Gabarito: D
Explicação: Ok.
"""


def test_parse_quiz_bem_formado():
    qs = study.parse_quiz(QUIZ)
    assert len(qs) == 2
    assert qs[0]["alternativas"] == {"A": "um", "B": "dois", "C": "três", "D": "quatro"}
    assert qs[0]["gabarito"] == "B" and qs[0]["explicacao"] == "Porque sim."
    assert qs[1]["enunciado"] == "Outra coisa com duas linhas?"


def test_parse_quiz_markdown():
    texto = ("**Questão 1:** O que é Y?\n\n- A) um\n- B) dois\n**C)** três\nD. quatro\n"
             "**Gabarito:** C [a.pdf, pág. 1]\n**Explicação:** Texto.\n")
    qs = study.parse_quiz(texto)
    assert len(qs) == 1 and qs[0]["enunciado"] == "O que é Y?"
    assert qs[0]["gabarito"] == "C" and qs[0]["alternativas"]["D"] == "quatro"


def test_parse_quiz_lixo():
    assert study.parse_quiz("nada disso é quiz") == []
    assert study.parse_quiz("") == []
    assert study.parse_quiz("Questão 1: sem alternativas\nGabarito: A") == []


# --- endpoints ---

NB = "11111111-1111-1111-1111-111111111111"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(metadata, "METADATA_FILE", str(tmp_path / "meta.json"))
    metadata.metadata_manager._ensure_file_exists()
    monkeypatch.setattr(main, "ROOT_UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setattr(main.rag_manager, "delete_document", lambda *a: None)
    monkeypatch.setattr(main.rag_manager, "is_indexed", lambda *a: False)
    return TestClient(main.app)


def criar(client, **extra):
    return client.post("/notebooks", json={"name": "Novo notebook", **extra}).json()


def test_criar_e_renomear(client):
    nb = criar(client, nome_provisorio=True)
    assert nb["nome_provisorio"] is True
    assert criar(client)["nome_provisorio"] is False
    r = client.patch(f"/notebooks/{nb['id']}", json={"nome": "  Meu   estudo "})
    assert r.status_code == 200 and r.json()["name"] == "Meu estudo" and r.json()["nome_provisorio"] is False
    assert client.patch(f"/notebooks/{nb['id']}", json={"nome": "  "}).status_code == 400
    assert client.patch(f"/notebooks/{nb['id']}", json={"nome": "x" * 121}).status_code == 400
    assert client.patch(f"/notebooks/{NB}", json={"nome": "x"}).status_code == 404


def upload(client, nb_id, nome):
    return client.post(f"/notebooks/{nb_id}/upload", files={"file": (nome, io.BytesIO(nome.encode()), "text/markdown")})


def test_upload_renomeia_so_o_primeiro_arquivo(client, monkeypatch):
    async def nada(*a, **k):
        pass
    monkeypatch.setattr(main, "process_document_background", nada)
    nb = criar(client, nome_provisorio=True)
    r = upload(client, nb["id"], "rede_neural_caludio_sa.md")
    assert r.json()["notebook"]["name"] == "rede neural caludio sa"
    assert r.json()["notebook"]["nome_provisorio"] is False
    r2 = upload(client, nb["id"], "outro_arquivo.md")
    assert r2.json()["notebook"]["name"] == "rede neural caludio sa"


def test_upload_nao_renomeia_nome_definitivo(client, monkeypatch):
    async def nada(*a, **k):
        pass
    monkeypatch.setattr(main, "process_document_background", nada)
    nb = criar(client)
    assert upload(client, nb["id"], "x_y.md").json()["notebook"]["name"] == "Novo notebook"


def test_saidas_crud(client):
    nb = criar(client)["id"]
    base = f"/notebooks/{nb}/saidas"
    r = client.post(base, json={"modo": "resumo", "titulo": "Resumo 1", "conteudo": "texto", "fontes": ["a.pdf (pág. 1)"]})
    assert r.status_code == 200
    s = r.json()
    assert s["cartoes"] == [] and s["fontes"] == ["a.pdf (pág. 1)"] and s["id"] and s["criado_em"]
    s2 = client.post(base, json={"modo": "quiz", "titulo": "Quiz", "conteudo": "q"}).json()
    assert [x["id"] for x in client.get(base).json()] == [s2["id"], s["id"]]
    assert client.post(base, json={"modo": "xx", "titulo": "t", "conteudo": "c"}).status_code == 400
    assert client.post(base, json={"modo": "resumo", "titulo": "t", "conteudo": "c" * 20001}).status_code == 400
    assert client.post(base, json={"modo": "resumo", "titulo": "t", "conteudo": ""}).status_code == 400
    assert client.delete(f"{base}/{s['id']}").status_code == 200
    assert client.delete(f"{base}/{s['id']}").status_code == 404
    assert len(client.get(base).json()) == 1


def test_flashcards_revisao_e_pendentes(client):
    nb = criar(client)["id"]
    base = f"/notebooks/{nb}/saidas"
    s = client.post(base, json={"modo": "flashcards", "titulo": "Cartões", "conteudo": "x",
                                "cartoes": [{"frente": "f1", "verso": "v1"}, {"frente": "f2", "verso": "v2"}]}).json()
    assert s["cartoes"][0]["facilidade"] == 2.5 and s["cartoes"][0]["proxima_revisao"] == date.today().isoformat()
    pend = client.get(f"/notebooks/{nb}/revisoes/pendentes").json()
    assert pend == [{"saida_id": s["id"], "indice": i, "frente": f"f{i+1}", "verso": f"v{i+1}",
                     "titulo_da_saida": "Cartões"} for i in range(2)]
    r = client.post(f"{base}/{s['id']}/cartoes/0/revisao", json={"acertou": True})
    assert r.status_code == 200 and r.json()["intervalo_dias"] == 1
    assert [p["indice"] for p in client.get(f"/notebooks/{nb}/revisoes/pendentes").json()] == [1]
    assert client.post(f"{base}/{s['id']}/cartoes/5/revisao", json={"acertou": True}).status_code == 404
    assert client.post(f"{base}/nao-existe/cartoes/0/revisao", json={"acertou": True}).status_code == 404
    resumo = client.post(base, json={"modo": "resumo", "titulo": "R", "conteudo": "x"}).json()
    assert client.post(f"{base}/{resumo['id']}/cartoes/0/revisao", json={"acertou": True}).status_code == 404


def test_study_quiz_inclui_questoes(client, monkeypatch):
    nb = criar(client)["id"]
    monkeypatch.setattr(main.rag_manager, "get_all_chunks",
                        lambda *a, **k: [{"source": "a.pdf", "page": 1, "text": "t"}])
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": QUIZ})
    d = client.post(f"/notebooks/{nb}/study", json={"modo": "quiz"}).json()
    assert len(d["questoes"]) == 2
    monkeypatch.setattr(main.ollama, "generate", lambda **kw: {"response": "lixo"})
    d = client.post(f"/notebooks/{nb}/study", json={"modo": "quiz"}).json()
    assert d["questoes"] == [] and d["resposta"] == "lixo"
