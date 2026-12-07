"""
VALIDAÇÃO - o senso crítico do sistema sobre o que a IA devolve
==============================================================
Nada que vem da IA é usado direto. Cada resposta passa por aqui:
  - campos com tipo errado são descartados;
  - fatos e categorias que não existem na base são descartados;
  - valores fora de sim / nao / nao_sei são descartados;
  - textos são cortados num tamanho máximo;
  - passos inseguros são removidos (lista de termos proibidos), e o sistema
    avisa quantos foram removidos.
Se a resposta ficar vazia demais para ser útil, quem chama trata como "sem IA".
"""

import unicodedata

from base_conhecimento import CATEGORIAS, FATOS_ENTRADA

VALORES = {"sim": True, "nao": False, "não": False, "nao_sei": None, "não sei": None, "nao sei": None}
CHANCES = {"alta", "media", "baixa"}
MAX_TEXTO = 400

# Passos que a pessoa NUNCA deve fazer sozinha (política F8 do DiagnoPC)
TERMOS_PROIBIDOS = (
    "abrir a fonte", "abra a fonte", "abrir o gabinete", "abra o gabinete", "abrir o notebook",
    "abra o notebook", "desmont", "multimetro", "medir a tensao", "medicao eletrica",
    "formatar", "formate", "formatacao", "desfragment", "chkdsk", "bios", "overclock",
    "undervolt", "aspirador", "regedit", "editor de registro", "desativar o antivirus",
    "desative o antivirus",
)
# Passos que gravam no disco: suspensos quando a triagem pede backup (política de prioridade)
TERMOS_QUE_GRAVAM_NO_DISCO = (
    "limpeza de disco", "liberar espaco", "libere espaco", "apagar", "apague", "excluir",
    "exclua", "instal", "atualiz", "reinstal", "restaurar o sistema", "restauracao do sistema",
    "sensor de armazenamento", "esvazi",
)


def sem_acento(texto):
    return "".join(c for c in unicodedata.normalize("NFD", texto.lower())
                   if unicodedata.category(c) != "Mn")


def _texto(valor, limite=MAX_TEXTO):
    if not isinstance(valor, str):
        return ""
    return " ".join(valor.split())[:limite]


def validar_entendimento(bruto):
    """
    Confere a resposta do pedido ENTENDER.
    Devolve {"resumo", "categorias", "fatos", "detalhes", "descartados"}.
    """
    if not isinstance(bruto, dict):
        return None
    descartados = []

    fatos = {}
    for nome, valor in (bruto.get("fatos") or {}).items() if isinstance(bruto.get("fatos"), dict) else []:
        chave = sem_acento(valor).strip() if isinstance(valor, str) else None
        if nome not in FATOS_ENTRADA:
            descartados.append(f"fato desconhecido: {nome}")
        elif chave not in VALORES:
            descartados.append(f"valor inválido para {nome}: {valor!r}")
        else:
            fatos[nome] = VALORES[chave]

    categorias = []
    for c in bruto.get("categorias") or [] if isinstance(bruto.get("categorias"), list) else []:
        c = str(c).strip()
        if c in CATEGORIAS and c not in categorias:
            categorias.append(c)
        elif c not in CATEGORIAS:
            descartados.append(f"categoria desconhecida: {c}")

    detalhes = [_texto(d, 200) for d in (bruto.get("detalhes") or [])
                if isinstance(bruto.get("detalhes"), list) and _texto(d, 200)][:5]

    return {
        "resumo": _texto(bruto.get("resumo"), 300),
        "categorias": categorias[:3],
        "fatos": fatos,
        "detalhes": detalhes,
        "descartados": descartados,
    }


def passo_inseguro(passo, disco_suspeito):
    normal = sem_acento(passo)
    if any(t in normal for t in TERMOS_PROIBIDOS):
        return True
    if disco_suspeito and any(t in normal for t in TERMOS_QUE_GRAVAM_NO_DISCO):
        return True
    return False


def validar_analise(bruto, disco_suspeito=False):
    """
    Confere a resposta do pedido ANALISAR e remove passos inseguros.
    Devolve {"causas", "passos", "concorda", "comentario", "passos_removidos"} ou None.
    """
    if not isinstance(bruto, dict):
        return None

    causas = []
    for item in bruto.get("causas") or [] if isinstance(bruto.get("causas"), list) else []:
        if not isinstance(item, dict):
            continue
        causa = _texto(item.get("causa"), 150)
        chance = sem_acento(item.get("chance", "")) if isinstance(item.get("chance"), str) else ""
        if causa:
            causas.append({
                "causa": causa,
                "explicacao": _texto(item.get("explicacao")),
                "chance": chance if chance in CHANCES else "nao informada",
            })

    passos, removidos = [], []
    for passo in bruto.get("passos") or [] if isinstance(bruto.get("passos"), list) else []:
        texto = _texto(passo, 300)
        if not texto:
            continue
        (removidos if passo_inseguro(texto, disco_suspeito) else passos).append(texto)

    concorda = bruto.get("concorda_com_triagem")
    if not causas and not passos:
        return None
    return {
        "causas": causas[:4],
        "passos": passos[:6],
        "concorda": concorda if isinstance(concorda, bool) else None,
        "comentario": _texto(bruto.get("comentario"), 300),
        "passos_removidos": removidos,
    }
