import { supabase } from "./supabase-config.js";
import { verificarAcesso, sairDoSistema } from "./auth.js";

let usuarioAtual = null;
let perfilAtual = null;
let toastTimeoutId = null;

// --- CONSTANTES DE DATA / CALENDÁRIO (DECLARADAS ANTES DO USO) ---

const monthNames = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro"
];
const dayNames = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const diasSemanaExtenso = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado"
];

let today = new Date();
let referenceDate = new Date(today);
const sampleEvents = {};
let calendarInitialized = false;
let calendarIntervalId = null;

function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isSameDate(d1, d2) {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

function ensureTodaySampleEvent() {
  const key = formatDateKey(today);
  if (!sampleEvents[key]) {
    sampleEvents[key] = ["yellow", "green"];
  }
}

// --- VIACEP ---

export async function buscarDadosPorCep(cepBruto) {
  const cep = String(cepBruto || "").replace(/\D/g, "");
  if (cep.length !== 8) return null;

  try {
    const resp = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    const data = await resp.json();
    if (data.erro) return null;

    return {
      cep: data.cep,
      endereco: data.logradouro || "",
      bairro: data.bairro || "",
      cidade: data.localidade || "",
      uf: data.uf || "",
      cidade_ibge: data.ibge || ""
    };
  } catch (err) {
    console.warn("Falha ao consultar ViaCEP:", err);
    return null;
  }
}

// --- 0. FEEDBACK VISUAL (TOAST) ---

function mostrarToast(mensagem, tipo = "info") {
  let toast = document.getElementById("ecocoleta-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "ecocoleta-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.style.cssText = [
      "position:fixed",
      "left:50%",
      "bottom:84px",
      "transform:translateX(-50%) translateY(12px)",
      "z-index:9999",
      "max-width:90vw",
      "padding:10px 16px",
      "border-radius:10px",
      "font-size:13px",
      "font-weight:600",
      "color:#ffffff",
      "background:rgba(18,29,40,0.96)",
      "border:1px solid #00d26a",
      "box-shadow:0 8px 24px rgba(0,0,0,0.45)",
      "opacity:0",
      "pointer-events:none",
      "transition:opacity 0.2s ease,transform 0.2s ease"
    ].join(";");
    document.body.appendChild(toast);
  }

  toast.style.borderColor =
    tipo === "erro" ? "#ef4444" : tipo === "aviso" ? "#f59e0b" : "#00d26a";
  toast.textContent = mensagem;

  requestAnimationFrame(() => {
    toast.style.opacity = "1";
    toast.style.transform = "translateX(-50%) translateY(0)";
  });

  if (toastTimeoutId) clearTimeout(toastTimeoutId);
  toastTimeoutId = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(-50%) translateY(12px)";
  }, 2800);
}

// --- 1. NAVEGAÇÃO ENTRE TELAS E ABAS ---

export function goToScreen(screenId) {
  document.querySelectorAll(".screen").forEach((screen) => {
    screen.classList.remove("active");
  });

  const targetScreen = document.getElementById(screenId);
  if (targetScreen) {
    targetScreen.classList.add("active");
  }

  document.querySelectorAll(".bottom-nav .nav-btn").forEach((btn) => {
    btn.classList.remove("active");
    const dataScreen = btn.dataset.screen || "";
    const onclickAttr = btn.getAttribute("onclick") || "";
    if (dataScreen === screenId || onclickAttr.includes(screenId)) {
      btn.classList.add("active");
    }
  });
}

export function switchTab(button, screenId) {
  document.querySelectorAll(".bottom-nav .nav-btn").forEach((btn) => {
    btn.classList.remove("active");
  });
  if (button) {
    button.classList.add("active");
  }
  goToScreen(screenId);
}

// --- 2. SELEÇÃO DE TIPO DE RESÍDUO ---

let tipoResiduoSelecionado = null;
let iconeResiduoSelecionado = null;

const mapaIconesResiduo = {
  "móveis velhos": "fa-couch",
  "moveis velhos": "fa-couch",
  "móveis / eletrodomésticos": "fa-couch",
  "moveis / eletrodomesticos": "fa-couch",
  "entulho": "fa-trowel-bricks",
  "entulho de obra (sacos)": "fa-trowel-bricks",
  "eletrônicos": "img/eletronico.png",
  "eletronicos": "img/eletronico.png",
  "eletrónico": "img/eletronico.png",
  "lixo eletrônico": "fa-bolt",
  "lixo eletronico": "fa-bolt",
  "poda de árvore": "fa-tree",
  "poda de arvore": "fa-tree",
  "poda de jardim": "fa-tree",
  "papel": "img/papel.png",
  "plástico": "img/plastico.png",
  "plastico": "img/plastico.png",
  "vidro": "img/vidro.png",
  "metal": "img/metal.png",
  "madeira": "img/madeira.png",
  "radioativos": "img/radioativo.png",
  "orgânico": "img/organico.png",
  "organico": "img/organico.png",
  "jardim": "img/jardim.png"
};

const ITENS_POR_RESIDUO = {
  Papel: ["Caixas de papelão", "Jornais e revistas", "Folhas / cadernos", "Embalagens longa vida", "Outro"],
  Plástico: ["Garrafas PET", "Sacolas e filmes", "Embalagens de limpeza", "Potes / móveis plásticos", "Outro"],
  Vidro: ["Garrafas", "Potes de conserva", "Vidros de janela", "Cacos embalados", "Outro"],
  Metal: ["Latinhas", "Latas de aço", "Ferragens / canos", "Fios e peças metálicas", "Outro"],
  Eletrônico: ["TV / monitor", "Celular / tablet", "Geladeira / fogão", "Cabos, pilhas e baterias", "Outro"],
  Madeira: ["Móveis desmontados", "Pallets / caixotes", "Tábuas e sarrafos", "Restos de madeira", "Outro"],
  Radioativos: ["Equipamento sinalizado", "Detector / sensor antigo", "Material controlado", "Outro"],
  Orgânico: ["Restos de alimentos", "Cascas e borra de café", "Sacos de lixo orgânico", "Outro"],
  Jardim: ["Folhas secas", "Galhos e podas", "Grama cortada", "Restos de plantas", "Outro"]
};

export function atualizarItensReporte() {
  const selectResiduo = document.getElementById("tipoResiduo");
  const grupoOutroItem = document.getElementById("grupoOutroItem");
  const inputOutro = document.getElementById("outroItemReporte");

  if (!selectResiduo || !grupoOutroItem) return;

  const valor = selectResiduo.value;
  if (valor) {
    grupoOutroItem.hidden = false;
    const sugestoes = ITENS_POR_RESIDUO[valor] || [];
    if (inputOutro && sugestoes.length > 0) {
      inputOutro.placeholder = `Ex: ${sugestoes.slice(0, 3).join(", ")}...`;
    }
  } else {
    grupoOutroItem.hidden = true;
    if (inputOutro) inputOutro.value = "";
  }
}

