/* =========================================================
   DiagnoPC IA · Resultado da medição em 3D
   ---------------------------------------------------------
   Depois de "Sim, medir este computador", o resultado da
   leitura do hardware é entregue peça por peça, na rolagem:

     abertura → processador → placa-mãe → memória RAM →
     placa de vídeo → disco → ventoinha → bateria (notebook)
     → Windows → internet → o computador montado

   Cada rolagem traz a próxima peça em 3D, girando, com a
   ficha do que foi identificado nela: o modelo, o que está
   medindo agora e o que o diagnóstico concluiu (ok, atenção
   ou alerta). No fim, todas as peças se encaixam na placa.

   Os dados vêm de /api/medir (campo "pecas", montado em
   src/pecas_medidas.py). Nada é de exemplo: o que não foi
   lido aparece apagado, com o motivo.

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
  const LUGARES = P.LUGARES;   // onde cada peça encaixa na placa-mãe (definido em intro-pecas.js)
  // como cada peça aparece sozinha na vitrine: construtor, tamanho e inclinação
  const VITRINE = {
    cpu: { construtor: "cpu", escala: 1.7, rx: 50 },
    placa: { construtor: "placa", escala: 0.6, rx: 50 },
    ram: { construtor: "ram", escala: 1.0, rx: -12 },
    gpu: { construtor: "gpu", escala: 1.0, rx: -10 },
    m2: { construtor: "m2", escala: 1.9, rx: 48 },
    hd: { construtor: "disco", escala: 1.3, rx: -10 },
    ventoinha: { construtor: "ventoinha", escala: 1.45, rx: -8 },
    bateria: { construtor: "bateria", escala: 1.25, rx: -10 },
    windows: { construtor: "windows", escala: 1.0, rx: -6 },
    rede: { construtor: "rede", escala: 1.1, rx: -16 },
  };
  const vitrineEl = P.div("montagem-vitrine", palco);
  vitrineEl.setAttribute("aria-hidden", "true");
  palco.insertBefore(vitrineEl, palco.children[1]);
  const cena = raiz.querySelector(".montagem-cena");

  let VISAO_GERAL = [60, 0, 0];
  let larguraCena = 1150;   // largura da cena inteira (maior quando a bateria aparece, à esquerda)

  const placa = P.div("parte parte-placa", camera);
  const placaCtl = P.CONSTRUTORES.placa(placa);
  const varredura = P.div("pm-varredura", placaCtl.face);
  const pouso = P.div("pm-pouso", placaCtl.face);

  let pecas = [];          // [{dados, lugar, el (na placa), v (na vitrine)}]
  let noTabuleiro = [];    // as peças que encaixam na placa-mãe
  let passos = 0;          // abertura + peças + final
  let modo = "parado";     // parado | medindo | historia
  let quadro = 0;
  let passoAtual = -1;
  let ultimoTempo = 0;
  let g = 0;               // posição na história (suavizada)
  let giroArraste = 0, giroArrasteAlvo = 0, arrastando = null;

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
    // vitrine: onde a peça em destaque fica e o tamanho dela
    L.vx = L.estreito ? W / 2 : W * 0.37;
    L.vy = L.estreito ? H * 0.3 : H * 0.52;
    L.passoX = L.estreito ? W * 0.9 : W * 0.48;
    L.escPeca = L.estreito ? limitar(W / 430, 0.55, 1) : limitar(Math.min(W / 1150, H / 720), 0.7, 1.35);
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
    if (dados.tipo === "placa") return { chave: "placa", construtor: "placa", vitrine: VITRINE.placa };
    if (dados.tipo === "disco") {
      const hd = (dados.visual || {}).tipo === "HDD";
      return { chave: hd ? "hd" : "m2", construtor: hd ? "disco" : "m2", vitrine: VITRINE[hd ? "hd" : "m2"], ...LUGARES[hd ? "hd" : "m2"] };
    }
    return { chave: dados.tipo, construtor: dados.tipo, vitrine: VITRINE[dados.tipo], ...LUGARES[dados.tipo] };
  }

  function limparPecas() {
    pecas.forEach((p) => { if (p.el) p.el.remove(); if (p.v) p.v.el.remove(); });
    pecas = [];
  }

  function desenhar(construtor, pai, dados) {
    const ctl = P.CONSTRUTORES[construtor](pai);
    try { ctl.atualizar(dados.lido ? { ...dados.visual } : {}); } catch (e) { /* desenho sem número */ }
    return ctl;
  }

  function criarPecas(lista) {
    limparPecas();
    lista.forEach((dados) => {
      const lugar = lugarDe(dados);
      if (!lugar.vitrine) return;
      // 1) a peça sozinha, grande, na vitrine
      const vEl = P.div(`peca-v peca-v-${lugar.chave}`, vitrineEl);
      vEl.dataset.estado = dados.estado;
      const corpo = P.div("peca-corpo", vEl);
      desenhar(lugar.vitrine.construtor, corpo, dados);
      // 2) a mesma peça encaixada na placa-mãe (cena final). A placa-mãe é o próprio chão.
      let el = null;
      if (lugar.x !== undefined) {
        el = P.div(`parte parte-${lugar.chave}`, camera);
        el.dataset.estado = dados.estado;
        desenhar(lugar.construtor, el, dados);
      } else if (dados.tipo === "placa") {
        placa.dataset.estado = dados.estado;
      }
      pecas.push({ dados, lugar, el, v: { el: vEl, corpo } });
    });
    passos = pecas.length + 2;
    const temBateria = pecas.some((p) => p.dados.tipo === "bateria");
    noTabuleiro = pecas.filter((p) => p.el);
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

  function desenharHistoria(dt, fixo, agora = performance.now()) {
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
    const tempo = agora / 1000;
    giroArraste += (giroArrasteAlvo - giroArraste) * Math.min(1, dt * 6);
    if (!arrastando) giroArrasteAlvo *= Math.max(0, 1 - dt * 2.5);

    /* ===== 1. vitrine: uma peça de cada vez ===== */
    // f = qual peça está em foco (anda de uma para a outra no começo de cada passo)
    let f;
    if (passo === 0) f = -1 + 0.35 * suave(faixa(t, 0.55, 1));            // a primeira peça espia pela direita
    else if (passo === 1) f = -0.65 + 0.65 * suave(faixa(t, 0, 0.35));
    else if (passo <= n) f = (passo - 2) + suave(faixa(t, 0, 0.35));
    else f = (n - 1) + 1.2 * suave(faixa(t, 0, 0.3));                      // a última sai pela esquerda

    pecas.forEach((p, i) => {
      const rel = i - f;
      const dist = Math.abs(rel);
      const el = p.v.el;
      if (dist > 1.2) { el.style.visibility = "hidden"; return; }
      el.style.visibility = "visible";
      const cfg = p.lugar.vitrine;
      // a próxima peça sobe de baixo, pela frente; a anterior sai para o alto e para a esquerda
      const x = L.vx + (rel > 0 ? rel * L.passoX * 0.3 : rel * L.passoX * 0.8);
      const y = L.vy + (rel > 0 ? rel * L.H * 0.6 : rel * L.H * 0.22);
      const esc = cfg.escala * L.escPeca * (rel > 0 ? 1 + 0.25 * Math.min(rel, 1) : 1 - 0.45 * Math.min(dist, 1));
      const o = rel > 0 ? 1 - faixa(rel, 0.05, 0.75) : 1 - faixa(dist, 0.1, 0.85);
      el.style.opacity = o.toFixed(3);
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${esc.toFixed(4)})`;
      el.style.zIndex = String(100 - Math.round(dist * 10));
      el.style.filter = dist > 0.12 ? `blur(${(Math.min(dist, 1) * 2).toFixed(2)}px)` : "";
      const foco = 1 - Math.min(dist, 1);
      const balanco = Math.sin(tempo * 0.5 + i * 1.7);
      const ry = -limitar(rel, -1.2, 1.2) * 48 + balanco * 20 + giroArraste * foco;
      const rx = cfg.rx + Math.sin(tempo * 0.37 + i) * 4;
      p.v.corpo.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    });

    // ficha da peça em foco
    const idx = Math.round(f);
    const naPeca = idx >= 0 && idx < n && passo >= 1 && passo <= n + (t < 0.2 ? 1 : 0);
    const oFicha = naPeca ? (1 - Math.min(1, Math.abs(f - idx) * 3.2)) : 0;
    if (naPeca && passoAtual !== idx) { passoAtual = idx; preencherFicha(idx); }
    fichaEl.style.opacity = oFicha.toFixed(3);
    fichaEl.style.visibility = oFicha < 0.01 ? "hidden" : "visible";
    fichaEl.style.setProperty("--fy", `${((1 - oFicha) * 18).toFixed(1)}px`);

    /* ===== 2. final: todas as peças se encaixam na placa-mãe ===== */
    const final = passo > n ? t : 0;
    const oCena = passo > n ? suave(faixa(final, 0.12, 0.4)) : 0;
    cena.style.opacity = oCena.toFixed(3);
    cena.style.visibility = oCena < 0.01 ? "hidden" : "visible";
    if (oCena > 0.01) {
      const rz = -34 + 10 * suave(faixa(final, 0.1, 1)) + Math.sin(tempo * 0.25) * 2;
      const escala = misturar(L.Sfinal * 0.85, L.Sfinal, saida(faixa(final, 0.1, 0.6)));
      cameraEm(VISAO_GERAL, escala, L.cxFinal, L.cyFinal, rz);
      placa.style.opacity = "";
      placa.style.transform = "";
      let encaixadas = 0;
      noTabuleiro.forEach((p, k) => {
        const inicio = 0.22 + k * (0.45 / Math.max(1, noTabuleiro.length));
        const kk = faixa(final, inicio, inicio + 0.16);
        if (kk >= 1) encaixadas++;
        p.el.style.visibility = kk > 0 ? "visible" : "hidden";
        const queda = (1 - saida(kk)) * 260;
        const { x, y, z, deitada } = p.lugar;
        p.el.style.transform = `translate3d(${x}px, ${y}px, ${(z + queda).toFixed(1)}px)` + (deitada ? "" : " rotateX(-90deg)");
        p.el.style.opacity = kk < 1 ? limitar(kk * 2).toFixed(3) : "";
      });
      camera.style.setProperty("--energia", (encaixadas / Math.max(1, noTabuleiro.length)).toFixed(3));
      pouso.style.opacity = "0";
    }

    // textos: abertura e resumo final
    const oTitulo = passo === 0 ? 1 - faixa(t, 0.6, 0.95) : 0;
    titulo.style.opacity = oTitulo.toFixed(3);
    titulo.style.visibility = oTitulo < 0.01 ? "hidden" : "visible";
    const oFinal = passo > n ? faixa(final, 0.7, 0.9) : 0;
    finalEl.style.opacity = oFinal.toFixed(3);
    finalEl.style.visibility = oFinal < 0.01 ? "hidden" : "visible";

    Array.from(pontosEl.children).forEach((s2, i) => s2.classList.toggle("ativo", i === Math.min(passo, passos - 1)));
  }

  function desenharMedindo(agora) {
    cena.style.opacity = ""; cena.style.visibility = "visible";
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
    else if (modo === "historia") desenharHistoria(dt, undefined, agora);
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
      vitrineEl.hidden = true;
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
    vitrineEl.hidden = false;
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

  // arrastar com o mouse (ou o dedo, de lado) gira a peça em destaque
  palco.addEventListener("pointerdown", (e) => {
    if (modo !== "historia" || e.target.closest("button")) return;
    arrastando = { x: e.clientX, inicio: giroArrasteAlvo };
  });
  window.addEventListener("pointermove", (e) => {
    if (arrastando) giroArrasteAlvo = arrastando.inicio + (e.clientX - arrastando.x) * 0.6;
  });
  window.addEventListener("pointerup", () => { arrastando = null; });
  window.addEventListener("pointercancel", () => { arrastando = null; });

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
