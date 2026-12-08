"""
Temperaturas lidas com o LibreHardwareMonitor (gratuito e de código aberto, licença MPL-2.0).

O Windows não informa a temperatura do processador de forma confiável sozinho.
O DiagnoPC tenta dois caminhos, nesta ordem:

1. INTEGRADO (sem abrir programa nenhum): carrega a biblioteca
   LibreHardwareMonitorLib.dll direto no Python, com o pythonnet. A biblioteca fica
   em ferramentas/LibreHardwareMonitor/, baixada do GitHub oficial pelo comando
   "python src/app.py --instalar-sensores". Precisa de administrador.
2. SERVIDOR WEB (plano B): se a pessoa abrir o aplicativo LibreHardwareMonitor e ligar
   Options > Remote Web Server > Run, os sensores são lidos em localhost:8085/data.json.

Os dois caminhos geram a mesma árvore de sensores, interpretada pela mesma função
(resumir_temperaturas). Só números de temperatura são aproveitados; o nome do
computador, que aparece no topo da árvore, é ignorado.

Para o processador, o Windows exige o driver PawnIO instalado (o substituto seguro
do antigo WinRing0). O DiagnoPC não instala drivers: o --instalar-sensores só
verifica e mostra onde baixar.
"""

import os

import json
import re
import urllib.request

ENDERECO_PADRAO = "http://localhost:8085/data.json"

# Sensor preferido de cada tipo de peça (o primeiro que existir é usado)
PREFERIDOS = {
    "cpu": ("cpu package", "core (tctl/tdie)", "tctl/tdie", "core max", "core average"),
    "gpu": ("gpu core",),
}


def ler_json(endereco=ENDERECO_PADRAO, tempo_limite=2):
    try:
        with urllib.request.urlopen(endereco, timeout=tempo_limite) as resposta:
            return json.loads(resposta.read().decode("utf-8"))
    except (OSError, ValueError):
        return None


def numero_celsius(texto):
    """'55.0 °C' ou '55,0 °C' -> 55.0 ; qualquer outro formato -> None."""
    if not isinstance(texto, str) or "°C" not in texto:
        return None
    achado = re.search(r"-?\d+(?:[.,]\d+)?", texto)
    return float(achado.group().replace(",", ".")) if achado else None


def tipo_da_peca(no):
    imagem = str(no.get("ImageURL", "")).lower()
    nome = str(no.get("Text", "")).lower()
    if "cpu" in imagem:
        return "cpu"
    if any(p in imagem for p in ("nvidia", "ati", "amd", "intel-gpu", "gpu")) or \
            any(p in nome for p in ("geforce", "radeon", "nvidia", "arc ")):
        return "gpu"
    if "hdd" in imagem or "ssd" in imagem or "nvme" in nome:
        return "disco"
    return None


def _sensores_de_temperatura(no):
    """Percorre um ramo da árvore e devolve (nome, atual, máxima) de cada sensor de temperatura."""
    encontrados = []
    pilha = [no]
    while pilha:
        atual = pilha.pop()
        filhos = atual.get("Children") or []
        if not filhos:
            valor = numero_celsius(atual.get("Value"))
            if valor is not None:
                maxima = numero_celsius(atual.get("Max"))
                encontrados.append((str(atual.get("Text", "")).lower(), valor,
                                    maxima if maxima is not None else valor))
        pilha.extend(filhos)
    return encontrados


def resumir_temperaturas(dados):
    """
    Devolve {"cpu": {...}, "gpu": {...}, "disco": {...}} com a temperatura atual e a
    máxima registrada desde que o LibreHardwareMonitor foi aberto. Peças sem sensor ficam de fora.
    """
    if not isinstance(dados, dict):
        return None
    pecas = []
    for maquina in dados.get("Children") or []:  # nível 1 = o computador (nome ignorado)
        for peca in maquina.get("Children") or []:  # nível 2 = processador, placa de vídeo...
            tipo = tipo_da_peca(peca)
            if tipo:
                pecas.append((tipo, peca))

    resumo = {}
    for tipo, peca in pecas:
        sensores = _sensores_de_temperatura(peca)
        if not sensores:
            continue
        escolhidos = []
        for preferido in PREFERIDOS.get(tipo, ()):
            escolhidos = [s for s in sensores if s[0] == preferido]
            if escolhidos:
                break
        if not escolhidos:
            escolhidos = [s for s in sensores if "hot spot" not in s[0]] or sensores
        atual = max(s[1] for s in escolhidos)
        maxima = max(s[2] for s in escolhidos)
        anterior = resumo.get(tipo)
        if anterior is None or maxima > anterior["maxima_c"]:
            resumo[tipo] = {"atual_c": atual, "maxima_c": maxima}
    return resumo or None


# ---------------------------------------------------------------------------
# Caminho 1: biblioteca integrada (pythonnet + LibreHardwareMonitorLib.dll)
# ---------------------------------------------------------------------------
PASTA_PROJETO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PASTA_LHM = os.path.join(PASTA_PROJETO, "ferramentas", "LibreHardwareMonitor")
DLL_LHM = "LibreHardwareMonitorLib.dll"

