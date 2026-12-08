"""
Leituras específicas do Windows, feitas com comandos do PowerShell.
Em outro sistema operacional, todas devolvem None.

Leitura                          Precisa de administrador?
- saúde dos discos (SMART)       não (o resumo); sim (contadores de erro)
- desligamentos inesperados      não
- duração da última inicialização sim
- programas que iniciam sozinhos não
- capacidade da bateria          às vezes (depende do computador)
"""

import json
import os
import subprocess

EH_WINDOWS = os.name == "nt"

# Códigos numéricos que o Windows usa para a saúde do disco (MSFT_PhysicalDisk.HealthStatus)
SAUDE_DISCO = {"0": "Healthy", "1": "Warning", "2": "Unhealthy", "5": "Unknown"}


def eh_administrador():
    if not EH_WINDOWS:
        return False
    try:
        import ctypes
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def powershell_json(comando, tempo_limite=30):
    """
    Roda um comando do PowerShell que termina em ConvertTo-Json e devolve o resultado
    já convertido para Python. Qualquer falha devolve None (a coleta nunca derruba o programa).
    """
    if not EH_WINDOWS:
        return None
    script = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; " + comando
    try:
        processo = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
             "-Command", script],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=tempo_limite, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    saida = (processo.stdout or "").strip()
    if processo.returncode != 0 or not saida:
        return None
    try:
        return json.loads(saida)
    except json.JSONDecodeError:
        return None


def como_lista(valor):
    """O ConvertTo-Json devolve um objeto quando há um item só, e uma lista quando há vários."""
    if valor is None:
        return []
    return valor if isinstance(valor, list) else [valor]


def normalizar_saude(valor):
    texto = str(valor).strip()
    return SAUDE_DISCO.get(texto, texto or "Unknown")


def ler_saude_discos():
    dados = powershell_json(
        "Get-PhysicalDisk | Select-Object FriendlyName, "
        "@{n='MediaType';e={[string]$_.MediaType}}, "
        "@{n='HealthStatus';e={[string]$_.HealthStatus}}, "
        "@{n='OperationalStatus';e={[string]$_.OperationalStatus}} | ConvertTo-Json"
    )
    discos = [{
        "nome": str(d.get("FriendlyName") or "Disco"),
        "tipo": str(d.get("MediaType") or ""),
        "saude": normalizar_saude(d.get("HealthStatus")),
        "estado": str(d.get("OperationalStatus") or ""),
    } for d in como_lista(dados) if isinstance(d, dict)]
    return discos or None


def ler_erros_discos():
    """Contadores de confiabilidade (precisa de administrador)."""
    dados = powershell_json(
        "Get-PhysicalDisk | Get-StorageReliabilityCounter | Select-Object DeviceId, Temperature, "
        "Wear, ReadErrorsUncorrected, WriteErrorsUncorrected | ConvertTo-Json"
    )
    contadores = []
    for d in como_lista(dados):
        if not isinstance(d, dict):
            continue
        contadores.append({
            "disco": str(d.get("DeviceId", "")),
            "temperatura_c": d.get("Temperature"),
            "desgaste_percentual": d.get("Wear"),
            "erros_leitura": d.get("ReadErrorsUncorrected"),
            "erros_gravacao": d.get("WriteErrorsUncorrected"),
        })
    return contadores or None


def contar_desligamentos_inesperados(dias=30):
    """Evento 41 do Kernel-Power: o Windows reiniciou sem ter sido desligado corretamente."""
    dados = powershell_json(
        "$e = Get-WinEvent -FilterHashtable @{LogName='System'; "
        "ProviderName='Microsoft-Windows-Kernel-Power'; Id=41; "
        f"StartTime=(Get-Date).AddDays(-{int(dias)})}} -ErrorAction SilentlyContinue; "
        "@{quantidade = @($e).Count} | ConvertTo-Json"
    )
    if isinstance(dados, dict) and isinstance(dados.get("quantidade"), int):
        return {"quantidade": dados["quantidade"], "dias": dias}
    return None


def ler_ultima_inicializacao():
    """Duração da última inicialização em segundos (evento 100, precisa de administrador)."""
    dados = powershell_json(
        "$e = Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Diagnostics-Performance/Operational'; "
        "Id=100} -MaxEvents 1 -ErrorAction Stop; "
        "$x = [xml]$e.ToXml(); "
        "$b = ($x.Event.EventData.Data | Where-Object { $_.Name -eq 'BootTime' }).'#text'; "
        "@{boot_ms = [int64]$b} | ConvertTo-Json"
    )
    if isinstance(dados, dict) and isinstance(dados.get("boot_ms"), int) and dados["boot_ms"] > 0:
        return {"segundos": round(dados["boot_ms"] / 1000)}
    return None


def contar_programas_inicializacao():
    dados = powershell_json(
        "@{quantidade = @(Get-CimInstance Win32_StartupCommand -ErrorAction Stop).Count} | ConvertTo-Json"
    )
    if isinstance(dados, dict) and isinstance(dados.get("quantidade"), int):
        return {"quantidade": dados["quantidade"]}
    return None


