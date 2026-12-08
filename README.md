# DiagnoPC IA — triagem de computadores com medições automáticas e IA

Evolução do [DiagnoPC](https://github.com/brunopessino/DiagnoPC), meu sistema especialista acadêmico (UVA).
O DiagnoPC IA **mede sozinho a saúde do computador**, **entende o problema descrito com as palavras da pessoa** usando IA (Gemini, da Google, com Groq e OpenRouter de reserva) e mantém as **13 regras originais** como a parte que garante a segurança do diagnóstico.

> **Princípio do projeto:** a IA ajuda a entender e a explicar, mas **quem decide o encaminhamento são as regras**. Tudo o que a IA devolve é conferido pelo código antes de ser usado.

## Telas

> Imagens geradas com dados de exemplo.

| Medições automáticas | O que a IA entendeu |
|---|---|
| ![Medições](docs/telas/medicoes.png) | ![Relato e IA](docs/telas/relato-ia.png) |

| Resultado: regras + análise da IA |
|---|
| ![Resultado](docs/telas/resultado.png) |

## O que mudou em relação ao DiagnoPC original

| | DiagnoPC (A4) | DiagnoPC IA |
|---|---|---|
| Entrada | Perguntas sim / não / não sei | Medições automáticas + relato livre + perguntas só do que falta |
| Saúde do hardware | Não mede | RAM, processador, disco, SMART, desligamentos inesperados, inicialização, bateria, internet e temperaturas |
| IA | Não usa | Gemini, com Groq e OpenRouter de reserva (planos gratuitos), validação e filtro de segurança |
| Decisão | Motor de regras | **O mesmo motor**, sem nenhuma alteração |
| Computador que não liga | Perguntas | Continua com as perguntas |

Os arquivos `base_conhecimento.py`, `inferencia.py`, `executar.py` e `casos.py` foram copiados do DiagnoPC **sem mudanças**, e os 19 testes originais continuam passando.

## Como funciona

```text
1. Medições automáticas  ──►  fatos confirmados + evidências (dicas)
2. Relato livre          ──►  IA traduz para fatos  ──►  código valida  ──►  pessoa confirma
3. Perguntas sim/não/não sei, só do que ainda falta (com as dicas das medições)
4. Motor de regras original decide o encaminhamento
5. IA explica causas prováveis e passos  ──►  código remove passos inseguros
6. Relatório completo (opcional) em relatorios/
```

**Ordem de confiança** quando duas fontes falam do mesmo fato: medição clara → resposta da pessoa → leitura da IA. A IA nunca sobrescreve uma medição.

## Medições automáticas

| Medição | Como é lida | Administrador? | Uso |
|---|---|---|---|
| Memória RAM | `psutil` | não | fato `memoria_no_limite` (≥ 90% sim, ≤ 60% não) |
| Processador (média de 2 s) | `psutil` | não | informação para a análise |
| Espaço livre no disco | `shutil` | não | fato `disco_quase_cheio` (< 10% ou < 10 GB) |
| Tempo ligado | `psutil` | não | alerta acima de 7 dias |
| Saúde dos discos (SMART) | `Get-PhysicalDisk` | não | fato `disco_alertas_ruidos` se Warning/Unhealthy |
| Erros de leitura/gravação | `Get-StorageReliabilityCounter` | **sim** | fato `disco_alertas_ruidos` se houver erros |
| Desligamentos inesperados (30 dias) | Evento 41 do Kernel-Power | não | evidência para `desliga_sozinho` |
| Duração da inicialização | Evento 100 (Diagnostics-Performance) | **sim** | evidência para `inicializacao_lenta` |
| Programas na inicialização | `Win32_StartupCommand` | não | evidência para `inicializacao_lenta` |
| Bateria | `psutil` + WMI | às vezes | alerta abaixo de 60% da capacidade original |
| Internet | conexão com 1.1.1.1 / 8.8.8.8 + DNS | não | indica a categoria Rede |
| Temperaturas | biblioteca do [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) carregada no Python (pythonnet); plano B: servidor web do aplicativo | **sim** | fato `aquecimento_ou_ruido` (CPU ≥ 95 °C ou GPU ≥ 90 °C) |

Uma medição só **confirma** um fato quando é clara. Quando é só uma pista, vira **evidência** e aparece junto da pergunta. Exemplo: o evento 41 também aparece quando alguém segura o botão de energia, então o sistema mostra a contagem e a pessoa confirma. Todos os limites ficam em `LIMITES`, no arquivo `src/fatos_automaticos.py`.

## Segurança e privacidade

- **Validação da IA** (`src/ia/validacao.py`): fatos, categorias e valores que não existem na base são descartados; textos têm tamanho máximo.
- **Filtro de passos inseguros:** passos como abrir o gabinete ou a fonte, formatar, desfragmentar, mexer na BIOS ou no registro são removidos, e o sistema avisa quantos removeu. Com suspeita de falha no disco, também saem os passos que gravam no disco (limpeza, instalação, atualização), seguindo a política de prioridade do DiagnoPC.
- **Relato isolado no prompt:** o texto da pessoa vai entre marcadores, e o prompt manda ignorar instruções escritas dentro dele.
- **Chaves fora do código:** as chaves ficam no arquivo `.env` (que está no `.gitignore`) ou em variáveis de ambiente, e vão no cabeçalho da requisição, nunca na URL.
- **Privacidade:** para a IA vão só o relato e o resumo das medições. Nome do computador, nome de usuário e arquivos nunca são enviados. Nos planos gratuitos, as empresas de IA podem usar o conteúdo enviado para melhorar os produtos delas, então **não escreva dados pessoais no relato**.
- **Sem driver próprio:** o DiagnoPC IA não instala drivers. O `--instalar-sensores` baixa só a biblioteca do LibreHardwareMonitor, do GitHub oficial, confere o SHA-256 e recusa `.zip` com caminhos fora da pasta. As versões recentes usam o driver PawnIO no lugar do antigo WinRing0, marcado como vulnerável pelo Windows Defender.
- **Funciona sem IA:** se todas as IAs falharem, o diagnóstico continua só com medições e regras, mostrando o motivo de cada falha.

## Instalação (Windows)

1. Instale o [Python 3.8 ou mais novo](https://www.python.org/downloads/) marcando **"Add python.exe to PATH"**.
2. Baixe este repositório e abra um terminal dentro da pasta.
3. Instale a dependência:
   ```bash
   pip install -r requirements.txt
   ```
4. **Chaves das IAs (gratuitas):** copie `.env.example` para `.env` e cole cada chave depois do `=` correspondente:
   - **Gemini** (principal): [aistudio.google.com](https://aistudio.google.com) → *Get API key* → *Create API key*
   - **Groq** (reserva 1): [console.groq.com](https://console.groq.com) → *API Keys* → *Create API Key*
   - **OpenRouter** (reserva 2): [openrouter.ai](https://openrouter.ai) → *Keys* → *Create Key*

   Basta uma chave para a IA funcionar; com as três, se uma estiver fora do ar ou sem cota, o programa passa para a próxima.
5. **Temperaturas (opcional):** rode uma vez
   ```bash
   python src/app.py --instalar-sensores
   ```
   Ele baixa o LibreHardwareMonitor do GitHub oficial para `ferramentas/` (fora do Git), confere o SHA-256 informado pelo GitHub e verifica o `pythonnet` e o driver **PawnIO**. A temperatura do processador exige o PawnIO instalado no Windows uma vez ([instalador oficial](https://github.com/namazso/PawnIO.Setup/releases)); o DiagnoPC não instala drivers. Depois disso, as temperaturas são lidas direto pela biblioteca, sem abrir programa nenhum (precisa de administrador). Plano B: abrir o aplicativo LibreHardwareMonitor e ligar **Options → Remote Web Server → Run**.

## Como usar

Clique duas vezes em **`Abrir DiagnoPC IA.bat`**. Ele pede permissão de administrador e abre a **interface no navegador** (`http://localhost:8000`). Deixe a janela preta aberta enquanto usa; para desligar, feche-a. A versão de terminal fica em **`Abrir DiagnoPC IA (terminal).bat`**.

A interface segue o mesmo fluxo do terminal: medições → relato → a IA entende e você confere → perguntas que faltam → resultado das regras → análise da IA → relatório. Ela escuta só em `127.0.0.1`, recusa outros endereços no cabeçalho `Host` e exige o cabeçalho `X-DiagnoPC` em toda chamada da API, para nenhuma página da internet usar o seu DiagnoPC (nem as suas chaves) por trás. Todo texto vindo da IA entra na página como texto, nunca como HTML.

Pelo terminal:

```bash
python src/interface_web.py     # interface no navegador
python src/app.py               # diagnóstico completo no terminal (medições + IA + regras)
python src/app.py --sem-ia      # sem IA (medições + regras)
python src/app.py --so-coleta   # só mostra as medições do computador
python src/app.py --modelos     # lista os modelos de IA que a sua chave enxerga
python src/app.py --testar-ia   # testa de verdade cada IA e modelo configurado
python src/app.py --instalar-sensores  # baixa o LibreHardwareMonitor para dentro do projeto
python src/executar.py          # DiagnoPC original, só perguntas
```

### IAs e modelos

O programa tenta as IAs na ordem **Gemini → Groq → OpenRouter** (só as que têm chave no `.env`). Se uma falhar por qualquer motivo, passa para a próxima, e lembra a que funcionou para a chamada seguinte. No Groq, que troca os modelos com frequência, o programa pergunta à própria API quais modelos existem no momento (`GET /models`) e usa até 3 de conversa, os maiores primeiro; no OpenRouter, `openrouter/free`, que escolhe um modelo gratuito disponível. Cada um pode ser fixado com `GROQ_MODEL` e `OPENROUTER_MODEL`.

No Gemini, sem a variável `GEMINI_MODEL`, o programa tenta, em ordem: `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-flash-lite-latest`, `gemini-flash-latest`, `gemini-2.5-flash` e `gemini-2.5-flash-lite`. Ele passa para o próximo quando um modelo não está liberado para a chave (404), está sem cota (429), sobrecarregado (5xx) ou demorando demais, e lembra o modelo que funcionou para a chamada seguinte. Se nenhum responder, a mensagem mostra o motivo de cada um. O `--testar-ia` mostra quais IAs e modelos funcionam com as suas chaves; para fixar um, use `GEMINI_MODEL` no `.env`.

### Abertura do sistema

Toda vez que o DiagnoPC IA abre, começa a abertura: você rola a página (ou o dedo, no celular) e um computador **se monta peça por peça**. Primeiro chega a placa-mãe; depois o processador encaixa no soquete, os pentes de RAM entram nos slots, a placa de vídeo desce no slot, o SSD entra no slot M.2, a ventoinha é presa e o monitor e o roteador completam a mesa. Cada peça tem um texto curto dizendo para que ela serve e o que o DiagnoPC mede nela.

Quando a última peça encaixa, o computador **liga**: as trilhas da placa acendem, as ventoinhas giram, as luzes piscam e a tela do monitor mostra "DiagnoPC IA · iniciando". A câmera entra na tela, a logo voa até o topo e o painel do sistema sobe por baixo.

![O computador se montando](docs/telas/abertura-montando.png)
![Ligando: a tela mostra o sistema iniciando](docs/telas/abertura-ligando.png)
![Transição para o painel](docs/telas/abertura-transicao.png)

- **Uma vez por início:** a abertura é o início do sistema, não uma apresentação opcional. Aparece toda vez que o DiagnoPC é aberto pelo `.bat`. Recarregar a página não repete: cada início do servidor gera um código novo (rota `/api/execucao`) e o navegador guarda o último que já mostrou.
- **Pular:** botão "Pular abertura" no canto ou tecla `Esc`.
- **A abertura não lê o computador.** Quem lê é a medição (abaixo).
- **Sem bibliotecas de fora:** só HTML, CSS 3D e Canvas (`src/web/intro.js`, `intro-pecas.js` e `intro.css`). GSAP e Three.js foram avaliados e descartados: o programa precisa funcionar sem internet e a página só aceita scripts dela mesma.
- **Não mexe no app:** a abertura é uma camada por cima; se ela falhar, o painel funciona do mesmo jeito.

### Resultado da medição em 3D

Depois de **Sim, medir este computador**, o resultado da leitura do seu hardware é entregue peça por peça:

1. enquanto mede, aparece a placa-mãe vazia, com uma luz de leitura passando;
2. ao rolar, vem **uma peça de cada vez em 3D**, girando (dá para arrastar para girar): processador, placa-mãe, memória RAM, placa de vídeo, disco, ventoinha, bateria (só notebook), Windows e internet;
3. ao lado de cada peça, uma ficha mostra **o que ela é** (modelo do processador, da placa-mãe, da placa de vídeo, marca e velocidade da memória, nome do disco, versão do Windows), **o que está medindo agora** (temperatura, uso, espaço, saúde, rotação) e **o que o diagnóstico concluiu**, na cor do estado: **ok**, **atenção**, **alerta** ou **não lido**;
4. no fim, todas as peças se encaixam na placa-mãe e aparece o resumo. Embaixo ficam as listas de sempre e o botão **Continuar**.

![Processador com a ficha (números de demonstração)](docs/telas/medicao-peca.png)
![Todas as peças encaixadas, com o resumo (números de demonstração)](docs/telas/medicao-final.png)

- Os números são **só os da medição**: nada de exemplo. Peça que não pôde ser lida aparece apagada, com o motivo.
- Os modelos das peças vêm do Windows (`ler_hardware` em `src/coleta/windows.py`, sem precisar de administrador). Temperaturas, ventoinhas e a temperatura da placa-mãe vêm do LibreHardwareMonitor.
- As peças e os achados de cada uma são montados em `src/pecas_medidas.py` e chegam pela rota `/api/medir` (campo `pecas`). O desenho fica em `src/web/montagem.js` e `montagem.css`.
- Botão **Pular para a lista** a qualquer momento.
- O servidor manda o navegador não guardar a página (`Cache-Control: no-store`): depois de atualizar os arquivos, a versão nova aparece na hora.

## Computador sem acesso de administrador

O DiagnoPC funciona sem administrador. Se a pessoa não tiver a senha (ou recusar a janela do Windows), o `.bat` abre o sistema do mesmo jeito e avisa o que ficou de fora.

| Leitura | Sem administrador | Por quê |
|---|---|---|
| Memória, uso do processador, espaço do disco, tempo ligado | funciona | psutil |
| Saúde SMART dos discos, modelos das peças, versão do Windows | funciona | consultas comuns do Windows |
| Desligamentos inesperados, programas que iniciam junto | funciona | registros que qualquer usuário lê |
| Bateria e internet | funciona | |
| **Temperaturas** (processador, placa de vídeo, placa-mãe) e ventoinhas | **não** | o Windows só deixa ler os sensores com um driver, e driver só carrega com administrador |
| **Erros de leitura/gravação do disco** | **não** | contadores protegidos do Windows |
| **Tempo da última inicialização** | **não** | registro protegido do Windows |

O que não foi lido aparece como "não lido" (com o motivo) e o sistema **pergunta** no lugar (sim / não / não sei). O diagnóstico continua funcionando.

**Para ter as temperaturas num computador sem administrador** (por exemplo, de empresa), quem tem a senha (o TI) faz isto **uma vez**:

1. Baixa o LibreHardwareMonitor oficial (github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases) e abre como administrador.
2. Em **Options**, marca **Run On Windows Startup** (ele passa a abrir sozinho, já com permissão, toda vez que o Windows liga).
3. Em **Options → Remote Web Server**, marca **Run** (porta 8085).

Depois disso, qualquer usuário abre o DiagnoPC normalmente: ele lê as temperaturas pelo endereço `http://localhost:8085`, sem pedir administrador. Isso deve ser combinado com o TI: não é uma forma de "passar por cima" da permissão, é o administrador autorizando uma vez.

## Testes

```bash
python tests/test_sistema.py      # 19 testes do motor de regras original
python tests/test_ia_e_coleta.py  # 66 testes das partes novas
```

Nenhum teste usa internet nem a chave real: as respostas da API e do LibreHardwareMonitor são simuladas. Eles cobrem a leitura dos sensores, a conversão de medições em fatos, a validação da IA, o filtro de segurança, a troca de modelo e de IA quando uma falha, a chave fora da URL e o fluxo completo de um disco com falha.

## Estrutura

```text
src/
  app.py                  programa principal (tela do terminal)
  interface_web.py        servidor da interface no navegador (só localhost)
  web/                    telas: index.html, estilo.css, app.js
                          abertura (o PC se monta e liga): intro.js, intro.css
                          peças 3D (usadas pelas duas): intro-pecas.js
                          resultado da medição em 3D: montagem.js, montagem.css
  diagnostico.py          junta medições, IA e regras
  pecas_medidas.py        medição -> peças da montagem 3D (estado e achados de cada peça)
  fatos_automaticos.py    medições -> fatos e evidências (com os LIMITES)
  instalar_sensores.py    baixa o LibreHardwareMonitor oficial para ferramentas/
  coleta/
    coletor.py            faz todas as leituras
    sistema.py            psutil: RAM, processador, disco, bateria, internet
    windows.py            PowerShell: SMART, eventos, inicialização, bateria, modelos das peças
    sensores.py           temperaturas: biblioteca integrada ou servidor web do LHM
  ia/
    provedores.py         fila de IAs: Gemini -> Groq -> OpenRouter
    gemini.py             cliente da API do Gemini (só biblioteca padrão)
    openai_compat.py      cliente para Groq e OpenRouter (formato OpenAI)
    prompts.py            os dois pedidos: ENTENDER e ANALISAR
    validacao.py          confere e filtra o que a IA devolve
  base_conhecimento.py    13 regras, fatos e fontes (original, sem mudanças)
  inferencia.py           motor de encadeamento à frente (original, sem mudanças)
  executar.py, casos.py   modo clássico e casos de teste (originais)
tests/
  test_sistema.py         testes originais
  test_ia_e_coleta.py     testes das partes novas
Abrir DiagnoPC IA.bat     abre a interface (pede administrador)
Abrir DiagnoPC IA (terminal).bat   versão de terminal
docs/telas/               imagens da interface
.env.example              modelo do arquivo da chave
```

## Limitações

- Computador que não liga ou não dá imagem não roda o programa: nesses casos valem as perguntas.
- As leituras de disco, eventos e bateria dependem do Windows e do fabricante; o que não puder ser lido aparece como indisponível.
- Pela biblioteca integrada, a temperatura é medida durante o diagnóstico (algumas leituras seguidas). Para pegar o pico do jogo, rode o DiagnoPC logo depois de jogar, ou deixe o aplicativo LibreHardwareMonitor aberto durante o jogo (plano B), que guarda a máxima.
- A IA pode errar. Por isso a decisão é das regras e a resposta da IA passa por validação e filtro.

## Uso de IA no desenvolvimento

Projeto desenvolvido pelo autor com apoio de ferramentas de IA (Claude, da Anthropic). A ideia, as decisões de projeto, a revisão e a validação são do autor.

## Autor

**Bruno Pessino** — estudante de Engenharia de Software na UVA.
[GitHub](https://github.com/brunopessino) · [LinkedIn](https://linkedin.com/in/brunopessino)
