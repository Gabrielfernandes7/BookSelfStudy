import os
import json
import shutil
import hashlib
import uuid
import asyncio
from fastapi import FastAPI, UploadFile, File, HTTPException, Body, BackgroundTasks, Request
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import ollama
from app.rag import rag_manager, model_warning, build_trechos, NOT_FOUND_MESSAGE
from app.metadata import metadata_manager
from app import study
from datetime import datetime

app = FastAPI(title="BookSelfStudy API")

# Setup paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_UPLOAD_DIR = os.path.join(os.path.dirname(BASE_DIR), "uploads")

os.makedirs(ROOT_UPLOAD_DIR, exist_ok=True)

# Add CORS support
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class QueryRequest(BaseModel):
    notebook_id: str
    question: str
    model: Optional[str] = "gemma3:4b"
    arquivos: Optional[List[str]] = None

class Trecho(BaseModel):
    id: str
    arquivo: str
    pagina: int
    texto: str

class QueryResponse(BaseModel):
    answer: str
    sources: List[str]
    warning: Optional[str] = None
    trechos: List[Trecho] = []
    encontrado: bool = True
    erro: bool = False

class StudyRequest(BaseModel):
    modo: str
    modelo: str = "gemma3:4b"
    tema: Optional[str] = None
    arquivos: Optional[List[str]] = None

class NotebookCreate(BaseModel):
    name: str

def validate_notebook_id(notebook_id: str) -> str:
    """Notebook IDs são UUIDs gerados pelo servidor. Rejeitar outros valores evita path traversal (ex: '..')."""
    try:
        uuid.UUID(notebook_id)
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(status_code=400, detail="ID de notebook inválido.")
    return notebook_id

def validate_filename(filename: str) -> str:
    """Aceita apenas um nome simples de arquivo, sem componentes de diretório."""
    if not filename or filename in (".", "..") or os.path.basename(filename.replace("\\", "/")) != filename:
        raise HTTPException(status_code=400, detail="Nome de arquivo inválido.")
    return filename

def validate_arquivos(arquivos: Optional[List[str]]) -> Optional[List[str]]:
    """None = usar todas as fontes. Lista vazia é recusada; cada nome precisa ser um nome simples de arquivo."""
    if arquivos is None:
        return None
    if len(arquivos) == 0:
        raise HTTPException(status_code=400, detail="Selecione ao menos uma fonte para a conversa.")
    return [validate_filename(a) for a in arquivos]

def get_notebook_upload_dir(notebook_id: str):
    validate_notebook_id(notebook_id)
    path = os.path.join(ROOT_UPLOAD_DIR, notebook_id)
    os.makedirs(path, exist_ok=True)
    return path

def calculate_file_hash(file_path: str) -> str:
    """Calcula o SHA256 do arquivo para identificação única."""
    sha256_hash = hashlib.sha256()
    with open(file_path, "rb") as f:
        for byte_block in iter(lambda: f.read(4096), b""):
            sha256_hash.update(byte_block)
    return sha256_hash.hexdigest()

async def process_document_background(notebook_id: str, file_path: str, filename: str, file_hash: str):
    """Processa o documento em background para não travar o upload."""
    try:
        metadata_manager.update_file_status(notebook_id, filename, "processing")
        
        if filename.endswith('.pdf'):
            content = rag_manager.extract_text_from_pdf(file_path)
        else:
            content = rag_manager.extract_text_from_md(file_path)
            
        chunks = rag_manager.chunk_content(content)
        rag_manager.add_to_vector_db(notebook_id, chunks, filename)
        
        metadata_manager.update_file_status(notebook_id, filename, "ready")
        print(f"Background Process: Sucesso ao indexar {filename}")
    except Exception as e:
        metadata_manager.update_file_status(notebook_id, filename, "error")
        print(f"Background Process Error: {e}")

# --- Notebook Endpoints ---

@app.get("/notebooks")
async def list_notebooks():
    return metadata_manager.load_all()

@app.post("/notebooks")
async def create_notebook(data: NotebookCreate):
    return metadata_manager.create_notebook(data.name)

@app.delete("/notebooks/{notebook_id}")
async def delete_notebook(notebook_id: str):
    validate_notebook_id(notebook_id)
    # 1. Delete vectors
    rag_manager.delete_notebook_collection(notebook_id)
    
    # 2. Delete files
    upload_dir = os.path.join(ROOT_UPLOAD_DIR, notebook_id)
    if os.path.exists(upload_dir):
        shutil.rmtree(upload_dir)
    
    # 3. Delete metadata
    success = metadata_manager.delete_notebook(notebook_id)
    if not success:
        raise HTTPException(status_code=404, detail="Notebook not found")
        
    return {"message": "Notebook deleted successfully"}

