import os
import sys

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)


# app.rag cria um RAGManager ao ser importado (cliente Chroma real, que criaria
# backend/chroma_db). Substituímos os clientes por mocks antes de qualquer import
# de app.*, para que os testes não toquem em disco nem em rede.
try:
    from unittest import mock

    import chromadb
    from chromadb.utils import embedding_functions

    chromadb.PersistentClient = mock.MagicMock(name="PersistentClient")
    chromadb.HttpClient = mock.MagicMock(name="HttpClient")
    embedding_functions.DefaultEmbeddingFunction = mock.MagicMock(name="DefaultEmbeddingFunction")
except ImportError:
    pass  # chromadb ausente: testes que dependem dele serão pulados
