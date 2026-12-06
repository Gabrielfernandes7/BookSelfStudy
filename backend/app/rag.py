import fitz  # PyMuPDF
import chromadb
from chromadb.utils import embedding_functions
import ollama
from typing import List, Dict, Optional
import os
import re
import uuid
import logging
import pytesseract
from PIL import Image
import io
from dotenv import load_dotenv

# Carrega variáveis de ambiente (.env)
load_dotenv()

# Configuração de logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Ordem de preferência para quebrar o texto: parágrafo, linha, frase, palavra, caractere
SPLIT_SEPARATORS = ["\n\n", "\n", ". ", " ", ""]

NOT_FOUND_MESSAGE = "Não encontrei nas referências deste notebook informações sobre isso."

# Limiar padrão de distância (menor = mais parecido) por provedor de embedding.
# Medido com perguntas em português contra um PDF de 162 páginas (+ um PDF em inglês):
# - MiniLM (padrão do Chroma, inglês): melhor trecho 0.55-0.96 para perguntas do tema, 1.01-1.07 para
#   perguntas em português sobre o PDF em inglês e 0.94-1.31 fora do tema. A escala NÃO separa bem
#   (sobreposição), então o teto é folgado (1.10) para não recusar perguntas válidas; quem barra o
#   que sobrar é o próprio LLM (ver admite_nao_achou).
# - embeddinggemma (ollama): multilíngue; a coleção usa distância de COSSENO (não L2: a escala é outra).
#   Melhor trecho de 10 perguntas do tema em português sobre um PDF em inglês: 0.20-0.30; de 8 perguntas
#   fora do tema: 0.33-0.42. Folga de só ~0.03, por isso o teto é 0.315. Veja docs/relevancia-e-embeddings.md.
# O teto vale para o MELHOR trecho: se ele passa, a pergunta é respondível. Os demais trechos são
# mantidos só se estiverem até DEFAULT_MARGIN do melhor, para não poluir o contexto com a cauda.
# Calibre com os seus PDFs via RELEVANCE_MAX_DISTANCE e RELEVANCE_MARGIN.
DEFAULT_MAX_DISTANCE = {"default": 1.10, "ollama": 0.315}
DEFAULT_MARGIN = {"default": 0.25, "ollama": 0.08}

# Modelos que não servem para responder em texto sobre os documentos
_UNSUITABLE_MODEL_HINTS = ("code", "coder", "starcoder", "embed", "bge-", "nomic")


def relevance_max_distance() -> float:
    """Distância máxima aceita para um trecho ser considerado relevante (RELEVANCE_MAX_DISTANCE)."""
    raw = os.getenv("RELEVANCE_MAX_DISTANCE")
    if raw:
        try:
            return float(raw)
        except ValueError:
            logger.warning(f"RELEVANCE_MAX_DISTANCE inválido: {raw!r}; usando o padrão.")
    provider = os.getenv("EMBEDDING_PROVIDER", "default").lower()
    return DEFAULT_MAX_DISTANCE.get(provider, DEFAULT_MAX_DISTANCE["default"])


def relevance_margin() -> float:
    """Distância máxima, acima do melhor trecho, para um trecho ainda entrar (RELEVANCE_MARGIN)."""
    raw = os.getenv("RELEVANCE_MARGIN")
    if raw:
        try:
            return float(raw)
        except ValueError:
            logger.warning(f"RELEVANCE_MARGIN inválido: {raw!r}; usando o padrão.")
    provider = os.getenv("EMBEDDING_PROVIDER", "default").lower()
    return DEFAULT_MARGIN.get(provider, DEFAULT_MARGIN["default"])


