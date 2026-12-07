"""
COLETA AUTOMÁTICA - DiagnoPC IA
===============================
Lê informações do próprio computador para que a pessoa não precise
responder o que a máquina consegue medir sozinha.

Cada coletor devolve um dicionário simples. Quando uma leitura não é
possível (outro sistema operacional, falta de permissão, programa extra
fechado), o valor fica None e o motivo vai para a lista "indisponivel".
Nenhum coletor lê arquivos, nomes de usuário ou dados pessoais.
"""

from .coletor import coletar_tudo  # noqa: F401
