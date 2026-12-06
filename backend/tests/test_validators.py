"""Testa validate_notebook_id / validate_filename de app.main.

Importar app.main tem efeitos colaterais (cria backend/uploads, instancia
RAGManager -> cliente Chroma, importa ollama). Para evitá-los, CHROMA_HOST/PORT
apontam para um servidor inexistente (HttpClient é preguiçoso, sem rede no
import) e os módulos pesados são pulados se não instalados. A pasta
backend/uploads ainda é criada pelo import (código de módulo em main.py).
"""
import uuid

import pytest

for _mod in ("fastapi", "multipart", "pydantic", "fitz", "chromadb", "ollama", "pytesseract", "PIL", "dotenv"):
    pytest.importorskip(_mod)


@pytest.fixture(scope="module")
def main_mod():
    import app.main as m
    return m


def _status(exc_info):
    return exc_info.value.status_code


def test_notebook_id_uuid_valido(main_mod):
    uid = str(uuid.uuid4())
    assert main_mod.validate_notebook_id(uid) == uid


@pytest.mark.parametrize("bad", ["", "..", ".", "abc", "../etc", "123", None])
def test_notebook_id_invalido(main_mod, bad):
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as e:
        main_mod.validate_notebook_id(bad)
    assert _status(e) == 400


@pytest.mark.parametrize("ok", ["livro.pdf", "notas de aula.md", "açaí.pdf", "a"])
def test_filename_valido(main_mod, ok):
    assert main_mod.validate_filename(ok) == ok


@pytest.mark.parametrize("bad", ["", ".", "..", "a/b.pdf", "../x.pdf", "/etc/passwd", "a\\b.pdf", "..\\x"])
def test_filename_invalido(main_mod, bad):
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as e:
        main_mod.validate_filename(bad)
    assert _status(e) == 400