def ler_capacidade_bateria():
    """Capacidade atual comparada com a original de fábrica (só notebooks)."""
    dados = powershell_json(
        "$f = (Get-CimInstance -Namespace root/WMI -ClassName BatteryFullChargedCapacity "
        "-ErrorAction Stop | Select-Object -First 1).FullChargedCapacity; "
        "$d = (Get-CimInstance -Namespace root/WMI -ClassName BatteryStaticData "
        "-ErrorAction Stop | Select-Object -First 1).DesignedCapacity; "
        "@{atual = [int64]$f; original = [int64]$d} | ConvertTo-Json"
    )
    if not isinstance(dados, dict):
        return None
    atual, original = dados.get("atual"), dados.get("original")
    if not isinstance(atual, int) or not isinstance(original, int) or original <= 0 or atual <= 0:
        return None
    return {"saude_percentual": round(min(atual / original, 1.0) * 100)}


# ---------------------------------------------------------------------------
# Quais são as peças (modelo do processador, da placa-mãe, da placa de vídeo...)
# Não precisa de administrador.
# ---------------------------------------------------------------------------
TEXTOS_VAZIOS = {"", "to be filled by o.e.m.", "default string", "system product name", "not applicable",
                 "none", "not specified", "system manufacturer", "o.e.m.", "unknown", "base board", "undefined"}


def _texto(valor):
    texto = " ".join(str(valor or "").split())
    return "" if texto.lower() in TEXTOS_VAZIOS else texto


def normalizar_hardware(dados):
    """Organiza a resposta do PowerShell (separado para poder ser testado fora do Windows)."""
    if not isinstance(dados, dict):
        return None
    cpu = dados.get("cpu") or {}
    placa = dados.get("placa") or {}
    bios = dados.get("bios") or {}
    computador = dados.get("computador") or {}
    so = dados.get("sistema") or {}
    pentes = [m for m in como_lista(dados.get("memoria")) if isinstance(m, dict)]
    videos = [v for v in como_lista(dados.get("video")) if isinstance(v, dict)]

    def inteiro(v):
        return int(v) if isinstance(v, (int, float)) and v > 0 else None

    capacidades = [round(m["Capacity"] / 1024 ** 3) for m in pentes if isinstance(m.get("Capacity"), (int, float))]
    velocidades = [inteiro(m.get("ConfiguredClockSpeed")) or inteiro(m.get("Speed")) for m in pentes]
    velocidades = [v for v in velocidades if v]
    fabricantes = [_texto(m.get("Manufacturer")) for m in pentes if _texto(m.get("Manufacturer"))]
    nome_so = _texto(so.get("Caption")).replace("Microsoft ", "")
    return {
        "processador": {
            "nome": _texto(cpu.get("Name")),
            "nucleos": inteiro(cpu.get("NumberOfCores")),
            "threads": inteiro(cpu.get("NumberOfLogicalProcessors")),
            "mhz_max": inteiro(cpu.get("MaxClockSpeed")),
        },
        "placa_mae": {"fabricante": _texto(placa.get("Manufacturer")), "modelo": _texto(placa.get("Product"))},
        "bios": {"versao": _texto(bios.get("SMBIOSBIOSVersion")), "data": _texto(bios.get("Data"))},
        "computador": {
            "fabricante": _texto(computador.get("Manufacturer")),
            "modelo": _texto(computador.get("Model")),
            "notebook": computador.get("PCSystemType") == 2,
        },
        "video": [{"nome": _texto(v.get("Name")), "driver": _texto(v.get("DriverVersion"))}
                  for v in videos if _texto(v.get("Name"))],
        "memoria": {
            "pentes": len(capacidades),
            "gb_por_pente": capacidades,
            "mhz": max(velocidades) if velocidades else None,
            "fabricante": fabricantes[0] if fabricantes else "",
        },
        "windows": {"nome": nome_so, "build": _texto(so.get("BuildNumber"))},
    }


def ler_hardware():
    dados = powershell_json(
        "$c = Get-CimInstance Win32_Processor | Select-Object -First 1 Name, NumberOfCores, "
        "NumberOfLogicalProcessors, MaxClockSpeed; "
        "$b = Get-CimInstance Win32_BaseBoard | Select-Object -First 1 Manufacturer, Product; "
        "$i = Get-CimInstance Win32_BIOS | Select-Object -First 1 SMBIOSBIOSVersion, "
        "@{n='Data';e={ if ($_.ReleaseDate) { $_.ReleaseDate.ToString('dd/MM/yyyy') } else { '' } }}; "
        "$s = Get-CimInstance Win32_ComputerSystem | Select-Object -First 1 Manufacturer, Model, PCSystemType; "
        "$v = @(Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion); "
        "$m = @(Get-CimInstance Win32_PhysicalMemory | Select-Object Capacity, Speed, ConfiguredClockSpeed, Manufacturer); "
        "$o = Get-CimInstance Win32_OperatingSystem | Select-Object -First 1 Caption, BuildNumber; "
        "[pscustomobject]@{cpu=$c; placa=$b; bios=$i; computador=$s; video=$v; memoria=$m; sistema=$o} "
        "| ConvertTo-Json -Depth 4"
    )
    return normalizar_hardware(dados)
