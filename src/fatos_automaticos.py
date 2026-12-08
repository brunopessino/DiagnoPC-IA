"""
FATOS AUTOMÁTICOS - transforma medições em fatos da base de conhecimento
=======================================================================
Regra de ouro: a máquina só CONFIRMA um fato quando a medição é clara.
Quando a medição só dá uma pista, ela vira uma "evidência" que aparece junto
da pergunta, e quem responde continua sendo a pessoa.

Exemplos:
  - memória em 95%  -> memoria_no_limite = sim (fato confirmado)
  - disco "Healthy" -> nada (o SMART saudável não prova que o disco não faz ruído)
  - 3 desligamentos inesperados no registro -> evidência para "desliga_sozinho"
    (o mesmo registro aparece quando alguém segura o botão de energia)

Os limites ficam todos em LIMITES, para facilitar ajustes e testes.
"""

LIMITES = {
    "ram_alta": 90,            # % de memória em uso -> memoria_no_limite = sim
    "ram_baixa": 60,           # % de memória em uso -> memoria_no_limite = não
    "disco_livre_pouco_pct": 10,
    "disco_livre_pouco_gb": 10,
    "disco_livre_ok_pct": 20,
    "disco_livre_ok_gb": 20,
    "cpu_quente_c": 95,        # temperatura máxima do processador
    "gpu_quente_c": 90,        # temperatura máxima da placa de vídeo (sensor "GPU Core")
    "cpu_uso_alto": 90,        # % de uso do processador
    "inicializacao_lenta_s": 120,
    "muitos_programas_inicio": 15,
    "bateria_gasta_pct": 60,
    "dias_sem_reiniciar": 7,
}

SAUDE_RUIM = {"Warning", "Unhealthy"}


def _achado(lista, nivel, texto, pecas=()):
    """pecas: quais peças da montagem 3D o achado descreve (cpu, gpu, ram, disco, ventoinha,
    bateria, windows, rede). Só serve para a tela mostrar o achado junto da peça certa."""
    lista.append({"nivel": nivel, "texto": texto, "pecas": list(pecas)})