def filter_relevant(docs: List[str], metas: List[Dict], distances: Optional[List[float]],
                    max_distance: Optional[float] = None, ids: Optional[List[str]] = None,
                    margin: Optional[float] = None) -> List[Dict]:
    """Regra: o melhor trecho precisa ter distância <= limiar (senão nada passa); os demais entram se
    distância <= limiar e, quando `margin` é dado, <= melhor + margem. Sem distâncias, nada é filtrado."""
    limite = relevance_max_distance() if max_distance is None else max_distance
    if distances is None:
        distances = [0.0] * len(docs)
    if ids is None:
        ids = [f"{m['source']}#{i}" for i, m in enumerate(metas)]
    validas = [d for d in distances if d is not None]
    if not validas:
        return []
    melhor = min(validas)
    if melhor > limite:
        return []
    corte = limite if margin is None else min(limite, melhor + max(margin, 0.0))
    return [
        {"id": i, "text": d, "source": m["source"], "page": m.get("page", 1), "distance": dist}
        for i, d, m, dist in zip(ids, docs, metas, distances)
        if dist is not None and dist <= corte
    ]


TRECHO_MAX_CHARS = 800


def build_trechos(chunks: List[Dict], max_chars: int = TRECHO_MAX_CHARS) -> List[Dict]:
    """Trechos expostos ao frontend para verificar as citações: {id, arquivo, pagina, texto}."""
    trechos = []
    for c in chunks:
        texto = c["text"]
        if len(texto) > max_chars:
            texto = texto[:max_chars].rstrip() + "…"
        trechos.append({"id": c.get("id", ""), "arquivo": c["source"], "pagina": c["page"], "texto": texto})
    return trechos


def build_where(arquivos: Optional[List[str]]) -> Optional[Dict]:
    """Filtro do Chroma para restringir a busca aos arquivos escolhidos (None = todos)."""
    if arquivos is None:
        return None
    return {"source": {"$in": list(arquivos)}}


def model_warning(model: Optional[str]) -> Optional[str]:
    """Aviso quando o modelo escolhido é de código/embedding e tende a ignorar as fontes."""
    nome = (model or "").lower()
    if any(h in nome for h in _UNSUITABLE_MODEL_HINTS):
        return (f"O modelo \"{model}\" é voltado a código ou embeddings e costuma ignorar as fontes e "
                "responder com conhecimento próprio. Para estudar seus documentos, escolha um modelo de texto "
                "(ex.: gemma3:4b).")
    return None


