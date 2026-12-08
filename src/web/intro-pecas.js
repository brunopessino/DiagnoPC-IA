/* =========================================================
   DiagnoPC IA · Peças em 3D da apresentação (cena 4)
   ---------------------------------------------------------
   Monta, só com CSS 3D, as peças que o DiagnoPC mede:
   placa de vídeo, memória RAM, disco, ventoinha, bateria
   (só em notebook), roteador (internet) e monitor (Windows).
   O processador é o chip que já existe na cena 3.

   Cada peça é feita de "caixas" (6 faces cada). Os números
   vêm de /api/ao-vivo (o computador agora). O que não puder
   ser lido usa um valor de EXEMPLO, sempre marcado assim.

   Este arquivo só constrói as peças e prepara os textos;
   quem decide posição e movimento é o intro.js.
   ========================================================= */
(() => {
  "use strict";

  const SVG = "http://www.w3.org/2000/svg";

  // Valores de exemplo: aparecem só quando a leitura real não existe
  const EXEMPLO = {
    cpu: { temp_c: 58, ghz: 3.9, carga: 34, nucleos: 12, nome: null },
    gpu: { temp_c: 61, carga: 28, rpm: 1150, nome: null },
    ram: { total_gb: 16, usada_gb: 9.6, uso: 60 },
    disco: { tipo: "SSD", saude: "Healthy", livre_gb: 212, total_gb: 476, livre_pct: 44.5, temp_c: 38, nome: null },
    ventoinha: { rpm: 1200, origem: "gabinete" },
    bateria: { carga: 80, na_tomada: true },
    rede: { internet: true, dns: true },
    windows: { versao: "Windows 11", horas_ligado: 5.2 },
  };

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
  const ORDEM = ["gpu", "ram", "disco", "ventoinha", "bateria", "rede", "windows"];

  /* ---------- textos da ficha de cada peça ---------- */
  function ficha(tipo, d, real) {
    const f = { tipo, real, numero: "--", unidade: "", nome: "", detalhes: [], estado: "ok" };
    switch (tipo) {
      case "cpu":
        f.titulo = "Processador";
        f.nome = d.nome || "";
        f.numero = num(d.temp_c) ? br(d.temp_c) : "--"; f.unidade = "°C";
        if (num(d.ghz)) f.detalhes.push(`${br(d.ghz, 1)} GHz`);
        if (num(d.carga)) f.detalhes.push(`${br(d.carga)}% de carga`);
        if (num(d.nucleos)) f.detalhes.push(`${d.nucleos} núcleos`);
        if (num(d.temp_c) && d.temp_c >= 95) f.estado = "alerta";
        else if (num(d.temp_c) && d.temp_c >= 85) f.estado = "atencao";
        break;
      case "gpu":
        f.titulo = "Placa de vídeo";
        f.nome = d.nome || "";
        f.numero = num(d.temp_c) ? br(d.temp_c) : "--"; f.unidade = "°C";
        if (num(d.carga)) f.detalhes.push(`${br(d.carga)}% de uso`);
        if (num(d.rpm)) f.detalhes.push(d.rpm > 0 ? `ventoinhas a ${br(d.rpm)} rpm` : "ventoinhas paradas (normal com pouco uso)");
        if (num(d.temp_c) && d.temp_c >= 90) f.estado = "alerta";
        else if (num(d.temp_c) && d.temp_c >= 80) f.estado = "atencao";
        break;
      case "ram":
        f.titulo = "Memória RAM";
        f.numero = br(d.uso); f.unidade = "% em uso";
        f.detalhes.push(`${br(d.usada_gb, 1)} de ${br(d.total_gb)} GB ocupados`);
        if (d.uso >= 90) f.estado = "alerta"; else if (d.uso >= 80) f.estado = "atencao";
        break;
      case "disco": {
        const hd = String(d.tipo || "").toUpperCase() === "HDD";
        f.titulo = hd ? "Disco (HD)" : "Disco (SSD)";
        f.nome = d.nome || "";
        f.numero = num(d.livre_gb) ? br(d.livre_gb) : "--"; f.unidade = "GB livres";
        if (num(d.livre_pct)) f.detalhes.push(`${br(d.livre_pct)}% do disco livre`);
        if (d.saude) f.detalhes.push(["Warning", "Unhealthy"].includes(d.saude) ? "SMART: o disco avisa problema" : "SMART: saudável");
        if (num(d.temp_c)) f.detalhes.push(`${br(d.temp_c)} °C`);
        if (["Warning", "Unhealthy"].includes(d.saude)) f.estado = "alerta";
        else if (num(d.livre_pct) && d.livre_pct < 10) f.estado = "atencao";
        break;
      }
      case "ventoinha":
        f.titulo = "Ventoinha";
        f.numero = num(d.rpm) ? br(d.rpm) : "--"; f.unidade = "rpm";
        f.detalhes.push(d.origem === "placa de vídeo" ? "a da placa de vídeo" : "a que mais gira no gabinete");
        f.detalhes.push("quanto mais calor, mais rápido ela gira");
        break;
      case "bateria":
        f.titulo = "Bateria";
        f.numero = br(d.carga); f.unidade = "%";
        f.detalhes.push(d.na_tomada ? "na tomada" : "usando a bateria");
        if (d.carga < 15 && !d.na_tomada) f.estado = "atencao";
        break;
      case "rede":
        f.titulo = "Internet";
        f.numero = d.internet === false ? "Sem conexão" : "Conectado"; f.unidade = "";
        f.detalhes.push(d.dns === false ? "os nomes dos sites não estão sendo encontrados (DNS)" : "DNS respondendo");
        if (d.internet === false || d.dns === false) f.estado = "atencao";
        break;
      case "windows":
        f.titulo = "Windows";
        f.nome = d.versao || "";
        f.numero = num(d.horas_ligado) ? br(d.horas_ligado, d.horas_ligado < 10 ? 1 : 0) : "--"; f.unidade = "h ligado";
        f.detalhes.push("desligamentos inesperados, inicialização e programas são lidos na medição completa");
        if (num(d.horas_ligado) && d.horas_ligado > 24 * 7) f.estado = "atencao";
        break;
      default:
        break;
    }
    return f;
  }

  /* Texto curto que acompanha a peça quando ela orbita o processador */
  function etiquetaCurta(f) {
    const nomes = { gpu: "Vídeo", ram: "RAM", disco: "Disco", ventoinha: "Ventoinha", bateria: "Bateria",
      rede: "Internet", windows: "Windows", cpu: "CPU" };
    const unidades = { "% em uso": "%", "GB livres": "GB", "h ligado": "h" };
    const unidade = unidades[f.unidade] !== undefined ? unidades[f.unidade] : f.unidade;
    const juntar = unidade === "%" ? "" : " ";
    return `${nomes[f.tipo]} · ${f.numero}${unidade ? juntar + unidade : ""}`;
  }

  /* Junta o valor real com o de exemplo; diz se o número principal é real. */
  const PRINCIPAL = { cpu: "temp_c", gpu: "temp_c", ram: "uso", disco: "livre_gb", ventoinha: "rpm",
    bateria: "carga", rede: "internet", windows: "horas_ligado" };

  function combinar(tipo, real) {
    const base = EXEMPLO[tipo];
    const r = real || {};
    const chave = PRINCIPAL[tipo];
    const temReal = r[chave] !== undefined && r[chave] !== null;
    if (temReal) {
      const junto = { ...r };
      // detalhes que faltarem não são inventados: ficam vazios
      return { dados: junto, real: true };
    }
    return { dados: { ...base }, real: false };
  }

  /* ---------- API usada pelo intro.js ---------- */
  function montar(destino) {
    const pecas = {};
    ORDEM.forEach((tipo) => {
      const el = div(`peca peca-${tipo}`, destino);
      const corpo = div("peca-corpo", el);
      const etiqueta = div("etiqueta-peca", el);
      const controle = CONSTRUTORES[tipo](corpo);
      pecas[tipo] = { tipo, el, corpo, etiqueta, controle, ficha: null };
    });
    let ultimos = null;

    function aplicar(dados) {
      ultimos = dados || null;
      const visiveis = ["cpu"];
      const fichas = {};
      ["cpu", ...ORDEM].forEach((tipo) => {
        // bateria: só aparece se o computador tiver uma (notebook)
        if (tipo === "bateria" && !(dados && dados.bateria)) return;
        // ventoinha: se a leitura ao vivo funciona e não achou nenhuma, mostra a da placa de vídeo parada
        const valorReal = dados ? dados[tipo] : null;
        const { dados: d, real } = combinar(tipo, valorReal);
        fichas[tipo] = ficha(tipo, d, real);
        if (pecas[tipo]) {
          pecas[tipo].controle.atualizar(d);
          pecas[tipo].ficha = fichas[tipo];
          const f = fichas[tipo];
          pecas[tipo].etiqueta.textContent = etiquetaCurta(f);
          pecas[tipo].el.dataset.estado = f.estado;
          visiveis.push(tipo);
        }
      });
      Object.values(pecas).forEach((p) => { p.ativa = visiveis.includes(p.tipo); });
      return { visiveis, fichas };
    }

    return { pecas, aplicar, ultimos: () => ultimos };
  }

  window.DiagnoPCPecas = { montar, ficha, combinar, EXEMPLO, ORDEM, CONSTRUTORES, caixa, div };
})();