@app.get("/models")
async def list_models():
    """Lista modelos disponíveis no Ollama local."""
    try:
        models_info = ollama.list()
        if isinstance(models_info, dict) and 'models' in models_info:
            return [m['name'] for m in models_info['models']]
        elif hasattr(models_info, 'models'):
            return [m.model for m in models_info.models]
        return ["llama3.2:1b", "qwen2.5:1.5b"]
    except Exception as e:
        print(f"Error fetching models: {e}")
        return ["llama3.2:1b", "qwen2.5:1.5b"]

# --- File Endpoints ---

@app.get("/notebooks/{notebook_id}/files/status")
async def get_files_status(notebook_id: str):
    return metadata_manager.get_files_status(notebook_id)

@app.get("/notebooks/{notebook_id}/files")
async def list_files(notebook_id: str):
    upload_dir = get_notebook_upload_dir(notebook_id)
    files = [f for f in os.listdir(upload_dir) if os.path.isfile(os.path.join(upload_dir, f))]
    return {"files": files}

@app.post("/notebooks/{notebook_id}/upload")
async def upload_document(notebook_id: str, background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    filename = validate_filename(file.filename or "")
    if not filename.endswith(('.pdf', '.md')):
        raise HTTPException(status_code=400, detail="Apenas arquivos PDF e Markdown são suportados.")

    upload_dir = get_notebook_upload_dir(notebook_id)
    file_path = os.path.join(upload_dir, filename)
    # Grava em arquivo temporário para comparar o conteúdo antes de substituir a versão atual
    tmp_path = os.path.join(upload_dir, f".upload-{uuid.uuid4().hex}.tmp")

    try:
        with open(tmp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        file_hash = calculate_file_hash(tmp_path)

        # Mesmo nome e mesmo conteúdo, já indexado: nada a fazer
        if (os.path.exists(file_path)
                and calculate_file_hash(file_path) == file_hash
                and rag_manager.is_indexed(notebook_id, filename)):
            os.remove(tmp_path)
            return {"message": f"{filename} já indexado.", "status": "cached"}

        # Arquivo novo ou alterado: remove vetores antigos e substitui o arquivo
        rag_manager.delete_document(notebook_id, filename)
        os.replace(tmp_path, file_path)
    except Exception as e:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        print(f"Upload error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

    # Adiciona o processamento pesado para rodar em background
    background_tasks.add_task(process_document_background, notebook_id, file_path, filename, file_hash)

    return {
        "message": f"Arquivo {filename} recebido. O processamento iniciou em segundo plano.",
        "status": "processing",
        "hash": file_hash
    }

@app.delete("/notebooks/{notebook_id}/files/{filename}")
async def delete_file(notebook_id: str, filename: str):
    validate_filename(filename)
    rag_manager.delete_document(notebook_id, filename)
    upload_dir = get_notebook_upload_dir(notebook_id)
    file_path = os.path.join(upload_dir, filename)
    if os.path.exists(file_path):
        os.remove(file_path)
    return {"message": f"Arquivo {filename} removido"}

# --- Query Endpoints ---

@app.post("/query", response_model=QueryResponse)
async def query_document(request: QueryRequest):
    arquivos = validate_arquivos(request.arquivos)
    try:
        # Add user message to history
        metadata_manager.add_history_message(request.notebook_id, "user", request.question)
        
        # Update last used model
        metadata_manager.update_model(request.notebook_id, request.model)
        
        result = rag_manager.query(request.notebook_id, request.question, model=request.model, arquivos=arquivos)
        
        # Add assistant message to history
        metadata_manager.add_history_message(
            request.notebook_id, 
            "assistant", 
            result["answer"], 
            result["sources"],
            model=request.model,
            trechos=result["trechos"],
            encontrado=result["encontrado"],
        )
        
        return {**result, "warning": model_warning(request.model)}
    except Exception as e:
        print(f"Query error: {e}")
        raise HTTPException(status_code=500, detail=f"Erro no processamento: {str(e)}")

def _evento(dados: dict) -> str:
    return json.dumps(dados, ensure_ascii=False) + "\n"

@app.post("/query/stream")
async def query_stream(request: QueryRequest, http_request: Request):
    """Resposta em streaming (NDJSON): status, fontes, token (vários) e fim."""
    arquivos = validate_arquivos(request.arquivos)
    validate_notebook_id(request.notebook_id)

    async def gerar():
        texto = ""
        trechos: list = []
        encontrado = False
        concluido = False
        stream = None
        try:
            metadata_manager.add_history_message(request.notebook_id, "user", request.question)
            metadata_manager.update_model(request.notebook_id, request.model)
            yield _evento({"tipo": "status", "texto": "Buscando nas fontes..."})

            achado = await asyncio.to_thread(
                rag_manager.retrieve, request.notebook_id, request.question, 5, arquivos
            )
            chunks = achado["chunks"]
            aviso = model_warning(request.model)
            if not chunks:
                mensagem = achado["mensagem"]
                yield _evento({"tipo": "fontes", "fontes": [], "trechos": [], "encontrado": False,
                               "texto": mensagem, "aviso": aviso})
                texto = mensagem
                concluido = True
                yield _evento({"tipo": "fim", "encontrado": False})
                return

            fontes = rag_manager.unique_sources(chunks)
            trechos = build_trechos(chunks)
            encontrado = True
            yield _evento({"tipo": "fontes", "fontes": fontes, "trechos": trechos, "encontrado": True, "aviso": aviso})
            yield _evento({"tipo": "status", "texto": "Gerando resposta..."})

            prompt = rag_manager.build_query_prompt(request.question, chunks)
            stream = await asyncio.to_thread(
                ollama.generate, model=request.model, prompt=prompt, stream=True,
                options={"temperature": 0, "num_ctx": 4096, "num_predict": 1024},
            )
            iterador = iter(stream)
            fim = object()
            while True:
                if await http_request.is_disconnected():
                    break
                parte = await asyncio.to_thread(next, iterador, fim)
                if parte is fim:
                    concluido = True
                    break
                token = parte["response"] if isinstance(parte, dict) else parte.response
                if token:
                    texto += token
                    yield _evento({"tipo": "token", "texto": token})

            if concluido:
                if rag_manager.admite_nao_achou(texto):
                    encontrado, trechos = False, []
                yield _evento({"tipo": "fim", "encontrado": encontrado})
        except Exception as e:
            print(f"Stream error: {e}")
            concluido = True
            texto = ""
            yield _evento({"tipo": "erro", "texto": f"Erro no processamento: {str(e)}"})
        finally:
            if stream is not None and hasattr(stream, "close"):
                try:
                    stream.close()
                except Exception:
                    pass
            if texto:
                fontes_hist = rag_manager.unique_sources(
                    [{"source": t["arquivo"], "page": t["pagina"]} for t in trechos]
                ) if encontrado else []
                metadata_manager.add_history_message(
                    request.notebook_id, "assistant", texto, fontes_hist, model=request.model,
                    trechos=trechos if encontrado else [], encontrado=encontrado, interrompido=not concluido,
                )

    return StreamingResponse(gerar(), media_type="application/x-ndjson")

# --- Overview e modos de estudo ---

def build_suggestions(totais: dict, arquivos: list, has_flashcards: bool) -> list:
    """Sugestões de estudo por regras simples (máximo 4)."""
    sugestoes = []
    processando = sum(1 for a in arquivos if a["status"] == "processing")
    com_erro = any(a["status"] == "error" for a in arquivos)
    prontos = totais["arquivos_prontos"] > 0
    if processando:
        sugestoes.append({"texto": f"Aguarde a indexação de {processando} arquivo(s)", "modo": None})
    if com_erro:
        sugestoes.append({"texto": "Reenvie os arquivos com erro", "modo": None})
    if prontos and totais["perguntas_feitas"] == 0:
        sugestoes.append({"texto": "Comece com um resumo do notebook", "modo": "resumo"})
    if prontos and not has_flashcards:
        sugestoes.append({"texto": "Crie flashcards para revisar", "modo": "flashcards"})
    if prontos:
        sugestoes.append({"texto": "Teste seu entendimento com perguntas", "modo": "perguntas"})
    return sugestoes[:4]

def list_notebook_files(notebook_id: str, statuses: dict, stats: dict) -> list:
    upload_dir = os.path.join(ROOT_UPLOAD_DIR, notebook_id)
    nomes = sorted(f for f in os.listdir(upload_dir) if os.path.isfile(os.path.join(upload_dir, f))) if os.path.isdir(upload_dir) else []
    arquivos = []
    for nome in nomes:
        if nome.startswith("."):
            continue  # temporários de upload
        caminho = os.path.join(upload_dir, nome)
        info = stats["arquivos"].get(nome, {"trechos": 0, "paginas": 0})
        arquivos.append({
            "nome": nome,
            "status": statuses.get(nome),
            "tamanho_bytes": os.path.getsize(caminho),
            "paginas": 1 if nome.endswith(".md") else info["paginas"],
            "trechos": info["trechos"],
            "modificado_em": datetime.fromtimestamp(os.path.getmtime(caminho)).isoformat(),
        })
    return arquivos

@app.get("/notebooks/{notebook_id}/overview")
async def notebook_overview(notebook_id: str):
    validate_notebook_id(notebook_id)
    notebook = metadata_manager.get_notebook(notebook_id)
    if not notebook:
        raise HTTPException(status_code=404, detail="Notebook não encontrado.")

    stats = rag_manager.notebook_stats(notebook_id)
    arquivos = list_notebook_files(notebook_id, notebook.get("files_status", {}), stats)
    historico = notebook.get("history", [])
    totais = {
        "arquivos": len(arquivos),
        "arquivos_prontos": sum(1 for a in arquivos if a["status"] == "ready"),
        "trechos_indexados": stats["trechos"],
        "paginas": sum(a["paginas"] for a in arquivos),
        "perguntas_feitas": sum(1 for m in historico if m.get("role") == "user"),
    }
    flashcards_feitos = any(m.get("role") == "user" and m.get("content") == study.rotulo_historico("flashcards") for m in historico)
    return {
        "notebook": {k: notebook.get(k) for k in ("id", "name", "created_at", "last_model")},
        "totais": totais,
        "arquivos": arquivos,
        "sugestoes": build_suggestions(totais, arquivos, flashcards_feitos),
    }

@app.post("/notebooks/{notebook_id}/study")
async def study_notebook(notebook_id: str, request: StudyRequest):
    validate_notebook_id(notebook_id)
    study.validate_modo(request.modo, request.tema)
    if not metadata_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook não encontrado.")

    arquivos = validate_arquivos(request.arquivos)
    tema = request.tema.strip() if request.tema else None
    if tema:
        chunks = rag_manager.search_chunks(notebook_id, tema, n_results=8, arquivos=arquivos)
    else:
        chunks = study.sample_evenly(rag_manager.get_all_chunks(notebook_id, arquivos))
    if not chunks:
        if tema and rag_manager.notebook_stats(notebook_id)["trechos"] > 0:
            # Há conteúdo, mas nada relevante para o tema: avisa em vez de inventar
            return {"modo": request.modo, "resposta": NOT_FOUND_MESSAGE, "fontes": [], "trechos": [],
                    "encontrado": False, "aviso": model_warning(request.modelo)}
        raise HTTPException(status_code=400, detail="Não há conteúdo indexado neste notebook para estudar.")

    prompt = study.build_prompt(request.modo, study.build_context(chunks), tema)
    try:
        response = ollama.generate(
            model=request.modelo,
            prompt=prompt,
            options={"temperature": 0.2, "num_ctx": 4096, "num_predict": 1536},
        )
    except Exception as e:
        print(f"Study error: {e}")
        raise HTTPException(status_code=500, detail=f"Erro no processamento: {str(e)}")

    texto = response["response"]
    fontes = study.unique_sources(chunks)
    trechos = build_trechos(chunks)
    metadata_manager.update_model(notebook_id, request.modelo)
    metadata_manager.add_history_message(notebook_id, "user", study.rotulo_historico(request.modo, tema))
    metadata_manager.add_history_message(notebook_id, "assistant", texto, fontes, model=request.modelo,
                                         trechos=trechos, encontrado=True)

    resultado = {"modo": request.modo, "resposta": texto, "fontes": fontes, "trechos": trechos,
                 "encontrado": True, "aviso": model_warning(request.modelo)}
    if request.modo == "flashcards":
        cartoes = study.parse_flashcards(texto)
        if cartoes:
            resultado["cartoes"] = cartoes
    return resultado

@app.delete("/notebooks/{notebook_id}/history")
async def clear_notebook_history(notebook_id: str):
    metadata_manager.clear_history(notebook_id)
    return {"message": "Histórico limpo"}

@app.get("/")
async def root():
    return {"message": "BookSelfStudy API is running"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