function escapeHTML(valor = "") {
  return String(valor)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isImagemResiduo(valor = "") {
  return valor.includes("/") || /\.(png|jpg|jpeg|webp|svg)$/i.test(valor.trim());
}

function obterIconePorTipo(tipo, iconeExplicit = null) {
  if (iconeExplicit) return iconeExplicit;
  const chave = (tipo || "").toLowerCase().trim();
  return mapaIconesResiduo[chave] || "fa-box-archive";
}

function extrairDadosBotao(btn) {
  if (!btn) return null;

  const spanText = btn.querySelector("span");
  const nome =
    btn.dataset.residuo?.trim() || (spanText ? spanText.innerText.trim() : btn.innerText.trim());

  const imgEl = btn.querySelector("img");
  const icone =
    btn.dataset.icone?.trim() ||
    (imgEl && imgEl.getAttribute("src") ? imgEl.getAttribute("src").trim() : null) ||
    obterIconePorTipo(nome);

  return { nome, icone };
}

export function ativarBotao(eventOrElement) {
  if (eventOrElement && typeof eventOrElement.preventDefault === "function") {
    eventOrElement.preventDefault();
  }

  const origem =
    eventOrElement?.currentTarget || eventOrElement?.target || eventOrElement || this;

  const clickedBtn = origem?.closest ? origem.closest(".tiporesiduo button") : null;
  if (!clickedBtn) return;

  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    btn.classList.remove("selected");
    btn.setAttribute("aria-pressed", "false");
  });

  clickedBtn.classList.add("selected");
  clickedBtn.setAttribute("aria-pressed", "true");

  const dados = extrairDadosBotao(clickedBtn);
  if (dados) {
    tipoResiduoSelecionado = dados.nome;
    iconeResiduoSelecionado = dados.icone;
    const hiddenInput = document.getElementById("tipo-residuo-selecionado");
    if (hiddenInput) hiddenInput.value = dados.nome;
  }
}

// --- 3. GERENCIAMENTO E HISTÓRICO DE PEDIDOS (SUPABASE + LOCALSTORAGE) ---

let pedidosData = [];
let filtroAtual = "todos";

function getStorageKeyPedidos() {
  return usuarioAtual?.id ? `pedidos_${usuarioAtual.id}` : "pedidos_convidado";
}

function formatarDataBR(dataISO) {
  if (typeof dataISO === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataISO)) {
    const [, mes, dia] = dataISO.split("-");
    return `${dia}/${mes}`;
  }
  return "Hoje";
}

function normalizarStatus(pedido) {
  return (pedido?.status || "Pendente").toLowerCase().trim();
}

function mapearRegistroBancoParaPedido(row) {
  const dataISO = row.preferred_date || formatDateKey(today);
  const tipo = row.tipo_residuo || "Resíduo";
  return {
    id: row.id,
    tipo,
    data: formatarDataBR(dataISO),
    dataISO,
    status: row.status || "Pendente",
    icone: obterIconePorTipo(tipo),
    observacao: row.notes || "",
    origem: row.origem || "agendamento"
  };
}

async function carregarPedidosUsuario() {
  if (usuarioAtual?.id) {
    const { data, error } = await supabase
      .from("pontos_coleta")
      .select("id, tipo_residuo, preferred_date, notes, origem, status, created_at")
      .eq("user_id", usuarioAtual.id)
      .order("created_at", { ascending: false });

    if (!error && Array.isArray(data)) {
      pedidosData = data.map(mapearRegistroBancoParaPedido);
      salvarPedidosUsuario();
      return;
    } else if (error) {
      console.warn("Erro ao buscar pedidos no Supabase, usando cache local:", error.message);
    }
  }

  try {
    const salvos = JSON.parse(localStorage.getItem(getStorageKeyPedidos()));
    pedidosData = Array.isArray(salvos) ? salvos : [];
  } catch {
    pedidosData = [];
  }
}

function salvarPedidosUsuario() {
  try {
    localStorage.setItem(getStorageKeyPedidos(), JSON.stringify(pedidosData));
  } catch (err) {
    console.warn("Não foi possível salvar os pedidos localmente:", err);
  }
}

function isPedidoConcluido(pedido) {
  const st = normalizarStatus(pedido);
  return st === "concluído" || st === "concluido";
}

function getStatusMeta(pedido) {
  const st = normalizarStatus(pedido);
  if (st === "concluído" || st === "concluido") {
    return { classeBadge: "status-confirmed", icone: "fa-check", corCalendario: "blue" };
  }
  if (st === "em coleta") {
    return { classeBadge: "status-confirmed", icone: "fa-truck", corCalendario: "yellow" };
  }
  return { classeBadge: "status-pending", icone: "fa-clock", corCalendario: "green" };
}