def interpretar(medicoes, limites=LIMITES):
    """
    Devolve:
      fatos       {fato: True/False}  - só o que a medição confirma com clareza
      evidencias  {fato: [texto]}     - pistas mostradas junto da pergunta
      achados     [{nivel, texto}]    - resumo legível (nivel: alerta, atencao, ok)
      categorias  {"3", "4", ...}     - categorias que as medições indicam investigar
    """
    fatos, evidencias, achados, categorias = {}, {}, [], set()
    m = medicoes or {}

    def evidencia(fato, texto):
        evidencias.setdefault(fato, []).append(texto)

    # ---- memória
    memoria = m.get("memoria")
    if memoria:
        uso = memoria["uso_percentual"]
        if uso >= limites["ram_alta"]:
            fatos["memoria_no_limite"] = True
            categorias.add("3")
            _achado(achados, "atencao", f"Memória RAM em {uso:.0f}% de uso ({memoria['total_gb']} GB no total).", ("ram",))
        elif uso <= limites["ram_baixa"]:
            fatos["memoria_no_limite"] = False
            _achado(achados, "ok", f"Memória RAM em {uso:.0f}% de uso ({memoria['total_gb']} GB no total).", ("ram",))
        else:
            evidencia("memoria_no_limite", f"Agora a memória está em {uso:.0f}% de uso.")
            _achado(achados, "ok", f"Memória RAM em {uso:.0f}% de uso ({memoria['total_gb']} GB no total).", ("ram",))

    # ---- disco principal
    disco = m.get("disco")
    if disco:
        livre_pct, livre_gb = disco["livre_percentual"], disco["livre_gb"]
        texto = f"Disco {disco['unidade']} com {livre_gb} GB livres ({livre_pct:.0f}% do total)."
        if livre_pct < limites["disco_livre_pouco_pct"] or livre_gb < limites["disco_livre_pouco_gb"]:
            fatos["disco_quase_cheio"] = True
            categorias.add("3")
            _achado(achados, "atencao", texto, ("disco",))
        elif livre_pct >= limites["disco_livre_ok_pct"] and livre_gb >= limites["disco_livre_ok_gb"]:
            fatos["disco_quase_cheio"] = False
            _achado(achados, "ok", texto, ("disco",))
        else:
            evidencia("disco_quase_cheio", texto)
            _achado(achados, "atencao", texto, ("disco",))

    # ---- saúde dos discos (SMART) e contadores de erro
    problemas = []
    for d in m.get("saude_discos") or []:
        if d["saude"] in SAUDE_RUIM:
            problemas.append(f"o Windows marca o disco \"{d['nome']}\" como {d['saude']}")
    for c in m.get("erros_discos") or []:
        erros = sum(x for x in (c.get("erros_leitura"), c.get("erros_gravacao")) if isinstance(x, int))
        if erros > 0:
            problemas.append(f"há {erros} erro(s) de leitura/gravação não corrigidos no disco {c['disco']}")
    if problemas:
        fatos["disco_alertas_ruidos"] = True
        categorias.add("5")
        _achado(achados, "alerta", "Sinais de falha no armazenamento: " + "; ".join(problemas) + ".", ("disco",))
    elif m.get("saude_discos"):
        _achado(achados, "ok", "O Windows considera todos os discos saudáveis.", ("disco",))

    # ---- temperaturas (LibreHardwareMonitor)
    temperaturas = m.get("temperaturas") or {}
    quentes, pecas_quentes = [], []
    cpu, gpu = temperaturas.get("cpu"), temperaturas.get("gpu")
    if cpu and cpu["maxima_c"] >= limites["cpu_quente_c"]:
        quentes.append(f"processador chegou a {cpu['maxima_c']:.0f} °C")
        pecas_quentes.append("cpu")
    if gpu and gpu["maxima_c"] >= limites["gpu_quente_c"]:
        quentes.append(f"placa de vídeo chegou a {gpu['maxima_c']:.0f} °C")
        pecas_quentes.append("gpu")
    if quentes:
        fatos["aquecimento_ou_ruido"] = True
        categorias.add("4")
        _achado(achados, "alerta", "Temperatura alta: " + "; ".join(quentes) + ".", pecas_quentes)
    elif cpu or gpu:
        partes = []
        if cpu:
            partes.append(f"processador {cpu['atual_c']:.0f} °C (máx. {cpu['maxima_c']:.0f} °C)")
        if gpu:
            partes.append(f"placa de vídeo {gpu['atual_c']:.0f} °C (máx. {gpu['maxima_c']:.0f} °C)")
        texto = "Temperaturas normais: " + "; ".join(partes) + "."
        if temperaturas.get("fonte"):
            texto += f" (lidas pela {temperaturas['fonte']})"
        _achado(achados, "ok", texto, [p for p, t in (("cpu", cpu), ("gpu", gpu)) if t])
        if temperaturas.get("fonte") == "biblioteca integrada":
            conselho = " Se o problema só aparece em jogos, rode o DiagnoPC logo depois de jogar, com o PC ainda quente."
        else:
            conselho = (" Se o problema só aparece em jogos, deixe o LibreHardwareMonitor aberto "
                        "enquanto joga para registrar a máxima.")
        evidencia("aquecimento_ou_ruido", texto + conselho)

    # ---- desligamentos inesperados (só evidência)
    desligamentos = m.get("desligamentos_inesperados")
    if desligamentos and desligamentos["quantidade"] > 0:
        texto = (f"O Windows registrou {desligamentos['quantidade']} desligamento(s) inesperado(s) "
                 f"nos últimos {desligamentos['dias']} dias.")
        evidencia("desliga_sozinho", texto)
        categorias.add("4")
        _achado(achados, "atencao", texto, ("windows",))

    # ---- inicialização (só evidência)
    inicio = m.get("ultima_inicializacao")
    if inicio and inicio["segundos"] >= limites["inicializacao_lenta_s"]:
        texto = f"A última inicialização do Windows levou cerca de {inicio['segundos']} segundos."
        evidencia("inicializacao_lenta", texto)
        _achado(achados, "atencao", texto, ("windows",))
    programas = m.get("programas_inicializacao")
    if programas and programas["quantidade"] >= limites["muitos_programas_inicio"]:
        texto = f"{programas['quantidade']} programas iniciam junto com o Windows."
        evidencia("inicializacao_lenta", texto)
        _achado(achados, "atencao", texto, ("windows",))

    # ---- processador e tempo ligado (só informação para a análise)
    processador = m.get("processador")
    if processador and processador["uso_percentual"] >= limites["cpu_uso_alto"]:
        _achado(achados, "atencao", f"Processador em {processador['uso_percentual']:.0f}% de uso durante a medição.", ("cpu",))
    ligado = m.get("tempo_ligado")
    if ligado and ligado["horas_ligado"] >= limites["dias_sem_reiniciar"] * 24:
        _achado(achados, "atencao", f"O computador está há {ligado['horas_ligado'] / 24:.0f} dias sem reiniciar.", ("windows",))

    # ---- bateria
    bateria = m.get("bateria") or {}
    if "saude_percentual" in bateria and bateria["saude_percentual"] < limites["bateria_gasta_pct"]:
        _achado(achados, "atencao", f"A bateria guarda só {bateria['saude_percentual']}% da carga original.", ("bateria",))

    # ---- internet
    internet = m.get("internet")
    if internet:
        if internet["alcanca_internet"] and internet["dns_funciona"]:
            _achado(achados, "ok", "Internet funcionando neste computador durante o teste.", ("rede",))
        else:
            texto = ("Sem acesso à internet durante o teste."
                     if not internet["alcanca_internet"]
                     else "A conexão existe, mas a tradução de nomes (DNS) falhou.")
            categorias.add("6")
            _achado(achados, "atencao", texto, ("rede",))
            evidencia("falha_wifi", texto)

    return {"fatos": fatos, "evidencias": evidencias, "achados": achados, "categorias": categorias}
