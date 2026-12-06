import re
from typing import Dict, List, Optional

from fastapi import HTTPException

MAX_CONTEXT_CHARS = 6000  # cabe em num_ctx=4096 junto com o prompt
SAMPLE_SIZE = 10

REGRAS = """REGRAS CRÍTICAS:
1. Responda SOMENTE com base no CONTEXTO abaixo. Não use conhecimento externo.
2. Cite a fonte de cada informação no formato [NOME DO ARQUIVO, pág. X], usando o nome exato que aparece em "TRECHO DE ...". Nunca escreva a palavra "arquivo" no lugar do nome.
3. Se o contexto não for suficiente, diga isso em uma frase e não invente nem cite fontes.
4. Escreva em Português do Brasil, de forma clara e direta."""

# Cada modo: rótulo no histórico, se exige tema e instrução da tarefa
MODOS: Dict[str, Dict] = {
    "resumo": {
        "rotulo": "Gerar resumo",
        "tarefa": "Faça um resumo estruturado do conteúdo, organizado em tópicos (use títulos curtos e listas com marcadores).",
    },
    "conceitos": {
        "rotulo": "Listar conceitos-chave",
        "tarefa": (
            "Monte um glossário dos termos-chave. Para cada termo, use este formato exato:\n"
            "### Nome do termo\nDefinição curta. [NOME DO ARQUIVO, pág. X]\n\n"
            "Liste de 8 a 12 termos."
        ),
    },
    "perguntas": {
        "rotulo": "Gerar perguntas de revisão",
        "tarefa": (
            "Crie 5 perguntas de revisão sobre o conteúdo, cada uma com a resposta logo abaixo, neste formato exato:\n"
            "Pergunta 1: ...\nResposta: ... [NOME DO ARQUIVO, pág. X]\n\nPergunta 2: ...\nResposta: ... [NOME DO ARQUIVO, pág. X]"
        ),
    },
    "flashcards": {
        "rotulo": "Gerar flashcards",
        "tarefa": (
            "Crie 8 flashcards de estudo sobre o conteúdo. Use exatamente este formato, um cartão após o outro:\n"
            "Frente: pergunta ou termo\nVerso: resposta curta [NOME DO ARQUIVO, pág. X]"
        ),
    },
    "quiz": {
        "rotulo": "Gerar quiz",
        "tarefa": (
            "Crie 5 questões de múltipla escolha com 4 alternativas (A a D), com exatamente uma correta. "
            "Use exatamente este formato:\n"
            "Questão 1: enunciado\nA) ...\nB) ...\nC) ...\nD) ...\n"
            "Gabarito: X [NOME DO ARQUIVO, pág. N]\nExplicação: uma frase.\n\n"
            "Depois siga com a Questão 2, e assim por diante."
        ),
    },
    "plano": {
        "rotulo": "Montar plano de estudo",
        "tarefa": "Monte um plano de estudo em etapas numeradas. Em cada etapa diga o que estudar e por quê, citando as fontes.",
    },
    "explicar": {
        "rotulo": "Explicar",
        "tarefa": "Explique o tema \"{tema}\" de forma simples, como para um iniciante. Inclua uma analogia e um exemplo, citando as fontes.",
        "exige_tema": True,
    },
}


def validate_modo(modo: str, tema: Optional[str] = None) -> str:
    """Rejeita modos desconhecidos e exige tema no modo 'explicar'."""
    if modo not in MODOS:
        raise HTTPException(status_code=400, detail=f"Modo de estudo inválido: {modo}.")
    if MODOS[modo].get("exige_tema") and not (tema and tema.strip()):
        raise HTTPException(status_code=400, detail="Informe o tema que você quer que eu explique.")
    return modo


def rotulo_historico(modo: str, tema: Optional[str] = None) -> str:
    rotulo = MODOS[modo]["rotulo"]
    return f"{rotulo}: {tema.strip()}" if modo == "explicar" and tema else rotulo


def sample_evenly(chunks: List[Dict], n: int = SAMPLE_SIZE) -> List[Dict]:
    """Escolhe n trechos espaçados entre todos, para cobrir vários arquivos."""
    if len(chunks) <= n:
        return list(chunks)
    step = len(chunks) / n
    return [chunks[int(i * step)] for i in range(n)]


def format_source(chunk: Dict) -> str:
    return f"{chunk['source']} (pág. {chunk['page']})"