function normalizarDataPedido(pedido) {
  if (pedido?.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(pedido.dataISO)) {
    const [y, m, d] = pedido.dataISO.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  if (typeof pedido?.data === "string" && /^\d{2}\/\d{2}$/.test(pedido.data.trim())) {
    const [d, m] = pedido.data.trim().split("/").map(Number);
    const base = new Date(today);
    const candidato = new Date(base.getFullYear(), m - 1, d);
    const limitePassado = new Date(base.getFullYear(), base.getMonth(), base.getDate() - 7);
    if (candidato < limitePassado) {
      candidato.setFullYear(base.getFullYear() + 1);
    }
    return candidato;
  }

  return null;
}

function formatarDiaColeta(dataObj, fallbackTexto) {
  if (!dataObj) return fallbackTexto ? `Será pego em: ${fallbackTexto}` : "A confirmar";

  const hojeZero = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const alvoZero = new Date(dataObj.getFullYear(), dataObj.getMonth(), dataObj.getDate());
  const diffDias = Math.round((alvoZero - hojeZero) / 86400000);

  const diaMes = `${String(dataObj.getDate()).padStart(2, "0")}/${String(
    dataObj.getMonth() + 1
  ).padStart(2, "0")}`;
  const diaSemana = dayNames[dataObj.getDay()];

  if (diffDias === 0) return `Hoje (${diaMes}) • Será pego hoje`;
  if (diffDias === 1) return `Amanhã (${diaMes}) • Será pego amanhã`;
  if (diffDias > 1) return `Será pego em ${diaSemana}, ${diaMes}`;
  return `Solicitado em: ${diaMes}`;
}

function formatarMetaProximaColeta(dataObj, fallbackTexto) {
  const turno = new Date().getHours() < 12 ? "Manhã" : "Tarde";
  if (!dataObj) {
    return fallbackTexto ? `${fallbackTexto} • ${turno}` : `A confirmar • ${turno}`;
  }

  const diaMes = `${String(dataObj.getDate()).padStart(2, "0")}/${String(
    dataObj.getMonth() + 1
  ).padStart(2, "0")}`;
  const nomeDia = diasSemanaExtenso[dataObj.getDay()];

  return `${nomeDia}, ${diaMes} • ${turno}`;
}

function atualizarMetricasPerfil(pedidos = pedidosData) {
  const listaPedidos = Array.isArray(pedidos) ? pedidos : [];

  const totalSolicitacoes =
    document.getElementById("qts-solicitacao") ||
    document.querySelector('label[for="qts-solicitacao"]');
  const pontosEco =
    document.getElementById("pontoeco") || document.querySelector('label[for="pontoeco"]');
  const reciclagem =
    document.getElementById("reciclagem") || document.querySelector('label[for="reciclagem"]');

  const concluidos = listaPedidos.filter(isPedidoConcluido).length;
  const total = listaPedidos.length;
  const pontos = concluidos * 20;
  const pct = total === 0 ? 0 : Math.round((concluidos / total) * 100);

  if (totalSolicitacoes) totalSolicitacoes.textContent = String(total);
  if (pontosEco) pontosEco.textContent = String(pontos);
  if (reciclagem) reciclagem.textContent = `${pct}%`;
}

function renderizarIconePedido(icone, tipo, isPendente) {
  const classePosicao = isPendente ? "iconn" : "icon";
  const iconeResolvido = obterIconePorTipo(tipo, icone);
  const tipoSeguro = escapeHTML(tipo);

  if (isImagemResiduo(iconeResolvido)) {
    return `<img src="${escapeHTML(iconeResolvido)}" alt="${tipoSeguro}" class="pedido-icone ${classePosicao}">`;
  }

  const classeFA = iconeResolvido.startsWith("fa-") ? iconeResolvido : `fa-${iconeResolvido}`;
  return `<i class="fa-solid ${escapeHTML(classeFA)} pedido-icone ${classePosicao}" aria-hidden="true"></i>`;
}

function renderizarAtividadesRecentes() {
  const recentContainer = document.getElementById("atividadesRecentesList");
  if (!recentContainer) return;

  if (pedidosData.length === 0) {
    recentContainer.innerHTML = "";
    return;
  }

  const recentes = pedidosData.slice(0, 3);

  recentContainer.innerHTML = recentes
    .map((pedido) => {
      const meta = getStatusMeta(pedido);
      const isPendente = normalizarStatus(pedido) === "pendente";
      const iconeHTML = renderizarIconePedido(pedido.icone, pedido.tipo, isPendente);

      return `
        <div class="schedule-item">
          <div class="icon-info">
            ${iconeHTML}
            <div>
              <p class="schedule-title">${escapeHTML(pedido.tipo)}</p>
              <p class="schedule-time">Solicitado em: ${escapeHTML(pedido.data)}</p>
            </div>
          </div>
          <span class="badge-status ${meta.classeBadge}">
            ${escapeHTML(pedido.status)} <i class="fa-solid ${meta.icone}" aria-hidden="true"></i>
          </span>
        </div>
      `;
    })
    .join("");
}

function renderizarProximaColeta() {
  const container =
    document.getElementById("proximaColetaList") || document.querySelector(".schedules-list");
  const secao = container?.closest(".proxima-recolha, .card-recolha") || null;

  if (!container) return;

  const hojeZero = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const pedidosAtivos = pedidosData
    .filter((p) => !isPedidoConcluido(p))
    .map((pedido) => ({ pedido, dataObj: normalizarDataPedido(pedido) }))
    .sort((a, b) => {
      if (!a.dataObj && !b.dataObj) return 0;
      if (!a.dataObj) return 1;
      if (!b.dataObj) return -1;
      return a.dataObj - b.dataObj;
    });

  if (pedidosAtivos.length === 0) {
    container.innerHTML = "";
    if (secao) secao.style.display = "none";
    return;
  }

  if (secao) secao.style.display = "";

  const proximo =
    pedidosAtivos.find((item) => item.dataObj && item.dataObj >= hojeZero) || pedidosAtivos[0];

  const { pedido, dataObj } = proximo;
  const meta = getStatusMeta(pedido);
  const iconeResolvido = obterIconePorTipo(pedido.tipo, pedido.icone);

  const tituloEl = document.getElementById("proximaColetaTitulo");
  const metaEl = document.getElementById("proximaColetaMeta");
  const chipEl = secao?.querySelector(".proxima-chip");
  const hojeEl = secao?.querySelector(".today");
  const iconeImgEl = secao?.querySelector(".proxima-icone");

  if (tituloEl) tituloEl.textContent = pedido.tipo || "Coleta";
  if (metaEl) metaEl.textContent = formatarMetaProximaColeta(dataObj, pedido.data);

  if (chipEl) {
    const slug = (pedido.tipo || "Reciclagem").split("/")[0].trim().replace(/\s+/g, "");
    chipEl.textContent = `#${slug}`;
  }

  if (hojeEl) {
    hojeEl.classList.remove("is-tomorrow");
    if (dataObj) {
      const alvoZero = new Date(dataObj.getFullYear(), dataObj.getMonth(), dataObj.getDate());
      const diffDias = Math.round((alvoZero - hojeZero) / 86400000);
      if (diffDias === 0) {
        hojeEl.textContent = "Hoje na sua rua";
      } else if (diffDias === 1) {
        hojeEl.textContent = "Amanhã na sua rua";
        hojeEl.classList.add("is-tomorrow");
      } else {
        hojeEl.textContent = formatarDiaColeta(dataObj, pedido.data);
      }
    }
  }

  if (iconeImgEl) {
    if (isImagemResiduo(iconeResolvido)) {
      iconeImgEl.src = iconeResolvido;
      iconeImgEl.alt = pedido.tipo || "Ícone de coleta";
    } else {
      iconeImgEl.src = "img/iconhome.png";
      iconeImgEl.alt = "Próxima recolha";
    }
  }

  container.innerHTML = `
    <span class="badge-status ${meta.classeBadge}" data-pickup-date="${dataObj ? formatDateKey(dataObj) : ""}">
      ${escapeHTML(pedido.status)} <i class="fa-solid ${meta.icone}" aria-hidden="true"></i>
    </span>
  `;
}

function sincronizarEventosCalendario() {
  Object.keys(sampleEvents).forEach((key) => {
    delete sampleEvents[key];
  });
  ensureTodaySampleEvent();

  pedidosData.forEach((pedido) => {
    if (isPedidoConcluido(pedido)) return;
    const dataObj = normalizarDataPedido(pedido);
    if (!dataObj) return;

    const key = formatDateKey(dataObj);
    if (!sampleEvents[key]) sampleEvents[key] = [];
    const { corCalendario } = getStatusMeta(pedido);
    if (!sampleEvents[key].includes(corCalendario)) {
      sampleEvents[key].push(corCalendario);
    }
  });

  renderCalendar();
}

export function renderizarPedidos(filtro = filtroAtual) {
  filtroAtual = filtro;
  const listaContainer = document.getElementById("fullRequestsList");

  if (listaContainer) {
    const pedidosFiltrados =
      filtro === "todos"
        ? pedidosData
        : pedidosData.filter((p) => normalizarStatus(p) === filtro.toLowerCase().trim());

    if (pedidosFiltrados.length === 0) {
      listaContainer.innerHTML = `<p style="text-align: center; color: var(--text-gray); font-size: 12px; padding: 20px;">Nenhum pedido encontrado.</p>`;
    } else {
      listaContainer.innerHTML = pedidosFiltrados
        .map((pedido) => {
          const isPendente = normalizarStatus(pedido) === "pendente";
          const meta = getStatusMeta(pedido);
          const iconeHTML = renderizarIconePedido(pedido.icone, pedido.tipo, isPendente);
          const idSeguro = escapeHTML(String(pedido.id));

          return `
            <div class="schedule-item">
              <div class="icon-info">
                ${iconeHTML}
                <div>
                  <p class="schedule-title">${escapeHTML(pedido.tipo)}</p>
                  <p class="schedule-time">Solicitado em: ${escapeHTML(pedido.data)}</p>
                </div>
              </div>
              <div class="schedule-actions">
                <span class="badge-status ${meta.classeBadge}">
                  ${escapeHTML(pedido.status)} <i class="fa-solid ${meta.icone}" aria-hidden="true"></i>
                </span>
                <button type="button" class="btn-excluir-pedido" onclick="excluirPedido('${idSeguro}')" title="Excluir pedido" aria-label="Excluir pedido">
                  <i class="fa-solid fa-trash" aria-hidden="true"></i>
                </button>
              </div>
            </div>
          `;
        })
        .join("");
    }
  }

  const contador = document.getElementById("pedidos");
  if (contador) {
    contador.innerText = `${pedidosData.length} ${pedidosData.length === 1 ? "pedido" : "pedidos"}`;
  }

  atualizarMetricasPerfil();
  renderizarAtividadesRecentes();
  renderizarProximaColeta();
  sincronizarEventosCalendario();
}

export async function excluirPedido(id) {
  if (usuarioAtual?.id) {
    const { error } = await supabase
      .from("pontos_coleta")
      .delete()
      .eq("id", id)
      .eq("user_id", usuarioAtual.id);

    if (error) {
      mostrarToast("Erro ao remover no servidor: " + error.message, "erro");
      return;
    }
  }

  pedidosData = pedidosData.filter((pedido) => String(pedido.id) !== String(id));
  salvarPedidosUsuario();
  renderizarPedidos(filtroAtual);
  mostrarToast("Pedido removido.");
}

export function filterRequests(status, buttonElement) {
  document.querySelectorAll(".btn-filtro button").forEach((btn) => {
    btn.classList.remove("active-filter");
  });

  if (buttonElement) {
    buttonElement.classList.add("active-filter");
  }

  renderizarPedidos(status);
}

export async function salvarPedido(event) {
  event.preventDefault();

  const formAtual = event.target;
  const isReport = formAtual?.closest("#screen-reportar") !== null;

  const dataInput =
    formAtual?.querySelector("#dataPreferencia, #campo-data") ||
    document.getElementById(isReport ? "dataPreferencia" : "campo-data");
  const novaDataVal = dataInput ? dataInput.value : "";

  const dataISO = /^\d{4}-\d{2}-\d{2}$/.test(novaDataVal) ? novaDataVal : formatDateKey(today);
  const dataFormatada = formatarDataBR(dataISO);

  const selectResiduo =
    formAtual?.querySelector("#tipoResiduo") || document.getElementById("tipoResiduo");
  const botaoSelecionado =
    formAtual?.querySelector(".tiporesiduo button.selected") ||
    document.querySelector(".tiporesiduo button.selected");
  const dadosBotao = extrairDadosBotao(botaoSelecionado);

  let tipoFinal = isReport ? "Denúncia de Lixo" : "Resíduo";
  let iconeFinal = "fa-box-archive";

  if (!isReport && (dadosBotao?.nome || tipoResiduoSelecionado)) {
    tipoFinal = dadosBotao?.nome || tipoResiduoSelecionado;
    iconeFinal = obterIconePorTipo(tipoFinal, dadosBotao?.icone || iconeResiduoSelecionado);
  } else if (selectResiduo?.value) {
    tipoFinal = selectResiduo.value.trim();
    iconeFinal = obterIconePorTipo(tipoFinal);
  }

  const outroItem = isReport ? document.getElementById("outroItemReporte")?.value.trim() : "";
  const observacaoBase = formAtual?.querySelector("textarea")?.value.trim() || "";
  const observacao = outroItem
    ? `Item: ${outroItem}${observacaoBase ? " — " + observacaoBase : ""}`
    : observacaoBase;

  const origem = isReport ? "reportar" : "agendamento";
  let novoPedido = {
    id: Date.now(),
    tipo: tipoFinal,
    data: dataFormatada,
    dataISO,
    status: "Pendente",
    icone: obterIconePorTipo(tipoFinal, iconeFinal),
    observacao,
    origem
  };

  if (usuarioAtual?.id) {
    const { data: inserido, error } = await supabase
      .from("pontos_coleta")
      .insert([
        {
          user_id: usuarioAtual.id,
          tipo_residuo: tipoFinal,
          preferred_date: dataISO,
          notes: observacao || null,
          origem,
          status: "Pendente",
          cep: perfilAtual?.cep || null,
          cidade: perfilAtual?.cidade || null,
          uf: perfilAtual?.uf || null,
          cidade_ibge: perfilAtual?.cidade_ibge || null
        }
      ])
      .select("id, tipo_residuo, preferred_date, notes, origem, status")
      .single();

    if (error) {
      mostrarToast("Erro ao enviar ao servidor: " + error.message, "erro");
      return;
    }

    if (inserido) {
      novoPedido = mapearRegistroBancoParaPedido(inserido);
    }
  }

  pedidosData.unshift(novoPedido);
  salvarPedidosUsuario();

  mostrarToast(
    isReport ? "Notificação enviada com sucesso!" : "Solicitação agendada com sucesso!"
  );

  formAtual?.reset?.();
  const grupoOutroItem = document.getElementById("grupoOutroItem");
  if (grupoOutroItem) grupoOutroItem.hidden = true;

  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    btn.classList.remove("selected");
    btn.setAttribute("aria-pressed", "false");
  });
  tipoResiduoSelecionado = null;
  iconeResiduoSelecionado = null;

  renderizarPedidos("todos");
  goToScreen("screen-history");
}

