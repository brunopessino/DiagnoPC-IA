"""
DiagnoPC IA - programa principal (terminal)
==========================================
Como rodar (a partir da pasta do projeto):
    python src/app.py               -> diagnóstico completo (medições + IA + regras)
    python src/app.py --sem-ia      -> diagnóstico sem IA (medições + regras)
    python src/app.py --so-coleta   -> só mostra as medições do computador
    python src/app.py --modelos     -> lista os modelos de IA que a sua chave enxerga
    python src/app.py --testar-ia   -> testa de verdade cada IA e modelo configurado
    python src/app.py --instalar-sensores -> baixa o LibreHardwareMonitor para dentro do projeto
    python src/executar.py          -> DiagnoPC original (só perguntas), sem mudanças

Etapas do diagnóstico completo:
    1. Medições automáticas (se o problema for neste computador)
    2. Relato livre da pessoa -> a IA traduz para fatos -> a pessoa confirma
    3. Perguntas sim / não / não sei, só do que ainda falta
    4. Motor de regras original decide o encaminhamento
    5. A IA explica causas prováveis e passos (filtrados por segurança)
    6. Relatório completo pode ser salvo em arquivo
"""

import os
import sys
from datetime import datetime

from base_conhecimento import AVISO_GERAL, CATEGORIAS, FATOS_ENTRADA, REGRAS, SAIDAS, SAIDA_INSUFICIENTE
from coleta import coletar_tudo
import diagnostico
from executar import explicar, ler, perguntar
import fatos_automaticos
from ia import gemini, provedores
from inferencia import proxima_pergunta

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

LINHA = "=" * 72
FINA = "-" * 72
MARCA = {"alerta": "[ALERTA] ", "atencao": "[ATENÇÃO]", "ok": "[OK]     "}
REGRA_POR_ID = {r["id"]: r for r in REGRAS}
PASTA_RELATORIOS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "relatorios")


def titulo(texto):
    print(f"\n{LINHA}\n  {texto}\n{LINHA}")


def sim_ou_nao(texto):
    return ler(texto) in ("s", "sim")


# ----------------------------------------------------------------------------
# Etapa 1 - medições
# ----------------------------------------------------------------------------
def mostrar_medicoes(medicoes, interpretacao):
    titulo("1) MEDIÇÕES AUTOMÁTICAS")
    if not medicoes.get("administrador") and medicoes.get("sistema") == "Windows":
        print("  Dica: abra como administrador para ler também os erros do disco e o tempo de inicialização.")
    for achado in interpretacao["achados"]:
        print(f"  {MARCA[achado['nivel']]} {achado['texto']}")
    if not interpretacao["achados"]:
        print("  Nenhuma medição disponível.")
    if medicoes.get("indisponivel"):
        print("\n  Não foi possível ler: " + "; ".join(medicoes["indisponivel"]) + ".")
    if interpretacao["fatos"]:
        print("\n  Fatos confirmados pela medição (não serão perguntados):")
        for fato, valor in interpretacao["fatos"].items():
            print(f"    - {FATOS_ENTRADA[fato]['sim' if valor else 'nao']}")


def etapa_medicoes():
    print("\nMedindo o computador (leva alguns segundos)...")
    medicoes = coletar_tudo(lambda etapa: print(f"  ... {etapa}"))
    interpretacao = fatos_automaticos.interpretar(medicoes)
    mostrar_medicoes(medicoes, interpretacao)
    return medicoes, interpretacao


# ----------------------------------------------------------------------------
# Etapa 2 - relato e IA
# ----------------------------------------------------------------------------
def revisar_fatos_da_ia(fatos_ia):
    print("\n  O que a IA entendeu do seu relato:")
    for fato, valor in fatos_ia.items():
        print(f"    - {FATOS_ENTRADA[fato]['pergunta']}  ->  {diagnostico.TEXTO_VALOR[valor]}")
    while True:
        opcao = ler("\n  Está correto? [s] sim, usar tudo   [r] revisar um por um   [d] descartar: ")
        if opcao in ("s", "sim"):
            return dict(fatos_ia)
        if opcao == "d":
            return {}
        if opcao == "r":
            return {fato: perguntar(fato) for fato in fatos_ia}
        print("  Opção inválida.")


def etapa_relato(interpretacao, usar_ia):
    titulo("2) DESCREVA O PROBLEMA")
    print("  Conte com suas palavras o que está acontecendo (quando começou, quando acontece,")
    print("  o que já tentou). Não escreva senhas nem dados pessoais. Enter vazio para pular.")
    relato = ler("\n  Relato: ")
    if not relato:
        return "", None, {}
    if not usar_ia:
        return relato, None, {}
    print("\n  Enviando o relato para a IA...")
    try:
        entendimento = diagnostico.entender_relato(relato, interpretacao)
    except gemini.ErroIA as erro:
        print(f"  Não foi possível usar a IA agora: {erro}")
        print("  O diagnóstico continua normalmente com as perguntas.")
        return relato, None, {}
    if entendimento["resumo"]:
        print(f"\n  Resumo da IA: {entendimento['resumo']}")
    for detalhe in entendimento["detalhes"]:
        print(f"    • {detalhe}")
    if entendimento["descartados"]:
        print(f"  ({len(entendimento['descartados'])} item(ns) da resposta da IA foram descartados "
              "por não existirem na base.)")
    fatos_ia = {f: v for f, v in entendimento["fatos"].items() if f not in interpretacao["fatos"]}
    confirmados = revisar_fatos_da_ia(fatos_ia) if fatos_ia else {}
    return relato, entendimento, confirmados


