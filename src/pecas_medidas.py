"""
PEÇAS DA MEDIÇÃO - o que a montagem 3D da tela de medições mostra
================================================================
Transforma as medições (coleta/coletor.py) e o que o diagnóstico concluiu delas
(fatos_automaticos.interpretar) numa lista de peças: processador, memória, placa de
vídeo, disco, ventoinha, bateria, Windows e internet.

Cada peça traz:
  tipo, titulo        qual peça é (processador, placa-mãe, memória, placa de vídeo...)
  lido                se a medição conseguiu ler essa peça
  motivo              por que não foi lida (quando lido é False)
  numero, unidade     o número principal da ficha (já formatado em português)
  nome                modelo da peça, quando o Windows informa
  detalhes            outras leituras, em frases curtas
  estado              ok / atencao / alerta / sem_leitura  (o pior achado da peça)
  achados             os achados do diagnóstico que falam dessa peça
  visual              números crus para o desenho 3D (temperatura, rpm, % de uso...)

Nada aqui é inventado: o que não foi medido fica sem número e aparece apagado na tela.
"""

import platform

ORDEM_ESTADO = {"ok": 0, "atencao": 1, "alerta": 2}
SAUDE_RUIM = {"Warning", "Unhealthy"}
SEM_TEMPERATURA = ("Temperatura não lida. Abra o DiagnoPC como administrador "
                   "(o arquivo \"Abrir DiagnoPC IA.bat\" já faz isso) e instale os sensores.")


def versao_windows():
    """Reserva para quando a leitura dos modelos das peças falhar."""
    if platform.system() != "Windows":
        return platform.system() or ""
    try:
        compilacao = int(platform.version().split(".")[-1])
    except (ValueError, IndexError):
        compilacao = 0
    return "Windows 11" if compilacao >= 22000 else f"Windows {platform.release()}"


def br(valor, casas=0):
    """Número no jeito brasileiro: 1.234,5"""
    texto = f"{valor:,.{casas}f}"
    return texto.replace(",", "_").replace(".", ",").replace("_", ".")


def _peca(tipo, titulo, **campos):
    base = {"tipo": tipo, "titulo": titulo, "lido": True, "motivo": None, "numero": "--", "unidade": "",
            "nome": "", "detalhes": [], "estado": "ok", "achados": [], "visual": {}}
    base.update(campos)
    return base