// --- 4. PERFIL DO USUÁRIO (SUPABASE) ---

function isUrlAvatarSegura(url = "") {
  const valor = String(url).trim();
  return (
    valor.startsWith("blob:") ||
    valor.startsWith("https://") ||
    valor.startsWith("http://") ||
    /^img\/[a-zA-Z0-9._/-]+$/.test(valor)
  );
}

function aplicarFotoAvatar(url) {
  if (!url || !isUrlAvatarSegura(url)) return;
  const safeUrl = encodeURI(String(url).trim()).replace(/'/g, "%27");

  [document.querySelector(".avatar"), document.querySelector(".avatar-perfil")].forEach((el) => {
    if (el) {
      el.style.backgroundImage = `url('${safeUrl}')`;
      el.style.backgroundSize = "cover";
      el.style.backgroundPosition = "center";
    }
  });
}

async function carregarDadosPerfil(userId, emailAuth) {
  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("nome, endereco, cep, cidade, uf, cidade_ibge, setor, avatar_url")
    .eq("id", userId)
    .single();

  if (error || !perfil) {
    console.warn("Erro ao carregar perfil:", error?.message);
    return;
  }

  if (!perfil.setor && perfil.endereco && typeof globalThis.resolverSetorPorRua === "function") {
    perfil.setor = await globalThis.resolverSetorPorRua(perfil.endereco, perfil.cidade_ibge);
  }

  perfilAtual = perfil;

  if (typeof globalThis.aplicarRegraDiasNosBotoes === "function") {
    globalThis.aplicarRegraDiasNosBotoes(perfilAtual?.setor || null);
  }

  const inputNome = document.getElementById("nome");
  const inputEmail = document.getElementById("email");
  const inputCep = document.getElementById("cep");
  const inputEndereco = document.getElementById("endereco");

  if (inputNome) inputNome.value = perfil.nome || "";
  if (inputEmail) inputEmail.value = emailAuth || "";
  if (inputCep) inputCep.value = perfil.cep || "";
  if (inputEndereco) inputEndereco.value = perfil.endereco || "";

  const headerNome = document.getElementById("header-nome");
  const headerEndereco = document.getElementById("header-endereco");
  const headerCep = document.getElementById("header-cep");
  const cardNome = document.querySelector(".perfil-info");
  const cardEmail = document.querySelector(".perfil-sub");

  if (headerNome && perfil.nome) headerNome.textContent = perfil.nome;
  if (cardNome && perfil.nome) cardNome.textContent = perfil.nome;
  if (headerEndereco && perfil.endereco) headerEndereco.textContent = perfil.endereco;
  if (headerCep) {
    headerCep.textContent = [perfil.cep, perfil.cidade && `${perfil.cidade}/${perfil.uf}`]
      .filter(Boolean)
      .join(" • ");
  }
  if (cardEmail && emailAuth) {
    cardEmail.textContent = emailAuth;
    const checkIcon = document.createElement("i");
    checkIcon.className = "fa-solid fa-check";
    checkIcon.setAttribute("aria-hidden", "true");
    cardEmail.appendChild(checkIcon);
  }

  if (perfil.avatar_url) {
    aplicarFotoAvatar(perfil.avatar_url);
  }
}

export async function salvarDadosPerfil(event) {
  if (event) event.preventDefault();
  if (!usuarioAtual) return;

  const novoNome = document.getElementById("nome")?.value.trim();
  const novoEmail = document.getElementById("email")?.value.trim();
  const novoCep = document.getElementById("cep")?.value.trim();
  const novoEndereco = document.getElementById("endereco")?.value.trim();

  const dadosCep = await buscarDadosPorCep(novoCep);

  const { error: perfilError } = await supabase
    .from("perfis")
    .update({
      nome: novoNome,
      cep: dadosCep?.cep || novoCep || null,
      endereco: novoEndereco || dadosCep?.endereco || null,
      cidade: dadosCep?.cidade || perfilAtual?.cidade || null,
      uf: dadosCep?.uf || perfilAtual?.uf || null,
      cidade_ibge: dadosCep?.cidade_ibge || perfilAtual?.cidade_ibge || null
    })
    .eq("id", usuarioAtual.id);

  if (perfilError) {
    mostrarToast("Erro ao salvar dados: " + perfilError.message, "erro");
    return;
  }

  if (novoEmail && novoEmail !== usuarioAtual.email) {
    const { error: emailError } = await supabase.auth.updateUser({ email: novoEmail });
    if (emailError) {
      mostrarToast("Dados salvos; aviso ao atualizar e-mail.", "aviso");
    }
  }

  await carregarDadosPerfil(usuarioAtual.id, novoEmail || usuarioAtual.email);
  mostrarToast("Alterações salvas com sucesso!");
}

export async function handleUploadAvatar(event) {
  const file = event.target.files?.[0];
  if (!file || !usuarioAtual) return;

  const previewUrl = URL.createObjectURL(file);
  aplicarFotoAvatar(previewUrl);

  const extensao = file.name.split(".").pop() || "png";
  const caminhoArquivo = `${usuarioAtual.id}/avatar_${Date.now()}.${extensao}`;

  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(caminhoArquivo, file, { upsert: true });

  if (uploadError) {
    URL.revokeObjectURL(previewUrl);
    mostrarToast("Erro ao enviar foto: " + uploadError.message, "erro");
    return;
  }

  const { data: publicUrlData } = supabase.storage.from("avatars").getPublicUrl(caminhoArquivo);
  const novaUrl = publicUrlData.publicUrl;

  const { error: dbError } = await supabase
    .from("perfis")
    .update({ avatar_url: novaUrl })
    .eq("id", usuarioAtual.id);

  if (dbError) {
    mostrarToast("Foto enviada, mas erro ao salvar no perfil.", "aviso");
    return;
  }

  aplicarFotoAvatar(novaUrl);
  URL.revokeObjectURL(previewUrl);
  mostrarToast("Foto de perfil atualizada com sucesso!");
}

// --- 5. CALENDÁRIO SEMANAL ---

function renderCalendar() {
  const monthYearEl = document.getElementById("month-year");
  const calendarWeekEl = document.getElementById("calendar-week");
  if (!monthYearEl || !calendarWeekEl) return;

  const startOfWeek = new Date(referenceDate);
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(referenceDate.getDate() - referenceDate.getDay());

  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  const activeMonth = endOfWeek.getMonth();
  const activeYear = endOfWeek.getFullYear();

  monthYearEl.textContent = `${monthNames[activeMonth]} ${activeYear}`;
  calendarWeekEl.innerHTML = "";

  for (let i = 0; i < 7; i++) {
    const currentDay = new Date(startOfWeek);
    currentDay.setDate(startOfWeek.getDate() + i);

    const dayCol = document.createElement("div");
    dayCol.className = "day-column";
    dayCol.classList.add(currentDay.getMonth() === activeMonth ? "current-month" : "other-month");
    if (isSameDate(currentDay, today)) dayCol.classList.add("today");

    const dayNameEl = document.createElement("span");
    dayNameEl.className = "day-name";
    dayNameEl.textContent = dayNames[i];

    const dayNumberEl = document.createElement("span");
    dayNumberEl.className = "day-number";
    dayNumberEl.textContent = String(currentDay.getDate()).padStart(2, "0");

    dayCol.append(dayNameEl, dayNumberEl);

    const dateKey = formatDateKey(currentDay);
    if (sampleEvents[dateKey]) {
      dayCol.classList.add("has-pickup");
      const dotsContainer = document.createElement("div");
      dotsContainer.className = "event-dots";
      sampleEvents[dateKey].forEach((color) => {
        const dot = document.createElement("span");
        dot.className = `event-dot dot-${color}`;
        dotsContainer.appendChild(dot);
      });
      dayCol.appendChild(dotsContainer);
    }

    calendarWeekEl.appendChild(dayCol);
  }
}

export function mudarSemana(deltaDias) {
  referenceDate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + deltaDias
  );
  renderCalendar();
}

