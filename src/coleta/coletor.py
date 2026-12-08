"""
Junta todas as leituras num único dicionário de medições.

Formato:
    {
      "sistema": "Windows" | "Linux" | ...,
      "administrador": True/False,
      "memoria": {...} | None,
      "processador": {...} | None,
      ...
      "indisponivel": ["explicação do que não pôde ser lido", ...]
    }
"""

import platform

from . import sensores, sistema, windows

MOTIVO = {
    "memoria": "memória RAM (instale o psutil: pip install psutil)",
    "processador": "uso do processador (instale o psutil: pip install psutil)",
    "tempo_ligado": "tempo ligado (instale o psutil: pip install psutil)",
    "saude_discos": "saúde dos discos (só no Windows)",
    "erros_discos": "contadores de erro dos discos (abra como administrador)",
    "desligamentos_inesperados": "registro de desligamentos inesperados (só no Windows)",
    "ultima_inicializacao": "tempo da última inicialização (abra como administrador)",
    "programas_inicializacao": "programas que iniciam com o Windows (só no Windows)",
    "temperaturas": "temperaturas",
    "hardware": "modelos das peças (só no Windows)",
}


def _seguro(funcao, *argumentos):
    """Uma leitura que falhar por qualquer motivo vira None, sem derrubar as outras."""
    try:
        return funcao(*argumentos)
    except Exception:
        return None


def coletar_tudo(avisar=None):
    """
    Faz todas as leituras. 'avisar' é uma função opcional que recebe o nome da
    etapa em andamento (para mostrar progresso na tela).
    """
    def etapa(texto):
        if avisar:
            avisar(texto)

    medicoes = {"sistema": platform.system(), "administrador": windows.eh_administrador()}

    etapa("memória, processador e disco")
    medicoes["memoria"] = _seguro(sistema.medir_memoria)
    medicoes["processador"] = _seguro(sistema.medir_processador)
    medicoes["disco"] = _seguro(sistema.medir_disco)
    medicoes["tempo_ligado"] = _seguro(sistema.medir_tempo_ligado)

    etapa("modelos das peças")
    medicoes["hardware"] = _seguro(windows.ler_hardware)

    etapa("saúde dos discos")
    medicoes["saude_discos"] = _seguro(windows.ler_saude_discos)
    medicoes["erros_discos"] = _seguro(windows.ler_erros_discos)

    etapa("registros do Windows")
    medicoes["desligamentos_inesperados"] = _seguro(windows.contar_desligamentos_inesperados)
    medicoes["ultima_inicializacao"] = _seguro(windows.ler_ultima_inicializacao)
    medicoes["programas_inicializacao"] = _seguro(windows.contar_programas_inicializacao)

    etapa("bateria")
    bateria = _seguro(sistema.medir_bateria_psutil)
    capacidade = _seguro(windows.ler_capacidade_bateria)
    if bateria or capacidade:
        medicoes["bateria"] = {**(bateria or {}), **(capacidade or {})}
    else:
        medicoes["bateria"] = None  # computador de mesa ou leitura indisponível

    etapa("internet")
    medicoes["internet"] = _seguro(sistema.testar_internet)

    etapa("temperaturas (LibreHardwareMonitor)")
    medicoes["temperaturas"] = _seguro(sensores.ler_temperaturas)

    so_windows = {"hardware", "saude_discos", "erros_discos", "desligamentos_inesperados",
                  "ultima_inicializacao", "programas_inicializacao"}
    indisponivel = []
    for chave, motivo in MOTIVO.items():
        if medicoes.get(chave) is not None:
            continue
        if chave in so_windows and not windows.EH_WINDOWS:
            motivo = motivo.split(" (")[0] + " (só no Windows)"
        if chave == "temperaturas":
            motivo = f"temperaturas ({sensores.ultimo_erro_integrado or 'sensores indisponíveis'})"
        indisponivel.append(motivo)
    medicoes["indisponivel"] = indisponivel
    return medicoes
