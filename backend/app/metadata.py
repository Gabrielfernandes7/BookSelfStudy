import json
import os
import uuid
from datetime import datetime
from typing import List, Dict, Optional

TITULO_PADRAO = "Nova conversa"
MAX_MENSAGENS = 30

def migrar_notebook(n: Dict) -> bool:
    """Converte o antigo `history` em uma conversa. True se alterou o notebook."""
    if "conversas" in n:
        return n.pop("history", None) is not None
    n["conversas"] = []
    historico = n.pop("history", None)
    if historico:
        agora = n.get("created_at") or datetime.now().isoformat()
        n["conversas"].append({"id": str(uuid.uuid4()), "titulo": "Conversa 1", "criada_em": agora,
                               "atualizada_em": agora, "mensagens": historico[-MAX_MENSAGENS:]})
    return True

METADATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "notebooks_metadata.json")

class MetadataManager:
    def __init__(self):
        self._ensure_file_exists()

    def _ensure_file_exists(self):
        if not os.path.exists(METADATA_FILE):
            with open(METADATA_FILE, "w") as f:
                json.dump({"notebooks": []}, f)

    def load_all(self) -> List[Dict]:
        try:
            with open(METADATA_FILE, "r") as f:
                data = json.load(f)
            notebooks = data.get("notebooks", [])
            if any([migrar_notebook(n) for n in notebooks]):
                self.save_all(notebooks)
            return notebooks
        except (json.JSONDecodeError, FileNotFoundError):
            return []

    def save_all(self, notebooks: List[Dict]):
        with open(METADATA_FILE, "w") as f:
            json.dump({"notebooks": notebooks}, f, indent=4)

    def create_notebook(self, name: str, nome_provisorio: bool = False) -> Dict:
        notebooks = self.load_all()
        new_notebook = {
            "id": str(uuid.uuid4()),
            "name": name,
            "nome_provisorio": nome_provisorio,
            "saidas": [],
            "created_at": datetime.now().isoformat(),
            "last_model": "llama3.2:1b",
            "conversas": [],
            "files_status": {} # Track status of each file: "processing", "ready", "error"
        }
        notebooks.append(new_notebook)
        self.save_all(notebooks)
        return new_notebook

    def rename_notebook(self, notebook_id: str, name: str) -> Optional[Dict]:
        """Renomeia e marca o nome como definitivo."""
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                n["name"] = name
                n["nome_provisorio"] = False
                self.save_all(notebooks)
                return n
        return None

    # --- Saídas salvas (painel Estúdio) ---

    def add_saida(self, notebook_id: str, saida: Dict) -> Optional[Dict]:
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                n.setdefault("saidas", []).append(saida)
                self.save_all(notebooks)
                return saida
        return None

    def list_saidas(self, notebook_id: str) -> List[Dict]:
        n = self.get_notebook(notebook_id)
        saidas = n.get("saidas", []) if n else []
        return sorted(saidas, key=lambda s: s.get("criado_em", ""), reverse=True)

    def delete_saida(self, notebook_id: str, saida_id: str) -> bool:
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                antes = len(n.get("saidas", []))
                n["saidas"] = [s for s in n.get("saidas", []) if s["id"] != saida_id]
                if len(n["saidas"]) < antes:
                    self.save_all(notebooks)
                    return True
        return False

    def update_cartao(self, notebook_id: str, saida_id: str, indice: int, atualizar) -> Optional[Dict]:
        """Aplica atualizar(cartao) ao cartão e salva; None se saída ou índice não existem."""
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] != notebook_id:
                continue
            for s in n.get("saidas", []):
                cartoes = s.get("cartoes") or []
                if s["id"] == saida_id and s.get("modo") == "flashcards" and 0 <= indice < len(cartoes):
                    cartoes[indice] = atualizar(cartoes[indice])
                    self.save_all(notebooks)
                    return cartoes[indice]
        return None

    def update_file_status(self, notebook_id: str, filename: str, status: str):
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                if "files_status" not in n: n["files_status"] = {}
                n["files_status"][filename] = status
                break
        self.save_all(notebooks)

    def get_files_status(self, notebook_id: str) -> Dict[str, str]:
        n = self.get_notebook(notebook_id)
        return n.get("files_status", {}) if n else {}

    def delete_notebook(self, notebook_id: str) -> bool:
        notebooks = self.load_all()
        initial_count = len(notebooks)
        notebooks = [n for n in notebooks if n["id"] != notebook_id]
        if len(notebooks) < initial_count:
            self.save_all(notebooks)
            return True
        return False

    def get_notebook(self, notebook_id: str) -> Optional[Dict]:
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                return n
        return None

    def update_model(self, notebook_id: str, model: str):
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                n["last_model"] = model
                break
        self.save_all(notebooks)

    # --- Conversas ---

    @staticmethod
    def _agora() -> str:
        return datetime.now().isoformat()

    @staticmethod
    def titulo_da_pergunta(texto: str, limite: int = 60) -> str:
        texto = " ".join((texto or "").split())
        if len(texto) <= limite:
            return texto or TITULO_PADRAO
        corte = texto[:limite]
        if texto[limite] != " " and " " in corte:
            corte = corte.rsplit(" ", 1)[0]
        return corte.rstrip(" ,;:.-") or texto[:limite]

    @staticmethod
    def _nova_conversa(titulo: Optional[str] = None, mensagens: Optional[List[Dict]] = None) -> Dict:
        agora = datetime.now().isoformat()
        return {"id": str(uuid.uuid4()), "titulo": titulo or TITULO_PADRAO, "criada_em": agora,
                "atualizada_em": agora, "mensagens": mensagens or []}

    @staticmethod
    def resumo_conversa(c: Dict) -> Dict:
        return {"id": c["id"], "titulo": c["titulo"], "criada_em": c.get("criada_em"),
                "atualizada_em": c.get("atualizada_em"), "total_mensagens": len(c.get("mensagens", []))}

    def list_conversas(self, notebook_id: str) -> Optional[List[Dict]]:
        n = self.get_notebook(notebook_id)
        if n is None:
            return None
        resumos = [self.resumo_conversa(c) for c in n.get("conversas", [])]
        return sorted(resumos, key=lambda c: c["atualizada_em"] or "", reverse=True)

    def create_conversa(self, notebook_id: str, titulo: Optional[str] = None) -> Optional[Dict]:
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                c = self._nova_conversa(titulo)
                n.setdefault("conversas", []).append(c)
                self.save_all(notebooks)
                return c
        return None

    def get_conversa(self, notebook_id: str, conversa_id: str) -> Optional[Dict]:
        n = self.get_notebook(notebook_id)
        for c in (n or {}).get("conversas", []):
            if c["id"] == conversa_id:
                return c
        return None

    def rename_conversa(self, notebook_id: str, conversa_id: str, titulo: str) -> Optional[Dict]:
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                for c in n.get("conversas", []):
                    if c["id"] == conversa_id:
                        c["titulo"] = titulo
                        self.save_all(notebooks)
                        return c
        return None

    def delete_conversa(self, notebook_id: str, conversa_id: str) -> bool:
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                antes = len(n.get("conversas", []))
                n["conversas"] = [c for c in n.get("conversas", []) if c["id"] != conversa_id]
                if len(n["conversas"]) < antes:
                    self.save_all(notebooks)
                    return True
        return False

    def clear_conversa(self, notebook_id: str, conversa_id: str) -> bool:
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                for c in n.get("conversas", []):
                    if c["id"] == conversa_id:
                        c["mensagens"] = []
                        self.save_all(notebooks)
                        return True
        return False

    def resolver_conversa(self, notebook_id: str, conversa_id: Optional[str] = None) -> Optional[str]:
        """Id da conversa a usar: a informada, a mais recente ou uma nova.
        None se o notebook ou a conversa informada não existem."""
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] != notebook_id:
                continue
            conversas = n.setdefault("conversas", [])
            if conversa_id:
                return conversa_id if any(c["id"] == conversa_id for c in conversas) else None
            if conversas:
                return max(conversas, key=lambda c: c.get("atualizada_em") or "")["id"]
            c = self._nova_conversa()
            conversas.append(c)
            self.save_all(notebooks)
            return c["id"]
        return None

    def add_history_message(self, notebook_id: str, role: str, content: str, sources: List[str] = None, model: str = None,
                            trechos: List[Dict] = None, encontrado: Optional[bool] = None,
                            interrompido: bool = False, conversa_id: Optional[str] = None,
                            extras: Optional[Dict] = None):
        """Acrescenta a mensagem à conversa (informada, mais recente ou nova)."""
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] != notebook_id:
                continue
            conversas = n.setdefault("conversas", [])
            if conversa_id:
                conversa = next((c for c in conversas if c["id"] == conversa_id), None)
            elif conversas:
                conversa = max(conversas, key=lambda c: c.get("atualizada_em") or "")
            else:
                conversa = self._nova_conversa()
                conversas.append(conversa)
            if conversa is None:
                return
            msg = {"role": role, "content": content, "sources": sources or [], "model": model}
            if role == "assistant":
                msg["trechos"] = trechos or []
                if encontrado is not None:
                    msg["encontrado"] = encontrado
                if interrompido:
                    msg["interrompido"] = True
                if extras:
                    msg.update(extras)
            elif role == "user" and conversa.get("titulo") == TITULO_PADRAO:
                conversa["titulo"] = self.titulo_da_pergunta(content)
            conversa["mensagens"].append(msg)
            conversa["mensagens"] = conversa["mensagens"][-MAX_MENSAGENS:]
            conversa["atualizada_em"] = self._agora()
            break
        self.save_all(notebooks)

    def clear_history(self, notebook_id: str):
        """Limpa as mensagens de todas as conversas do notebook (mantém as conversas)."""
        notebooks = self.load_all()
        for n in notebooks:
            if n["id"] == notebook_id:
                for c in n.get("conversas", []):
                    c["mensagens"] = []
                break
        self.save_all(notebooks)

metadata_manager = MetadataManager()