// --- 6. INICIALIZAÇÃO ---

export async function iniciarApp() {
  const acesso = await verificarAcesso();
  if (!acesso?.autorizado) return;

  usuarioAtual = acesso.usuario;
  ensureTodaySampleEvent();
  await carregarDadosPerfil(usuarioAtual.id, usuarioAtual.email);
  await carregarPedidosUsuario();
  renderizarPedidos("todos");

  if (!calendarInitialized) {
    calendarInitialized = true;
    renderCalendar();
    calendarIntervalId = setInterval(() => {
      const agora = new Date();
      if (!isSameDate(agora, today)) {
        today = agora;
        referenceDate = new Date(today);
        sincronizarEventosCalendario();
      }
    }, 60_000);
  }
}

window.goToScreen = goToScreen;
window.switchTab = switchTab;
window.ativarBotao = ativarBotao;
window.atualizarItensReporte = atualizarItensReporte;
window.filterRequests = filterRequests;
window.excluirPedido = excluirPedido;
window.salvarPedido = salvarPedido;
window.salvarDadosPerfil = salvarDadosPerfil;
window.handleUploadAvatar = handleUploadAvatar;
window.mudarSemana = mudarSemana;
window.sairDoSistema = sairDoSistema;

document.addEventListener("DOMContentLoaded", iniciarApp);