class RAGManager:
    def __init__(self):
        # Configuração de Persistência (Modo Local vs Modo Servidor)
        # Se as variáveis de ambiente estiverem presentes, conecta ao servidor remoto (ex: produção)
        # Caso contrário, usa o banco local persistente.
        host = os.getenv("CHROMA_HOST")
        port = os.getenv("CHROMA_PORT")
        
        if host and port:
            logger.info(f"Conectando ao servidor ChromaDB em {host}:{port}")
            self.client = chromadb.HttpClient(host=host, port=int(port))
        else:
            db_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "chroma_db")
            logger.info(f"Usando ChromaDB Local em {db_path}")
            self.client = chromadb.PersistentClient(path=db_path)

        self.embedding_function = self._build_embedding_function()

    @staticmethod
    def _build_embedding_function():
        """
        Escolhe o modelo de embedding.
        - EMBEDDING_PROVIDER=default (padrão): all-MiniLM do Chroma (roda local, focado em inglês).
        - EMBEDDING_PROVIDER=ollama: usa um modelo de embedding no Ollama (ex: EMBEDDING_MODEL=embeddinggemma).
        ATENÇÃO: cada coleção guarda o modelo com que foi criada. Ao trocar de provedor, reindexe
        os notebooks (remova os arquivos e envie-os de novo).
        """
        provider = os.getenv("EMBEDDING_PROVIDER", "default").lower()
        if provider == "ollama":
            model = os.getenv("EMBEDDING_MODEL", "embeddinggemma")
            logger.info(f"Usando embeddings do Ollama: {model}")
            return embedding_functions.OllamaEmbeddingFunction(
                url=os.getenv("OLLAMA_HOST", "http://localhost:11434"),
                model_name=model,
            )
        return embedding_functions.DefaultEmbeddingFunction()

    def get_collection(self, notebook_id: str):
        """Get or create a collection for a specific notebook."""
        clean_id = notebook_id.replace("-", "")
        return self.client.get_or_create_collection(
            name=f"nb_{clean_id}",
            embedding_function=self.embedding_function
        )

    def is_indexed(self, notebook_id: str, doc_id: str) -> bool:
        """Check if a document is already in the notebook's vector database."""
        try:
            collection = self.get_collection(notebook_id)
            results = collection.get(where={"source": doc_id}, limit=1)
            return results and len(results['ids']) > 0
        except Exception as e:
            logger.error(f"Error checking index for {doc_id}: {e}")
            return False

    def extract_text_from_pdf(self, file_path: str) -> List[Dict]:
        """Extrai texto e metadados (página) do PDF, com fallback para OCR."""
        pages_content = []
        try:
            with fitz.open(file_path) as doc:
                for page_num, page in enumerate(doc):
                    text = page.get_text("text").strip()
                    
                    # Heurística de OCR: Se a página tem pouquíssimo texto, pode ser um scan
                    # Documentos jurídicos costumam ter ao menos 50 caracteres por página
                    if len(text) < 50:
                        logger.info(f"Página {page_num + 1} parece ser uma imagem. Iniciando OCR...")
                        ocr_text = self._run_ocr_on_page(page)
                        if ocr_text:
                            text = ocr_text
                    
                    if text:
                        text = re.sub(r'\s+', ' ', text).strip()
                        pages_content.append({
                            "text": text,
                            "page": page_num + 1
                        })
            return pages_content
        except Exception as e:
            logger.error(f"Error extracting PDF {file_path}: {e}")
            return []

    def _run_ocr_on_page(self, page) -> str:
        """Converte a página do PDF em imagem e executa o Tesseract."""
        try:
            # Renderiza a página como imagem (pixmap)
            pix = page.get_pixmap(matrix=fitz.Matrix(2, 2)) # Aumenta a resolução para 2x (melhora OCR)
            img_data = pix.tobytes("png")
            img = Image.open(io.BytesIO(img_data))
            
            # Executa OCR (configurado para Português e Inglês)
            # Nota: Requer tesseract-ocr instalado no sistema (sudo apt install tesseract-ocr)
            text = pytesseract.image_to_string(img, lang='por+eng')
            return text.strip()
        except Exception as e:
            logger.error(f"Falha no OCR da página: {e}")
            return ""

    def extract_text_from_md(self, file_path: str) -> List[Dict]:
        """Extrai texto de Markdown."""
        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                return [{"text": f.read(), "page": 1}]
        except Exception as e:
            logger.error(f"Error reading MD {file_path}: {e}")
            return []

    def chunk_content(self, pages_content: List[Dict], chunk_size: int = 1000, overlap: int = 200) -> List[Dict]:
        """
        Divide o conteúdo em chunks mantendo metadados de origem.
        Implementação inspirada em RecursiveCharacterTextSplitter.
        """
        chunks = []
        for item in pages_content:
            for piece in self._split_recursive(item["text"], chunk_size, overlap, SPLIT_SEPARATORS):
                if piece.strip():
                    chunks.append({"text": piece, "page": item["page"]})
        return chunks

    def _split_recursive(self, text: str, chunk_size: int, overlap: int, separators: List[str]) -> List[str]:
        """Quebra o texto no separador mais "forte" disponível (parágrafo > linha > frase > palavra > caractere)."""
        if len(text) <= chunk_size:
            return [text]

        sep = next((s for s in separators if s == "" or s in text), "")
        rest = separators[separators.index(sep) + 1:] if sep in separators else []
        pieces = text.split(sep) if sep else list(text)

        result: List[str] = []
        good: List[str] = []  # pedaços que já cabem no limite, aguardando serem agrupados
        for piece in pieces:
            if len(piece) <= chunk_size:
                good.append(piece)
                continue
            if good:
                result.extend(self._merge_pieces(good, sep, chunk_size, overlap))
                good = []
            result.extend(self._split_recursive(piece, chunk_size, overlap, rest))
        if good:
            result.extend(self._merge_pieces(good, sep, chunk_size, overlap))
        return result

    @staticmethod
    def _merge_pieces(pieces: List[str], sep: str, chunk_size: int, overlap: int) -> List[str]:
        """Agrupa pedaços até o limite, mantendo no início do próximo chunk os últimos pedaços (overlap)."""
        def length(parts: List[str]) -> int:
            return sum(len(p) for p in parts) + len(sep) * max(len(parts) - 1, 0)

        docs: List[str] = []
        current: List[str] = []
        for piece in pieces:
            if current and length(current + [piece]) > chunk_size:
                docs.append(sep.join(current))
                while current and (length(current) > overlap or length(current + [piece]) > chunk_size):
                    current = current[1:]
            current.append(piece)
        if current:
            docs.append(sep.join(current))
        return docs

    def add_to_vector_db(self, notebook_id: str, chunks: List[Dict], doc_id: str):
        if not chunks:
            return
        try:
            collection = self.get_collection(notebook_id)
            
            documents = [c["text"] for c in chunks]
            metadatas = [{"source": doc_id, "page": c["page"]} for c in chunks]
            ids = [f"{doc_id}_{i}_{uuid.uuid4().hex[:6]}" for i in range(len(chunks))]
            
            collection.add(
                documents=documents,
                metadatas=metadatas,
                ids=ids
            )
            logger.info(f"SUCCESS: Indexed {len(chunks)} chunks for {doc_id}.")
        except Exception as e:
            logger.error(f"CRITICAL ERROR adding to vector DB: {e}")
            raise e

    def delete_document(self, notebook_id: str, doc_id: str):
        try:
            collection = self.get_collection(notebook_id)
            collection.delete(where={"source": doc_id})
        except Exception as e:
            logger.error(f"Error deleting document {doc_id}: {e}")

    def delete_notebook_collection(self, notebook_id: str):
        clean_id = notebook_id.replace("-", "")
        try:
            self.client.delete_collection(name=f"nb_{clean_id}")
        except Exception as e:
            logger.debug(f"Collection not found for deletion: {e}")

    def notebook_stats(self, notebook_id: str) -> Dict:
        """Estatísticas por arquivo (trechos e páginas) com uma única leitura da coleção."""
        vazio = {"trechos": 0, "arquivos": {}}
        try:
            collection = self.get_collection(notebook_id)
            metadatas = collection.get(include=["metadatas"]).get("metadatas") or []
        except Exception as e:
            logger.error(f"Error reading stats for notebook {notebook_id}: {e}")
            return vazio
        arquivos: Dict[str, Dict] = {}
        for meta in metadatas:
            info = arquivos.setdefault(meta["source"], {"trechos": 0, "paginas": 0})
            info["trechos"] += 1
            info["paginas"] = max(info["paginas"], int(meta.get("page", 1)))
        return {"trechos": len(metadatas), "arquivos": arquivos}

    def get_all_chunks(self, notebook_id: str, arquivos: Optional[List[str]] = None) -> List[Dict]:
        """Todos os trechos do notebook (ou dos arquivos escolhidos), ordenados por arquivo e página."""
        try:
            where = build_where(arquivos)
            kwargs = {"where": where} if where else {}
            data = self.get_collection(notebook_id).get(include=["documents", "metadatas"], **kwargs)
        except Exception as e:
            logger.error(f"Error reading chunks for notebook {notebook_id}: {e}")
            return []
        docs, metas = data.get("documents") or [], data.get("metadatas") or []
        ids = data.get("ids") or [f"{m['source']}#{i}" for i, m in enumerate(metas)]
        chunks = [
            {"id": i, "text": doc, "source": meta["source"], "page": meta.get("page", 1)}
            for i, doc, meta in zip(ids, docs, metas)
        ]
        return sorted(chunks, key=lambda c: (c["source"], c["page"]))

    def search_chunks(self, notebook_id: str, query: str, n_results: int = 8,
                      arquivos: Optional[List[str]] = None) -> List[Dict]:
        """Busca semântica que devolve trechos com fonte e página."""
        try:
            collection = self.get_collection(notebook_id)
            count = collection.count()
            if count == 0:
                return []
            kwargs = {"where": build_where(arquivos)} if arquivos is not None else {}
            res = collection.query(query_texts=[query], n_results=min(n_results, count), **kwargs)
            docs, metas = res["documents"][0], res["metadatas"][0]
            distances = (res.get("distances") or [None])[0]
            ids = (res.get("ids") or [None])[0]
        except Exception as e:
            logger.error(f"Error searching chunks: {e}")
            return []
        return filter_relevant(docs, metas, distances, ids=ids, margin=relevance_margin())

    def retrieve(self, notebook_id: str, question: str, n_results: int = 5,
                 arquivos: Optional[List[str]] = None) -> Dict:
        """Busca os trechos relevantes. Devolve {"chunks": [...], "mensagem": texto quando não há o que usar}."""
        collection = self.get_collection(notebook_id)
        count = collection.count()
        if count == 0:
            return {"chunks": [], "mensagem": "Este notebook parece não ter documentos indexados no momento. Por favor, faça o upload de uma referência."}

        kwargs = {"where": build_where(arquivos)} if arquivos is not None else {}
        results = collection.query(query_texts=[question], n_results=min(n_results, count), **kwargs)
        if not results['documents'] or not results['documents'][0]:
            return {"chunks": [], "mensagem": NOT_FOUND_MESSAGE}

        relevantes = filter_relevant(
            results['documents'][0], results['metadatas'][0], (results.get('distances') or [None])[0],
            ids=(results.get('ids') or [None])[0], margin=relevance_margin(),
        )
        # Nada passou do limiar: não chama o LLM nem mostra fontes
        return {"chunks": relevantes, "mensagem": None if relevantes else NOT_FOUND_MESSAGE}

    @staticmethod
    def build_query_prompt(question: str, chunks: List[Dict]) -> str:
        context_parts = [f"--- TRECHO DE {c['source']} (pág. {c['page']}) ---\n{c['text']}" for c in chunks]
        context = "\n\n".join(context_parts)
        return f"""Você é um Assistente de Estudos altamente preciso.
Sua tarefa é responder à pergunta baseando-se EXCLUSIVAMENTE no contexto fornecido.

REGRAS CRÍTICAS:
1. Use apenas o que está no CONTEXTO. Não use conhecimento externo nem escreva código ou exemplos que não estejam nele.
2. Cite o nome do arquivo e a página ao usar uma informação (ex: [Nome do Arquivo, pág. X]).
3. Se o contexto não responder à pergunta, responda apenas, em uma frase: "{NOT_FOUND_MESSAGE}" e não cite nenhuma fonte.
4. Mantenha um tom profissional e direto.

CONTEXTO:
{context}

PERGUNTA: {question}

RESPOSTA (Em Português):"""

    @staticmethod
    def unique_sources(chunks: List[Dict]) -> List[str]:
        fontes: List[str] = []
        for c in chunks:
            info = f"{c['source']} (pág. {c['page']})"
            if info not in fontes:
                fontes.append(info)
        return fontes

    @staticmethod
    def admite_nao_achou(answer: str) -> bool:
        return "não encontrei nas referências" in answer.lower()

    def query(self, notebook_id: str, question: str, model: str = "gemma3:4b", n_results: int = 5,
              arquivos: Optional[List[str]] = None) -> Dict:
        try:
            achado = self.retrieve(notebook_id, question, n_results, arquivos)
            relevantes = achado["chunks"]
            if not relevantes:
                return {"answer": achado["mensagem"], "sources": [], "trechos": [], "encontrado": False}

            prompt = self.build_query_prompt(question, relevantes)
            response = ollama.generate(
                model=model,
                prompt=prompt,
                options={"temperature": 0, "num_ctx": 4096, "num_predict": 1024}  # limita respostas descontroladas
            )
            answer = response['response']
            # Se o próprio modelo disse que não achou, não exibimos fontes como se sustentassem a resposta
            if self.admite_nao_achou(answer):
                return {"answer": answer, "sources": [], "trechos": [], "encontrado": False}

            return {
                "answer": answer,
                "sources": self.unique_sources(relevantes),
                "trechos": build_trechos(relevantes),
                "encontrado": True,
            }
        except Exception as e:
            logger.error(f"Error in RAG query: {e}")
            return {"answer": f"Erro técnico: {str(e)}", "sources": [], "trechos": [], "encontrado": False, "erro": True}

rag_manager = RAGManager()
