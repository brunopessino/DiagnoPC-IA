"""
LEITURA AO VIVO - usada pela apresentação de abertura da interface
==================================================================
Junta, em menos de um segundo, os números que a apresentação mostra em cada peça:
processador, placa de vídeo, memória RAM, disco, ventoinha, bateria, internet e Windows.

Não substitui a medição completa (coletor.py): aqui não há regras nem diagnóstico,
só números para a pessoa ver o próprio computador. Tudo o que não puder ser lido
fica None, e a tela mostra um número de exemplo marcado como "exemplo".

As leituras lentas (saúde do disco pelo PowerShell e teste de internet) rodam em
segundo plano e ficam guardadas por 60 segundos, para a apresentação não travar.
"""

import platform
import threading
import time

from . import sensores, sistema, windows

try:
    import psutil
except ImportError:
    psutil = None

_lentas = {"saude_discos": None, "internet": None, "quando": 0.0}
_trava_lentas = threading.Lock()
_atualizando = threading.Event()


def _seguro(funcao, *argumentos):
    try:
        return funcao(*argumentos)
    except Exception:
        return None


def _atualizar_lentas():
    try:
        saude = _seguro(windows.ler_saude_discos)
        internet = _seguro(sistema.testar_internet, 1.5)
        with _trava_lentas:
            _lentas.update({"saude_discos": saude, "internet": internet, "quando": time.time()})
    finally:
        _atualizando.clear()


def _leituras_lentas():
    """Devolve o que já foi lido e, se estiver velho, pede uma nova leitura em segundo plano."""
    with _trava_lentas:
        copia = dict(_lentas)
    if time.time() - copia["quando"] > 60 and not _atualizando.is_set():
        _atualizando.set()
        threading.Thread(target=_atualizar_lentas, daemon=True).start()
    return copia


def _versao_windows():
    if platform.system() != "Windows":
        return platform.system() or None
    try:
        compilacao = int(platform.version().split(".")[-1])
    except (ValueError, IndexError):
        compilacao = 0
    return "Windows 11" if compilacao >= 22000 else f"Windows {platform.release()}"


def montar(rapidas, sensores_vivos, lentas):
    """Junta tudo no formato que a apresentação usa. Separada para poder ser testada."""
    rapidas = rapidas or {}
    vivos = sensores_vivos or {"cpu": None, "gpu": None, "discos": [], "ventoinhas": []}
    cpu_vivo = vivos.get("cpu") or {}
    cpu = {
        "nome": cpu_vivo.get("nome"),
        "temp_c": cpu_vivo.get("temp_c"),
        "ghz": round(cpu_vivo["mhz"] / 1000, 1) if cpu_vivo.get("mhz") else rapidas.get("ghz"),
        "carga": cpu_vivo.get("carga") if cpu_vivo.get("carga") is not None else rapidas.get("carga"),
        "nucleos": rapidas.get("nucleos"),
    }
    gpu = vivos.get("gpu")

    disco = None
    espaco = rapidas.get("disco")
    saudes = (lentas or {}).get("saude_discos") or []
    if espaco or saudes or vivos.get("discos"):
        principal = saudes[0] if saudes else {}
        lhm = (vivos.get("discos") or [{}])[0]
        disco = {
            "nome": principal.get("nome") or lhm.get("nome"),
            "tipo": principal.get("tipo") or None,
            "saude": principal.get("saude"),
            "temp_c": lhm.get("temp_c"),
            **(espaco or {}),
        }

    ventoinha = (vivos.get("ventoinhas") or [None])[0]
    internet = (lentas or {}).get("internet")
    return {
        "cpu": cpu,
        "gpu": gpu,
        "ram": rapidas.get("ram"),
        "disco": disco,
        "ventoinha": ventoinha,
        "bateria": rapidas.get("bateria"),     # None = computador de mesa: a peça não aparece
        "rede": {"internet": internet.get("alcanca_internet"), "dns": internet.get("dns_funciona")}
                if isinstance(internet, dict) else None,
        "windows": {"versao": _versao_windows(), "horas_ligado": rapidas.get("horas_ligado")},
        "temperaturas_ao_vivo": bool(sensores_vivos),
    }


def ler_ao_vivo():
    rapidas = {}
    if psutil is not None:
        rapidas["carga"] = _seguro(psutil.cpu_percent, 0.25)
        rapidas["nucleos"] = _seguro(psutil.cpu_count, True)
        frequencia = _seguro(psutil.cpu_freq)
        if frequencia and frequencia.current:
            rapidas["ghz"] = round(frequencia.current / 1000, 1)
        memoria = _seguro(psutil.virtual_memory)
        if memoria:
            rapidas["ram"] = {
                "total_gb": round(memoria.total / 1024 ** 3, 1),
                "usada_gb": round((memoria.total - memoria.available) / 1024 ** 3, 1),
                "uso": round(memoria.percent),
            }
        tempo = _seguro(sistema.medir_tempo_ligado)
        rapidas["horas_ligado"] = tempo["horas_ligado"] if tempo else None
        bateria = _seguro(sistema.medir_bateria_psutil)
        if bateria:
            rapidas["bateria"] = {"carga": bateria["carga_percentual"], "na_tomada": bateria["na_tomada"]}
    espaco = _seguro(sistema.medir_disco)
    if espaco:
        rapidas["disco"] = {"livre_gb": espaco["livre_gb"], "total_gb": espaco["total_gb"],
                            "livre_pct": espaco["livre_percentual"]}
    return montar(rapidas, _seguro(sensores.ler_sensores_ao_vivo), _leituras_lentas())