document.addEventListener("DOMContentLoaded", async () => {
  const perfil = await verificarAcesso("cidadao");
  if (!perfil) return;

  const {
    data: { user }
  } = await supabase.auth.getUser();
  usuarioAtual = user || { id: perfil.id, email: perfil.email || "" };

  initCalendar();
  await carregarDadosPerfil(usuarioAtual.id, usuarioAtual.email);
  await carregarPedidosUsuario();
  renderizarPedidos("todos");

  document
    .querySelectorAll("#screen-agendar form, #screen-reportar form")
    .forEach((form) => {
      form.addEventListener("submit", async (event) => {
        if (usuarioAtual?.id && (!perfilAtual || !perfilAtual.cidade_ibge)) {
          const cepCampo = document.getElementById("cep")?.value.trim() || perfilAtual?.cep;
          const dadosCep = await buscarDadosPorCep(cepCampo);
          if (dadosCep) {
            perfilAtual = {
              ...(perfilAtual || {}),
              cep: dadosCep.cep,
              cidade: dadosCep.cidade,
              uf: dadosCep.uf,
              cidade_ibge: dadosCep.cidade_ibge
            };
          }
        }
        await salvarPedido(event);
      });
    });

  document.getElementById("formPerfil")?.addEventListener("submit", salvarDadosPerfil);
  document.getElementById("avatarInput")?.addEventListener("change", handleUploadAvatar);
  document.getElementById("tipoResiduo")?.addEventListener("change", atualizarItensReporte);

  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    btn.addEventListener("click", ativarBotao);
  });
  if (clickedBtn.disabled || clickedBtn.classList.contains("btn-bloqueado")) {
  if (clickedBtn.title) mostrarToast(clickedBtn.title, "aviso");
  return;
}

  document.getElementById("cep")?.addEventListener("blur", async (e) => {
    const dadosCep = await buscarDadosPorCep(e.target.value);
    if (!dadosCep) return;
    const endInput = document.getElementById("endereco");
    if (endInput && !endInput.value.trim() && dadosCep.endereco) {
      endInput.value = dadosCep.endereco;
    }
  });
});

async function buscarExtratoPontos(userId) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from("pontos_extrato")
    .select("id, acao, delta, descricao, ponto_coleta_id, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    console.warn("Não foi possível carregar pontos_extrato:", error.message);
    return [];
  }
  return data || [];
}

async function sincronizarPerfilEPontos(userId) {
  if (!userId) return null;

  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("id, nome, role, cpf, telefone, endereco, cep, numero_casa, avatar_url, cidade, uf, cidade_ibge, pontos_eco")
    .eq("id", userId)
    .single();

  if (error) {
    console.warn("Erro ao atualizar perfil:", error.message);
    return null;
  }

  perfilAtual = perfil;
  const elPontos = document.getElementById("saldoPontosEco");
  if (elPontos) {
    elPontos.textContent = String(perfil.pontos_eco ?? 0);
  }

  return perfil;
}

