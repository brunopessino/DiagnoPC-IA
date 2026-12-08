"""
INTERFACE WEB - DiagnoPC IA
==========================
Abre o DiagnoPC IA no navegador, com o mesmo fluxo do terminal:
medições -> relato -> IA entende -> pessoa confirma -> perguntas -> regras -> análise da IA.

A tela NÃO toma decisões: ela chama as mesmas funções do terminal
(coleta, fatos_automaticos, diagnostico, inferencia).

Só biblioteca padrão do Python. O servidor escuta apenas em 127.0.0.1 (este computador).
Como rodar (a partir da pasta do projeto):   python src/interface_web.py
O navegador abre sozinho em http://localhost:8000  (Ctrl + C para desligar)

Segurança:
  - escuta só em 127.0.0.1 e confere o cabeçalho Host (proteção contra "DNS rebinding");
  - toda chamada à API precisa do cabeçalho X-DiagnoPC, que um site de fora não
    consegue mandar sem permissão do navegador. Assim nenhuma página da internet
    consegue usar o seu DiagnoPC (nem as suas chaves de IA) por trás.
"""

import json
import os
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from base_conhecimento import AVISO_GERAL, CATEGORIAS, FATOS_ENTRADA, FONTES, REGRAS, SAIDAS
from coleta import coletar_tudo
from coleta.ao_vivo import ler_ao_vivo
from coleta.sensores import ler_sensores_ao_vivo
import pecas_medidas
import diagnostico
from executar import explicar, porque
import fatos_automaticos
from ia import gemini, provedores
from inferencia import proxima_pergunta

PASTA = os.path.dirname(os.path.abspath(__file__))
PASTA_WEB = os.path.join(PASTA, "web")
REGRA_POR_ID = {r["id"]: r for r in REGRAS}
HOSTS_PERMITIDOS = ("localhost", "127.0.0.1")
CABECALHO_OBRIGATORIO = "X-DiagnoPC"

# Estado da consulta em andamento (o servidor atende uma pessoa só, neste computador)
_trava = threading.Lock()
sessao = {}


def nova_sessao():
    sessao.clear()
    sessao.update({
        "medicoes": None,
        "interpretacao": fatos_automaticos.interpretar(None),
        "relato": "",
        "entendimento": None,
        "conflitos": [],
        "resultado": None,
        "analise": None,
        "aviso_ia": "",
    })


nova_sessao()


def limpar_fatos(fatos):
    """Aceita só fatos conhecidos com valor true / false / null."""
    return {f: v for f, v in (fatos or {}).items()
            if f in FATOS_ENTRADA and v in (True, False, None)}


def frase_do_fato(fato, valor):
    textos = FATOS_ENTRADA[fato]
    if valor is True:
        return textos["sim"]
    if valor is False:
        return textos["nao"]
    return f"não se sabe: {textos['pergunta']}"


# ---------------------------------------------------------------------------
# Rotas da API
# ---------------------------------------------------------------------------
def api_inicio(_):
    nova_sessao()
    return {
        "aviso": AVISO_GERAL,
        "categorias": [{"id": k, "nome": v} for k, v in CATEGORIAS.items()],
        "ias": provedores.nomes_configurados(),
    }


def api_medir(_):
    medicoes = coletar_tudo()
    interpretacao = fatos_automaticos.interpretar(medicoes)
    sessao["medicoes"], sessao["interpretacao"] = medicoes, interpretacao
    temperaturas = medicoes.get("temperaturas") or {}
    try:
        vivos = ler_sensores_ao_vivo()      # ventoinhas, uso da placa de vídeo e GHz (só para a montagem 3D)
    except Exception:
        vivos = None
    return {
        "pecas": pecas_medidas.montar(medicoes, interpretacao, vivos),
        "administrador": medicoes.get("administrador"),
        "sistema": medicoes.get("sistema"),
        "achados": interpretacao["achados"],
        "indisponivel": medicoes.get("indisponivel", []),
        "fatos": [frase_do_fato(f, v) for f, v in interpretacao["fatos"].items()],
        "numeros": {
            "memoria": (medicoes.get("memoria") or {}).get("uso_percentual"),
            "disco_livre": (medicoes.get("disco") or {}).get("livre_percentual"),
            "cpu_c": (temperaturas.get("cpu") or {}).get("atual_c"),
            "cpu_max_c": (temperaturas.get("cpu") or {}).get("maxima_c"),
            "gpu_c": (temperaturas.get("gpu") or {}).get("atual_c"),
            "gpu_max_c": (temperaturas.get("gpu") or {}).get("maxima_c"),
            "fonte_temperatura": temperaturas.get("fonte"),
        },
    }


