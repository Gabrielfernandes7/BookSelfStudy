from datetime import date, timedelta
from typing import Dict

FACILIDADE_INICIAL = 2.5
FACILIDADE_MINIMA = 1.3


def novo_cartao(frente: str, verso: str, hoje: date) -> Dict:
    """Cartão novo: disponível para revisão hoje."""
    return {"frente": frente, "verso": verso, "facilidade": FACILIDADE_INICIAL,
            "intervalo_dias": 0, "repeticoes": 0, "proxima_revisao": hoje.isoformat()}


def aplicar_revisao(cartao: Dict, acertou: bool, hoje: date) -> Dict:
    """SM-2 simplificado, devolve uma cópia atualizada do cartão.

    Acerto (q=4): facilidade' = max(1.3, f + 0.1 - (5-q)*(0.08 + (5-q)*0.02)) = f;
    intervalo 1 dia, depois 6, depois round(intervalo*facilidade). Erro: repeticoes=0,
    intervalo=1 e facilidade = max(1.3, f - 0.2).
    """
    novo = dict(cartao)
    facilidade = float(cartao.get("facilidade", FACILIDADE_INICIAL))
    if acertou:
        repeticoes = int(cartao.get("repeticoes", 0)) + 1
        if repeticoes == 1:
            intervalo = 1
        elif repeticoes == 2:
            intervalo = 6
        else:
            intervalo = round(int(cartao.get("intervalo_dias", 0)) * facilidade)
        q = 4
        facilidade = facilidade + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)
    else:
        repeticoes, intervalo = 0, 1
        facilidade = facilidade - 0.2
    novo["repeticoes"] = repeticoes
    novo["intervalo_dias"] = max(1, intervalo)
    novo["facilidade"] = round(max(FACILIDADE_MINIMA, facilidade), 2)
    novo["proxima_revisao"] = (hoje + timedelta(days=novo["intervalo_dias"])).isoformat()
    return novo