function assinarRealtimeCidadao(userId, onAtualizarPedidos) {
  if (!userId) return null;

  return supabase
    .channel(`cidadao-${userId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "pontos_coleta", filter: `user_id=eq.${userId}` },
      async () => {
        if (typeof onAtualizarPedidos === "function") {
          await onAtualizarPedidos();
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "perfis", filter: `id=eq.${userId}` },
      async (payload) => {
        if (perfilAtual && payload.new) {
          perfilAtual.pontos_eco = payload.new.pontos_eco ?? perfilAtual.pontos_eco;
          const elPontos = document.getElementById("saldoPontosEco");
          if (elPontos) {
            elPontos.textContent = String(perfilAtual.pontos_eco ?? 0);
          }
        }
      }
    )
    .subscribe();
}

let canalCidadao = null;

async function iniciarRealtimeCidadao(userId, recarregarTudo) {
  if (!userId) return;

  if (canalCidadao) {
    await supabase.removeChannel(canalCidadao);
    canalCidadao = null;
  }

  canalCidadao = supabase
    .channel(`ecocoleta-cidadao-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "pontos_coleta",
        filter: `user_id=eq.${userId}`
      },
      async (payload) => {
        console.debug("[Realtime pontos_coleta]", payload.eventType, payload.new?.id, payload.new?.status);
        if (typeof recarregarTudo === "function") {
          await recarregarTudo(payload);
        }
      }
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "perfis",
        filter: `id=eq.${userId}`
      },
      async (payload) => {
        if (typeof sincronizarPerfilEPontos === "function") {
          await sincronizarPerfilEPontos(userId);
        } else if (payload.new && typeof perfilAtual !== "undefined" && perfilAtual) {
          perfilAtual.pontos_eco = payload.new.pontos_eco ?? perfilAtual.pontos_eco;
        }
      }
    )
    .subscribe((status, err) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("[Realtime cidadão] Falha na assinatura:", status, err);
      }
    });
}

let logoutEmAndamento = false;

async function executarLogoutSeguro() {
  if (logoutEmAndamento) return;
  logoutEmAndamento = true;

  const canalAtual = canalRealtimeCidadao;
  canalRealtimeCidadao = null;

  try {
    if (canalAtual) {
      await Promise.race([
        supabase.removeChannel(canalAtual),
        new Promise((resolve) => setTimeout(resolve, 1200))
      ]);
    }
  } catch (err) {
    console.warn("Aviso ao remover canal Realtime no logout:", err);
  }

  try {
    if (typeof sairDoSistema === "function") {
      await sairDoSistema();
      return;
    }
  } catch (err) {
    console.warn("Falha em sairDoSistema, usando fallback:", err);
  }

  try {
    await supabase.auth.signOut();
  } finally {
    logoutEmAndamento = false;
    window.location.replace("./login.html");
  }
}

window.sairApp = executarLogoutSeguro;

document.addEventListener("click", async (event) => {
  const alvo = event.target?.closest?.(
    "#btnSair, #btnSairCidadao, #btnSairAdmin, [data-logout='true']"
  );
  if (!alvo) return;
  event.preventDefault();
  await executarLogoutSeguro();
});

async function garantirRealtimeAtivo() {
  if (!usuarioAtual?.id) return;
  const estado = canalRealtimeCidadao?.state;
  if (!canalRealtimeCidadao || (estado !== "joined" && estado !== "joining")) {
    await assinarRealtimeCidadao(usuarioAtual.id);
  }
}

async function sincronizarAgora() {
  if (!usuarioAtual?.id) return;
  await carregarDadosPerfil(usuarioAtual.id, usuarioAtual.email);
  await carregarPedidosUsuario();
  renderizarPedidos(filtroAtual);
  await garantirRealtimeAtivo();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    void sincronizarAgora();
  }
});

window.addEventListener("pageshow", () => {
  void sincronizarAgora();
});

// 0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb
const DIAS_COLETA_SETOR = {
  A: [1, 3, 5], // Segunda, Quarta, Sexta
  B: [2, 4, 6]  // Terça, Quinta, Sábado
};
const DIAS_JARDIM_MADEIRA = [5]; // Apenas Sexta-feira

function normalizarSetorTexto(txt = "") {
  return String(txt)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function podeSolicitarHoje(tipoResiduo, setor, dataBase = new Date()) {
  const amanha = new Date(dataBase);
  amanha.setDate(amanha.getDate() + 1);
  const diaAmanha = amanha.getDay();
  const tipo = normalizarSetorTexto(tipoResiduo);

  // Jardim e Madeira (toda a cidade): coleta sexta -> libera quinta
  if (tipo.includes("jardim") || tipo.includes("madeira") || tipo.includes("poda")) {
    const liberado = DIAS_JARDIM_MADEIRA.includes(diaAmanha);
    return {
      liberado,
      motivo: liberado
        ? "Coleta de Jardim/Madeira amanhã (sexta-feira)."
        : "Jardim e Madeira: liberado apenas na quinta-feira (coleta na sexta)."
    };
  }

  const diasDoSetor = DIAS_COLETA_SETOR[setor];
  if (!diasDoSetor) {
    return { liberado: true, motivo: "Setor não definido para esta rua." };
  }

  const liberado = diasDoSetor.includes(diaAmanha);
  return {
    liberado,
    motivo: liberado
      ? `Coleta do Setor ${setor} amanhã.`
      : setor === "A"
        ? "Setor A: solicite domingo, terça ou quinta (coleta seg/qua/sex)."
        : "Setor B: solicite segunda, quarta ou sexta (coleta ter/qui/sáb)."
  };
}

export function aplicarRegraDiasNosBotoes(setorUsuario = perfilAtual?.setor || null) {
  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    const dados = extrairDadosBotao(btn);
    const { liberado, motivo } = podeSolicitarHoje(dados?.nome, setorUsuario);
    btn.disabled = !liberado;
    btn.classList.toggle("btn-bloqueado", !liberado);
    btn.title = motivo;
  });
}

async function resolverSetorPorRua(endereco, cidadeIbge) {
  const ruaLimpa = String(endereco || "").split(",")[0].trim();
  const ibge = cidadeIbge || "4105607";
  if (!ruaLimpa) return null;

  const { data, error } = await supabase
    .from("ruas_setores")
    .select("setor")
    .eq("cidade_ibge", ibge)
    .ilike("nome_rua", `%${ruaLimpa}%`)
    .limit(1)
    .maybeSingle();

  return error ? null : data?.setor || null;
}

import {
  renderizarCentralPontos,
  resgatarRecompensaEco
} from "./pontos.js";