def montar(medicoes, interpretacao, vivos=None):
    m = medicoes or {}
    vivos = vivos or {}
    achados = (interpretacao or {}).get("achados", [])
    temperaturas = m.get("temperaturas") or {}
    pecas = []

    hw = m.get("hardware") or {}

    # ---- processador
    cpu_t = temperaturas.get("cpu")
    proc = m.get("processador")
    cpu_v = vivos.get("cpu") or {}
    cpu_hw = hw.get("processador") or {}
    if cpu_t or proc or cpu_hw.get("nome"):
        p = _peca("cpu", "Processador", nome=cpu_hw.get("nome") or cpu_v.get("nome") or "")
        if cpu_t:
            p.update(numero=br(cpu_t["atual_c"]), unidade="°C")
            p["detalhes"].append(f"máxima na medição: {br(cpu_t['maxima_c'])} °C")
        elif proc:
            p.update(numero=br(proc["uso_percentual"]), unidade="% de uso", motivo=SEM_TEMPERATURA)
        else:
            p.update(motivo=SEM_TEMPERATURA)
        if proc and cpu_t:
            p["detalhes"].append(f"{br(proc['uso_percentual'])}% de uso durante a medição")
        if cpu_hw.get("nucleos") and cpu_hw.get("threads"):
            p["detalhes"].append(f"{cpu_hw['nucleos']} núcleos e {cpu_hw['threads']} threads")
        elif proc and proc.get("nucleos"):
            p["detalhes"].append(f"{proc['nucleos']} núcleos")
        if cpu_v.get("mhz"):
            p["detalhes"].append(f"{br(cpu_v['mhz'] / 1000, 1)} GHz agora")
        elif cpu_hw.get("mhz_max"):
            p["detalhes"].append(f"{br(cpu_hw['mhz_max'] / 1000, 1)} GHz de frequência base")
        p["visual"] = {"temp_c": cpu_t["atual_c"] if cpu_t else None,
                       "carga": proc["uso_percentual"] if proc else None}
        pecas.append(p)

    # ---- placa-mãe
    placa = hw.get("placa_mae") or {}
    bios = hw.get("bios") or {}
    computador = hw.get("computador") or {}
    placa_temp = vivos.get("placa_temp_c")
    nome_placa = " ".join(x for x in (placa.get("fabricante"), placa.get("modelo")) if x)
    if nome_placa or placa_temp is not None:
        p = _peca("placa", "Placa-mãe", nome=nome_placa)
        if placa_temp is not None:
            p.update(numero=br(placa_temp), unidade="°C")
        else:
            p.update(unidade="°C", motivo=SEM_TEMPERATURA)
        if bios.get("versao"):
            p["detalhes"].append(f"BIOS {bios['versao']}" + (f", de {bios['data']}" if bios.get("data") else ""))
        nome_pc = " ".join(x for x in (computador.get("fabricante"), computador.get("modelo")) if x)
        if nome_pc and nome_pc != nome_placa:
            p["detalhes"].append(f"{'notebook' if computador.get('notebook') else 'computador'}: {nome_pc}")
        p["visual"] = {"temp_c": placa_temp}
        pecas.append(p)

    # ---- memória
    memoria = m.get("memoria")
    if memoria:
        usada = memoria["total_gb"] * memoria["uso_percentual"] / 100
        p = _peca("ram", "Memória RAM", numero=br(memoria["uso_percentual"]), unidade="% em uso")
        p["detalhes"].append(f"{br(usada, 1)} de {br(memoria['total_gb'])} GB ocupados")
        mem_hw = hw.get("memoria") or {}
        if mem_hw.get("pentes"):
            tamanhos = sorted(set(mem_hw["gb_por_pente"]))
            texto = (f"{mem_hw['pentes']} pente{'s' if mem_hw['pentes'] > 1 else ''} de {tamanhos[0]} GB"
                     if len(tamanhos) == 1 else f"{mem_hw['pentes']} pentes ({' + '.join(f'{t} GB' for t in mem_hw['gb_por_pente'])})")
            if mem_hw.get("mhz"):
                texto += f" a {mem_hw['mhz']} MHz"
            p["detalhes"].append(texto)
            if mem_hw.get("fabricante"):
                p["nome"] = mem_hw["fabricante"]
        p["visual"] = {"uso": memoria["uso_percentual"], "total_gb": memoria["total_gb"], "usada_gb": usada}
        pecas.append(p)
    else:
        pecas.append(_peca("ram", "Memória RAM", lido=False, motivo="Memória não lida (falta o psutil)."))

    # ---- placa de vídeo
    gpu_t = temperaturas.get("gpu")
    gpu_v = vivos.get("gpu") or {}
    videos = [v for v in (hw.get("video") or []) if "basic" not in v["nome"].lower()
              and "remote" not in v["nome"].lower()]
    video = next((v for v in videos if gpu_v.get("nome") and v["nome"].lower() in gpu_v["nome"].lower()),
                 videos[0] if videos else {})
    if gpu_t or video:
        p = _peca("gpu", "Placa de vídeo", nome=video.get("nome") or gpu_v.get("nome") or "")
        if gpu_t:
            p.update(numero=br(gpu_t["atual_c"]), unidade="°C")
            p["detalhes"].append(f"máxima na medição: {br(gpu_t['maxima_c'])} °C")
        else:
            p.update(unidade="°C", motivo=SEM_TEMPERATURA)
        if gpu_v.get("carga") is not None:
            p["detalhes"].append(f"{br(gpu_v['carga'])}% de uso")
        if gpu_v.get("rpm"):
            p["detalhes"].append(f"ventoinhas a {br(gpu_v['rpm'])} rpm")
        elif gpu_v:
            p["detalhes"].append("ventoinhas paradas (normal com pouco uso)")
        if video.get("driver"):
            p["detalhes"].append(f"driver {video['driver']}")
        if len(videos) > 1:
            p["detalhes"].append("também tem: " + ", ".join(v["nome"] for v in videos if v is not video))
        p["visual"] = {"temp_c": gpu_t["atual_c"] if gpu_t else None, "rpm": gpu_v.get("rpm") or 0}
        pecas.append(p)
    elif not cpu_t:
        # sem nenhuma temperatura não dá para saber se existe placa de vídeo dedicada
        pecas.append(_peca("gpu", "Placa de vídeo", lido=False, motivo=SEM_TEMPERATURA))
    # (com a temperatura do processador lida e nenhuma placa de vídeo, ela não existe: a peça não aparece)

    # ---- disco
    disco = m.get("disco")
    saudes = m.get("saude_discos") or []
    erros = m.get("erros_discos") or []
    if disco or saudes:
        principal = saudes[0] if saudes else {}
        tipo_midia = (principal.get("tipo") or "").upper()
        p = _peca("disco", "Disco (HD)" if tipo_midia == "HDD" else "Disco (SSD)" if tipo_midia == "SSD" else "Disco",
                  nome=principal.get("nome") or "")
        if disco:
            p.update(numero=br(disco["livre_gb"]), unidade="GB livres")
            p["detalhes"].append(f"{br(disco['livre_percentual'])}% livre no {disco['unidade']} "
                                 f"(de {br(disco['total_gb'])} GB)")
        for d in saudes:
            situacao = "o Windows avisa problema" if d["saude"] in SAUDE_RUIM else "saudável"
            p["detalhes"].append(f"{d['nome']}: {situacao}")
        for c in erros:
            soma = sum(x for x in (c.get("erros_leitura"), c.get("erros_gravacao")) if isinstance(x, int))
            if soma:
                p["detalhes"].append(f"{soma} erro(s) de leitura/gravação não corrigidos")
            if isinstance(c.get("temperatura_c"), (int, float)) and c["temperatura_c"] > 0:
                p["detalhes"].append(f"{br(c['temperatura_c'])} °C")
            if isinstance(c.get("desgaste_percentual"), (int, float)):
                p["detalhes"].append(f"desgaste: {br(c['desgaste_percentual'])}%")
        p["visual"] = {"tipo": tipo_midia, "saude": principal.get("saude"),
                       "livre_pct": disco["livre_percentual"] if disco else None,
                       "total_gb": disco["total_gb"] if disco else None}
        pecas.append(p)

    # ---- ventoinha (só quando os sensores acharam uma girando)
    ventoinhas = vivos.get("ventoinhas") or []
    if ventoinhas:
        f = ventoinhas[0]
        p = _peca("ventoinha", "Ventoinha", numero=br(f["rpm"]), unidade="rpm")
        p["detalhes"].append("a da placa de vídeo" if f["origem"] == "placa de vídeo" else "a que mais gira no gabinete")
        if len(ventoinhas) > 1:
            p["detalhes"].append(f"{len(ventoinhas)} ventoinhas girando")
        p["visual"] = {"rpm": f["rpm"]}
        pecas.append(p)

    # ---- bateria (só notebook)
    bateria = m.get("bateria")
    if bateria and "carga_percentual" in bateria:
        p = _peca("bateria", "Bateria", numero=br(bateria["carga_percentual"]), unidade="%")
        p["detalhes"].append("na tomada" if bateria.get("na_tomada") else "usando a bateria")
        if "saude_percentual" in bateria:
            p["detalhes"].append(f"guarda {bateria['saude_percentual']}% da carga original")
        p["visual"] = {"carga": bateria["carga_percentual"], "na_tomada": bool(bateria.get("na_tomada"))}
        pecas.append(p)

    # ---- Windows
    ligado = m.get("tempo_ligado")
    desligamentos = m.get("desligamentos_inesperados")
    inicio = m.get("ultima_inicializacao")
    programas = m.get("programas_inicializacao")
    if ligado or desligamentos or inicio or programas:
        so = hw.get("windows") or {}
        versao = so.get("nome") or versao_windows()
        p = _peca("windows", "Windows", nome=versao + (f" (compilação {so['build']})" if so.get("build") else ""))
        if ligado:
            horas = ligado["horas_ligado"]
            if horas >= 48:
                p.update(numero=br(horas / 24), unidade="dias ligado")
            else:
                p.update(numero=br(horas, 1), unidade="h ligado")
        if desligamentos is not None:
            p["detalhes"].append(f"{desligamentos['quantidade']} desligamento(s) inesperado(s) "
                                 f"em {desligamentos['dias']} dias")
        if inicio:
            p["detalhes"].append(f"última inicialização: {inicio['segundos']} s")
        if programas:
            p["detalhes"].append(f"{programas['quantidade']} programas iniciam com o Windows")
        p["visual"] = {"versao": versao, "horas_ligado": ligado["horas_ligado"] if ligado else None}
        pecas.append(p)

    # ---- internet
    internet = m.get("internet")
    if internet:
        ok = internet["alcanca_internet"] and internet["dns_funciona"]
        numero = "Conectado" if ok else ("Sem internet" if not internet["alcanca_internet"] else "DNS falhou")
        p = _peca("rede", "Internet", numero=numero)
        p["detalhes"].append("chega aos servidores da internet" if internet["alcanca_internet"]
                             else "não chega aos servidores da internet")
        p["detalhes"].append("DNS respondendo" if internet["dns_funciona"] else "os nomes dos sites não são encontrados (DNS)")
        p["visual"] = {"internet": internet["alcanca_internet"], "dns": internet["dns_funciona"]}
        pecas.append(p)

    # ---- achados de cada peça e o estado (o pior achado)
    for p in pecas:
        p["achados"] = [{"nivel": a["nivel"], "texto": a["texto"]} for a in achados if p["tipo"] in a.get("pecas", ())]
        if not p["lido"]:
            p["estado"] = "sem_leitura"
        elif p["achados"]:
            p["estado"] = max((a["nivel"] for a in p["achados"]), key=lambda n: ORDEM_ESTADO.get(n, 0))
    return pecas
