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