# ----------------------------------------------------------------------------
# Etapa 3 - perguntas do que falta
# ----------------------------------------------------------------------------
def escolher_categorias():
    print("\n  Qual é o problema principal?")
    for chave, nome in CATEGORIAS.items():
        print(f"    [{chave}] {nome}")
    escolhidas = []
    while not escolhidas:
        texto = ler("  Digite um ou mais números (ex.: 3 ou 3,4): ")
        escolhidas = [c.strip() for c in texto.replace(" ", ",").split(",") if c.strip() in CATEGORIAS]
        if not escolhidas:
            print("  Opção inválida.")
    return escolhidas


def etapa_perguntas(fatos, categorias, evidencias):
    titulo("3) PERGUNTAS SOBRE O QUE AINDA FALTA")
    if not categorias:
        categorias = escolher_categorias()
    print("  Categorias investigadas: " + ", ".join(CATEGORIAS[c] for c in categorias))
    fez_pergunta = False
    for categoria in categorias:
        while (fato := proxima_pergunta(fatos, categoria)) is not None:
            for dica in evidencias.get(fato, []):
                print(f"\n  Dica das medições: {dica}")
            fatos[fato] = perguntar(fato)
            fez_pergunta = True
    if not fez_pergunta:
        print("  Nenhuma pergunta necessária: as medições e o relato já bastaram.")
    return fatos


# ----------------------------------------------------------------------------
# Etapas 4 e 5 - resultado
# ----------------------------------------------------------------------------
def mostrar_triagem(resultado):
    titulo("4) TRIAGEM POR REGRAS (decisão do sistema)")
    if resultado["conclusao"] == SAIDA_INSUFICIENTE:
        print(f"  {SAIDA_INSUFICIENTE}: não foi possível concluir.")
        print(f"  Motivo: {resultado['motivo']}")
        print("  Encaminhamento: confirme as informações que faltam ou procure um técnico.")
        return
    principal = SAIDAS[resultado["principal"]]
    print(f"  Encaminhamento principal: {principal['nome']}")
    print(f"  ({principal['descricao']})")
    for saida, ids in resultado["saidas"].items():
        suspensa = "  [SUSPENSA até fazer o backup]" if saida in resultado["suspensas"] else ""
        for rid in ids:
            regra = REGRA_POR_ID[rid]
            print(f"\n  {rid} - {regra['hipotese']}{suspensa}")
            print(f"     O que fazer: {regra['recomendacao']}")
            if regra["alerta"]:
                print(f"     Segurança:   {regra['alerta']}")


def mostrar_analise(analise, aviso):
    titulo("5) ANÁLISE DA IA (explicação complementar)")
    for i, causa in enumerate(analise["causas"], 1):
        print(f"  {i}. {causa['causa']}  (chance {causa['chance']})")
        if causa["explicacao"]:
            print(f"     {causa['explicacao']}")
    if analise["passos"]:
        print("\n  Passos sugeridos:")
        for i, passo in enumerate(analise["passos"], 1):
            print(f"    {i}) {passo}")
    if analise["passos_removidos"]:
        print(f"\n  [SEGURANÇA] {len(analise['passos_removidos'])} passo(s) sugerido(s) pela IA foram "
              "removidos por não serem seguros para fazer sozinho.")
    if analise["comentario"]:
        print(f"\n  Comentário da IA: {analise['comentario']}")
    if aviso:
        print(f"\n  [!] {aviso}")
    print(f"\n  (IA usada: {analise['modelo']}. A IA pode errar; as regras acima têm prioridade.)")


