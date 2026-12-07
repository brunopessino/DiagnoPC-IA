"""
Medições gerais com a biblioteca psutil (funciona em Windows, Linux e Mac):
memória RAM, processador, espaço no disco principal, tempo ligado e bateria.
Também testa a conexão com a internet usando só a biblioteca padrão.
"""

import os
import shutil
import socket
import time

try:
    import psutil
except ImportError:  # o programa continua, só sem estas leituras
    psutil = None


def disco_principal():
    """Caminho do disco do sistema: C:\\ no Windows, / nos demais."""
    if os.name == "nt":
        return os.environ.get("SystemDrive", "C:") + "\\"
    return "/"


def medir_memoria():
    if psutil is None:
        return None
    memoria = psutil.virtual_memory()
    return {
        "total_gb": round(memoria.total / 1024 ** 3, 1),
        "uso_percentual": round(memoria.percent, 1),
    }


def medir_processador(segundos=2):
    """Uso médio do processador durante alguns segundos (uma leitura instantânea engana)."""
    if psutil is None:
        return None
    return {
        "uso_percentual": round(psutil.cpu_percent(interval=segundos), 1),
        "nucleos": psutil.cpu_count(logical=True),
    }


def medir_disco():
    uso = shutil.disk_usage(disco_principal())
    return {
        "unidade": disco_principal(),
        "total_gb": round(uso.total / 1024 ** 3, 1),
        "livre_gb": round(uso.free / 1024 ** 3, 1),
        "livre_percentual": round(uso.free / uso.total * 100, 1),
    }


def medir_tempo_ligado():
    if psutil is None:
        return None
    return {"horas_ligado": round((time.time() - psutil.boot_time()) / 3600, 1)}


def medir_bateria_psutil():
    if psutil is None or not hasattr(psutil, "sensors_battery"):
        return None
    bateria = psutil.sensors_battery()
    if bateria is None:  # computador de mesa
        return None
    return {"carga_percentual": round(bateria.percent), "na_tomada": bool(bateria.power_plugged)}


def testar_internet(tempo_limite=3):
    """
    Duas checagens independentes:
      - consegue abrir conexão com servidores públicos conhecidos (pelo número IP)?
      - consegue traduzir um nome (DNS)?
    """
    alcanca_ip = False
    for endereco in (("1.1.1.1", 443), ("8.8.8.8", 53)):
        try:
            with socket.create_connection(endereco, timeout=tempo_limite):
                alcanca_ip = True
                break
        except OSError:
            continue
    try:
        socket.setdefaulttimeout(tempo_limite)
        socket.gethostbyname("www.google.com")
        dns_ok = True
    except OSError:
        dns_ok = False
    finally:
        socket.setdefaulttimeout(None)
    return {"alcanca_internet": alcanca_ip, "dns_funciona": dns_ok}
