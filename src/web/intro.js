/* =========================================================
   DiagnoPC IA · Apresentação por rolagem (scroll storytelling)
   ---------------------------------------------------------
   Motor próprio, sem bibliotecas (o DiagnoPC roda offline e a
   política de segurança da página bloqueia scripts de fora):
     - a rolagem do #intro vira um "progresso" de 0 a 1;
     - o progresso é suavizado a cada quadro (sensação de câmera);
     - cada cena lê a sua faixa do progresso e posiciona os elementos;
     - o Canvas desenha energia, trilhas, conexões e o pulso;
     - o processador é montado com camadas em CSS 3D.
   Cenas: 1 despertar · 2 energia · 3 processador · 4 componentes ·
          5 inteligência · 6 identidade · 7 entrada no painel.
   ========================================================= */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const intro = $("intro");
  if (!intro) return;

  const CHAVE_VISTA = "diagnopc-intro-vista";
  const movimentoReduzido = window.matchMedia("(prefers-reduced-motion: reduce)");

  const CENAS = [
    { nome: "Despertar", inicio: 0.00 },
    { nome: "Energia", inicio: 0.10 },
    { nome: "Processador", inicio: 0.26 },
    { nome: "Componentes", inicio: 0.52 },
    { nome: "Inteligência", inicio: 0.66 },
    { nome: "Identidade", inicio: 0.79 },
    { nome: "Painel", inicio: 0.88 },
  ];

  /* ---------- matemática ---------- */
  const limitar = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const faixa = (p, a, b) => limitar((p - a) / (b - a));
  const misturar = (a, b, t) => a + (b - a) * t;
  const suave = (t) => t * t * (3 - 2 * t);
  const saidaCubica = (t) => 1 - Math.pow(1 - t, 3);
  const entradaSaida = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const aparecer = (p, a, b) => {
    // entra no primeiro quarto da faixa e sai no último quarto
    const d = (b - a) * 0.25;
    return Math.min(faixa(p, a, a + d), 1 - faixa(p, b - d, b));
  };

  /* ---------- elementos ---------- */
  const fundo = $("intro-fundo");
  const canvas = $("intro-canvas");
  const ctx = canvas.getContext("2d");
  const solido = document.createElement("div");
  solido.className = "fundo-solido";
  canvas.after(solido);

  const bordaCorte = document.createElement("div");
  bordaCorte.className = "borda-corte";
  fundo.after(bordaCorte);
  // partes do painel real que "sobem" durante a transição final
  const painel = [document.querySelector(".etapas"), document.getElementById("conteudo"), document.querySelector(".rodape")].filter(Boolean);
  const topoDireita = document.querySelector(".topo-direita");
  const energia = $("cena-energia");
  const chip = $("chip");
  const camadas = {
    ihs: $("chip-ihs"), die: $("chip-die"), sub: $("chip-substrato"),
    pinos: $("chip-pinos"), borda: chip.querySelector(".chip-borda"), sombra: chip.querySelector(".chip-sombra"),
  };
  const nucleos = Array.from(chip.querySelectorAll(".nucleo"));
  const rotulos = ["rotulo-ihs", "rotulo-die", "rotulo-sub", "rotulo-pin"].map($);
  const leitura = $("leitura-cpu");
  const tempCpu = $("temp-cpu");
  const freqCpu = $("freq-cpu");
  const componentes = Array.from(document.querySelectorAll("#componentes .componente"));
  const pilares = Array.from(document.querySelectorAll("#pilares .pilar"));
  const logo = $("intro-logo");
  const slogan = $("slogan");
  const legendas = {};
  document.querySelectorAll("#intro .legenda").forEach((el) => { legendas[el.dataset.cena] = el; });
  const barra = $("intro-barra");
  const trilho = $("intro-trilho");
  const pular = $("intro-pular");
  const dica = $("intro-dica");

  /* ---------- estado ---------- */
  let L = {};                 // medidas da tela
  let trilhas = [];           // circuitos do Canvas
  let alvo = 0, atual = 0;    // progresso da rolagem (bruto e suavizado)
  let mouseX = 0, mouseAlvoX = 0;
  let quadro = null, ultimoTempo = 0, tempo = 0;
  let ultimoTexto = "";
  let concluindo = false;

  /* ---------- gerador determinístico (mesmo desenho sempre) ---------- */
  function aleatorio(semente) {
    let s = semente >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* ---------- medidas e circuitos ---------- */
  function medir() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const tam = Math.min(0.44 * Math.min(W, H), 440);
    const estreito = W < 700;
    L = { W, H, cx: W / 2, cy: H / 2, tam, estreito, topo: (document.querySelector(".topo") || {}).offsetHeight || 70 };

    // trilhas: saem da borda do chip (vista de cima) e vão até a borda da tela
    const r = aleatorio(1913);
    const meio = tam * 0.31;                     // metade do chip na escala inicial
    trilhas = [];
    const porLado = estreito ? 9 : 14;
    for (let lado = 0; lado < 4; lado++) {
      for (let i = 0; i < porLado; i++) {
        const t = (i + 0.5) / porLado * 2 - 1;  // -1..1 ao longo da borda
        const desvio = t * meio * 0.92;
        let pts;
        const longe = Math.max(W, H);
        const passo1 = meio + 20 + r() * 60;
        const diag = 30 + r() * 90 * (Math.abs(t) + 0.2);
        const sinal = t >= 0 ? 1 : -1;
        if (lado === 0) { // direita
          pts = [[L.cx + meio, L.cy + desvio], [L.cx + passo1, L.cy + desvio],
                 [L.cx + passo1 + diag, L.cy + desvio + sinal * diag], [L.cx + longe, L.cy + desvio + sinal * diag]];
        } else if (lado === 1) { // esquerda
          pts = [[L.cx - meio, L.cy + desvio], [L.cx - passo1, L.cy + desvio],
                 [L.cx - passo1 - diag, L.cy + desvio + sinal * diag], [L.cx - longe, L.cy + desvio + sinal * diag]];
        } else if (lado === 2) { // baixo
          pts = [[L.cx + desvio, L.cy + meio], [L.cx + desvio, L.cy + passo1],
                 [L.cx + desvio + sinal * diag, L.cy + passo1 + diag], [L.cx + desvio + sinal * diag, L.cy + longe]];
        } else { // cima
          pts = [[L.cx + desvio, L.cy - meio], [L.cx + desvio, L.cy - passo1],
                 [L.cx + desvio + sinal * diag, L.cy - passo1 - diag], [L.cx + desvio + sinal * diag, L.cy - longe]];
        }
        pts.reverse(); // a energia vem da borda da tela para o chip
        const comprimentos = [0];
        for (let k = 1; k < pts.length; k++) {
          comprimentos.push(comprimentos[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
        }
        trilhas.push({ pts, comprimentos, total: comprimentos[comprimentos.length - 1],
          atraso: r() * 0.35, fase: r(), velocidade: 0.18 + r() * 0.22 });
      }
    }

    // destino de cada componente (cena 4)
    const n = componentes.length;
    L.alvos = componentes.map((_, i) => {
      if (estreito) {
        const coluna = i % 2 === 0 ? -1 : 1;
        const linha = Math.floor(i / 2) - 1;
        return [L.cx + coluna * W * 0.26, L.cy + linha * H * 0.24];
      }
      const ang = (-150 + i * (300 / (n - 1))) * Math.PI / 180;
      return [L.cx + Math.cos(ang) * Math.min(W * 0.36, 440), L.cy + Math.sin(ang) * Math.min(H * 0.33, 270)];
    });

    // logo: tamanho real (escala 1) para calcular a viagem até o topo do painel
    const transformAntes = logo.style.transform;
    logo.style.transform = "none";
    L.logoW = logo.offsetWidth;
    L.logoH = logo.offsetHeight;
    logo.style.transform = transformAntes;
    L.logoEscala = limitar((W * 0.52) / L.logoW, 1.6, 3.2);
  }

  /* ponto a uma fração do caminho de uma trilha */
  function pontoNa(trilha, fr) {
    const d = fr * trilha.total;
    for (let k = 1; k < trilha.pts.length; k++) {
      if (d <= trilha.comprimentos[k]) {
        const t = (d - trilha.comprimentos[k - 1]) / (trilha.comprimentos[k] - trilha.comprimentos[k - 1] || 1);
        const [x0, y0] = trilha.pts[k - 1];
        const [x1, y1] = trilha.pts[k];
        return [misturar(x0, x1, t), misturar(y0, y1, t)];
      }
    }
    return trilha.pts[trilha.pts.length - 1];
  }

  function desenharTrilha(trilha, fr) {
    const d = fr * trilha.total;
    ctx.beginPath();
    ctx.moveTo(trilha.pts[0][0], trilha.pts[0][1]);
    for (let k = 1; k < trilha.pts.length; k++) {
      if (d >= trilha.comprimentos[k]) {
        ctx.lineTo(trilha.pts[k][0], trilha.pts[k][1]);
      } else {
        const [x, y] = pontoNa(trilha, fr);
        ctx.lineTo(x, y);
        break;
      }
    }
    ctx.stroke();
  }

  /* ---------- desenho do Canvas ---------- */
  function desenhar(p) {
    const { W, H, cx, cy } = L;
    ctx.clearRect(0, 0, W, H);

    const despertar = faixa(p, 0.0, 0.09);
    const desenhoTrilhas = faixa(p, 0.10, 0.24);
    const brilhoTrilhas = Math.min(faixa(p, 0.08, 0.14), 1 - 0.75 * faixa(p, 0.52, 0.62)) * (1 - faixa(p, 0.66, 0.72));

    // grade de pontos (placa-mãe ao fundo), com parallax leve
    const grade = 0.06 + 0.10 * despertar;
    ctx.fillStyle = `rgba(143, 179, 171, ${grade * (1 - faixa(p, 0.86, 0.95))})`;
    const passo = 26;
    const desloc = (p * 160) % passo;
    for (let x = -passo; x < W + passo; x += passo) {
      for (let y = -passo; y < H + passo; y += passo) {
        ctx.fillRect(x + mouseX * 6, y - desloc, 1.2, 1.2);
      }
    }

    // luz ambiente que acompanha o processador
    const calor = faixa(p, 0.37, 0.46) * (1 - faixa(p, 0.62, 0.70));
    const luz = Math.max(despertar * 0.35, brilhoTrilhas * 0.6);
    if (luz > 0.01) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.6);
      g.addColorStop(0, `rgba(55, 226, 180, ${0.16 * luz})`);
      g.addColorStop(0.4, `rgba(55, 226, 180, ${0.05 * luz})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (calor > 0.01) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, L.tam * 1.4);
      g.addColorStop(0, `rgba(255, 140, 60, ${0.22 * calor})`);
      g.addColorStop(1, "rgba(255, 140, 60, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // clarão do botão de energia (fim da cena 1)
    const clarao = faixa(p, 0.085, 0.12) * (1 - faixa(p, 0.12, 0.17));
    if (clarao > 0.01) {
      const raio = misturar(40, Math.max(W, H) * 0.7, faixa(p, 0.085, 0.16));
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, raio);
      g.addColorStop(0, `rgba(180, 255, 230, ${0.55 * clarao})`);
      g.addColorStop(0.3, `rgba(55, 226, 180, ${0.25 * clarao})`);
      g.addColorStop(1, "rgba(55, 226, 180, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // trilhas de energia
    if (brilhoTrilhas > 0.01) {
      ctx.lineWidth = 1.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const t of trilhas) {
        const fr = saidaCubica(faixa(desenhoTrilhas, t.atraso, t.atraso + 0.65));
        if (fr <= 0) continue;
        ctx.strokeStyle = `rgba(55, 226, 180, ${0.22 * brilhoTrilhas})`;
        desenharTrilha(t, fr);
        // frente da energia enquanto a trilha é desenhada
        if (fr < 1) {
          const [x, y] = pontoNa(t, fr);
          ctx.fillStyle = `rgba(200, 255, 238, ${0.95 * brilhoTrilhas})`;
          ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
        } else {
          // pulsos contínuos depois de desenhada: a energia não para
          for (let k = 0; k < 2; k++) {
            const pos = (t.fase + k * 0.5 + tempo * t.velocidade) % 1;
            const [x, y] = pontoNa(t, pos);
            ctx.fillStyle = `rgba(150, 255, 220, ${0.75 * brilhoTrilhas * Math.sin(pos * Math.PI)})`;
            ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }

    // ligações do processador com os componentes (cena 4)
    const ligacoes = faixa(p, 0.53, 0.58) * (1 - faixa(p, 0.64, 0.68));
    if (ligacoes > 0.01) {
      componentes.forEach((_, i) => {
        const k = saidaCubica(faixa(p, 0.53 + i * 0.012, 0.58 + i * 0.012));
        if (k <= 0) return;
        const [ax, ay] = L.alvos[i];
        const x = misturar(cx, ax, k);
        const y = misturar(cy, ay, k);
        ctx.strokeStyle = `rgba(55, 226, 180, ${0.35 * ligacoes})`;
        ctx.setLineDash([4, 6]);
        ctx.lineDashOffset = -tempo * 30;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
        ctx.setLineDash([]);
        const pos = (tempo * 0.6 + i / componentes.length) % 1;
        ctx.fillStyle = `rgba(200, 255, 238, ${0.9 * ligacoes})`;
        ctx.beginPath(); ctx.arc(misturar(x, cx, pos), misturar(y, cy, pos), 2.4, 0, Math.PI * 2); ctx.fill();
      });
    }

    // rede de inteligência (cena 5): a energia corre ENTRE os cartões medir -> entender -> decidir
    const rede = faixa(p, 0.685, 0.72) * (1 - faixa(p, 0.775, 0.80));
    if (rede > 0.01 && pilares.length === 3) {
      const caixas = pilares.map((pl) => pl.getBoundingClientRect());
      ctx.lineWidth = 1.2;
      for (let c = 0; c < 2; c++) {
        const a = caixas[c], b = caixas[c + 1];
        if (!a.width || !b.width) continue;
        const vertical = b.top > a.bottom - 4;            // celular: cartões empilhados
        for (let k = 0; k < 4; k++) {
          const f = (k + 0.5) / 4;
          const x0 = vertical ? a.left + a.width * f : a.right;
          const y0 = vertical ? a.bottom : a.top + a.height * f;
          const x1 = vertical ? b.left + b.width * (1 - f) : b.left;
          const y1 = vertical ? b.top : b.top + b.height * (1 - f);
          ctx.strokeStyle = `rgba(55, 226, 180, ${0.22 * rede})`;
          ctx.beginPath(); ctx.moveTo(x0, y0);
          if (vertical) ctx.bezierCurveTo(x0, (y0 + y1) / 2, x1, (y0 + y1) / 2, x1, y1);
          else ctx.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1);
          ctx.stroke();
          const pos = (tempo * 0.55 + k * 0.27 + c * 0.13) % 1;
          const u = 1 - pos;
          const bx = vertical
            ? u * u * u * x0 + 3 * u * u * pos * x0 + 3 * u * pos * pos * x1 + pos * pos * pos * x1
            : u * u * u * x0 + 3 * u * u * pos * ((x0 + x1) / 2) + 3 * u * pos * pos * ((x0 + x1) / 2) + pos * pos * pos * x1;
          const by = vertical
            ? u * u * u * y0 + 3 * u * u * pos * ((y0 + y1) / 2) + 3 * u * pos * pos * ((y0 + y1) / 2) + pos * pos * pos * y1
            : u * u * u * y0 + 3 * u * u * pos * y0 + 3 * u * pos * pos * y1 + pos * pos * pos * y1;
          ctx.fillStyle = `rgba(200, 255, 238, ${0.95 * rede * Math.sin(pos * Math.PI)})`;
          ctx.beginPath(); ctx.arc(bx, by, 2.2, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // pulso (cena 6): a linha do monitor cardíaco atravessa a tela,
    // encolhe e pousa exatamente sobre o ícone da logo
    const pulsoDesenho = faixa(p, 0.79, 0.83);
    const recolher = entradaSaida(faixa(p, 0.83, 0.858));
    const pulsoSome = faixa(p, 0.855, 0.872);
    if (pulsoDesenho > 0 && pulsoSome < 1) {
      const S = L.logoEscala;
      const iconeCx = cx - (L.logoW * S) / 2 + 19 * S;     // centro do ícone de 38 px
      const iconeCy = L.cy - H * 0.04;
      const larguraInicial = Math.min(W * 0.34, 340);
      const larguraFinal = 26 * S * (28 / 32);                // largura da linha dentro do ícone
      const largura = misturar(larguraInicial, larguraFinal, recolher);
      const centroX = misturar(cx, iconeCx, recolher);
      const base = misturar(L.cy - H * 0.04, iconeCy + 0.5 * S, recolher);
      const forma = [[2, 17], [9, 17], [12, 9], [17, 25], [21, 13], [24, 17], [30, 17]];
      const pts = [[misturar(0, centroX - largura / 2, recolher), base]];
      forma.forEach(([x, y]) => pts.push([centroX - largura / 2 + (x - 2) / 28 * largura, base + (y - 17) * largura / 28]));
      pts.push([misturar(W, centroX + largura / 2, recolher), base]);
      let total = 0;
      const comp = [0];
      for (let k = 1; k < pts.length; k++) { total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); comp.push(total); }
      const limite = total * saidaCubica(pulsoDesenho);
      ctx.strokeStyle = `rgba(55, 226, 180, ${0.95 * (1 - pulsoSome)})`;
      ctx.lineWidth = misturar(3, 3 * S * 0.9, recolher);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = "rgba(55, 226, 180, .8)";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) {
        if (limite >= comp[k]) { ctx.lineTo(pts[k][0], pts[k][1]); continue; }
        const t = (limite - comp[k - 1]) / (comp[k] - comp[k - 1] || 1);
        ctx.lineTo(misturar(pts[k - 1][0], pts[k][0], t), misturar(pts[k - 1][1], pts[k][1], t));
        break;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  /* ---------- elementos HTML de cada cena ---------- */
  function estilo(el, opacidade, transformacao) {
    el.style.opacity = opacidade.toFixed(3);
    if (transformacao !== undefined) el.style.transform = transformacao;
    el.style.visibility = opacidade < 0.002 ? "hidden" : "visible";
  }

  function cenas(p) {
    const { W, H, cx, cy, tam } = L;

    // legendas
    const faixasLegenda = { 1: [-0.05, 0.095], 2: [0.12, 0.25], "3a": [0.28, 0.40], "3b": [0.40, 0.505],
      4: [0.54, 0.655], 5: [0.67, 0.785] };
    Object.entries(faixasLegenda).forEach(([chave, [a, b]]) => {
      const el = legendas[chave];
      if (!el) return;
      const o = suave(aparecer(p, a, b));
      el.style.opacity = o.toFixed(3);
      el.style.visibility = o < 0.002 ? "hidden" : "visible";
      el.style.setProperty("--ly", `${(1 - o) * 26}px`);
    });

    // cena 1: o botão de energia acende
    const acende = faixa(p, 0.0, 0.085);
    const respira = 0.55 + 0.45 * Math.sin(tempo * 2.2);
    energia.style.setProperty("--brilho", (0.15 + acende * 0.85 * (0.75 + 0.25 * respira)).toFixed(3));
    const someEnergia = faixa(p, 0.085, 0.12);
    estilo(energia, 1 - someEnergia, `scale(${misturar(1, 0.4, entradaSaida(someEnergia)) * (1 + 0.04 * acende)})`);

    // ===== cena 3: o processador (o protagonista) =====
    const q = faixa(p, 0.20, 0.52);
    const chega = saidaCubica(faixa(p, 0.20, 0.30));        // surge onde as trilhas convergem
    const gira = entradaSaida(faixa(p, 0.29, 0.355));       // câmera: de cima para perspectiva
    const explode = entradaSaida(faixa(p, 0.36, 0.415));    // vista explodida
    const fecha = entradaSaida(faixa(p, 0.465, 0.50));      // monta de novo
    const recua = entradaSaida(faixa(p, 0.50, 0.545));      // vai para o centro da cena 4
    const sai = faixa(p, 0.655, 0.69);
    const aberto = explode * (1 - fecha);

    let rx = misturar(0, 58, gira);
    let rz = misturar(0, -35, gira) + misturar(0, 10, faixa(p, 0.355, 0.52));
    rx = misturar(rx, 52, recua);
    rz += tempo * 6 * recua;                                // gira devagar na cena dos componentes
    const ry = mouseX * 8 * (1 - recua);
    let escala = misturar(0.62, 1.0, gira) * misturar(1, 1.08, aberto);
    escala = misturar(escala, L.estreito ? 0.36 : 0.5, recua) * misturar(1, 0.6, sai);
    const desloca = misturar(0, -H * 0.02, gira) * (1 - recua);
    // Opacidade no chip achataria o 3D das camadas; por isso ele entra e sai pela escala,
    // e a transparência fica nas camadas.
    const presenca = chega * (1 - sai);
    chip.style.visibility = presenca < 0.002 ? "hidden" : "visible";
    chip.style.transform =
      `translate3d(0, ${desloca}px, 0) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${escala * misturar(0.85, 1, presenca)})`;
    [camadas.ihs, camadas.die, camadas.sub, camadas.borda].forEach((c) => { c.style.opacity = presenca.toFixed(3); });

    const zIhs = misturar(16, tam * 0.62, aberto);
    const zDie = misturar(8, tam * 0.27, aberto);
    const zPinos = misturar(-2, -tam * 0.26, aberto);
    camadas.ihs.style.transform = `translateZ(${zIhs}px)`;
    camadas.die.style.transform = `translateZ(${zDie}px)`;
    camadas.sub.style.transform = "translateZ(0px)";
    camadas.borda.style.transform = "translateZ(-7px)";
    camadas.pinos.style.transform = `translateZ(${zPinos}px)`;
    camadas.pinos.style.opacity = ((0.35 + 0.65 * aberto) * presenca).toFixed(3);
    camadas.sombra.style.opacity = ((0.4 + 0.6 * gira) * presenca).toFixed(3);

    // luz especular passeia pela tampa conforme a câmera gira
    const ang = (rz + rx * 0.6) * Math.PI / 180 + q * 1.4;
    camadas.ihs.style.setProperty("--luz-x", `${50 + 42 * Math.cos(ang)}%`);
    camadas.ihs.style.setProperty("--luz-y", `${45 + 38 * Math.sin(ang)}%`);

    // vida e calor dos núcleos
    const vida = Math.max(faixa(p, 0.22, 0.30) * 0.6, aberto);
    const calor = faixa(p, 0.40, 0.47) * (1 - 0.5 * faixa(p, 0.62, 0.70));
    camadas.die.style.setProperty("--vida", vida.toFixed(3));
    camadas.die.style.setProperty("--calor", calor.toFixed(3));
    nucleos.forEach((n, i) => {
      const tremor = 0.65 + 0.35 * Math.sin(tempo * (3 + i * 0.7) + i * 1.7);
      n.style.setProperty("--calor-n", (calor * tremor).toFixed(3));
    });

    // leitura do sensor: a temperatura sobe com a carga
    const carga = faixa(p, 0.38, 0.47);
    const textoTemp = String(Math.round(misturar(32, 63, carga)));
    if (textoTemp !== tempCpu.textContent) tempCpu.textContent = textoTemp;
    const textoFreq = `${misturar(0.8, 4.2, carga).toFixed(1).replace(".", ",")} GHz · ${Math.round(misturar(3, 96, carga))}% de carga`;
    if (textoFreq !== ultimoTexto) { freqCpu.textContent = textoFreq; ultimoTexto = textoFreq; }
    const oLeitura = suave(aparecer(p, 0.37, 0.505));
    estilo(leitura, oLeitura, `translateY(${(1 - oLeitura) * -16}px)`);

    // rótulos da vista explodida, um de cada vez
    const alturas = [-0.55, -0.2, 0.12, 0.42];
    rotulos.forEach((r, i) => {
      const o = suave(faixa(p, 0.40 + i * 0.012, 0.425 + i * 0.012)) * (1 - faixa(p, 0.455, 0.47));
      const x = Math.min(cx + tam * 0.6, W - 300);
      const y = cy + tam * alturas[i];
      estilo(r, o, `translate(${x + (1 - o) * 20}px, ${y}px)`);
    });

    // ===== cena 4: componentes e sensores =====
    componentes.forEach((c, i) => {
      const entra = saidaCubica(faixa(p, 0.535 + i * 0.012, 0.585 + i * 0.012));
      const parte = entradaSaida(faixa(p, 0.645, 0.675));
      const [ax, ay] = L.alvos[i];
      const x = misturar(cx, ax, entra) + (ax - cx) * 0.6 * parte;
      const y = misturar(cy, ay, entra) + (ay - cy) * 0.6 * parte;
      const z = misturar(-700, 0, entra);
      const flutua = Math.sin(tempo * 1.3 + i) * 5 * entra;
      estilo(c, entra * (1 - parte),
        `translate(-50%, -50%) translate3d(${x - cx}px, ${y - cy + flutua}px, ${z}px) rotateY(${(1 - entra) * (ax < cx ? 40 : -40)}deg)`);
    });

    // ===== cena 5: a inteligência =====
    pilares.forEach((pl, i) => {
      const entra = saidaCubica(faixa(p, 0.685 + i * 0.018, 0.72 + i * 0.018));
      const parte = faixa(p, 0.775, 0.80);
      estilo(pl, entra * (1 - parte), `translateY(${(1 - entra) * 40 - parte * 30}px) scale(${misturar(0.94, 1, entra)})`);
      if (i === 2) pl.style.boxShadow = `0 0 ${Math.round(40 * entra * (0.6 + 0.4 * Math.sin(tempo * 2)))}px rgba(55,226,180,.35)`;
    });

    // ===== cenas 6 e 7: identidade e entrada no painel =====
    const surgeLogo = saidaCubica(faixa(p, 0.852, 0.874));
    const viagem = entradaSaida(faixa(p, 0.905, 0.975));
    const alvoMarca = document.getElementById("btn-marca");
    const destino = alvoMarca ? alvoMarca.getBoundingClientRect() : { left: 56, top: 16 };
    const escalaLogo = misturar(L.logoEscala * misturar(0.92, 1, surgeLogo), 1, viagem);
    const xCentro = cx - (L.logoW * L.logoEscala) / 2;
    const yCentro = L.cy - H * 0.04 - (L.logoH * L.logoEscala) / 2;
    const xLogo = misturar(xCentro, destino.left, viagem);
    const yLogo = misturar(yCentro, destino.top + (destino.height - L.logoH) / 2, viagem);
    const revela = faixa(p, 0.975, 0.993);                  // o topo real aparece por baixo, idêntico
    estilo(logo, surgeLogo * (1 - revela), `translate(${xLogo}px, ${yLogo}px) scale(${escalaLogo})`);
    const oSlogan = faixa(p, 0.862, 0.882) * (1 - faixa(p, 0.895, 0.915));
    estilo(slogan, oSlogan, `translateX(-50%) translateY(${(1 - oSlogan) * 10}px)`);

    // o fundo escuro encolhe até virar a barra do topo do painel
    const solidifica = faixa(p, 0.88, 0.93);
    solido.style.opacity = solidifica.toFixed(3);
    const corte = entradaSaida(faixa(p, 0.905, 0.975));
    const corteBaixo = Math.round((H - L.topo) * corte);
    fundo.style.setProperty("--corte-baixo", `${corteBaixo}px`);
    fundo.style.opacity = (1 - revela).toFixed(3);

    // linha de luz na borda que sobe, com um pulso correndo por ela
    const oBorda = faixa(p, 0.905, 0.92) * (1 - faixa(p, 0.965, 0.985));
    bordaCorte.style.opacity = oBorda.toFixed(3);
    bordaCorte.style.transform = `translateY(${H - corteBaixo - 1}px)`;
    bordaCorte.style.setProperty("--bx", `${(faixa(p, 0.905, 0.975) * 130 - 15).toFixed(1)}%`);

    // o painel real sobe e ganha foco enquanto é revelado
    const sobe = entradaSaida(faixa(p, 0.92, 0.99));
    painel.forEach((el, i) => {
      const atraso = faixa(p, 0.92 + i * 0.012, 0.99);
      const k = entradaSaida(atraso);
      el.style.opacity = k.toFixed(3);
      el.style.transform = `translateY(${((1 - k) * 60).toFixed(1)}px) scale(${(0.97 + 0.03 * sobe).toFixed(4)})`;
      el.style.filter = k < 0.999 ? `blur(${((1 - k) * 6).toFixed(2)}px)` : "";
    });
    if (topoDireita) topoDireita.style.opacity = faixa(p, 0.96, 0.99).toFixed(3);

    // interface da apresentação
    const fimUi = 1 - faixa(p, 0.88, 0.91);
    barra.style.transform = `scaleX(${p.toFixed(4)})`;
    barra.style.opacity = (0.8 * fimUi).toFixed(3);
    trilho.style.opacity = fimUi.toFixed(3);
    pular.style.opacity = fimUi.toFixed(3);
    pular.style.visibility = fimUi < 0.01 ? "hidden" : "visible";
    dica.style.opacity = (1 - faixa(p, 0.01, 0.04)).toFixed(3);
    const atualCena = CENAS.reduce((acc, c, i) => (p + 0.001 >= c.inicio ? i : acc), 0);
    Array.from(trilho.children).forEach((b, i) => b.classList.toggle("ativo", i === atualCena));
  }

  /* ---------- laço de animação ---------- */
  function progressoDaRolagem() {
    const maximo = intro.scrollHeight - intro.clientHeight;
    return maximo > 0 ? limitar(intro.scrollTop / maximo) : 0;
  }

  function passo(instante) {
    const dt = Math.min(0.05, (instante - (ultimoTempo || instante)) / 1000);
    ultimoTempo = instante;
    tempo += dt;
    alvo = progressoDaRolagem();
    atual += (alvo - atual) * Math.min(1, dt * 7.5);     // câmera suave
    if (Math.abs(alvo - atual) < 0.0002) atual = alvo;
    mouseX += (mouseAlvoX - mouseX) * Math.min(1, dt * 4);
    desenhar(atual);
    cenas(atual);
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
      b.setAttribute("aria-label", `Ir para a cena ${c.nome}`);
      const rotulo = document.createElement("span");
      rotulo.textContent = c.nome;
      b.appendChild(rotulo);
      b.addEventListener("click", () => {
        const maximo = intro.scrollHeight - intro.clientHeight;
        intro.scrollTo({ top: (c.inicio + 0.012) * maximo, behavior: "smooth" });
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
    try { localStorage.setItem(CHAVE_VISTA, "1"); } catch (erro) { /* armazenamento indisponível */ }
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
  const botaoRever = $("btn-apresentacao");
  if (botaoRever) botaoRever.addEventListener("click", abrir);

  let vista = false;
  try { vista = localStorage.getItem(CHAVE_VISTA) === "1"; } catch (erro) { vista = false; }
  // Quem prefere menos movimento (configuração do sistema) vai direto ao painel;
  // a apresentação continua disponível pelo botão "Apresentação".
  if (!vista && !movimentoReduzido.matches) abrir();
})();
