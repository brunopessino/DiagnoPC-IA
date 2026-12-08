/* =========================================================
   DiagnoPC IA · Lógica da tela
   A tela só mostra e coleta respostas: quem decide é o servidor
   (as mesmas regras do terminal). Todo texto que vem do servidor,
   inclusive o da IA, entra na página como TEXTO (textContent),
   nunca como HTML.
   ========================================================= */
"use strict";

const VALORES = { sim: true, nao: false, nao_sei: null };
const NOMES_VALOR = new Map([[true, "Sim"], [false, "Não"], [null, "Não sei"]]);

const estado = {
  fatos: {},          // respostas confirmadas pela pessoa (ou lidas pela IA e confirmadas)
  categoriasIA: [],
  categorias: [],
  perguntasFeitas: 0,
  iaDisponivel: false,
};

/* ---------- utilidades ---------- */
const $ = (id) => document.getElementById(id);

function el(tag, classe, texto) {
  const elemento = document.createElement(tag);
  if (classe) elemento.className = classe;
  if (texto !== undefined && texto !== null) elemento.textContent = String(texto);
  return elemento;
}

function limpar(elemento) {
  while (elemento.firstChild) elemento.removeChild(elemento.firstChild);
}

async function api(rota, dados = {}) {
  const resposta = await fetch(rota, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-DiagnoPC": "1" },
    body: JSON.stringify(dados),
  });
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(corpo.erro || `Erro ${resposta.status}`);
  return corpo;
}

