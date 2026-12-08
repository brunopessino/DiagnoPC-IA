"""
INSTALADOR DOS SENSORES - DiagnoPC IA
====================================
Baixa o LibreHardwareMonitor do GitHub OFICIAL para dentro do projeto
(ferramentas/LibreHardwareMonitor/), para o DiagnoPC ler as temperaturas
direto pela biblioteca, sem abrir nenhum programa.

Como rodar (a partir da pasta do projeto):
    python src/app.py --instalar-sensores

O que ele faz:
  1. Pergunta ao GitHub qual é a versão mais recente do LibreHardwareMonitor.
  2. Baixa o arquivo .zip da versão para Windows e confere o código de
     verificação (SHA-256) informado pelo GitHub, quando existe.
  3. Extrai em ferramentas/LibreHardwareMonitor/ (pasta fora do Git).
  4. Confere se o pythonnet está instalado e se o driver PawnIO existe.

Ele NÃO instala drivers e NÃO roda nenhum instalador.
"""

import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import urllib.request
import zipfile

from coleta import sensores

API_RELEASE = "https://api.github.com/repos/LibreHardwareMonitor/LibreHardwareMonitor/releases/latest"
PAGINA_PAWNIO = "https://github.com/namazso/PawnIO.Setup/releases"
USER_AGENT = "DiagnoPC-IA/1.0"


def escolher_arquivo(assets):
    """
    Entre os arquivos da versão, escolhe o .zip do aplicativo para Windows.
    Preferência: o pacote padrão (.NET Framework), depois qualquer .zip do aplicativo.
    """
    zips = [a for a in assets if str(a.get("name", "")).lower().endswith(".zip")]
    if not zips:
        return None

    def nota(asset):
        nome = asset["name"].lower()
        if nome == "librehardwaremonitor.zip":
            return 0
        if any(p in nome for p in ("net472", "netfx", "framework")):
            return 1
        if not re.search(r"net\.?\d", nome):
            return 2
        return 3
    return sorted(zips, key=nota)[0]


def conferir_sha256(conteudo, digest):
    """digest no formato 'sha256:abc...'. Sem digest, não há o que conferir (True)."""
    if not digest:
        return True
    tipo, _, esperado = str(digest).partition(":")
    if tipo.lower() != "sha256" or not esperado:
        return True
    return hashlib.sha256(conteudo).hexdigest().lower() == esperado.lower()


def _baixar(url, tempo_limite=120):
    pedido = urllib.request.Request(url, headers={"User-Agent": USER_AGENT,
                                                  "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(pedido, timeout=tempo_limite) as resposta:
        return resposta.read()


def extrair(conteudo, destino):
    """Extrai o .zip e garante que a DLL fique na raiz de 'destino'."""
    if os.path.isdir(destino):
        shutil.rmtree(destino)
    os.makedirs(destino)
    with zipfile.ZipFile(io.BytesIO(conteudo)) as arquivo:
        for item in arquivo.infolist():  # proteção contra caminhos maliciosos no .zip
            alvo = os.path.realpath(os.path.join(destino, item.filename))
            if not alvo.startswith(os.path.realpath(destino) + os.sep):
                raise ValueError(f"caminho inválido dentro do .zip: {item.filename}")
        arquivo.extractall(destino)
    if not sensores.biblioteca_instalada(destino):
        for raiz, _, arquivos in os.walk(destino):  # a DLL veio dentro de uma subpasta
            if sensores.DLL_LHM in arquivos:
                for nome in os.listdir(raiz):
                    shutil.move(os.path.join(raiz, nome), os.path.join(destino, nome))
                break
    return sensores.biblioteca_instalada(destino)


def pawnio_instalado():
    if os.name != "nt":
        return False
    try:
        resultado = subprocess.run(["sc", "query", "PawnIO"], capture_output=True, text=True,
                                   timeout=10, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return resultado.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def pythonnet_instalado():
    try:
        import pythonnet  # noqa: F401
        return True
    except ImportError:
        return False


def instalar():
    print("1) Procurando a versão mais recente do LibreHardwareMonitor no GitHub oficial...")
    try:
        versao = json.loads(_baixar(API_RELEASE, 30).decode("utf-8"))
    except Exception as erro:
        print(f"   Não foi possível consultar o GitHub ({type(erro).__name__}). Confira a internet.")
        return False
    arquivo = escolher_arquivo(versao.get("assets", []))
    if not arquivo:
        print("   Não achei o arquivo .zip da versão. Baixe manualmente e extraia em:")
        print(f"   {sensores.PASTA_LHM}")
        return False
    print(f"   Versão {versao.get('tag_name')} - arquivo {arquivo['name']} "
          f"({arquivo.get('size', 0) / 1024 / 1024:.1f} MB)")

    print("2) Baixando e conferindo...")
    try:
        conteudo = _baixar(arquivo["browser_download_url"])
    except Exception as erro:
        print(f"   Falha no download ({type(erro).__name__}).")
        return False
    if not conferir_sha256(conteudo, arquivo.get("digest")):
        print("   [ERRO] O arquivo baixado não bate com o código de verificação do GitHub. Nada foi instalado.")
        return False
    print("   Arquivo conferido." if arquivo.get("digest") else
          "   (O GitHub não informou código de verificação para este arquivo.)")

    print("3) Extraindo em ferramentas/LibreHardwareMonitor ...")
    try:
        ok = extrair(conteudo, sensores.PASTA_LHM)
    except (zipfile.BadZipFile, ValueError, OSError) as erro:
        print(f"   Falha ao extrair: {erro}")
        return False
    if not ok:
        print(f"   [ERRO] A biblioteca {sensores.DLL_LHM} não veio no pacote.")
        return False
    print("   Biblioteca instalada.")

    print("4) Conferindo o que mais é preciso...")
    if pythonnet_instalado():
        print("   [OK] pythonnet instalado.")
    else:
        print("   [FALTA] pythonnet. Rode: pip install -r requirements.txt")
    if pawnio_instalado():
        print("   [OK] Driver PawnIO instalado.")
    else:
        print("   [FALTA] Driver PawnIO, necessário para a temperatura do PROCESSADOR.")
        print(f"           Baixe o instalador oficial em {PAGINA_PAWNIO} e instale uma vez.")
        print("           (Placa de vídeo e discos costumam funcionar mesmo sem ele.)")
        print("           Aviso: alguns jogos com anti-cheat podem não gostar desse tipo de driver.")
    print("\nPronto. Teste com: python src/app.py --so-coleta  (abra o terminal como administrador)")
    return True
