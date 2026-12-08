/* =========================================================
   DiagnoPC IA · Montagem 3D da medição
   ---------------------------------------------------------
   Na tela "Medições automáticas", o resultado da medição é
   mostrado como um computador se remontando enquanto a
   pessoa rola a página:

     placa-mãe → processador no soquete → RAM nos slots →
     placa de vídeo → SSD → ventoinha → bateria (notebook) →
     monitor (Windows) → roteador (internet) → PC completo

   A cada peça encaixada, a câmera vai até ela e uma ficha
   mostra o que o diagnóstico encontrou. Os dados vêm de
   /api/medir (campo "pecas", montado em src/pecas_medidas.py).
   Nada é de exemplo: o que não foi lido aparece apagado.

   Usa as peças 3D de intro-pecas.js. Sem bibliotecas.
   ========================================================= */
(() => {
  "use strict";

  const P = window.DiagnoPCPecas;
  const raiz = document.getElementById("montagem");
  if (!P || !raiz) return;

  const $ = (id) => document.getElementById(id);
  const palco = raiz.querySelector(".montagem-palco");
  const camera = $("montagem-camera");
  const titulo = $("montagem-titulo");
  const fichaEl = $("montagem-ficha");
  const finalEl = $("montagem-final");
  const pontosEl = $("montagem-pontos");
  const textoAcessivel = $("montagem-texto");
  const grade = $("montagem-grade");
  const campos = ["kicker", "estado", "nome", "numero", "unidade", "motivo", "detalhes", "achados"]
    .reduce((acc, k) => { acc[k] = $(`mf-${k}`); return acc; }, {});

  const movimentoReduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const limitar = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const faixa = (v, a, b) => limitar((v - a) / (b - a));
  const misturar = (a, b, t) => a + (b - a) * t;
  const suave = (t) => t * t * (3 - 2 * t);
  const saida = (t) => 1 - Math.pow(1 - t, 3);
  const NOMES_ESTADO = { ok: "ok", atencao: "atenção", alerta: "alerta", sem_leitura: "não lido" };

  /* ---------- a cena: placa-mãe e onde cada peça encaixa ---------- */
  // coordenadas no plano da placa (x para a direita, y para baixo, z para cima, em px)
  const LUGARES = {
    cpu: { x: -50, y: -35, z: 8, deitada: true, foco: [-50, -35, 10] },
    ram: { x: -60, y: -183, z: 56, deitada: false, foco: [-60, -183, 50] },
    gpu: { x: -25, y: 120, z: 44, deitada: true, foco: [-25, 120, 40] },
    m2: { x: 158, y: 5, z: 7, deitada: true, foco: [158, 5, 6] },
    hd: { x: 430, y: 175, z: 6, deitada: true, foco: [430, 175, 6] },
    ventoinha: { x: 215, y: -205, z: 89, deitada: false, foco: [215, -205, 85] },
    bateria: { x: -430, y: 70, z: 9, deitada: true, foco: [-430, 70, 10] },
    windows: { x: 500, y: -115, z: 112, deitada: false, foco: [500, -115, 70] },
    rede: { x: 480, y: 120, z: 45, deitada: false, foco: [480, 110, 20] },
  };
  let VISAO_GERAL = [60, 0, 0];
  let larguraCena = 1150;   // largura da cena inteira (maior quando a bateria aparece, à esquerda)

  const placa = P.div("parte parte-placa", camera);
  const placaCtl = P.CONSTRUTORES.placa(placa);
  const varredura = P.div("pm-varredura", placaCtl.face);
  const pouso = P.div("pm-pouso", placaCtl.face);

  let pecas = [];          // [{dados, lugar, el, ctl}]
  let passos = 0;          // abertura + peças + final
  let modo = "parado";     // parado | medindo | historia
  let quadro = 0;
  let passoAtual = -1;
  let ultimoTempo = 0;
  let g = 0;               // posição na história (suavizada)

  /* ---------- medidas da tela ---------- */
  const L = {};
  function medir() {
    const W = palco.clientWidth;
    const H = palco.clientHeight;
    L.W = W; L.H = H;
    L.estreito = W < 760;
    // centro da cena: à esquerda no computador (a ficha fica à direita), no alto no celular
    L.cx = L.estreito ? W / 2 : W * 0.37;
    L.cy = L.estreito ? H * 0.34 : H * 0.5;
    const larguraUtil = L.estreito ? W * 0.98 : W * 0.66;
    const alturaUtil = L.estreito ? H * 0.5 : H * 0.86;
    L.S0 = Math.min(larguraUtil / larguraCena, alturaUtil / 640);
    L.S1 = Math.min(L.S0 * 2.2, L.estreito ? 0.8 : 1.25);
    L.Sfinal = L.estreito ? L.S0 : L.S0 * 1.05;
    L.cxFinal = L.estreito ? W / 2 : W * 0.5;
    L.cyFinal = L.estreito ? H * 0.38 : H * 0.48;
    if (raiz.classList.contains("estatica")) { L.Sfinal = L.S0 * 0.82; L.cyFinal = H * 0.36; }
    L.cxAbertura = L.estreito ? W / 2 : W * 0.64;
    L.cyAbertura = L.estreito ? H * 0.62 : H * 0.56;
  }

  function cameraEm(foco, escala, cx, cy, rz) {
    camera.style.transform =
      `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px) scale(${escala.toFixed(4)}) rotateX(56deg) rotateZ(${rz.toFixed(2)}deg) ` +
      `translate3d(${(-foco[0]).toFixed(1)}px, ${(-foco[1]).toFixed(1)}px, ${(-foco[2]).toFixed(1)}px)`;
  }

  /* ---------- montar as peças a partir da medição ---------- */
  function lugarDe(dados) {
    if (dados.tipo === "disco") {
      const hd = (dados.visual || {}).tipo === "HDD";
      return { chave: hd ? "hd" : "m2", construtor: hd ? "disco" : "m2", ...LUGARES[hd ? "hd" : "m2"] };
    }
    return { chave: dados.tipo, construtor: dados.tipo, ...LUGARES[dados.tipo] };
  }

  function limparPecas() {
    pecas.forEach((p) => p.el.remove());
    pecas = [];
  }

  function criarPecas(lista) {
    limparPecas();
    lista.forEach((dados) => {
      const lugar = lugarDe(dados);
      if (!lugar.x && lugar.x !== 0) return;
      const el = P.div(`parte parte-${lugar.chave}`, camera);
      el.dataset.estado = dados.estado;
      const ctl = P.CONSTRUTORES[lugar.construtor](el);
      if (dados.lido) {
        try { ctl.atualizar({ ...dados.visual }); } catch (e) { /* desenho sem número */ }
      } else {
        try { ctl.atualizar({}); } catch (e) { /* ignora */ }
      }
      pecas.push({ dados, lugar, el, ctl });
    });
    passos = pecas.length + 2;
    const temBateria = pecas.some((p) => p.dados.tipo === "bateria");
    VISAO_GERAL = temBateria ? [20, 0, 0] : [60, 0, 0];
    larguraCena = temBateria ? 1320 : 1150;
  }

  /* ---------- textos ---------- */
  function preencherFicha(i) {
    const p = pecas[i];
    if (!p) return;
    const d = p.dados;
    campos.kicker.textContent = `${String(i + 1).padStart(2, "0")} de ${String(pecas.length).padStart(2, "0")} · ${d.titulo}`;
    campos.estado.textContent = NOMES_ESTADO[d.estado] || d.estado;
    campos.estado.className = `mf-estado e-${d.estado}`;
    fichaEl.dataset.estado = d.estado;
    campos.nome.textContent = d.nome || "";
    campos.numero.textContent = d.numero;
    campos.unidade.textContent = d.unidade || "";
    campos.motivo.textContent = d.motivo || "";
    campos.motivo.hidden = !d.motivo;
    campos.detalhes.replaceChildren(...d.detalhes.map((t) => { const li = document.createElement("li"); li.textContent = t; return li; }));
    campos.achados.replaceChildren(...d.achados.map((a) => {
      const li = document.createElement("li");
      const selo = document.createElement("span");
      selo.className = `selo ${a.nivel}`;
      selo.textContent = NOMES_ESTADO[a.nivel] || a.nivel;
      li.append(selo, document.createTextNode(` ${a.texto}`));
      return li;
    }));
    campos.achados.hidden = !d.achados.length;
  }

  function unidadeCurta(u) {
    const curtas = { "% em uso": "%", "% de uso": "%", "GB livres": " GB livres", "h ligado": " h ligado",
      "dias ligado": " dias ligado", "°C": " °C", rpm: " rpm", "%": "%" };
    return u ? (curtas[u] !== undefined ? curtas[u] : ` ${u}`) : "";
  }

  function preencherFinal() {
    const conta = { ok: 0, atencao: 0, alerta: 0, sem_leitura: 0 };
    pecas.forEach((p) => { conta[p.dados.estado] = (conta[p.dados.estado] || 0) + 1; });
    const partes = [];
    if (conta.ok) partes.push(`${conta.ok} ok`);
    if (conta.atencao) partes.push(`${conta.atencao} em atenção`);
    if (conta.alerta) partes.push(`${conta.alerta} em alerta`);
    if (conta.sem_leitura) partes.push(`${conta.sem_leitura} sem leitura`);
    $("montagem-resumo").textContent = `${pecas.length} peças medidas: ${partes.join(", ")}.`;
    const chips = $("montagem-chips");
    chips.replaceChildren(...pecas.map((p) => {
      const c = document.createElement("span");
      c.className = `chip-peca e-${p.dados.estado}`;
      c.textContent = `${p.dados.titulo} · ${p.dados.numero}${unidadeCurta(p.dados.unidade)}`;
      return c;
    }));
  }

  function preencherAcessivel() {
    textoAcessivel.replaceChildren(...pecas.map((p) => {
      const li = document.createElement("li");
      const d = p.dados;
      li.textContent = `${d.titulo}: ${d.numero} ${d.unidade || ""} (${NOMES_ESTADO[d.estado]}). ${d.detalhes.join(". ")}${d.motivo ? `. ${d.motivo}` : ""}`;
      return li;
    }));
  }

  function montarPontos() {
    pontosEl.replaceChildren(...Array.from({ length: passos }, (_, i) => {
      const s = document.createElement("span");
      if (i > 0 && i <= pecas.length) s.dataset.estado = pecas[i - 1].dados.estado;
      return s;
    }));
  }

  /* grade com todas as fichas (para quem pede menos movimento) */
  function montarGrade() {
    grade.replaceChildren(...pecas.map((p, i) => {
      const c = document.createElement("div");
      c.className = "mg-cartao";
      c.dataset.estado = p.dados.estado;
      preencherFicha(i);
      c.appendChild(fichaEl.querySelector(".mf-corpo").cloneNode(true));
      c.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
      return c;
    }));
    grade.hidden = false;
  }

  /* ---------- quadro a quadro ---------- */
  function progresso() {
    const r = raiz.getBoundingClientRect();
    const percurso = r.height - palco.clientHeight;
    return percurso > 0 ? limitar(-r.top / percurso) : 0;
  }

  function desenharHistoria(dt, fixo) {
    if (typeof fixo === "number") {
      g = fixo;
    } else {
      const alvo = progresso() * (passos - 0.001);
      g += (alvo - g) * Math.min(1, dt * 8);
      if (Math.abs(alvo - g) < 0.0005) g = alvo;
    }
    const n = pecas.length;
    const passo = Math.floor(g);
    const t = g - passo;

    // câmera: abertura (visão geral) → cada peça → visão final
    const focoDe = (i) => (i < 0 ? VISAO_GERAL : pecas[i].lugar.foco);
    let foco, escala, cx, cy;
    if (passo === 0) {
      // abertura: a placa vazia fica à direita do título (no celular, embaixo dele)
      foco = VISAO_GERAL; escala = misturar(L.S0 * 0.92, L.S0, saida(t));
      cx = L.cxAbertura; cy = L.cyAbertura;
    } else if (passo <= n) {
      const k = suave(faixa(t, 0, 0.42));
      const anterior = passo - 2;
      const a = focoDe(anterior), b = focoDe(passo - 1);
      foco = [misturar(a[0], b[0], k), misturar(a[1], b[1], k), misturar(a[2], b[2], k)];
      const escalaAnterior = anterior < 0 ? L.S0 : L.S1;
      if (anterior < 0) { cx = misturar(L.cxAbertura, L.cx, k); cy = misturar(L.cyAbertura, L.cy, k); }
      // a câmera "respira": afasta um pouco no meio do caminho entre duas peças
      escala = misturar(escalaAnterior, L.S1, k) * (1 - 0.18 * Math.sin(Math.PI * k) * (anterior < 0 ? 0 : 1));
      if (anterior >= 0) { cx = L.cx; cy = L.cy; }
    } else {
      const k = suave(faixa(t, 0, 0.6));
      const a = focoDe(n - 1);
      foco = [misturar(a[0], VISAO_GERAL[0], k), misturar(a[1], VISAO_GERAL[1], k), misturar(a[2], VISAO_GERAL[2], k)];
      escala = misturar(L.S1, L.Sfinal, k);
      cx = misturar(L.cx, L.cxFinal, k); cy = misturar(L.cy, L.cyFinal, k);
    }
    const rz = misturar(-36, -22, g / passos);
    cameraEm(foco, escala, cx, cy, rz);

    // placa-mãe: sobe e acende conforme as peças encaixam
    const chegaPlaca = saida(faixa(g, 0, 0.5));
    placa.style.opacity = chegaPlaca < 1 ? chegaPlaca.toFixed(3) : "";
    placa.style.transform = `translate3d(0, 0, ${((1 - chegaPlaca) * -120).toFixed(1)}px)`;
    camera.style.setProperty("--energia", limitar((g - 1) / Math.max(1, n)).toFixed(3));

    // cada peça desce do alto e encaixa no seu passo
    let pousoAtivo = null;
    pecas.forEach((p, i) => {
      const inicio = i + 1;
      const k = faixa(g, inicio, inicio + 0.45);
      const visivel = g > inicio - 0.001;
      p.el.style.visibility = visivel ? "visible" : "hidden";
      if (!visivel) return;
      const queda = (1 - saida(k)) * 300;
      const quique = Math.sin(faixa(k, 0.82, 1) * Math.PI) * 6;
      const { x, y, z, deitada } = p.lugar;
      const giro = (1 - saida(k)) * (i % 2 ? 40 : -40);
      p.el.style.transform =
        `translate3d(${x}px, ${y}px, ${(z + queda + quique).toFixed(1)}px) rotateZ(${giro.toFixed(1)}deg)` +
        (deitada ? "" : " rotateX(-90deg)");
      p.el.style.opacity = k < 1 ? limitar(k * 2.2).toFixed(3) : "";
      p.el.classList.toggle("em-foco", passo === inicio);
      const kp = faixa(g, inicio + 0.4, inicio + 0.75);
      if (kp > 0 && kp < 1) pousoAtivo = { x, y, kp };
    });
    if (pousoAtivo) {
      pouso.style.opacity = (0.9 * (1 - pousoAtivo.kp)).toFixed(3);
      pouso.style.transform = `translate(${pousoAtivo.x + 300}px, ${pousoAtivo.y + 230}px) translate(-50%, -50%) scale(${(0.3 + pousoAtivo.kp * 1.6).toFixed(3)})`;
    } else {
      pouso.style.opacity = "0";
    }

    // textos: título de abertura, ficha da peça, resumo final
    const oTitulo = 1 - faixa(g, 0.55, 0.95);
    titulo.style.opacity = oTitulo.toFixed(3);
    titulo.style.visibility = oTitulo < 0.01 ? "hidden" : "visible";

    const naPeca = passo >= 1 && passo <= n;
    const oFicha = naPeca ? faixa(t, 0.3, 0.5) * (1 - faixa(t, 0.93, 1)) : 0;
    if (naPeca && passoAtual !== passo) { passoAtual = passo; preencherFicha(passo - 1); }
    fichaEl.style.opacity = oFicha.toFixed(3);
    fichaEl.style.visibility = oFicha < 0.01 ? "hidden" : "visible";
    fichaEl.style.setProperty("--fy", `${((1 - oFicha) * 18).toFixed(1)}px`);

    const oFinal = passo > n ? faixa(t, 0.45, 0.7) : 0;
    finalEl.style.opacity = oFinal.toFixed(3);
    finalEl.style.visibility = oFinal < 0.01 ? "hidden" : "visible";

    Array.from(pontosEl.children).forEach((s, i) => s.classList.toggle("ativo", i === Math.min(passo, passos - 1)));
  }

  function desenharMedindo(agora) {
    // placa-mãe parada, girando devagar, com a luz de leitura passando
    const rz = -30 + Math.sin(agora / 2400) * 6;
    cameraEm(VISAO_GERAL, L.S0 * 1.05, L.estreito ? L.W / 2 : L.W / 2, L.estreito ? L.H * 0.42 : L.H * 0.5, rz);
    placa.style.opacity = "";
    placa.style.transform = "";
  }

  function laco(agora) {
    const dt = Math.min(0.05, (agora - (ultimoTempo || agora)) / 1000);
    ultimoTempo = agora;
    if (modo === "medindo") desenharMedindo(agora);
    else if (modo === "historia") desenharHistoria(dt);
    quadro = requestAnimationFrame(laco);
  }

  function ligar() {
    cancelAnimationFrame(quadro);
    ultimoTempo = 0;
    quadro = requestAnimationFrame(laco);
  }

  /* ---------- usado pelo app.js ---------- */
  function medindo() {
    limparPecas();
    raiz.hidden = false;
    raiz.className = "montagem medindo";
    grade.hidden = true;
    textoAcessivel.replaceChildren();
    medir();
    modo = "medindo";
    if (movimentoReduzido) { desenharMedindo(0); cancelAnimationFrame(quadro); return; }
    ligar();
  }

  function mostrar(lista) {
    if (!Array.isArray(lista) || !lista.length) { esconder(); return; }
    criarPecas(lista);
    preencherAcessivel();
    preencherFinal();
    montarPontos();
    passoAtual = -1;
    if (movimentoReduzido) {
      // sem rolagem animada: o computador já aparece montado e as fichas ficam em grade
      raiz.className = "montagem estatica";
      medir();
      modo = "historia";
      raiz.style.height = "";
      desenharHistoria(1, passos - 0.001);
      finalEl.style.opacity = "1"; finalEl.style.visibility = "visible";
      cancelAnimationFrame(quadro);
      montarGrade();
      return;
    }
    raiz.className = "montagem historia";
    medir();
    // cada passo ocupa quase uma tela de rolagem
    raiz.style.height = `calc(${(passos * 88).toFixed(0)}vh + 100vh)`;
    g = 0;
    modo = "historia";
    ligar();
  }

  function esconder() {
    cancelAnimationFrame(quadro);
    modo = "parado";
    raiz.hidden = true;
    grade.hidden = true;
  }

  $("montagem-pular").addEventListener("click", () => {
    const destino = document.getElementById("medicoes-resultado");
    if (destino) destino.scrollIntoView({ behavior: movimentoReduzido ? "auto" : "smooth", block: "start" });
  });
  $("montagem-ver-lista").addEventListener("click", () => $("montagem-pular").click());
  window.addEventListener("resize", () => { if (modo !== "parado") medir(); });

  // quando o usuário sai da tela de medições, a animação para
  const observador = new MutationObserver(() => {
    const tela = document.getElementById("tela-medicoes");
    if (tela && tela.hidden && modo !== "parado") { cancelAnimationFrame(quadro); }
    else if (tela && !tela.hidden && modo !== "parado" && !movimentoReduzido) ligar();
  });
  const telaMedicoes = document.getElementById("tela-medicoes");
  if (telaMedicoes) observador.observe(telaMedicoes, { attributes: true, attributeFilter: ["hidden"] });

  window.DiagnoPCMontagem = { medindo, mostrar, esconder };
})();
