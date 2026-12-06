import pytest

# app.rag importa estas dependências no topo do módulo; se faltarem, pula.
for _mod in ("fitz", "chromadb", "ollama", "pytesseract", "PIL", "dotenv"):
    pytest.importorskip(_mod)

from app.rag import RAGManager  # noqa: E402


@pytest.fixture
def rag():
    # Evita criar cliente Chroma (__init__): só testamos métodos puros.
    return RAGManager.__new__(RAGManager)


def test_texto_curto_nao_e_dividido(rag):
    out = rag.chunk_content([{"text": "curto", "page": 3}])
    assert out == [{"text": "curto", "page": 3}]


def test_texto_exatamente_no_limite_nao_e_dividido(rag):
    out = rag.chunk_content([{"text": "a" * 1000, "page": 1}])
    assert len(out) == 1


def test_chunks_respeitam_tamanho_maximo(rag):
    text = "".join(chr(65 + (i % 26)) for i in range(2500))
    out = rag.chunk_content([{"text": text, "page": 1}])
    assert len(out) > 1
    assert all(len(c["text"]) <= 1000 for c in out)


def test_chunks_consecutivos_tem_overlap(rag):
    text = " ".join(f"palavra{i}" for i in range(800))  # sem parágrafos: quebra por espaço
    out = rag.chunk_content([{"text": text, "page": 1}])
    assert len(out) > 2
    for a, b in zip(out, out[1:]):
        # o início do próximo chunk repete parte do fim do anterior
        assert b["text"].split(" ")[0] in a["text"].split(" ")


def test_quebra_prefere_paragrafos(rag):
    paras = [f"Parágrafo {i} " + "x" * 300 for i in range(10)]
    text = "\n\n".join(paras)
    out = rag.chunk_content([{"text": text, "page": 1}])
    # cada chunk começa no início de um parágrafo (nenhum corta um parágrafo no meio do título)
    assert all(c["text"].startswith("Parágrafo") for c in out)


def test_nenhum_texto_se_perde(rag):
    words = [f"w{i}" for i in range(600)]
    text = " ".join(words)
    out = rag.chunk_content([{"text": text, "page": 1}])
    for w in words:
        assert any(w in c["text"].split() for c in out), w


def test_preserva_pagina(rag):
    pages = [{"text": "a" * 2500, "page": 7}, {"text": "b", "page": 8}]
    out = rag.chunk_content(pages)
    assert {c["page"] for c in out if c["text"].startswith("a")} == {7}
    assert out[-1] == {"text": "b", "page": 8}


def test_parametros_customizados(rag):
    out = rag.chunk_content([{"text": "x" * 25, "page": 1}], chunk_size=10, overlap=5)
    assert [len(c["text"]) for c in out] == [10, 10, 10, 10]  # starts 0,5,10,15; o último chunk já alcança o fim


def test_extract_text_from_md(rag, tmp_path):
    f = tmp_path / "nota.md"
    f.write_text("# Título\nAção, coração e açúcar.", encoding="utf-8")
    assert rag.extract_text_from_md(str(f)) == [
        {"text": "# Título\nAção, coração e açúcar.", "page": 1}
    ]


def test_extract_text_from_md_arquivo_inexistente(rag, tmp_path):
    assert rag.extract_text_from_md(str(tmp_path / "nao_existe.md")) == []