def api_pular_medicao(_):
    sessao["medicoes"], sessao["interpretacao"] = None, fatos_automaticos.interpretar(None)
    return {"ok": True}


def api_entender(dados):
    relato = str(dados.get("relato") or "").strip()[:2000]
    sessao["relato"] = relato
    sessao["entendimento"], sessao["conflitos"] = None, []
    if not relato or not provedores.ia_disponivel():
        return {"usou_ia": False}
    try:
        entendimento = diagnostico.entender_relato(relato, sessao["interpretacao"])
    except gemini.ErroIA as erro:
        return {"usou_ia": False, "erro": str(erro)}
    medidos = sessao["interpretacao"]["fatos"]
    sessao["entendimento"] = entendimento
    sessao["conflitos"] = diagnostico.combinar_fatos(medidos, entendimento["fatos"])[1]
    return {
        "usou_ia": True,
        "resumo": entendimento["resumo"],
        "detalhes": entendimento["detalhes"],
        "descartados": len(entendimento["descartados"]),
        "conflitos": sessao["conflitos"],
        "modelo": entendimento["modelo"],
        "fatos": [{"fato": f, "pergunta": FATOS_ENTRADA[f]["pergunta"], "valor": v}
                  for f, v in entendimento["fatos"].items() if f not in medidos],
        "categorias": entendimento["categorias"],
    }


def _fatos_da_consulta(fatos_pessoa):
    """Medição vence; o resto vem do que a pessoa confirmou ou respondeu."""
    return diagnostico.combinar_fatos(sessao["interpretacao"]["fatos"], limpar_fatos(fatos_pessoa))[0]


def api_categorias(dados):
    da_ia = [c for c in (dados.get("categorias_ia") or []) if c in CATEGORIAS]
    return {"categorias": diagnostico.categorias_para_investigar(da_ia, sessao["interpretacao"]["categorias"])}


def api_proxima(dados):
    fatos = _fatos_da_consulta(dados.get("fatos"))
    for categoria in [c for c in (dados.get("categorias") or []) if c in CATEGORIAS]:
        fato = proxima_pergunta(fatos, categoria)
        if fato is not None:
            return {"fato": fato, "pergunta": FATOS_ENTRADA[fato]["pergunta"],
                    "categoria": CATEGORIAS[categoria],
                    "dicas": sessao["interpretacao"]["evidencias"].get(fato, [])}
    return {"fato": None}


def api_resultado(dados):
    resultado = diagnostico.diagnosticar(_fatos_da_consulta(dados.get("fatos")))
    sessao["resultado"], sessao["analise"], sessao["aviso_ia"] = resultado, None, ""
    grupos = []
    for saida, ids in resultado["saidas"].items():
        grupos.append({
            "nome": SAIDAS[saida]["nome"],
            "descricao": SAIDAS[saida]["descricao"],
            "favoravel": SAIDAS[saida]["favoravel"],
            "principal": saida == resultado["principal"],
            "suspensa": saida in resultado["suspensas"],
            "regras": [{
                "id": rid,
                "hipotese": REGRA_POR_ID[rid]["hipotese"],
                "porque": porque(REGRA_POR_ID[rid], resultado["fatos_finais"]),
                "recomendacao": REGRA_POR_ID[rid]["recomendacao"],
                "alerta": REGRA_POR_ID[rid]["alerta"],
                "fonte": f"{REGRA_POR_ID[rid]['fonte']} - {FONTES[REGRA_POR_ID[rid]['fonte']]}",
            } for rid in ids],
        })
    return {
        "conclusao": resultado["conclusao"],
        "motivo": resultado["motivo"],
        "grupos": grupos,
        "trilha": explicar(resultado).replace(f"\nAviso: {AVISO_GERAL}", ""),
        "pode_analisar": provedores.ia_disponivel(),
    }


