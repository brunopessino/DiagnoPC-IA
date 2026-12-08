"""
PROVEDORES DE IA - Gemini com duas reservas
==========================================
Ordem de tentativa (só entram os que tiverem chave no .env):

    1. Gemini (Google)   GEMINI_API_KEY      modelos em GEMINI_MODEL ou lista padrão
    2. Groq              GROQ_API_KEY        modelo em GROQ_MODEL
    3. OpenRouter        OPENROUTER_API_KEY  modelo em OPENROUTER_MODEL

Se um provedor falhar por qualquer motivo (sobrecarga, cota, chave, internet),
o próximo é tentado. Só quando todos falham o DiagnoPC segue sem IA, mostrando
o motivo de cada um. O provedor que funcionou é lembrado durante a execução.
"""

import os
import urllib.request

from . import gemini, openai_compat
from .gemini import ErroIA

RESERVAS = {
    "groq": {
        "nome": "Groq",
        "url": "https://api.groq.com/openai/v1",
        "chave": "GROQ_API_KEY",
        "variavel_modelo": "GROQ_MODEL",
        "modelos": ("llama-3.3-70b-versatile", "llama-3.1-8b-instant"),
    },
    "openrouter": {
        "nome": "OpenRouter",
        "url": "https://openrouter.ai/api/v1",
        "chave": "OPENROUTER_API_KEY",
        "variavel_modelo": "OPENROUTER_MODEL",
        "modelos": ("openrouter/free",),  # roteador que escolhe um modelo gratuito disponível
    },
}
ORDEM = ("gemini", "groq", "openrouter")
_provedor_que_funcionou = None


def _chave(nome_variavel):
    gemini.carregar_env()
    return os.environ.get(nome_variavel, "").strip()


def configurados():
    """Provedores com chave no .env, na ordem de tentativa."""
    lista = []
    for nome in ORDEM:
        if nome == "gemini":
            if gemini.ia_disponivel():
                lista.append(nome)
        elif _chave(RESERVAS[nome]["chave"]):
            lista.append(nome)
    return lista


def ia_disponivel():
    return bool(configurados())


def nomes_configurados():
    return ", ".join("Gemini" if n == "gemini" else RESERVAS[n]["nome"] for n in configurados())


def _modelos_da_reserva(nome):
    info = RESERVAS[nome]
    escolhido = os.environ.get(info["variavel_modelo"], "").strip()
    return (escolhido,) if escolhido else info["modelos"]


def _tentar_reserva(nome, prompt, abrir):
    """Tenta os modelos de uma reserva. Devolve (objeto, rótulo) ou levanta ErroIA."""
    info = RESERVAS[nome]
    chave = _chave(info["chave"])
    falhas = []
    for modelo in _modelos_da_reserva(nome):
        try:
            objeto = openai_compat.perguntar(info["url"], chave, modelo, prompt, abrir=abrir)
            return objeto, f"{info['nome']} / {modelo}"
        except ErroIA as erro:
            falhas.append(f"{modelo}: {erro}")
    raise ErroIA(" | ".join(falhas))


def perguntar_json(prompt, abrir=urllib.request.urlopen):
    """
    Pergunta à primeira IA que responder. Devolve (objeto_json, "Provedor / modelo").
    Levanta ErroIA só se todas as IAs configuradas falharem.
    """
    global _provedor_que_funcionou
    ordem = configurados()
    if not ordem:
        raise ErroIA("nenhuma chave de IA configurada no .env.")
    if _provedor_que_funcionou in ordem:
        ordem.remove(_provedor_que_funcionou)
        ordem.insert(0, _provedor_que_funcionou)
    falhas = []
    for nome in ordem:
        try:
            if nome == "gemini":
                objeto, modelo = gemini.perguntar_json(prompt, abrir=abrir)
                rotulo = f"Gemini / {modelo}"
            else:
                objeto, rotulo = _tentar_reserva(nome, prompt, abrir)
        except ErroIA as erro:
            falhas.append(f"{'Gemini' if nome == 'gemini' else RESERVAS[nome]['nome']}: {erro}")
            continue
        _provedor_que_funcionou = nome
        return objeto, rotulo
    raise ErroIA("nenhuma IA respondeu. " + " || ".join(falhas))


def testar_todos(abrir=urllib.request.urlopen):
    """Testa cada provedor configurado e devolve [(rótulo, resultado)]."""
    if not configurados():
        raise ErroIA("nenhuma chave de IA configurada no .env.")
    resultados = []
    prompt = 'Responda apenas: {"ok": true}'
    for nome in configurados():
        if nome == "gemini":
            resultados += [(f"Gemini / {m}", r) for m, r in gemini.testar_modelos(abrir=abrir)]
            continue
        info = RESERVAS[nome]
        for modelo in _modelos_da_reserva(nome):
            try:
                openai_compat.perguntar(info["url"], _chave(info["chave"]), modelo, prompt, abrir=abrir)
                resultados.append((f"{info['nome']} / {modelo}", "OK, funcionando"))
            except ErroIA as erro:
                resultados.append((f"{info['nome']} / {modelo}", str(erro)))
    return resultados