def montar_relatorio(medicoes, interpretacao, relato, entendimento, conflitos, resultado, analise, aviso):
    partes = [LINHA, f"RELATÓRIO DiagnoPC IA - {datetime.now():%d/%m/%Y %H:%M}", LINHA]
    partes.append("\nMEDIÇÕES AUTOMÁTICAS")
    partes += [f"  {MARCA[a['nivel']]} {a['texto']}" for a in interpretacao["achados"]] or ["  (nenhuma)"]
    if medicoes and medicoes.get("indisponivel"):
        partes.append("  Não lido: " + "; ".join(medicoes["indisponivel"]))
    partes.append("\nRELATO DA PESSOA")
    partes.append(f"  {relato or '(sem relato)'}")
    if entendimento:
        partes.append(f"  Resumo da IA: {entendimento['resumo']}")
    for conflito in conflitos:
        partes.append(f"  [!] {conflito}")
    partes.append("")
    # A explicação do DiagnoPC original já termina com o aviso; aqui ele sai do meio
    # e fica só no fim do relatório, para não aparecer duas vezes.
    trilha = explicar(resultado, "TRIAGEM POR REGRAS (trilha completa do motor de inferência)")
    partes.append(trilha.replace(f"\nAviso: {AVISO_GERAL}", ""))
    if analise:
        partes.append("\nANÁLISE DA IA")
        for causa in analise["causas"]:
            partes.append(f"  - {causa['causa']} (chance {causa['chance']}): {causa['explicacao']}")
        for i, passo in enumerate(analise["passos"], 1):
            partes.append(f"  {i}) {passo}")
        if analise["passos_removidos"]:
            partes.append("  Passos removidos por segurança: " + " | ".join(analise["passos_removidos"]))
        if analise["comentario"]:
            partes.append(f"  Comentário: {analise['comentario']}")
        if aviso:
            partes.append(f"  [!] {aviso}")
        partes.append(f"  IA usada: {analise['modelo']}")
    partes.append(f"\nAviso: {AVISO_GERAL}")
    return "\n".join(partes)


def salvar(texto):
    os.makedirs(PASTA_RELATORIOS, exist_ok=True)
    caminho = os.path.join(PASTA_RELATORIOS, f"diagnostico_{datetime.now():%Y%m%d_%H%M%S}.txt")
    with open(caminho, "w", encoding="utf-8") as arquivo:
        arquivo.write(texto + "\n")
    return caminho


# ----------------------------------------------------------------------------
# Fluxo completo
# ----------------------------------------------------------------------------
def diagnostico_completo(usar_ia=True):
    titulo("DiagnoPC IA - triagem de computadores com medições e IA")
    print(f"  {AVISO_GERAL}")
    if usar_ia and not provedores.ia_disponivel():
        print("\n  IA desligada: nenhuma chave de IA configurada no .env (veja o README).")
        usar_ia = False
    elif usar_ia:
        print(f"\n  IAs disponíveis, em ordem de tentativa: {provedores.nomes_configurados()}.")

    medicoes, interpretacao = None, fatos_automaticos.interpretar(None)
    if sim_ou_nao("\n  O problema é NESTE computador, onde o programa está aberto? [s/n]: "):
        medicoes, interpretacao = etapa_medicoes()
    else:
        print("  Certo. Sem medições: o diagnóstico será feito pelo relato e pelas perguntas.")

    relato, entendimento, fatos_ia = etapa_relato(interpretacao, usar_ia)
    fatos, _ = diagnostico.combinar_fatos(interpretacao["fatos"], fatos_ia)
    # Conflitos são calculados sobre tudo o que a IA leu, inclusive o que a medição já respondeu
    conflitos = diagnostico.combinar_fatos(interpretacao["fatos"], entendimento["fatos"])[1] if entendimento else []
    for conflito in conflitos:
        print(f"  [!] {conflito}")

    categorias = diagnostico.categorias_para_investigar(
        entendimento["categorias"] if entendimento else [], interpretacao["categorias"])
    fatos = etapa_perguntas(fatos, categorias, interpretacao["evidencias"])

    resultado = diagnostico.diagnosticar(fatos)
    mostrar_triagem(resultado)

    analise, aviso = None, ""
    if usar_ia:
        print("\n  Pedindo a análise da IA...")
        try:
            analise = diagnostico.analisar(relato, interpretacao, resultado["fatos_finais"], resultado)
            aviso = diagnostico.comparar(resultado, analise)
            mostrar_analise(analise, aviso)
        except gemini.ErroIA as erro:
            print(f"  Análise da IA indisponível: {erro} A triagem por regras acima continua válida.")

    texto = montar_relatorio(medicoes, interpretacao, relato, entendimento, conflitos,
                             resultado, analise, aviso)
    if sim_ou_nao("\n  Deseja salvar o relatório completo em arquivo? [s/n]: "):
        print(f"  Relatório salvo em: {salvar(texto)}")


def main(argumentos):
    if not argumentos:
        diagnostico_completo(usar_ia=True)
    elif argumentos[0] == "--sem-ia":
        diagnostico_completo(usar_ia=False)
    elif argumentos[0] == "--so-coleta":
        etapa_medicoes()
    elif argumentos[0] == "--instalar-sensores":
        import instalar_sensores
        instalar_sensores.instalar()
    elif argumentos[0] == "--testar-ia":
        print("Testando cada IA e modelo configurado (uma pergunta mínima para cada)...\n")
        try:
            for rotulo, resultado in provedores.testar_todos():
                print(f"  {rotulo:<42} {resultado}")
        except gemini.ErroIA as erro:
            print(f"Erro: {erro}")
    elif argumentos[0] == "--modelos":
        try:
            for nome in gemini.listar_modelos():
                print(nome)
        except gemini.ErroIA as erro:
            print(f"Erro: {erro}")
    else:
        print(__doc__)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except (KeyboardInterrupt, EOFError):
        print("\n\nExecução interrompida.")
