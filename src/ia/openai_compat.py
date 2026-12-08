"""
CLIENTE PARA APIs NO FORMATO DA OPENAI (Groq e OpenRouter) - só biblioteca padrão
===============================================================================
Várias empresas usam o mesmo formato de requisição da OpenAI ("chat/completions").
Por isso, um único cliente atende as duas IAs reserva do DiagnoPC:

    Groq        https://api.groq.com/openai/v1        chave em GROQ_API_KEY
    OpenRouter  https://openrouter.ai/api/v1          chave em OPENROUTER_API_KEY

A chave vai no cabeçalho "Authorization: Bearer ...", nunca na URL.
"""

import json
import urllib.error
import urllib.request

from .gemini import ERROS_TEMPORARIOS, USER_AGENT, ErroIA, eh_tempo_esgotado, extrair_json


def _mensagem_erro_http(erro):
    try:
        detalhe = json.loads(erro.read().decode("utf-8")).get("error", {}).get("message", "")
    except Exception:
        detalhe = ""
    if erro.code == 401:
        return "chave recusada (erro 401). Confira se a chave foi colada inteira no .env."
    if erro.code == 403:
        return f"acesso bloqueado pelo servidor (erro 403). {str(detalhe)[:150]}".strip()
    if erro.code == 429:
        return "limite gratuito atingido por agora (erro 429)."
    if erro.code == 404:
        return "modelo não disponível (erro 404)."
    if erro.code in ERROS_TEMPORARIOS:
        return f"serviço sobrecarregado agora (erro {erro.code})."
    return f"erro {erro.code}. {str(detalhe)[:200]}".strip()


def perguntar(url_base, chave, modelo, prompt, abrir=urllib.request.urlopen, tempo_limite=60):
    """Envia o prompt e devolve o objeto JSON da resposta. Qualquer falha vira ErroIA."""
    corpo = {
        "model": modelo,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2,
    }
    pedido = urllib.request.Request(
        f"{url_base}/chat/completions", data=json.dumps(corpo).encode("utf-8"), method="POST",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {chave}",
                 "User-Agent": USER_AGENT, "X-Title": "DiagnoPC IA"},
    )
    try:
        with abrir(pedido, timeout=tempo_limite) as resposta:
            dados = json.loads(resposta.read().decode("utf-8"))
    except urllib.error.HTTPError as erro:
        raise ErroIA(_mensagem_erro_http(erro))
    except (urllib.error.URLError, TimeoutError, OSError) as erro:
        raise ErroIA("demorou demais para responder." if eh_tempo_esgotado(erro)
                     else "sem resposta (sem internet?).")
    except ValueError:
        raise ErroIA("resposta em formato inesperado.")
    try:
        texto = dados["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise ErroIA("a IA não devolveu resposta.")
    return extrair_json(texto)


# Palavras que indicam modelos que NÃO servem para conversa em texto
# (áudio, voz, moderação, embeddings, sistemas com ferramentas)
NAO_CONVERSA = ("whisper", "tts", "guard", "embed", "orpheus", "playai", "distil", "compound", "transcribe")
# Palavras que indicam modelos maiores/melhores: estes vão para o começo da lista
PREFERIDOS = ("120b", "70b", "versatile", "llama-4", "gpt-oss", "qwen", "kimi")


def listar_modelos(url_base, chave, abrir=urllib.request.urlopen, tempo_limite=20):
    """Pergunta ao provedor quais modelos existem hoje (GET /models). Devolve lista de ids."""
    pedido = urllib.request.Request(
        f"{url_base}/models", method="GET",
        headers={"Authorization": f"Bearer {chave}", "User-Agent": USER_AGENT},
    )
    try:
        with abrir(pedido, timeout=tempo_limite) as resposta:
            dados = json.loads(resposta.read().decode("utf-8"))
    except urllib.error.HTTPError as erro:
        raise ErroIA(_mensagem_erro_http(erro))
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        raise ErroIA("não foi possível listar os modelos.")
    ids = [m.get("id") for m in dados.get("data", []) if isinstance(m, dict)
           and m.get("active", True) is not False]
    return [i for i in ids if isinstance(i, str)]


def escolher_modelos_de_conversa(ids, quantos=3):
    """Filtra modelos de conversa e coloca os maiores primeiro."""
    conversa = [i for i in ids if not any(p in i.lower() for p in NAO_CONVERSA)]
    preferidos = [i for i in conversa if any(p in i.lower() for p in PREFERIDOS)]
    outros = [i for i in conversa if i not in preferidos]
    return (sorted(preferidos) + sorted(outros))[:quantos]
