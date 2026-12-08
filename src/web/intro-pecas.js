/* =========================================================
   DiagnoPC IA · Biblioteca de peças em 3D
   ---------------------------------------------------------
   Monta, só com CSS 3D, as peças de um computador:
   placa-mãe, processador, memória RAM, placa de vídeo,
   SSD M.2, disco 2,5", ventoinha, bateria, roteador e monitor.

   Cada peça é feita de "caixas" (6 faces cada). A função
   atualizar() de cada peça recebe números (temperatura,
   % de uso, rpm...) e muda o desenho: ventoinha gira mais
   rápido, faixa de luz da RAM enche, etc.

   Usada por:
     intro.js     abertura: o computador se monta e liga
     montagem.js  resultado da medição: uma peça por rolagem
   Este arquivo só constrói as peças; quem posiciona e anima
   são esses dois arquivos.
   ========================================================= */
(() => {
  "use strict";

  const SVG = "http://www.w3.org/2000/svg";

  // Valores de exemplo: aparecem só quando a leitura real não existe
  /* ---------- utilidades ---------- */
  function div(classe, pai) {
    const el = document.createElement("div");
    if (classe) el.className = classe;
    if (pai) pai.appendChild(el);
    return el;
  }
  const num = (v) => typeof v === "number" && Number.isFinite(v);
  const br = (v, casas = 0) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

  /* Caixa 3D: w × h × d (px), centrada no ponto (0,0,0) do pai. */
  function caixa(w, h, d, classe, pai, x = 0, y = 0, z = 0) {
    const c = div(`caixa ${classe}`, pai);
    c.style.transform = `translate3d(${x}px, ${y}px, ${z}px)`;
    const faces = {};
    [
      ["frente", w, h, `translateZ(${d / 2}px)`],
      ["tras", w, h, `rotateY(180deg) translateZ(${d / 2}px)`],
      ["dir", d, h, `rotateY(90deg) translateZ(${w / 2}px)`],
      ["esq", d, h, `rotateY(-90deg) translateZ(${w / 2}px)`],
      ["cima", w, d, `rotateX(90deg) translateZ(${h / 2}px)`],
      ["baixo", w, d, `rotateX(-90deg) translateZ(${h / 2}px)`],
    ].forEach(([nome, fw, fh, t]) => {
      const f = div(`face f-${nome}`, c);
      f.style.width = `${fw}px`;
      f.style.height = `${fh}px`;
      f.style.left = `${-fw / 2}px`;
      f.style.top = `${-fh / 2}px`;
      f.style.transform = t;
      faces[nome] = f;
    });
    c.faces = faces;
    return c;
  }

  /* Hélice desenhada em SVG; gira por CSS na velocidade de --giro. */
  function helice(diametro, pai, pas = 7) {
    const v = div("ventoinha", pai);
    v.style.width = v.style.height = `${diametro}px`;
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "-50 -50 100 100");
    svg.classList.add("rotor");
    for (let i = 0; i < pas; i++) {
      const pa = document.createElementNS(SVG, "path");
      pa.setAttribute("d", "M0,-9 C10,-14 22,-30 18,-45 C10,-44 2,-30 -5,-10 Z");
      pa.setAttribute("transform", `rotate(${(360 / pas) * i})`);
      svg.appendChild(pa);
    }
    const centro = document.createElementNS(SVG, "circle");
    centro.setAttribute("r", "11");
    centro.setAttribute("class", "cubo");
    svg.appendChild(centro);
    v.appendChild(svg);
    return v;
  }

  /* ---------- as peças ---------- */
  function placaDeVideo(corpo) {
    const pcb = caixa(330, 128, 4, "gpu-pcb", corpo, 0, 12, -22);
    div("dentes-ouro", pcb.faces.frente);
    const capa = caixa(330, 118, 36, "gpu-capa", corpo, 0, 0, 0);
    const v1 = helice(98, capa.faces.frente);
    const v2 = helice(98, capa.faces.frente);
    v1.style.left = "34px"; v2.style.left = "198px";
    div("gpu-friso", capa.faces.frente);
    const visor = div("visor", capa.faces.cima);
    const visorTexto = div("visor-texto", visor);
    div("gpu-led", capa.faces.baixo);
    caixa(7, 138, 42, "gpu-suporte", corpo, -168, 8, -10);
    return { atualizar(d) {
      const t = d.temp_c;
      visorTexto.textContent = num(t) ? `${Math.round(t)}°C` : "--°C";
      corpo.style.setProperty("--calor-peca", num(t) ? Math.min(1, Math.max(0, (t - 35) / 55)).toFixed(2) : "0.3");
      const rpm = num(d.rpm) ? d.rpm : 0;
      const giro = rpm > 0 ? Math.max(0.28, Math.min(2.4, 1400 / rpm)) : 0;
      [v1, v2].forEach((v) => {
        v.style.setProperty("--giro", `${giro || 6}s`);
        v.classList.toggle("parada", !giro);
      });
    } };
  }

  function memoriaRam(corpo) {
    const pentes = [-16, 16].map((z) => {
      const pcb = caixa(300, 88, 3, "ram-pcb", corpo, 0, 8, z);
      div("contatos-ouro", pcb.faces.frente);
      const dis = caixa(296, 62, 9, "ram-dissipador", corpo, 0, -4, z);
      const rotulo = div("ram-rotulo", dis.faces.frente);
      const led = caixa(296, 8, 7, "ram-led", corpo, 0, -40, z);
      return { rotulo, led };
    });
    return { atualizar(d) {
      if (!num(d.uso)) return;
      corpo.style.setProperty("--uso", `${Math.round(d.uso)}%`);
      pentes.forEach((p, i) => {
        p.rotulo.textContent = i === 0 ? `MEMÓRIA · ${br(d.total_gb)} GB` : `${br(d.uso)}% EM USO`;
      });
    } };
  }

  function disco(corpo) {
    const corpoDisco = caixa(220, 144, 16, "ssd", corpo);
    const etiqueta = div("ssd-etiqueta", corpoDisco.faces.frente);
    const tipo = div("ssd-tipo", etiqueta);
    const capacidade = div("ssd-capacidade", etiqueta);
    const barra = div("ssd-barra", etiqueta);
    const saude = div("ssd-saude", etiqueta);
    div("sata", corpoDisco.faces.dir);
    div("prato", corpoDisco.faces.tras);
    return { atualizar(d) {
      const hd = String(d.tipo || "").toUpperCase() === "HDD";
      corpo.classList.toggle("eh-hd", hd);
      tipo.textContent = hd ? "HD" : "SSD";
      capacidade.textContent = num(d.total_gb) ? `${br(d.total_gb)} GB` : "";
      barra.style.setProperty("--livre", `${num(d.livre_pct) ? d.livre_pct : 50}%`);
      const ruim = ["Warning", "Unhealthy"].includes(d.saude);
      saude.textContent = d.saude ? (ruim ? "ATENÇÃO" : "SAUDÁVEL") : "SAÚDE: --";
      saude.classList.toggle("ruim", ruim);
    } };
  }

  function ventoinha(corpo) {
    const moldura = caixa(170, 170, 30, "fan-moldura", corpo);
    const anel = div("fan-anel", moldura.faces.frente);
    const h = helice(150, moldura.faces.frente, 9);
    h.style.left = h.style.top = "10px";
    [[14, 14], [156, 14], [14, 156], [156, 156]].forEach(([x, y]) => {
      const p = div("parafuso", moldura.faces.frente);
      p.style.left = `${x - 5}px`; p.style.top = `${y - 5}px`;
    });
    return { atualizar(d) {
      const rpm = num(d.rpm) ? d.rpm : 0;
      const giro = rpm > 0 ? Math.max(0.25, Math.min(2.4, 1400 / rpm)) : 0;
      h.style.setProperty("--giro", `${giro || 6}s`);
      h.classList.toggle("parada", !giro);
      anel.style.opacity = rpm ? "1" : ".3";
    } };
  }

  function bateria(corpo) {
    const pack = caixa(230, 110, 26, "bateria", corpo);
    const celulas = div("celulas", pack.faces.frente);
    const carga = div("carga", celulas);
    const texto = div("bateria-texto", pack.faces.frente);
    const raio = div("raio", pack.faces.frente);
    raio.textContent = "⚡";
    caixa(12, 42, 14, "bateria-polo", corpo, 121, 0, 0);
    return { atualizar(d) {
      carga.style.width = `${Math.max(3, Math.min(100, d.carga))}%`;
      carga.classList.toggle("baixa", d.carga < 20);
      texto.textContent = `${Math.round(d.carga)}%`;
      raio.style.opacity = d.na_tomada ? "1" : "0";
    } };
  }

  function roteador(corpo) {
    const base = caixa(230, 38, 130, "roteador", corpo, 0, 30, 0);
    const leds = [0, 1, 2, 3].map(() => div("led", base.faces.frente));
    [-80, 0, 80].forEach((x) => caixa(9, 120, 9, "antena", corpo, x, -40, -52));
    const ondas = div("ondas", base.faces.cima);
    return { atualizar(d) {
      const ok = d.internet !== false && d.dns !== false;
      leds.forEach((l, i) => {
        l.classList.toggle("ok", ok || i < 2);
        l.classList.toggle("falha", !ok && i >= 2);
      });
      ondas.classList.toggle("sem-sinal", !ok);
    } };
  }

  function monitor(corpo) {
    const tela = caixa(280, 168, 12, "monitor", corpo, 0, -40, 0);
    const conteudo = div("mon-tela", tela.faces.frente);
    div("mon-barra", conteudo);
    const versao = div("mon-versao", conteudo);
    const ligado = div("mon-ligado", conteudo);
    const grafico = div("mon-grafico", conteudo);
    for (let i = 0; i < 14; i++) div("coluna", grafico);
    caixa(26, 70, 10, "monitor-pe", corpo, 0, 76, -16);
    caixa(130, 8, 70, "monitor-base", corpo, 0, 112, -16);
    return { atualizar(d) {
      versao.textContent = d.versao || "Windows";
      ligado.textContent = num(d.horas_ligado) ? `ligado há ${br(d.horas_ligado, d.horas_ligado < 10 ? 1 : 0)} h` : "";
    } };
  }

  /* processador sozinho (a montagem usa este; a apresentação usa o chip grande da cena 3) */
  function processador(corpo) {
    const sub = caixa(150, 150, 6, "cpu-substrato", corpo, 0, 0, 0);
    div("cpu-contatos", sub.faces.tras);
    const tampa = caixa(112, 112, 10, "cpu-tampa", corpo, 0, 0, 8);
    const marca = div("cpu-gravacao", tampa.faces.frente);
    marca.textContent = "DiagnoPC";
    const sub2 = div("cpu-gravacao-sub", tampa.faces.frente);
    return { atualizar(d) {
      sub2.textContent = typeof d.temp_c === "number" ? `${Math.round(d.temp_c)} °C` : "";
      corpo.style.setProperty("--calor-peca", typeof d.temp_c === "number"
        ? Math.min(1, Math.max(0, (d.temp_c - 35) / 55)).toFixed(2) : "0");
    } };
  }

  /* SSD M.2: fica deitado na placa-mãe */
  function m2(corpo) {
    const placa = caixa(170, 34, 4, "m2", corpo);
    const chips = div("m2-chips", placa.faces.frente);
    for (let i = 0; i < 3; i++) div("m2-chip", chips);
    const rotulo = div("m2-rotulo", placa.faces.frente);
    div("m2-pente", placa.faces.frente);
    return { atualizar(d) {
      const ruim = ["Warning", "Unhealthy"].includes(d.saude);
      rotulo.textContent = ruim ? "SSD · ATENÇÃO" : "SSD";
      corpo.classList.toggle("ruim", ruim);
    } };
  }

  /* placa-mãe: o "chão" da montagem, com soquete, slots e trilhas */
  function placaMae(corpo) {
    const placa = caixa(600, 460, 8, "placa-mae", corpo);
    const f = placa.faces.frente;
    const pontos = {};
    [
      ["trilhas", 0, 0, 600, 460],
      ["soquete", 175, 120, 150, 150],
      ["slot-ram", 80, 26, 320, 9], ["slot-ram", 80, 50, 320, 9],
      ["slot-pcie", 105, 340, 340, 12],
      ["slot-m2", 370, 216, 176, 38],
      ["chipset", 470, 330, 80, 80],
      ["io", 0, 70, 34, 180],
      ["vrm", 160, 86, 180, 22],
      ["bateria-cmos", 520, 140, 34, 34],
    ].forEach(([classe, x, y, w, h]) => {
      const e = div(`pm-${classe}`, f);
      e.style.left = `${x}px`; e.style.top = `${y}px`; e.style.width = `${w}px`; e.style.height = `${h}px`;
      if (classe === "slot-ram") return;
      pontos[classe] = e;
    });
    const nome = div("pm-nome", f);
    nome.textContent = "DiagnoPC · B-2026";
    return { face: f, atualizar() {} };
  }

  const CONSTRUTORES = { cpu: processador, m2, placa: placaMae, gpu: placaDeVideo, ram: memoriaRam, disco, ventoinha, bateria, rede: roteador, windows: monitor };

  /* Onde cada peça encaixa na placa-mãe (usado pela abertura e pelo resultado da medição).
     Coordenadas no plano da placa: x para a direita, y para baixo, z para cima (px).
     "deitada": a peça fica paralela à placa; senão fica em pé. "foco": para onde a câmera olha. */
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

  window.DiagnoPCPecas = { CONSTRUTORES, LUGARES, caixa, div };
})();
