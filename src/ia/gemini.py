"""
CLIENTE DA API DO GEMINI (Google) - só biblioteca padrão
=======================================================
- A chave fica na variável de ambiente GEMINI_API_KEY (ou no arquivo .env da
  pasta do projeto, que nunca vai para o GitHub). Ela nunca é escrita no código.
- O modelo pode ser escolhido com a variável GEMINI_MODEL. Sem ela, o cliente tenta
  uma lista de modelos e passa para o próximo se um não existir ou estiver sem cota.
- Qualquer falha vira ErroIA com uma mensagem em português. Quem chama decide
  seguir sem IA: o DiagnoPC nunca depende da IA para funcionar.

Atenção: no plano gratuito, a Google pode usar o conteúdo enviado para melhorar
os produtos dela. Por isso o DiagnoPC envia só o relato do problema e números
das medições, nunca nomes, arquivos ou dados pessoais.
"""

import json
import os
import re
import urllib.error
import urllib.request

URL_BASE = "https://generativelanguage.googleapis.com/v1beta"
# Ordem de tentativa. O Google às vezes lista um modelo mas não o libera para contas
# novas (responde 404); por isso há vários. Para fixar um, use a variável GEMINI_MODEL.
# Os primeiros são os que responderam no teste real (--testar-ia, dez/2026).
MODELOS_PADRAO = (
    "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-lite-latest",
    "gemini-flash-latest", "gemini-2.5-flash", "gemini-2.5-flash-lite",
)
# Alguns servidores bloqueiam programas que não se identificam (resposta 403)
USER_AGENT = "DiagnoPC-IA/1.0 (+https://github.com/brunopessino/DiagnoPC-IA)"
# Erros do lado do Google que costumam ser passageiros (sobrecarga, instabilidade):
# nesses casos vale tentar o próximo modelo da lista
ERROS_TEMPORARIOS = (500, 502, 503, 504)
# Erros em que faz sentido passar para o próximo modelo
ERROS_TENTAR_PROXIMO = (404, 429) + ERROS_TEMPORARIOS
PASTA_PROJETO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


_modelo_que_funcionou = None  # lembrado durante a execução para a segunda chamada ir direto nele


class ErroIA(Exception):
    """Falha ao usar a IA (sem chave, sem internet, cota esgotada, resposta inválida...)."""


def carregar_env(caminho=None):
    """Lê o arquivo .env (CHAVE=valor por linha) sem sobrescrever variáveis já definidas."""
    caminho = caminho or os.path.join(PASTA_PROJETO, ".env")
    if not os.path.isfile(caminho):
        return
    with open(caminho, encoding="utf-8") as arquivo:
        for linha in arquivo:
            linha = linha.strip()
            if not linha or linha.startswith("#") or "=" not in linha:
                continue
            chave, valor = linha.split("=", 1)
            os.environ.setdefault(chave.strip(), valor.strip().strip('"').strip("'"))


def obter_chave():
    carregar_env()
    return os.environ.get("GEMINI_API_KEY", "").strip()


def ia_disponivel():
    return bool(obter_chave())


def modelos_a_tentar():
    escolhido = os.environ.get("GEMINI_MODEL", "").strip()
    return (escolhido,) if escolhido else MODELOS_PADRAO


def _requisicao(url, chave, corpo=None, tempo_limite=60, abrir=urllib.request.urlopen):
    dados = json.dumps(corpo).encode("utf-8") if corpo is not None else None
    pedido = urllib.request.Request(
        url, data=dados, method="POST" if corpo is not None else "GET",
        headers={"Content-Type": "application/json", "x-goog-api-key": chave, "User-Agent": USER_AGENT},
    )
    with abrir(pedido, timeout=tempo_limite) as resposta:
        return json.loads(resposta.read().decode("utf-8"))


def eh_tempo_esgotado(erro):
    """True quando o erro é só demora (o modelo pode estar lento); False se não há conexão."""
    if isinstance(erro, TimeoutError):
        return True
    return isinstance(getattr(erro, "reason", None), TimeoutError)


def _mensagem_erro_http(erro):
    try:
        detalhe = json.loads(erro.read().decode("utf-8")).get("error", {}).get("message", "")
    except Exception:
        detalhe = ""
    if erro.code in (400, 401, 403) and "key" in detalhe.lower():
        return "a chave da API foi recusada. Confira a GEMINI_API_KEY."
    if erro.code == 429:
        return "a cota gratuita da IA acabou por agora. Tente mais tarde."
    if erro.code == 404:
        return "modelo não liberado para esta chave (erro 404)."
    if erro.code in ERROS_TEMPORARIOS:
        return f"modelo sobrecarregado agora (erro {erro.code})."
    return f"a API respondeu com erro {erro.code}. {detalhe[:200]}".strip()