def build_context(chunks: List[Dict], max_chars: int = MAX_CONTEXT_CHARS) -> str:
    """Monta o contexto limitando o tamanho total (cada trecho recebe uma cota)."""
    if not chunks:
        return ""
    cota = max_chars // len(chunks)
    partes = [f"--- TRECHO DE {format_source(c)} ---\n{c['text'][:cota]}" for c in chunks]
    return "\n\n".join(partes)


def unique_sources(chunks: List[Dict]) -> List[str]:
    vistos: List[str] = []
    for c in chunks:
        fonte = format_source(c)
        if fonte not in vistos:
            vistos.append(fonte)
    return vistos


def build_prompt(modo: str, context: str, tema: Optional[str] = None) -> str:
    tarefa = MODOS[modo]["tarefa"].replace("{tema}", (tema or "").strip())
    return f"""Você é um tutor de estudos preciso.

{REGRAS}

TAREFA: {tarefa}

CONTEXTO:
{context}

RESPOSTA (em Português):"""


# Linha "Frente: ..." ou "Verso: ...", tolerando markdown, numeração e marcadores
_CAMPO = re.compile(r"^[\s>*_#\-\d.)]*(frente|verso)\s*\**\s*:\s*\**\s*(.*)$", re.IGNORECASE)


def parse_flashcards(texto: str) -> List[Dict[str, str]]:
    """Extrai cartões {frente, verso} do texto do modelo; ignora blocos incompletos."""
    cartoes: List[Dict[str, str]] = []
    atual: Dict[str, str] = {}
    campo: Optional[str] = None

    def fechar():
        frente, verso = atual.get("frente", "").strip(), atual.get("verso", "").strip()
        if frente and verso:
            cartoes.append({"frente": frente, "verso": verso})

    for linha in (texto or "").splitlines():
        m = _CAMPO.match(linha)
        if m:
            nome, valor = m.group(1).lower(), m.group(2).strip().strip("*").strip()
            if nome == "frente":
                fechar()
                atual = {"frente": valor}
            elif "frente" in atual:
                atual["verso"] = valor
            else:
                continue  # verso sem frente: descarta
            campo = nome
        elif campo and linha.strip():
            # continuação do campo atual em várias linhas
            atual[campo] = f"{atual[campo]}\n{linha.strip()}".strip()
    fechar()
    return cartoes


_QUESTAO = re.compile(r"^[\s>*_#\-]*quest[ãa]o\s*\d*\s*[*_]*\s*[:.)\-]?\s*[*_]*\s*(.*)$", re.IGNORECASE)
_ALTERNATIVA = re.compile(r"^[\s>*_#\-]*\(?([A-Da-d])\s*[*_]*\s*[).:\-]\s*[*_]*\s*(.+)$")
_GABARITO = re.compile(r"^[\s>*_#\-]*gabarito\s*[*_]*\s*:\s*[*_]*\s*\(?([A-Da-d])\b(.*)$", re.IGNORECASE)
_EXPLICACAO = re.compile(r"^[\s>*_#\-]*explica[çc][ãa]o\s*[*_]*\s*:\s*[*_]*\s*(.*)$", re.IGNORECASE)


def parse_quiz(texto: str) -> List[Dict]:
    """Extrai questões {enunciado, alternativas, gabarito, explicacao}; descarta as incompletas."""
    questoes: List[Dict] = []
    atual: Optional[Dict] = None
    campo = "enunciado"

    def fechar():
        if (atual and atual["enunciado"] and len(atual["alternativas"]) >= 2
                and atual["gabarito"] in atual["alternativas"]):
            questoes.append(atual)

    for linha in (texto or "").splitlines():
        if not linha.strip():
            continue
        if m := _QUESTAO.match(linha):
            fechar()
            atual = {"enunciado": m.group(1).strip().strip("*_").strip(), "alternativas": {},
                     "gabarito": "", "explicacao": ""}
            campo = "enunciado"
        elif atual is None:
            continue
        elif m := _GABARITO.match(linha):
            atual["gabarito"] = m.group(1).upper()
            campo = "gabarito"
        elif m := _EXPLICACAO.match(linha):
            atual["explicacao"] = m.group(1).strip().strip("*_").strip()
            campo = "explicacao"
        elif (m := _ALTERNATIVA.match(linha)) and campo in ("enunciado", "alternativas"):
            letra = m.group(1).upper()
            atual["alternativas"][letra] = m.group(2).strip().strip("*_").strip()
            campo = "alternativas"
        elif campo in ("enunciado", "explicacao"):
            atual[campo] = f"{atual[campo]} {linha.strip()}".strip()
        elif campo == "alternativas":
            letra = list(atual["alternativas"])[-1]
            atual["alternativas"][letra] += " " + linha.strip()
    fechar()
    return questoes
