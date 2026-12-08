"""
DIAGNÓSTICO - junta medições, IA e regras
=========================================
Funções sem entrada/saída de tela (fáceis de testar). A tela fica em app.py.

Ordem de confiança quando duas fontes falam do mesmo fato:
    1) medição automática clara   (a máquina mediu)
    2) resposta da pessoa         (ela confirmou)
    3) leitura da IA              (a IA interpretou o relato)
A IA nunca sobrescreve uma medição nem uma resposta da pessoa.
"""

from base_conhecimento import SAIDAS, FATOS_ENTRADA
from ia import gemini, prompts, provedores, validacao
from inferencia import inferir

TEXTO_VALOR = {True: "sim", False: "não", None: "não sei"}


def resumo_medicoes(interpretacao):
    """Texto curto com os achados, para mostrar à IA. Não inclui nome de usuário nem do computador."""
    achados = (interpretacao or {}).get("achados") or []
    if not achados:
        return "(nenhuma medição automática disponível)"
    return "\n".join(f"- [{a['nivel']}] {a['texto']}" for a in achados)


def combinar_fatos(medidos, da_ia):
    """
    Junta os fatos medidos com os fatos que a IA leu no relato.
    Devolve (fatos, conflitos). Em conflito, vale a medição e o conflito é registrado.
    """
    fatos = dict(da_ia or {})
    conflitos = []
    for fato, valor in (medidos or {}).items():
        if fato in fatos and fatos[fato] is not None and fatos[fato] != valor:
            conflitos.append(
                f"O relato indica {fato} = {TEXTO_VALOR[fatos[fato]]}, mas a medição mostra "
                f"{TEXTO_VALOR[valor]}. Vale a medição."
            )
        fatos[fato] = valor
    return fatos, conflitos


def categorias_para_investigar(da_ia, das_medicoes):
    """Categorias da IA primeiro (o que a pessoa relatou), depois as que as medições indicam."""
    ordem = []
    for c in list(da_ia or []) + sorted(das_medicoes or []):
        if c not in ordem:
            ordem.append(c)
    return ordem


def disco_suspeito(resultado):
    return "BACKUP_E_INTERROMPER" in (resultado.get("saidas") or {})


def entender_relato(relato, interpretacao):
    """Pedido ENTENDER. Devolve o entendimento validado (ou levanta gemini.ErroIA)."""
    bruto, modelo = provedores.perguntar_json(prompts.prompt_entender(relato, resumo_medicoes(interpretacao)))
    entendimento = validacao.validar_entendimento(bruto)
    if entendimento is None:
        raise gemini.ErroIA("a resposta da IA não pôde ser aproveitada.")
    entendimento["modelo"] = modelo
    return entendimento


def analisar(relato, interpretacao, fatos, resultado):
    """Pedido ANALISAR. Devolve a análise validada e filtrada (ou levanta gemini.ErroIA)."""
    prompt = prompts.prompt_analisar(relato, resumo_medicoes(interpretacao), fatos, resultado)
    bruto, modelo = provedores.perguntar_json(prompt)
    analise = validacao.validar_analise(bruto, disco_suspeito(resultado))
    if analise is None:
        raise gemini.ErroIA("a análise da IA veio vazia ou fora do formato.")
    analise["modelo"] = modelo
    return analise


def comparar(resultado, analise):
    """Aviso quando IA e regras não concordam. As regras são o lado mais conservador."""
    if not analise or analise.get("concorda") is not False:
        return ""
    principal = resultado.get("principal")
    nome = SAIDAS[principal]["nome"] if principal else "dados insuficientes"
    return (f"A IA não concorda totalmente com a triagem por regras ({nome}). "
            "Em caso de dúvida, siga o encaminhamento das regras: ele foi feito para ser o mais seguro.")


def diagnosticar(fatos):
    """Roda o motor de regras original (sem nenhuma alteração)."""
    return inferir({f: v for f, v in fatos.items() if f in FATOS_ENTRADA})