def api_analisar(_):
    resultado = sessao.get("resultado")
    if not resultado or not provedores.ia_disponivel():
        return {"ok": False, "erro": "IA indisponível."}
    try:
        analise = diagnostico.analisar(sessao["relato"], sessao["interpretacao"],
                                       resultado["fatos_finais"], resultado)
    except gemini.ErroIA as erro:
        return {"ok": False, "erro": str(erro)}
    sessao["analise"] = analise
    sessao["aviso_ia"] = diagnostico.comparar(resultado, analise)
    return {"ok": True, **analise, "aviso": sessao["aviso_ia"]}


def api_salvar(_):
    import app  # reaproveita o mesmo relatório do terminal
    if not sessao.get("resultado"):
        return {"erro": "Faça um diagnóstico antes de salvar."}
    texto = app.montar_relatorio(sessao["medicoes"], sessao["interpretacao"], sessao["relato"],
                                 sessao["entendimento"], sessao["conflitos"], sessao["resultado"],
                                 sessao["analise"], sessao["aviso_ia"])
    return {"caminho": app.salvar(texto)}


def api_ao_vivo(_):
    """Números do computador agora, para as peças da apresentação (não muda a consulta)."""
    return ler_ao_vivo()


# Rotas que só leem o computador e não mexem na consulta: não esperam a trava,
# para a apresentação não ficar parada enquanto uma medição completa roda.
ROTAS_SEM_TRAVA = {"/api/ao-vivo": api_ao_vivo}

ROTAS = {
    "/api/inicio": api_inicio, "/api/medir": api_medir, "/api/pular-medicao": api_pular_medicao,
    "/api/entender": api_entender, "/api/categorias": api_categorias, "/api/proxima": api_proxima,
    "/api/resultado": api_resultado, "/api/analisar": api_analisar, "/api/salvar": api_salvar,
}


# ---------------------------------------------------------------------------
# Servidor
# ---------------------------------------------------------------------------
def host_permitido(host):
    nome = (host or "").rsplit(":", 1)[0].strip("[]").lower()
    return nome in HOSTS_PERMITIDOS


class Manipulador(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PASTA_WEB, **kwargs)

    def _json(self, corpo, status=200):
        dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(dados)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(dados)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; script-src 'self'; style-src 'self'; "
                         "img-src 'self' data:; connect-src 'self'")
        super().end_headers()

    def do_GET(self):
        if not host_permitido(self.headers.get("Host")):
            self.send_error(403, "Acesso permitido só por localhost.")
            return
        super().do_GET()

    def do_POST(self):
        if not host_permitido(self.headers.get("Host")) or self.headers.get(CABECALHO_OBRIGATORIO) != "1":
            self._json({"erro": "acesso negado"}, 403)
            return
        rota = ROTAS.get(self.path) or ROTAS_SEM_TRAVA.get(self.path)
        if rota is None:
            self._json({"erro": "rota não encontrada"}, 404)
            return
        try:
            tamanho = min(int(self.headers.get("Content-Length", 0)), 100_000)
            dados = json.loads(self.rfile.read(tamanho) or b"{}")
            dados = dados if isinstance(dados, dict) else {}
            if self.path in ROTAS_SEM_TRAVA:
                self._json(rota(dados))
            else:
                with _trava:
                    self._json(rota(dados))
        except Exception as erro:  # o erro aparece na tela, sem derrubar o servidor
            self._json({"erro": f"{type(erro).__name__}: {erro}"}, 500)

    def log_message(self, *args):
        pass


def iniciar(porta=8000, abrir_navegador=True):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    for tentativa in range(porta, porta + 10):
        try:
            servidor = ThreadingHTTPServer(("127.0.0.1", tentativa), Manipulador)
            break
        except OSError:
            continue
    else:
        raise SystemExit("Não encontrei uma porta livre entre 8000 e 8009.")
    endereco = f"http://localhost:{tentativa}"
    print("=" * 64)
    print("  DiagnoPC IA está no ar!")
    print(f"  Abra no navegador: {endereco}")
    print("  Deixe esta janela aberta enquanto usa. Para desligar: Ctrl + C ou feche a janela.")
    print("=" * 64)
    if abrir_navegador:
        webbrowser.open(endereco)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nDiagnoPC IA desligado. Até logo!")


if __name__ == "__main__":
    iniciar(abrir_navegador="--sem-navegador" not in sys.argv)