async function atualizarTelaPontos() {
  await renderizarCentralPontos({
    userId: usuarioAtual?.id,a
    saldoAtual: perfilAtual?.pontos_eco ?? 0,
    onResgatar: async (recompensaId) => {
      await resgatarRecompensaEco(recompensaId, {
        usuarioAtual,
        onToast: mostrarToast,
        onSucesso: async (resgate) => {
          if (perfilAtual && typeof resgate?.saldo_restante === "number") {
            perfilAtual.pontos_eco = resgate.saldo_restante;
          } else if (usuarioAtual?.id) {
            await carregarDadosPerfil(usuarioAtual.id, usuarioAtual.email);
          }
          atualizarMetricasPerfil();
          await atualizarTelaPontos();
        }
      });
    }
  });
}

Object.assign(window, {
  atualizarTelaPontos,
  resgatarRecompensaEco: (id) =>
    resgatarRecompensaEco(id, {
      usuarioAtual,
      onToast: mostrarToast,
      onSucesso: async () => {
        if (usuarioAtual?.id) {
          await carregarDadosPerfil(usuarioAtual.id, usuarioAtual.email);
        }
        atualizarMetricasPerfil();
        await atualizarTelaPontos();
      }
    })
});

Object.assign(window, {
  sairDoSistema: executarLogoutSeguro,
  sairApp: executarLogoutSeguro,
  aplicarRegraDiasNosBotoes,
  resgatarRecompensaEco,
  renderizarCentralPontos
});


const DIAS_COLETA_SETOR = { A: [1, 3, 5], B: [2, 4, 6] };
const DIAS_JARDIM_MADEIRA = [5];

function normalizarTexto(txt = "") {
  return String(txt).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

export function podeSolicitarHoje(tipoResiduo, setor, dataBase = new Date()) {
  const amanha = new Date(dataBase);
  amanha.setDate(amanha.getDate() + 1);
  const diaAmanha = amanha.getDay();
  const tipo = normalizarTexto(tipoResiduo);

  if (tipo.includes("jardim") || tipo.includes("madeira") || tipo.includes("poda")) {
    const liberado = DIAS_JARDIM_MADEIRA.includes(diaAmanha);
    return {
      liberado,
      motivo: liberado
        ? "Coleta de Jardim/Madeira amanhã (sexta-feira)."
        : "Jardim e Madeira: liberado apenas na quinta-feira (coleta na sexta)."
    };
  }

  const diasDoSetor = DIAS_COLETA_SETOR[setor];
  if (!diasDoSetor) return { liberado: true, motivo: "Setor não definido para esta rua." };

  const liberado = diasDoSetor.includes(diaAmanha);
  return {
    liberado,
    motivo: liberado
      ? `Coleta do Setor ${setor} amanhã.`
      : setor === "A"
        ? "Setor A: solicite domingo, terça ou quinta (coleta seg/qua/sex)."
        : "Setor B: solicite segunda, quarta ou sexta (coleta ter/qui/sáb)."
  };
}

export function aplicarRegraDiasNosBotoes(setorUsuario = perfilAtual?.setor || null) {
  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    const dados = extrairDadosBotao(btn);
    const { liberado, motivo } = podeSolicitarHoje(dados?.nome, setorUsuario);
    btn.disabled = !liberado;
    btn.classList.toggle("btn-bloqueado", !liberado);
    btn.title = motivo;
  });
}

async function resolverSetorPorRua(endereco, cidadeIbge) {
  const ruaLimpa = String(endereco || "").split(",")[0].trim();
  const ibge = cidadeIbge || "4105607";
  if (!ruaLimpa) return null;
  const { data, error } = await supabase
    .from("ruas_setores")
    .select("setor")
    .eq("cidade_ibge", ibge)
    .ilike("nome_rua", `%${ruaLimpa}%`)
    .limit(1)
    .maybeSingle();
  return error ? null : data?.setor || null;
}

Object.assign(window, {const DIAS_COLETA_SETOR = { A: [1, 3, 5], B: [2, 4, 6] };
const DIAS_JARDIM_MADEIRA = [5];

function normalizarSetorTexto(txt = "") {
  return String(txt).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

export function podeSolicitarHoje(tipoResiduo, setor, dataBase = new Date()) {
  const amanha = new Date(dataBase);
  amanha.setDate(amanha.getDate() + 1);
  const diaAmanha = amanha.getDay();
  const tipo = normalizarSetorTexto(tipoResiduo);

  if (tipo.includes("jardim") || tipo.includes("madeira") || tipo.includes("poda")) {
    const liberado = DIAS_JARDIM_MADEIRA.includes(diaAmanha);
    return {
      liberado,
      motivo: liberado
        ? "Coleta de Jardim/Madeira amanhã (sexta-feira)."
        : "Jardim e Madeira: liberado apenas na quinta-feira (coleta na sexta)."
    };
  }

  const diasDoSetor = DIAS_COLETA_SETOR[setor];
  if (!diasDoSetor) return { liberado: true, motivo: "Setor não definido para esta rua." };

  const liberado = diasDoSetor.includes(diaAmanha);
  return {
    liberado,
    motivo: liberado
      ? `Coleta do Setor ${setor} amanhã.`
      : setor === "A"
        ? "Setor A: solicite domingo, terça ou quinta (coleta seg/qua/sex)."
        : "Setor B: solicite segunda, quarta ou sexta (coleta ter/qui/sáb)."
  };
}

export function aplicarRegraDiasNosBotoes(setorUsuario = perfilAtual?.setor || null) {
  document.querySelectorAll(".tiporesiduo button").forEach((btn) => {
    const dados = extrairDadosBotao(btn);
    const { liberado, motivo } = podeSolicitarHoje(dados?.nome, setorUsuario);
    btn.disabled = !liberado;
    btn.classList.toggle("btn-bloqueado", !liberado);
    btn.title = motivo;
  });
}

async function resolverSetorPorRua(endereco, cidadeIbge) {
  const ruaLimpa = String(endereco || "").split(",")[0].trim();
  const ibge = cidadeIbge || "4105607";
  if (!ruaLimpa) return null;

  const { data, error } = await supabase
    .from("ruas_setores")
    .select("setor")
    .eq("cidade_ibge", ibge)
    .ilike("nome_rua", `%${ruaLimpa}%`)
    .limit(1)
    .maybeSingle();

  return error ? null : data?.setor || null;
}

Object.assign(window, {
  sairDoSistema: typeof sairDoSistema === "function" ? sairDoSistema : undefined,
  aplicarRegraDiasNosBotoes,
  podeSolicitarHoje
});


  sairDoSistema: typeof sairDoSistema === "function" ? sairDoSistema : undefined,
  aplicarRegraDiasNosBotoes,
  podeSolicitarHoje
});

