"""
Temperaturas lidas pelo LibreHardwareMonitor (programa gratuito e de código aberto).

O Windows não informa a temperatura do processador de forma confiável sozinho.
Por isso, quando a pessoa deixa o LibreHardwareMonitor aberto com o servidor web
ligado (Options > Remote Web Server > Run), o DiagnoPC lê os sensores em
http://localhost:8085/data.json.

O DiagnoPC NÃO instala nenhum programa nem driver. Se o LibreHardwareMonitor não
estiver aberto, esta leitura simplesmente fica indisponível.
Use uma versão recente do LibreHardwareMonitor (com o driver PawnIO, e não o antigo WinRing0).

Do JSON são aproveitados só números de temperatura. O nome do computador, que
aparece no topo da árvore do LibreHardwareMonitor, é ignorado.
"""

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


def ler_temperaturas(endereco=ENDERECO_PADRAO):
    return resumir_temperaturas(ler_json(endereco))
