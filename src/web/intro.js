/* =========================================================
   DiagnoPC IA · Abertura do sistema (rolagem cinematográfica)
   ---------------------------------------------------------
   Abre toda vez que o DiagnoPC é iniciado. A pessoa rola e
   um computador se monta peça por peça:

     placa-mãe → processador → memória RAM → placa de vídeo →
     SSD → ventoinha → monitor e roteador → liga →
     a tela mostra o DiagnoPC IA iniciando → entra no painel

   Quando a última peça encaixa, o computador liga (trilhas
   acendem, ventoinhas giram, luzes piscam), a câmera entra
   na tela do monitor e o sistema começa: a logo voa até o
   topo e o painel real sobe por baixo.

   A abertura NÃO lê o computador: quem lê é a medição
   (montagem.js). Feita só com CSS 3D e Canvas, sem bibliotecas.
   ========================================================= */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const intro = $("intro");
  const P = window.DiagnoPCPecas;
  if (!intro || !P) return;

  const BASE_VH = 1200;       // quanto se rola do começo ao fim (a trilha tem isso + 1 tela)

  /* ---------- roteiro: em que ponto da rolagem (0 a 1) cada coisa acontece ---------- */
  // cada peça: quando a câmera chega nela e ela começa a descer
  const ROTEIRO = [
    { tipo: "cpu", inicio: 0.150 },
    { tipo: "ram", inicio: 0.230 },
    { tipo: "gpu", inicio: 0.310 },
    { tipo: "m2", inicio: 0.390 },
    { tipo: "ventoinha", inicio: 0.470 },
    { tipo: "windows", inicio: 0.550 },
    { tipo: "rede", inicio: 0.600 },
  ];
  const DURACAO_PECA = 0.08;
  const T = {
    placa: [0.04, 0.12],        // a placa-mãe sobe do escuro
    visaoGeral: [0.665, 0.715], // a câmera se afasta: computador montado
    liga: [0.715, 0.78],        // energia: trilhas, ventoinhas, luzes, tela
    mergulho: [0.78, 0.85],     // a câmera entra na tela do monitor
  };
  const LEGENDAS = [
    ["inicio", 0.0, 0.05], ["placa", 0.05, 0.15], ["cpu", 0.15, 0.23], ["ram", 0.23, 0.31], ["gpu", 0.31, 0.39],
    ["m2", 0.39, 0.47], ["ventoinha", 0.47, 0.55], ["mesa", 0.55, 0.665], ["ligar", 0.69, 0.79],
  ];
  const CENAS = [
    { nome: "Início", inicio: 0 }, { nome: "Placa-mãe", inicio: 0.06 }, { nome: "Processador", inicio: 0.16 },
    { nome: "Memória", inicio: 0.24 }, { nome: "Vídeo", inicio: 0.32 }, { nome: "SSD", inicio: 0.40 },
    { nome: "Ventoinha", inicio: 0.48 }, { nome: "Mesa", inicio: 0.56 }, { nome: "Ligar", inicio: 0.70 },
    { nome: "Sistema", inicio: 0.84 },
  ];

  /* ---------- matemática ---------- */
  const limitar = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const faixa = (p, a, b) => limitar((p - a) / (b - a));
  const misturar = (a, b, t) => a + (b - a) * t;
  const suave = (t) => t * t * (3 - 2 * t);
  const saidaCubica = (t) => 1 - Math.pow(1 - t, 3);
  const entradaSaida = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const aparecer = (p, a, b) => {
    const d = (b - a) * 0.22;
    return Math.min(faixa(p, a, a + d), 1 - faixa(p, b - d, b));
  };

  /* ---------- elementos ---------- */
  const fundo = $("intro-fundo");
  const canvas = $("intro-canvas");
  const ctx = canvas.getContext("2d");
  const solido = document.createElement("div");
  solido.className = "fundo-solido";
  fundo.appendChild(solido);
  const bordaCorte = document.createElement("div");
  bordaCorte.className = "borda-corte";
  fundo.after(bordaCorte);
  const painel = [document.querySelector(".etapas"), document.getElementById("conteudo"), document.querySelector(".rodape")].filter(Boolean);
  const topoDireita = document.querySelector(".topo-direita");
  const cenaEl = $("intro-cena");
  const camera = $("intro-camera");
  const trilha = intro.querySelector(".intro-trilha");
  const logo = $("intro-logo");
  const slogan = $("slogan");
  const legendas = {};
  intro.querySelectorAll(".legenda").forEach((el) => { legendas[el.dataset.cena] = el; });
  const barra = $("intro-barra");
  const trilho = $("intro-trilho");
  const pular = $("intro-pular");
  const dica = $("intro-dica");

  /* ---------- o computador (montado uma vez) ---------- */
  const placa = P.div("parte parte-placa", camera);
  const placaCtl = P.CONSTRUTORES.placa(placa);
  const pouso = P.div("pm-pouso", placaCtl.face);
  // números só de enfeite: a abertura não mede nada
  const VISUAL = {
    cpu: { temp_c: null }, ram: { uso: 62, total_gb: 16 }, gpu: { temp_c: null, rpm: 1300 },
    m2: { saude: "Healthy" }, ventoinha: { rpm: 1100 }, windows: { versao: "", horas_ligado: null },
    rede: { internet: true, dns: true },
  };
  const CONSTRUTOR = { cpu: "cpu", ram: "ram", gpu: "gpu", m2: "m2", ventoinha: "ventoinha", windows: "windows", rede: "rede" };
  const pecas = ROTEIRO.map((r) => {
    const el = P.div(`parte parte-${r.tipo}`, camera);
    const ctl = P.CONSTRUTORES[CONSTRUTOR[r.tipo]](el);
    try { ctl.atualizar(VISUAL[r.tipo]); } catch (e) { /* só enfeite */ }
    return { ...r, el, lugar: P.LUGARES[r.tipo] };
  });
  // a tela do monitor mostra o sistema iniciando
  const telaMonitor = pecas.find((p) => p.tipo === "windows").el.querySelector(".monitor .f-frente");
  const boot = P.div("tela-boot", telaMonitor);
  boot.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><polyline points="2,17 9,17 12,9 17,25 21,13 24,17 30,17"/></svg>' +
    '<b>Diagno<span>PC</span> IA</b><i class="boot-barra"><i></i></i><small>iniciando</small>';
  const barraBoot = boot.querySelector(".boot-barra i");
  const VISAO_GERAL = [60, 0, 40];

  /* ---------- estado ---------- */
  let L = {};
  let alvo = 0, atual = 0;
  let mouseX = 0, mouseAlvoX = 0;
  let quadro = null, ultimoTempo = 0, tempo = 0;
  let concluindo = false;

  function medir() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const estreito = W < 700;
    L = { W, H, estreito, cx: W / 2, cy: H / 2, topo: (document.querySelector(".topo") || {}).offsetHeight || 70 };
    // onde o computador fica: à direita do texto no computador, embaixo do texto no celular
    L.mx = estreito ? W / 2 : W * 0.6;
    L.my = estreito ? H * 0.62 : H * 0.54;
    L.S0 = Math.min((estreito ? W * 1.02 : W * 0.62) / 1150, (estreito ? H * 0.45 : H * 0.82) / 640);
    L.S1 = Math.min(L.S0 * 2, estreito ? 0.75 : 1.2);
    // mergulho: a tela do monitor (280 px de largura) passa a ocupar a janela
    L.Stela = Math.min(W / 250, H / 150);

    const antes = logo.style.transform;
    logo.style.transform = "none";
    L.logoW = logo.offsetWidth;
    L.logoH = logo.offsetHeight;
    logo.style.transform = antes;
    L.logoEscala = limitar((W * 0.52) / L.logoW, 1.6, 3.2);
    trilha.style.height = `${BASE_VH + 100}vh`;
  }

  function cameraEm(foco, escala, cx, cy, rx, rz) {
    camera.style.transform =
      `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px) scale(${escala.toFixed(4)}) rotateX(${rx.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) ` +
      `translate3d(${(-foco[0]).toFixed(1)}px, ${(-foco[1]).toFixed(1)}px, ${(-foco[2]).toFixed(1)}px)`;
  }

  function estilo(el, opacidade, transformacao) {
    el.style.opacity = opacidade.toFixed(3);
    if (transformacao !== undefined) el.style.transform = transformacao;
    el.style.visibility = opacidade < 0.002 ? "hidden" : "visible";
  }

  /* ---------- Canvas: fundo de pontos e a luz da energia ---------- */
  function desenhar(p) {
    const { W, H } = L;
    ctx.clearRect(0, 0, W, H);
    const acende = faixa(p, 0.0, 0.06);
    const grade = (0.05 + 0.09 * acende) * (1 - faixa(p, 0.86, 0.95));
    ctx.fillStyle = `rgba(143, 179, 171, ${grade})`;
    const passo = 26;
    const desloc = (p * 220) % passo;
    for (let x = -passo; x < W + passo; x += passo) {
      for (let y = -passo; y < H + passo; y += passo) ctx.fillRect(x + mouseX * 6, y - desloc, 1.2, 1.2);
    }
    // luz embaixo do computador; cresce quando ele liga
    const liga = faixa(p, T.liga[0], T.liga[1]);
    const luz = (0.25 + 0.45 * faixa(p, 0.04, 0.66) + 0.9 * liga) * (1 - faixa(p, 0.8, 0.86));
    if (luz > 0.01) {
      const g = ctx.createRadialGradient(L.mx, L.my, 0, L.mx, L.my, Math.max(W, H) * 0.55);
      g.addColorStop(0, `rgba(55, 226, 180, ${0.14 * luz})`);
      g.addColorStop(0.45, `rgba(55, 226, 180, ${0.04 * luz})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // o "clique" de ligar: uma onda de luz sai do centro do computador
    const onda = faixa(p, T.liga[0], T.liga[0] + 0.03);
    if (onda > 0 && onda < 1) {
      ctx.strokeStyle = `rgba(200, 255, 238, ${0.6 * (1 - onda)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(L.mx, L.my, 40 + onda * Math.max(W, H) * 0.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /* ---------- as cenas ---------- */
  function focoDaPeca(i) { return i < 0 ? VISAO_GERAL : pecas[i].lugar.foco; }

  function cenas(p, bruto) {
    const { W, H, cx } = L;

    // ===== a câmera =====
    // de 0 até a visão geral: passeia de peça em peça; depois, mergulha na tela do monitor
    let foco = VISAO_GERAL, escala = L.S0 * 0.9, rx = 56, rz = -38 + 14 * faixa(p, 0, 0.72);
    let cxCam = L.mx, cyCam = L.my;
    const atualPeca = pecas.reduce((acc, pc, i) => (p >= pc.inicio ? i : acc), -1);
    if (p < pecas[0].inicio) {
      escala = misturar(L.S0 * 0.82, L.S0, saidaCubica(faixa(p, T.placa[0], T.placa[1])));
    } else if (p < T.visaoGeral[0]) {
      const pc = pecas[atualPeca];
      const k = entradaSaida(faixa(p, pc.inicio, pc.inicio + 0.03));
      const a = focoDaPeca(atualPeca - 1), b = focoDaPeca(atualPeca);
      foco = [misturar(a[0], b[0], k), misturar(a[1], b[1], k), misturar(a[2], b[2], k)];
      const de = atualPeca === 0 ? L.S0 : L.S1;
      escala = misturar(de, L.S1, k) * (1 - (atualPeca === 0 ? 0 : 0.16 * Math.sin(Math.PI * k)));
    } else {
      const ultimo = focoDaPeca(pecas.length - 1);
      const k = entradaSaida(faixa(p, T.visaoGeral[0], T.visaoGeral[1]));
      foco = [misturar(ultimo[0], VISAO_GERAL[0], k), misturar(ultimo[1], VISAO_GERAL[1], k), misturar(ultimo[2], VISAO_GERAL[2], k)];
      escala = misturar(L.S1, L.S0, k);
      // mergulho na tela: vira de frente para o monitor e aproxima até a tela ocupar tudo
      const m = entradaSaida(faixa(p, T.mergulho[0], T.mergulho[1]));
      if (m > 0) {
        const tela = [P.LUGARES.windows.x, P.LUGARES.windows.y + 6, P.LUGARES.windows.z + 40];
        foco = [misturar(foco[0], tela[0], m), misturar(foco[1], tela[1], m), misturar(foco[2], tela[2], m)];
        escala = L.S0 * Math.pow(L.Stela / L.S0, Math.pow(m, 1.6));
        rx = misturar(56, 90, m);
        rz = misturar(rz, 0, m);
        cxCam = misturar(L.mx, cx, m);
        cyCam = misturar(L.my, L.cy - H * 0.04, m);
      }
    }
    // um leve balanço que segue o mouse
    rz += mouseX * 3 * (1 - faixa(p, T.mergulho[0], T.mergulho[0] + 0.02));
    cameraEm(foco, escala, cxCam, cyCam, rx, rz);

    // ===== a placa-mãe =====
    const chegaPlaca = saidaCubica(faixa(p, T.placa[0], T.placa[1]));
    const placaSai = faixa(p, T.mergulho[0], T.mergulho[0] + 0.03);
    const oPlaca = chegaPlaca * (1 - placaSai);
    placa.style.opacity = oPlaca < 1 ? oPlaca.toFixed(3) : "";
    placa.style.transform = `translate3d(0, 0, ${((1 - chegaPlaca) * -260).toFixed(1)}px)`;

    // ===== cada peça desce e encaixa =====
    let pousoAtivo = null;
    pecas.forEach((pc) => {
      const k = faixa(p, pc.inicio + 0.01, pc.inicio + 0.05);
      pc.el.style.visibility = k > 0 ? "visible" : "hidden";
      if (k <= 0) return;
      const { x, y, z, deitada } = pc.lugar;
      const queda = (1 - saidaCubica(k)) * 340;
      const quique = Math.sin(faixa(k, 0.8, 1) * Math.PI) * 7;
      const giro = (1 - saidaCubica(k)) * 50;
      pc.el.style.transform = `translate3d(${x}px, ${y}px, ${(z + queda + quique).toFixed(1)}px) rotateZ(${giro.toFixed(1)}deg)` +
        (deitada ? "" : " rotateX(-90deg)");
      // no mergulho na tela, só o monitor fica (o resto não pode passar na frente dele)
      const sai = pc.tipo === "windows" ? 0 : faixa(p, T.mergulho[0], T.mergulho[0] + 0.03);
      const o = limitar(k * 2.2) * (1 - sai);
      pc.el.style.opacity = o < 1 ? o.toFixed(3) : "";
      if (sai >= 1) pc.el.style.visibility = "hidden";
      const kp = faixa(p, pc.inicio + 0.045, pc.inicio + 0.07);
      if (kp > 0 && kp < 1) pousoAtivo = { x, y, kp };
    });
    if (pousoAtivo) {
      pouso.style.opacity = (0.9 * (1 - pousoAtivo.kp)).toFixed(3);
      pouso.style.transform = `translate(${pousoAtivo.x + 300}px, ${pousoAtivo.y + 230}px) translate(-50%, -50%) scale(${(0.3 + pousoAtivo.kp * 1.6).toFixed(3)})`;
    } else {
      pouso.style.opacity = "0";
    }

    // ===== liga: trilhas acendem, ventoinhas giram, luzes piscam, a tela acende =====
    const encaixadas = pecas.filter((pc) => p >= pc.inicio + 0.05).length / pecas.length;
    const liga = faixa(p, T.liga[0], T.liga[1]);
    camera.style.setProperty("--energia", Math.max(encaixadas * 0.35, liga).toFixed(3));
    cenaEl.classList.toggle("ligado", liga > 0.15);
    boot.style.opacity = faixa(p, T.liga[0] + 0.02, T.liga[1]).toFixed(3);
    barraBoot.style.transform = `scaleX(${faixa(p, T.liga[0] + 0.03, T.mergulho[1]).toFixed(3)})`;
    const someCena = faixa(p, 0.84, 0.86);
    cenaEl.style.opacity = (1 - someCena).toFixed(3);
    cenaEl.style.visibility = someCena >= 1 ? "hidden" : "visible";

    // ===== textos de cada etapa =====
    LEGENDAS.forEach(([nome, a, b]) => {
      const el = legendas[nome];
      if (!el) return;
      const o = suave(aparecer(p, a, b));
      el.style.opacity = o.toFixed(3);
      el.style.visibility = o < 0.002 ? "hidden" : "visible";
      el.style.setProperty("--ly", `${(1 - o) * 26}px`);
    });

    // ===== o sistema inicia: a logo da tela vira a logo do painel =====
    const surgeLogo = saidaCubica(faixa(p, 0.842, 0.862));
    const viagem = entradaSaida(faixa(p, 0.905, 0.975));
    const alvoMarca = document.getElementById("btn-marca");
    const destino = alvoMarca ? alvoMarca.getBoundingClientRect() : { left: 56, top: 16, height: 38 };
    const escalaLogo = misturar(L.logoEscala * misturar(0.94, 1, surgeLogo), 1, viagem);
    const xCentro = cx - (L.logoW * L.logoEscala) / 2;
    const yCentro = L.cy - H * 0.04 - (L.logoH * L.logoEscala) / 2;
    const xLogo = misturar(xCentro, destino.left, viagem);
    const yLogo = misturar(yCentro, destino.top + (destino.height - L.logoH) / 2, viagem);
    const revela = faixa(p, 0.975, 0.993);
    estilo(logo, surgeLogo * (1 - revela), `translate(${xLogo}px, ${yLogo}px) scale(${escalaLogo})`);
    const oSlogan = faixa(p, 0.858, 0.88) * (1 - faixa(p, 0.895, 0.915));
    estilo(slogan, oSlogan, `translateX(-50%) translateY(${(1 - oSlogan) * 10}px)`);

    // o fundo escuro encolhe até virar a barra do topo do painel
    solido.style.opacity = faixa(p, 0.88, 0.93).toFixed(3);
    const corte = entradaSaida(faixa(p, 0.905, 0.975));
    const corteBaixo = Math.round((H - L.topo) * corte);
    fundo.style.setProperty("--corte-baixo", `${corteBaixo}px`);
    fundo.style.opacity = (1 - revela).toFixed(3);
    const oBorda = faixa(p, 0.905, 0.92) * (1 - faixa(p, 0.965, 0.985));
    bordaCorte.style.opacity = oBorda.toFixed(3);
    bordaCorte.style.transform = `translateY(${H - corteBaixo - 1}px)`;
    bordaCorte.style.setProperty("--bx", `${(faixa(p, 0.905, 0.975) * 130 - 15).toFixed(1)}%`);

    // o painel real sobe e ganha foco enquanto é revelado
    const sobe = entradaSaida(faixa(p, 0.92, 0.99));
    painel.forEach((el, i) => {
      const k = entradaSaida(faixa(p, 0.92 + i * 0.012, 0.99));
      el.style.opacity = k.toFixed(3);
      el.style.transform = `translateY(${((1 - k) * 60).toFixed(1)}px) scale(${(0.97 + 0.03 * sobe).toFixed(4)})`;
      el.style.filter = k < 0.999 ? `blur(${((1 - k) * 6).toFixed(2)}px)` : "";
    });
    if (topoDireita) topoDireita.style.opacity = faixa(p, 0.96, 0.99).toFixed(3);

    // interface da abertura
    const fimUi = 1 - faixa(p, 0.88, 0.91);
    barra.style.transform = `scaleX(${bruto.toFixed(4)})`;
    barra.style.opacity = (0.8 * fimUi).toFixed(3);
    trilho.style.opacity = fimUi.toFixed(3);
    pular.style.opacity = fimUi.toFixed(3);
    pular.style.visibility = fimUi < 0.01 ? "hidden" : "visible";
    dica.style.opacity = (1 - faixa(p, 0.01, 0.04)).toFixed(3);
    const atualCena = CENAS.reduce((acc, c, i) => (p + 0.001 >= c.inicio ? i : acc), 0);
    Array.from(trilho.children).forEach((b, i) => b.classList.toggle("ativo", i === atualCena));
  }

  /* ---------- laço de animação ---------- */
  const vhPorPixel = () => 100 / (intro.clientHeight || window.innerHeight || 1);

  function passo(instante) {
    const dt = Math.min(0.05, (instante - (ultimoTempo || instante)) / 1000);
    ultimoTempo = instante;
    tempo += dt;
    alvo = limitar((intro.scrollTop * vhPorPixel()) / BASE_VH);
    atual += (alvo - atual) * Math.min(1, dt * 7.5);
    if (Math.abs(alvo - atual) < 0.0002) atual = alvo;
    mouseX += (mouseAlvoX - mouseX) * Math.min(1, dt * 4);
    desenhar(atual);
    cenas(atual, atual);
    if (atual >= 0.996 && alvo >= 0.996) {
      concluir(false);
      return;
    }
    quadro = requestAnimationFrame(passo);
  }

  /* ---------- abrir e concluir ---------- */
  function montarTrilho() {
    if (trilho.children.length) return;
    CENAS.forEach((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", `Ir para: ${c.nome}`);
      const rotulo = document.createElement("span");
      rotulo.textContent = c.nome;
      b.appendChild(rotulo);
      b.addEventListener("click", () => {
        intro.scrollTo({ top: ((c.inicio + 0.012) * BASE_VH) / vhPorPixel(), behavior: "smooth" });
      });
      trilho.appendChild(b);
    });
  }

  function abrir() {
    concluindo = false;
    intro.hidden = false;
    intro.classList.remove("saindo");
    document.documentElement.classList.add("intro-aberta");
    montarTrilho();
    medir();
    intro.scrollTop = 0;
    alvo = atual = 0;
    ultimoTempo = 0;
    cancelAnimationFrame(quadro);
    quadro = requestAnimationFrame(passo);
    intro.focus({ preventScroll: true });
  }

  function concluir(rapido) {
    if (concluindo) return;
    concluindo = true;
    cancelAnimationFrame(quadro);
    intro.classList.add("saindo");
    painel.forEach((el) => { el.style.opacity = ""; el.style.transform = ""; el.style.filter = ""; });
    if (topoDireita) topoDireita.style.opacity = "";
    setTimeout(() => {
      intro.hidden = true;
      intro.classList.remove("saindo");
      document.documentElement.classList.remove("intro-aberta");
      const primeiro = document.getElementById("btn-medir");
      if (primeiro && !primeiro.closest("[hidden]")) primeiro.focus({ preventScroll: true });
    }, rapido ? 450 : 320);
  }

  /* ---------- eventos ---------- */
  pular.addEventListener("click", () => concluir(true));
  intro.addEventListener("keydown", (e) => { if (e.key === "Escape") concluir(true); });
  intro.addEventListener("pointermove", (e) => { mouseAlvoX = (e.clientX / window.innerWidth) * 2 - 1; });
  window.addEventListener("resize", () => { if (!intro.hidden) medir(); });
  // A abertura é o início do sistema: aparece UMA VEZ a cada vez que o DiagnoPC é
  // iniciado (pelo .bat). Recarregar a página não repete. Cada início do servidor
  // gera um código novo (/api/execucao); o navegador guarda o último que já abriu.
  const CHAVE = "diagnopc-abertura-execucao";
  async function decidir() {
    let codigo = null;
    try {
      const r = await fetch("/api/execucao", { method: "POST", headers: { "Content-Type": "application/json", "X-DiagnoPC": "1" }, body: "{}" });
      if (r.ok) codigo = (await r.json()).id;
    } catch (erro) { /* sem servidor: abre mesmo assim */ }
    let visto = null;
    try { visto = localStorage.getItem(CHAVE); } catch (erro) { /* armazenamento indisponível */ }
    if (codigo && codigo === visto) return;            // já abriu neste início do sistema
    try { if (codigo) localStorage.setItem(CHAVE, codigo); } catch (erro) { /* ignora */ }
    abrir();
  }
  decidir();
})();