function mostrarTela(id, etapa) {
  document.querySelectorAll(".tela").forEach((tela) => { tela.hidden = tela.id !== id; });
  document.querySelectorAll(".etapas li").forEach((item) => {
    const numero = Number(item.dataset.etapa);
    item.classList.toggle("atual", numero === etapa);
    item.classList.toggle("feita", etapa > numero);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function mostrarErro(mensagem) {
  const caixa = $("erro-ia");
  limpar(caixa);
  caixa.appendChild(el("strong", null, "Não foi possível concluir esta etapa."));
  caixa.appendChild(el("p", "suave", mensagem));
  caixa.hidden = false;
}

/* ---------- início ---------- */
async function iniciar() {
  Object.assign(estado, { fatos: {}, categoriasIA: [], categorias: [], perguntasFeitas: 0 });
  $("relato").value = "";
  $("salvo").textContent = "";
  try {
    const dados = await api("/api/inicio");
    $("aviso-geral").textContent = dados.aviso;
    $("aviso-resultado").textContent = dados.aviso;
    estado.iaDisponivel = Boolean(dados.ias);
    estado.listaCategorias = dados.categorias;
    const status = $("status-ia");
    status.textContent = dados.ias ? `IAs: ${dados.ias}` : "IA desligada (sem chave no .env)";
    status.className = `status-ia ${dados.ias ? "ligada" : "desligada"}`;
    $("info-ia-relato").textContent = dados.ias
      ? "A IA vai traduzir o seu relato para as perguntas do sistema. Você confere tudo antes de continuar."
      : "IA desligada: o relato vai para o relatório, e o sistema segue com as perguntas.";
    $("btn-enviar-relato").textContent = dados.ias ? "Analisar relato" : "Continuar";
  } catch (erro) {
    $("aviso-geral").textContent = `Não consegui falar com o servidor: ${erro.message}`;
  }
  mostrarTela("tela-inicio", 0);
}

/* ---------- 1. medições ---------- */
function indicador(nome, valor, extra, nivel) {
  const caixa = el("div", `indicador ${nivel || ""}`);
  caixa.appendChild(el("div", "nome", nome));
  caixa.appendChild(el("div", "valor", valor));
  if (extra) caixa.appendChild(el("div", "extra", extra));
  return caixa;
}

async function medir() {
  mostrarTela("tela-medicoes", 1);
  $("medindo").hidden = false;
  $("medicoes-resultado").hidden = true;
  const montagem = window.DiagnoPCMontagem;    // montagem 3D (montagem.js); o app funciona sem ela
  if (montagem) montagem.medindo();
  try {
    const dados = await api("/api/medir");
    if (montagem) montagem.mostrar(dados.pecas);
    const n = dados.numeros;
    const grade = $("indicadores");
    limpar(grade);
    if (n.memoria != null) {
      grade.appendChild(indicador("Memória em uso", `${Math.round(n.memoria)}%`, null,
        n.memoria >= 90 ? "atencao" : ""));
    }
    if (n.disco_livre != null) {
      grade.appendChild(indicador("Disco C: livre", `${Math.round(n.disco_livre)}%`, null,
        n.disco_livre < 10 ? "atencao" : ""));
    }
    if (n.cpu_c != null) {
      grade.appendChild(indicador("Processador", `${Math.round(n.cpu_c)} °C`,
        `máx. ${Math.round(n.cpu_max_c)} °C`, n.cpu_max_c >= 95 ? "alerta" : ""));
    }
    if (n.gpu_c != null) {
      grade.appendChild(indicador("Placa de vídeo", `${Math.round(n.gpu_c)} °C`,
        `máx. ${Math.round(n.gpu_max_c)} °C`, n.gpu_max_c >= 90 ? "alerta" : ""));
    }

    const lista = $("lista-achados");
    limpar(lista);
    const nomes = { ok: "ok", atencao: "atenção", alerta: "alerta" };
    dados.achados.forEach((achado) => {
      const item = el("li");
      item.appendChild(el("span", `selo ${achado.nivel}`, nomes[achado.nivel] || achado.nivel));
      item.appendChild(el("span", null, achado.texto));
      lista.appendChild(item);
    });
    if (!dados.achados.length) lista.appendChild(el("li", "suave", "Nenhuma medição disponível."));
    $("indisponivel").textContent = dados.indisponivel.length
      ? `Não foi possível ler: ${dados.indisponivel.join("; ")}.` : "";
    $("nota-admin").hidden = !(dados.sistema === "Windows" && !dados.administrador);

    const fatos = $("fatos-medidos");
    limpar(fatos);
    dados.fatos.forEach((texto) => fatos.appendChild(el("li", null, texto)));
    $("cartao-fatos-medidos").hidden = !dados.fatos.length;

    $("medindo").hidden = true;
    $("medicoes-resultado").hidden = false;
  } catch (erro) {
    if (montagem) montagem.esconder();
    $("medindo").hidden = true;
    $("medicoes-resultado").hidden = false;
    limpar($("lista-achados"));
    $("lista-achados").appendChild(el("li", "suave", `As medições falharam: ${erro.message}`));
  }
}

async function pularMedicao() {
  await api("/api/pular-medicao");
  irParaRelato();
}

/* ---------- 2. relato ---------- */
function irParaRelato() {
  $("entendimento").hidden = true;
  $("ia-pensando").hidden = true;
  $("erro-ia").hidden = true;
  mostrarTela("tela-relato", 2);
  $("relato").focus();
}

function seletor(fato, valorInicial) {
  const grupo = el("div", "seletor");
  grupo.setAttribute("role", "radiogroup");
  Object.entries(VALORES).forEach(([chave, valor]) => {
    const botao = el("button", "opcao", NOMES_VALOR.get(valor));
    botao.type = "button";
    botao.dataset.fato = fato;
    botao.dataset.valor = chave;
    botao.setAttribute("role", "radio");
    const ativo = valor === valorInicial;
    botao.classList.toggle("ativa", ativo);
    botao.setAttribute("aria-checked", String(ativo));
    botao.addEventListener("click", () => {
      grupo.querySelectorAll(".opcao").forEach((b) => {
        b.classList.toggle("ativa", b === botao);
        b.setAttribute("aria-checked", String(b === botao));
      });
    });
    grupo.appendChild(botao);
  });
  return grupo;
}

async function enviarRelato() {
  const relato = $("relato").value.trim();
  $("erro-ia").hidden = true;
  if (!relato || !estado.iaDisponivel) {
    await api("/api/entender", { relato });
    irParaPerguntas();
    return;
  }
  $("btn-enviar-relato").disabled = true;
  $("ia-pensando").hidden = false;
  $("entendimento").hidden = true;
  try {
    const dados = await api("/api/entender", { relato });
    if (!dados.usou_ia) {
      mostrarErro(`A IA não respondeu agora (${dados.erro || "indisponível"}). ` +
        "Sem problema: o diagnóstico continua com as perguntas.");
      const continuar = el("button", "btn btn-principal", "Continuar com as perguntas");
      continuar.type = "button";
      continuar.addEventListener("click", irParaPerguntas);
      $("erro-ia").appendChild(continuar);
      return;
    }
    estado.categoriasIA = dados.categorias || [];
    $("resumo-ia").textContent = dados.resumo || "Resumo indisponível.";
    const detalhes = $("detalhes-ia");
    limpar(detalhes);
    (dados.detalhes || []).forEach((d) => detalhes.appendChild(el("li", null, d)));
    const conflitos = $("conflitos-ia");
    limpar(conflitos);
    (dados.conflitos || []).forEach((c) => conflitos.appendChild(el("p", "conflito", c)));

    const lista = $("fatos-ia");
    limpar(lista);
    dados.fatos.forEach((item) => {
      const linha = el("div", "linha-fato");
      linha.appendChild(el("span", "texto", item.pergunta));
      linha.appendChild(seletor(item.fato, item.valor));
      lista.appendChild(linha);
    });
    $("cartao-confirmar").hidden = !dados.fatos.length;
    const partes = [`IA usada: ${dados.modelo}.`];
    if (dados.descartados) partes.push(`${dados.descartados} item(ns) da resposta foram descartados por não existirem na base.`);
    $("rodape-ia").textContent = partes.join(" ");
    $("entendimento").hidden = false;
  } catch (erro) {
    mostrarErro(erro.message);
  } finally {
    $("ia-pensando").hidden = true;
    $("btn-enviar-relato").disabled = false;
  }
}

function confirmarIA() {
  document.querySelectorAll("#fatos-ia .opcao.ativa").forEach((botao) => {
    estado.fatos[botao.dataset.fato] = VALORES[botao.dataset.valor];
  });
  irParaPerguntas();
}

/* ---------- categorias ---------- */
async function irParaPerguntas() {
  const dados = await api("/api/categorias", { categorias_ia: estado.categoriasIA });
  if (dados.categorias.length) {
    estado.categorias = dados.categorias;
    proximaPergunta();
    return;
  }
  const grade = $("lista-categorias");
  limpar(grade);
  const escolhidas = new Set();
  (estado.listaCategorias || []).forEach((categoria) => {
    const botao = el("button", "categoria", categoria.nome);
    botao.type = "button";
    botao.setAttribute("aria-pressed", "false");
    botao.addEventListener("click", () => {
      if (escolhidas.has(categoria.id)) escolhidas.delete(categoria.id); else escolhidas.add(categoria.id);
      botao.classList.toggle("ativa", escolhidas.has(categoria.id));
      botao.setAttribute("aria-pressed", String(escolhidas.has(categoria.id)));
      $("btn-categorias-ok").disabled = !escolhidas.size;
    });
    grade.appendChild(botao);
  });
  $("btn-categorias-ok").disabled = true;
  $("btn-categorias-ok").onclick = () => {
    estado.categorias = (estado.listaCategorias || []).map((c) => c.id).filter((id) => escolhidas.has(id));
    proximaPergunta();
  };
  mostrarTela("tela-categorias", 3);
}

/* ---------- 3. perguntas ---------- */
async function proximaPergunta() {
  const dados = await api("/api/proxima", { fatos: estado.fatos, categorias: estado.categorias });
  if (!dados.fato) {
    mostrarResultado();
    return;
  }
  $("categoria-pergunta").textContent = dados.categoria;
  $("texto-pergunta").textContent = dados.pergunta;
  const dicas = $("dicas");
  limpar(dicas);
  if (dados.dicas && dados.dicas.length) {
    dicas.appendChild(el("strong", null, "Dica das medições"));
    dados.dicas.forEach((d) => dicas.appendChild(el("div", null, d)));
  }
  dicas.hidden = !(dados.dicas && dados.dicas.length);
  document.querySelectorAll(".btn-resposta").forEach((botao) => {
    botao.onclick = () => {
      estado.fatos[dados.fato] = VALORES[botao.dataset.valor];
      estado.perguntasFeitas += 1;
      proximaPergunta();
    };
  });
  $("contador-perguntas").textContent = estado.perguntasFeitas
    ? `${estado.perguntasFeitas} pergunta(s) respondida(s).` : "";
  mostrarTela("tela-perguntas", 3);
}

/* ---------- 4. resultado ---------- */
function linhaDefinicao(lista, termo, valor, classe) {
  if (!valor) return;
  lista.appendChild(el("dt", null, termo));
  lista.appendChild(el("dd", classe, valor));
}

async function mostrarResultado() {
  const dados = await api("/api/resultado", { fatos: estado.fatos });
  const faixa = $("faixa-resultado");
  const principal = dados.grupos.find((g) => g.principal);
  faixa.className = "faixa-resultado";
  if (dados.conclusao === "DADOS_INSUFICIENTES" || !principal) {
    faixa.classList.add("insuficiente");
    $("encaminhamento").textContent = "Dados insuficientes";
    $("descricao-encaminhamento").textContent =
      `${dados.motivo || "Faltam informações."} Confirme o que falta ou procure um técnico.`;
  } else {
    if (dados.conclusao === "BACKUP_E_INTERROMPER") faixa.classList.add("critico");
    else if (principal.favoravel) faixa.classList.add("favoravel");
    $("encaminhamento").textContent = principal.nome;
    $("descricao-encaminhamento").textContent = principal.descricao;
  }

  const grupos = $("grupos");
  limpar(grupos);
  dados.grupos.forEach((grupo) => {
    const cartao = el("div", "cartao grupo");
    const titulo = el("h2", null, grupo.nome);
    if (grupo.principal) titulo.appendChild(el("span", "etiqueta principal", "principal"));
    if (grupo.suspensa) titulo.appendChild(el("span", "etiqueta suspensa", "suspensa até o backup"));
    cartao.appendChild(titulo);
    grupo.regras.forEach((regra) => {
      const bloco = el("div", "regra");
      const cabecalho = el("p");
      cabecalho.appendChild(el("span", "id", regra.id));
      cabecalho.appendChild(el("strong", null, regra.hipotese));
      bloco.appendChild(cabecalho);
      const lista = el("dl");
      linhaDefinicao(lista, "Por quê", regra.porque);
      linhaDefinicao(lista, "O que fazer", regra.recomendacao);
      linhaDefinicao(lista, "Segurança", regra.alerta, "seguranca");
      linhaDefinicao(lista, "Fonte", regra.fonte);
      bloco.appendChild(lista);
      cartao.appendChild(bloco);
    });
    grupos.appendChild(cartao);
  });
  $("trilha").textContent = dados.trilha;
  mostrarTela("tela-resultado", 4);

  $("analise-conteudo").hidden = true;
  $("analise-indisponivel").hidden = true;
  if (!dados.pode_analisar) {
    $("analisando").hidden = true;
    $("analise-indisponivel").textContent = "IA desligada: configure uma chave no .env para receber a análise complementar.";
    $("analise-indisponivel").hidden = false;
    return;
  }
  $("analisando").hidden = false;
  try {
    const analise = await api("/api/analisar");
    $("analisando").hidden = true;
    if (!analise.ok) {
      $("analise-indisponivel").textContent =
        `Análise da IA indisponível agora (${analise.erro}). O resultado das regras acima continua válido.`;
      $("analise-indisponivel").hidden = false;
      return;
    }
    mostrarAnalise(analise);
  } catch (erro) {
    $("analisando").hidden = true;
    $("analise-indisponivel").textContent = `Análise da IA indisponível: ${erro.message}`;
    $("analise-indisponivel").hidden = false;
  }
}

function mostrarAnalise(analise) {
  const causas = $("causas");
  limpar(causas);
  analise.causas.forEach((causa) => {
    const item = el("li");
    const titulo = el("span", "titulo-causa", causa.causa);
    item.appendChild(titulo);
    if (["alta", "media", "baixa"].includes(causa.chance)) {
      item.appendChild(el("span", `chance ${causa.chance}`, causa.chance === "media" ? "média" : causa.chance));
    }
    if (causa.explicacao) item.appendChild(el("div", "suave", causa.explicacao));
    causas.appendChild(item);
  });
  const passos = $("passos");
  limpar(passos);
  analise.passos.forEach((passo) => passos.appendChild(el("li", null, passo)));
  const removidos = analise.passos_removidos || [];
  $("removidos").textContent = removidos.length
    ? `Segurança: ${removidos.length} passo(s) sugerido(s) pela IA foram removidos por não serem seguros para fazer sozinho.`
    : "";
  $("removidos").hidden = !removidos.length;
  $("comentario-ia").textContent = analise.comentario ? `“${analise.comentario}”` : "";
  $("discorda").textContent = analise.aviso || "";
  $("discorda").hidden = !analise.aviso;
  $("modelo-analise").textContent = `IA usada: ${analise.modelo}. A IA pode errar; as regras acima têm prioridade.`;
  $("analise-conteudo").hidden = false;
}

async function salvar() {
  $("btn-salvar").disabled = true;
  try {
    const dados = await api("/api/salvar");
    $("salvo").textContent = dados.caminho ? `Salvo em: ${dados.caminho}` : (dados.erro || "");
  } catch (erro) {
    $("salvo").textContent = `Não foi possível salvar: ${erro.message}`;
  } finally {
    $("btn-salvar").disabled = false;
  }
}

/* ---------- ligações ---------- */
$("btn-marca").addEventListener("click", iniciar);
$("btn-medir").addEventListener("click", medir);
$("btn-pular").addEventListener("click", pularMedicao);
$("btn-ir-relato").addEventListener("click", irParaRelato);
$("btn-enviar-relato").addEventListener("click", enviarRelato);
$("btn-sem-relato").addEventListener("click", () => { $("relato").value = ""; enviarRelato(); });
$("btn-confirmar-ia").addEventListener("click", confirmarIA);
$("btn-salvar").addEventListener("click", salvar);
$("btn-novo").addEventListener("click", iniciar);

iniciar();