def extrair_json(texto):
    """Aceita JSON puro ou dentro de ```json ... ```; devolve o objeto ou levanta ErroIA."""
    if not isinstance(texto, str):
        raise ErroIA("a IA não devolveu texto.")
    limpo = re.sub(r"^```(?:json)?\s*|\s*```$", "", texto.strip())
    try:
        return json.loads(limpo)
    except json.JSONDecodeError:
        inicio, fim = limpo.find("{"), limpo.rfind("}")
        if inicio != -1 and fim > inicio:
            try:
                return json.loads(limpo[inicio:fim + 1])
            except json.JSONDecodeError:
                pass
    raise ErroIA("a resposta da IA não veio no formato combinado (JSON).")


def texto_da_resposta(resposta):
    try:
        partes = resposta["candidates"][0]["content"]["parts"]
        return "".join(p.get("text", "") for p in partes)
    except (KeyError, IndexError, TypeError):
        motivo = (resposta or {}).get("promptFeedback", {}).get("blockReason")
        raise ErroIA("a IA não devolveu resposta" + (f" (bloqueio: {motivo})." if motivo else "."))


def perguntar_json(prompt, abrir=urllib.request.urlopen, tempo_limite=60):
    """
    Envia o prompt e devolve (objeto_json, modelo_usado).
    Tenta os modelos em ordem; passa para o próximo quando o modelo não existe,
    está sem cota ou está sobrecarregado (erros 5xx). Outros erros (chave errada,
    sem internet) param na hora.
    """
    chave = obter_chave()
    if not chave:
        raise ErroIA("a chave GEMINI_API_KEY não está configurada.")
    corpo = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2},
    }
    global _modelo_que_funcionou
    falhas = []
    candidatos = list(modelos_a_tentar())
    if _modelo_que_funcionou in candidatos:  # começa pelo que já respondeu nesta execução
        candidatos.remove(_modelo_que_funcionou)
        candidatos.insert(0, _modelo_que_funcionou)
    for modelo in candidatos:
        url = f"{URL_BASE}/models/{modelo}:generateContent"
        try:
            resposta = _requisicao(url, chave, corpo, tempo_limite, abrir)
        except urllib.error.HTTPError as erro:
            mensagem = _mensagem_erro_http(erro)
            if erro.code in ERROS_TENTAR_PROXIMO:
                falhas.append(f"{modelo}: {mensagem}")
                continue
            raise ErroIA(mensagem)
        except (urllib.error.URLError, TimeoutError, OSError) as erro:
            if eh_tempo_esgotado(erro):  # modelo lento: tenta o próximo
                falhas.append(f"{modelo}: demorou demais para responder.")
                continue
            raise ErroIA("não foi possível falar com a API (sem internet ou tempo esgotado).")
        _modelo_que_funcionou = modelo
        return extrair_json(texto_da_resposta(resposta)), modelo
    if falhas and all("sobrecarregado" in f for f in falhas):
        raise ErroIA("os modelos de IA estão sobrecarregados agora. Tente de novo em alguns minutos.")
    raise ErroIA("nenhum modelo de IA respondeu. " + " | ".join(falhas))


def testar_modelos(abrir=urllib.request.urlopen):
    """
    Manda uma pergunta mínima para cada modelo da lista e devolve [(modelo, resultado)].
    Serve para descobrir quais modelos a sua chave consegue usar de verdade.
    """
    chave = obter_chave()
    if not chave:
        raise ErroIA("a chave GEMINI_API_KEY não está configurada.")
    corpo = {"contents": [{"role": "user", "parts": [{"text": 'Responda apenas: {"ok": true}'}]}],
             "generationConfig": {"temperature": 0}}
    resultados = []
    for modelo in modelos_a_tentar():
        try:
            _requisicao(f"{URL_BASE}/models/{modelo}:generateContent", chave, corpo, 30, abrir)
            resultados.append((modelo, "OK, funcionando"))
        except urllib.error.HTTPError as erro:
            resultados.append((modelo, _mensagem_erro_http(erro)))
        except (urllib.error.URLError, TimeoutError, OSError) as erro:
            resultados.append((modelo, "demorou demais para responder" if eh_tempo_esgotado(erro)
                               else "sem resposta (sem internet?)"))
    return resultados


def listar_modelos(abrir=urllib.request.urlopen):
    """Modelos que a sua chave pode usar para gerar texto (útil para escolher o GEMINI_MODEL)."""
    chave = obter_chave()
    if not chave:
        raise ErroIA("a chave GEMINI_API_KEY não está configurada.")
    try:
        resposta = _requisicao(f"{URL_BASE}/models?pageSize=200", chave, abrir=abrir)
    except urllib.error.HTTPError as erro:
        raise ErroIA(_mensagem_erro_http(erro))
    except (urllib.error.URLError, TimeoutError, OSError):
        raise ErroIA("não foi possível falar com a API (sem internet ou tempo esgotado).")
    return sorted(
        m["name"].split("/", 1)[-1] for m in resposta.get("models", [])
        if "generateContent" in m.get("supportedGenerationMethods", [])
    )
