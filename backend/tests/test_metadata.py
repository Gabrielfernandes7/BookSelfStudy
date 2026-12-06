import pytest

import app.metadata as metadata_module


@pytest.fixture
def mm(tmp_path, monkeypatch):
    """MetadataManager novo apontando para um arquivo temporário."""
    monkeypatch.setattr(metadata_module, "METADATA_FILE", str(tmp_path / "meta.json"))
    return metadata_module.MetadataManager()


def test_cria_arquivo_vazio(mm):
    assert mm.load_all() == []


def test_create_notebook(mm):
    nb = mm.create_notebook("Cálculo")
    assert nb["name"] == "Cálculo"
    assert nb["conversas"] == [] and "history" not in nb and nb["files_status"] == {}
    assert mm.get_notebook(nb["id"])["name"] == "Cálculo"


def test_historico_limitado_a_30(mm):
    nb = mm.create_notebook("x")
    for i in range(35):
        mm.add_history_message(nb["id"], "user", f"msg {i}")
    hist = mm.get_notebook(nb["id"])["conversas"][0]["mensagens"]
    assert len(hist) == 30
    assert hist[0]["content"] == "msg 5"
    assert hist[-1]["content"] == "msg 34"


def test_historico_guarda_fontes_e_modelo(mm):
    nb = mm.create_notebook("x")
    mm.add_history_message(nb["id"], "assistant", "oi", sources=["a.pdf (p. 1)"], model="m")
    msg = mm.get_notebook(nb["id"])["conversas"][0]["mensagens"][0]
    assert msg["sources"] == ["a.pdf (p. 1)"] and msg["model"] == "m"


def test_clear_history(mm):
    nb = mm.create_notebook("x")
    mm.add_history_message(nb["id"], "user", "a")
    mm.clear_history(nb["id"])
    assert mm.get_notebook(nb["id"])["conversas"][0]["mensagens"] == []


def test_delete_notebook(mm):
    nb = mm.create_notebook("x")
    assert mm.delete_notebook(nb["id"]) is True
    assert mm.get_notebook(nb["id"]) is None
    assert mm.delete_notebook(nb["id"]) is False


def test_update_file_status(mm):
    nb = mm.create_notebook("x")
    mm.update_file_status(nb["id"], "livro.pdf", "processing")
    mm.update_file_status(nb["id"], "livro.pdf", "ready")
    assert mm.get_files_status(nb["id"]) == {"livro.pdf": "ready"}


def test_update_model(mm):
    nb = mm.create_notebook("x")
    mm.update_model(nb["id"], "outro:1b")
    assert mm.get_notebook(nb["id"])["last_model"] == "outro:1b"


def test_json_corrompido_retorna_lista_vazia(mm, tmp_path):
    (tmp_path / "meta.json").write_text("{quebrado")
    assert mm.load_all() == []