# Tipo de peça da biblioteca -> ícone usado na árvore do servidor web (assim a
# mesma função resumir_temperaturas entende as duas fontes)
ICONE_POR_TIPO = {
    "Cpu": "images_icon/cpu.png",
    "GpuNvidia": "images_icon/nvidia.png",
    "GpuAmd": "images_icon/amd.png",
    "GpuIntel": "images_icon/intel-gpu.png",
    "Storage": "images_icon/hdd.png",
}

_computador = None  # a biblioteca é aberta uma vez por execução
ultimo_erro_integrado = ""


def biblioteca_instalada(pasta=PASTA_LHM):
    return os.path.isfile(os.path.join(pasta, DLL_LHM))


def arvore_a_partir_de_pecas(pecas):
    """
    Monta a mesma árvore que o servidor web do LibreHardwareMonitor devolve.
    pecas = [(tipo, nome_da_peca, [(nome_do_sensor, atual, maxima), ...]), ...]
    """
    def celsius(valor):
        return f"{valor:.1f} °C" if isinstance(valor, (int, float)) else ""

    filhos = []
    for tipo, nome, sensores in pecas:
        icone = ICONE_POR_TIPO.get(tipo)
        if not icone:
            continue
        filhos.append({
            "Text": nome, "ImageURL": icone,
            "Children": [{"Text": "Temperatures", "Children": [
                {"Text": s, "Value": celsius(atual), "Max": celsius(maxima), "Children": []}
                for s, atual, maxima in sensores if isinstance(atual, (int, float))
            ]}],
        })
    return {"Text": "Sensor", "Children": [{"Text": "Computador", "Children": filhos}]}


def _carregar_biblioteca(pasta):
    """Carrega o .NET e a DLL. Levanta exceção com o motivo se não der."""
    import sys
    if pasta not in sys.path:
        sys.path.append(pasta)  # o pythonnet procura as dependências da DLL no sys.path
    if "clr" not in sys.modules:
        from pythonnet import load
        if os.path.isfile(os.path.join(pasta, "LibreHardwareMonitor.runtimeconfig.json")):
            load("coreclr", runtime_config=os.path.join(pasta, "LibreHardwareMonitor.runtimeconfig.json"))
        else:
            load("netfx")
    import clr
    clr.AddReference(os.path.join(pasta, DLL_LHM))
    from LibreHardwareMonitor.Hardware import Computer  # noqa: E402
    return Computer


def ler_pecas_integrado(pasta=PASTA_LHM, leituras=3, intervalo=0.7):
    """
    Lê os sensores direto pela biblioteca. Faz algumas leituras seguidas e guarda
    a máxima de cada sensor. Devolve a lista de peças ou None (motivo em ultimo_erro_integrado).
    """
    global _computador, ultimo_erro_integrado
    import time
    if os.name != "nt":
        ultimo_erro_integrado = "só no Windows"
        return None
    if not biblioteca_instalada(pasta):
        ultimo_erro_integrado = "biblioteca não instalada (rode: python src/app.py --instalar-sensores)"
        return None
    try:
        if _computador is None:
            Computer = _carregar_biblioteca(pasta)
            computador = Computer()
            computador.IsCpuEnabled = True
            computador.IsGpuEnabled = True
            computador.IsStorageEnabled = True
            computador.Open()
            _computador = computador
        maximas = {}
        for rodada in range(leituras):
            for peca in _computador.Hardware:
                peca.Update()
                for sub in peca.SubHardware:
                    sub.Update()
                for sensor in peca.Sensors:
                    if str(sensor.SensorType) != "Temperature" or sensor.Value is None:
                        continue
                    chave = (str(peca.HardwareType), str(peca.Name), str(sensor.Name))
                    valor = float(sensor.Value)
                    anterior = maximas.get(chave, (valor, valor))
                    maximas[chave] = (valor, max(anterior[1], valor))
            if rodada < leituras - 1:
                time.sleep(intervalo)
    except ImportError:
        ultimo_erro_integrado = "falta o pythonnet (rode: pip install -r requirements.txt)"
        return None
    except Exception as erro:  # driver ausente, sem administrador, DLL incompatível...
        ultimo_erro_integrado = f"a biblioteca não conseguiu ler os sensores ({type(erro).__name__})"
        return None
    pecas = {}
    for (tipo, nome, sensor), (atual, maxima) in maximas.items():
        pecas.setdefault((tipo, nome), []).append((sensor, atual, maxima))
    if not pecas:
        ultimo_erro_integrado = ("nenhum sensor de temperatura respondeu (abra como administrador "
                                 "e confira se o driver PawnIO está instalado)")
        return None
    ultimo_erro_integrado = ""
    return [(tipo, nome, sensores) for (tipo, nome), sensores in pecas.items()]


def ler_temperaturas(endereco=ENDERECO_PADRAO):
    """Tenta a biblioteca integrada; se não der, o servidor web do aplicativo."""
    pecas = ler_pecas_integrado()
    if pecas:
        resumo = resumir_temperaturas(arvore_a_partir_de_pecas(pecas))
        if resumo:
            resumo["fonte"] = "biblioteca integrada"
            return resumo
    resumo = resumir_temperaturas(ler_json(endereco))
    if resumo:
        resumo["fonte"] = "aplicativo (servidor web)"
    return resumo
